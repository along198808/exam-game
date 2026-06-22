import { useState, useEffect, useRef, useCallback } from "react";
import type { Disciple } from "../data/types";

/* ── Config ── */
const MAX_VISIBLE = 12;

/* ── Colors by rank ── */
const RANK_STYLE: Record<string, { bg: string; border: string; glow: boolean }> = {
  outer: { bg: "rgba(106,138,90,0.2)", border: "#6A8A5A", glow: false },
  inner: { bg: "rgba(90,122,144,0.2)", border: "#5A7A90", glow: false },
  core:  { bg: "rgba(212,160,80,0.25)", border: "#D4A050", glow: true },
  elder: { bg: "rgba(212,160,80,0.3)",  border: "#D4A050", glow: true },
};

interface DotPos {
  id: string;
  x: number; y: number;
  tx: number; ty: number;
  speed: number;
  /** dwell timer: counts down in ms before moving again */
  dwell: number;
}

interface Props {
  disciples: Disciple[];
  onDiscipleClick?: (disciple: Disciple) => void;
}

// 天骄唯一样式映射
const SPECIAL_AVATAR_STYLE: Record<string, { img: string; label: string }> = {
  smq_sword: { img: "/images/SuMuqing.png", label: "苏慕晴" },
};

export default function DiscipleDots({ disciples, onDiscipleClick }: Props) {
  const roaming = disciples.filter((d) => d.status === "idle" && !d.garrisonBuilding);
  const display = roaming.slice(0, MAX_VISIBLE);

  const dotsRef = useRef<DotPos[]>([]);
  const [positions, setPositions] = useState<{ id: string; pctX: number; pctY: number }[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const pausedRef = useRef(false);

  // Initialize dots whenever display list changes
  useEffect(() => {
    dotsRef.current = display.map((d) => {
      const sx = 15 + Math.random() * 70;
      const sy = 15 + Math.random() * 70;
      const isTianjiao = d.specialType === "tianjiao";
      return {
        id: d.id,
        x: sx, y: sy,
        tx: 15 + Math.random() * 70,
        ty: 15 + Math.random() * 70,
        speed: isTianjiao ? 0.03 + Math.random() * 0.03 : 0.05 + Math.random() * 0.06,
        dwell: 0,
      };
    });
    setPositions(dotsRef.current.map((d) => ({ id: d.id, pctX: d.x, pctY: d.y })));
  }, [display.length === 0 ? 0 : display.map((d) => d.id).join(",")]); /* eslint-disable-line */

  // Animation loop
  useEffect(() => {
    let last = performance.now();
    let alive = true;
    const tick = (now: number) => {
      if (!alive) return;
      const dt = Math.min(now - last, 50);
      last = now;
      const arr = dotsRef.current;
      if (arr.length === 0) { requestAnimationFrame(tick); return; }

      for (const d of arr) {
        // 鼠标悬浮时暂停动画
        if (pausedRef.current || hoveredId === d.id) continue;

        // 拐点停留：到达目标后等待 2.5 秒再移动
        if (d.dwell > 0) {
          d.dwell -= dt;
          continue;
        }

        const dx = d.tx - d.x;
        const dy = d.ty - d.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 0.5) {
          // 到达目标 → 停留 2.5 秒后选新目标
          d.dwell = 2500;
          d.tx = 15 + Math.random() * 70;
          d.ty = 15 + Math.random() * 70;
        } else {
          const step = d.speed * (dt / 16);
          d.x += (dx / dist) * step;
          d.y += (dy / dist) * step;
        }
      }
      setPositions(arr.map((d) => ({ id: d.id, pctX: d.x, pctY: d.y })));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return () => { alive = false; };
  }, [hoveredId]);

  const handleDotClick = useCallback((e: React.MouseEvent | React.PointerEvent, d: Disciple) => {
    e.stopPropagation();
    e.preventDefault();
    onDiscipleClick?.(d);
  }, [onDiscipleClick]);

  if (display.length === 0) return null;

  return (
    <div style={{
      position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
      pointerEvents: "none", zIndex: 50,
    }}>
      <style>{`
        @keyframes pulseGlow {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 1; }
        }
        @keyframes tianjiaoGlow {
          0%, 100% { box-shadow: 0 0 6px rgba(212,160,80,0.3); }
          50% { box-shadow: 0 0 14px rgba(212,160,80,0.7); }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>
      {positions.map((p) => {
        const d = display.find((dd) => dd.id === p.id);
        if (!d) return null;
        const style = RANK_STYLE[d.rank] || RANK_STYLE.outer;
        const isTianjiao = d.specialType === "tianjiao";
        const isQicai = d.specialType === "qicai";
        const isHovered = hoveredId === d.id;
        const specialAv = d.specialUniqueId ? SPECIAL_AVATAR_STYLE[d.specialUniqueId] : undefined;
        const avatarSize = isTianjiao ? 34 : 28;

        return (
          <div
            key={d.id}
            onClick={(e) => handleDotClick(e, d)}
            onPointerDown={(e) => handleDotClick(e, d)}
            onMouseEnter={() => setHoveredId(d.id)}
            onMouseLeave={() => { setHoveredId(null); pausedRef.current = false; }}
            title={`${d.name} · ${d.rank}${d.garrisonBuilding ? ` · 驻守${d.garrisonBuilding}` : ""}`}
            style={{
              position: "absolute",
              left: `${p.pctX}%`,
              top: `${p.pctY}%`,
              transform: "translate(-50%, -50%)",
              pointerEvents: "auto",
              cursor: "pointer",
              userSelect: "none",
              zIndex: isTianjiao ? 15 : 10,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              // 增大点击热区：padding + 更宽的透明区域
              padding: "8px 12px",
            }}
          >
            {/* ── 头像容器（作为 glow + avatar 的定位基准） ── */}
            <div style={{
              position: "relative",
              width: avatarSize,
              height: avatarSize,
              flexShrink: 0,
            }}>
              {/* 天骄金色光晕：绝对居中于头像容器 */}
              {isTianjiao && (
                <div style={{
                  position: "absolute",
                  top: "50%", left: "50%",
                  transform: "translate(-50%, -50%)",
                  width: 48, height: 48,
                  borderRadius: "50%",
                  background: "rgba(212,160,80,0.15)",
                  animation: isHovered ? "none" : "pulseGlow 2s ease-in-out infinite",
                  pointerEvents: "none",
                }} />
              )}
              {/* 核心/长老光晕 */}
              {style.glow && !isTianjiao && (
                <div style={{
                  position: "absolute",
                  top: "50%", left: "50%",
                  transform: "translate(-50%, -50%)",
                  width: 36, height: 36,
                  borderRadius: "50%",
                  background: "rgba(212,160,80,0.15)",
                  animation: isHovered ? "none" : "pulseGlow 2s ease-in-out infinite",
                  pointerEvents: "none",
                }} />
              )}
              {/* 头像本身 */}
              <div style={{
                position: "relative",
                zIndex: 1,
                width: "100%",
                height: "100%",
                borderRadius: "50%",
                background: isTianjiao ? "linear-gradient(135deg,#D4A017,#F5D06A)" : style.bg,
                border: isTianjiao ? "2px solid #D4A017" : `1.5px solid ${style.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: isTianjiao ? 14 : 13,
                lineHeight: 1,
                boxShadow: isTianjiao
                  ? "0 0 10px rgba(212,160,80,0.5)"
                  : (style.glow ? "0 0 8px rgba(212,160,80,0.4)" : "none"),
                animation: isTianjiao && !isHovered ? "tianjiaoGlow 3s ease-in-out infinite" : undefined,
                overflow: "hidden",
              }}>
                {/* 天骄头像图片 */}
                {specialAv ? (
                  <img
                    src={specialAv.img}
                    alt={d.name}
                    loading="lazy"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = "none";
                      (e.target as HTMLImageElement).nextElementSibling?.classList.remove("hidden");
                    }}
                    style={{
                      width: "100%", height: "100%", objectFit: "cover",
                      borderRadius: "50%",
                      animation: "fadeIn 0.3s ease-in",
                    }}
                  />
                ) : null}
                {/* 兜底：图片加载失败或无特殊头像时显示emoji */}
                <span className={specialAv ? "hidden" : ""} style={{
                  display: specialAv ? "none" : "flex",
                  alignItems: "center", justifyContent: "center",
                  width: "100%", height: "100%",
                  fontSize: isTianjiao ? 14 : 13,
                }}>
                  {d.avatar || (isTianjiao ? "⭐" : isQicai ? "🔮" : "🧑")}
                </span>
              </div>
            </div>
            {/* 名字标签 */}
            <div style={{
              textAlign: "center", fontSize: isTianjiao ? 10 : 8, lineHeight: 1.1,
              color: isTianjiao ? "#D4A017" : "#6B5A45",
              fontWeight: isTianjiao ? 600 : 400,
              marginTop: isTianjiao ? 3 : 1,
              whiteSpace: "nowrap",
              pointerEvents: "none",
              textShadow: isTianjiao ? "0 0 4px rgba(212,160,23,0.3)" : "none",
            }}>
              {d.name}
            </div>
          </div>
        );
      })}
    </div>
  );
}
