import { useState } from "react";
import type { Disciple, TianjiaoEntry } from "../data/types";
import {
  generateAIOpponent, getTianjiaoBoard, saveTianjiaoBoard, getDisciplePower,
} from "../data/types";

interface Props {
  disciples: Disciple[];
  onClose: () => void;
}

export default function DebateModal({ disciples, onClose }: Props) {
  const [tab, setTab] = useState<"debate" | "rank">("debate");
  const [result, setResult] = useState<"win" | "lose" | null>(null);
  const [opponent, setOpponent] = useState<{ name: string; avatar: string; power: number; rank: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [chosen, setChosen] = useState<Disciple | null>(null);

  const topDisciples = [...disciples].filter((d) => d.status === "idle").sort((a, b) => {
    const powerA = getDisciplePower(a);
    const powerB = getDisciplePower(b);
    return powerB - powerA;
  });

  const getPower = (d: Disciple) => getDisciplePower(d);

  const handleDebate = (d: Disciple) => {
    setChosen(d);
    const ai = generateAIOpponent(getPower(d));
    setOpponent(ai);
    // 胜负判定：40%战力 + 60%随机
    const powerRatio = getPower(d) / (ai.power || 1);
    const winChance = 0.4 * Math.min(powerRatio, 2) + 0.3;
    setResult(Math.random() < winChance ? "win" : "lose");
  };

  const recordResult = () => {
    if (!chosen || !result) return;
    const board = getTianjiaoBoard();
    const existing = board.find((e) => e.discipleId === chosen.id);
    const power = getPower(chosen);
    if (existing) {
      if (result === "win") { existing.wins++; existing.score += 10; }
      else { existing.losses++; existing.score = Math.max(0, existing.score - 3); }
      existing.power = power;
    } else {
      board.push({
        discipleName: chosen.name,
        discipleId: chosen.id,
        rank: chosen.rank,
        avatar: chosen.avatar,
        power,
        wins: result === "win" ? 1 : 0,
        losses: result === "lose" ? 1 : 0,
        score: result === "win" ? 10 : 0,
      });
    }
    saveTianjiaoBoard(board);
    if (result === "win") {
      setMsg(`🎉 ${chosen.name} 论道获胜！古籍+3，天骄积分+10`);
    } else {
      setMsg(`💔 ${chosen.name} 论道落败，天骄积分-3`);
    }
    // 立即清空结算UI，只保留消息文字
    setResult(null);
    setChosen(null);
    setOpponent(null);
    setTimeout(() => { setMsg(""); }, 2000);
  };

  const board = getTianjiaoBoard().sort((a, b) => b.score - a.score).slice(0, 10);

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 460, textAlign: "center", padding: "20px", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>

        <div style={{ fontSize: 28, marginBottom: 2 }}>🎙️</div>
        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 2 }}>论道台</div>

        {/* Tabs */}
        <div style={{ display: "flex", gap: 0, marginBottom: 10, borderBottom: "2px solid #eee" }}>
          <button onClick={() => setTab("debate")}
            style={{
              flex: 1, padding: "8px", border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600,
              background: tab === "debate" ? "var(--paper-light)" : "transparent",
              color: tab === "debate" ? "var(--color-azurite)" : "var(--ink-tip-light)",
              borderBottom: tab === "debate" ? "2px solid var(--color-azurite)" : "2px solid transparent",
              marginBottom: -2,
            }}>⚔️ 论道</button>
          <button onClick={() => setTab("rank")}
            style={{
              flex: 1, padding: "8px", border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600,
              background: tab === "rank" ? "var(--paper-light)" : "transparent",
              color: tab === "rank" ? "var(--color-azurite)" : "var(--ink-tip-light)",
              borderBottom: tab === "rank" ? "2px solid var(--color-azurite)" : "2px solid transparent",
              marginBottom: -2,
            }}>🏆 天骄榜</button>
        </div>

        {tab === "debate" && !chosen && (
          <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: "var(--ink-tip-light)", textAlign: "left", marginBottom: 4 }}>
              选一名空闲弟子与天下英豪论道，胜者得古籍+天骄积分
            </div>
            {topDisciples.length === 0 && <div style={{ fontSize: 12, color: "var(--ink-light)", padding: 12 }}>无空闲弟子可出战</div>}
            {topDisciples.map((d) => (
              <button key={d.id} onClick={() => handleDebate(d)}
                style={{
                  display: "flex", alignItems: "center", gap: 6, padding: "8px 10px",
                  borderRadius: 6, cursor: "pointer", textAlign: "left", border: "1.5px solid #eee",
                  background: "var(--paper-base)", fontSize: 12,
                }}>
                <span style={{ fontSize: 20 }}>
                  {d.avatar && d.avatar.startsWith("/")
                    ? <img src={d.avatar} alt={d.name} style={{ width: 20, height: 20, borderRadius: "50%", objectFit: "cover", verticalAlign: "middle" }} />
                    : d.avatar}
                </span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, color: "#444" }}>{d.name} · {d.rank === "outer" ? "外门" : d.rank === "inner" ? "内门" : d.rank === "core" ? "核心" : "长老"}</div>
                  <div style={{ fontSize: 10, color: "var(--ink-light)" }}>战力 {getPower(d)} · Lv.{d.level}</div>
                </div>
                <span style={{ fontSize: 10, color: "var(--color-azurite)" }}>⚔️出战</span>
              </button>
            ))}
          </div>
        )}

        {tab === "debate" && chosen && opponent && result && (
          <div style={{ padding: "12px 0" }}>
            <div style={{ display: "flex", justifyContent: "space-around", alignItems: "center", marginBottom: 12 }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 28 }}>
                  {chosen.avatar && chosen.avatar.startsWith("/")
                    ? <img src={chosen.avatar} alt={chosen.name} style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} />
                    : chosen.avatar}
                </div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{chosen.name}</div>
                <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>⚡{getPower(chosen)}</div>
              </div>
              <div style={{ fontSize: 20, color: "var(--ink-light)" }}>VS</div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 28 }}>
                  {opponent.avatar && opponent.avatar.startsWith("/")
                    ? <img src={opponent.avatar} alt={opponent.name} style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} />
                    : opponent.avatar}
                </div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{opponent.name}</div>
                <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>⚡{opponent.power}</div>
              </div>
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: result === "win" ? "var(--color-bamboo)" : "var(--color-cinnabar)", marginBottom: 8 }}>
              {result === "win" ? "🎉 论道获胜！" : "💔 论道落败"}
            </div>
            <button onClick={recordResult}
              style={{
                padding: "10px 32px", borderRadius: 8, border: "none",
                background: "linear-gradient(135deg, var(--color-azurite), var(--color-azurite))", color: "#fff",
                fontSize: 14, fontWeight: 600, cursor: "pointer",
              }}>
              结算
            </button>
          </div>
        )}

        {tab === "rank" && (
          <div style={{ flex: 1, overflowY: "auto" }}>
            {board.length === 0 && <div style={{ fontSize: 12, color: "var(--ink-light)", padding: 20 }}>暂无天骄记录，先去论道台交战</div>}
            {board.map((e, i) => (
              <div key={e.discipleId} style={{
                display: "flex", alignItems: "center", gap: 6, padding: "8px 10px",
                borderRadius: 6, marginBottom: 4,
                background: i < 3 ? "var(--paper-light)" : "var(--paper-light)",
                border: i < 3 ? "1.5px solid var(--cinnabar)" : "1.5px solid var(--border-soft)",
                fontSize: 12,
              }}>
                <span style={{ width: 24, textAlign: "center", fontWeight: 700, color: i < 3 ? "var(--color-cinnabar)" : "var(--ink-light)" }}>
                  {["🥇", "🥈", "🥉"][i] || `#${i + 1}`}
                </span>
                <span style={{ fontSize: 20 }}>
                  {e.avatar && e.avatar.startsWith("/")
                    ? <img src={e.avatar} alt={e.discipleName} style={{ width: 20, height: 20, borderRadius: "50%", objectFit: "cover", verticalAlign: "middle" }} />
                    : e.avatar}
                </span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, color: "#333" }}>{e.discipleName}</div>
                  <div style={{ fontSize: 10, color: "var(--ink-light)" }}>{e.rank === "outer" ? "外门" : e.rank === "inner" ? "内门" : e.rank === "core" ? "核心" : e.rank === "elder" ? "长老" : e.rank} · ⚡{e.power}</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 600, color: "var(--color-azurite)" }}>{e.score}分</div>
                  <div style={{ fontSize: 10, color: "var(--ink-light)" }}>{e.wins}胜{e.losses}负</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {msg && <div style={{ fontSize: 12, color: msg.includes("🎉") ? "var(--color-bamboo)" : "var(--color-cinnabar)", marginTop: 4 }}>{msg}</div>}
        <button onClick={onClose}
          style={{ marginTop: 8, padding: "8px", borderRadius: 6, border: "1px solid #ddd", background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 12, cursor: "pointer" }}>
          关闭
        </button>
      </div>
    </div>
  );
}
