import { useState, useEffect } from "react";
import { getTideState } from "../data/types";
import { storage } from "../storage/LocalStorage";

export default function TideBanner() {
  const [banner, setBanner] = useState<{ text: string; color: string; bg: string } | null>(null);

  useEffect(() => {
    const gameDay = storage.getGameDay();
    const tide = getTideState(gameDay);
    const lastPhase = localStorage.getItem("game_tide_banner_phase");
    if (lastPhase !== tide.phase) {
      localStorage.setItem("game_tide_banner_phase", tide.phase);
      if (tide.phase === "surge") {
        setBanner({ text: "📜 准则生效期！修炼效率+30%，趁准则红利多答题冲境界！", color: "#2D5075", bg: "rgba(45,80,117,0.12)" });
      } else if (tide.phase === "ebb") {
        setBanner({ text: "🌑 准则空窗期，修炼-20%，炼丹/炼器+25%，适合搞生产！", color: "#7F77DD", bg: "rgba(127,119,221,0.1)" });
      }
      if (tide.phase !== "calm") {
        setTimeout(() => setBanner(null), 6000);
      }
    }
  }, []);

  if (!banner) return null;

  return (
    <div onClick={() => setBanner(null)}
      style={{
        padding: "8px 16px", textAlign: "center", fontSize: 12, fontWeight: 600,
        color: banner.color, background: banner.bg,
        borderBottom: `1px solid ${banner.color}20`,
        cursor: "pointer",
      }}>
      {banner.text}
    </div>
  );
}
