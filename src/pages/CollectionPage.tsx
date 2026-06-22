import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { storage } from "../storage/LocalStorage";
import {
  EQUIPMENT_DEFS, REALMS, SUMUQIN_UNIQUE_ID, WENYUAN_UNIQUE_ID,
  getSoulCrystalCount, generateTransmigrator,
  pushSelfNews, generateSelfNews,
} from "../data/types";

type Tab = "tianjiao" | "qicai" | "realm" | "territory" | "equip";

const TABS: Record<Tab, { label: string; icon: string }> = {
  tianjiao: { label: "天骄", icon: "⭐" },
  qicai: { label: "奇才", icon: "🔮" },
  realm: { label: "境界", icon: "🌌" },
  territory: { label: "据点", icon: "🏴" },
  equip: { label: "装备", icon: "⚔️" },
};

function claimReward(key: string, stones: number): { stones: number; books: number } {
  if (localStorage.getItem(key) === "true") return { stones: 0, books: 0 };
  localStorage.setItem(key, "true");
  return { stones, books: 3 };
}

export default function CollectionPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("tianjiao");
  const [msg, setMsg] = useState("");
  const [showMistakeDungeon, setShowMistakeDungeon] = useState(false);

  const disciples = storage.getDisciples();
  const territories = storage.getTerritories();
  const progress = storage.getProgress();
  const cultExp = progress?.cultivationExp || 0;
  const inventory: string[] = JSON.parse(localStorage.getItem("game_equip_inventory") || "[]");

  const history: string[] = JSON.parse(localStorage.getItem("game_reprint_history") || "[]");
  const tjLabels: Record<string, string> = { [SUMUQIN_UNIQUE_ID]: "苏慕晴·剑心", [WENYUAN_UNIQUE_ID]: "文渊·文书" };
  const currentTj = disciples.filter(d => d.specialType === "tianjiao");

  /** 检查某个图鉴奖励是否已领取 */
  const isClaimed = (key: string) => localStorage.getItem(key) === "true";

  const qicaiTraits = [...new Set(disciples.filter(d => d.specialType === "qicai").map(d => d.trait).filter(Boolean))];
  const QICAI_LABELS: Record<string, string> = {
    t_qc_alch_forge: "器丹双绝", t_qc_mgmt_war: "治军有方", t_qc_wis_mgmt: "明心见性",
  };

  const doClaim = (key: string, stones: number, label: string) => {
    const r = claimReward(key, stones);
    if (r.stones === 0 && r.books === 0) { setMsg("已领取过奖励"); return; }
    const sect = storage.getSectState();
    sect.spiritStones += r.stones; sect.ancientBooks += r.books;
    storage.saveSectState(sect);
    setMsg(`${label}图鉴奖励：灵石+${r.stones} 古籍+${r.books}`);
    setTimeout(() => setMsg(""), 3000);
  };

  // ── 错题秘境 ──
  const hasTransmigrator = disciples.some(d => d.specialType === "transmigrator");
  const MISTAKE_KEY = "game_mistake_dungeon_today";
  const mistakeToday = localStorage.getItem(MISTAKE_KEY) === new Date().toISOString().slice(0, 10);
  const handleMistakeDungeon = () => {
    if (mistakeToday) { setMsg("今日已挑战过错题秘境"); setTimeout(() => setMsg(""), 2000); return; }
    if (!hasTransmigrator) { setMsg("需要至少1名转世者才能进入错题秘境"); setTimeout(() => setMsg(""), 2000); return; }
    localStorage.setItem(MISTAKE_KEY, new Date().toISOString().slice(0, 10));
    // 获得道心碎片奖励
    const cur = Number(localStorage.getItem("game_daoxin_fragment") ?? "0");
    localStorage.setItem("game_daoxin_fragment", String(cur + 3));
    // 概率掉落新转世者
    if (Math.random() < 0.3) {
      const existingNames = new Set(disciples.map(d => d.name));
      const tm = generateTransmigrator(existingNames);
      const updated = [...disciples, tm];
      storage.saveDisciples(updated);
      setMsg(`🌀 错题秘境中发现转世者「${tm.name}」加入宗门！道心碎片+3`);
      pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: tm.name }));
    } else {
      setMsg("错题秘境历练完成！道心碎片+3");
    }
    setTimeout(() => setMsg(""), 4000);
  };

  return (
    <div className="disciple-page">
      <div className="disciple-header">
        <button className="btn-back" onClick={() => navigate("/")}>← 返回首页</button>
        <h2>📚 收藏图鉴</h2>
        <span style={{ fontSize: 12, color: "var(--ink-light)" }}>收集进度</span>
      </div>

      <div style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
        {(Object.keys(TABS) as Tab[]).map((k) => (
          <button key={k} onClick={() => setTab(k)} style={{
            padding: "5px 12px", borderRadius: 5, border: tab === k ? "2px solid var(--color-azurite)" : "1px solid var(--border-soft)",
            background: tab === k ? "rgba(45,80,117,0.08)" : "var(--paper-light)",
            color: tab === k ? "var(--color-azurite)" : "var(--ink-light)",
            fontSize: 12, fontWeight: tab === k ? 700 : 400, cursor: "pointer",
          }}>{TABS[k].icon} {TABS[k].label}</button>
        ))}
      </div>

      {msg && <div style={{ padding: "6px 14px", borderRadius: 6, background: "rgba(45,80,117,0.08)", color: "var(--color-azurite)", fontSize: 12, marginBottom: 10 }}>{msg}</div>}

      {/* ⭐ 天骄图鉴 */}
      {tab === "tianjiao" && (
        <section>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <h3 style={{ fontSize: 15, margin: 0 }}>⭐ 天骄图鉴 ({history.length})</h3>
            <button onClick={() => doClaim("game_collection_tj", 200, "天骄")} disabled={history.length < 1 || isClaimed("game_collection_tj")}
              style={{ padding: "4px 12px", borderRadius: 4, border: "none", background: history.length >= 1 && !isClaimed("game_collection_tj") ? "#D4A017" : "#ccc", color: "#fff", fontSize: 11, cursor: history.length >= 1 && !isClaimed("game_collection_tj") ? "pointer" : "not-allowed" }}>
              {isClaimed("game_collection_tj") ? "✅ 已领取" : "领取奖励"}
            </button>
          </div>
          {history.length === 0 ? (
            <div style={{ padding: 20, textAlign: "center", color: "var(--ink-tip-light)", fontSize: 12 }}>尚未获得任何天骄</div>
          ) : history.map(id => {
            const label = tjLabels[id] || id;
            const inParty = currentTj.some(d => d.specialUniqueId === id);
            const soul = getSoulCrystalCount(id);
            return (
              <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 6, border: "1px solid rgba(212,160,23,0.3)", background: "rgba(212,160,23,0.04)", marginBottom: 6 }}>
                <span style={{ fontSize: 22 }}>⭐</span>
                <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: 13, color: "#D4A017" }}>{label}</div></div>
                <div style={{ fontSize: 11, color: "var(--ink-tip-light)" }}>{inParty ? "✅ 在场" : "📜 已记录"}  💎×{soul}</div>
              </div>
            );
          })}
        </section>
      )}

      {/* 🔮 奇才图鉴 */}
      {tab === "qicai" && (
        <section>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <h3 style={{ fontSize: 15, margin: 0 }}>🔮 奇才图鉴 ({qicaiTraits.length}/3)</h3>
            <button onClick={() => doClaim("game_collection_qc", 150, "奇才")} disabled={qicaiTraits.length < 3 || isClaimed("game_collection_qc")}
              style={{ padding: "4px 12px", borderRadius: 4, border: "none", background: qicaiTraits.length >= 3 && !isClaimed("game_collection_qc") ? "#7F77DD" : "#ccc", color: "#fff", fontSize: 11, cursor: qicaiTraits.length >= 3 && !isClaimed("game_collection_qc") ? "pointer" : "not-allowed" }}>
              {isClaimed("game_collection_qc") ? "✅ 已领取" : "领取奖励"}
            </button>
          </div>
          {["t_qc_alch_forge", "t_qc_mgmt_war", "t_qc_wis_mgmt"].map(t => (
            <div key={t} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 6, marginBottom: 6, border: qicaiTraits.includes(t) ? "1px solid rgba(127,119,221,0.3)" : "1px dashed var(--border-soft)", background: qicaiTraits.includes(t) ? "rgba(127,119,221,0.04)" : "transparent", opacity: qicaiTraits.includes(t) ? 1 : 0.4 }}>
              <span style={{ fontSize: 18 }}>{qicaiTraits.includes(t) ? "🔮" : "❓"}</span>
              <div style={{ flex: 1 }}><span style={{ fontWeight: 500, fontSize: 12, color: qicaiTraits.includes(t) ? "#7F77DD" : "var(--ink-light)" }}>{QICAI_LABELS[t] || t}</span></div>
              <span style={{ fontSize: 11, color: qicaiTraits.includes(t) ? "var(--color-bamboo)" : "var(--ink-tip-light)" }}>{qicaiTraits.includes(t) ? "✅" : "未解锁"}</span>
            </div>
          ))}
        </section>
      )}

      {/* 🌌 境界图鉴 */}
      {tab === "realm" && (
        <section>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <h3 style={{ fontSize: 15, margin: 0 }}>🌌 境界图鉴 ({REALMS.filter(r => cultExp >= r.minExp).length}/{REALMS.length})</h3>
            <button onClick={() => doClaim("game_collection_realm", 300, "境界")} disabled={cultExp < REALMS[REALMS.length - 1].minExp || isClaimed("game_collection_realm")}
              style={{ padding: "4px 12px", borderRadius: 4, border: "none", background: cultExp >= REALMS[REALMS.length - 1].minExp && !isClaimed("game_collection_realm") ? "var(--color-azurite)" : "#ccc", color: "#fff", fontSize: 11, cursor: cultExp >= REALMS[REALMS.length - 1].minExp && !isClaimed("game_collection_realm") ? "pointer" : "not-allowed" }}>
              {isClaimed("game_collection_realm") ? "✅ 已领取" : "领取奖励"}
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
            {REALMS.map(r => {
              const unlocked = cultExp >= r.minExp;
              return (
                <div key={r.name} style={{ padding: 10, borderRadius: 8, textAlign: "center", background: unlocked ? "var(--paper-light)" : "var(--paper-light)", border: unlocked ? "1.5px solid var(--color-azurite)" : "1px solid #eee", opacity: unlocked ? 1 : 0.5 }}>
                  <div style={{ fontSize: 24 }}>{unlocked ? r.icon : "❓"}</div>
                  <div style={{ fontSize: 11, fontWeight: 600 }}>{unlocked ? r.name : "???"}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 🏴 据点图鉴 */}
      {tab === "territory" && (
        <section>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <h3 style={{ fontSize: 15, margin: 0 }}>🏴 据点图鉴 ({territories.filter(t => t.conquered).length}/{territories.length})</h3>
            <button onClick={() => doClaim("game_collection_terr", 200, "据点")} disabled={territories.filter(t => t.conquered).length < territories.length || isClaimed("game_collection_terr")}
              style={{ padding: "4px 12px", borderRadius: 4, border: "none", background: territories.filter(t => t.conquered).length >= territories.length && !isClaimed("game_collection_terr") ? "#5A7A90" : "#ccc", color: "#fff", fontSize: 11, cursor: territories.filter(t => t.conquered).length >= territories.length && !isClaimed("game_collection_terr") ? "pointer" : "not-allowed" }}>
              {isClaimed("game_collection_terr") ? "✅ 已领取" : "领取奖励"}
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
            {territories.map(t => (
              <div key={t.id} style={{ padding: 6, borderRadius: 6, textAlign: "center", background: t.conquered ? "#E8F5E9" : "var(--paper-light)", border: t.conquered ? "1px solid #A5D6A7" : "1px solid #eee", fontSize: 10 }}>
                <div>{t.conquered ? t.icon : "❓"}</div>
                <div style={{ fontWeight: 600 }}>{t.conquered ? t.name : "???"}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ⚔️ 装备图鉴 */}
      {tab === "equip" && (
        <section>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <h3 style={{ fontSize: 15, margin: 0 }}>⚔️ 装备图鉴 ({new Set(inventory).size}/{EQUIPMENT_DEFS.length})</h3>
            <button onClick={() => doClaim("game_collection_equip", 150, "装备")} disabled={new Set(inventory).size < EQUIPMENT_DEFS.length || isClaimed("game_collection_equip")}
              style={{ padding: "4px 12px", borderRadius: 4, border: "none", background: new Set(inventory).size >= EQUIPMENT_DEFS.length && !isClaimed("game_collection_equip") ? "#378ADD" : "#ccc", color: "#fff", fontSize: 11, cursor: new Set(inventory).size >= EQUIPMENT_DEFS.length && !isClaimed("game_collection_equip") ? "pointer" : "not-allowed" }}>
              {isClaimed("game_collection_equip") ? "✅ 已领取" : "领取奖励"}
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {EQUIPMENT_DEFS.map(eq => {
              const owned = new Set(inventory).has(eq.id);
              return (
                <div key={eq.id} style={{ padding: 10, borderRadius: 8, textAlign: "center", background: owned ? "var(--paper-light)" : "var(--paper-light)", border: owned ? "1.5px solid var(--color-azurite)" : "1px solid #eee", opacity: owned ? 1 : 0.5 }}>
                  <div style={{ fontSize: 20 }}>{owned ? eq.icon : "❓"}</div>
                  <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>{owned ? eq.name : "???"}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 🌀 错题秘境入口 */}
      <div style={{ marginTop: 24, padding: "14px 16px", borderRadius: 8, border: "1px solid rgba(186,117,23,0.3)", background: "rgba(186,117,23,0.04)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: "#BA7517" }}>🌀 错题秘境</div>
            <div style={{ fontSize: 11, color: "var(--ink-light)", marginTop: 2 }}>
              {hasTransmigrator ? "转世者可进入，每日1次，奖励道心碎片+概率发现新转世者" : "需要至少1名转世者才能进入"}
            </div>
          </div>
          <button onClick={handleMistakeDungeon} disabled={!hasTransmigrator || mistakeToday}
            style={{ padding: "8px 20px", borderRadius: 6, border: "none", background: !hasTransmigrator || mistakeToday ? "#ccc" : "linear-gradient(135deg,#BA7517,#D4A017)", color: "#fff", fontSize: 12, fontWeight: 600, cursor: !hasTransmigrator || mistakeToday ? "not-allowed" : "pointer" }}>
            {mistakeToday ? "今日已挑战" : "进入秘境"}
          </button>
        </div>
      </div>
    </div>
  );
}
