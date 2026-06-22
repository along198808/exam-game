/**
 * BattleTeamModal — 出战选人弹窗
 *
 * 功能：
 *   - 列出可出战弟子（非驻守/非任务中/冷却中灰化）
 *   - 展示每人的 ATK/DEF/SPD/HP 战斗四维
 *   - 限定 3-5 人出战
 *   - 天骄显示免疫冷却标识
 *   - 确认后执行战斗，展示战斗结果
 */
import { useState, useCallback, useEffect, useRef } from "react";
import type { Disciple } from "../data/types";
import { SUMUQIN_UNIQUE_ID, WENYUAN_UNIQUE_ID } from "../data/types";
import { getCombatStats, resolveBattle, isDiscipleOnCooldown, getRemainingCooldownSeconds, generateEnemyUnits, setMultipleCooldowns, type CombatStats, type BattleResult } from "../data/calcCombatStats";
import { recordBattleDefeat, recordBattleVictory } from "../data/types";

interface Props {
  /** 所有弟子 */
  disciples: Disciple[];
  /** 敌方战力（据点所需战力 / 天妖塔战力） */
  enemyPower: number;
  /** 敌方名称 */
  enemyName: string;
  /** 敌方人数 */
  enemyCount?: number;
  /** 关闭回调 */
  onClose: () => void;
  /** 战斗胜利回调（带回参战弟子和战果） */
  onVictory: (survivorIds: string[], result: BattleResult) => void;
  /** 战斗失败回调 */
  onDefeat: (participantIds: string[], result: BattleResult) => void;
}

const TIANJIAO_SET = new Set([SUMUQIN_UNIQUE_ID, WENYUAN_UNIQUE_ID]);
const TEAM_MIN = 3;
const TEAM_MAX = 5;

export default function BattleTeamModal({
  disciples, enemyPower, enemyName, enemyCount = 3,
  onClose, onVictory, onDefeat,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [battling, setBattling] = useState(false);
  const [result, setResult] = useState<BattleResult | null>(null);
  const [currentRound, setCurrentRound] = useState(-1);
  const [animating, setAnimating] = useState(false);
  const [enemies, setEnemies] = useState<{name: string; stats: CombatStats}[]>([]);
  const logEndRef = useRef<HTMLDivElement>(null);

  // 每回合自动滚动日志到底部
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentRound]);

  // 过滤可出战弟子 + 排序：天骄 > 奇才 > 普通 > 攻击力降序
  const available = disciples
    .filter(d => d.status === "idle" && !d.garrisonBuilding)
    .sort((a, b) => {
      const order: Record<string, number> = { tianjiao: 0, qicai: 1, normal: 2, transmigrator: 3 };
      const aT = a.specialType || "normal";
      const bT = b.specialType || "normal";
      if ((order[aT] ?? 2) !== (order[bT] ?? 2)) return (order[aT] ?? 2) - (order[bT] ?? 2);
      // 同类型按攻击力降序
      const aAtk = getCombatStats(a).atk;
      const bAtk = getCombatStats(b).atk;
      return bAtk - aAtk;
    });
  const unavailable = disciples.filter(d => d.status !== "idle" || d.garrisonBuilding);

  const toggle = useCallback((id: string) => {
    if (battling || result) return;
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < TEAM_MAX) {
        next.add(id);
      }
      return next;
    });
  }, [battling, result]);

  const selected = available.filter(d => selectedIds.has(d.id));
  const canFight = selectedIds.size >= TEAM_MIN;

  const doBattle = useCallback(() => {
    if (selectedIds.size < TEAM_MIN) return;
    setBattling(true);

    // 生成敌方
    const enemyUnits = generateEnemyUnits(enemyPower, enemyCount);
    setEnemies(enemyUnits);

    // 执行战斗
    const battleResult = resolveBattle(selected, enemyUnits);

    // 设置冷却 + 审计地狱追踪（战败时）
    if (!battleResult.victory) {
      setMultipleCooldowns(selected);
      recordBattleDefeat();
    } else {
      recordBattleVictory();
    }

    setBattling(false);
    setResult(battleResult);
    setCurrentRound(0);
    setAnimating(true);
  }, [selected, selectedIds.size, enemyPower, enemyCount]);

  // ── 逐回合动画驱动 ──
  useEffect(() => {
    if (!animating || !result) return;
    if (currentRound >= result.rounds.length - 1) {
      setAnimating(false);
      return;
    }
    const id = setTimeout(() => {
      setCurrentRound(r => r + 1);
    }, 1200); // 1.2秒一回合，足够看清动作
    return () => clearTimeout(id);
  }, [animating, currentRound, result]);

  const handleConfirm = useCallback(() => {
    if (!result) return;
    const participantIds = selected.map(d => d.id);
    if (result.victory) {
      onVictory(result.survivorIds, result);
    } else {
      onDefeat(participantIds, result);
    }
  }, [result, selected, onVictory, onDefeat]);

  // ── 渲染弟子卡片 ──
  const renderDisciple = (d: Disciple) => {
    const isSelected = selectedIds.has(d.id);
    const onCooldown = isDiscipleOnCooldown(d);
    const isTianjiao = !!(d.specialUniqueId && TIANJIAO_SET.has(d.specialUniqueId));
    const cdRemaining = onCooldown ? getRemainingCooldownSeconds(d) : 0;
    const canSelect = !onCooldown && !battling && !result;

    const stats = getCombatStats(d);

    return (
      <div key={d.id} onClick={() => canSelect && toggle(d.id)} style={{
        display: "flex", alignItems: "center", gap: 8, padding: "6px 8px",
        borderRadius: 6, cursor: canSelect ? "pointer" : "not-allowed",
        background: isSelected ? "rgba(212,160,23,0.12)" : "transparent",
        border: isSelected ? "1px solid #D4A017" : "1px solid transparent",
        opacity: onCooldown ? 0.45 : 1,
        transition: "all 0.15s",
      }}>
        {/* 勾选框 */}
        <div style={{
          width: 18, height: 18, borderRadius: 3, flexShrink: 0,
          border: `2px solid ${isSelected ? "#D4A017" : "var(--border-soft)"}`,
          background: isSelected ? "#D4A017" : "transparent",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "#fff", fontSize: 11, fontWeight: 700,
        }}>
          {isSelected ? "✓" : ""}
        </div>
        {/* 头像 & 名称 */}
        <div style={{ flexShrink: 0, width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {d.avatar && (d.avatar.startsWith("/") || d.specialUniqueId?.includes("smq"))
            ? <img src={d.avatar.startsWith("/") ? d.avatar : "/images/SuMuqing.png"} alt={d.name}
                style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} />
            : <span style={{ fontSize: 20 }}>{d.avatar}</span>
          }
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ fontSize: 13, fontWeight: 500, color: "var(--ink-text-normal)" }}>{d.name}</span>
            {isTianjiao && <span style={{ fontSize: 10, color: "#D4A017", fontWeight: 600 }}>⭐天骄</span>}
            {d.specialType === "qicai" && <span style={{ fontSize: 9, color: "#7F77DD", fontWeight: 600, border: "1px solid #7F77DD", borderRadius: 3, padding: "0 4px" }}>奇才</span>}
          </div>
          {/* 战斗四维 */}
          <div style={{ display: "flex", gap: 8, fontSize: 11, color: "var(--ink-text-normal)", marginTop: 2, fontWeight: 500 }}>
            <span>⚔{stats.atk}</span>
            <span>🛡{stats.def}</span>
            <span>💨{stats.spd}</span>
            <span>❤{stats.hp}</span>
            <span style={{ color: "var(--color-ochre)" }}>{stats.element}</span>
          </div>
        </div>
        {/* 冷却提示 */}
        {onCooldown && cdRemaining > 0 && (
          <span style={{ fontSize: 9, color: "var(--color-cinnabar)", flexShrink: 0 }}>
            ⏳{cdRemaining}s
          </span>
        )}
      </div>
    );
  };

  // ── 获取当前回合攻击方/防守方索引（用于定位头像） ──
  const getRoundActors = useCallback((roundIdx: number) => {
    if (!result || roundIdx < 0 || roundIdx >= result.rounds.length) return null;
    const r = result.rounds[roundIdx];
    const allyIdx = selected.findIndex(d => d.name === r.attackerName);
    const enemyIdx = enemies.findIndex(e => e.name === r.defenderName);
    const isAllyAttacking = allyIdx >= 0;
    return {
      attackerIsEnemy: !isAllyAttacking,
      attackerIdx: isAllyAttacking ? allyIdx : enemies.findIndex(e => e.name === r.attackerName),
      defenderIdx: isAllyAttacking ? enemyIdx : selected.findIndex(d => d.name === r.defenderName),
      isCounter: r.description.includes("准则压制") || r.description.includes("准则相悖"),
    };
  }, [result, selected, enemies]);

  // ── Avatar render helper ──
  const renderAvatar = (d: Disciple, size = 44, isTianjiao = false, key?: string) => {
    const imgSrc = d.avatar && (d.avatar.startsWith("/") || d.specialUniqueId?.includes("smq"))
      ? (d.avatar.startsWith("/") ? d.avatar : "/images/SuMuqing.png")
      : null;
    return (
      <div key={key || d.id} style={{
        width: size, height: size, borderRadius: "50%", overflow: "hidden", flexShrink: 0,
        border: isTianjiao ? "2px solid #D4A017" : "2px solid var(--border-soft)",
        boxShadow: isTianjiao ? "0 0 8px rgba(212,160,23,0.5)" : "none",
        display: "flex", alignItems: "center", justifyContent: "center",
        background: "var(--paper-light)",
      }}>
        {imgSrc
          ? <img src={imgSrc} alt={d.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <span style={{ fontSize: size * 0.45 }}>{d.avatar || "🧑"}</span>
        }
      </div>
    );
  };

  const renderEnemyAvatar = (name: string, idx: number, size = 44) => (
    <div key={`enemy_${idx}`} style={{
      width: size, height: size, borderRadius: "50%", overflow: "hidden", flexShrink: 0,
      border: "2px solid var(--color-cinnabar)",
      background: "rgba(227,75,74,0.1)",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.4, color: "var(--color-cinnabar)", fontWeight: 600,
    }}>
      👹
    </div>
  );

  // ── 战斗结果展示 ──
  if (result) {
    const allDone = !animating && currentRound >= 0;
    const actors = getRoundActors(currentRound);

    // 只有战斗结束后才计算阵亡单位
    const deadEnemyNames = allDone
      ? new Set(result.rounds.filter(r => r.defenderHpLeft <= 0).map(r => r.defenderName))
      : new Set<string>();

    return (
      <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
        <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 480, width: "92%", background: "var(--paper-base)", borderRadius: 8, boxShadow: "0 4px 20px rgba(0,0,0,0.2)" }}>
          <div style={{ padding: 14 }}>
            {/* ── 阵营 VS 布局 ── */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, minHeight: 120 }}>
              {/* 我方 */}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center", flex: 1 }}>
                {selected.map(d => {
                  const isTianjiao = !!(d.specialUniqueId && TIANJIAO_SET.has(d.specialUniqueId));
                  const isAttacking = actors && !actors.attackerIsEnemy && selected.findIndex(s => s.id === d.id) === actors.attackerIdx;
                  const isDefending = actors && actors.attackerIsEnemy && selected.findIndex(s => s.id === d.id) === actors.defenderIdx;
                  const attackShift = isAttacking ? "translateX(28px)" : "translateX(0px)";
                  return (
                    <div key={d.id} style={{
                      transition: "transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)",
                      transform: attackShift,
                    }}>
                      {renderAvatar(d, 44, isTianjiao)}
                      <div style={{ fontSize: 9, textAlign: "center", marginTop: 2, color: "var(--ink-light)", maxWidth: 44, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</div>
                    </div>
                  );
                })}
              </div>

              {/* VS */}
              <div style={{
                flexShrink: 0, width: 40, height: 40, borderRadius: "50%",
                background: currentRound >= 0 && !actors?.attackerIsEnemy
                  ? "linear-gradient(135deg, #D4A017, #F5D06A)"
                  : "linear-gradient(135deg, var(--color-cinnabar), var(--color-ochre))",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 14, fontWeight: 700, color: "#fff", margin: "0 6px",
                transition: "background 0.3s",
              }}>
                {currentRound >= 0 ? "⚔" : "VS"}
              </div>

              {/* 敌方 */}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center", flex: 1 }}>
                {enemies.map((e, i) => {
                  const isDead = deadEnemyNames.has(e.name);
                  const isAttacking = actors && actors.attackerIsEnemy && i === actors.attackerIdx;
                  const isDefending = actors && !actors.attackerIsEnemy && i === actors.defenderIdx;
                  const isCounterRound = actors?.isCounter && isDefending;
                  const showDead = allDone && isDead;
                  const shakeX = currentRound >= 0 && isDefending ? (isCounterRound ? 8 : 4) : 0;
                  return (
                    <div key={`e_${i}`} style={{
                      transition: "transform 0.15s ease",
                      transform: !showDead && isAttacking ? "translateX(-20px)" : (!showDead && isDefending && currentRound >= 0 ? `translateX(${shakeX}px)` : "translateX(0px)"),
                      opacity: showDead ? 0.2 : 1,
                      filter: showDead ? "grayscale(1)" : "none",
                    }}>
                      <div style={{
                        borderRadius: "50%",
                        boxShadow: isCounterRound ? "0 0 16px 4px rgba(226,75,74,0.7)" : isDefending && currentRound >= 0 ? "0 0 8px 2px rgba(226,75,74,0.3)" : "none",
                        transition: "box-shadow 0.15s",
                      }}>
                        {renderEnemyAvatar(e.name, i, 44)}
                      </div>
                      <div style={{ fontSize: 9, textAlign: "center", marginTop: 2, color: showDead ? "var(--ink-tip-light)" : (isCounterRound ? "var(--color-cinnabar)" : "var(--ink-light)"), maxWidth: 44, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: isCounterRound ? 600 : 400 }}>
                        {showDead ? `${e.name} 💀` : e.name}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── 当前回合文字 ── */}
            {currentRound >= 0 && currentRound < result.rounds.length && (
              <div style={{
                textAlign: "center", fontSize: 12, color: "var(--ink-text-normal)",
                padding: "6px 0", marginBottom: 6,
                background: "rgba(212,160,23,0.06)", borderRadius: 6,
                fontWeight: 500,
              }}>
                {animating ? "⚔ 战斗中..." : result.rounds[currentRound].description}
              </div>
            )}

            {/* ── 战报日志（滚动显示已完成回合） ── */}
            <div style={{
              maxHeight: 180, overflowY: "auto", fontSize: 11,
              background: "var(--paper-bg)", borderRadius: 6, padding: "6px 10px",
              border: "1px solid var(--ink-border-thin)",
              lineHeight: 1.7,
            }}>
              {currentRound < 0 && !animating && (
                <div style={{ textAlign: "center", color: "var(--ink-tip-light)", padding: 10 }}>
                  战斗开始...
                </div>
              )}
              {result.rounds.slice(0, currentRound + 1).map((r, i) => (
                <div key={i} style={{
                  color: r.damage > 60 ? "var(--color-cinnabar)" : "var(--ink-text-normal)",
                  opacity: i === currentRound ? 1 : 0.6,
                }}>
                  {`第${i + 1}回：${r.description}`}
                </div>
              ))}
              <div ref={logEndRef} />
            </div>

            {/* ── 结束按钮 ── */}
            {allDone && (
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button onClick={handleConfirm} style={{
                  flex: 1, padding: "8px 0", borderRadius: 6, border: "none",
                  background: result.victory ? "var(--color-bamboo)" : "var(--color-cinnabar)",
                  color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer",
                }}>
                  {result.victory ? "✅ 确认占领" : "💀 重整旗鼓"}
                </button>
                <button onClick={onClose} style={{
                  padding: "8px 16px", borderRadius: 6, border: "1px solid var(--border-soft)",
                  background: "var(--paper-light)", color: "var(--ink-text-normal)",
                  fontSize: 12, cursor: "pointer",
                }}>
                  关闭
                </button>
              </div>
            )}
            {!allDone && (
              <div style={{ textAlign: "center", marginTop: 8, fontSize: 10, color: "var(--ink-tip-light)" }}>
                {animating ? `战斗中... 第${currentRound + 2}/${result.rounds.length}回合` : "准备战斗..."}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── 选人界面 ──
  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 440, width: "90%", background: "var(--paper-base)", borderRadius: 8, boxShadow: "0 4px 20px rgba(0,0,0,0.2)" }}>
        <div style={{ padding: 14 }}>
          {/* 标题 */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--ink-text-normal)" }}>选择出战弟子</div>
              <div style={{ fontSize: 10, color: "var(--ink-light)" }}>
                对战 {enemyName} · 敌方战力 {enemyPower}
              </div>
            </div>
            <span style={{ fontSize: 11, color: selectedIds.size < TEAM_MIN ? "var(--color-cinnabar)" : "var(--color-bamboo)" }}>
              {selectedIds.size}/{TEAM_MAX}
            </span>
          </div>

          {/* 可选弟子列表 */}
          <div style={{
            maxHeight: 300, overflowY: "auto", marginBottom: 6,
            background: "var(--paper-bg)", borderRadius: 6,
            border: "1px solid var(--ink-border-thin)", padding: 2,
          }}>
            {available.length === 0 && (
              <div style={{ padding: 20, textAlign: "center", fontSize: 11, color: "var(--ink-tip-light)" }}>
                没有可出战的弟子（弟子可能在外寻访或驻守中）
              </div>
            )}
            {available.map(renderDisciple)}
          </div>

          {/* 不可出战提示 */}
          {unavailable.length > 0 && (
            <div style={{ fontSize: 9, color: "var(--ink-tip-light)", marginBottom: 6 }}>
              另有 {unavailable.length} 名弟子正在寻访/驻守，不可出战
            </div>
          )}

          {/* 规则提示 */}
          <div style={{ fontSize: 9, color: "var(--ink-tip-light)", marginBottom: 10, lineHeight: 1.5 }}>
            需选 3~5 人出战 · 天骄免疫冷却 · 战败冷却 5 分钟
          </div>

          {/* 按钮 */}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={() => doBattle()}
              disabled={!canFight || battling}
              style={{
                flex: 1, padding: "8px 0", borderRadius: 6, border: "none",
                background: !canFight ? "var(--border-soft)" : "linear-gradient(135deg, var(--color-cinnabar), var(--color-ochre))",
                color: !canFight ? "var(--ink-tip-light)" : "#fff",
                fontSize: 13, fontWeight: 600, cursor: !canFight ? "not-allowed" : "pointer",
              }}>
              {battling ? "战斗中..." : `出战 (${selectedIds.size})`}
            </button>
            <button onClick={onClose} style={{
              padding: "8px 16px", borderRadius: 6, border: "1px solid var(--border-soft)",
              background: "var(--paper-light)", color: "var(--ink-text-normal)",
              fontSize: 12, cursor: "pointer",
            }}>
              取消
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
