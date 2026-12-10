# 🎧 Genre Roulette

**Discover your next favorite song.**

Genre Roulette is a music discovery application that lets users explore different genres, discover random songs, listen to previews, and save their favorites directly to Spotify.

Spin the roulette wheel and let fate choose your next genre, or select a genre yourself. Either way, Genre Roulette finds three random songs to help you discover something new.

---

## ✨ Features

- **Genre Roulette:** Spin an animated roulette wheel to randomly select a music genre.
- **Manual Genre Selection:** Choose from a curated list of music genres instead of using the roulette wheel.
- **Random Song Discovery:** Discover three randomly selected songs based on your chosen genre.
- **Music Previews:** Listen to 30-second song previews directly in the application.
- **Album Artwork:** View album artwork alongside each discovered song.
- **Spotify Integration:** Connect your Spotify account to manage your Liked Songs.
- **Like & Unlike Songs:** Add individual songs to Spotify Liked Songs or remove them with a single click.
- **Interactive Feedback:** Receive notifications when songs are successfully added or removed.

## 🎨 Design

Genre Roulette uses a dark, neon-inspired visual theme called **Neon After Dark**.

Design elements include:
- Dark navy and near-black backgrounds.
- Electric blue and cyan accents.
- Subtle neon glow effects.
- Animated roulette wheel.
- Clean, compact music discovery cards.

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| React | Frontend application |
| Vite | Development server and build tooling |
| Tailwind CSS | Styling and responsive design |
| Express.js | Backend server and API routes |
| Node.js | Backend runtime |
| Deezer API | Song discovery, album artwork, and previews |
| Spotify Web API | Authentication and managing Liked Songs |
| Spotify OAuth | Secure user authentication |

### How the APIs Work

Genre Roulette uses two music services for different purposes:

**Deezer**
- Retrieves genre-related playlists.
- Provides randomly selected tracks.
- Supplies album artwork.
- Provides 30-second audio previews.

**Spotify**
- Authenticates users through OAuth.
- Searches for matching Spotify tracks.
- Adds songs to the user's Liked Songs.
- Removes songs from the user's Liked Songs.

Song discovery and audio previews currently use Deezer. Spotify is used specifically for user authentication and library management.

## 🚀 Getting Started

### Prerequisites

- Node.js and npm.
- A Spotify account.
- A Spotify Developer application.

### 1. Clone the Repository

```bash
git clone <repository-url>
cd genre-roulette
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Spotify

1. Visit the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Create a Spotify application.
3. Configure the redirect URI:

```text
http://localhost:3001/api/auth/callback
```

4. Copy your Spotify Client ID and Client Secret.

### 4. Configure Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

Add your Spotify credentials to `.env`:

```env
SPOTIFY_CLIENT_ID=your_client_id
SPOTIFY_CLIENT_SECRET=your_client_secret
```

Never commit your `.env` file or expose your Spotify Client Secret publicly.

### 5. Start the Application

Genre Roulette uses two processes, so open two terminal windows.

**Terminal 1 — Backend:**

```bash
npm run server
```

**Terminal 2 — Frontend:**

```bash
npm run dev
```

### 6. Open Genre Roulette

Visit:

```text
http://localhost:5173
```

Connect your Spotify account using the Connect Spotify button.

You're ready to discover music!

## 📂 Project Structure

```text
genre-roulette/
│
├── src/
│   ├── App.jsx
│   ├── ReelCard.jsx
│   ├── index.css
│   └── ...
│
├── server/
│   └── index.js
│
├── public/
│
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## 🔌 Backend API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/api/auth/login` | GET | Starts Spotify authentication |
| `/api/auth/callback` | GET | Handles Spotify OAuth callback |
| `/api/auth/status` | GET | Checks Spotify connection status |
| `/api/me` | GET | Retrieves authenticated Spotify user information |
| `/api/top-tracks` | GET | Retrieves three random songs for a selected genre |
| `/api/liked-songs` | POST | Adds an individual song to Spotify Liked Songs |
| `/api/liked-songs` | DELETE | Removes an individual song from Spotify Liked Songs |

## 🔮 Future Improvements

Potential additions and enhancements include:

- Synchronizing heart icons with the user's existing Spotify Liked Songs library.
- Searchable genre selection.
- Expanded genre and subgenre library.
- Improved song matching between Deezer and Spotify.
- Additional visual effects and roulette animations.
- Improved mobile responsiveness.
- More music discovery options.

---

## 📌 Project Status

Genre Roulette is an actively developed project. Its core music discovery, preview playback, Spotify authentication, and individual Liked Songs functionality are currently implemented.

**Built with React, Express, Deezer, and Spotify.**