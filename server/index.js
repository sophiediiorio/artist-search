
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fetch from "node-fetch";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import session from "express-session";
import { RedisStore } from "connect-redis";
import { createClient } from "redis";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, "../dist");

const app = express();

const {
  SPOTIFY_CLIENT_ID,
  SPOTIFY_CLIENT_SECRET,
  SPOTIFY_REDIRECT_URI,
  PORT = 3001,
  REDIS_URL,
  SESSION_SECRET,
  FRONTEND_URL = "http://127.0.0.1:5173",
  NODE_ENV,
} = process.env;

if (!REDIS_URL || !SESSION_SECRET) {
  throw new Error("Missing REDIS_URL or SESSION_SECRET in environment variables.");
}

if (!SPOTIFY_CLIENT_ID || !SPOTIFY_CLIENT_SECRET || !SPOTIFY_REDIRECT_URI) {
  throw new Error("Missing Spotify environment variables.");
}

// Render runs behind a proxy.
app.set("trust proxy", 1);

// Allow local Vite development requests to use sessions.
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  FRONTEND_URL,
];

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(express.json());

// Redis connection and session storage.
const redisClient = createClient({
  url: REDIS_URL,
});

redisClient.on("error", (err) => {
  console.error("Redis connection error:", err);
});

app.use(
  session({
    store: new RedisStore({ client: redisClient }),
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);

// --------------------------------------------------
// SPOTIFY USER TOKEN MANAGEMENT
// --------------------------------------------------

async function getUserToken(req) {
  const tokens = req.session.spotifyTokens;

  if (!tokens?.accessToken || !tokens?.refreshToken) {
    return null;
  }

  if (Date.now() < tokens.expiresAt - 60_000) {
    return tokens.accessToken;
  }

  try {
    const response = await fetch(
      "https://accounts.spotify.com/api/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization:
            "Basic " +
            Buffer.from(
              `${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`
            ).toString("base64"),
        },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: tokens.refreshToken,
        }),
      }
    );

    if (!response.ok) {
      console.error("Spotify token refresh failed:", await response.text());
      return null;
    }

    const data = await response.json();

    tokens.accessToken = data.access_token;
    tokens.expiresAt = Date.now() + data.expires_in * 1000;

    if (data.refresh_token) {
      tokens.refreshToken = data.refresh_token;
    }

    return tokens.accessToken;
  } catch (error) {
    console.error("Spotify token refresh error:", error);
    return null;
  }
}

// Find a Spotify track using its title and artist.
async function findSpotifyUri(token, track) {
  const query = `track:"${track.title}" artist:"${track.artist}"`;

  const response = await fetch(
    `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=track&limit=5`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));

    throw new Error(
      error.error?.message || "Spotify song search failed."
    );
  }

  const data = await response.json();
  const tracks = data.tracks?.items || [];

  if (tracks.length === 0) {
    return null;
  }

  const normalize = (value) =>
    value.toLowerCase().replace(/[^\w\s]/g, "").trim();

  const matchingTrack = tracks.find((result) => {
    const titleMatches =
      normalize(result.name) === normalize(track.title);

    const artistMatches = result.artists.some(
      (artist) => normalize(artist.name) === normalize(track.artist)
    );

    return titleMatches && artistMatches;
  });

  return (matchingTrack || tracks[0]).uri;
}

// --------------------------------------------------
// SPOTIFY APP TOKEN
// Used for app-level Spotify requests.
// --------------------------------------------------

let appToken = { value: null, expiresAt: 0 };

async function getToken() {
  if (appToken.value && Date.now() < appToken.expiresAt) {
    return appToken.value;
  }

  const response = await fetch(
    "https://accounts.spotify.com/api/token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization:
          "Basic " +
          Buffer.from(
            `${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`
          ).toString("base64"),
      },
      body: new URLSearchParams({
        grant_type: "client_credentials",
      }),
    }
  );

  const data = await response.json();

  if (!response.ok || data.error) {
    throw new Error(`Token request failed: ${data.error || response.status}`);
  }

  appToken = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };

  return appToken.value;
}

// --------------------------------------------------
// SPOTIFY AUTHENTICATION
// --------------------------------------------------

app.get("/api/auth/login", (req, res) => {
  const scope = [
    "playlist-modify-public",
    "playlist-modify-private",
    "user-library-modify",
    "user-read-private",
  ].join(" ");

  const state = crypto.randomBytes(16).toString("hex");
  req.session.oauthState = state;

  const params = new URLSearchParams({
    response_type: "code",
    client_id: SPOTIFY_CLIENT_ID,
    scope,
    redirect_uri: SPOTIFY_REDIRECT_URI,
    state,
  });

  res.redirect(
    `https://accounts.spotify.com/authorize?${params.toString()}`
  );
});

// Spotify OAuth callback.
app.get("/api/auth/callback", async (req, res) => {
  const { code, state, error } = req.query;

  if (error) {
    return res.status(400).send("Spotify authorization was denied.");
  }

  if (!code) {
    return res.status(400).send("Missing authorization code.");
  }

  if (!state || state !== req.session.oauthState) {
    return res.status(403).send("Invalid OAuth state.");
  }

  delete req.session.oauthState;

  try {
    const response = await fetch(
      "https://accounts.spotify.com/api/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization:
            "Basic " +
            Buffer.from(
              `${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`
            ).toString("base64"),
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: SPOTIFY_REDIRECT_URI,
        }),
      }
    );

    const data = await response.json();

    if (!response.ok || data.error) {
      console.error("Spotify token exchange failed:", data);
      return res.status(400).send("Spotify token exchange failed.");
    }

    req.session.spotifyTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };

    req.session.save((err) => {
      if (err) {
        console.error("Session save failed:", err);
        return res.status(500).send("Failed to save Spotify session.");
      }

      res.redirect(`${FRONTEND_URL}?connected=true`);
    });
  } catch (err) {
    console.error("Token exchange failed:", err);
    res.status(500).send("Token exchange failed.");
  }
});

// Check whether the current visitor is connected.
app.get("/api/auth/status", (req, res) => {
  res.json({
    authenticated: !!req.session.spotifyTokens?.accessToken,
  });
});

// Get the connected Spotify user's profile.
app.get("/api/me", async (req, res) => {
  try {
    const token = await getUserToken(req);

    if (!token) {
      return res.status(401).json({
        message: "Not authenticated",
      });
    }

    const response = await fetch(
      "https://api.spotify.com/v1/me",
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json(data);
    }

    res.json({
      displayName: data.display_name,
      id: data.id,
    });
  } catch (err) {
    console.error("Failed to fetch Spotify profile:", err);

    res.status(500).json({
      message: "Failed to fetch profile",
    });
  }
});

// --------------------------------------------------
// PLACEHOLDER ROUTES
// --------------------------------------------------

app.get("/api/tracks", async (req, res) => {
  res.status(501).json({
    message: "Not implemented yet",
  });
});

app.post("/api/playlists", async (req, res) => {
  res.status(501).json({
    message: "Not implemented yet",
  });
});

// --------------------------------------------------
// ADD SONG TO SPOTIFY LIKED SONGS
// --------------------------------------------------

app.post("/api/liked-songs", async (req, res) => {
  const { title, artist } = req.body ?? {};

  if (!title || !artist) {
    return res.status(400).json({
      message: "Missing song title or artist.",
    });
  }

  try {
    const token = await getUserToken(req);

    if (!token) {
      return res.status(401).json({
        message: "Spotify session expired. Please reconnect Spotify.",
      });
    }

    const uri = await findSpotifyUri(token, { title, artist });

    if (!uri) {
      return res.status(404).json({
        message: "Could not find this song on Spotify.",
      });
    }

    const response = await fetch(
      `https://api.spotify.com/v1/me/library?uris=${encodeURIComponent(uri)}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));

      return res.status(response.status).json({
        message:
          error.error?.message || "Could not add song to Liked Songs.",
      });
    }

    return res.json({
      success: true,
      uri,
      message: "Added to your Liked Songs!",
    });
  } catch (error) {
    console.error("Liked Songs error:", error);

    return res.status(500).json({
      message: error.message || "Failed to save song.",
    });
  }
});

// --------------------------------------------------
// REMOVE SONG FROM SPOTIFY LIKED SONGS
// --------------------------------------------------

app.delete("/api/liked-songs", async (req, res) => {
  const { title, artist } = req.body ?? {};

  if (!title || !artist) {
    return res.status(400).json({
      message: "Missing song title or artist.",
    });
  }

  try {
    const token = await getUserToken(req);

    if (!token) {
      return res.status(401).json({
        message: "Spotify session expired. Please reconnect Spotify.",
      });
    }

    const uri = await findSpotifyUri(token, { title, artist });

    if (!uri) {
      return res.status(404).json({
        message: "Could not find this song on Spotify.",
      });
    }

    const response = await fetch(
      `https://api.spotify.com/v1/me/library?uris=${encodeURIComponent(uri)}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));

      return res.status(response.status).json({
        message:
          error.error?.message || "Could not remove song from Liked Songs.",
      });
    }

    return res.json({
      success: true,
      uri,
      message: "Removed from your Liked Songs!",
    });
  } catch (error) {
    console.error("Remove Liked Song error:", error);

    return res.status(500).json({
      message: error.message || "Failed to remove song.",
    });
  }
});

// --------------------------------------------------
// DEEZER MUSIC DISCOVERY
// --------------------------------------------------

const playlistCache = new Map();

const HOLIDAY =
  /christmas|xmas|santa|jingle|sleigh|noel|holiday|merr(y|iest)|carol/i;

const CACHE_TTL_MS = 30 * 60 * 1000;

async function getGenrePlaylists(genre) {
  const cached = playlistCache.get(genre);

  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.data;
  }

  const search = await fetch(
    `https://api.deezer.com/search/playlist?q=${encodeURIComponent(genre)}&limit=5`
  );

  const hits = (await search.json()).data ?? [];

  const details = await Promise.all(
    hits.map((h) =>
      fetch(`https://api.deezer.com/playlist/${h.id}`).then((r) =>
        r.json()
      )
    )
  );

  const usable = details
    .filter((p) => p.nb_tracks >= 20 && p.tracks?.data?.length)
    .map((p) => ({
      title: p.title,
      tracks: p.tracks.data.map((t) => ({
        title: t.title,
        artist: t.artist.name,
        cover: t.album?.cover_medium ?? null,
        preview: t.preview ?? null,
      })),
    }));

  if (usable.length) {
    playlistCache.set(genre, {
      at: Date.now(),
      data: usable,
    });
  }

  return usable;
}

// Get three random preview tracks for a genre.
app.get("/api/top-tracks", async (req, res) => {
  const { genre } = req.query;

  if (!genre) {
    return res.status(400).json({
      message: "Missing genre",
    });
  }

  try {
    const playlists = await getGenrePlaylists(genre.toLowerCase());

    if (!playlists.length) {
      return res.status(404).json({
        message: `No good playlists found for "${genre}"`,
      });
    }

    const pick = playlists[
      Math.floor(Math.random() * playlists.length)
    ];

    const tracks = pick.tracks
      .filter((t) => t.preview && !HOLIDAY.test(t.title))
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    res.json(tracks);
  } catch (err) {
    console.error("top-tracks failed:", err);

    res.status(500).json({
      message: "Failed to fetch tracks",
    });
  }
});

// --------------------------------------------------
// FRONTEND PRODUCTION BUILD
// --------------------------------------------------

app.use(express.static(distPath));

app.get("*", (req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

async function startServer() {
  try {
    await redisClient.connect();

    console.log("Connected to Redis successfully.");

    app.listen(PORT, () => {
      console.log(
        `Genre Roulette server running on http://localhost:${PORT}`
      );
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();
