import { useState } from "react";
import { storage } from "../storage/LocalStorage";
import {
  type Disciple, type SkillBranch, type SkillNodeDef,
  BRANCH_LABELS, getSkillTree, getSkillNode,
  getActualBookCost, canUnlockSkill, getMaxSkillPoints,
} from "../data/types";

const BRANCH_ICONS: Record<SkillBranch, string> = {
  speculation: "📖", alchemy: "💊", forge: "⚒️", fieldwork: "🌍",
};
const TIER_LABELS: Record<string, string> = { basic: "基础", advanced: "进阶", ultimate: "终极" };
const TIER_COLORS: Record<string, string> = { basic: "#888780", advanced: "var(--color-azurite)", ultimate: "var(--color-cinnabar)" };

interface Props {
  disciple: Disciple;
  onClose: () => void;
  onUpdate: (updated: Disciple) => void;
}

export default function SkillTreePanel({ disciple, onClose, onUpdate }: Props) {
  const [branch, setBranch] = useState<SkillBranch>("speculation");
  const [msg, setMsg] = useState("");
  const sect = storage.getSectState();
  const nodes = getSkillTree(branch);
  const maxPoints = getMaxSkillPoints(disciple.level);

  const handleUnlock = (node: SkillNodeDef) => {
    const check = canUnlockSkill(disciple, node, sect.level);
    if (!check.ok) { setMsg(check.reason); setTimeout(() => setMsg(""), 2000); return; }

    const cost = getActualBookCost(node.ancientBookCost, disciple.comprehension);
    if (sect.ancientBooks < cost) {
      setMsg(`古籍不足！需要 ${cost} 本，当前 ${sect.ancientBooks}`);
      setTimeout(() => setMsg(""), 2000);
      return;
    }

    // 扣除古籍和技能点
    sect.ancientBooks -= cost;
    storage.saveSectState(sect);

    const updated: Disciple = {
      ...disciple,
      skills: [...disciple.skills, node.id],
      skillPoints: disciple.skillPoints - node.skillPointCost,
    };
    const allD = storage.getDisciples().map((d) => d.id === disciple.id ? updated : d);
    storage.saveDisciples(allD);
    onUpdate(updated);
    setMsg(`✅ 参悟「${node.name}」成功！`);
    setTimeout(() => setMsg(""), 2000);
  };

  return (
    <div className="breakthrough-overlay" onClick={onClose}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 520, textAlign: "left", padding: "20px 24px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <span style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)" }}>
            🧘 {disciple.name} · 功法推演
          </span>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer", color: "var(--ink-light)" }}>✕</button>
        </div>

        {/* 状态栏 */}
        <div style={{ display: "flex", gap: 16, fontSize: 12, color: "var(--ink-tip-light)", marginBottom: 12, padding: "8px 12px", background: "var(--paper-light)", borderRadius: 8 }}>
          <span>📚 古籍 {sect.ancientBooks}</span>
          <span>⚡ 技能点 {disciple.skillPoints}/{maxPoints}</span>
          <span>🏛️ 宗门 Lv.{sect.level}</span>
          <span style={{ marginLeft: "auto" }}>
            {disciple.skills.length > 0 && (
              <button onClick={() => {
                const raw = localStorage.getItem("game_respec_count");
                const count = raw ? Number(raw) : 0;
                const costs = [0, 50, 100];
                const cost = count < costs.length ? costs[count] : costs[costs.length - 1];
                if (sect.ancientBooks < cost) {
                  setMsg(`古籍不足！洗点需要 ${cost} 本古籍，当前 ${sect.ancientBooks}`);
                  setTimeout(() => setMsg(""), 2000);
                  return;
                }
                if (!confirm(`重置所有技能节点？本次需要 ${cost === 0 ? "免费" : cost + "本古籍"}，已参悟的技能点将全部返还。`)) return;
                sect.ancientBooks -= cost;
                storage.saveSectState(sect);
                const totalSpent = disciple.skills.length; // 每节点消耗1技能点
                const updated = {
                  ...disciple,
                  skills: [],
                  skillPoints: disciple.skillPoints + totalSpent,
                };
                const allD = storage.getDisciples().map((d) => d.id === disciple.id ? updated : d);
                storage.saveDisciples(allD);
                onUpdate(updated);
                localStorage.setItem("game_respec_count", String(count + 1));
                setMsg(`🔄 洗点完成！返还 ${totalSpent} 技能点${cost === 0 ? "（首次免费）" : ""}`);
                setTimeout(() => setMsg(""), 2000);
              }}
                style={{
                  padding: "2px 8px", borderRadius: 4, border: "1px solid var(--color-cinnabar)",
                  background: "transparent", color: "var(--color-cinnabar)", fontSize: 10, cursor: "pointer",
                }}>
                🔄 洗点
              </button>
            )}
          </span>
        </div>

        {/* 分支切换 */}
        <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
          {(Object.entries(BRANCH_LABELS) as [SkillBranch, string][]).map(([k, v]) => (
            <button key={k} onClick={() => setBranch(k)}
              style={{
                flex: 1, padding: "6px 8px", borderRadius: 6, border: branch === k ? "2px solid var(--color-azurite)" : "1px solid #ddd",
                background: branch === k ? "var(--paper-light)" : "#fff", cursor: "pointer", fontSize: 12, fontWeight: branch === k ? 700 : 400,
              }}>
              {BRANCH_ICON[k]} {v}
            </button>
          ))}
        </div>

        {/* 节点列表 */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 300, overflowY: "auto" }}>
          {nodes.map((node) => {
            const unlocked = disciple.skills.includes(node.id);
            const check = canUnlockSkill(disciple, node, sect.level);
            const cost = getActualBookCost(node.ancientBookCost, disciple.comprehension);
            const canAfford = sect.ancientBooks >= cost && check.ok;
            return (
              <div key={node.id} style={{
                display: "flex", alignItems: "center", gap: 8, padding: "8px 12px",
                borderRadius: 8, border: unlocked ? "1.5px solid var(--color-cinnabar)" : "1px solid #eee",
                background: unlocked ? "var(--paper-light)" : canAfford ? "rgba(79,112,65,0.04)" : "var(--paper-light)",
                opacity: unlocked ? 1 : canAfford ? 1 : 0.6,
              }}>
                <div style={{ width: 4, height: 24, borderRadius: 2, background: TIER_COLORS[node.tier], flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "#333" }}>
                    {node.name}
                    <span style={{ fontSize: 10, color: TIER_COLORS[node.tier], marginLeft: 6 }}>
                      {TIER_LABELS[node.tier]}
                    </span>
                    {unlocked && <span style={{ fontSize: 10, color: "var(--color-cinnabar)", marginLeft: 6 }}>✅ 已参悟</span>}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--ink-tip-light)", marginTop: 2 }}>{node.desc}</div>
                  <div style={{ fontSize: 10, color: "#aaa", marginTop: 2 }}>
                    📜×{cost} ⚡×{node.skillPointCost}
                    {!unlocked && !check.ok && <span style={{ color: "var(--color-cinnabar)", marginLeft: 6 }}>⚠️ {check.reason}</span>}
                  </div>
                </div>
                {!unlocked && (
                  <button onClick={() => handleUnlock(node)}
                    disabled={!canAfford}
                    style={{
                      padding: "6px 12px", borderRadius: 6, border: "none", fontSize: 12,
                      background: canAfford ? "var(--color-azurite)" : "var(--border-soft)", color: canAfford ? "#fff" : "var(--ink-light)",
                      cursor: canAfford ? "pointer" : "not-allowed", whiteSpace: "nowrap",
                      minHeight: 36,
                    }}>
                    参悟
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* 提示 */}
        {msg && <div style={{ marginTop: 8, fontSize: 12, color: msg.includes("✅") ? "var(--color-bamboo)" : "var(--color-cinnabar)", textAlign: "center" }}>{msg}</div>}
      </div>
    </div>
  );
}
