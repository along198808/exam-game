import { storage } from "../storage/LocalStorage";
import type { Disciple } from "../data/types";
import { SUMUQIN_UNIQUE_ID, WENYUAN_UNIQUE_ID, SPECIAL_TYPE_LABELS, getSoulCrystalCount } from "../data/types";

interface Props {
  disciples: Disciple[];
  onClose: () => void;
}

const REWARD_STYLE = {
  overlay: {
    position: "fixed" as const, top: 0, left: 0, right: 0, bottom: 0,
    background: "rgba(0,0,0,0.5)", zIndex: 1000,
    display: "flex", alignItems: "center", justifyContent: "center", padding: 20,
  },
  modal: {
    maxWidth: 520, width: "100%", maxHeight: "80vh", overflowY: "auto" as const,
    background: "var(--paper-base)", borderRadius: 12,
    border: "1px solid var(--border-soft)", padding: "20px 24px",
    boxShadow: "0 8px 32px rgba(0,0,0,0.2)",
  },
  section: {
    padding: "12px 14px", borderRadius: 8, marginBottom: 10,
    border: "1px solid var(--border-soft)", background: "var(--paper-light)",
  },
  label: (color = "var(--ink-light)") => ({ fontSize: 11, color, marginBottom: 4 }),
  value: { fontSize: 13, fontWeight: 600, color: "var(--ink-text-normal)" },
};

export default function ReincarnationHall({ disciples, onClose }: Props) {
  const pt = storage.getCurrentPlaythrough();
  const snapshot = storage.getLastAscensionSnapshot();

  // 历史天骄
  const history: string[] = JSON.parse(localStorage.getItem("game_reprint_history") || "[]");
  const HIST_LABELS: Record<string, string> = {
    [SUMUQIN_UNIQUE_ID]: "苏慕晴·剑心",
    [WENYUAN_UNIQUE_ID]: "文渊·文书",
  };
  const currentTj = disciples.filter(d => d.specialType === "tianjiao");

  // 统计
  const totalQicai = disciples.filter(d => d.specialType === "qicai").length;
  const totalTianjiao = disciples.filter(d => d.specialType === "tianjiao").length;
  const totalTransmigrator = disciples.filter(d => d.specialType === "transmigrator").length;
  const recruitCount = storage.getRecruitCount();

  return (
    <div style={REWARD_STYLE.overlay} onClick={onClose}>
      <div style={REWARD_STYLE.modal} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: "var(--ink-text-normal)", display: "flex", alignItems: "center", gap: 8 }}>
            🏛️ 轮回祠堂
          </div>
          <button onClick={onClose} style={{ border: "none", background: "none", fontSize: 20, cursor: "pointer", color: "var(--ink-light)" }}>✕</button>
        </div>

        {/* 周目信息 */}
        <div style={REWARD_STYLE.section}>
          <div style={REWARD_STYLE.label()}>当前周目</div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span style={REWARD_STYLE.value}>第 {pt.playNumber} 周目</span>
              <span style={{ fontSize: 11, color: "var(--ink-tip-light)", marginLeft: 8 }}>
                始于 {pt.startDate}
              </span>
            </div>
            <span style={{ fontSize: 11, color: pt.ascended ? "var(--color-bamboo)" : "var(--ink-light)" }}>
              {pt.ascended ? "✅ 已飞升" : "进行中"}
            </span>
          </div>
        </div>

        {/* 天骄殿堂 */}
        <div style={REWARD_STYLE.section}>
          <div style={REWARD_STYLE.label()}>⭐ 天骄殿堂</div>
          {history.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--ink-tip-light)", padding: "8px 0" }}>
              尚未获得任何天骄。开局赠送苏慕晴后自动记录。
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {history.map(id => {
                const label = HIST_LABELS[id] || id;
                const inParty = currentTj.some(d => d.specialUniqueId === id);
                const soulCount = getSoulCrystalCount(id);
                return (
                  <div key={id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 8px", borderRadius: 6, background: "var(--paper-base)", border: "1px solid var(--border-soft)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 14 }}>⭐</span>
                      <span style={{ fontSize: 12, fontWeight: 500, color: "#D4A017" }}>{label}</span>
                      <span style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>{inParty ? "在场" : "已记录"}</span>
                    </div>
                    <div style={{ fontSize: 10, color: "var(--ink-light)" }}>
                      💎 天道碎片 ×{soulCount}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 统计面板 */}
        <div style={REWARD_STYLE.section}>
          <div style={REWARD_STYLE.label()}>📊 轮回统计</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 4 }}>
            <div style={{ padding: "8px 10px", borderRadius: 6, background: "var(--paper-base)", textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "#D4A017" }}>{totalTianjiao}</div>
              <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>天骄</div>
            </div>
            <div style={{ padding: "8px 10px", borderRadius: 6, background: "var(--paper-base)", textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "#7F77DD" }}>{totalQicai}</div>
              <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>奇才</div>
            </div>
            <div style={{ padding: "8px 10px", borderRadius: 6, background: "var(--paper-base)", textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "#BA7517" }}>{totalTransmigrator}</div>
              <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>转世者</div>
            </div>
            <div style={{ padding: "8px 10px", borderRadius: 6, background: "var(--paper-base)", textAlign: "center" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "var(--color-azurite)" }}>{recruitCount}</div>
              <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>保底进度</div>
            </div>
          </div>
        </div>

        {/* 传承说明 */}
        {snapshot && (
          <div style={{ fontSize: 11, color: "var(--ink-tip-light)", lineHeight: 1.6, padding: "8px 0" }}>
            上一周目传承：宗门等级 Lv.{snapshot.inheritedSectLevel} · 灵石 {snapshot.inheritedSpiritStones}💎 · 自选建筑保留
          </div>
        )}
      </div>
    </div>
  );
}
