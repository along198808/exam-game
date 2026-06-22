import { useState } from "react";

/**
 * 传记数据结构
 */
interface Biography {
  id: string;
  name: string;
  icon: string;
  /** 追踪条件：key和阈值 */
  trackKey: string;
  trackThreshold: number;
  /** 已追踪次数 */
  trackCount: number;
  /** 是否已解锁 */
  unlocked: boolean;
  /** 传记章节 */
  chapters: { title: string; text: string }[];
  /** 解锁奖励描述 */
  reward: string;
}

interface Props {
  biographies: Biography[];
  onClose: () => void;
  onClaimReward?: (bioId: string) => void;
}

const BIO_STYLE = {
  overlay: {
    position: "fixed" as const, top: 0, left: 0, right: 0, bottom: 0,
    background: "rgba(0,0,0,0.5)", zIndex: 1000,
    display: "flex", alignItems: "center", justifyContent: "center",
    padding: 20,
  },
  modal: {
    maxWidth: 560, width: "100%", maxHeight: "80vh", overflowY: "auto" as const,
    background: "var(--paper-base)", borderRadius: 12,
    border: "1px solid var(--border-soft)",
    padding: "20px 24px",
    boxShadow: "0 8px 32px rgba(0,0,0,0.2)",
  },
  title: { fontSize: 16, fontWeight: 600, color: "var(--ink-text-normal)", marginBottom: 16 },
  card: (color: string, unlocked: boolean): React.CSSProperties => ({
    padding: "14px 16px", borderRadius: 8, marginBottom: 10,
    border: unlocked ? `1.5px solid ${color}` : "1px solid var(--border-soft)",
    background: unlocked ? `${color}08` : "var(--paper-light)",
    opacity: unlocked ? 1 : 0.6,
    cursor: "pointer",
  }),
  progressBar: (pct: number, color: string): React.CSSProperties => ({
    height: 4, borderRadius: 2, background: "var(--border-soft)",
    marginTop: 8, overflow: "hidden",
  }),
  progressFill: (pct: number, color: string): React.CSSProperties => ({
    width: `${Math.min(pct, 100)}%`, height: "100%",
    background: `linear-gradient(90deg, ${color}, ${color}88)`,
    borderRadius: 2, transition: "width 0.3s",
  }),
};

const BIO_COLORS: Record<string, string> = {
  sumuqin: "#D4A017",
  qicai: "#7F77DD",
  transmigrator: "#BA7517",
};

export default function BiographyModal({ biographies, onClose, onClaimReward }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div style={BIO_STYLE.overlay} onClick={onClose}>
      <div style={BIO_STYLE.modal} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={BIO_STYLE.title}>📜 专属人物传记</div>
          <button onClick={onClose} style={{ border: "none", background: "none", fontSize: 20, cursor: "pointer", color: "var(--ink-light)" }}>✕</button>
        </div>
        <div style={{ fontSize: 12, color: "var(--ink-tip-light)", marginBottom: 14, lineHeight: 1.5 }}>
          特殊弟子专属传记，记录他们在修行路上的点点滴滴。完成特定事件收集即可解锁传记，解锁后获得永久增益。
        </div>

        {biographies.length === 0 && (
          <div style={{ textAlign: "center", padding: 30, color: "var(--ink-light)", fontSize: 13 }}>
            暂无传记可解锁。获得特殊弟子后，通过宗门经营和战斗提升传记进度。
          </div>
        )}

        {biographies.map((bio) => {
          const color = BIO_COLORS[bio.id] || "#888";
          const pct = bio.trackThreshold > 0 ? Math.min(bio.trackCount / bio.trackThreshold * 100, 100) : 0;
          const isExpanded = expandedId === bio.id;

          return (
            <div key={bio.id} style={BIO_STYLE.card(color, bio.unlocked)} onClick={() => setExpandedId(isExpanded ? null : bio.id)}>
              {/* 头部 */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 20 }}>{bio.icon}</span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: bio.unlocked ? color : "var(--ink-text-normal)" }}>
                      {bio.name} {bio.unlocked ? "✅" : ""}
                    </div>
                    <div style={{ fontSize: 10, color: "var(--ink-tip-light)", marginTop: 1 }}>
                      {bio.unlocked ? "已解锁" : `进度 ${bio.trackCount}/${bio.trackThreshold}`}
                    </div>
                  </div>
                </div>
                <div style={{ fontSize: 11, color: "var(--ink-light)" }}>
                  {bio.unlocked ? `🎁 ${bio.reward}` : `${Math.round(pct)}%`}
                </div>
              </div>

              {/* 进度条（未解锁时） */}
              {!bio.unlocked && (
                <div style={BIO_STYLE.progressBar(pct, color)}>
                  <div style={BIO_STYLE.progressFill(pct, color)} />
                </div>
              )}

              {/* 展开后的传记正文 */}
              {isExpanded && bio.unlocked && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border-soft)" }}>
                  {bio.chapters.map((ch, i) => (
                    <div key={i} style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color, marginBottom: 4 }}>
                        第{i + 1}章 · {ch.title}
                      </div>
                      <div style={{ fontSize: 12, lineHeight: 1.7, color: "var(--ink-text-normal)", whiteSpace: "pre-wrap" }}>
                        {ch.text}
                      </div>
                    </div>
                  ))}
                  {onClaimReward && (
                    <button onClick={() => onClaimReward(bio.id)} style={{
                      marginTop: 8, padding: "6px 20px", borderRadius: 6,
                      border: "none", background: `linear-gradient(135deg, ${color}, ${color}88)`,
                      color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer",
                    }}>
                      领取奖励 · {bio.reward}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
