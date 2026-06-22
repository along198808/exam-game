/**
 * calcCombatStats.ts — 战斗引擎
 *
 * 全部从已有弟子字段派生，不新增任何数据字段。
 * 和 calculator.ts 架构对齐，独立乘区规则一致。
 *
 * 设计定稿：
 *   五行派生: 取 aptituteElement（有值则用，无值则资质区间派生）
 *   伤害公式: Max(1, ATK×克制系数 - DEF×0.5)
 *   克制倍率: 克制+20% / 被克制-20% / 无克制1.0
 *   同速兜底: 天骄 > 奇才 > 普通 > 机缘
 *   性格修正: 异域乘算，独立乘区
 *   天骄词条: 战斗最终伤害额外乘专属倍率
 *   战胜冷却: 无
 *   战败冷却: 普通/奇才5min，天骄免疫
 */
import type { Disciple } from "./types";
import { SUMUQIN_UNIQUE_ID, WENYUAN_UNIQUE_ID, getEquipBonus, getDisciplePower } from "./types";

// ═══════════════════════════════════════════
// 1. 五行派生 & 克制
// ═══════════════════════════════════════════

/** 五行循环克制链：金→木→土→水→火→金 */
const ELEMENT_CYCLE: Record<string, string> = {
  "金": "木", "木": "土", "土": "水", "水": "火", "火": "金",
};
const ELEMENTS = ["金", "木", "水", "火", "土"];

/** 资质区间 → 五行（只有 aptituteElement 缺失时用） */
function deriveElementFromTalent(talent: number): string {
  if (talent <= 25) return "木";
  if (talent <= 50) return "土";
  if (talent <= 75) return "水";
  if (talent <= 100) return "火";
  return "金";
}

/** 获取弟子五行（优先使用已有 aptituteElement 字段） */
export function getDiscipleElement(d: Disciple): string {
  if (d.aptitudeElement && ELEMENTS.includes(d.aptitudeElement)) {
    return d.aptitudeElement;
  }
  return deriveElementFromTalent(d.talent);
}

/**
 * 获取攻击方 vs 防御方的五行克制系数
 * @returns 1.2 (克制) / 0.8 (被克制) / 1.0 (无克制)
 */
export function getElementMultiplier(atkElement: string, defElement: string): number {
  if (ELEMENT_CYCLE[atkElement] === defElement) return 1.2;
  if (ELEMENT_CYCLE[defElement] === atkElement) return 0.8;
  return 1.0;
}

// ═══════════════════════════════════════════
// 2. 性格战斗修正（异域乘算）
// ═══════════════════════════════════════════

export interface PersonalityBonus {
  atkMult: number;
  defMult: number;
  spdMult: number;
  hpMult: number;
}

export function getPersonalityCombatBonus(personality: string): PersonalityBonus {
  switch (personality) {
    case "激进": return { atkMult: 1.2, defMult: 0.9, spdMult: 1.0, hpMult: 1.0 };
    case "冷静": return { atkMult: 1.0, defMult: 1.0, spdMult: 1.15, hpMult: 1.0 };
    case "正直": return { atkMult: 1.0, defMult: 1.0, spdMult: 1.0, hpMult: 1.15 };
    case "谨慎": return { atkMult: 0.9, defMult: 1.2, spdMult: 1.0, hpMult: 1.0 };
    default:    return { atkMult: 1.0, defMult: 1.0, spdMult: 1.0, hpMult: 1.0 };
  }
}

// ═══════════════════════════════════════════
// 3. 战斗四维计算
// ═══════════════════════════════════════════

export interface CombatStats {
  atk: number;
  def: number;
  spd: number;
  hp: number;
  maxHp: number;
  element: string;
}

/**
 * 计算单个弟子战斗四维
 *
 * 核心原则：战斗属性从 `getDisciplePower`（弟子战力）派生。
 * 玩家战力越高 → 战斗属性越强，数值体系自洽。
 *
 * 战力基准参考：
 *   外门弟子:   ~20  战力 → ATK~12 DEF~4  HP~30
 *   内门弟子:   ~40  战力 → ATK~24 DEF~8  HP~60
 *   核心弟子:   ~80  战力 → ATK~48 DEF~16 HP~120
 *   长老/天骄: ~150+ 战力 → ATK~90 DEF~30 HP~225+
 *
 * ATK = 战力 × 0.6 ＋ 装备warBonus×2
 * DEF = 战力 × 0.2 ＋ 装备power×0.3
 * SPD = 机缘 × 2
 * HP  = 战力 × 1.5 ＋ 淬体×5
 *
 * 最终乘以 性格异域乘区
 */
export function getCombatStats(d: Disciple): CombatStats {
  const power = getDisciplePower(d);
  const element = getDiscipleElement(d);
  const equip = getEquipBonus(d);
  const personality = getPersonalityCombatBonus(d.personality);
  const temper = d.permanentPower || 0;

  let atk = Math.round(power * 0.6 + equip.warBonus * 2);
  let def = Math.round(power * 0.2 + equip.power * 0.3);
  let spd = Math.round(d.luck * 2);
  let hp  = Math.round(power * 1.5 + temper * 5);

  // 性格修正（异域乘算）
  atk = Math.max(1, Math.round(atk * personality.atkMult));
  def = Math.max(1, Math.round(def * personality.defMult));
  spd = Math.round(spd * personality.spdMult);
  hp  = Math.max(10, Math.round(hp * personality.hpMult));

  return { atk, def, spd, hp, maxHp: hp, element };
}

// ═══════════════════════════════════════════
// 4. 伤害公式
// ═══════════════════════════════════════════

/**
 * 单次伤害
 * formula: Max(1, ATK × 克制系数 - DEF × 0.5)
 * Max(1) 保证永远不会刮痧卡死
 * DEF只衰减50%ATK，保证多回合拉扯
 */
export function calculateDamage(atk: number, def: number, elementMult: number): number {
  return Math.max(1, Math.round(atk * elementMult - def * 0.5));
}

// ═══════════════════════════════════════════
// 5. 战斗单元 & 排序
// ═══════════════════════════════════════════

export interface BattleUnit {
  discipleId: string;
  name: string;
  stats: CombatStats;
  currentHp: number;
  isTianjiao: boolean;
  isEnemy: boolean;
  talent: number;
  specialType: string;
}

/** 同速兜底排序：天骄>奇才>普通>资质高>资质低 */
function sortSpeedWithTie(a: BattleUnit, b: BattleUnit): number {
  if (a.stats.spd !== b.stats.spd) return b.stats.spd - a.stats.spd;
  // 同速：天骄 > 奇才 > 普通
  const aPri = a.isTianjiao ? 0 : a.specialType === "qicai" ? 1 : 2;
  const bPri = b.isTianjiao ? 0 : b.specialType === "qicai" ? 1 : 2;
  if (aPri !== bPri) return aPri - bPri;
  // 同品质：资质从高到低
  return b.talent - a.talent;
}

// ═══════════════════════════════════════════
// 6. 完整战斗循环
// ═══════════════════════════════════════════

export interface BattleRoundLog {
  attackerName: string;
  defenderName: string;
  damage: number;
  defenderHpLeft: number;
  description: string;
}

export interface BattleResult {
  victory: boolean;
  rounds: BattleRoundLog[];
  survivorIds: string[];
  totalRounds: number;
}

/**
 * 执行完整回合战斗
 * @param team      我方出战弟子
 * @param enemies   敌方单元（name+stats，不存储）
 * @returns BattleResult
 */
export function resolveBattle(team: Disciple[], enemies: { name: string; stats: CombatStats }[]): BattleResult {
  const TIANJIAO_SET = new Set([SUMUQIN_UNIQUE_ID, WENYUAN_UNIQUE_ID]);

  // ── 构建战斗单元（含 talent/specialType 用于同分排序） ──
  const allies: BattleUnit[] = team.map(d => ({
    discipleId: d.id,
    name: d.name,
    stats: getCombatStats(d),
    currentHp: getCombatStats(d).hp,
    isTianjiao: !!(d.specialUniqueId && TIANJIAO_SET.has(d.specialUniqueId)),
    isEnemy: false,
    talent: d.talent,
    specialType: d.specialType || "normal",
  }));

  const foeUnits: BattleUnit[] = enemies.map((e, i) => ({
    discipleId: `enemy_${i}`,
    name: e.name,
    stats: e.stats,
    currentHp: e.stats.hp,
    isTianjiao: false,
    isEnemy: true,
    talent: 0,
    specialType: "normal",
  }));

  const rounds: BattleRoundLog[] = [];

  // 战前一次性生成固定行动队列（SPD 排序后固定）
  const turnQueue: BattleUnit[] = [...allies, ...foeUnits].sort(sortSpeedWithTie);

  // 记录初始总血量用于百分比判定
  const allyTotalMaxHp = allies.reduce((s, a) => s + a.stats.maxHp, 0);
  const foeTotalMaxHp = foeUnits.reduce((s, f) => s + f.stats.maxHp, 0);

  const MAX_ACTIONS = 60;

  for (let actionIdx = 0; actionIdx < MAX_ACTIONS; actionIdx++) {
    // 检查胜负
    const aliveAllies = allies.filter(a => a.currentHp > 0);
    const aliveFoes = foeUnits.filter(f => f.currentHp > 0);
    if (aliveFoes.length === 0) break;
    if (aliveAllies.length === 0) break;

    // 固定队列：取当前顺位，阵亡则跳过
    const queueIdx = actionIdx % turnQueue.length;
    const attacker = turnQueue[queueIdx];

    // 阵亡跳过（不输出日志）
    if (!attacker || attacker.currentHp <= 0) {
      continue;
    }

    // 选择敌方目标
    const foes = attacker.isEnemy ? aliveAllies : aliveFoes;
    if (foes.length === 0) break;

    // 集火逻辑：防御最低 → 剩余HP最低 → 队列靠前
    const target = foes.reduce((best, cur) => {
      if (cur.stats.def < best.stats.def) return cur;
      if (cur.stats.def > best.stats.def) return best;
      if (cur.currentHp < best.currentHp) return cur;
      if (cur.currentHp > best.currentHp) return best;
      // 防御和HP都相同 → 队列靠前的（按队列索引）
      const bestIdx = turnQueue.findIndex(u => u.discipleId === best.discipleId);
      const curIdx = turnQueue.findIndex(u => u.discipleId === cur.discipleId);
      return curIdx < bestIdx ? cur : best;
    });

    // 五行克制系数
    const elementMult = getElementMultiplier(attacker.stats.element, target.stats.element);

    // 伤害公式（定稿顺序）：
    // 最终伤害 = ATK × 性格修正 × 五行克制 - DEF×0.5
    // 注意：天骄剑心通明的×1.8已在 getDisciplePower() 中通过 ATK 派生计入，
    // 战斗引擎不再重复乘算，避免 double dipping（面板×1.8 + 战斗再×1.8 = ×3.24 违规）
    const rawAtk = attacker.stats.atk; // 已有性格修正
    const atkAfterElement = Math.round(rawAtk * elementMult);

    let damage = Math.max(1, atkAfterElement - Math.round(target.stats.def * 0.5));

    // 天骄专属倍率已通过 getDisciplePower 计入 ATK，此处不再重复乘算
    // 保留文渊答题场景的专属倍率（非战斗场景）
    if (!attacker.isEnemy && attacker.isTianjiao) {
      const disciple = team.find(d => d.id === attacker.discipleId);
      if (disciple && disciple.specialUniqueId === WENYUAN_UNIQUE_ID) {
          damage = Math.round(damage * 1.8);
        }
        if (disciple.specialUniqueId === WENYUAN_UNIQUE_ID) {
          damage = Math.round(damage * 1.5);
        }
      }
    }

    // 扣血
    target.currentHp = Math.max(0, target.currentHp - damage);

    const eleLabel = elementMult > 1.05 ? "克制" : elementMult < 0.95 ? "被克" : "";
    const desc = eleLabel
      ? `${attacker.name} 对 ${target.name} 造成 ${damage} 伤害（${eleLabel}）`
      : `${attacker.name} 对 ${target.name} 造成 ${damage} 伤害`;

    rounds.push({
      attackerName: attacker.name,
      defenderName: target.name,
      damage,
      defenderHpLeft: target.currentHp,
      description: desc,
    });
  }

  // ── 胜负判定 ──
  const finalAliveAllies = allies.filter(a => a.currentHp > 0);
  const finalAliveFoes = foeUnits.filter(f => f.currentHp > 0);

  let victory = false;
  if (finalAliveFoes.length === 0) {
    victory = true;               // 敌方全灭
  } else if (finalAliveAllies.length === 0) {
    victory = false;              // 我方全灭
  } else {
    // 双方均有存活：对比剩余总 HP 百分比
    const allyHpPct = finalAliveAllies.reduce((s, a) => s + a.currentHp, 0) / allyTotalMaxHp;
    const foeHpPct = finalAliveFoes.reduce((s, f) => s + f.currentHp, 0) / foeTotalMaxHp;
    if (allyHpPct > foeHpPct) {
      victory = true;
    } else if (allyHpPct < foeHpPct) {
      victory = false;
    } else {
      // HP% 完全相等 → 比较阵亡人数
      const allyDead = allies.length - finalAliveAllies.length;
      const foeDead = foeUnits.length - finalAliveFoes.length;
      if (foeDead > allyDead) {
        victory = true;  // 我方阵亡更少
      } else {
        victory = false; // 阵亡相同或更多 → 我方判负
      }
    }
  }

  return {
    victory,
    rounds,
    survivorIds: finalAliveAllies.map(a => a.discipleId),
    totalRounds: rounds.length,
  };
}

// ═══════════════════════════════════════════
// 7. 冷却系统
// ═══════════════════════════════════════════

const COOLDOWN_KEY = "game_battle_cooldown";
const COOLDOWN_MS = 5 * 60 * 1000; // 5 分钟
const TIANJIAO_IDS = [SUMUQIN_UNIQUE_ID, WENYUAN_UNIQUE_ID];

/** 天骄免疫冷却 */
function isTianjiao(d: Disciple): boolean {
  return !!(d.specialUniqueId && TIANJIAO_IDS.includes(d.specialUniqueId));
}

/**
 * 检查弟子是否在冷却中
 * 天骄永远返回 false
 */
export function isDiscipleOnCooldown(d: Disciple): boolean {
  if (isTianjiao(d)) return false;
  const raw = localStorage.getItem(COOLDOWN_KEY);
  if (!raw) return false;
  try {
    const map: Record<string, number> = JSON.parse(raw);
    const end = map[d.id];
    if (!end) return false;
    return Date.now() < end;
  } catch {
    return false;
  }
}

/**
 * 给弟子设置冷却（仅非天骄生效）
 */
export function setDiscipleCooldown(d: Disciple): void {
  if (isTianjiao(d)) return;
  const raw = localStorage.getItem(COOLDOWN_KEY);
  let map: Record<string, number> = {};
  if (raw) try { map = JSON.parse(raw); } catch { /* ignore */ }
  map[d.id] = Date.now() + COOLDOWN_MS;
  localStorage.setItem(COOLDOWN_KEY, JSON.stringify(map));
}

/**
 * 给多个弟子同时设置冷却（战败时调用）
 */
export function setMultipleCooldowns(disciples: Disciple[]): void {
  const raw = localStorage.getItem(COOLDOWN_KEY);
  let map: Record<string, number> = {};
  if (raw) try { map = JSON.parse(raw); } catch { /* ignore */ }
  const now = Date.now();
  for (const d of disciples) {
    if (isTianjiao(d)) continue;
    map[d.id] = now + COOLDOWN_MS;
  }
  localStorage.setItem(COOLDOWN_KEY, JSON.stringify(map));
}

/**
 * 获取冷却剩余时间（秒），0 表示无冷却
 */
export function getRemainingCooldownSeconds(d: Disciple): number {
  if (isTianjiao(d)) return 0;
  const raw = localStorage.getItem(COOLDOWN_KEY);
  if (!raw) return 0;
  try {
    const map: Record<string, number> = JSON.parse(raw);
    const end = map[d.id];
    if (!end) return 0;
    const remaining = Math.ceil((end - Date.now()) / 1000);
    return Math.max(0, remaining);
  } catch {
    return 0;
  }
}

/**
 * 清除所有冷却（轮回时调用）
 */
export function clearAllCooldowns(): void {
  localStorage.removeItem(COOLDOWN_KEY);
}

// ═══════════════════════════════════════════
// 8. 敌方战斗单元工厂
// ═══════════════════════════════════════════

/**
 * 生成敌方战斗单元
 * @param power 敌方战力数值
 * @param count 敌方人数
 */
export function generateEnemyUnits(power: number, count: number): { name: string; stats: CombatStats }[] {
  const NAMES = ["山贼", "妖兽", "邪修", "魔教护法", "上古机关兽", "阵法守卫", "异族 warriors", "灵兽"];
  // 每个敌人的平均战力
  const perPower = Math.ceil(power / count);
  const enemies: { name: string; stats: CombatStats }[] = [];

  for (let i = 0; i < count; i++) {
    const elements = ELEMENTS;
    const name = NAMES[i % NAMES.length];
    const element = elements[i % elements.length];
    const spd = 20 + Math.floor(Math.random() * 30);

    // 敌人战斗属性从战力派生，和玩家体系一致
    // ATK = 战力×0.5, DEF = 战力×0.15, HP = 战力×2
    const isLeader = i === 0 && count > 1;
    const basePower = isLeader ? Math.round(perPower * 1.3) : perPower;

    enemies.push({
      name: isLeader ? `${name}·头目` : name,
      stats: {
        atk: Math.max(1, Math.round(basePower * 0.5)),
        def: Math.max(1, Math.round(basePower * 0.15)),
        spd,
        hp: Math.max(10, Math.round(basePower * 2)),
        maxHp: Math.max(10, Math.round(basePower * 2)),
        element,
      },
    });
  }

  return enemies;
}

/**
 * 根据天妖塔层数生成敌方战斗单元
 */
export function generateTowerEnemies(floor: number): { name: string; stats: CombatStats }[] {
  const power = 50 + floor * 100 + (floor >= 30 ? 500 : 0) + (floor >= 40 ? 1000 : 0);
  const count = floor >= 40 ? 5 : floor >= 20 ? 4 : 3;
  return generateEnemyUnits(power, count);
}
