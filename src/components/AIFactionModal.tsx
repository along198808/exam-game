import { useState, useMemo } from "react";
import { storage } from "../storage/LocalStorage";
import type { Disciple, AIFaction, Territory, FactionPersonality } from "../data/types";
import {
  getAIFactions, saveAIFactions, resolveAIAttacks, getDisciplePower,
} from "../data/types";
import BattleTeamModal from "./BattleTeamModal";

interface Props {
  disciples: Disciple[];
  territories: Territory[];
  onClose: () => void;
  onAttack: (msg: string) => void;
}

type LeaderboardTab = "power" | "territory" | "study";

const PERSONALITY_COLORS: Record<FactionPersonality, string> = {
  "激进": "var(--color-cinnabar)",
  "保守": "var(--color-azurite)",
  "均衡": "var(--color-bamboo)",
};

const TAB_LABELS: Record<LeaderboardTab, { label: string; icon: string }> = {
  power: { label: "战力榜", icon: "⚡" },
  territory: { label: "据点榜", icon: "🏴" },
  study: { label: "学霸榜", icon: "📖" },
};

/** 超越AI触发提示层级 */
function getOvertakeMessage(
  playerPower: number,
  aiFactions: AIFaction[],
  tab: LeaderboardTab,
): { text: string; type: "normal" | "top5" | "top1" } | null {
  const key = tab === "power" ? "power" : tab === "territory" ? "territoryCount" : "studyScore";
  const sorted = [...aiFactions].sort((a, b) => b[key] - a[key]);
  const above = sorted.filter((f) => f[key] > playerPower);
  if (above.length === 0) {
    return { text: "🏆 你已是全服第一！", type: "top1" };
  }
  const rank = above.length + 1;
  if (rank <= 5) {
    return { text: `🔥 排名前五（第${rank}名），继续冲刺！`, type: "top5" };
  }
  return { text: `当前超越${sorted.length - rank + 1}个宗门，还需再超${rank - 1}个`, type: "normal" };
}

export default function AIFactionModal({ disciples, territories, onClose, onAttack }: Props) {
  const [factions, setFactions] = useState<AIFaction[]>(() => getAIFactions());
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<LeaderboardTab>("power");
  const [selectedFaction, setSelectedFaction] = useState<AIFaction | null>(null);
  const [battleFaction, setBattleFaction] = useState<AIFaction | null>(null);

  const sect = storage.getSectState();
  const progress = storage.getPlayerProgress();
  const sectName = progress?.sectName || "我的宗门";
  const sectPower = disciples.reduce((sum, d) => sum + getDisciplePower(d), 0);
  const playerTerritoryCount = territories.filter((t) => t.conquered).length;
  const stats = storage.getCumulativeStats();
  const playerStudyScore = stats?.totalCorrect ?? 0;

  const sortedFactions = useMemo(() => {
    const key = tab === "power" ? "power" as const : tab === "territory" ? "territoryCount" as const : "studyScore" as const;
    return [...factions].sort((a, b) => b[key] - a[key]);
  }, [factions, tab]);

  /** 获取玩家在该榜的排名 */
  const playerRank = useMemo(() => {
    const key = tab === "power" ? sectPower : tab === "territory" ? playerTerritoryCount : playerStudyScore;
    return sortedFactions.filter((f) => {
      const fk = tab === "power" ? f.power : tab === "territory" ? f.territoryCount : f.studyScore;
      return fk > key;
    }).length + 1;
  }, [sortedFactions, tab, sectPower, playerTerritoryCount, playerStudyScore]);

  const overtake = useMemo(() => getOvertakeMessage(
    tab === "power" ? sectPower : tab === "territory" ? playerTerritoryCount : playerStudyScore,
    factions, tab
  ), [factions, tab, sectPower, playerTerritoryCount, playerStudyScore]);

  const handleRetaliate = (f: AIFaction) => {
    if (sectPower < f.power * 0.8) {
      setMsg(`战力不足！需要约 ${Math.round(f.power * 0.8)}，当前 ${sectPower}`);
      setTimeout(() => setMsg(""), 2500);
      return;
    }
    setBattleFaction(f);
  };

  // AI宗门战后结果处理
  const applyFactionBattleResult = (f: AIFaction, win: boolean) => {
    const updated = factions.map((x) => {
      if (x.id !== f.id) return x;
      if (win) {
        const s = storage.getSectState();
        s.spiritStones += 10 + Math.floor(f.power * 0.05);
        s.materials.ore += Math.floor(f.power * 0.02);
        storage.saveSectState(s);
        return { ...x, power: Math.max(10, x.power - 50), defeated: x.power <= 100 };
      }
      return { ...x, power: x.power + 10, relation: "hostile" as const };
    });
    setFactions(updated);
    saveAIFactions(updated);
    const resultText = win ? "获胜！🎉 获得灵石和矿石" : "落败 😤";
    setMsg(`⚔️ 与${f.name}交锋${resultText}`);
    setTimeout(() => setMsg(""), 2500);
  };

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 520, textAlign: "center", padding: "16px 20px", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 22, marginBottom: 2 }}>⚔️</div>
        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 4 }}>修仙界宗门榜</div>

        {/* 三榜切换 tab */}
        <div style={{ display: "flex", gap: 6, justifyContent: "center", marginBottom: 6 }}>
          {(Object.keys(TAB_LABELS) as LeaderboardTab[]).map((k) => (
            <button key={k} onClick={() => setTab(k)}
              style={{
                padding: "4px 14px", borderRadius: 4, border: tab === k ? "2px solid var(--color-azurite)" : "1px solid var(--ink-border-thin)",
                background: tab === k ? "rgba(45,80,117,0.08)" : "var(--paper-base)",
                color: tab === k ? "var(--color-azurite)" : "var(--ink-light)",
                fontSize: 12, fontWeight: tab === k ? 700 : 400, cursor: "pointer",
              }}>
              {TAB_LABELS[k].icon} {TAB_LABELS[k].label}
            </button>
          ))}
        </div>

        {/* 超越提示 */}
        {overtake && (
          <div style={{
            fontSize: 11, padding: "4px 10px", marginBottom: 6, borderRadius: 4,
            background: overtake.type === "top1" ? "linear-gradient(135deg, rgba(212,160,23,0.15), rgba(212,160,23,0.05))"
              : overtake.type === "top5" ? "rgba(212,160,23,0.08)" : "transparent",
            color: overtake.type === "top1" ? "var(--color-gold, #D4A017)" : overtake.type === "top5" ? "#B8860B" : "var(--ink-tip-light)",
            fontWeight: overtake.type === "top1" ? 700 : 400,
          }}>
            {overtake.text}
          </div>
        )}

        {/* 玩家行 */}
        <div style={{
          display: "flex", alignItems: "center", gap: 6, padding: "6px 10px", marginBottom: 4,
          borderRadius: 6, border: "2px solid var(--color-gold, #D4A017)",
          background: "linear-gradient(135deg, rgba(212,160,23,0.08), rgba(212,160,23,0.02))",
          fontSize: 12, fontWeight: 600,
        }}>
          <span style={{ fontSize: 16, minWidth: 22 }}>🏛️</span>
          <span style={{ flex: 1, color: "#8B6914" }}>
            {sectName}〈你〉
          </span>
          <span style={{ color: "var(--ink-text-normal)" }}>
            #{playerRank}
          </span>
          <span style={{ color: "var(--color-azurite)", fontWeight: 700 }}>
            {tab === "power" ? `⚡${sectPower}` : tab === "territory" ? `🏴${playerTerritoryCount}` : `📖${playerStudyScore}`}
          </span>
        </div>

        {/* 排行榜列表 */}
        <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3, marginBottom: 6 }}>
          {sortedFactions.map((f, idx) => {
            const fk = tab === "power" ? f.power : tab === "territory" ? f.territoryCount : f.studyScore;
            const isSelected = selectedFaction?.id === f.id;
            return (
              <div key={f.id} onClick={() => setSelectedFaction(isSelected ? null : f)}
                style={{
                  display: "flex", alignItems: "center", gap: 5, padding: "5px 8px",
                  borderRadius: 6, cursor: "pointer",
                  border: f.relation === "hostile" ? "1.5px solid var(--color-cinnabar)" : "1.5px solid transparent",
                  background: isSelected ? "rgba(45,80,117,0.06)" : f.defeated ? "rgba(79,112,65,0.08)" : "var(--paper-light)",
                  opacity: f.defeated ? 0.55 : 1, fontSize: 11,
                }}>
                <span style={{ fontSize: 12, minWidth: 18, color: idx < 3 ? "var(--color-gold, #D4A017)" : "var(--ink-light)", fontWeight: idx < 3 ? 700 : 400 }}>
                  {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                </span>
                <span style={{ fontSize: 15 }}>{f.icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: f.defeated ? "var(--color-bamboo)" : "#444", fontSize: 12 }}>
                    {f.name}
                    {f.defeated && <span style={{ color: "var(--color-bamboo)", marginLeft: 4, fontSize: 10 }}>✅已破</span>}
                    {f.relation === "hostile" && <span style={{ color: "var(--color-cinnabar)", marginLeft: 4, fontSize: 10 }}>⚠️</span>}
                  </div>
                  <div style={{ display: "flex", gap: 6, fontSize: 10, color: "var(--ink-light)" }}>
                    <span>{TAB_LABELS[tab].icon} {fk}</span>
                    <span style={{ color: PERSONALITY_COLORS[f.personality] }}>◉ {f.personality}</span>
                  </div>
                </div>
                {!f.defeated && (
                  <button onClick={(e) => { e.stopPropagation(); handleRetaliate(f); }}
                    style={{
                      padding: "3px 8px", borderRadius: 4, border: "none", fontSize: 10,
                      background: f.relation === "hostile" ? "var(--color-cinnabar)" : "var(--color-azurite)",
                      color: "#fff", cursor: "pointer", whiteSpace: "nowrap",
                    }}>
                    {f.relation === "hostile" ? "⚔反击" : "侦查"}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* 选中AI宗门详情 */}
        {selectedFaction && (
          <div style={{
            padding: "8px 10px", marginBottom: 6, borderRadius: 6,
            background: "rgba(45,80,117,0.04)", border: "1px solid var(--ink-border-thin)",
            fontSize: 11, textAlign: "left",
          }}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>
              {selectedFaction.icon} {selectedFaction.name}
              <span style={{ color: PERSONALITY_COLORS[selectedFaction.personality], marginLeft: 6, fontSize: 10 }}>
                ◉ {selectedFaction.personality}
              </span>
            </div>
            <div style={{ color: "var(--ink-tip-light)", lineHeight: 1.5 }}>
              {selectedFaction.lastNews || "暂无消息"}
            </div>
          </div>
        )}

        {msg && <div style={{ fontSize: 11, color: msg.includes("获胜") ? "var(--color-bamboo)" : "var(--color-cinnabar)", marginBottom: 4 }}>{msg}</div>}
        <button onClick={onClose}
          style={{ padding: "6px", borderRadius: 6, border: "1px solid var(--ink-border-thin)", background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 12, cursor: "pointer" }}>
          关闭
        </button>
      </div>

      {battleFaction && (
        <BattleTeamModal
          disciples={disciples}
          enemyPower={battleFaction.power}
          enemyName={battleFaction.name}
          enemyCount={3}
          onVictory={() => {
            const f = battleFaction;
            setBattleFaction(null);
            applyFactionBattleResult(f, true);
          }}
          onDefeat={() => {
            const f = battleFaction;
            setBattleFaction(null);
            applyFactionBattleResult(f, false);
          }}
          onClose={() => setBattleFaction(null)}
        />
      )}
    </div>
    </div>
  );
}
