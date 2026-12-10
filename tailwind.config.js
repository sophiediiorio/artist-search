/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        surface: "#f4f3ee", // page background, unchanged
        ink: "#060a12",     // card background
        panel: "#0f1d36",   // wheel center, cover boxes, buttons
        line: "#13233a",    // dividers
        accent: "#22d3ee",  // cyan highlights
        brand: "#1d6bef",   // primary blue (Spin)
        muted: "#94a3b8",   // secondary text
        spotify: "#1db954"  // Save to Spotify
      }
    }
  },
  plugins: []
};