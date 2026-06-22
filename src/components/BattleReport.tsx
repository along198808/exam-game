import { useState, useEffect, useMemo } from "react";
import type { Territory, Disciple } from "../data/types";
import { getDiscipleRealmName, getTrait } from "../data/types";

interface BattleRound {
  desc: string;
  result: "hit" | "block" | "critical" | "heal" | "dodge";
  /** 当前回合结束时我方 HP（0~100） */
  playerHp: number;
  /** 当前回合结束时敌方 HP（0~100） */
  enemyHp: number;
}

interface Props {
  territory: Territory;
  disciples: Disciple[];
  sectPower: number;
  onClose: () => void;
  reward: { stones: number; ore: number; herb: number };
}

const ATTACK_VERBS = ["施展", "催动", "祭出", "运转", "凝聚", "御剑", "轰出"];
const SKILL_NAMES = [
  "万剑诀", "金钟罩", "天雷引", "寒冰掌", "烈焰诀",
  "清风剑法", "归元咒", "破障掌", "灵犀一指", "太虚剑意",
  "九霄雷法", "玄冰盾", "焚天诀", "金刚伏魔", "天罡北斗阵",
];
const DEFENSE_VERBS = ["格挡", "化解", "闪避", "硬抗", "反制", "以柔克刚"];
const ENEMY_ATTACKS = ["魔焰滔天", "血煞掌", "阴风爪", "万鬼噬心", "魔气侵蚀", "暗影突袭"];
const ENEMY_NAMES = ["守关妖兽", "魔宗护法", "邪修头目", "秘境守卫", "阵眼灵兽"];
const HEAL_VERBS = ["调息", "运功", "吐纳", "引气归元"];

function randomPick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** 根据血量百分比返回受伤描述 */
function woundLabel(hp: number, maxHp: number): string {
  const pct = hp / maxHp;
  if (pct >= 0.9) return "完好";
  if (pct >= 0.7) return "轻伤";
  if (pct >= 0.4) return "中伤";
  if (pct >= 0.2) return "重伤";
  if (hp > 0) return "濒危";
  return "溃败";
}

/** 根据战力比生成战斗回合 */
function generateBattleRounds(
  selected: Disciple[],
  sectPower: number,
  enemyPower: number,
): BattleRound[] {
  const rounds: BattleRound[] = [];
  // ── 无可出战弟子 ──
  if (selected.length === 0) {
    if (sectPower >= enemyPower) {
      rounds.push({ desc: "守关妖兽见你们人多势众，仓皇逃窜！", result: "hit", playerHp: 100, enemyHp: 0 });
      rounds.push({ desc: "不战而屈人之兵，据点不费一兵一卒占领成功", result: "critical", playerHp: 100, enemyHp: 0 });
    } else {
      rounds.push({ desc: "⚠️ 无内门以上弟子可出战，战力又不足，只能暂时撤退", result: "block", playerHp: 100, enemyHp: 100 });
    }
    return rounds;
  }
  const ratio = sectPower / enemyPower;
  const advantage = ratio > 1.3 ? "dominant" : ratio > 0.8 ? "close" : "weak";
  const enemyName = randomPick(ENEMY_NAMES);

  const minRounds = advantage === "close" ? 5 : 3;
  const maxRounds = advantage === "close" ? 9 : 6;
  const roundCount = minRounds + Math.floor(Math.random() * (maxRounds - minRounds + 1));

  // 模拟战斗：用 HP 追赶效果让回合有来有回
  let playerHp = 100;
  let enemyHp = advantage === "dominant" ? 80 : advantage === "close" ? 100 : 120;
  const playerDmg = Math.round(15 + 25 * ratio);
  const enemyDmg = Math.round(10 + 20 / Math.max(0.5, ratio));

  // 跟踪上一轮状态，用于生成损失描述
  let prevPlayerHp = playerHp;
  let prevEnemyHp = enemyHp;

  for (let i = 0; i < roundCount; i++) {
    const d = selected[i % Math.max(1, selected.length)];
    prevPlayerHp = playerHp;
    prevEnemyHp = enemyHp;

    if (i % 2 === 0) {
      // ── 我方回合 ──
      const crit = Math.random() < 0.15 + ratio * 0.05;
      const actualDmg = crit ? Math.round(playerDmg * 1.8) : playerDmg;
      enemyHp -= actualDmg;

      let desc: string;
      let result: BattleRound["result"];

      if (Math.random() < 0.2) {
        const healAmt = Math.round(5 + 10 * ratio);
        playerHp = Math.min(100, playerHp + healAmt);
        desc = `${d.name}${randomPick(HEAL_VERBS)}疗伤，恢复 ${healAmt} 点生命`;
        result = "heal";
      } else if (crit && actualDmg > Math.round(playerDmg * 1.6)) {
        desc = `${d.name}${randomPick(ATTACK_VERBS)}「${randomPick(SKILL_NAMES)}」！暴击！${enemyName}受到 ${actualDmg} 点重创！`;
        result = "critical";
      } else if (Math.random() < 0.15) {
        desc = `${enemyName}${randomPick(DEFENSE_VERBS)}了${d.name}的攻击，但${d.name}迅速变招，仍造成 ${actualDmg} 点伤害`;
        result = "block";
      } else {
        desc = `${d.name}${randomPick(ATTACK_VERBS)}「${randomPick(SKILL_NAMES)}」命中！${enemyName}受到 ${actualDmg} 点伤害`;
        result = "hit";
      }

      rounds.push({ desc, result, playerHp, enemyHp: Math.max(0, enemyHp) });
    } else {
      // ── 敌方回合 ──
      const dodge = Math.random() < 0.1 + ratio * 0.05;
      const blocked = !dodge && Math.random() < 0.2;
      const isCrit = Math.random() < 0.1 / Math.max(0.5, ratio);

      let desc: string;
      let result: BattleRound["result"];

      if (dodge) {
        desc = `${enemyName}${randomPick(ENEMY_ATTACKS)}！${d.name}身形一闪，完美闪避！`;
        result = "dodge";
      } else if (blocked) {
        const reducedDmg = Math.round(enemyDmg * 0.4);
        playerHp -= reducedDmg;
        desc = `${d.name}${randomPick(DEFENSE_VERBS)}住${enemyName}的「${randomPick(ENEMY_ATTACKS)}」，但仍受到 ${reducedDmg} 点伤害`;
        result = "block";
      } else if (isCrit) {
        const actualDmg = Math.round(enemyDmg * 1.6);
        playerHp -= actualDmg;
        desc = `${enemyName}暴起发难！「${randomPick(ENEMY_ATTACKS)}」击中${d.name}的破绽，造成 ${actualDmg} 点伤害！`;
        result = "critical";
      } else {
        const actualDmg = enemyDmg;
        playerHp -= actualDmg;
        desc = `${enemyName}${randomPick(ENEMY_ATTACKS)}！${d.name}被击中，受到 ${actualDmg} 点伤害`;
        result = "hit";
      }

      rounds.push({ desc, result, playerHp: Math.max(0, playerHp), enemyHp: Math.max(0, enemyHp) });
    }

    // 一方被击败 → 提前结束
    if (enemyHp <= 0) {
      const koVerb = advantage === "dominant" ? "摧枯拉朽" : "险胜";
      rounds.push({
        desc: `${enemyName}血条见底！${d.name}乘胜追击，${koVerb}！`,
        result: "critical",
        playerHp, enemyHp: 0,
      });
      break;
    }
    if (playerHp <= 0) {
      rounds.push({
        desc: `我方元气大伤，${selected[0]?.name || "弟子"}等人且战且退...`,
        result: "block",
        playerHp: 0, enemyHp,
      });
      break;
    }
  }

  // 如果回合结束战斗未分胜负，补一条判定
  if (enemyHp > 0 && playerHp > 0) {
    const winner = playerHp > enemyHp ? "我方" : `${enemyName}`;
    rounds.push({
      desc: `回合耗尽！${winner}以微弱优势占据上风...`,
      result: playerHp > enemyHp ? "critical" : "block",
      playerHp, enemyHp,
    });
  }

  return rounds;
}

/** 简易 HP 条组件 */
function HpBar({ current, max, label, color }: { current: number; max: number; label: string; color: string }) {
  const pct = Math.max(0, Math.min(100, (current / max) * 100));
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10 }}>
      <span style={{ width: 28, textAlign: "right", color: "var(--ink-tip-light)", flexShrink: 0 }}>{label}</span>
      <div style={{ flex: 1, height: 8, background: "#eee", borderRadius: 4, overflow: "hidden" }}>
        <div style={{
          width: `${pct}%`, height: "100%",
          background: pct > 50 ? color : pct > 25 ? "var(--color-ochre)" : "var(--color-cinnabar)",
          borderRadius: 4, transition: "width 0.4s ease",
        }} />
      </div>
      <span style={{ width: 32, textAlign: "left", fontWeight: 600, fontSize: 10, color }}>
        {Math.round(current)}/{max}
      </span>
    </div>
  );
}

export default function BattleReport({ territory, disciples, sectPower, onClose, reward }: Props) {
  const enemyPower = territory.requiredPower;
  const victory = sectPower >= enemyPower;
  const selected = useMemo(
    () => disciples.filter((d) => d.status === "idle").slice(0, 3),
    [disciples],
  );
  const rounds_log = useMemo(
    () => generateBattleRounds(selected, sectPower, enemyPower),
    [selected, sectPower, enemyPower],
  );

  const [round, setRound] = useState(0);
  const [visible, setVisible] = useState(false);
  const [finished, setFinished] = useState(false);

  // 递归 setTimeout — 比 setInterval 更可靠，避免 React 18 批量更新坑
  useEffect(() => {
    const t1 = setTimeout(() => setVisible(true), 50);
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      setRound((r) => {
        const next = r + 1;
        if (next >= rounds_log.length) {
          setFinished(true);
          return r;
        }
        return next;
      });
    };

    if (!finished) {
      const interval = setInterval(tick, 700);
      return () => {
        cancelled = true;
        clearInterval(interval);
        clearTimeout(t1);
      };
    }
    return () => { cancelled = true; clearTimeout(t1); };
  }, [finished, rounds_log.length]);

  const ratio = sectPower / enemyPower;
  const advantageLabel = ratio > 1.3 ? "优势" : ratio > 0.8 ? "势均力敌" : "劣势";
  const advantageColor = ratio > 1.3 ? "var(--color-bamboo)" : ratio > 0.8 ? "var(--color-ochre)" : "var(--color-cinnabar)";

  const roundColors: Record<string, string> = {
    hit: "var(--color-azurite)", block: "var(--color-cinnabar)", critical: "#d4a050",
    heal: "var(--color-bamboo)", dodge: "var(--color-azurite)",
  };

  // 获取当前可见回合的最后一轮 HP
  const currentRounds = rounds_log.slice(0, round);
  const lastHp = currentRounds.length > 0 ? currentRounds[currentRounds.length - 1] : null;

  return (
    <div className="breakthrough-overlay" onClick={onClose}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 500, textAlign: "left", padding: "20px 24px", minHeight: 340 }}>
        
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <span style={{ fontSize: 24 }}>⚔️</span>
          <span style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)" }}>攻占 {territory.name}</span>
        </div>

        {/* Status bar — 显示战力对比和战况 */}
        <div style={{
          display: "flex", gap: 16, fontSize: 11, marginBottom: 8,
          padding: "8px 12px", background: "var(--paper-light)", borderRadius: 8,
          justifyContent: "space-between",
        }}>
          <span>⚔️ 我方 {sectPower}</span>
          <span>👹 敌方 {enemyPower}</span>
          <span style={{ color: advantageColor, fontWeight: 600 }}>
            {ratio > 1.3 && "✅ "}{ratio < 0.8 && "❌ "}{advantageLabel}
          </span>
        </div>

        {/* Participating disciples */}
        {selected.length > 0 && (
          <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
            {selected.map((d) => (
              <div key={d.id} style={{
                flex: 1, padding: "6px 8px", background: "var(--paper-light)",
                borderRadius: 6, textAlign: "center", fontSize: 11,
                border: d.trait ? "1px solid var(--color-ochre)" : "none",
              }}>
                <div>
                  {d.avatar && d.avatar.startsWith("/")
                    ? <img src={d.avatar} alt={d.name} style={{ width: 16, height: 16, borderRadius: "50%", objectFit: "cover", verticalAlign: "middle" }} />
                    : <span style={{ fontSize: 16 }}>{d.avatar}</span>}
                </div>
                <div style={{ fontWeight: 600, fontSize: 12 }}>
                  {d.name}
                  {d.trait && <span style={{ color: "var(--color-cinnabar)", marginLeft: 2 }}>✦</span>}
                </div>
                <div style={{ color: "var(--ink-tip-light)" }}>{getDiscipleRealmName(d.level)}</div>
                {d.trait && (
                  <div style={{ fontSize: 9, color: "var(--color-cinnabar)", marginTop: 2 }}>
                    {getTrait(d.trait)?.name ?? d.trait}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* HP bar — 战斗中动态更新 */}
        {round > 0 && lastHp && (
          <div style={{ marginBottom: 8, padding: "6px 10px", background: "var(--paper-light)", borderRadius: 6 }}>
            <HpBar current={lastHp.playerHp} max={100} label="我方" color="var(--color-bamboo)" />
            <HpBar current={lastHp.enemyHp} max={120} label="敌方" color="var(--color-cinnabar)" />
          </div>
        )}

        {/* Battle rounds — 滚动区域 */}
        <div style={{
          marginBottom: 12, minHeight: 120, maxHeight: 220,
          overflowY: "auto", paddingRight: 4,
        }}>
          {currentRounds.map((r, i) => (
            <div key={i} style={{
              padding: "7px 10px", marginBottom: 4, borderRadius: 6,
              background: r.result === "critical" ? "rgba(212,160,80,0.08)" :
                r.result === "heal" ? "rgba(79,112,65,0.06)" :
                r.result === "dodge" ? "rgba(45,80,117,0.06)" : "var(--paper-light)",
              borderLeft: `3px solid ${roundColors[r.result]}`,
              fontSize: 12, color: "#555",
              opacity: visible ? 1 : 0, transition: "opacity 0.3s",
            }}>
              {r.desc}
              <span style={{ marginLeft: 6 }}>
                {r.result === "hit" && "💥"}
                {r.result === "block" && "🛡️"}
                {r.result === "critical" && "✨"}
                {r.result === "heal" && "💚"}
                {r.result === "dodge" && "🌀"}
              </span>
            </div>
          ))}
          {!finished && (
            <div style={{ textAlign: "center", padding: 12, fontSize: 12, color: "#aaa" }}>
              ⏳ 战斗中...
            </div>
          )}
        </div>

        {/* Result */}
        {finished && (
          <>
            <div style={{
              textAlign: "center", padding: "12px", borderRadius: 8,
              background: victory ? "rgba(79,112,65,0.1)" : "rgba(158,43,37,0.08)",
              color: victory ? "var(--color-bamboo)" : "var(--color-cinnabar)", fontSize: 16, fontWeight: 700, marginBottom: 12,
            }}>
              {victory
                ? `🏆 攻占成功！`
                : `💔 攻占失败  · 战力不足，需提升后再战`}
            </div>

            {victory && (
              <div style={{ fontSize: 12, color: "var(--ink-tip-light)", textAlign: "center", marginBottom: 8 }}>
                💎 +{reward.stones} · ⛏️ +{reward.ore} · 🌿 +{reward.herb}
              </div>
            )}

            <button onClick={onClose}
              style={{
                display: "block", width: "100%", padding: "12px", borderRadius: 8,
                border: "none", background: "var(--color-azurite)", color: "#fff", fontSize: 14,
                cursor: "pointer", minHeight: 44,
              }}>
              {victory ? "领取奖励" : "撤退"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
