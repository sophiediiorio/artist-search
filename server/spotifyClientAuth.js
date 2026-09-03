import fetch from "node-fetch";

let cachedToken = null;
let expiresAt = 0;

export async function getClientCredentialsToken() {
  if (cachedToken && Date.now() < expiresAt) {
    return cachedToken;
  }

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization:
        "Basic " +
        Buffer.from(
          `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
        ).toString("base64")
    },
    body: new URLSearchParams({ grant_type: "client_credentials" })
  });

  const data = await response.json();

  if (data.error) {
    throw new Error(`Client credentials auth failed: ${data.error_description}`);
  }

  cachedToken = data.access_token;
  expiresAt = Date.now() + (data.expires_in - 60) * 1000; // refresh 1 min early

  return cachedToken;
}