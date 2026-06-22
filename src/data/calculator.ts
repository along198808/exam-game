// ── 全局统一乘算引擎 ──
// SSOT：所有产出、修为、资源计算的统一乘区执行入口。
// 禁止各页面/组件本地重复写乘算逻辑。

import { getDaoXinMultiplier, getTideState, getLibraryExpMultiplier, getMaxComboReward, getRealm } from "./types";
import { storage } from "../storage/LocalStorage";
import type { Disciple } from "./types";

/* ════════════════════════════════════════
   乘区定义（固定顺序，禁止调换）
   ════════════════════════════════════════
   1. 基础值
   2. 道心（仅答题修为场景）
   3. 连击（仅答题修为场景）
   4. 灵潮周期（全产出）
   5. 建筑等级加成（建筑特定产出）
   6. 奇才联动词条（仅奇才对应场景）
   7. 天骄领域（上场完整倍率 / 供奉×0.5）
   8. 轮回周目永久增益（全产出）
   ── 同类型 buff 加法叠加，不同阶段乘法 ──
   最终产出封顶：基础值 × 2.5
   ──────────────────────────────────────── */

/** 全局产出封顶倍数 */
export const OUTPUT_CAP = 2.5;

/**
 * 统一产出封顶函数
 * 最终产出值 = min(基础值 × 全部乘区叠乘结果, 基础值 × OUTPUT_CAP)
 * 所有加成相乘后超过 2.5 倍统一截断至 2.5 倍，而非加成百分比相加封顶。
 */
export function clampOutput(baseValue: number, multipliers: number[]): number {
  let product = baseValue;
  for (const m of multipliers) {
    product *= m;
  }
  return Math.round(Math.min(product, baseValue * OUTPUT_CAP));
}

/**
 * 答题修为总产出计算
 * 应用完整 8 乘区
 */
export function calcQuizExp(
  baseExp: number,
  daoXinCount?: number,
  comboMultiplier?: number,
  gameDay?: number,
  libraryLevel?: number,
  hasQicaiBonus?: boolean,
  hasTianjiaoField?: boolean,  // 上场or供奉
  isTianjiaoWorshipping?: boolean, // 是否是供奉（供奉×0.5）
  reincarnationCount?: number,
  ifrsBonus?: number,  // IFRS十八条收集加成（每条+1%）
): number {
  const multipliers: number[] = [];

  // 乘区 2：道心
  if (daoXinCount !== undefined) {
    multipliers.push(getDaoXinMultiplier(daoXinCount));
  }

  // 乘区 3：连击
  if (comboMultiplier !== undefined) {
    multipliers.push(comboMultiplier);
  }

  // 乘区 4：灵潮
  if (gameDay !== undefined) {
    const tide = getTideState(gameDay);
    if (tide.phase === "surge") multipliers.push(1.3);
    else if (tide.phase === "ebb") multipliers.push(0.8);
  }

  // 乘区 5：建筑（藏经阁）
  if (libraryLevel !== undefined) {
    multipliers.push(getLibraryExpMultiplier(libraryLevel));
  }

  // 乘区 6：奇才联动词条（待具体场景赋值）
  if (hasQicaiBonus) {
    multipliers.push(1.0); // 奇才词条倍率由调用方传入实际值
  }

  // 乘区 7：天骄领域
  if (hasTianjiaoField) {
    multipliers.push(isTianjiaoWorshipping ? 0.5 : 1.0);
  }

  // 乘区 8：轮回周目
  if (reincarnationCount !== undefined && reincarnationCount > 0) {
    multipliers.push(1 + reincarnationCount * 0.02);
  }

  // 乘区 9：IFRS十八条收集（答题修为专属）
  if (ifrsBonus !== undefined && ifrsBonus > 0) {
    multipliers.push(1 + ifrsBonus);
  }

  return clampOutput(baseExp, multipliers);
}

/**
 * 建筑驻守产出总计算
 * 应用 5 个乘区（道心/连击不参与建筑产出）
 */
export function calcBuildingOutput(
  baseOutput: number,
  gameDay?: number,
  buildingLevelMultiplier?: number,
  hasQicaiBonus?: boolean,
  hasTianjiaoField?: boolean,
  isWorshipping?: boolean,
  reincarnationCount?: number,
): number {
  const multipliers: number[] = [];

  // 乘区 4：灵潮
  if (gameDay !== undefined) {
    const tide = getTideState(gameDay);
    if (tide.phase === "surge") multipliers.push(1.3);
    else if (tide.phase === "ebb") multipliers.push(1.25); // 建筑在灵衰期+25%
  }

  // 乘区 5：建筑等级
  if (buildingLevelMultiplier !== undefined) {
    multipliers.push(buildingLevelMultiplier);
  }

  // 乘区 6：奇才
  if (hasQicaiBonus) multipliers.push(1.0);

  // 乘区 7：天骄
  if (hasTianjiaoField) {
    multipliers.push(isWorshipping ? 0.55 : 1.0); // Lv.5大殿供奉加成0.5→0.55
  }

  // 乘区 8：轮回
  if (reincarnationCount !== undefined && reincarnationCount > 0) {
    multipliers.push(1 + reincarnationCount * 0.02);
  }

  return clampOutput(baseOutput, multipliers);
}

/**
 * 寻访/据点资源产出计算
 * 应用 4 个乘区（不需要道心/连击/建筑等级）
 */
export function calcExplorationOutput(
  baseOutput: number,
  gameDay?: number,
  hasTianjiaoField?: boolean,
  reincarnationCount?: number,
): number {
  const multipliers: number[] = [];

  // 乘区 4：灵潮
  if (gameDay !== undefined) {
    const tide = getTideState(gameDay);
    if (tide.phase === "surge") multipliers.push(1.3);
  }

  // 乘区 7：天骄
  if (hasTianjiaoField) multipliers.push(1.0);

  // 乘区 8：轮回
  if (reincarnationCount !== undefined && reincarnationCount > 0) {
    multipliers.push(1 + reincarnationCount * 0.02);
  }

  return clampOutput(baseOutput, multipliers);
}

/**
 * 模拟考修为产出
 * 模拟考倍率固定为基础值的 EXAM_BASE_RATE（日常刷题的EXAM_BASE_RATE倍）
 * 天骄持有者翻倍
 */
export const EXAM_BASE_RATE = 0.3;
export const EXAM_TIANJIAO_MULTIPLIER = 2.0;

export function calcMockExamExp(
  correctCount: number,
  hasTianjiao: boolean,
  reincarnationCount?: number,
): number {
  const base = correctCount * EXAM_BASE_RATE;
  const tianjiaoMult = hasTianjiao ? EXAM_TIANJIAO_MULTIPLIER : 1.0;
  const multipliers = [tianjiaoMult];

  // 乘区 8：轮回
  if (reincarnationCount !== undefined && reincarnationCount > 0) {
    multipliers.push(1 + reincarnationCount * 0.02);
  }

  return clampOutput(base, multipliers);
}
