import fetch from "node-fetch";
import fs from "fs";
import dotenv from "dotenv";
import { getClientCredentialsToken } from "../spotifyClientAuth.js";

dotenv.config();

// Each genre is tagged with a tier so the app can draw an even mix.
const CANDIDATE_GENRES = [
  // --- mainstream ---
  { genre: "pop", tier: "mainstream" },
  { genre: "hip hop", tier: "mainstream" },
  { genre: "r&b", tier: "mainstream" },
  { genre: "rock", tier: "mainstream" },
  { genre: "indie rock", tier: "mainstream" },
  { genre: "country", tier: "mainstream" },
  { genre: "edm", tier: "mainstream" },
  { genre: "house", tier: "mainstream" },
  { genre: "k-pop", tier: "mainstream" },
  { genre: "latin pop", tier: "mainstream" },
  { genre: "reggaeton", tier: "mainstream" },
  { genre: "classic rock", tier: "mainstream" },
  { genre: "alternative rock", tier: "mainstream" },
  { genre: "singer-songwriter", tier: "mainstream" },
  { genre: "soul", tier: "mainstream" },
  { genre: "funk", tier: "mainstream" },
  { genre: "jazz", tier: "mainstream" },
  { genre: "metal", tier: "mainstream" },
  { genre: "punk", tier: "mainstream" },
  { genre: "reggae", tier: "mainstream" },
  { genre: "blues", tier: "mainstream" },
  { genre: "gospel", tier: "mainstream" },
  { genre: "afrobeats", tier: "mainstream" },
  { genre: "dancehall", tier: "mainstream" },
  { genre: "trap", tier: "mainstream" },
  { genre: "disco", tier: "mainstream" },
  { genre: "folk", tier: "mainstream" },
  { genre: "ambient", tier: "mainstream" },
  { genre: "techno", tier: "mainstream" },
  { genre: "drum and bass", tier: "mainstream" },

  // --- niche ---
  { genre: "dungeon synth", tier: "niche" },
  { genre: "yacht rock", tier: "niche" },
  { genre: "shoegaze", tier: "niche" },
  { genre: "cumbia sonidera", tier: "niche" },
  { genre: "vaporwave", tier: "niche" },
  { genre: "math rock", tier: "niche" },
  { genre: "phonk", tier: "niche" },
  { genre: "new jack swing", tier: "niche" },
  { genre: "riot grrrl", tier: "niche" },
  { genre: "tropicalia", tier: "niche" },
  { genre: "witch house", tier: "niche" },
  { genre: "hyperpop", tier: "niche" },
  { genre: "slowcore", tier: "niche" },
  { genre: "city pop", tier: "niche" },
  { genre: "bedroom pop", tier: "niche" },
  { genre: "dark jazz", tier: "niche" },
  { genre: "nu disco", tier: "niche" },
  { genre: "trip hop", tier: "niche" },
  { genre: "krautrock", tier: "niche" },
  { genre: "chillwave", tier: "niche" },
  { genre: "synthwave", tier: "niche" },
  { genre: "zydeco", tier: "niche" },
  { genre: "dub", tier: "niche" },
  { genre: "grime", tier: "niche" },
  { genre: "footwork", tier: "niche" },
  { genre: "midwest emo", tier: "niche" },
  { genre: "neo-soul", tier: "niche" },
  { genre: "baroque pop", tier: "niche" },
  { genre: "space rock", tier: "niche" },
  { genre: "psych folk", tier: "niche" },
  { genre: "post-punk revival", tier: "niche" },
  { genre: "sludge metal", tier: "niche" },
  { genre: "doom metal", tier: "niche" },
  { genre: "black metal", tier: "niche" },
  { genre: "folk metal", tier: "niche" },
  { genre: "grindcore", tier: "niche" },
  { genre: "post-hardcore", tier: "niche" },
  { genre: "screamo", tier: "niche" },
  { genre: "emo rap", tier: "niche" },
  { genre: "balkan brass", tier: "niche" },
  { genre: "klezmer", tier: "niche" },
  { genre: "fado", tier: "niche" },
  { genre: "flamenco fusion", tier: "niche" },
  { genre: "bossa nova", tier: "niche" },
  { genre: "italo disco", tier: "niche" },
  { genre: "eurobeat", tier: "niche" },
  { genre: "future funk", tier: "niche" },
  { genre: "lo-fi hip hop", tier: "niche" },
  { genre: "drone", tier: "niche" },
  { genre: "minimal wave", tier: "niche" },
  { genre: "post-rock", tier: "niche" },
  { genre: "chamber pop", tier: "niche" },
  { genre: "twee pop", tier: "niche" }
];

// Popularity data is unreliable under client-credentials auth (a known
// Spotify quirk — it often returns 0 regardless of actual popularity
// unless the request comes from an authorized user session). So we
// validate on result count only. Mainstream genres should have deep
// catalogs; niche genres just need to be alive.
const TIER_THRESHOLDS = {
  mainstream: { minResults: 10 },
  niche: { minResults: 5 }
};

async function checkGenre(genre, tier, token) {
  const query = encodeURIComponent(`genre:"${genre}"`);
  const url = `https://api.spotify.com/v1/search?q=${query}&type=track&limit=1&market=US`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!response.ok) {
    console.warn(`  ⚠ Search failed for "${genre}" (status ${response.status})`);
    return { valid: false };
  }

  const data = await response.json();
  const total = data.tracks?.total ?? 0;

  const { minResults } = TIER_THRESHOLDS[tier];
  const valid = total >= minResults;

  return { valid, total };
}

async function main() {
  const token = await getClientCredentialsToken();
  const validGenres = [];

  console.log(`Validating ${CANDIDATE_GENRES.length} candidate genres...\n`);

  for (const { genre, tier } of CANDIDATE_GENRES) {
    const result = await checkGenre(genre, tier, token);
    const label = result.valid ? "✓" : "✗";
    const details = result.total !== undefined ? `(total: ${result.total})` : "";
    console.log(`${label} [${tier}] ${genre} ${details}`);

    if (result.valid) {
      validGenres.push({ genre, tier });
    }

    await new Promise((r) => setTimeout(r, 150));
  }

  const mainstreamCount = validGenres.filter((g) => g.tier === "mainstream").length;
  const nicheCount = validGenres.filter((g) => g.tier === "niche").length;

  fs.writeFileSync(
    "./genres.json",
    JSON.stringify(
      { genres: validGenres, generatedAt: new Date().toISOString() },
      null,
      2
    )
  );

  console.log(`\nDone. ${validGenres.length}/${CANDIDATE_GENRES.length} genres validated.`);
  console.log(`  mainstream: ${mainstreamCount}, niche: ${nicheCount}`);
  console.log(`Written to server/genres.json`);
}

main().catch((err) => {
  console.error("Validation script failed:", err);
  process.exit(1);
});