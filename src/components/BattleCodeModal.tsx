import { useState, useMemo } from "react";
import type { SectSnapshot } from "../data/types";
import {
  createSnapshot, exportBattleCode, importBattleCode,
  getImportedSnapshots, saveImportedSnapshot, removeImportedSnapshot,
} from "../data/types";
import { storage } from "../storage/LocalStorage";

interface Props {
  disciples: { level: number; talent: number; rank: string; permanentPower?: number }[];
  territories: { conquered: boolean }[];
  onClose: () => void;
}

type Tab = "export" | "import" | "leaderboard";

export default function BattleCodeModal({ disciples, territories, onClose }: Props) {
  const [tab, setTab] = useState<Tab>("export");
  const [inputCode, setInputCode] = useState("");
  const [msg, setMsg] = useState("");
  const [snapshots, setSnapshots] = useState<SectSnapshot[]>(() => getImportedSnapshots());
  const [exportedCode, setExportedCode] = useState("");

  const sect = storage.getSectState();
  const progress = storage.getProgress();
  const stats = storage.getCumulativeStats();

  const sectPower = disciples.reduce((sum, d) => {
    const rankM = d.rank === "elder" ? 3 : d.rank === "core" ? 2 : d.rank === "inner" ? 1.5 : 1;
    return sum + d.level * d.talent * rankM + (d.permanentPower || 0);
  }, 0);

  const territoryCount = territories.filter((t) => t.conquered).length;
  const totalCorrect = stats.totalCorrect || 0;

  const handleExport = () => {
    const snapshot = createSnapshot(
      progress?.sectName || "我的宗门",
      progress?.nickname || "修士",
      sectPower,
      sect.level,
      territoryCount,
      totalCorrect,
    );
    const code = exportBattleCode(snapshot);
    setExportedCode(code);
    navigator.clipboard.writeText(code).then(() => {
      setMsg("✅ 战绩码已复制到剪贴板，可分享给好友");
      setTimeout(() => setMsg(""), 3000);
    }).catch(() => {
      setMsg("✅ 战绩码已生成，请手动复制");
      setTimeout(() => setMsg(""), 3000);
    });
  };

  const handleImport = () => {
    if (!inputCode.trim()) {
      setMsg("请输入战绩码");
      setTimeout(() => setMsg(""), 2000);
      return;
    }
    const snapshot = importBattleCode(inputCode.trim());
    if (!snapshot) {
      setMsg("❌ 战绩码无效或版本不匹配");
      setTimeout(() => setMsg(""), 2000);
      return;
    }
    const result = saveImportedSnapshot(snapshot);
    if (!result.success) {
      setMsg(`❌ ${result.reason}`);
      setTimeout(() => setMsg(""), 2000);
      return;
    }
    setSnapshots(getImportedSnapshots());
    setInputCode("");
    setMsg(`✅ 成功导入 ${snapshot.name} 的战绩`);
    setTimeout(() => setMsg(""), 2000);
  };

  const handleDelete = (index: number) => {
    removeImportedSnapshot(index);
    setSnapshots(getImportedSnapshots());
  };

  /** 混排排行榜：好友快照 + 当前玩家 */
  const leaderboard = useMemo(() => {
    const entries: { name: string; master: string; power: number; level: number; territories: number; study: number; isSelf?: boolean }[] = [];
    // 当前玩家
    entries.push({
      name: progress?.sectName || "我的宗门",
      master: progress?.nickname || "修士",
      power: sectPower,
      level: sect.level,
      territories: territoryCount,
      study: totalCorrect,
      isSelf: true,
    });
    // 好友快照
    for (const s of snapshots) {
      entries.push({
        name: s.name,
        master: s.master,
        power: s.power,
        level: s.level,
        territories: s.territories,
        study: s.study,
      });
    }
    // 按战力降序排列
    return entries.sort((a, b) => b.power - a.power);
  }, [snapshots, sectPower, sect.level, territoryCount, totalCorrect, progress]);

  const shareText = useMemo(() => {
    if (!exportedCode) return "";
    return `🏛️ 金融修仙传 · 宗门战绩分享
━━━━━━━━━━━━━━
宗门：${progress?.sectName || "我的宗门"}
宗主：${progress?.nickname || "修士"}
战力：⚡${sectPower}
等级：Lv.${sect.level}
据点：🏴${territoryCount}
学霸：📖${totalCorrect} 题
━━━━━━━━━━━━━━
战绩码：${exportedCode}
（复制到游戏中导入即可对比）`;
  }, [exportedCode, progress, sectPower, sect.level, territoryCount, totalCorrect]);

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 460, textAlign: "center", padding: "14px 16px", maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 22, marginBottom: 1 }}>🏛️</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 4 }}>宗门战绩 · 好友榜</div>

        {/* Tab */}
        <div style={{ display: "flex", gap: 4, justifyContent: "center", marginBottom: 8 }}>
          {(["export", "import", "leaderboard"] as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              style={{
                padding: "4px 12px", borderRadius: 4, border: tab === t ? "2px solid var(--color-azurite)" : "1px solid var(--ink-border-thin)",
                background: tab === t ? "rgba(45,80,117,0.08)" : "var(--paper-base)",
                color: tab === t ? "var(--color-azurite)" : "var(--ink-light)",
                fontSize: 11, fontWeight: tab === t ? 700 : 400, cursor: "pointer",
              }}>
              {t === "export" ? "📤 导出战绩" : t === "import" ? "📥 导入好友" : "🏆 好友榜"}
            </button>
          ))}
        </div>

        {/* 导出 */}
        {tab === "export" && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 11, color: "var(--ink-tip-light)" }}>
              一键生成宗门战绩码，分享给好友对比进度
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11, color: "var(--ink-text-normal)" }}>
              <div style={{ background: "var(--paper-light)", padding: "6px 8px", borderRadius: 4 }}>
                <div style={{ fontWeight: 600 }}>⚡ 战力</div>
                <div style={{ fontSize: 14, color: "var(--color-cinnabar)", fontWeight: 700 }}>{sectPower}</div>
              </div>
              <div style={{ background: "var(--paper-light)", padding: "6px 8px", borderRadius: 4 }}>
                <div style={{ fontWeight: 600 }}>📖 学霸值</div>
                <div style={{ fontSize: 14, color: "var(--color-azurite)", fontWeight: 700 }}>{totalCorrect}</div>
              </div>
              <div style={{ background: "var(--paper-light)", padding: "6px 8px", borderRadius: 4 }}>
                <div style={{ fontWeight: 600 }}>🏴 据点数</div>
                <div style={{ fontSize: 14, color: "var(--color-bamboo)", fontWeight: 700 }}>{territoryCount}</div>
              </div>
              <div style={{ background: "var(--paper-light)", padding: "6px 8px", borderRadius: 4 }}>
                <div style={{ fontWeight: 600 }}>🏛️ 宗门等级</div>
                <div style={{ fontSize: 14, color: "#D4A017", fontWeight: 700 }}>Lv.{sect.level}</div>
              </div>
            </div>
            <button onClick={handleExport}
              style={{ padding: "8px", borderRadius: 5, border: "none", background: "var(--color-azurite)", color: "#fff", fontSize: 12, cursor: "pointer", fontWeight: 700 }}>
              📤 生成并复制战绩码
            </button>
            {exportedCode && (
              <div style={{ fontSize: 10, color: "var(--ink-tip-light)", wordBreak: "break-all", background: "var(--paper-light)", padding: "6px 8px", borderRadius: 4 }}>
                <div style={{ fontWeight: 600, marginBottom: 2 }}>分享文案（已复制）：</div>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 9, margin: 0, lineHeight: 1.4 }}>{shareText}</pre>
              </div>
            )}
          </div>
        )}

        {/* 导入 */}
        {tab === "import" && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11, color: "var(--ink-tip-light)" }}>
              粘贴好友分享的战绩码，加入好友榜
            </div>
            <textarea value={inputCode} onChange={(e) => setInputCode(e.target.value)}
              placeholder="在此粘贴战绩码..."
              rows={3}
              style={{ width: "100%", padding: "6px 8px", borderRadius: 4, border: "1px solid var(--ink-border-thin)", fontSize: 10, resize: "none", background: "var(--paper-base)", color: "var(--ink-text-normal)", fontFamily: "monospace", boxSizing: "border-box" }} />
            <button onClick={handleImport}
              style={{ padding: "6px", borderRadius: 5, border: "none", background: "var(--color-bamboo)", color: "#fff", fontSize: 11, cursor: "pointer", fontWeight: 700 }}>
              📥 导入
            </button>
            {snapshots.length > 0 && (
              <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>
                已导入 {snapshots.length} 个好友宗门
              </div>
            )}
          </div>
        )}

        {/* 好友榜 */}
        {tab === "leaderboard" && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, overflowY: "auto", marginBottom: 4 }}>
            {leaderboard.length === 1 && (
              <div style={{ fontSize: 11, color: "var(--ink-tip-light)", padding: 16 }}>
                暂无好友数据，先导入好友战绩码
              </div>
            )}
            {leaderboard.map((entry, idx) => (
              <div key={idx} style={{
                display: "flex", alignItems: "center", gap: 5, padding: "5px 8px",
                borderRadius: 5,
                border: entry.isSelf ? "2px solid #D4A017" : "1px solid var(--ink-border-thin)",
                background: entry.isSelf ? "rgba(212,160,23,0.06)" : "var(--paper-light)",
                fontSize: 11,
              }}>
                <span style={{ fontSize: 12, minWidth: 18, fontWeight: idx < 3 ? 700 : 400, color: idx === 0 ? "#D4A017" : idx === 1 ? "#A0A0A0" : idx === 2 ? "#CD7F32" : "var(--ink-light)" }}>
                  {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, color: entry.isSelf ? "#8B6914" : "var(--ink-text-normal)", fontSize: 12 }}>
                    {entry.name}{entry.isSelf && <span style={{ color: "#D4A017", fontSize: 9, marginLeft: 4 }}>〈你〉</span>}
                  </div>
                  <div style={{ fontSize: 9, color: "var(--ink-tip-light)", display: "flex", gap: 4 }}>
                    <span>⚡{entry.power}</span>
                    <span>🏴{entry.territories}</span>
                    <span>📖{entry.study}</span>
                    <span>Lv.{entry.level}</span>
                    <span>@{entry.master}</span>
                  </div>
                </div>
                {!entry.isSelf && (
                  <button onClick={() => {
                    const idx = snapshots.findIndex((s) => s.name === entry.name && s.power === entry.power);
                    if (idx >= 0) handleDelete(idx);
                  }}
                    style={{ padding: "2px 6px", borderRadius: 3, border: "none", background: "rgba(158,43,37,0.1)", color: "var(--color-cinnabar)", fontSize: 9, cursor: "pointer" }}>
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {msg && <div style={{ fontSize: 10, color: msg.includes("✅") ? "var(--color-bamboo)" : "var(--color-cinnabar)", marginTop: 4 }}>{msg}</div>}
        <button onClick={onClose}
          style={{ padding: "5px", borderRadius: 5, border: "1px solid var(--ink-border-thin)", background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 11, cursor: "pointer", marginTop: 4 }}>
          关闭
        </button>
      </div>
    </div>
  );
}
