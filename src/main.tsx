import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";

// ── One-time migration: clear old-format localStorage data ──
// This ensures the app doesn't crash when reading data saved by a previous version.
try {
  const gameKeys = Object.keys(localStorage).filter((k) => k.startsWith("game_"));
  for (const key of gameKeys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      // If the old data exists but is missing required fields, remove it
      // so getOrSet falls back to the default.
      if (key === "game_sect" && parsed && typeof parsed === "object") {
        if (!parsed.materials || !parsed.placedBuildings) {
          localStorage.removeItem(key);
        }
      }
      if (key === "game_cumulative" && parsed && typeof parsed === "object") {
        if (parsed.totalDaysActive === undefined) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Corrupted data - remove it
      localStorage.removeItem(key);
    }
  }
} catch {
  // localStorage not available (e.g. private browsing) - ignore
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
