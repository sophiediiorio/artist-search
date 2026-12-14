
import { useState, useEffect, useRef } from "react";
import ReelCard from "./ReelCard.jsx";

const GENRES = [
  // Pop
  "pop", "dance pop", "k-pop", "latin pop", "synthpop",
  // Rock
  "rock", "classic rock", "alternative rock", "indie rock", "hard rock",
  "punk", "pop punk", "grunge", "metal",
  // Hip-hop / R&B
  "hip hop", "rap", "trap", "r&b", "soul", "funk", "neo soul",
  // Country / folk
  "country", "folk", "bluegrass", "americana",
  // Electronic
  "edm", "house", "techno", "dubstep", "drum and bass", "electronica",
  // Latin / world
  "reggaeton", "latin", "salsa", "afrobeats", "reggae",
  // Other staples
  "jazz", "blues", "classical", "gospel", "disco", "singer-songwriter",
  "indie pop", "lo-fi",
];

function PlayButton({ playing, progress, disabled, onClick }) {
  const r = 16;
  const c = 2 * Math.PI * r;

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={playing ? "Pause preview" : "Play preview"}
      className="relative w-9 h-9 rounded-full bg-panel border border-brand/60 flex items-center justify-center text-white flex-shrink-0 disabled:opacity-30"
    >
      {playing && (
        <svg
          className="absolute inset-0 -rotate-90 pointer-events-none"
          viewBox="0 0 36 36"
          aria-hidden="true"
        >
          <circle
            cx="18"
            cy="18"
            r={r}
            fill="none"
            stroke="#22d3ee"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - progress)}
          />
        </svg>
      )}

      <i
        className={`ti ${playing ? "ti-player-pause" : "ti-player-play"} text-sm`}
        aria-hidden="true"
      ></i>
    </button>
  );
}

export default function App() {
  const [discoveryMode, setDiscoveryMode] = useState("roulette");
  const [selectedGenre, setSelectedGenre] = useState("");

  const [currentGenre, setCurrentGenre] = useState(null);
  const [tracks, setTracks] = useState([]);

  const [isConnected, setIsConnected] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [userName, setUserName] = useState("");

  const [loadingTracks, setLoadingTracks] = useState(false);
  const [trackError, setTrackError] = useState("");

  const [playingIndex, setPlayingIndex] = useState(null);
  const [progress, setProgress] = useState(0);

  const [genreDropdownOpen, setGenreDropdownOpen] = useState(false);

  // Spotify liking states
  const [likedTracks, setLikedTracks] = useState(new Set());
  const [likingTracks, setLikingTracks] = useState(new Set());
  const [toast, setToast] = useState(null);

  const audioRef = useRef(null);

  // Automatically dismiss toast messages
  useEffect(() => {
    if (!toast) return;

    const timer = setTimeout(() => {
      setToast(null);
    }, 3000);

    return () => clearTimeout(timer);
  }, [toast]);

  // Check Spotify authentication
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get("connected") === "true") {
      setIsConnected(true);
      setCheckingAuth(false);
      window.history.replaceState({}, "", "/");
    } else {
      fetch("/api/auth/status", {
        credentials: "include",
      })
        .then((res) => res.json())
        .then((data) => {
          setIsConnected(data.authenticated);
          setCheckingAuth(false);
        })
        .catch(() => setCheckingAuth(false));
    }
  }, []);

  // Retrieve Spotify username
  useEffect(() => {
    if (!isConnected) return;

    fetch("/api/me", {
      credentials: "include",
    })
      .then((res) => res.json())
      .then((data) => setUserName(data.displayName || ""))
      .catch(() => setUserName(""));
  }, [isConnected]);

  // Generate tracks after the roulette settles
  async function handleSettled(genre) {
    audioRef.current?.pause();
    setPlayingIndex(null);
    setProgress(0);

    setCurrentGenre(genre);
    setLoadingTracks(true);
    setTrackError("");

    try {
      const res = await fetch(
        `/api/top-tracks?genre=${encodeURIComponent(genre)}`,
        {
          credentials: "include",
        }
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || "Request failed");
      }

      setTracks(data);
    } catch (err) {
      setTracks([]);
      setTrackError(err.message);
    } finally {
      setLoadingTracks(false);
    }
  }

  // Save an individual song to Spotify Liked Songs
  
async function handleLike(track) {
  const trackKey = `${track.title}::${track.artist}`;
  const isCurrentlyLiked = likedTracks.has(trackKey);

  if (!isConnected) {
    setToast({
      type: "error",
      message: "Connect Spotify before managing liked songs.",
    });
    return;
  }

  if (likingTracks.has(trackKey)) return;

  setLikingTracks((previous) => new Set(previous).add(trackKey));

  try {
    const res = await fetch("/api/liked-songs", {
      method: isCurrentlyLiked ? "DELETE" : "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: track.title,
        artist: track.artist,
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.message || "Could not update Liked Songs.");
    }

    setLikedTracks((previous) => {
      const updated = new Set(previous);

      if (isCurrentlyLiked) {
        updated.delete(trackKey);
      } else {
        updated.add(trackKey);
      }

      return updated;
    });

    setToast({
      type: "success",
      message: isCurrentlyLiked
        ? "Removed from your Liked Songs!"
        : "Added to your Liked Songs!",
    });
  } catch (err) {
    setToast({
      type: "error",
      message: err.message,
    });
  } finally {
    setLikingTracks((previous) => {
      const updated = new Set(previous);
      updated.delete(trackKey);
      return updated;
    });
  }
}


  // Play or pause a Deezer preview
  function togglePlay(i) {
    const track = tracks[i];

    if (!track.preview) return;

    const audio = audioRef.current;

    if (playingIndex === i) {
      audio.pause();
      setPlayingIndex(null);
      return;
    }

    setProgress(0);
    audio.src = track.preview;
    audio.play().catch(() => setPlayingIndex(null));
    setPlayingIndex(i);
  }

  return (
    <div className="min-h-screen flex items-start justify-center py-10 px-6">
      <div className="w-full max-w-2xl">
        <div className="bg-ink text-white rounded-[24px] p-6 shadow-sm">

          {/* Header */}
          <div className="flex justify-between items-start pb-4 border-b border-line">
            <div>
              <h1 className="text-xl font-semibold tracking-wide uppercase m-0">
                Genre Roulette
              </h1>

              {userName && (
                <p className="text-xs text-muted m-0 mt-1">
                  Hello {userName}
                </p>
              )}
            </div>

            {checkingAuth ? (
              <span className="text-xs text-muted">Checking...</span>
            ) : isConnected ? (
              <span className="flex items-center gap-1.5 text-sm text-emerald-400">
                <i className="ti ti-circle-check" aria-hidden="true"></i>
                Spotify connected
              </span>
            ) : (
              <a
                href="/api/auth/login"
                className="group flex items-center gap-2.5 text-sm font-bold bg-[#1DB954] text-[#06110A] px-5 py-3 rounded-xl shadow-[0_0_18px_rgba(29,185,84,0.25)] hover:shadow-[0_0_25px_rgba(29,185,84,0.45)] hover:bg-[#1ED760] hover:scale-[1.03] transition-all duration-200"
              >
                <i className="ti ti-brand-spotify text-xl"></i>
                <span>Connect Spotify</span>
                <i className="ti ti-arrow-up-right text-sm opacity-60 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"></i>
              </a>
            )}
          </div>

          
    {/* Discovery mode tabs */}
    <div className="grid grid-cols-2 gap-2 mt-5 mb-4">
      <button
        onClick={() => setDiscoveryMode("roulette")}
        className={`py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
          discoveryMode === "roulette"
            ? "bg-brand/20 border border-brand text-accent"
            : "bg-panel border border-line text-muted hover:text-white"
        }`}
      >
        <i className="ti ti-disc-3"></i>
        Roulette
      </button>

      <button
        onClick={() => setDiscoveryMode("manual")}
        className={`py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
          discoveryMode === "manual"
            ? "bg-brand/20 border border-brand text-accent"
            : "bg-panel border border-line text-muted hover:text-white"
        }`}
      >
        <i className="ti ti-list-music"></i>
        Choose Genre
      </button>
    </div>

    {/* Show the selected discovery mode */}
    {discoveryMode === "roulette" ? (
      <ReelCard genres={GENRES} onSettled={handleSettled} />
    ) : (
      <div className="bg-panel border border-line rounded-xl p-4">   
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white m-0">
              Choose your genre
            </h2>
            <p className="text-xs text-muted mt-1">
              Pick a genre and we'll find three random songs for you.
            </p>
          </div>

          
    <div className="relative">
      <button
        type="button"
        onClick={() => setGenreDropdownOpen(!genreDropdownOpen)}
        className="w-full flex items-center justify-between bg-ink border border-line hover:border-brand rounded-xl px-4 py-3 text-sm text-white transition-all"
      >
        <span className={selectedGenre ? "text-white" : "text-muted"}>
          {selectedGenre
            ? selectedGenre.charAt(0).toUpperCase() + selectedGenre.slice(1)
            : "Select a genre..."}
        </span>

        <i
          className={`ti ti-chevron-down text-accent transition-transform ${
            genreDropdownOpen ? "rotate-180" : ""
          }`}
        ></i>
      </button>

      {genreDropdownOpen && (
        <div className="absolute top-full left-0 right-0 mt-2 z-50 bg-[#0D1525] border border-brand/40 rounded-xl shadow-2xl max-h-64 overflow-y-auto p-2">
          {GENRES.map((genre) => (
            <button
              key={genre}
              type="button"
              onClick={() => {
                setSelectedGenre(genre);
                setGenreDropdownOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm text-left transition-colors ${
                selectedGenre === genre
                  ? "bg-brand/20 text-accent"
                  : "text-gray-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              <span>
                {genre.charAt(0).toUpperCase() + genre.slice(1)}
              </span>

              {selectedGenre === genre && (
                <i className="ti ti-check text-accent"></i>
              )}
            </button>
          ))}
        </div>
      )}
    </div>


          <button
            onClick={() => handleSettled(selectedGenre)}
            disabled={!selectedGenre || loadingTracks}
            className="w-full py-3 rounded-xl bg-brand text-white text-sm font-semibold disabled:opacity-40 transition-all"
          >
            <i className="ti ti-music mr-2"></i>
            Find 3 Songs
          </button>
          
        </div>

      </div>
    )}


          {/* Discoveries */}
          <div className="mt-6 pt-5 border-t border-line">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-semibold m-0">
                Your discoveries
              </h2>
            </div>

            {currentGenre && (
              <p className="text-xs uppercase tracking-wider text-accent m-0 mt-1">
                Selected from {currentGenre}
              </p>
            )}

            <div className="flex flex-col mt-3">
              {!currentGenre && !loadingTracks && (
                <p className="text-sm text-muted text-center py-6">
                  Spin the wheel to find tracks.
                </p>
              )}

              {loadingTracks && (
                <p className="text-sm text-muted text-center py-6">
                  Loading tracks...
                </p>
              )}

              {trackError && (
                <p className="text-sm text-red-400 text-center py-6">
                  {trackError}
                </p>
              )}

              {!loadingTracks &&
                tracks.map((track, i) => {
                  const trackKey = `${track.title}::${track.artist}`;
                  const isLiked = likedTracks.has(trackKey);
                  const isLiking = likingTracks.has(trackKey);

                  return (
                    <div
                      key={`${trackKey}-${i}`}
                      className={
                        "flex items-center gap-3 py-3 px-2 -mx-2 rounded-xl border-b border-line last:border-none transition-colors " +
                        (playingIndex === i ? "bg-panel/60" : "")
                      }
                    >
                      {/* Album artwork */}
                      <div className="w-12 h-12 rounded-lg bg-panel flex-shrink-0 overflow-hidden flex items-center justify-center">
                        {track.cover ? (
                          <img
                            src={track.cover}
                            alt=""
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              e.currentTarget.style.visibility = "hidden";
                            }}
                          />
                        ) : (
                          <i
                            className="ti ti-disc text-accent text-xl"
                            aria-hidden="true"
                          ></i>
                        )}
                      </div>

                      {/* Song information */}
                      <div className="flex-1 min-w-0">
                        <p className="text-[15px] font-medium text-white truncate m-0">
                          {track.title}
                        </p>

                        <p className="text-sm text-muted truncate m-0">
                          {track.artist}
                        </p>
                      </div>

                      {/* Preview playback */}
                      <PlayButton
                        playing={playingIndex === i}
                        progress={playingIndex === i ? progress : 0}
                        disabled={!track.preview}
                        onClick={() => togglePlay(i)}
                      />

                      {/* Spotify Like button */}
                      <button
                        onClick={() => handleLike(track)}
                        disabled={!isConnected || isLiking}
                        aria-label={
                          isLiked
                            ? "Remove from Spotify Liked Songs"
                            : "Add to Spotify Liked Songs"
                        }
                        title={
                          !isConnected
                            ? "Connect Spotify first"
                            : isLiked
                              ? "Remove from Liked Songs"
                              : "Add to Liked Songs"
                        }
                        className={
                          "w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 transition-all disabled:cursor-not-allowed " +
                          (isLiked
                            ? "text-pink-400 bg-pink-400/10"
                            : "text-muted hover:text-pink-400 hover:bg-pink-400/10 disabled:opacity-40")
                        }
                      >
                        {isLiking ? (
                          <i
                            className="ti ti-loader-2 animate-spin text-lg"
                            aria-hidden="true"
                          ></i>
                        ) : (
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 24 24"
                            className={`w-5 h-5 ${
                              isLiked ? "fill-pink-400 stroke-pink-400" : "fill-none stroke-current"
                            }`}
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                          </svg>
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Toast notification */}
        {toast && (
          <div
            role={toast.type === "error" ? "alert" : "status"}
            aria-live="polite"
            className={
              "fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 " +
              (toast.type === "success"
                ? "bg-emerald-500 text-white"
                : "bg-red-500 text-white")
            }
          >
            <i
              className={
                toast.type === "success"
                  ? "ti ti-circle-check"
                  : "ti ti-alert-circle"
              }
              aria-hidden="true"
            ></i>
            {toast.message}
          </div>
        )}

        {/* Audio player */}
        <audio
          ref={audioRef}
          onTimeUpdate={(e) => {
            const audio = e.currentTarget;
            setProgress(
              audio.duration ? audio.currentTime / audio.duration : 0
            );
          }}
          onEnded={() => {
            setPlayingIndex(null);
            setProgress(0);
          }}
        />
      </div>
    </div>
  );
}
