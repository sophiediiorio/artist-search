import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fetch from "node-fetch";
import fs from "fs";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const {
  SPOTIFY_CLIENT_ID,
  SPOTIFY_CLIENT_SECRET,
  SPOTIFY_REDIRECT_URI,
  PORT = 3001
} = process.env;

// In-memory token store for local dev only. Swap for a real session/store
// before this touches more than one user.
let tokenStore = {
  accessToken: null,
  refreshToken: null,
  expiresAt: null
};

async function getUserToken() {
  if (!tokenStore.accessToken || !tokenStore.refreshToken) {
    return null;
  }

  // Reuse the current token if it has more than 60 seconds left.
  if (Date.now() < tokenStore.expiresAt - 60_000) {
    return tokenStore.accessToken;
  }

  try {
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization:
          "Basic " +
          Buffer.from(
            `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
          ).toString("base64"),
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokenStore.refreshToken,
      }),
    });

    if (!response.ok) {
      console.error("Spotify token refresh failed:", await response.text());
      return null;
    }

    const data = await response.json();

    tokenStore.accessToken = data.access_token;
    tokenStore.expiresAt = Date.now() + data.expires_in * 1000;

    if (data.refresh_token) {
      tokenStore.refreshToken = data.refresh_token;
    }

    return tokenStore.accessToken;
  } catch (error) {
    console.error("Spotify token refresh error:", error);
    return null;
  }
}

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

  // Prefer a result with a matching title and artist.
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

// App-level token (client credentials). Enough for Search; no user login needed.
let appToken = { value: null, expiresAt: 0 };

async function getToken() {
  if (appToken.value && Date.now() < appToken.expiresAt) return appToken.value;

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization:
        "Basic " +
        Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64")
    },
    body: new URLSearchParams({ grant_type: "client_credentials" })
  });

  const data = await response.json();
  if (data.error) throw new Error(`Token request failed: ${data.error}`);

  appToken = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000
  };
  return appToken.value;
}

// Step 1: redirect the user to Spotify's consent screen.
app.get("/api/auth/login", (req, res) => {
  const scope = [
    "playlist-modify-public",
    "playlist-modify-private",
    "user-library-modify",
    "user-read-private"
  ].join(" ");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: SPOTIFY_CLIENT_ID,
    scope,
    redirect_uri: SPOTIFY_REDIRECT_URI
  });

  res.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
});

// Step 2: Spotify redirects back here with a code; exchange it for tokens.
app.get("/api/auth/callback", async (req, res) => {
  const { code } = req.query;

  if (!code) {
    return res.status(400).send("Missing authorization code");
  }

  try {
    const response = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization:
          "Basic " +
          Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64")
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: SPOTIFY_REDIRECT_URI
      })
    });

    const data = await response.json();

    if (data.error) {
      return res.status(400).json(data);
    }

    tokenStore = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + data.expires_in * 1000
    };

    res.redirect("http://127.0.0.1:5173?connected=true");
  } catch (err) {
    console.error("Token exchange failed:", err);
    res.status(500).send("Token exchange failed");
  }
});

// Simple helper the frontend can poll to check auth state.
app.get("/api/auth/status", (req, res) => {
  res.json({ authenticated: !!tokenStore.accessToken });
});

// Returns the authenticated user's Spotify profile (used for display name).
app.get("/api/me", async (req, res) => {
  if (!tokenStore.accessToken) {
    return res.status(401).json({ message: "Not authenticated" });
  }

  try {
    const response = await fetch("https://api.spotify.com/v1/me", {
      headers: { Authorization: `Bearer ${tokenStore.accessToken}` }
    });
    const data = await response.json();

    if (data.error) {
      return res.status(response.status).json(data);
    }

    res.json({ displayName: data.display_name, id: data.id });
  } catch (err) {
    console.error("Failed to fetch Spotify profile:", err);
    res.status(500).json({ message: "Failed to fetch profile" });
  }
});

// TODO: /api/tracks?genre=...&mode=...
app.get("/api/tracks", async (req, res) => {
  res.status(501).json({ message: "Not implemented yet" });
});

// TODO: /api/playlists (POST)
// Should create a playlist for the authenticated user and add the
// generated tracks to it.
app.post("/api/playlists", async (req, res) => {
  res.status(501).json({ message: "Not implemented yet" });
});

app.post("/api/liked-songs", async (req, res) => {
  const { title, artist } = req.body ?? {};

  if (!title || !artist) {
    return res.status(400).json({
      message: "Missing song title or artist.",
    });
  }

  try {
    const token = await getUserToken();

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


app.delete("/api/liked-songs", async (req, res) => {
  const { title, artist } = req.body ?? {};

  if (!title || !artist) {
    return res.status(400).json({
      message: "Missing song title or artist.",
    });
  }

  try {
    const token = await getUserToken();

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


const playlistCache = new Map(); // genre -> { at, data: [{ title, tracks }] }

const HOLIDAY = /christmas|xmas|santa|jingle|sleigh|noel|holiday|merr(y|iest)|carol/i;

const CACHE_TTL_MS = 30 * 60 * 1000; // preview URLs expire, so refresh every 30 min

async function getGenrePlaylists(genre) {
  const cached = playlistCache.get(genre);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

  const search = await fetch(
    `https://api.deezer.com/search/playlist?q=${encodeURIComponent(genre)}&limit=5`
  );
  const hits = (await search.json()).data ?? [];

  const details = await Promise.all(
    hits.map((h) =>
      fetch(`https://api.deezer.com/playlist/${h.id}`).then((r) => r.json())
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
        preview: t.preview ?? null
      }))
    }));

  if (usable.length) playlistCache.set(genre, { at: Date.now(), data: usable }); // don't cache failures
  return usable;
}

app.get("/api/top-tracks", async (req, res) => {
  const { genre } = req.query;
  if (!genre) return res.status(400).json({ message: "Missing genre" });

  try {
    const playlists = await getGenrePlaylists(genre.toLowerCase());
    if (!playlists.length) {
      return res.status(404).json({ message: `No good playlists found for "${genre}"` });
    }

    const pick = playlists[Math.floor(Math.random() * playlists.length)];
    const tracks = pick.tracks
      .filter((t) => t.preview && !HOLIDAY.test(t.title))
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);

    res.json(tracks);
  } catch (err) {
    console.error("top-tracks failed:", err);
    res.status(500).json({ message: "Failed to fetch tracks" });
  }
});

app.listen(PORT, () => {
  console.log(`Genre Roulette server running on http://localhost:${PORT}`);
});