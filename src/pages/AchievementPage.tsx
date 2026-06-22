import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { storage } from "../storage/LocalStorage";
import { ACHIEVEMENTS } from "../data/types";
import type { AchievementEntry } from "../data/types";

const CATEGORIES = [
  { key: "all", label: "全部", icon: "🏆" },
  { key: "quiz", label: "答题", icon: "📖" },
  { key: "combo", label: "连击", icon: "🔥" },
  { key: "realm", label: "境界", icon: "💨" },
  { key: "sect", label: "宗门", icon: "🏛" },
  { key: "building", label: "建筑", icon: "🏗️" },
  { key: "stone", label: "灵石", icon: "💎" },
  { key: "special", label: "其他", icon: "📅" },
] as const;

export default function AchievementPage() {
  const navigate = useNavigate();
  const [achievements, setAchievements] = useState<AchievementEntry[]>([]);
  const [filter, setFilter] = useState<string>("all");

  useEffect(() => {
    setAchievements(storage.getAchievements());
  }, []);

  const unlockedIds = new Set(achievements.map((a) => a.id));
  const filtered = filter === "all"
    ? ACHIEVEMENTS
    : ACHIEVEMENTS.filter((a) => a.category === filter);

  const unlocked = achievements.length;
  const total = ACHIEVEMENTS.length;

  return (
    <div className="achieve-page">
      <div className="achieve-header">
        <button className="btn-back" onClick={() => navigate("/")}>← 返回首页</button>
        <h2>🏆 成就</h2>
        <span className="achieve-count">{unlocked}/{total}</span>
      </div>

      <div className="achieve-progress-bar">
        <div className="achieve-progress-fill" style={{ width: `${(unlocked / total) * 100}%` }} />
      </div>

      <div className="achieve-categories">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            className={`achieve-cat-btn ${filter === cat.key ? "active" : ""}`}
            onClick={() => setFilter(cat.key)}
          >
            {cat.icon} {cat.label}
          </button>
        ))}
      </div>

      <div className="achieve-list">
        {filtered.map((def) => {
          const isUnlocked = unlockedIds.has(def.id);
          const entry = achievements.find((a) => a.id === def.id);
          return (
            <div key={def.id} className={`achieve-card ${isUnlocked ? "unlocked" : "locked"}`}>
              <span className="achieve-icon">{isUnlocked ? def.icon : "🔒"}</span>
              <div className="achieve-info">
                <span className="achieve-name">{def.name}</span>
                <span className="achieve-desc">{def.description}</span>
              </div>
              <span className="achieve-date">
                {entry ? entry.unlockedAt : "未解锁"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
