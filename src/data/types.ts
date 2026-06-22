// ── Core data types for the entire game ──

/** Question types */
export type QuestionType = "single" | "multi" | "judge";

/** A single question from any exam */
export interface Question {
  id: string;
  originalId: number;
  type: QuestionType;
  subject: string;
  stem: string;
  options: Record<string, string>;
  correctAnswer: string[];
  analysis: string;
  year: string;
}

/** An exam configuration */
export interface ExamConfig {
  examId: string;
  examName: string;
  examNameShort: string;
  version: string;
  totalQuestions: number;
  subjects: ExamSubject[];
  subjectColors: Record<string, string>;
}

export interface ExamSubject {
  id: string;
  name: string;
  order: number;
}

/** Player's daily stats */
export interface DailyStats {
  date: string;          // "2026-06-19"
  questionsAnswered: number;
  questionsCorrect: number;
  maxCombo: number;
  combo: number;         // current combo
  accuracy: number;
  wrongReviewed: number;
}

// ── 道心系统（每日逐次效率递增）──
const DAOXIN_STEP = 0.25;
const DAOXIN_MAX = 3.0;
/** 跨天道心溢出留存比例：次日道心 = 1.0 + 昨日超出1.0部分 × DAOXIN_CARRYOVER_RATE */
const DAOXIN_CARRYOVER_RATE = 0.3;

interface DaoXinData {
  date: string;
  count: number;
}

export function getDaoXinData(): DaoXinData {
  try {
    const raw = localStorage.getItem("game_daoxin");
    if (!raw) return { date: new Date().toISOString().slice(0, 10), count: 0 };
    const data: DaoXinData = JSON.parse(raw);
    const today = new Date().toISOString().slice(0, 10);
    if (data.date !== today) {
      // 跨天：计算昨日溢出（超出1.0的部分），次日保留 DAOXIN_CARRYOVER_RATE
      const overflow = Math.max(0, data.count - (1 / DAOXIN_STEP));
      const carryover = Math.round(overflow * DAOXIN_CARRYOVER_RATE);
      return { date: today, count: carryover };
    }
    return data;
  } catch { return { date: new Date().toISOString().slice(0, 10), count: 0 }; }
}

export function recordDaoXinAction(): number {
  const data = getDaoXinData();
  data.count++;
  localStorage.setItem("game_daoxin", JSON.stringify(data));
  return getDaoXinMultiplier(data.count);
}

export function getDaoXinMultiplier(count?: number): number {
  const c = count ?? getDaoXinData().count;
  return Math.min(DAOXIN_MAX, 1 + c * DAOXIN_STEP);
}

export function getDaoXinProgress(): number {
  const data = getDaoXinData();
  const maxActions = Math.round((DAOXIN_MAX - 1) / DAOXIN_STEP);
  return Math.min(1, data.count / maxActions);
}

export function getDaoXinNextStep(): number {
  const data = getDaoXinData();
  const maxActions = Math.round((DAOXIN_MAX - 1) / DAOXIN_STEP);
  return Math.max(0, maxActions - data.count);
}

/** Player's overall game progress */
export interface PlayerProgress {
  cultivationLevel: string;
  cultivationExp: number;
  sectPower: number;
  reputation: number;
  resources: {
    spiritStones: number;
    cultivation: number;
    disciples: number;
  };
}

/** Player profile - stored in cloud later */
export interface PlayerProfile {
  userId: string;
  nickname: string;
  sectName: string;
  currentExam: string;
  createdAt: string;
}

/** Leaderboard entry - cross-exam comparable */
export interface LeaderboardEntry {
  rank: number;
  nickname: string;
  sectName: string;
  dailyQuestions: number;
  maxCombo: number;
  totalPower: number;
  daysActive: number;
  currentLevel: string;
  examName: string;
  date: string;
}

/** A wrong answer record */
export interface WrongQuestionEntry {
  questionId: string;
  subject: string;
  userAnswer: string[];
  correctAnswer: string[];
  wrongDate: string;     // "2026-06-19"
  reviewed: boolean;
  reviewCount: number;
}

/** Daily cultivation record (sign-in / base cultivation) */
export interface DailyCultivation {
  date: string;
  baseGranted: boolean;  // 30 base cultivation claimed today
  quizExp: number;       // exp earned from answering questions today
  comboExp: number;      // exp earned from combos today
  totalExp: number;      // total exp gained today (base + quiz + combo)
}

/** Realm / cultivation stage definition */
export interface RealmDef {
  name: string;
  icon: string;
  minExp: number;
  maxExp: number;
}

export const REALMS: RealmDef[] = [
  { name: "凡人",    icon: "🧑",   minExp: 0,      maxExp: 100 },
  { name: "练气期",  icon: "💨",   minExp: 100,    maxExp: 1000 },
  { name: "筑基期",  icon: "🪨",   minExp: 1000,   maxExp: 3000 },
  { name: "金丹期",  icon: "✨",   minExp: 3000,   maxExp: 6000 },
  { name: "元婴期",  icon: "👶",   minExp: 6000,   maxExp: 10000 },
  { name: "化神期",  icon: "🌌",   minExp: 10000,  maxExp: 15000 },
  { name: "合体期",  icon: "⚡",   minExp: 15000,  maxExp: 21000 },
  { name: "大乘期",  icon: "☀️",   minExp: 21000,  maxExp: 28000 },
  { name: "渡劫期",  icon: "🌩️",   minExp: 28000,  maxExp: 36000 },
  { name: "飞升",    icon: "🐉",   minExp: 36000,  maxExp: Infinity },
];

export function getRealm(exp: number): RealmDef {
  let realm = REALMS[0];
  for (const r of REALMS) {
    if (exp >= r.minExp) realm = r;
  }
  return realm;
}

export function getRealmProgress(exp: number): { current: RealmDef; next: RealmDef | null; progress: number } {
  const current = getRealm(exp);
  const idx = REALMS.indexOf(current);
  const next = idx < REALMS.length - 1 ? REALMS[idx + 1] : null;
  
  if (!next) return { current, next: null, progress: 1 };
  
  const range = next.minExp - current.minExp;
  const progress = range > 0 ? (exp - current.minExp) / range : 1;
  return { current, next, progress: Math.min(progress, 1) };
}

// ── Playthrough / Ascension System (二周目 / 飞升轮回) ──
// 数据层已就绪，UI 层待后续实现

/** A single playthrough (一周目 / 二周目 / 三周目...) */
export interface Playthrough {
  id: string;                // "run_20260619_001"
  playNumber: number;        // 1, 2, 3...
  startDate: string;         // "2026-06-19"
  ascended: boolean;         // 是否已飞升（解锁二周目）
  ascensionDate?: string;    // 飞升日期
  eliteDisciples?: string[]; // 带到下一周目的精英弟子 ID（最多 3 名）
  keptBuilding?: string;     // 自选保留的核心建筑 ID（仅 1 座）
}

/** 飞升时快照 — 记录一周目结束时的重要数据，供二周目继承计算 */
export interface AscensionSnapshot {
  playNumber: number;
  ascensionDate: string;
  
  // 用于继承计算的原始值
  maxSectLevel: number;
  maxBuildingLevels: Record<string, number>;  // 建筑名 → 等级
  totalSpiritStones: number;
  
  // 继承依据上述规则计算后的结果（便于调试和展示）
  inheritedSectLevel: number;
  inheritedSpiritStones: number;
  inheritedBuildingLevels: Record<string, number>;
}

/** 二周目继承物品 — 玩家进入新周目时注入的起始资产 */
export interface InheritedItems {
  playthroughId: string;
  
  // 比例继承
  sectLevel: number;           // 宗门等级 * 50%，向下取整
  spiritStones: number;        // 灵石 * 30%，上限 10000
  keptBuilding: {              // 自选保留的建筑，等级同步下调
    id: string;
    name: string;
    level: number;             // 原等级 * 50%，向下取整
  } | null;
  
  // 完整保留
  eliteDisciples: string[];    // 精英弟子 ID（最多 3）
  achievements: string[];      // 已解锁成就（永久）
}

// ── Sect / Building System (宗门经营层) ──

/** 宗门状态 */
export interface SectState {
  level: number;
  spiritStones: number;
  materials: MaterialStorage;                 // 材料库存
  buildings: {
    library: number;
    alchemyRoom: number;
    trainingGround: number;
    questHall: number;  // 题库楼
    vault: number;      // 宗门宝库
  };
  placedBuildings: PlacedBuilding[];          // 地图上已放置的建筑
  lastDailyCollect: string | null;
  /** 弟子自动挂机最后结算时间戳 (ms) */
  lastAutoCollect?: number;
  /** 古籍 */
  ancientBooks: number;
  /** 官职委任 { 职位: 弟子id } */
  officers: { master?: string; recruit?: string; pill?: string; deduce?: string };
  /** 护山大阵等级（0=未激活） */
  array: { defense: number; study: number; resource: number };
}

/** 宗门等级定义 */
export interface SectLevelDef {
  level: number;
  name: string;
  upgradeCost: number;        // 升级到本级所需灵石（1→2 需要 upgradeCost of level 2）
}

export const SECT_LEVELS: SectLevelDef[] = [
  { level: 1,  name: "初入江湖", upgradeCost: 0 },
  { level: 2,  name: "小有名气", upgradeCost: 50 },
  { level: 3,  name: "声名鹊起", upgradeCost: 150 },
  { level: 4,  name: "名震一方", upgradeCost: 300 },
  { level: 5,  name: "威震四海", upgradeCost: 500 },
  { level: 6,  name: "天下闻名", upgradeCost: 800 },
  { level: 7,  name: "一方霸主", upgradeCost: 1200 },
  { level: 8,  name: "名门大派", upgradeCost: 1800 },
  { level: 9,  name: "泰山北斗", upgradeCost: 2500 },
  { level: 10, name: "万宗之主", upgradeCost: 3500 },
];

export type BuildingId = "library" | "alchemyRoom" | "trainingGround" | "questHall" | "vault";

/** 建筑定义 */
export interface BuildingDef {
  id: BuildingId;
  name: string;
  icon: string;
  description: string;
  effectDesc: string;
  upgradeCost: (level: number) => number;   // 从 level 升到 level+1 的费用
  maxLevel: number;
  /** 建造前提的宗门等级 */
  unlockSectLevel: number;
}

export const BUILDING_DEFS: BuildingDef[] = [
  {
    id: "library",
    name: "藏经阁",
    icon: "📖",
    description: "典藏万卷经书，加速修行感悟",
    effectDesc: "每级 +10% 答题修为收益",
    upgradeCost: (lvl) => 30 * (lvl + 1),
    maxLevel: 10,
    unlockSectLevel: 1,
  },
  {
    id: "alchemyRoom",
    name: "炼丹房",
    icon: "🧪",
    description: "炼制灵丹妙药，每日产出灵石",
    effectDesc: "每级每日 +5 灵石",
    upgradeCost: (lvl) => 20 * (lvl + 1),
    maxLevel: 10,
    unlockSectLevel: 1,
  },
  {
    id: "trainingGround",
    name: "演武场",
    icon: "🗡️",
    description: "切磋武艺，突破自身极限",
    effectDesc: "每级连击奖励上限 +1",
    upgradeCost: (lvl) => 25 * (lvl + 1),
    maxLevel: 10,
    unlockSectLevel: 2,
  },
  {
    id: "questHall",
    name: "题库楼",
    icon: "📚",
    description: "典藏各科真题，每日产出古籍",
    effectDesc: "每级每日 +1 古籍产出",
    upgradeCost: (lvl) => 35 * (lvl + 1),
    maxLevel: 10,
    unlockSectLevel: 1,
  },
  {
    id: "vault",
    name: "宗门宝库",
    icon: "🏦",
    description: "储藏宗门灵石与珍稀资源",
    effectDesc: "每级灵石存储上限 +500，每日灵石产出 +5",
    upgradeCost: (lvl) => 40 * (lvl + 1),
    maxLevel: 10,
    unlockSectLevel: 2,
  },
];

/** 创建默认宗门状态（含初始资源用于调试和体验） */
export function createDefaultSect(): SectState {
  return {
    level: 2,
    spiritStones: 800,
    materials: { herb: 5, cinnabar: 2, pill: 5, ore: 20, iron: 2, equip: 1 }, // 初始材料：有丹药+矿石可用
    buildings: { library: 0, alchemyRoom: 0, trainingGround: 0, questHall: 0, vault: 0 },
    placedBuildings: [],
    lastDailyCollect: null,
    lastAutoCollect: Date.now(),
    ancientBooks: 15, // 初始赠送15本古籍用于体验（悟道+晋升各够一次）
    officers: {},
    array: { defense: 0, study: 0, resource: 0 }, // 护山大阵等级
  };
}

// ── 护山大阵系统 ──
export type ArrayRoute = "defense" | "study" | "resource";
export type ArrayState = Record<ArrayRoute, number>; // 0-5

export const ARRAY_ROUTE_LABELS: Record<ArrayRoute, string> = {
  defense: "白虎·防御阵",
  study: "青龙·推演阵",
  resource: "玄武·资源阵",
};

export const ARRAY_ROUTE_ICONS: Record<ArrayRoute, string> = {
  defense: "🐅",
  study: "🐉",
  resource: "🐢",
};

export const ARRAY_ROUTE_DESCS: Record<ArrayRoute, string> = {
  defense: "提升宗门防御 · 抵御AI进攻",
  study: "提升答题修为获取效率",
  resource: "提升弟子挂机 + 建筑产出",
};

/** 护山大阵各级所需灵石 */
export const ARRAY_UPGRADE_COST: Record<number, number> = {
  1: 100,
  2: 200,
  3: 400,
  4: 700,
  5: 1100,
};

/** 护山大阵各级效果倍率（每级+6%，满级30%） */
export function getArrayEffect(level: number): number {
  if (level <= 0) return 0;
  return level * 0.06; // 1→0.06, 2→0.12, 3→0.18, 4→0.24, 5→0.30
}

/** 计算护山大阵加持（基于上阵弟子平均战力）*/
export function getArrayBonus(array: ArrayState, allDisciples: Disciple[]): {
  defensePct: number;
  studyPct: number;
  resourcePct: number;
} {
  const garrDisciples = allDisciples.filter((d) => d.garrisonBuilding);
  const avgPower = garrDisciples.length > 0
    ? Math.round(garrDisciples.reduce((s, d) => s + getDisciplePower(d), 0) / garrDisciples.length)
    : 0;
  const powerFactor = 1 + avgPower / 1000; // 最高约4x
  return {
    defensePct: Math.round(getArrayEffect(array.defense) * powerFactor * 100),
    studyPct: Math.round(getArrayEffect(array.study) * powerFactor * 100),
    resourcePct: Math.round(getArrayEffect(array.resource) * powerFactor * 100),
  };
}

/**
 * 境界→战力全局加成
 * 凡人0%  炼气+2%  筑基+4%  金丹+6%  元婴+8%  化神+10%  合体+12%  大乘+14%  渡劫+16%  飞升+20%
 */
export function getRealmPowerBonus(cultivationExp: number): number {
  const realm = getRealm(cultivationExp);
  const bonusMap: Record<string, number> = {
    "炼气期": 0.02, "筑基期": 0.04, "金丹期": 0.06, "元婴期": 0.08,
    "化神期": 0.10, "合体期": 0.12, "大乘期": 0.14, "渡劫期": 0.16, "飞升": 0.20,
  };
  return bonusMap[realm.name] || 0;
}

/**
 * 计算单个弟子战力 (v2: 品阶倍率+权重均衡)
 * formula: (level×8 + talent×0.8 + luck×0.5) × rankMultiplier + permanentPower
 * @param sectLevel 用于苏慕晴分阶段倍率（不传则使用旧×1.8兜底）
 * @param qicaiCount 用于苏慕晴分阶段倍率
 * @param cultivationExp 用于境界→战力加成（不传则不加成）
 */
export function getDisciplePower(d: Disciple, sectLevel?: number, qicaiCount?: number, cultivationExp?: number): number {
  const rankMult = d.rank === "elder" ? 1.5 : d.rank === "core" ? 1.3 : d.rank === "inner" ? 1.15 : 1.0;
  // 普通弟子「勤能补拙」：根据成长阶段提升有效资质
  let effectiveTalent = d.talent;
  if (d.specialType !== "qicai" && d.specialType !== "tianjiao" && d.specialType !== "transmigrator") {
    const growth = getNormalGrowthData(d.id);
    const stageCap = getNormalTalentCap(growth.stage);
    // 成长资质 = min(资质进阶量, stageCap - 原始资质), 保证不超上限且不低于原始资质
    const growthTalent = Math.min(growth.totalCorrect * 0.1, stageCap - d.talent);
    effectiveTalent = Math.max(d.talent, Math.round(d.talent + growthTalent));
  }
  let power = Math.round(
    (d.level * 8 + effectiveTalent * 0.8 + d.luck * 0.5) * rankMult + (d.permanentPower || 0)
  );
  // 天骄专属词条：剑心通明 → 分阶段倍率（苏慕晴接入 getSumuqinStage）
  if (d.trait === "t_sword") {
    const mult = (sectLevel !== undefined && qicaiCount !== undefined)
      ? getSumuqinStage(sectLevel, qicaiCount).powerMultiplier
      : 1.8; // 未传参时保持旧×1.8兜底
    power = Math.round(power * mult);
  }
  // 境界→战力全局加成
  if (cultivationExp !== undefined) {
    const realmBonus = 1 + getRealmPowerBonus(cultivationExp);
    power = Math.round(power * realmBonus);
  }
  return power;
}

/** 藏经阁 buff：答题修为倍率 */
export function getLibraryExpMultiplier(libraryLevel: number): number {
  return 1 + libraryLevel * 0.1;  // Lv0=1x, Lv1=1.1x, Lv5=1.5x, Lv10=2x
}

/** 炼丹房每日灵石产量 */
export function getAlchemyDailyYield(alchemyLevel: number): number {
  return alchemyLevel * 5;  // Lv1=5, Lv5=25, Lv10=50
}

/** 题库楼每日古籍产出 */
export function getQuestHallDailyYield(level: number): number {
  return level; // Lv1=1, Lv5=5, Lv10=10
}

/** 宗门宝库每日灵石产出 */
export function getVaultDailyYield(level: number): number {
  return level * 5; // Lv1=5, Lv5=25, Lv10=50
}

/** 宗门宝库灵石存储上限 */
export function getVaultStorageLimit(level: number): number {
  return level * 500; // Lv1=500, Lv5=2500, Lv10=5000
}

/** 演武场：连击奖励上限加成（基础 5，每级 +1） */
export function getMaxComboReward(trainingLevel: number): number {
  return 5 + trainingLevel;  // Lv0=5, Lv1=6, Lv5=10, Lv10=15
}

/** 获取宗门等级定义 */
export function getSectLevelDef(level: number): SectLevelDef {
  return SECT_LEVELS[Math.min(level - 1, SECT_LEVELS.length - 1)];
}


// ── 普通弟子「勤能补拙」成长系统 ──
export const NORMAL_GROWTH_KEY = "game_normal_growth_data";

export interface NormalGrowthState {
  /** 累计答对题数（只计算普通弟子） */
  totalCorrect: number;
  /** 累计驻守天数 */
  garrisonDays: number;
  /** 当前阶段 0=见习, 1=熟手, 2=骨干 */
  stage: number;
  /** 是否已晋升为骨干 */
  isBackbone: boolean;
}

export function getDefaultNormalGrowth(): NormalGrowthState {
  return { totalCorrect: 0, garrisonDays: 0, stage: 0, isBackbone: false };
}

export function getNormalGrowthData(discipleId: string): NormalGrowthState {
  try {
    const raw = localStorage.getItem(NORMAL_GROWTH_KEY);
    const data: Record<string, NormalGrowthState> = raw ? JSON.parse(raw) : {};
    return data[discipleId] || getDefaultNormalGrowth();
  } catch {
    return getDefaultNormalGrowth();
  }
}

export function saveNormalGrowthData(discipleId: string, state: NormalGrowthState): void {
  try {
    const raw = localStorage.getItem(NORMAL_GROWTH_KEY);
    const data: Record<string, NormalGrowthState> = raw ? JSON.parse(raw) : {};
    data[discipleId] = state;
    localStorage.setItem(NORMAL_GROWTH_KEY, JSON.stringify(data));
  } catch { /* ignore */ }
}

export function addNormalExp(discipleId: string, correctCount: number): void {
  const state = getNormalGrowthData(discipleId);
  state.totalCorrect += correctCount;
  // 阶段晋升判定
  if (!state.isBackbone && state.totalCorrect >= 200) {
    state.stage = 2;
    state.isBackbone = true;
  } else if (state.stage < 1 && state.totalCorrect >= 50) {
    state.stage = 1;
  }
  saveNormalGrowthData(discipleId, state);
}

export function getNormalTalentCap(stage: number): number {
  if (stage >= 2) return 99;   // 骨干
  if (stage >= 1) return 70;   // 熟手
  return 50;                    // 见习
}

export function getNormalGarrisonBonus(discipleId: string): number {
  const state = getNormalGrowthData(discipleId);
  return state.isBackbone ? 1.20 : 1.0; // 骨干驻守+20%
}

// ── Achievement System (成就系统) ──



// ── IFRS 十八天条收集系统 ──
export const IFRS_KEY = "game_ifrs_collected";

/** IFRS 十八天条定义 */
export const IFRS_ARTICLES: { id: string; name: string; subject: string; desc: string }[] = [
  { id: "ifrs_01", name: "第一条·收入确认", subject: "收入", desc: "客户合同收入确认五步法" },
  { id: "ifrs_02", name: "第二条·存货计量", subject: "存货", desc: "存货成本计量与可变现净值" },
  { id: "ifrs_03", name: "第三条·长期资产", subject: "固定资产", desc: "固定资产折旧与减值" },
  { id: "ifrs_04", name: "第四条·金融工具", subject: "金融", desc: "金融资产分类与计量" },
  { id: "ifrs_05", name: "第五条·租赁", subject: "租赁", desc: "使用权资产与租赁负债" },
  { id: "ifrs_06", name: "第六条·政府补助", subject: "补助", desc: "政府补助确认与摊销" },
  { id: "ifrs_07", name: "第七条·所得税", subject: "税务", desc: "递延所得税资产与负债" },
  { id: "ifrs_08", name: "第八条·合并报表", subject: "合并", desc: "合并范围与控制权判断" },
  { id: "ifrs_09", name: "第九条·商誉", subject: "商誉", desc: "商誉初始确认与减值测试" },
  { id: "ifrs_10", name: "第十条·股份支付", subject: "股权", desc: "股份支付公允价值计量" },
  { id: "ifrs_11", name: "第十一条·持有待售", subject: "处置", desc: "持有待售资产分类" },
  { id: "ifrs_12", name: "第十二条·关联方", subject: "关联方", desc: "关联方关系及其交易披露" },
  { id: "ifrs_13", name: "第十三条·公允计量", subject: "公允", desc: "公允价值三层级计量" },
  { id: "ifrs_14", name: "第十四条·研发支出", subject: "研发", desc: "研发支出资本化条件" },
  { id: "ifrs_15", name: "第十五条·或有事项", subject: "或有", desc: "预计负债与或有资产" },
  { id: "ifrs_16", name: "第十六条·会计变更", subject: "变更", desc: "会计政策变更与差错更正" },
  { id: "ifrs_17", name: "第十七条·每股收益", subject: "收益", desc: "基本与稀释每股收益计算" },
  { id: "ifrs_18", name: "第十八条·报表列报", subject: "列报", desc: "财务报表列报与附注披露" },
];

export function getIfrsCollected(): string[] {
  const raw = localStorage.getItem(IFRS_KEY);
  return raw ? JSON.parse(raw) : [];
}

export function saveIfrsCollected(ids: string[]): void {
  localStorage.setItem(IFRS_KEY, JSON.stringify([...new Set(ids)]));
}

/** 解锁一条准则（自动去重） */
export function unlockIfrsArticle(id: string): void {
  const collected = getIfrsCollected();
  if (!collected.includes(id)) {
    collected.push(id);
    saveIfrsCollected(collected);
  }
}

/** 获取已收集/总数 */
export function getIfrsProgress(): { collected: number; total: number; ids: string[] } {
  const ids = getIfrsCollected();
  return { collected: ids.length, total: IFRS_ARTICLES.length, ids };
}

/** 已收集条目的答题修为加成（每收集一条+1%，上限+18%） */
export function getIfrsQuizBonus(): number {
  const { collected } = getIfrsProgress();
  return collected * 0.01;
}

// ── 审计地狱 debuff（连续战败惩罚） ──
export const AUDIT_HELL_KEY = "game_audit_hell";
export const AUDIT_HELL_MAX = 3;       // 连续3次战败触发
export const AUDIT_HELL_DURATION = 30;  // 30分钟 debuff
export const AUDIT_HELL_PENALTY = 0.10; // 道心上限 -10%

export interface AuditHellState {
  consecutiveDefeats: number;
  expiresAt: number;  // 0 = 未触发
}

export function getAuditHell(): AuditHellState {
  const raw = localStorage.getItem(AUDIT_HELL_KEY);
  if (!raw) return { consecutiveDefeats: 0, expiresAt: 0 };
  try {
    const state = JSON.parse(raw) as AuditHellState;
    if (state.expiresAt > 0 && Date.now() > state.expiresAt) {
      localStorage.removeItem(AUDIT_HELL_KEY);
      return { consecutiveDefeats: 0, expiresAt: 0 };
    }
    return state;
  } catch {
    return { consecutiveDefeats: 0, expiresAt: 0 };
  }
}

export function recordBattleDefeat(): void {
  const state = getAuditHell();
  state.consecutiveDefeats++;
  if (state.consecutiveDefeats >= AUDIT_HELL_MAX) {
    state.expiresAt = Date.now() + AUDIT_HELL_DURATION * 60 * 1000;
  }
  localStorage.setItem(AUDIT_HELL_KEY, JSON.stringify(state));
}

export function recordBattleVictory(): void {
  const state = getAuditHell();
  state.consecutiveDefeats = 0;
  state.expiresAt = 0;
  localStorage.setItem(AUDIT_HELL_KEY, JSON.stringify(state));
}

export function clearAuditHell(): void {
  localStorage.removeItem(AUDIT_HELL_KEY);
}

export function getAuditHellDaoXinPenalty(): number {
  const state = getAuditHell();
  return state.expiresAt > 0 ? AUDIT_HELL_PENALTY : 0;
}

export type AchievementCategory = "quiz" | "combo" | "realm" | "sect" | "building" | "stone" | "special";

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: AchievementCategory;
  /** 条件检查函数：传入当前状态值，返回是否达成 */
  check: (state: AchievementCheckState) => boolean;
}

export interface AchievementCheckState {
  totalAnswered: number;
  totalCorrect: number;
  maxComboEver: number;
  realmName: string;
  sectLevel: number;
  libraryLevel: number;
  alchemyLevel: number;
  trainingLevel: number;
  totalStonesEarned: number;
  totalDaysActive: number;
  /** 每日秘境探险次数跟踪 */
  dailyExpeditions: number;
  lastExpeditionDate: string | null;
  /** 道心（研习模式产出，无经济价值） */
  daoHeart: number;
  /** 符文进度 0-100（全对秘境产出） */
  runeProgress: number;
  /** 资源试炼首通题目 ID 记录（永久保存） */
  firstClearedQuestions: string[];
  /** 当前体力值 */
  stamina: number;
  /** 当日恢复的体力上限 */
  maxStamina: number;
  /** 模拟考完成次数 */
  examCount: number;
  /** 模拟考最佳正确率（小数 0-1） */
  examBestAccuracy: number;
}

/** 掌握度数据：科目ID → { 答对次数, 总尝试次数 } */
export type MasteryData = Record<string, { correct: number; total: number }>;

/** 创建默认掌握度 */
export function createDefaultMastery(): MasteryData {
  return {};
}

/** 秘境探险常量 */
export const EXPEDITION_CONSTANTS = {
  /** 每日最多探险次数 */
  DAILY_LIMIT: 3,
  /** 每次探险消耗灵石（0=不消耗） */
  COST: 0,
  /** 答对基础灵石奖励 */
  BASE_REWARD: 5,
  /** 答对随机浮动 */
  RANDOM_REWARD: 10,
  /** 答错惩罚：扣除次数但不给奖励 */
  WRONG_PENALTY: true,
  /** 快速探索（3题全对）奖励倍率 */
  ALL_CORRECT_MULTIPLIER: 1.5,
  /** 深度探索（5题全对）奖励倍率 */
  DEEP_MULTIPLIER: 2.0,
  /** 秘境题数（快速） */
  QUESTIONS_PER_EXPEDITION: 3,
  /** 秘境题数（深度） */
  DEEP_QUESTIONS: 5,
  /** 每答对一题的基础修为 */
  EXP_PER_CORRECT: 3,
  /** 答对一题给的灵石 */
  STONES_PER_CORRECT: 3,
  /** 研习答对掌握度增长量 */
  MASTERY_PER_STUDY_CORRECT: 1,
  /** 研习答对道心增长量 */
  DAO_HEART_PER_CORRECT: 1,
  /** 重试一次消耗体力 */
  RETRY_STAMINA_COST: 2,
  /** 每日基础体力恢复量 */
  BASE_DAILY_STAMINA: 30,
  /** 藏经阁每级额外体力 */
  STAMINA_PER_LIBRARY_LEVEL: 3,
  /** 每日最大体力上限 */
  MAX_STAMINA: 100,
} as const;

export interface AchievementEntry {
  id: string;
  unlockedAt: string;   // ISO date
  category: AchievementCategory;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  // ── 答题 ──
  { id: "quiz_10",   name: "初入考场",     description: "累计答对 10 题",       icon: "📖", category: "quiz",     check: (s) => s.totalCorrect >= 10 },
  { id: "quiz_50",   name: "小试牛刀",     description: "累计答对 50 题",       icon: "📖", category: "quiz",     check: (s) => s.totalCorrect >= 50 },
  { id: "quiz_200",  name: "笔耕不辍",     description: "累计答对 200 题",      icon: "📖", category: "quiz",     check: (s) => s.totalCorrect >= 200 },
  { id: "quiz_500",  name: "学富五车",     description: "累计答对 500 题",      icon: "📚", category: "quiz",     check: (s) => s.totalCorrect >= 500 },
  { id: "quiz_all",  name: "博览群书",     description: "累计答对 1000 题",     icon: "📚", category: "quiz",     check: (s) => s.totalCorrect >= 1000 },
  // ── 连击 ──
  { id: "combo_5",   name: "初露锋芒",     description: "达成 5 连击",          icon: "🔥", category: "combo",    check: (s) => s.maxComboEver >= 5 },
  { id: "combo_10",  name: "势如破竹",     description: "达成 10 连击",         icon: "🔥", category: "combo",    check: (s) => s.maxComboEver >= 10 },
  { id: "combo_20",  name: "无人能挡",     description: "达成 20 连击",         icon: "🔥", category: "combo",    check: (s) => s.maxComboEver >= 20 },
  // ── 境界 ──
  { id: "realm_2",   name: "初窥门径",     description: "突破至练气期",         icon: "💨", category: "realm",    check: (s) => s.realmName !== "凡人" },
  { id: "realm_4",   name: "金丹大道",     description: "突破至金丹期",         icon: "✨", category: "realm",    check: (s) => ["金丹期","元婴期","化神期","合体期","大乘期","渡劫期","飞升"].includes(s.realmName) },
  { id: "realm_6",   name: "化神之境",     description: "突破至化神期",         icon: "🌌", category: "realm",    check: (s) => ["化神期","合体期","大乘期","渡劫期","飞升"].includes(s.realmName) },
  { id: "realm_10",  name: "飞升成仙",     description: "突破至飞升",           icon: "🐉", category: "realm",    check: (s) => s.realmName === "飞升" },
  // ── 宗门 ──
  { id: "sect_3",    name: "初建山门",     description: "宗门达到 3 级",         icon: "🏛", category: "sect",     check: (s) => s.sectLevel >= 3 },
  { id: "sect_5",    name: "名震一方",     description: "宗门达到 5 级",         icon: "🏛", category: "sect",     check: (s) => s.sectLevel >= 5 },
  { id: "sect_8",    name: "名门大派",     description: "宗门达到 8 级",         icon: "🏛", category: "sect",     check: (s) => s.sectLevel >= 8 },
  { id: "sect_10",   name: "万宗之主",     description: "宗门达到 10 级",        icon: "🏛", category: "sect",     check: (s) => s.sectLevel >= 10 },
  // ── 建筑 ──
  { id: "build_1",   name: "初具雏形",     description: "拥有 1 座建筑",        icon: "🏗️", category: "building", check: (s) => [s.libraryLevel, s.alchemyLevel, s.trainingLevel].filter(l => l > 0).length >= 1 },
  { id: "build_3",   name: "宗门齐全",     description: "解锁全部 3 座建筑",     icon: "🏗️", category: "building", check: (s) => s.libraryLevel > 0 && s.alchemyLevel > 0 && s.trainingLevel > 0 },
  { id: "build_max", name: "登峰造极",     description: "任一建筑升至满级",      icon: "🏗️", category: "building", check: (s) => s.libraryLevel >= 10 || s.alchemyLevel >= 10 || s.trainingLevel >= 10 },
  // ── 灵石 ──
  { id: "stone_500",   name: "小有积蓄",   description: "累计赚取 500 灵石",    icon: "💎", category: "stone",    check: (s) => s.totalStonesEarned >= 500 },
  { id: "stone_2000",  name: "富甲一方",   description: "累计赚取 2000 灵石",   icon: "💎", category: "stone",    check: (s) => s.totalStonesEarned >= 2000 },
  { id: "stone_10000", name: "灵石矿主",   description: "累计赚取 10000 灵石",  icon: "💎", category: "stone",    check: (s) => s.totalStonesEarned >= 10000 },
  // ── 活跃 ──
  { id: "active_7",    name: "坚持不懈",   description: "连续修炼 7 天",        icon: "📅", category: "special",  check: (s) => s.totalDaysActive >= 7 },
  { id: "active_30",   name: "修行狂人",   description: "连续修炼 30 天",       icon: "📅", category: "special",  check: (s) => s.totalDaysActive >= 30 },
  // ── 模拟考 ──
  { id: "exam_1",      name: "初试锋芒",   description: "完成第 1 次限时模拟考", icon: "⏱", category: "combo",    check: (s) => s.examCount >= 1 },
  { id: "exam_5",      name: "限时达人",   description: "完成 5 次限时模拟考",   icon: "⏱", category: "combo",    check: (s) => s.examCount >= 5 },
  { id: "exam_90",     name: "考场稳手",   description: "单次模拟考正确率≥90%", icon: "🎯", category: "combo",    check: (s) => s.examBestAccuracy >= 0.9 },
  { id: "exam_full",   name: "满分冲刺",   description: "单次模拟考正确率100%",  icon: "🏆", category: "combo",    check: (s) => s.examBestAccuracy >= 1.0 },
];

// ── Disciple System (弟子系统) ──

export type DiscipleRank = "outer" | "inner" | "core" | "elder";

/** 品阶晋升条件 */
export const RANK_PROMOTION: Record<DiscipleRank, {
  minLevel: number; label: string;
  books: number;  // 古籍
  pills: number;  // 悟道丹
  stones: number; // 灵石（手续费）
  ore?: number;   // 矿石（仅核心→长老）
  cycleMat?: number; // 轮回材料（仅长老）
} | null> = {
  outer: null,
  inner: { minLevel: 4, label: "内门", books: 10, pills: 3, stones: 200 },
  core: { minLevel: 7, label: "核心", books: 25, pills: 0, stones: 500 },
  elder: { minLevel: 10, label: "长老", books: 50, pills: 0, stones: 1000, ore: 20, cycleMat: 1 },
};

/** 检查品阶晋升可能性 */
export function canPromoteRank(
  disciple: { level: number; rank: DiscipleRank },
  sect: { spiritStones: number; ancientBooks: number; materials: MaterialStorage },
): { ok: boolean; nextRank: DiscipleRank; cost: { stones: number; books: number; pills: number; ore?: number; cycleMat?: number }; reason: string } | null {
  const order: DiscipleRank[] = ["outer", "inner", "core", "elder"];
  const idx = order.indexOf(disciple.rank);
  if (idx >= order.length - 1) return null;
  const nextRank = order[idx + 1];
  const prom = RANK_PROMOTION[nextRank];
  if (!prom) return null;
  const cost = { stones: prom.stones, books: prom.books, pills: prom.pills, ore: prom.ore, cycleMat: prom.cycleMat };
  if (disciple.level < prom.minLevel) return { ok: false, nextRank, cost, reason: `需要 Lv.${prom.minLevel}` };
  // 战力隐性门槛
  const power = getDisciplePower(disciple as any);
  const powerThresholds: Record<string, number> = { inner: 120, core: 350, elder: 800 };
  const needPower = powerThresholds[nextRank] || 0;
  if (needPower > 0 && power < needPower) return { ok: false, nextRank, cost, reason: `战力不足！需要 ${needPower}（当前 ${power}）` };
  if (sect.ancientBooks < prom.books) return { ok: false, nextRank, cost, reason: `古籍不足！需要 ${prom.books} 本` };
  if (prom.pills > 0 && sect.materials.pill < prom.pills) return { ok: false, nextRank, cost, reason: `悟道丹不足！需要 ${prom.pills} 枚` };
  if (prom.ore && sect.materials.ore < prom.ore) return { ok: false, nextRank, cost, reason: `矿石不足！需要 ${prom.ore} 块` };
  if (sect.spiritStones < prom.stones) return { ok: false, nextRank, cost, reason: `灵石不足！需要 ${prom.stones}💎` };
  return { ok: true, nextRank, cost, reason: "" };
}

/** 古籍悟道：1本古籍=10经验 */
export const ANCIENT_BOOK_EXP = 10;

/** 悟道丹投喂：1枚=30经验 */
export const PILL_EXP = 30;

/** 矿石淬体：10矿石=5永久战力 */
export const ORE_PER_POWER = 5;   // 战力/每次
export const ORE_COST_PER = 10;   // 矿石/每次
export const MAX_ORE_POWER = 500; // 单弟子上限

/** 弟子性格 */
export type DisciplePersonality = "正直" | "冷静" | "激进" | "谨慎";
/** 灵根属性 */
export type AptitudeElement = "金" | "木" | "水" | "火" | "土";
/** 弟子特长 */
export type DiscipleSpecialty = "炼丹" | "炼器" | "管理" | "战斗";

/** 资质品质等级 */
export function getTalentQuality(talent: number): { label: string; color: string } {
  if (talent >= 76) return { label: "传说", color: "#FF6B35" };
  if (talent >= 51) return { label: "稀有", color: "#7F77DD" };
  if (talent >= 26) return { label: "优秀", color: "#378ADD" };
  return { label: "普通", color: "#888780" };
}

// ── Equipment System (装备系统 + 三流派) ──

export type EquipmentSlot = "weapon" | "armor" | "accessory";
export type EquipmentSet = "farming" | "study" | "war"; // 种田/刷题/攻城

export interface EquipmentDef {
  id: string;
  name: string;
  icon: string;
  slot: EquipmentSlot;
  set: EquipmentSet;
  /** 战力加成 */
  power: number;
  /** 灵石产出加成（种田流） */
  stoneBonus: number;
  /** 修为加成（刷题流） */
  expBonus: number;
  /** 攻城战力加成（攻城流） */
  warBonus: number;
  /** 锻造所需材料 */
  craftCost: { iron?: number; equip?: number; spiritStones?: number };
  tier: number; // 1-5
}

/** 基础装备表（可锻造） */
export const EQUIPMENT_DEFS: EquipmentDef[] = [
  // 种田流
  { id: "farm_1", name: "木锄", icon: "🪵", slot: "weapon", set: "farming", power: 10, stoneBonus: 5, expBonus: 0, warBonus: 0, craftCost: { iron: 1 }, tier: 1 },
  { id: "farm_2", name: "铁犁", icon: "⚙️", slot: "weapon", set: "farming", power: 30, stoneBonus: 15, expBonus: 0, warBonus: 0, craftCost: { iron: 3, spiritStones: 30 }, tier: 2 },
  { id: "farm_3", name: "灵锄", icon: "🌟", slot: "weapon", set: "farming", power: 80, stoneBonus: 40, expBonus: 0, warBonus: 0, craftCost: { iron: 5, equip: 1, spiritStones: 100 }, tier: 3 },
  // 刷题流
  { id: "study_1", name: "竹简", icon: "📜", slot: "armor", set: "study", power: 10, stoneBonus: 0, expBonus: 5, warBonus: 0, craftCost: { iron: 1 }, tier: 1 },
  { id: "study_2", name: "经卷", icon: "📖", slot: "armor", set: "study", power: 30, stoneBonus: 0, expBonus: 15, warBonus: 0, craftCost: { iron: 3, spiritStones: 30 }, tier: 2 },
  { id: "study_3", name: "天书", icon: "🔮", slot: "armor", set: "study", power: 80, stoneBonus: 0, expBonus: 40, warBonus: 0, craftCost: { iron: 5, equip: 1, spiritStones: 100 }, tier: 3 },
  // 攻城流
  { id: "war_1", name: "木剑", icon: "🗡️", slot: "weapon", set: "war", power: 10, stoneBonus: 0, expBonus: 0, warBonus: 5, craftCost: { iron: 1 }, tier: 1 },
  { id: "war_2", name: "铁剑", icon: "⚔️", slot: "weapon", set: "war", power: 30, stoneBonus: 0, expBonus: 0, warBonus: 15, craftCost: { iron: 3, spiritStones: 30 }, tier: 2 },
  { id: "war_3", name: "灵剑", icon: "🗡️", slot: "weapon", set: "war", power: 80, stoneBonus: 0, expBonus: 0, warBonus: 40, craftCost: { iron: 5, equip: 1, spiritStones: 100 }, tier: 3 },
];

export interface Disciple {
  id: string;
  name: string;
  rank: DiscipleRank;
  /** 资质 1-100 */
  talent: number;
  /** 性格 */
  personality: DisciplePersonality;
  /** 灵根 */
  aptitudeElement: AptitudeElement;
  /** 悟性 1-100（影响修炼效率） */
  comprehension: number;
  /** 机缘 1-100（影响探险收益） */
  luck: number;
  /** 特长（最多 2 个） */
  specialties: DiscipleSpecialty[];
  /** 奇才词条 */
  trait: string | null;
  /** 修炼等级 */
  level: number;
  /** 当前经验 */
  exp: number;
  /** 突破所需经验 */
  expToNext: number;
  /** 招募消耗灵石 */
  recruitCost: number;
  /** 弟子头像用 emoji */
  avatar: string;
  /** 状态 */
  status: "idle" | "cultivating" | "mission";
  /** 任务完成时间戳（ms），仅 mission 时有效 */
  missionEndTime?: number;
  /** 任务原始时长（分钟），仅 mission 时有效，用于召回结算 */
  missionDuration?: number;
  /** 寻访任务类型 */
  missionType?: ExpeditionTaskType;
  /** 驻守建筑类型 */
  garrisonBuilding?: string;
  /** 装备栏 */
  equipment: { weapon?: string; armor?: string; accessory?: string };
  /** 已解锁的技能节点ID列表 */
  skills: string[];
  /** 可用技能点数 */
  skillPoints: number;
  /** 渡劫冷却时间（ms），失败后30分钟内不可再尝试 */
  tribulationCooldown?: number;
  /** 矿石淬体永久战力（轮回不清零） */
  permanentPower: number;
  /** 特殊弟子类型 */
  specialType: "normal" | "qicai" | "tianjiao" | "transmigrator";
  /** 特殊弟子唯一标识（如苏慕晴 = "smq_sword"），用于区分同名天骄 */
  specialUniqueId?: string;
}

/** 弟子招募池 — 随机生成（forceQicai=true 强制出奇才，用于保底/轮回赠送）
 *  @param existingNames 已有弟子名字集（可选），用于防重名 */
export function generateDisciple(forceQicai = false, existingNames: Set<string> = new Set()): Disciple {
  const rankWeights: { rank: DiscipleRank; weight: number }[] = [
    { rank: "outer", weight: 60 },
    { rank: "inner", weight: 30 },
    { rank: "core", weight: 9 },
    { rank: "elder", weight: 1 },
  ];
  const roll = Math.random() * 100;
  let cum = 0;
  let rank: DiscipleRank = "outer";
  for (const rw of rankWeights) {
    cum += rw.weight;
    if (roll <= cum) { rank = rw.rank; break; }
  }

  // ── 奇才判定：3%概率，forceQicai 强制出 ──
  const isQicai = forceQicai || Math.random() < 0.03;
  const specialType = isQicai ? "qicai" : "normal";

  // ★ 核心改动：普通 + 奇才数值池完全隔离，无重叠
  // 普通弟子 talent 上限锁定 99，奇才下限锁定 100
  const normalTalentBase = rank === "outer" ? 10 + Math.random() * 20
    : rank === "inner" ? 30 + Math.random() * 25
    : rank === "core" ? 55 + Math.random() * 25
    : 80 + Math.random() * 20;
  const talent = isQicai
    ? Math.min(130, Math.max(100, Math.round(normalTalentBase + 25 + Math.random() * 20)))  // 100~130
    : Math.min(99, Math.round(normalTalentBase));                                            // 锁定 ≤99

  const cost = rank === "outer" ? 20 : rank === "inner" ? 50 : rank === "core" ? 120 : 300;
  const avatars = ["🧑", "👩", "👨", "🧔", "👴", "👵", "🧑‍🦰", "👩‍🦱"];

  // ── 名字库（用户提供的金融修仙国风名库）──
  const nameSurnames = ["苏","陆","温","谢","墨","萧","楚","厉","秦","甄",
    "谷","方","晏","封","卫","律","闻","简","元","陶",
    "顾","沈","云","江","裴","岑","白","孟","程","傅"];
  const nameMid = ["慕","千","云","清","知","思","砚","尘","凌","昭",
    "景","修","怀","亦","之","言","予","辰","秋","珩"];
  const nameEnd = ["渊","舟","笙","策","锋","晏","衡","砚","尧","越",
    "桢","朔","微","遥","辞","澜","嵩","彬","忱","曜"];
  const nameCompound = ["慕容","司空","尉迟","长孙","百里","闻人","上官","钟离","司马","夏侯"];

  function randomName(style: "normal" | "qicai" | "tianjiao", used: Set<string>): string {
    let name: string;
    let attempts = 0;
    do {
      if (style === "qicai" || style === "tianjiao") {
        // 奇才/天骄：三字/四字混合（天骄偏四字）
        const r = Math.random();
        if (r < 0.35 || style === "normal") {  // 三字：单姓 + 中 + 尾
          name = nameSurnames[Math.floor(Math.random() * nameSurnames.length)]
            + nameMid[Math.floor(Math.random() * nameMid.length)]
            + nameEnd[Math.floor(Math.random() * nameEnd.length)];
        } else if (r < 0.70) {                 // 四字-分支1：复姓 + 双名
          name = nameCompound[Math.floor(Math.random() * nameCompound.length)]
            + nameEnd[Math.floor(Math.random() * nameEnd.length)]
            + nameEnd[Math.floor(Math.random() * nameEnd.length)];
        } else {                                // 四字-分支2：单姓 + 双中 + 尾
          name = nameSurnames[Math.floor(Math.random() * nameSurnames.length)]
            + nameMid[Math.floor(Math.random() * nameMid.length)]
            + nameMid[Math.floor(Math.random() * nameMid.length)]
            + nameEnd[Math.floor(Math.random() * nameEnd.length)];
        }
      } else {
        // 普通弟子：仅三字名
        name = nameSurnames[Math.floor(Math.random() * nameSurnames.length)]
          + nameMid[Math.floor(Math.random() * nameMid.length)]
          + nameEnd[Math.floor(Math.random() * nameEnd.length)];
      }
      attempts++;
      if (attempts > 50) break;
    } while (used.has(name));
    used.add(name);
    return name;
  }

  /** 性格随机 */
  const personalities: DisciplePersonality[] = ["正直","冷静","激进","谨慎"];
  /** 灵根随机 */
  const elements: AptitudeElement[] = ["金","木","水","火","土"];
  /** 特长随机（选 1-2 个） */
  const allSpecialties: DiscipleSpecialty[] = ["炼丹","炼器","管理","战斗"];
  const numSpecs = Math.random() < 0.3 ? 2 : 1;
  const shuffledSpecs = [...allSpecialties].sort(() => Math.random() - 0.5);
  const specialties = shuffledSpecs.slice(0, numSpecs);

  /** 悟性：与资质正相关；奇才额外加成 + 锁下限 */
  const comprehensionBase = Math.max(1, talent + Math.round((Math.random() - 0.5) * 30));
  const comprehension = isQicai
    ? Math.min(130, Math.max(100, comprehensionBase + 15 + Math.round(Math.random() * 25)))  // 100~130
    : Math.min(99, Math.max(10, comprehensionBase));                                          // 锁定 ≤99

  /** 机缘：奇才锁下限 80 */
  const luckBase = Math.round(Math.random() * 99) + 1;
  const luck = isQicai
    ? Math.min(130, Math.max(80, luckBase + 10 + Math.round(Math.random() * 15)))  // 80~130
    : Math.min(99, luckBase);                                                      // 锁定 ≤99

  // 奇才：固定双特长 + 1个联动词条；普通弟子沿用旧逻辑
  const qicaiSpecialties = (isQicai && numSpecs < 2)
    ? [...shuffledSpecs.slice(0, 1), shuffledSpecs[1] || shuffledSpecs[0]]
    : specialties;
  const finalSpecialties = isQicai ? [...new Set(qicaiSpecialties)].slice(0, 2) : specialties;
  const finalTrait = isQicai ? rollQicaiTrait() : rollTrait();

  // 奇才初始等级更高（3~8级）
  const initLevel = isQicai ? 3 + Math.floor(Math.random() * 6) : 1;

  // 根据初始等级计算经验
  let initExp = 0;
  let initExpToNext = 30;
  for (let i = 1; i < initLevel; i++) {
    initExpToNext = Math.round(initExpToNext * 2.0);
  }
  initExp = Math.floor(initExpToNext * 0.3);

  return {
    id: `disciple_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: randomName(specialType, existingNames),
    rank,
    talent,
    personality: personalities[Math.floor(Math.random() * personalities.length)],
    aptitudeElement: elements[Math.floor(Math.random() * elements.length)],
    comprehension,
    luck,
    specialties: finalSpecialties,
    level: initLevel,
    exp: initExp,
    expToNext: initExpToNext,
    recruitCost: cost,
    avatar: avatars[Math.floor(Math.random() * avatars.length)],
    status: "idle",
    equipment: {},
    skills: [],
    skillPoints: 3,
    trait: finalTrait,
    permanentPower: 0,
    specialType,
  };
}

/** 天骄生成 — 固定数值，全游戏天花板，无任何随机波动 */
export function generateTianjiao(existingNames: Set<string> = new Set()): Disciple {
  const nameSurnames = ["苏","陆","温","谢","墨","萧","楚","厉","秦","甄",
    "谷","方","晏","封","卫","律","闻","简","元","陶",
    "顾","沈","云","江","裴","岑","白","孟","程","傅"];
  const nameMid = ["慕","千","云","清","知","思","砚","尘","凌","昭",
    "景","修","怀","亦","之","言","予","辰","秋","珩"];
  const nameEnd = ["渊","舟","笙","策","锋","晏","衡","砚","尧","越",
    "桢","朔","微","遥","辞","澜","嵩","彬","忱","曜"];
  const nameCompound = ["慕容","司空","尉迟","长孙","百里","闻人","上官","钟离","司马","夏侯"];

  function tianjiaoName(used: Set<string>): string {
    let name: string;
    let attempts = 0;
    do {
      const r = Math.random();
      if (r < 0.5) {
        // 四字-复姓 + 双名
        name = nameCompound[Math.floor(Math.random() * nameCompound.length)]
          + nameMid[Math.floor(Math.random() * nameMid.length)]
          + nameEnd[Math.floor(Math.random() * nameEnd.length)];
      } else {
        // 四字-单姓 + 双中 + 尾
        name = nameSurnames[Math.floor(Math.random() * nameSurnames.length)]
          + nameMid[Math.floor(Math.random() * nameMid.length)]
          + nameMid[Math.floor(Math.random() * nameMid.length)]
          + nameEnd[Math.floor(Math.random() * nameEnd.length)];
      }
      attempts++;
      if (attempts > 50) break;
    } while (used.has(name));
    used.add(name);
    return name;
  }

  // 六维固定：资质150，其余140
  const TALENT = 150;
  const OTHER_STAT = 140;

  // 等级：8~15级随机
  const initLevel = 8 + Math.floor(Math.random() * 8);
  let initExp = 0;
  let initExpToNext = 30;
  for (let i = 1; i < initLevel; i++) {
    initExpToNext = Math.round(initExpToNext * 2.0);
  }
  initExp = Math.floor(initExpToNext * 0.3);

  return {
    id: `tianjiao_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: tianjiaoName(existingNames),
    rank: "core",  // 天骄保底 core
    talent: TALENT,                        // 资质 150（固定）
    personality: "冷静",
    aptitudeElement: "金",
    comprehension: OTHER_STAT,             // 悟性 140（固定）
    luck: OTHER_STAT,                      // 机缘 140（固定）
    specialties: ["炼丹", "管理"],         // 固定双特长
    level: initLevel,
    exp: initExp,
    expToNext: initExpToNext,
    recruitCost: 0,                        // 天骄免费招募
    avatar: "⭐",
    status: "idle",
    equipment: {},
    skills: [],
    skillPoints: 5,
    trait: rollQicaiTrait(),               // 天骄自带强力词条
    permanentPower: 50,                    // 天骄额外 +50 永久战力
    specialType: "tianjiao",
    specialUniqueId: undefined,
  };
}

// ── 苏慕晴·剑心天骄 固定数据 ──

/** 苏慕晴唯一标识 */
export const SUMUQIN_UNIQUE_ID = "smq_sword";

/** 苏慕晴3条专属词条（顺序固定） */
export const SUMUQIN_TRAITS = ["t_sword", "t_sharp", "t_thunder"];

/** 苏慕晴获取条件 */
export interface SumuqinAcquireCondition {
  /** 宗门等级≥5 */
  minSectLevel: number;
  /** 连续3天每日连击≥30 */
  requiredComboDays: number;
  /** 需要至少2名奇才弟子 */
  minQicaiCount: number;
  /** 需要触发剑意共鸣奇遇 */
  triggerEvent: "sword_resonance";
  /** 结缘消耗灵石 */
  costStones: number;
  /** 结缘消耗古籍 */
  costBooks: number;
}

export const SUMUQIN_ACQUIRE: SumuqinAcquireCondition = {
  minSectLevel: 5,
  requiredComboDays: 3,
  minQicaiCount: 2,
  triggerEvent: "sword_resonance",
  costStones: 500,
  costBooks: 10,
};

/** 剑意传承 buff key */
export const SWORD_BUFF_KEY = "game_buff_sword_inheritance";

/** 剑意传承 buff 数据结构 */
export interface SwordInheritanceBuff {
  /** 激活时间 ISO */
  activatedAt: string;
  /** 持续时长 ms（默认24小时=86400000） */
  durationMs: number;
}

/** 检查剑意传承 buff 是否生效 */
export function isSwordBuffActive(): boolean {
  const raw = localStorage.getItem(SWORD_BUFF_KEY);
  if (!raw) return false;
  try {
    const buf: SwordInheritanceBuff = JSON.parse(raw);
    return Date.now() - new Date(buf.activatedAt).getTime() < buf.durationMs;
  } catch {
    return false;
  }
}

/** 激活剑意传承 buff */
export function activateSwordBuff(): void {
  const buf: SwordInheritanceBuff = {
    activatedAt: new Date().toISOString(),
    durationMs: 86400000, // 24小时
  };
  localStorage.setItem(SWORD_BUFF_KEY, JSON.stringify(buf));
}

/** 生成苏慕晴·剑心天骄 */
export function generateSumuqin(existingNames: Set<string> = new Set()): Disciple {
  const name = existingNames.has("苏慕晴") ? "苏慕晴·剑心" : "苏慕晴";
  existingNames.add(name);

  // 固定数据
  const TALENT = 150;
  const OTHER_STAT = 140;
  const initLevel = 10;
  let initExpToNext = 30;
  for (let i = 1; i < initLevel; i++) initExpToNext = Math.round(initExpToNext * 2.0);
  const initExp = Math.floor(initExpToNext * 0.3);

  // 战力公式：天骄基础 + 剑心×1.8 乘算
  // 在 getDisciplePower 中处理乘算，此处正常返回
  return {
    id: `tianjiao_smq_${Date.now()}`,
    name,
    rank: "core",
    talent: TALENT,
    personality: "冷静",
    aptitudeElement: "金",
    comprehension: OTHER_STAT,
    luck: OTHER_STAT,
    specialties: ["战斗", "管理", "炼丹"], // 3特长
    level: initLevel,
    exp: initExp,
    expToNext: initExpToNext,
    recruitCost: 0,
    avatar: "/images/SuMuqing.png",
    status: "idle",
    equipment: {},
    skills: [],
    skillPoints: 8,
    trait: "t_sword",       // 主词条
    permanentPower: 80,     // 天骄额外80永久战力
    specialType: "tianjiao",
    specialUniqueId: SUMUQIN_UNIQUE_ID,
  };
}

/** 检查 苏慕晴 是否已被招募 */
export function isSumuqinRecruited(disciples: Disciple[]): boolean {
  return disciples.some((d) => d.specialUniqueId === SUMUQIN_UNIQUE_ID);
}

/** 在已有弟子中查找苏慕晴 */
export function findSumuqin(disciples: Disciple[]): Disciple | undefined {
  return disciples.find((d) => d.specialUniqueId === SUMUQIN_UNIQUE_ID);
}

/** 剑意共鸣奇遇 — 检查前置条件是否满足 */
export function checkSwordResonanceConditions(sectLevel: number, dailyCombo: number, qicaiCount: number): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (sectLevel < SUMUQIN_ACQUIRE.minSectLevel) reasons.push(`宗门等级不足（需要≥${SUMUQIN_ACQUIRE.minSectLevel}）`);
  // 连击条件由调用方历史追踪，此处仅检查日常
  if (dailyCombo < 1) reasons.push("今日未答题，无法感知剑意");
  if (qicaiCount < SUMUQIN_ACQUIRE.minQicaiCount) reasons.push(`奇才不足（需要≥${SUMUQIN_ACQUIRE.minQicaiCount}名）`);
  return { ok: reasons.length === 0, reasons };
}

// ── 文渊·文书天骄 ──

/** 文渊唯一标识 */
export const WENYUAN_UNIQUE_ID = "wy_scholar";

/** 文渊获取条件常量 */
export const WENYUAN_ACQUIRE = {
  requireSumuqin: true,
  totalAnswered: 1000,
  needQicaiCount: 3,
  costStones: 1200,
  costBooks: 20,
  peakCombo: 20, // 保代考试连对20题已是极高水准，原100不合理
  examClears: 3,
  expeditions: 5,
};

/** 生成文渊·文书天骄 */
export function generateWenyuan(existingNames: Set<string> = new Set()): Disciple {
  const name = existingNames.has("文渊") ? "文渊·文枢" : "文渊";
  existingNames.add(name);
  const initLevel = 8;
  let expToNext = 30;
  for (let i = 1; i < initLevel; i++) expToNext = Math.round(expToNext * 2.0);
  return {
    id: `tianjiao_wy_${Date.now()}`,
    name,
    rank: "core",
    talent: 135,
    personality: "冷静",
    aptitudeElement: "水",
    comprehension: 145,
    luck: 120,
    specialties: ["管理", "炼丹", "战斗"],
    level: initLevel,
    exp: Math.floor(expToNext * 0.3),
    expToNext,
    recruitCost: 0,
    avatar: "📜",
    status: "idle",
    equipment: {},
    skills: [],
    skillPoints: 6,
    trait: "t_sharp",
    permanentPower: 40,
    specialType: "tianjiao",
    specialUniqueId: WENYUAN_UNIQUE_ID,
  };
}

/** 检查文渊是否已招募 */
export function isWenyuanRecruited(disciples: Disciple[]): boolean {
  return disciples.some((d) => d.specialUniqueId === WENYUAN_UNIQUE_ID);
}

/** 转世者姓名池 */
const TRANSMIGRATOR_NAMES = ["林玄", "叶辰", "萧炎", "牧尘", "秦羽", "张小凡", "韩立", "王林", "罗峰", "陈凡"];

/** 生成转世者（答题辅助型/经营型两类） */
export function generateTransmigrator(existingNames: Set<string> = new Set()): Disciple {
  const baseNames = TRANSMIGRATOR_NAMES.filter((n) => !existingNames.has(n));
  const name = baseNames.length > 0 ? baseNames[Math.floor(Math.random() * baseNames.length)] : "无名";
  existingNames.add(name);

  // 50%概率刷题型(前世记忆) / 50%经营型(前世经营)
  const isStudyType = Math.random() < 0.5;
  const traitId = isStudyType ? "t_pastlife" : "t_pastlife_mgmt";

  return {
    id: "trans_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    name,
    rank: "inner",
    level: 3,
    exp: 0, expToNext: 30,
    talent: 60 + Math.floor(Math.random() * 20),
    comprehension: 60 + Math.floor(Math.random() * 20),
    luck: 50 + Math.floor(Math.random() * 20),
    personality: "中庸",
    aptitudeElement: "水",
    specialties: ["悟道"],
    trait: traitId,
    avatar: "🌀",
    status: "idle",
    equipment: {},
    skills: [],
    skillPoints: 0,
    permanentPower: 0,
    specialType: "transmigrator",
    specialUniqueId: undefined,
    recruitCost: 0,
  };
}

/** 获取当前上场转世者中刷题型的数量 */
export function getActiveStudyTransmigrators(disciples: Disciple[]): number {
  return disciples.filter((d) => d.specialType === "transmigrator" && d.trait === "t_pastlife").length;
}

/** 获取当前上场转世者中经营型的数量 */
export function getActiveMgmtTransmigrators(disciples: Disciple[]): number {
  return disciples.filter((d) => d.specialType === "transmigrator" && d.trait === "t_pastlife_mgmt").length;
}

/** 文渊解锁条件检查 */
export function checkWenyuanConditions(disciples: Disciple[], cum: AchievementCheckState, sectStones: number, sectBooks: number): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!isSumuqinRecruited(disciples)) reasons.push("必须先拥有苏慕晴");
  if (cum.totalAnswered < WENYUAN_ACQUIRE.totalAnswered) reasons.push(`累计答题不足（${cum.totalAnswered}/${WENYUAN_ACQUIRE.totalAnswered}）`);
  const qc = disciples.filter((d) => d.specialType === "qicai").length;
  if (qc < WENYUAN_ACQUIRE.needQicaiCount) reasons.push(`奇才不足（${qc}/${WENYUAN_ACQUIRE.needQicaiCount}，需不同赛道）`);
  if (sectStones < WENYUAN_ACQUIRE.costStones) reasons.push(`灵石不足（${sectStones}/${WENYUAN_ACQUIRE.costStones}）`);
  if (sectBooks < WENYUAN_ACQUIRE.costBooks) reasons.push(`古籍不足（${sectBooks}/${WENYUAN_ACQUIRE.costBooks}）`);
  if (cum.maxComboEver < WENYUAN_ACQUIRE.peakCombo) reasons.push(`连击峰值不足（${cum.maxComboEver}/${WENYUAN_ACQUIRE.peakCombo}）`);
  return { ok: reasons.length === 0, reasons };
}

/** 文渊领域：藏经阁答题经验加成 */
export function getWenyuanStudyBonus(disciples: Disciple[]): number {
  const wy = disciples.find((d) => d.specialUniqueId === WENYUAN_UNIQUE_ID);
  if (!wy) return 1;
  if (wy.garrisonBuilding === "library" || wy.status === "garrison") {
    return 1.3;
  }
  return 1;
}

/** 剑意传承 buff 是否可用（需检查阶段解锁） */
export function canTriggerSwordExpeditionByDisciples(disciples: Disciple[], sectLevel: number): boolean {
  const qc = disciples.filter((d) => d.specialType === "qicai").length;
  return canTriggerSwordExpedition(disciples, sectLevel, qc);
}

/** 苏慕晴强度解锁阶段 */
export interface SumuqinUnlockStage {
  domainBonus: number;  // 天剑式领域加成
  powerMultiplier: number; // 剑心通明倍率
  expeditionTrigger: boolean; // 秘境剑意传承可用
}

/**
 * 根据当前宗门等级和奇才数返回苏慕晴当前解锁阶段
 * 基础 → 宗门3 → 1奇才 → 宗门5+2奇才
 */
export function getSumuqinStage(sectLevel: number, qicaiCount: number): SumuqinUnlockStage {
  if (sectLevel >= 5 && qicaiCount >= 2) {
    return { domainBonus: 0.4, powerMultiplier: 1.8, expeditionTrigger: true };
  }
  if (qicaiCount >= 1) {
    return { domainBonus: 0.15, powerMultiplier: 1.2, expeditionTrigger: false };
  }
  if (sectLevel >= 3) {
    return { domainBonus: 0.15, powerMultiplier: 1.0, expeditionTrigger: false };
  }
  return { domainBonus: 0, powerMultiplier: 1.0, expeditionTrigger: false };
}

/** 获取天骄魂晶数量 */
export function getSoulCrystalCount(specialUniqueId: string): number {
  return Number(localStorage.getItem(`game_soul_${specialUniqueId}`) ?? "0");
}

/** 获取魂晶带来的领域加成增量（每枚魂晶+0.3%，上限50枚=+15%） */
export function getSoulCrystalDomainBonus(specialUniqueId: string): number {
  const count = getSoulCrystalCount(specialUniqueId);
  return Math.min(count * 0.003, 0.15); // 上限+15%
}

// ── 专属人物传记追踪系统 ──

export const BIO_KEYS = {
  SUMUQIN_DOMAIN: "game_bio_domain_count",
  SUMUQIN_EXPEDITION: "game_bio_expedition_count",
  QICAI_TRIGGER: "game_bio_qicai_count",
  TRANSMIGRATOR_HINT: "game_bio_transmigrator_count",
} as const;

export const BIO_THRESHOLDS = {
  SUMUQIN_DOMAIN: 100,
  SUMUQIN_EXPEDITION: 10,
  QICAI_TRIGGER: 50,
  TRANSMIGRATOR_HINT: 80,
} as const;

export const BIO_REWARD_KEYS = {
  SUMUQIN: "game_bio_sumuqin_rewarded",
  QICAI: "game_bio_qicai_rewarded",
  TRANSMIGRATOR: "game_bio_transmigrator_rewarded",
} as const;

export function incrementBioCounter(key: string): number {
  const cur = Number(localStorage.getItem(key) ?? "0");
  const next = cur + 1;
  localStorage.setItem(key, String(next));
  return next;
}

export function getBioCounter(key: string): number {
  return Number(localStorage.getItem(key) ?? "0");
}

export function checkBioUnlockable(key: string, threshold: number): boolean {
  return getBioCounter(key) >= threshold;
}

export function isBioRewardClaimed(rewardKey: string): boolean {
  return localStorage.getItem(rewardKey) === "true";
}

export function claimBioReward(rewardKey: string, rewardStones: number): { stones: number; books: number } {
  if (isBioRewardClaimed(rewardKey)) return { stones: 0, books: 0 };
  localStorage.setItem(rewardKey, "true");
  return { stones: rewardStones, books: 5 };
}

/** 获取所有传记数据 */
export function getAllBiographies(disciples: Disciple[]): import("../components/BiographyModal").Biography[] {
  const hasSumuqin = disciples.some(d => d.specialUniqueId === "smq_sword");
  const hasQicai = disciples.some(d => d.specialType === "qicai");
  const hasTransmigrator = disciples.some(d => d.specialType === "transmigrator");
  const result: import("../components/BiographyModal").Biography[] = [];

  if (hasSumuqin) {
    const domainCount = getBioCounter(BIO_KEYS.SUMUQIN_DOMAIN);
    const expCount = getBioCounter(BIO_KEYS.SUMUQIN_EXPEDITION);
    const unlocked = domainCount >= BIO_THRESHOLDS.SUMUQIN_DOMAIN || expCount >= BIO_THRESHOLDS.SUMUQIN_EXPEDITION;
    result.push({
      id: "sumuqin", name: "苏慕晴·剑心天骄", icon: "⭐",
      trackKey: BIO_KEYS.SUMUQIN_DOMAIN, trackThreshold: BIO_THRESHOLDS.SUMUQIN_DOMAIN,
      trackCount: domainCount, unlocked,
      chapters: [
        { title: "剑骨初成", text: "苏慕晴出生于金融世家，自幼展现出惊人的剑道天赋。三岁时便能以木剑劈开落叶，五岁时已能在剑气中分辨出百步之外的玉兰花开花落。家族长辈惊叹：此女天生剑骨，乃百年难遇的修炼奇才。" },
        { title: "路演风波", text: "在一次IPO路演中，苏慕晴敏锐地察觉到财务报表中的异常数据。她不动声色地深入调查，发现了一起精心策划的财务造假案。就在她准备揭露真相的前夜，一伙神秘人闯入她的住所，她不得不连夜逃离，辗转进入修仙界。" },
        { title: "天剑问道", text: "在宗门安顿下来后，苏慕晴将自己的金融才能与剑道修炼相结合，独创了「天剑式」领域。她说：『市场有周期，剑道也有潮汐。看准了周期，一剑便能劈开万钧之势。』她的天剑式领域，正是她对金融规律和剑道法则的完美融合。" },
      ],
      reward: "永久演武效率+5% + 天道碎片×3",
    });
  }

  if (hasQicai) {
    const qicaiCount = getBioCounter(BIO_KEYS.QICAI_TRIGGER);
    const unlocked = qicaiCount >= BIO_THRESHOLDS.QICAI_TRIGGER;
    result.push({
      id: "qicai", name: "奇才群英谱", icon: "🔮",
      trackKey: BIO_KEYS.QICAI_TRIGGER, trackThreshold: BIO_THRESHOLDS.QICAI_TRIGGER,
      trackCount: qicaiCount, unlocked,
      chapters: [
        { title: "奇才汇聚", text: "宗门开山立派以来，各路奇才纷至沓来。有的精通丹道，一炉灵丹可让凡人脱胎换骨；有的擅长经营，将宗门产业打理得井井有条；有的专攻战斗，一人可抵千军万马。" },
        { title: "资源循环", text: "每一名奇才都是宗门运转的关键齿轮。炼丹奇才让丹药源源不断，炼器奇才让矿石物尽其用，管理奇才让灵石流转不息。他们或许不是最耀眼的存在，但正是他们的默默付出，撑起了宗门的根基。" },
      ],
      reward: "奇才副产物永久+1",
    });
  }

  if (hasTransmigrator) {
    const tmCount = getBioCounter(BIO_KEYS.TRANSMIGRATOR_HINT);
    const unlocked = tmCount >= BIO_THRESHOLDS.TRANSMIGRATOR_HINT;
    result.push({
      id: "transmigrator", name: "轮回者手记", icon: "🌀",
      trackKey: BIO_KEYS.TRANSMIGRATOR_HINT, trackThreshold: BIO_THRESHOLDS.TRANSMIGRATOR_HINT,
      trackCount: tmCount, unlocked,
      chapters: [
        { title: "前世记忆", text: "从轮回中醒来的修士，脑海里总是回荡着前世的碎片记忆。有人记得自己在另一个世界是个书法大家，有人记得自己是运筹帷幄的谋士，还有人记得自己是个云游四方的说书人。" },
        { title: "天道馈赠", text: "虽然转世者的修为起点不高，但他们对天道的感悟远超常人。每当他们在答题中回忆起前世的知识，都能感受到天道的一丝馈赠。这些经验积累到一定程度，便会引发质变。" },
      ],
      reward: "每日自动回忆+2次",
    });
  }

  return result;
}

/** 天剑式领域：苏慕晴驻守演武场时返回当前阶段领域加成（含魂晶） */
export function getSwordDomainTrainingBonus(disciples: Disciple[], sectLevel?: number, qicaiCount?: number): number {
  const sumuqin = findSumuqin(disciples);
  if (!sumuqin) return 0;
  if (sumuqin.garrisonBuilding === "trainingGround" || sumuqin.status === "garrison") {
    const sl = sectLevel ?? 1;
    const qc = qicaiCount ?? disciples.filter((d) => d.specialType === "qicai").length;
    const base = getSumuqinStage(sl, qc).domainBonus;
    const soulBonus = getSoulCrystalDomainBonus(SUMUQIN_UNIQUE_ID);
    return Math.min(base + soulBonus, 0.55); // 上限55%
  }
  return 0;
}

/**
 * 计算带天剑式乘算的弟子战力（分阶段解锁）
 */
export function getDisciplePowerWithSword(disciple: Disciple, sectLevel?: number, qicaiCount?: number): number {
  const base = getDisciplePower(disciple);
  if (disciple.specialUniqueId === SUMUQIN_UNIQUE_ID || disciple.trait === "t_sword") {
    const sl = sectLevel ?? 1;
    const qc = qicaiCount ?? 0;
    const stage = getSumuqinStage(sl, qc);
    return Math.round(base * stage.powerMultiplier);
  }
  return base;
}

/**
 * 检查剑意传承秘境事件是否可用（需完全体苏慕晴）
 */
export function canTriggerSwordExpedition(disciples: Disciple[], sectLevel: number, qicaiCount: number): boolean {
  const sumuqin = findSumuqin(disciples);
  if (!sumuqin) return false;
  const stage = getSumuqinStage(sectLevel, qicaiCount);
  return stage.expeditionTrigger;
}

/**
 * 供奉加成：每名闲置天骄提供 5% 基础加成
 * 后续配合上阵位系统：已上阵的不重复计算
 */
export function getBenchBonus(disciples: Disciple[], activeTianjiaoIds: Set<string> = new Set()): number {
  const tianjiaoCount = disciples.filter((d) => {
    if (d.specialType !== "tianjiao") return false;
    if (activeTianjiaoIds.has(d.id)) return false; // 已上阵的不重复计算
    return true;
  }).length;
  return tianjiaoCount * 0.05;
}

/** 获取当前周目上阵位上限 */
export function getActiveRosterLimit(cycleCount: number): number {
  if (cycleCount <= 0) return 2;
  if (cycleCount === 1) return 3;
  if (cycleCount === 2) return 4;
  return 6;
}

/** 保存/读取活跃上阵天骄ID列表 */
export function saveActiveTianjiaoIds(ids: string[]): void {
  localStorage.setItem("game_active_tianjiao_ids", JSON.stringify(ids));
}
export function getActiveTianjiaoIds(): Set<string> {
  const raw = localStorage.getItem("game_active_tianjiao_ids");
  if (!raw) return new Set<string>();
  try { return new Set<string>(JSON.parse(raw)); } catch { return new Set<string>(); }
}
export function toggleTianjiaoActive(discipleId: string): Set<string> {
  const active = getActiveTianjiaoIds();
  if (active.has(discipleId)) active.delete(discipleId);
  else active.add(discipleId);
  saveActiveTianjiaoIds([...active]);
  return active;
}

/**
 * 所有加成使用加法叠加，防止乘法指数膨胀
 */
export function getMaxComboRewardWithDomain(trainingLevel: number, disciples: Disciple[]): number {
  const base = getMaxComboReward(trainingLevel);
  const sectLvl = 1;
  const qc = disciples.filter((d) => d.specialType === "qicai").length;
  const bonuses = [
    getSwordDomainTrainingBonus(disciples, sectLvl, qc),
    getBenchBonus(disciples), // 供奉加成
  ];
  const totalBonus = bonuses.reduce((s, b) => s + b, 0);
  if (totalBonus > 0) {
    return Math.round(base * (1 + totalBonus));
  }
  return base;
}

export function getEquipBonus(disciple: Disciple): { power: number; stoneBonus: number; expBonus: number; warBonus: number } {
  let power = 0, stoneBonus = 0, expBonus = 0, warBonus = 0;
  for (const slot of ["weapon", "armor", "accessory"] as EquipmentSlot[]) {
    const equipId = disciple.equipment[slot];
    if (!equipId) continue;
    const def = EQUIPMENT_DEFS.find((e) => e.id === equipId);
    if (!def) continue;
    power += def.power;
    stoneBonus += def.stoneBonus;
    expBonus += def.expBonus;
    warBonus += def.warBonus;
  }
  return { power, stoneBonus, expBonus, warBonus };
}

// ── Resource Chain (三级资源链) ──

export type MaterialType = "herb" | "cinnabar" | "pill" | "ore" | "iron" | "equip";

export interface MaterialStorage {
  herb: number;       // 灵草
  cinnabar: number;   // 丹砂
  pill: number;       // 丹药
  ore: number;        // 灵矿石
  iron: number;       // 精铁
  equip: number;      // 装备
}

export function createDefaultMaterials(): MaterialStorage {
  return { herb: 0, cinnabar: 0, pill: 0, ore: 0, iron: 0, equip: 0 };
}

// ── 三级资源链加工函数 ──
/** 灵草 → 丹砂 (3:1 加工，灵衰期额外+25%产出) */
export function processHerbToCinnabar(materials: MaterialStorage, tideMultiplier: number = 1): MaterialStorage | null {
  if (materials.herb < 3) return null;
  const extra = tideMultiplier > 1 ? Math.floor(Math.random() * 2) : 0;
  return { ...materials, herb: materials.herb - 3, cinnabar: materials.cinnabar + 1 + extra };
}

/** 丹砂 → 丹药 (2:1 + 10灵石，灵衰期额外+25%产出) */
export function craftCinnabarToPill(materials: MaterialStorage, spiritStones: number, tideMultiplier: number = 1): { materials: MaterialStorage; stones: number } | null {
  if (materials.cinnabar < 2 || spiritStones < 10) return null;
  const extra = tideMultiplier > 1 ? Math.floor(Math.random() * 2) : 0;
  return {
    materials: { ...materials, cinnabar: materials.cinnabar - 2, pill: materials.pill + 1 + extra },
    stones: spiritStones - 10,
  };
}

/** 矿石 → 精铁 (4:1 熔炼，灵衰期额外+25%产出) */
export function processOreToIron(materials: MaterialStorage, tideMultiplier: number = 1): MaterialStorage | null {
  if (materials.ore < 4) return null;
  const extra = tideMultiplier > 1 ? Math.floor(Math.random() * 2) : 0;
  return { ...materials, ore: materials.ore - 4, iron: materials.iron + 1 + extra };
}

/** 精铁 → 装备 (3:1 + 20灵石锻造，灵衰期额外+25%产出) */
export function craftIronToEquip(materials: MaterialStorage, spiritStones: number, tideMultiplier: number = 1): { materials: MaterialStorage; stones: number } | null {
  if (materials.iron < 3 || spiritStones < 20) return null;
  const extra = tideMultiplier > 1 ? Math.floor(Math.random() * 2) : 0;
  return {
    materials: { ...materials, iron: materials.iron - 3, equip: materials.equip + 1 + extra },
    stones: spiritStones - 20,
  };
}

/** 材料售卖单价 (参照 GDD 定价表) */
export const MATERIAL_SELL_PRICES: Record<string, number> = {
  herb: 30,      // 灵草 → 30 灵石
  cinnabar: 100, // 丹砂 → 100 灵石
  pill: 300,     // 丹药 → 300 灵石（利润率42%，与装备均衡）
  ore: 50,       // 灵矿石 → 50 灵石
  iron: 250,     // 精铁 → 250 灵石
  equip: 1000,   // 装备 → 1000 灵石（利润率45%，与丹药均衡）
};

/** NPC求购订单类型 */
export interface NpcBuyOrder {
  id: string;
  npcName: string;
  npcIcon: string;
  materialType: string;
  materialLabel: string;
  quantity: number;
  pricePerUnit: number;
  dialog: string;
  gameDay: number;
}

const NPC_NAMES = ["审计老李", "税务张", "矿石王", "代账刘", "报表王", "凭证客", "风控僧", "内审商", "精算盘", "估值道人"];
const NPC_ICONS = ["🧓", "👴", "👨", "👩", "🧑", "👳", "🧙", "🎅", "🤵", "🧝"];
const NPC_DIALOGS = [
  "年审在即，%s急缺！审计老李愿出双倍价！",
  "刚出完报告，%s有多少收多少！",
  "这位同道，%s可售？合并报表就差这笔了。",
  "底稿缺%s，你若肯出，价格好说。",
  "准则新规急缺%s，双倍溢价收购，速来！",
  "IPO在即，%s我有大用，愿溢价三成。",
];

/** 生成NPC求购订单 */
export function generateNpcOrders(existing: NpcBuyOrder[], gameDay: number, count: number = 3): NpcBuyOrder[] {
  const types = Object.keys(MATERIAL_SELL_PRICES);
  const labels: Record<string, string> = { herb: "灵草", cinnabar: "丹砂", pill: "丹药", ore: "矿石", iron: "精铁", equip: "装备" };
  const orders: NpcBuyOrder[] = [];
  const usedTypes = existing.map((o) => o.materialType);
  for (let i = 0; i < count; i++) {
    let type = types[Math.floor(Math.random() * types.length)];
    const basePrice = MATERIAL_SELL_PRICES[type];
    const multiplier = 1.5 + Math.random() * 2.0; // 1.5x ~ 3.5x
    const nameIdx = Math.floor(Math.random() * NPC_NAMES.length);
    const dialog = NPC_DIALOGS[Math.floor(Math.random() * NPC_DIALOGS.length)].replace("%s", labels[type]);
    orders.push({
      id: `npc_${gameDay}_${i}_${Date.now()}`,
      npcName: NPC_NAMES[nameIdx],
      npcIcon: NPC_ICONS[nameIdx],
      materialType: type,
      materialLabel: labels[type],
      quantity: 1 + Math.floor(Math.random() * (type === "equip" ? 2 : type === "pill" ? 2 : 5)),
      pricePerUnit: Math.round(basePrice * multiplier),
      dialog,
      gameDay,
    });
  }
  return orders;
}

/** 从localStorage获取NPC订单 */
export function getNpcOrders(): NpcBuyOrder[] {
  try {
    const raw = localStorage.getItem("game_npc_orders");
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

/** 保存NPC订单 */
export function saveNpcOrders(orders: NpcBuyOrder[]): void {
  localStorage.setItem("game_npc_orders", JSON.stringify(orders));
}

/** 声望商店物品 */
export interface ReputationShopItem {
  id: string;
  name: string;
  icon: string;
  cost: number;
  description: string;
  /** 购买后的效果 */
  effect: string;
}

export const REPUTATION_SHOP: ReputationShopItem[] = [
  { id: "rep_recipe", name: "炼丹古方", icon: "📜", cost: 100, description: "解锁高级丹药配方", effect: "炼丹产出+20%" },
  { id: "rep_blueprint", name: "灵器图纸", icon: "📐", cost: 200, description: "解锁高阶装备锻造", effect: "可锻造Lv.4装备" },
  { id: "rep_training", name: "修炼心得", icon: "🧘", cost: 150, description: "全体弟子修炼效率+10%（永久）", effect: "弟子修炼+10%" },
  { id: "rep_realm", name: "突破丹方", icon: "💊", cost: 300, description: "突破大境界时所需", effect: "突破成功率+25%" },
];

// ── 奇才词条系统 ──

export interface TraitDef {
  id: string;
  name: string;
  type: "positive" | "negative";
  desc: string;
  effect: string;
  /** 是否为奇才联动词条（只有奇才可携带） */
  isQicaiTrait?: boolean;
}

export const TRAITS: TraitDef[] = [
  // 正向奇才
  { id: "t_insight", name: "悟道奇才", type: "positive", desc: "静心研习掌握度+20%", effect: "藏经阁答题修为+15%" },
  { id: "t_alchemy", name: "丹道奇才", type: "positive", desc: "驻守炼丹房耗材-20%", effect: "丹药产出翻倍" },
  { id: "t_deduce", name: "推演奇才", type: "positive", desc: "秘境探索自动多刷3道错题", effect: "带回大量章节掌握度" },
  { id: "t_manage", name: "经营奇才", type: "positive", desc: "驻守灵田/矿场资源产量+25%", effect: "后勤产出大幅提升" },
  { id: "t_stable", name: "稳扎奇才", type: "positive", desc: "秘境首通概率提升", effect: "重试体力消耗-1" },
  // 奇才专属联动词条（仅奇才可携带）
  { id: "t_qc_alch_forge", name: "器丹双绝", type: "positive", desc: "炼丹-15%副产矿石+3/次", effect: "资源循环联动", isQicaiTrait: true },
  { id: "t_qc_mgmt_war", name: "治军有方", type: "positive", desc: "灵石-10%声望+2/日", effect: "据点作战声望翻倍", isQicaiTrait: true },
  { id: "t_qc_wis_mgmt", name: "明心见性", type: "positive", desc: "古籍-12%道心碎片+1/次", effect: "道心进度+5%", isQicaiTrait: true },
  // 天骄专属词条（仅天骄可携带）
  { id: "t_sword", name: "剑心通明", type: "positive", desc: "自身常驻战力×1.8", effect: "据点攻坚、演武修炼永久生效" },
  { id: "t_sharp", name: "明察秋毫", type: "positive", desc: "每局答题排除2个错误选项", effect: "每日上限15次，与转世者互斥" },
  { id: "t_thunder", name: "雷动九天", type: "positive", desc: "攻占据点伤害+100%", effect: "据点战斗生效" },
  // 负面性格特质
  { id: "t_flighty", name: "浮躁", type: "negative", desc: "连击上限-3", effect: "秘境灵石收益-8%" },
  { id: "t_lazy", name: "怠惰", type: "negative", desc: "驻守建筑产量-10%", effect: "外出历练机缘更高" },
  { id: "t_obsess", name: "执念", type: "negative", desc: "单章节掌握度+30%", effect: "其余章节收益-30%" },
  // 转世者专属词条（仅转世者可携带）
  { id: "t_pastlife", name: "前世记忆", type: "positive", desc: "每日4次答题自动回忆正确答案", effect: "答题模块生效，与明察秋毫互斥" },
  { id: "t_pastlife_mgmt", name: "前世经营", type: "positive", desc: "驻守建筑消耗-10%", effect: "经营模块生效，与明察秋毫互斥" },
];

/** 随机生成奇才词条（80%概率携带1个） */
export function rollTrait(): string | null {
  if (Math.random() > 0.8) return null; // 20%无词条
  const weights: { id: string; weight: number }[] = [
    { id: "t_insight", weight: 15 }, { id: "t_alchemy", weight: 15 },
    { id: "t_deduce", weight: 15 }, { id: "t_manage", weight: 10 },
    { id: "t_stable", weight: 10 }, { id: "t_flighty", weight: 12 },
    { id: "t_lazy", weight: 13 }, { id: "t_obsess", weight: 10 },
  ];
  const total = weights.reduce((s, w) => s + w.weight, 0);
  let roll = Math.random() * total;
  for (const w of weights) {
    roll -= w.weight;
    if (roll <= 0) return w.id;
  }
  return null;
}

/** 随机生成奇才专属联动词条（100%概率） */
export function rollQicaiTrait(): string {
  const qicaiTraits = TRAITS.filter((t) => t.isQicaiTrait);
  return qicaiTraits[Math.floor(Math.random() * qicaiTraits.length)].id;
}

/** 特殊弟子类型显示信息 */
export const SPECIAL_TYPE_LABELS: Record<string, { label: string; icon: string; color: string }> = {
  normal: { label: "", icon: "", color: "" },
  qicai: { label: "奇才", icon: "🔮", color: "#7F77DD" },
  tianjiao: { label: "天骄", icon: "⭐", color: "#D4A050" },
  transmigrator: { label: "转世者", icon: "🌀", color: "#BA7517" },
};

/** 获取词条定义 */
export function getTrait(id: string): TraitDef | undefined {
  return TRAITS.find((t) => t.id === id);
}

/** 弟子自动挂机产出 — 按品阶/小时 */
export const DISCIPLE_IDLE_YIELD: Record<string, { spiritStones: number; herb: number }> = {
  outer: { spiritStones: 0, herb: 1 },    // 外门：产灵草
  inner: { spiritStones: 2, herb: 0 },    // 内门：产灵石
  core:  { spiritStones: 3, herb: 1 },    // 核心：灵石+灵草
  elder: { spiritStones: 5, herb: 2 },    // 长老：高产
};

// ── 技能树系统 ──

/** 技能分支 */
export type SkillBranch = "speculation" | "alchemy" | "forge" | "fieldwork";

/** 技能节点 */
export interface SkillNodeDef {
  id: string;
  name: string;
  desc: string;
  branch: SkillBranch;
  tier: "basic" | "advanced" | "ultimate";
  ancientBookCost: number;
  skillPointCost: number;
  /** 前置节点ID列表 */
  prerequisites: string[];
}

/** 分支中文名 */
export const BRANCH_LABELS: Record<SkillBranch, string> = {
  speculation: "推演论道",
  alchemy: "丹道专精",
  forge: "炼器专精",
  fieldwork: "外勤游历",
};

/** 完整技能树 — 推演论道（刷题核心） */
export const SKILL_TREE_SPECULATION: SkillNodeDef[] = [
  { id: "spec_b1", name: "心记", desc: "静心研习单题掌握度+5%", branch: "speculation", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "spec_b2", name: "速悟", desc: "秘境资源试炼重试体力-1", branch: "speculation", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "spec_b3", name: "日清诀", desc: "当日新错题24h掌握度加成再+10%", branch: "speculation", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "spec_a1", name: "典籍抄录", desc: "派驻藏经阁自动产出古籍，每小时1本", branch: "speculation", tier: "advanced", ancientBookCost: 12, skillPointCost: 1, prerequisites: ["spec_b1", "spec_b2", "spec_b3"] },
  { id: "spec_a2", name: "连捷", desc: "答题连击修为加成上限+3", branch: "speculation", tier: "advanced", ancientBookCost: 12, skillPointCost: 1, prerequisites: ["spec_b1", "spec_b2", "spec_b3"] },
  { id: "spec_u1", name: "万法通晓", desc: "所有章节守护者净化进度+25%；休息日静心研习收益翻倍；弟子渡劫答题试炼正确率门槛-8%", branch: "speculation", tier: "ultimate", ancientBookCost: 30, skillPointCost: 1, prerequisites: ["spec_a1", "spec_a2"] },
];

/** 完整技能树 — 丹道专精 */
export const SKILL_TREE_ALCHEMY: SkillNodeDef[] = [
  { id: "alc_b1", name: "识草", desc: "灵田产出+12%", branch: "alchemy", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "alc_b2", name: "化砂", desc: "灵草加工丹砂耗材-10%", branch: "alchemy", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "alc_b3", name: "温炉", desc: "单次炼丹灵石消耗-15%", branch: "alchemy", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "alc_a1", name: "延寿丹方", desc: "丹药答题buff持续时长+50%", branch: "alchemy", tier: "advanced", ancientBookCost: 12, skillPointCost: 1, prerequisites: ["alc_b1", "alc_b2", "alc_b3"] },
  { id: "alc_a2", name: "量产", desc: "单次炼丹产出+1枚", branch: "alchemy", tier: "advanced", ancientBookCost: 12, skillPointCost: 1, prerequisites: ["alc_b1", "alc_b2", "alc_b3"] },
  { id: "alc_u1", name: "九转丹经", desc: "灵田+炼丹房组合加成再叠+15%；20%概率双倍丹药；弟子修炼灵石-20%", branch: "alchemy", tier: "ultimate", ancientBookCost: 30, skillPointCost: 1, prerequisites: ["alc_a1", "alc_a2"] },
];

/** 完整技能树 — 炼器专精 */
export const SKILL_TREE_FORGE: SkillNodeDef[] = [
  { id: "frg_b1", name: "锻矿", desc: "据点矿石产出+15%", branch: "forge", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "frg_b2", name: "融铁", desc: "矿石熔炼精铁耗材-12%", branch: "forge", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "frg_b3", name: "固锋", desc: "装备强化成功率+8%", branch: "forge", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "frg_a1", name: "精工", desc: "装备基础战力加成+10%", branch: "forge", tier: "advanced", ancientBookCost: 12, skillPointCost: 1, prerequisites: ["frg_b1", "frg_b2", "frg_b3"] },
  { id: "frg_a2", name: "屯矿", desc: "占领据点每小时矿石收益+20%", branch: "forge", tier: "advanced", ancientBookCost: 12, skillPointCost: 1, prerequisites: ["frg_b1", "frg_b2", "frg_b3"] },
  { id: "frg_u1", name: "千锻神兵", desc: "炼器+炼丹房配方解锁+20%；锻造概率出橙色装备；驻守据点产量+12%", branch: "forge", tier: "ultimate", ancientBookCost: 30, skillPointCost: 1, prerequisites: ["frg_a1", "frg_a2"] },
];

/** 完整技能树 — 外勤游历 */
export const SKILL_TREE_FIELDWORK: SkillNodeDef[] = [
  { id: "fld_b1", name: "寻幽", desc: "弟子寻访带回材料数量+20%", branch: "fieldwork", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "fld_b2", name: "遇古籍", desc: "寻访有概率自动完成10道错题，领取掌握度", branch: "fieldwork", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "fld_b3", name: "疾行", desc: "寻访耗时缩短20%", branch: "fieldwork", tier: "basic", ancientBookCost: 5, skillPointCost: 1, prerequisites: [] },
  { id: "fld_a1", name: "灵泉感应", desc: "世界地图秘境探索点收益+30%", branch: "fieldwork", tier: "advanced", ancientBookCost: 12, skillPointCost: 1, prerequisites: ["fld_b1", "fld_b2", "fld_b3"] },
  { id: "fld_a2", name: "广交", desc: "每日免费刷新弟子招募次数+1", branch: "fieldwork", tier: "advanced", ancientBookCost: 12, skillPointCost: 1, prerequisites: ["fld_b1", "fld_b2", "fld_b3"] },
  { id: "fld_u1", name: "云游天下", desc: "寻访时长减半+每日可多派1名+高机缘事件概率+60%+攻占据点战力门槛-10%", branch: "fieldwork", tier: "ultimate", ancientBookCost: 30, skillPointCost: 1, prerequisites: ["fld_a1", "fld_a2"] },
];

/** 获取所有技能节点 */
export const ALL_SKILL_NODES: SkillNodeDef[] = [
  ...SKILL_TREE_SPECULATION,
  ...SKILL_TREE_ALCHEMY,
  ...SKILL_TREE_FORGE,
  ...SKILL_TREE_FIELDWORK,
];

/** 按ID获取节点定义 */
export function getSkillNode(id: string): SkillNodeDef | undefined {
  return ALL_SKILL_NODES.find((n) => n.id === id);
}

/** 按分支获取 */
export function getSkillTree(branch: SkillBranch): SkillNodeDef[] {
  const map: Record<SkillBranch, SkillNodeDef[]> = {
    speculation: SKILL_TREE_SPECULATION,
    alchemy: SKILL_TREE_ALCHEMY,
    forge: SKILL_TREE_FORGE,
    fieldwork: SKILL_TREE_FIELDWORK,
  };
  return map[branch];
}

/** 计算弟子可用总技能点上限（基于等级） */
export function getMaxSkillPoints(level: number): number {
  // 大境界突破: 每3级一个大境界，+3点
  // 小境界: 每升3级+1点
  const majorBreakthroughs = Math.floor(level / 3);
  const minorBonuses = Math.floor(level / 3);
  return Math.min(majorBreakthroughs * 3 + minorBonuses, 12); // 上限12点
}

/** 计算古籍消耗减免（基于悟性） */
export function getAncientBookCostDiscount(comprehension: number): number {
  // 悟性每20点减免10%，最高40%
  return Math.min(Math.floor(comprehension / 20) * 0.1, 0.4);
}

/** 计算实际古籍消耗 */
export function getActualBookCost(baseCost: number, comprehension: number): number {
  return Math.max(1, Math.round(baseCost * (1 - getAncientBookCostDiscount(comprehension))));
}

/** 计算技能点是否充足（含宗门等级锁） */
export function canUnlockSkill(
  disciple: { level: number; skillPoints: number; skills: string[] },
  node: SkillNodeDef,
  sectLevel: number,
): { ok: boolean; reason: string } {
  // 宗门等级锁
  if (node.tier === "advanced" && sectLevel < 4) return { ok: false, reason: "宗门Lv4+解锁进阶" };
  if (node.tier === "ultimate" && sectLevel < 8) return { ok: false, reason: "宗门Lv8+解锁终极" };

  // 技能点是否够
  if (disciple.skillPoints < node.skillPointCost) return { ok: false, reason: "技能点不足" };

  // 前置是否满足
  for (const pre of node.prerequisites) {
    if (!disciple.skills.includes(pre)) return { ok: false, reason: `需要先学习「${getSkillNode(pre)?.name || pre}」` };
  }

  // 是否已解锁
  if (disciple.skills.includes(node.id)) return { ok: false, reason: "已解锁" };

  // 单分支终极只允许1个
  if (node.tier === "ultimate") {
    const sameBranchUltimate = disciple.skills.some((sid) => {
      const n = getSkillNode(sid);
      return n && n.branch === node.branch && n.tier === "ultimate";
    });
    if (sameBranchUltimate) return { ok: false, reason: "该分支终极技能已解锁" };
  }

  return { ok: true, reason: "" };
}

/** 计算弟子在该分支已投入的技能点数 */
export function getBranchSkillPoints(disciple: { skills: string[] }, branch: SkillBranch): number {
  return disciple.skills.filter((sid) => getSkillNode(sid)?.branch === branch).length;
}

/** 计算官职加成 */
export function getDiscipleRealmName(level: number): string {
  if (level <= 3) return "凡人";
  if (level <= 6) return "练气期";
  if (level <= 9) return "筑基期";
  if (level <= 12) return "金丹期";
  if (level <= 15) return "元婴期";
  return "化神期";
}

// ── 天妖塔 ──

export interface TowerFloor {
  floor: number;
  name: string;
  desc: string;
  requiredPower: number;
  rewards: { spiritStones?: number; ore?: number; herb?: number; ancientBooks?: number };
  boss: string;
}

export function generateTowerFloors(): TowerFloor[] {
  const floors: TowerFloor[] = [];
  const names = [
    // 1-10: 妖界
    "妖风洞", "毒瘴林", "石傀殿", "寒冰窟", "烈焰渊",
    "落雷崖", "幻心谷", "血池", "骨山", "魔音塔",
    // 11-20: 魔界
    "暗影殿", "虚空裂境", "天火台", "锁妖阵", "镇魔井",
    "万魂谷", "噬灵渊", "修罗场", "业火径", "无间狱",
    // 21-30: 冥界  
    "幽冥渡", "忘川河", "奈何桥", "阎罗殿", "判官府",
    "孽镜台", "轮回井", "黄泉路", "冥王殿", "不归林",
    // 31-40: 仙界
    "碧游宫", "玉虚峰", "兜率宫", "蟠桃园", "凌云渡",
    "斩仙台", "九重天", "瑶池", "凌霄殿", "南天门",
    // 41-50: 神界
    "混沌海", "创世谷", "太初殿", "星辰塔", "时空涡",
    "万界桥", "归墟境", "永恒碑", "天道台", "无上宫",
  ];
  const bosses = [
    // 1-10
    "风妖狐", "毒蟾王", "石傀儡", "冰魄蛇", "火麒麟",
    "雷鹏鸟", "幻心魔", "血魔", "骨龙王", "魔音尊者",
    // 11-20
    "暗影刺客", "虚空兽", "天火精", "锁妖主", "魔王",
    "万魂王", "噬灵兽", "修罗王", "业火魔", "无间鬼帝",
    // 21-30
    "幽冥使", "孟婆", "判官", "阎王", "楚江王",
    "秦广王", "轮回王", "黄泉主", "冥帝", "树妖皇",
    // 31-40
    "仙鹤童子", "太白金星", "炼丹仙官", "蟠桃仙子", "四大天王",
    "二郎神", "哪吒", "王母", "玉帝", "佛祖",
    // 41-50
    "混沌兽", "创世龙", "太初天尊", "星宿神", "时空主宰",
    "万界之主", "归墟大帝", "天道意志", "鸿钧道祖", "无上神皇",
  ];
  for (let i = 0; i < 50; i++) {
    floors.push({
      floor: i + 1,
      name: names[i],
      desc: `第${i + 1}层：${names[i]}`,
      requiredPower: 50 + i * 100 + (i >= 30 ? 500 : 0) + (i >= 40 ? 1000 : 0),
      rewards: {
        spiritStones: 5 + i * 10,
        ore: i >= 5 ? 1 + Math.floor(i * 0.3) : 0,
        herb: i >= 3 ? 1 + Math.floor(i * 0.3) : 0,
        ancientBooks: i >= 8 ? 1 + Math.floor(i * 0.2) : 0,
      },
      boss: bosses[i],
    });
  }
  return floors;
}

export function getTowerProgress(): number {
  const raw = localStorage.getItem("game_tower_floor");
  return raw ? Number(raw) : 0;
}

export function saveTowerProgress(floor: number): void {
  const current = getTowerProgress();
  if (floor > current) localStorage.setItem("game_tower_floor", String(floor));
}

/** 检查所有弟子中是否有至少一人拥有指定技能 */
export function hasSkillAmongDisciples(
  disciples: { skills?: string[] }[],
  skillId: string,
): boolean {
  return disciples.some((d) => d.skills && d.skills.includes(skillId));
}

/** 获取炼丹/炼器技能对加工的影响倍率 */
export function getProcessingSkillBonus(
  disciples: { skills?: string[] }[],
  processType: "herbToCinnabar" | "cinnabarToPill" | "oreToIron" | "ironToEquip",
): { costMult: number; outputBonus: number; stoneDiscount: number } {
  let costMult = 1;
  let outputBonus = 0;
  let stoneDiscount = 0;

  // 化砂: 丹砂耗材-10%
  if (processType === "herbToCinnabar" && hasSkillAmongDisciples(disciples, "alc_b2")) {
    costMult = 0.9;
  }
  // 温炉: 炼丹灵石-15%
  if (processType === "cinnabarToPill" && hasSkillAmongDisciples(disciples, "alc_b3")) {
    stoneDiscount = 0.15;
  }
  // 量产: 单次炼丹产出+1
  if (processType === "cinnabarToPill" && hasSkillAmongDisciples(disciples, "alc_a2")) {
    outputBonus += 1;
  }
  // 融铁: 熔炼精铁耗材-12%
  if (processType === "oreToIron" && hasSkillAmongDisciples(disciples, "frg_b2")) {
    costMult = 0.88;
  }
  // 九转丹经: 20%概率双倍丹药
  if (processType === "cinnabarToPill" && hasSkillAmongDisciples(disciples, "alc_u1")) {
    outputBonus += Math.random() < 0.2 ? 1 : 0; // 20%额外+1
  }

  return { costMult, outputBonus, stoneDiscount };
}

// ── 弟子渡劫 · 答题试炼 ──

/** 检查弟子是否可以渡劫 */
export function canAttemptTribulation(
  disciple: { level: number; tribulationCooldown?: number; status: string },
  hasUltimateSpecSkill: boolean,
): { ok: boolean; reason: string } {
  if (disciple.level < 4) return { ok: false, reason: "练气期（Lv.4）以上才可渡劫" };
  if (disciple.status === "mission") return { ok: false, reason: "弟子正在执行任务" };
  if (disciple.tribulationCooldown && Date.now() < disciple.tribulationCooldown) {
    const mins = Math.ceil((disciple.tribulationCooldown - Date.now()) / 60000);
    return { ok: false, reason: `渡劫失败，还需 ${mins} 分钟冷却` };
  }
  return { ok: true, reason: "" };
}

/** 渡劫所需的灵石 */
export function getTribulationCost(level: number): number {
  return 20 + level * 10;
}

/** 渡劫成功后的奖励(提升属性) */
export function getTribulationReward(disciple: {
  level: number; talent: number; comprehension: number; skills?: string[];
}): { expGain: number; talentGain: number } {
  // 基础经验 = 等级 * 15 + 悟性 * 2
  const baseExp = disciple.level * 15 + disciple.comprehension * 2;
  // 精英特训(fld_a2) 未来可加成
  return { expGain: baseExp, talentGain: Math.round(disciple.talent * 0.05 + 1) };
}

/** 渡劫答题的正确率门槛 */
export function getTribulationPassThreshold(hasUltimateSpecSkill: boolean): number {
  // 默认 60%，万法通晓 → 52%
  return hasUltimateSpecSkill ? 0.52 : 0.6;
}

/** 渡劫题数 */
export const TRIBULATION_QUESTION_COUNT = 5;

/** 渡劫冷却时间（毫秒）*/
export const TRIBULATION_COOLDOWN_MS = 30 * 60 * 1000;

// ── 外出寻访委托 ──

/** 寻访任务类型 */
export type ExpeditionTaskType = "典籍寻访" | "矿脉探索" | "灵草采集" | "秘境剿匪";

/** 任务类型对应的特长偏好 */
export const TASK_SPECIALTY_BONUS: Record<ExpeditionTaskType, { specialties: DiscipleSpecialty[]; desc: string }> = {
  "典籍寻访": { specialties: ["管理"], desc: "管理特长+15%古籍产出" },
  "矿脉探索": { specialties: ["战斗", "炼器"], desc: "战斗/炼器+15%矿石产出" },
  "灵草采集": { specialties: ["炼丹"], desc: "炼丹特长+15%灵草产出" },
  "秘境剿匪": { specialties: ["战斗"], desc: "战斗特长+15%灵石产出，需战力≥200" },
};

/** 计算任务类型的资源加成倍率 */
export function calcTaskBonus(
  taskType: ExpeditionTaskType,
  specialties: DiscipleSpecialty[],
): { multiplyOre: boolean; multiplyHerb: boolean; multiplyStone: boolean; reason: string } {
  const bonus = TASK_SPECIALTY_BONUS[taskType];
  const matched = bonus.specialties.some((s) => specialties.includes(s));
  return {
    multiplyOre: matched && taskType === "矿脉探索",
    multiplyHerb: matched && taskType === "灵草采集",
    multiplyStone: matched && (taskType === "典籍寻访" || taskType === "秘境剿匪"),
    reason: matched ? `🎯${bonus.desc}` : "",
  };
}

/** 寻访时长选项（分钟），含长线离线档 */
export const EXPEDITION_DURATIONS = [30, 60, 120, 600, 1440] as const;

export type ExpeditionDuration = (typeof EXPEDITION_DURATIONS)[number];

/** 召回路费（灵石），按时长分档 */
export const RECALL_COST: Record<number, number> = {
  30: 3,
  60: 5,
  120: 10,
  600: 20,
  1440: 30,
};

/** 召回后冷却时间（ms），防同一弟子反复刷 */
export const RECALL_COOLDOWN: Record<number, number> = {
  30: 2 * 60 * 1000,   // 2分钟
  60: 3 * 60 * 1000,   // 3分钟
  120: 5 * 60 * 1000,  // 5分钟
  600: 0,               // 长线按进度折算，无冷却
  1440: 0,              // 长线按进度折算，无冷却
};

/** 长线任务最低品阶门槛 */
export const LONG_MISSION_MIN_RANK: Record<number, DiscipleRank> = {
  600: "inner",
  1440: "inner",
};

/** 寻访基础奖励 */
export interface ExpeditionReward {
  spiritStones: number;
  ore: number;
  herb: number;
  ancientBooks: number;
}

/** 根据时长、任务类型和弟子属性计算寻访奖励 */
export function calcExpeditionReward(
  duration: ExpeditionDuration,
  luck: number,
  hasFld_b1: boolean, // 材料+20%
  hasFld_b2: boolean, // 概率得古籍
  hasFld_u1: boolean, // 高机缘事件
  taskType?: ExpeditionTaskType,
  specialties?: DiscipleSpecialty[],
): ExpeditionReward {
  const luckMult = 1 + (luck - 50) / 200; // 0.75~1.25
  // 非线性衰减：短档线性，长档逐步衰减（10h=6.2x, 24h=10.5x 精确系数）
  const rawMult = duration / 60;
  // 精确衰减：600min→6.2x, 1440min→10.5x
  const diminishingMult = duration <= 120 ? rawMult
    : duration === 600 ? 6.2
    : 10.5;

  // 任务类型加成
  const taskBonus = taskType && specialties ? calcTaskBonus(taskType, specialties) : null;

  // 基础（按任务类型调整）
  let stones = 0, ore = 0, herb = 0, books = 0;
  if (!taskType || taskType === "典籍寻访") {
    stones = Math.round((5 + Math.random() * 10) * diminishingMult * luckMult);
    books = Math.round((1 + Math.random() * 2) * diminishingMult * 0.3 * luckMult);
  }
  if (!taskType || taskType === "矿脉探索") {
    ore = Math.round((2 + Math.random() * 4) * diminishingMult * luckMult);
    stones = Math.round((2 + Math.random() * 5) * diminishingMult * luckMult);
  }
  if (!taskType || taskType === "灵草采集") {
    herb = Math.round((2 + Math.random() * 4) * diminishingMult * luckMult);
    stones = Math.round((2 + Math.random() * 5) * diminishingMult * luckMult);
  }
  if (!taskType || taskType === "秘境剿匪") {
    stones = Math.round((8 + Math.random() * 12) * diminishingMult * luckMult);
    // 剿匪额外产出轮回材料标记（高级物品）
  }

  // 特长加成
  if (taskBonus?.multiplyOre) ore = Math.round(ore * 1.15);
  if (taskBonus?.multiplyHerb) herb = Math.round(herb * 1.15);
  if (taskBonus?.multiplyStone) stones = Math.round(stones * 1.15);

  // fld_b1: 材料+20%（全局）
  if (hasFld_b1) { ore = Math.round(ore * 1.2); herb = Math.round(herb * 1.2); }
  // fld_b2: 概率得古籍（用于非典籍任务额外掉书）
  if (hasFld_b2 && Math.random() < 0.3) books += 1 + Math.floor(Math.random() * 2);
  // fld_u1: 高机缘事件
  if (hasFld_u1 && luck > 60 && Math.random() < 0.4) {
    stones = Math.round(stones * 1.5);
    ore = Math.round(ore * 1.3);
    herb = Math.round(herb * 1.3);
  }

  return {
    spiritStones: Math.max(1, stones),
    ore: Math.max(0, ore),
    herb: Math.max(0, herb),
    ancientBooks: Math.max(0, books),
  };
}

// ── 随机奇遇系统 ──

export interface ExpeditionEvent {
  id: string;
  title: string;
  description: string;
  icon: string;
  /** 触发条件 */
  condition: {
    minDuration?: number;       // 最短时长(分钟)
    maxDuration?: number;
    requireTaskType?: ExpeditionTaskType[];
    requireLuck?: number;       // 最低机缘
    requireLong?: boolean;      // 仅长线(>120min)
  };
  reward: {
    spiritStones?: number;
    ore?: number;
    herb?: number;
    ancientBooks?: number;
    special?: string;           // 特殊奖励描述
  };
}

/** 奇遇事件池 */
const EXPEDITION_EVENTS: ExpeditionEvent[] = [
  {
    id: "hidden_cave",
    title: "隐修洞府",
    description: "弟子在深山中发现了一处上古修士留下的洞府遗迹，从中找到了大量修炼资源和古籍！",
    icon: "🏚️",
    condition: { minDuration: 60, requireLuck: 50 },
    reward: { ancientBooks: 3, ore: 5, spiritStones: 15 },
  },
  {
    id: "alchemy_herb",
    title: "千年灵草",
    description: "在一处隐秘山谷中，弟子发现了一片被遗忘的灵草园，采集到了稀有灵草。",
    icon: "🌿",
    condition: { minDuration: 30, requireTaskType: ["灵草采集"] },
    reward: { herb: 10 },
  },
  {
    id: "rich_mine",
    title: "富矿脉",
    description: "弟子在勘探中发现了一条未被开采的富矿脉，矿石品质极佳！",
    icon: "⛏️",
    condition: { minDuration: 60, requireTaskType: ["矿脉探索"] },
    reward: { ore: 12 },
  },
  {
    id: "bandit_ambush",
    title: "山贼伏击",
    description: "返程途中遭遇山贼伏击！弟子奋力击退贼人，缴获了一批不义之财。",
    icon: "⚔️",
    condition: { minDuration: 120, requireTaskType: ["秘境剿匪"] },
    reward: { spiritStones: 40 },
  },
  {
    id: "lost_tome",
    title: "失传典籍",
    description: "坊间传闻某处藏有失传已久的先贤手稿，弟子四处打听终于寻得真迹。",
    icon: "📜",
    condition: { minDuration: 60, requireTaskType: ["典籍寻访"], requireLuck: 60 },
    reward: { ancientBooks: 5 },
  },
  {
    id: "tianjiao_clue",
    title: "天骄线索",
    description: "茶楼酒肆中听闻某地出了个百年难遇的修炼奇才，若能寻得此人收入门下，宗门实力必将大增！",
    icon: "🌟",
    condition: { minDuration: 600, requireLuck: 60 },
    reward: { special: "下次招募高资质弟子概率提升", ancientBooks: 3, spiritStones: 20 },
  },
  {
    id: "ruins_map",
    title: "古墟地图",
    description: "弟子在一处古修士遗物中发现了一张标注着秘境入口的地图，凭此可找到传说中的上古遗迹。",
    icon: "🗺️",
    condition: { minDuration: 1440, requireLuck: 70, requireLong: true },
    reward: { special: "解锁新秘境探索点", spiritStones: 50, ancientBooks: 8 },
  },
  {
    id: "spirit_spring",
    title: "灵泉洗礼",
    description: "弟子误入一处灵气浓郁的秘境灵泉，沐浴后修为大增，灵根似乎也变得更为纯粹了。",
    icon: "💧",
    condition: { minDuration: 120, requireLuck: 65 },
    reward: { special: "弟子资质+1", spiritStones: 10, herb: 5 },
  },
  {
    id: "merchant_meet",
    title: "行商奇遇",
    description: "路遇一位云游四方的神秘商人，兜售着各种罕见修炼资源，价格出乎意料的公道。",
    icon: "🎒",
    condition: { minDuration: 30 },
    reward: { ore: 3, herb: 3, ancientBooks: 1 },
  },
  // 转世者掉落事件（秘境剿匪低概率触发）
  {
    id: "transmigrator_found",
    title: "轮回觉醒",
    description: "弟子在秘境深处发现一名昏厥的修士，此人周身环绕着微弱的轮回气息，似是被天道遗忘的转世者！若将其带回宗门，或许能唤醒其前世记忆。",
    icon: "🌀",
    condition: { minDuration: 600, requireTaskType: ["秘境剿匪"], requireLuck: 50 },
    reward: { special: "发现转世者", spiritStones: 10 },
  },
  {
    id: "beast_tame",
    title: "灵兽追随",
    description: "弟子在野外救助了一头受伤的幼年灵兽，灵兽感激之下自愿追随，成为宗门护山灵兽。",
    icon: "🦊",
    condition: { minDuration: 600, requireLuck: 55, requireLong: true },
    reward: { special: "宗门护山灵兽 +1", spiritStones: 5 },
  },
];

/** 触发随机奇遇 */
export function triggerRandomEvent(
  disciple: Disciple,
  duration: number,
): ExpeditionEvent | null {
  // 只有自然结束才有奇遇（recall=false）
  const eligible = EXPEDITION_EVENTS.filter((e) => {
    if (e.condition.minDuration && duration < e.condition.minDuration) return false;
    if (e.condition.maxDuration && duration > e.condition.maxDuration) return false;
    if (e.condition.requireLuck && (disciple.luck || 0) < e.condition.requireLuck) return false;
    if (e.condition.requireTaskType && (!disciple.missionType || !e.condition.requireTaskType.includes(disciple.missionType))) return false;
    if (e.condition.requireLong && duration <= 120) return false;
    return true;
  });
  if (eligible.length === 0) return null;

  // 基础触发率 15%，长线 25%
  const baseChance = duration > 120 ? 0.25 : 0.15;
  // 高机缘加成
  const luckBonus = Math.max(0, ((disciple.luck || 50) - 50) / 200);
  if (Math.random() > baseChance + luckBonus) return null;

  // 随机选一个符合条件的事件
  return eligible[Math.floor(Math.random() * eligible.length)];
}

/** 检查寻访是否完成并结算奖励（返回 null 表示未完成） */
export function checkExpeditionCompletion(
  disciple: Disciple,
  allDisciples: Disciple[],
): { reward: ExpeditionReward; updated: Disciple; event?: ExpeditionEvent } | null {
  if (disciple.status !== "mission" || !disciple.missionEndTime) return null;
  if (Date.now() < disciple.missionEndTime) return null;

  // 使用存储的原始时长，兜底用 missionDuration 或估算
  const duration = (disciple.missionDuration
    ? (EXPEDITION_DURATIONS.includes(disciple.missionDuration as any) ? disciple.missionDuration : 60)
    : 60) as ExpeditionDuration;

  const hasFld_b1 = hasSkillAmongDisciples(allDisciples, "fld_b1");
  const hasFld_b2 = hasSkillAmongDisciples(allDisciples, "fld_b2");
  const hasFld_u1 = hasSkillAmongDisciples(allDisciples, "fld_u1");
  
  const reward = calcExpeditionReward(
    duration,
    disciple.luck,
    hasFld_b1,
    hasFld_b2,
    hasFld_u1,
    disciple.missionType as any,
    disciple.specialties,
  );

  // 自然结束有概率触发奇遇
  const event = triggerRandomEvent(disciple, duration);

  // 奇遇额外奖励
  let finalReward = { ...reward };
  if (event) {
    if (event.reward.spiritStones) finalReward.spiritStones += event.reward.spiritStones;
    if (event.reward.ore) finalReward.ore += event.reward.ore;
    if (event.reward.herb) finalReward.herb += event.reward.herb;
    if (event.reward.ancientBooks) finalReward.ancientBooks += event.reward.ancientBooks;
  }

  const updated: Disciple = {
    ...disciple,
    status: "idle",
    missionEndTime: undefined,
    missionDuration: undefined,
    missionType: undefined,
  };

  return { reward: finalReward, updated, event: event || undefined };
}

// ── 论道台 · 天骄榜 ──

/** 天骄榜条目 */
export interface TianjiaoEntry {
  discipleName: string;
  discipleId: string;
  rank: string;
  avatar: string;
  power: number;
  wins: number;
  losses: number;
  score: number; // 总积分
}

export function getTianjiaoBoard(): TianjiaoEntry[] {
  const raw = localStorage.getItem("game_tianjiao");
  return raw ? JSON.parse(raw) : [];
}

export function saveTianjiaoBoard(entries: TianjiaoEntry[]): void {
  localStorage.setItem("game_tianjiao", JSON.stringify(entries));
}

/** 生成一个AI对手 */
export function generateAIOpponent(playerPower: number): { name: string; avatar: string; power: number; rank: string } {
  const names = ["萧炎", "林动", "牧尘", "唐三", "张小凡", "叶凡", "石昊", "王林", "苏铭", "孟浩"];
  const avatars = ["🧑", "👩", "👨", "🧔", "👴", "👵", "🧑‍🦰", "👩‍🦱"];
  const ranks = ["外门", "内门", "核心", "长老"];
  const variance = Math.random() * 0.4 - 0.2; // -20% ~ +20%
  return {
    name: names[Math.floor(Math.random() * names.length)],
    avatar: avatars[Math.floor(Math.random() * avatars.length)],
    power: Math.round(playerPower * (1 + variance)),
    rank: ranks[Math.floor(Math.random() * ranks.length)],
  };
}

// ── 限时世界事件 ──

export interface WorldEvent {
  id: string;
  type: "treasure" | "beast_tide" | "mystic_cave" | "wandering_merchant";
  title: string;
  desc: string;
  icon: string;
  /** 存在时长（分钟） */
  duration: number;
  /** 出现时间戳 */
  createdAt: number;
  /** 战力要求 */
  requiredPower: number;
  reward: { spiritStones: number; ore?: number; herb?: number; ancientBooks?: number; special?: string };
}

export function generateWorldEvents(gameDay: number): WorldEvent[] {
  // 基于天数种子生成随机事件
  const seed = gameDay * 7 + 13;
  const count = 1 + (seed % 3); // 每天1-3个
  const events: WorldEvent[] = [];
  const types: WorldEvent["type"][] = ["treasure", "beast_tide", "mystic_cave", "wandering_merchant"];
  const titles: Record<WorldEvent["type"], string> = {
    treasure: "天降灵宝",
    beast_tide: "妖兽潮",
    mystic_cave: "秘境洞开",
    wandering_merchant: "云游商人",
  };
  const descs: Record<WorldEvent["type"], string> = {
    treasure: "天降异象，灵宝现世！速速前往收取！",
    beast_tide: "大批妖兽正在围攻周边据点，速去支援！",
    mystic_cave: "一处隐藏的秘境突然洞开，内有乾坤！",
    wandering_merchant: "一位神秘的云游商人路过，兜售珍稀物品。",
  };
  const icons: Record<WorldEvent["type"], string> = {
    treasure: "💎", beast_tide: "🐉", mystic_cave: "🏚️", wandering_merchant: "🎒",
  };
  for (let i = 0; i < count; i++) {
    const t = types[(seed + i * 11) % types.length];
    events.push({
      id: `world_event_${gameDay}_${i}`,
      type: t,
      title: titles[t],
      desc: descs[t],
      icon: icons[t],
      duration: 120, // 2小时
      createdAt: Date.now(),
      requiredPower: 50 + (gameDay - 1) * 20 + (seed % 5) * 30,
      reward: {
        spiritStones: 10 + gameDay * 3 + (seed % 10) * 5,
        ore: t === "treasure" || t === "beast_tide" ? 2 + (gameDay % 5) : 0,
        herb: t === "mystic_cave" ? 3 + (gameDay % 4) : 0,
        ancientBooks: t === "wandering_merchant" ? 1 + (gameDay % 3) : 0,
        special: t === "treasure" ? "装备奖励" : undefined,
      },
    });
  }
  return events;
}

/** 获取当天世界事件（已持久化） */
export function getWorldEvents(): WorldEvent[] {
  const raw = localStorage.getItem("game_world_events");
  if (!raw) return [];
  const events: WorldEvent[] = JSON.parse(raw);
  // 过滤过期的
  const now = Date.now();
  return events.filter((e) => now - e.createdAt < e.duration * 60 * 1000);
}

export function saveWorldEvents(events: WorldEvent[]): void {
  localStorage.setItem("game_world_events", JSON.stringify(events));
}

// ── AI 宗门 ──

export type FactionPersonality = "激进" | "保守" | "均衡";

export interface AIFaction {
  id: string;
  name: string;
  icon: string;
  power: number;
  studyScore: number;        // 学霸值（修炼/答题相关）
  territoryCount: number;
  personality: FactionPersonality;
  relation: "neutral" | "hostile" | "ally";
  lastAttackDay: number;
  defeated: boolean;
  lastNews: string;          // 最近事件摘要
}

const FACTION_NAMES = [
  "天剑宗", "血煞门", "碧云宫", "玄冥教", "万兽山",
  "星辰阁", "幽冥殿", "青云观", "金刚寺", "百花谷",
  "太虚门", "魔焰宗", "清音阁", "神刀堂", "寒冰宫",
  "落日峰", "天涯阁", "紫霄殿", "苍狼帮", "飞羽楼",
  "雷音寺", "毒王谷", "逍遥派", "铁剑门", "幻月宗",
  "天机阁", "血狼帮", "玉女宫", "霸刀门", "凌天宗",
];
const FACTION_ICONS = ["⚔️","🔮","🌸","💀","🐺","⭐","👻","☯️","🔔","🌺",
                       "🌀","🔥","🎵","🗡️","❄️","🌅","🌊","⚡","🐺","🪶",
                       "⚡","🧪","🌪️","⚙️","🌙","🔮","🐺","🌸","🗡️","🐉"];

const PERSONALITY_POOL: FactionPersonality[] = ["激进", "保守", "均衡"];

const NEWS_TEMPLATES: Record<FactionPersonality, string[]> = {
  "激进": [
    "{name}近日频繁出击，攻占多处灵脉据点。",
    "{name}宗主公开宣战，声称要横扫八荒。",
    "{name}大举扩张，门下弟子激增三成。",
    "{name}派出精锐弟子，四处挑衅各宗。",
    "{name}与多个宗门交恶，边境冲突不断。",
  ],
  "保守": [
    "{name}闭门苦修，全员进入闭关状态。",
    "{name}加固山门大阵，宣布收缩防线。",
    "{name}潜心研习古道，弟子修为稳步提升。",
    "{name}与周边宗门签订互不侵犯盟约。",
    "{name}专注内务，宗门经济蒸蒸日上。",
  ],
  "均衡": [
    "{name}稳步发展，各方面均衡提升。",
    "{name}派出使团出访各宗，广结善缘。",
    "{name}开放藏经阁，吸引散修投奔。",
    "{name}在中立地带设立坊市，获利颇丰。",
    "{name}举办论道大会，声誉日隆。",
  ],
};

/** 生成AI宗门（最少15个，扩大至30个，满足排行榜体量） */
export function generateAIFactions(gameDay: number, _playerSectLevel?: number): AIFaction[] {
  return FACTION_NAMES.map((name, i) => {
    const personality = PERSONALITY_POOL[i % 3];
    const basePower = 50 + i * 25;
    const personalityBonus = personality === "激进" ? 15 : personality === "保守" ? -5 : 0;
    const powerScale = Math.floor(gameDay * 4);
    const studyBase = 30 + i * 20 + Math.floor(gameDay * 3);
    return {
      id: `ai_faction_${i}`,
      name,
      icon: FACTION_ICONS[i],
      power: Math.max(30, basePower + personalityBonus + powerScale),
      studyScore: Math.max(20, studyBase),
      territoryCount: 1 + Math.floor(i / 5),
      personality,
      relation: "neutral" as const,
      lastAttackDay: 0,
      defeated: false,
      lastNews: generateAIFactionNews(name, personality),
    };
  });
}

/** 生成AI宗门事件传闻 */
export function generateAIFactionNews(name: string, personality: FactionPersonality): string {
  const templates = NEWS_TEMPLATES[personality];
  const tmpl = templates[Math.floor(Math.random() * templates.length)];
  return tmpl.replace("{name}", name);
}

/** 刷新所有AI宗门传闻（每个游戏日调用） */
export function refreshAINews(factions: AIFaction[]): AIFaction[] {
  return factions.map((f) => ({
    ...f,
    lastNews: generateAIFactionNews(f.name, f.personality),
  }));
}

/** 根据玩家宗门数值匹配AI强度（上限1.5倍） */
export function matchAIPowerToPlayer(
  factions: AIFaction[],
  playerPower: number,
): AIFaction[] {
  if (playerPower <= 0) return factions;
  const maxAI = Math.max(...factions.map((f) => f.power));
  const maxAllowed = Math.round(playerPower * 1.5);
  if (maxAI <= maxAllowed) return factions;
  // 超过1.5倍的AI等比压缩
  const ratio = maxAllowed / maxAI;
  return factions.map((f) => ({
    ...f,
    power: Math.max(30, Math.round(f.power * ratio)),
    studyScore: Math.max(20, Math.round(f.studyScore * ratio)),
  }));
}

export function getAIFactions(): AIFaction[] {
  const raw = localStorage.getItem("game_ai_factions");
  return raw ? JSON.parse(raw) : [];
}

export function saveAIFactions(factions: AIFaction[]): void {
  localStorage.setItem("game_ai_factions", JSON.stringify(factions));
}

/** AI宗门尝试攻击玩家据点（人格驱动） */
export function resolveAIAttacks(
  factions: AIFaction[],
  territories: Territory[],
  gameDay: number,
): { updatedFactions: AIFaction[]; attacked: { faction: AIFaction; territory: Territory }[] } {
  const attacked: { faction: AIFaction; territory: Territory }[] = [];
  const updated = factions.map((f) => {
    if (f.defeated) return f;
    // 人格影响攻击概率和冷却
    const personalityAttackChance = f.personality === "激进" ? 0.55 : f.personality === "保守" ? 0.1 : 0.3;
    const personalityCooldown = f.personality === "激进" ? 1 : f.personality === "保守" ? 3 : 2;
    if (f.lastAttackDay && (gameDay - f.lastAttackDay) < personalityCooldown) return f;
    if (Math.random() > personalityAttackChance) return f;
    // 找玩家已占领的战力最低的据点
    const targets = territories.filter((t) => t.conquered && t.garrisonDiscipleId);
    if (targets.length === 0) return f;
    const target = targets.reduce((a, b) => a.requiredPower < b.requiredPower ? a : b);
    attacked.push({ faction: f, territory: target });
    return { ...f, lastAttackDay: gameDay, relation: "hostile" as const };
  });
  return { updatedFactions: updated, attacked };
}

/** 实际寻访耗时（疾行和云游天下不可叠加，取最高缩减上限40%） */
export function getActualDuration(
  duration: ExpeditionDuration,
  hasFld_b3: boolean,
  hasFld_u1: boolean,
): number {
  let d = duration;
  // 不可叠加：取上限40%
  if (hasFld_u1 && hasFld_b3) {
    d = Math.round(d * 0.6);
  } else if (hasFld_u1) {
    d = Math.round(d * 0.6);
  } else if (hasFld_b3) {
    d = Math.round(d * 0.8);
  }
  return Math.max(10, d);
}

export function getOfficerBonus(officer: string | null, discipleRealm: string): { name: string; effect: string; bonus: number } | null {
  if (!officer) return null;
  const realmRank = ["凡人", "练气期", "筑基期", "金丹期", "元婴期", "化神期"].indexOf(discipleRealm);
  const rankMult = Math.max(1, realmRank * 0.2 + 0.8); // 凡人=1.0, 元婴+=~1.6
  const bonuses: Record<string, { name: string; effect: string; base: number }> = {
    master: { name: "掌门", effect: "全宗门答题修为", base: 15 },
    recruit: { name: "接引长老", effect: "免费刷新+2/高资质概率提升", base: 0 },
    pill: { name: "丹堂长老", effect: "全宗门丹药产出", base: 20 },
    deduce: { name: "推演长老", effect: "静心研习掌握度全局+12%", base: 12 },
  };
  const b = bonuses[officer];
  if (!b) return null;
  return { name: b.name, effect: b.effect, bonus: Math.round(b.base * rankMult) };
}

/** 计算弟子修炼加成链 */
export function computeCultivationBonuses(
  disciple: { talent: number; comprehension: number; personality: string; aptitudeElement: string; skills: string[]; equipment?: Record<string, string> },
  placedBuildings: { buildingType: string }[],
  tide: { phase: string },
): { expGain: number; stoneCost: number; details: string[] } {
  let baseExp = Math.round(disciple.talent * 0.3 + disciple.comprehension * 0.4) + 5;
  let baseStoneCost = 5;
  const details: string[] = [];

  // 性格加成
  if (disciple.personality === "激进") { baseExp = Math.round(baseExp * 1.2); details.push("性格(激进): 经验+20%"); }
  else if (disciple.personality === "冷静") { baseStoneCost = Math.round(baseStoneCost * 0.5); details.push("性格(冷静): 灵石-50%"); }
  else if (disciple.personality === "正直") { baseStoneCost = Math.round(baseStoneCost * 0.8); details.push("性格(正直): 灵石-20%"); }
  else if (disciple.personality === "谨慎") { baseExp = Math.round(baseExp * 1.1); details.push("性格(谨慎): 经验+10%"); }

  // 灵根匹配
  const elementMap: Record<string, string> = { "金": "forge", "木": "spiritField", "水": "alchemyRoom", "火": "sectHall", "土": "trainingGround" };
  const matchedBldg = elementMap[disciple.aptitudeElement];
  if (matchedBldg && placedBuildings.some((b) => b.buildingType === matchedBldg)) {
    baseExp = Math.round(baseExp * 1.15);
    details.push(`灵根(${disciple.aptitudeElement}): 建筑匹配+15%`);
  }

  // 技能树：连捷
  if (disciple.skills.includes("spec_a2")) {
    details.push("技能·连捷: 连击上限+3");
  }

  // 灵潮周期
  if (tide.phase === "surge") { baseExp = Math.round(baseExp * 1.3); details.push("🌊 灵潮期: 修炼+30%"); }
  else if (tide.phase === "ebb") { baseExp = Math.round(baseExp * 0.8); details.push("🌑 灵衰期: 修炼-20%"); }

  return { expGain: baseExp, stoneCost: baseStoneCost, details };
}

/** 计算弟子自动挂机累计产出（含装备加成） */
/** 灵根 → 建筑类型匹配 */
export function getElementBuildingBonus(
  element: string | undefined,
  buildingType: string,
): number {
  if (!element) return 1;
  const map: Record<string, string[]> = {
    金: ["forgeBuilding"],  // 金→炼器
    木: ["farmland"],       // 木→灵田
    水: ["alchemyBuilding"], // 水→炼丹
    火: ["hallBuilding"],   // 火→议事厅
    土: ["trainingBuilding"], // 土→修炼室
  };
  const targets = map[element] || [];
  return targets.includes(buildingType) ? 1.15 : 1;
}

/** 计算弟子自动挂机累计产出（含装备、灵根、奇才加成） */
export function computeAutoYield(
  disciples: { rank: string; id: string; equipment?: Record<string, string>; aptitudeElement?: string; trait?: string }[],
  lastCollectMs: number,
  placedBuildings: PlacedBuilding[],
  /** 图书馆等级，用于计算古籍产出 */
  libraryLevel?: number,
): { spiritStones: number; herb: number; ancientBooks: number } {
  const now = Date.now();
  const elapsedHours = Math.max(0, (now - lastCollectMs) / 3600000);
  if (elapsedHours < 1) return { spiritStones: 0, herb: 0, ancientBooks: 0 };
  const clampedHours = Math.min(elapsedHours, 24); // 最多累积24小时

  let totalStones = 0;
  let totalHerb = 0;
  let totalBooks = 0;
  // 建筑→驻守弟子映射
  const buildingGarrison: Record<string, string> = {};
  for (const b of placedBuildings) {
    if (b.garrisonDiscipleId) buildingGarrison[b.garrisonDiscipleId] = b.buildingType;
  }

  // 探测buff/惩罚
  const buffExpiry = typeof localStorage !== 'undefined' ? localStorage.getItem("game_expedition_buff") : null;
  const injuryExpiry = typeof localStorage !== 'undefined' ? localStorage.getItem("game_expedition_injury") : null;
  const hasBuff = buffExpiry && (parseInt(buffExpiry) + 86400000 > Date.now());
  const hasInjury = injuryExpiry && (parseInt(injuryExpiry) > Date.now());

  for (const d of disciples) {
    const rate = DISCIPLE_IDLE_YIELD[d.rank];
    if (!rate) continue;

    const buildingType = buildingGarrison[d.id];
    const isGarrisoned = !!buildingType;

    // 驻守额外+50%
    const garrisonBonus = isGarrisoned ? 1.5 : 1;
    // 灵根共鸣：驻守匹配建筑 +15%
    const elementBonus = isGarrisoned ? getElementBuildingBonus(d.aptitudeElement, buildingType) : 1;
    // 奇才词条：怠惰 → 驻守产量-10%
    let traitMult = 1;
    if (d.trait === "t_lazy" && isGarrisoned) traitMult = 0.9;
    if (d.trait === "t_manage" && isGarrisoned) traitMult = 1.25;

    // 装备加成
    let equipStoneBonus = 0;
    if (d.equipment) {
      for (const slot of ["weapon", "armor", "accessory"] as const) {
        const eid = d.equipment[slot];
        if (eid) {
          const def = EQUIPMENT_DEFS.find((e) => e.id === eid);
          if (def) equipStoneBonus += def.stoneBonus;
        }
      }
    }

    // 探险buff/受伤
    const buffMult = hasBuff ? 1.05 : hasInjury ? 0.8 : 1;

    totalStones += (rate.spiritStones * clampedHours * garrisonBonus * elementBonus * traitMult + equipStoneBonus) * buffMult;
    totalHerb += rate.herb * clampedHours * garrisonBonus * elementBonus * traitMult * buffMult;

    // 若该弟子有"典籍抄录"技能且派驻藏经阁 → 产古籍
    if (isGarrisoned && buildingType === "library") {
      // 注意：这里只是标记，实际的古籍产出在下面按图书馆等级计算
    }
  }

  // ── 藏经阁古籍产出 ──
  const libraryBuilding = placedBuildings.find((b) => b.buildingType === "library");
  if (libraryBuilding && libraryBuilding.garrisonDiscipleId) {
    const garrisonD = disciples.find((d) => d.id === libraryBuilding.garrisonDiscipleId);
    if (garrisonD && "skills" in garrisonD && Array.isArray((garrisonD as any).skills) && (garrisonD as any).skills.includes("spec_a1")) {
      // 基础 1本/小时 + 图书馆等级×0.5
      const lvl = libraryLevel || 1;
      const rate = 1 + lvl * 0.5;
      totalBooks = Math.floor(clampedHours * rate);
    }
  }

  return {
    spiritStones: Math.floor(totalStones),
    herb: Math.floor(totalHerb),
    ancientBooks: totalBooks,
  };
}

// ── Tide Cycle (灵潮周期) ──

export type TidePhase = "surge" | "calm" | "ebb";

export interface TideState {
  /** 当前游戏总天数 (1-based) */
  gameDay: number;
  /** 当前灵潮阶段 */
  phase: TidePhase;
  /** 当前周期内的第几天 (1-10) */
  dayInCycle: number;
  /** 灵潮期修炼倍率 */
  surgeMultiplier: number;    // 1.3
  /** 灵衰期修炼倍率 */
  ebbMultiplier: number;      // 0.8
  /** 灵衰期炼丹/炼器倍率 */
  ebbCraftMultiplier: number; // 1.25
}

export function getTideState(gameDay: number): TideState {
  const dayInCycle = ((gameDay - 1) % 10) + 1;
  let phase: TidePhase;
  if (dayInCycle <= 4) phase = "surge";
  else if (dayInCycle <= 7) phase = "calm";
  else phase = "ebb";
  return {
    gameDay, dayInCycle, phase,
    surgeMultiplier: 1.3, ebbMultiplier: 0.8, ebbCraftMultiplier: 1.25,
  };
}

// ── Sect Map (宗门地图 8×6 网格) ──

export type GridCoord = { row: number; col: number }; // 0-based

export interface PlacedBuilding {
  id: string;               // unique instance id
  buildingType: BuildingId | "sectHall" | "spiritField" | "forge" | "storage";
  name: string;
  icon: string;
  gridX: number;            // 0-7 (col)
  gridY: number;            // 0-5 (row)
  width: number;            // 2
  height: number;           // 2
  level: number;            // 1-5
  appearance: number;       // 1-5 (maps to visual tier)
  /** 驻守弟子 ID */
  garrisonDiscipleId?: string;
}

export const GRID_ROWS = 12;   // 总行数（初始解锁6行，议事厅Lv.2+再解锁6行）
export const GRID_COLS = 8;

/** 根据议事厅等级计算已解锁的地图行数 */
export function getUnlockedGridRows(sectLevel: number): number {
  return sectLevel >= 2 ? GRID_ROWS : 6;
}

/** 建筑相邻加成定义 */
export const ADJACENCY_BONUSES: { a: string; b: string; bonus: string; effect: string }[] = [
  { a: "alchemyRoom", b: "spiritField", bonus: "炼丹耗材-10%", effect: "alchemy_cost" },
  { a: "library", b: "trainingGround", bonus: "挂机修为+15%", effect: "cultivation" },
  { a: "forge", b: "alchemyRoom", bonus: "配方解锁+10%", effect: "recipe" },
  { a: "sectHall", b: "library", bonus: "免费刷新+1/天", effect: "refresh" },
  { a: "alchemyRoom", b: "trainingGround", bonus: "炼丹消耗修为-15%", effect: "cult_cost" },
];

/** 检查两个建筑是否相邻（共享一条边） */
function areAdjacent(a: PlacedBuilding, b: PlacedBuilding): boolean {
  // a 在 b 左边且共享边
  if (a.gridX + a.width === b.gridX &&
      Math.max(a.gridY, b.gridY) < Math.min(a.gridY + a.height, b.gridY + b.height)) return true;
  // a 在 b 右边且共享边
  if (b.gridX + b.width === a.gridX &&
      Math.max(a.gridY, b.gridY) < Math.min(a.gridY + a.height, b.gridY + b.height)) return true;
  // a 在 b 上方且共享边
  if (a.gridY + a.height === b.gridY &&
      Math.max(a.gridX, b.gridX) < Math.min(a.gridX + a.width, b.gridX + b.width)) return true;
  // a 在 b 下方且共享边
  if (b.gridY + b.height === a.gridY &&
      Math.max(a.gridX, b.gridX) < Math.min(a.gridX + a.width, b.gridX + b.width)) return true;
  return false;
}

/** 计算指定建筑上所有生效的相邻加成 */
export function getActiveBonuses(building: PlacedBuilding, allBuildings: PlacedBuilding[]): string[] {
  const active: string[] = [];
  for (const other of allBuildings) {
    if (other.id === building.id) continue;
    if (!areAdjacent(building, other)) continue;
    // 检查所有加成规则
    for (const rule of ADJACENCY_BONUSES) {
      const types = [building.buildingType, other.buildingType].sort();
      const ruleTypes = [rule.a, rule.b].sort();
      if (types[0] === ruleTypes[0] && types[1] === ruleTypes[1]) {
        active.push(rule.bonus);
      }
    }
    // 灵田+灵田惩罚
    if (building.buildingType === "spiritField" && other.buildingType === "spiritField") {
      active.push("⚠️ 灵田密集: 产出-5%");
    }
  }
  return active;
}


// ── 九州区域定义 ──
export const ZONE_IDS = ["中州", "青州", "凉州", "荆州", "益州", "扬州", "雍州", "幽州", "交州"] as const;
export type ZoneId = typeof ZONE_IDS[number];

/** 据点索引 → 所属区域 */
const TERRITORY_ZONE_MAP: number[] = [
  0,0,0,0,0,0,  // 青石镇~落霞峰 → 中州
  1,1,1,1,        // 碧波潭~寒冰洞 → 青州
  2,2,2,          // 丐帮~玄天阁 → 凉州
  3,3,3,          // 紫霄宫~六扇门 → 荆州
  4,4,            // 玉虚峰~北斗星宫 → 益州
  5,5,5,          // 南华仙府~凤凰谷 → 扬州
  6,6,6,          // 中岳殿~混元顶 → 雍州
  7,7,7,          // 无极渊~万剑山 → 幽州
  8,8,8,          // 千幻林~天道宫 → 交州
];

// ── World Map & Territories (世界地图 + 据点) ──


export interface Territory {
  id: string;
  name: string;
  description: string;
  /** 占领所需战力 */
  requiredPower: number;
  /** 占领后每小时产出 */
  hourlyYield: { ore?: number; herb?: number; spiritStones?: number };
  /** 是否已被占领 */
  conquered: boolean;
  /** 占领时间戳（ms），用于计算累计产出 */
  conqueredAt?: number;
  /** 驻守弟子 ID */
  garrisonDiscipleId?: string;
  /** 所属区域 */
  region: number; // 1-5
  /** 解锁条件：需要前序区域已占领数量 */
  unlockCondition: number;
  /** 行-列 位置（用于地图渲染） */
  gridRow: number;
  gridCol: number;
  /** 图标 */
  icon: string;
  /** 🆕 是否为精英据点 */
  elite?: boolean;
  /** 所属九州区域ID */
  zoneId: ZoneId;
}

/** 生成 30 个据点 */
export function generateTerritories(): Territory[] {
const names = [
  "青石镇", "黑风寨", "灵泉谷", "漠北军", "古矿洞",
  "落霞峰", "碧波潭", "烈焰窟", "翠竹林", "寒冰洞",
  "丐帮", "地煞门", "玄天阁", "紫霄宫", "白云观",
  "六扇门", "玉虚峰", "北斗星宫", "南华仙府", "西昆仑",
  "凤凰谷", "中岳殿", "太虚境", "混元顶", "无极渊",
  "九霄殿", "万剑山", "千幻林", "百草园", "天道宫",
];
  return names.map((name, i) => {
    const region = Math.floor(i / 6) + 1;
    const unlockCondition = Math.floor(i * 3); // 每3天解锁1个据点，第87天解锁天道宫
    const isElite = i % 3 === 2; // 每3个中1个精英
    return {
    id: `territory_${i + 1}`,
    name,
    description: isElite ? `${name}是传说中的修行圣地，藏有大量资源和古籍，但守卫极强！` : `${name}是修行要地，占领后可获得资源产出。`,
    requiredPower: isElite ? 200 + i * 120 : 100 + i * 80,
    hourlyYield: {
      ore: i % 3 === 0 ? (isElite ? 5 + Math.floor(i / 3) : 2 + Math.floor(i / 5)) : undefined,
      herb: i % 3 === 1 ? (isElite ? 6 + Math.floor(i / 3) : 3 + Math.floor(i / 5)) : undefined,
      spiritStones: i % 3 === 2 ? (isElite ? 25 + i * 8 : 10 + i * 5) : undefined,
    },
    conquered: false,
    region,
    unlockCondition,
    gridRow: Math.floor(i / 6),
    gridCol: i % 6,
    icon: ["🏘️","⛰️","💧","🌲","⛏️","🌅","🌊","🔥","🎋","❄️",
           "⭐","⚫","🏛️","🟣","☁️","🏝️","⛰️","🌟","🏯","🗻",
           "🌊","🏔️","🌌","⛰️","🌀","🏛️","🗡️","🌲","🌿","🐉"][i],
    elite: isElite,
  };
  });
}

// ── Troop Power & Combat (宗门战力 + 攻城公式) ──

/** 计算宗门总战力（含装备加成）
 *  面板战力 = getDisciplePower(d) 仅弟子自身属性
 *  实战战力 = calculateSectPower(sectLevel, disciples) = 宗门等级基础 + 全体弟子(面板+装备)
 *  排行榜/弟子列表仅展示面板战力，据点战斗/天妖塔使用实战战力 */
export function calculateSectPower(
  sectLevel: number,
  disciples: Disciple[]
): number {
  const basePower = sectLevel * 200;
  const disciplePower = disciples.reduce((sum, d) => {
    // 使用统一面板战力公式
    let power = getDisciplePower(d);
    // 额外叠加装备战力（getDisciplePower 不包含装备）
    if (d.equipment) {
      for (const slot of ["weapon", "armor", "accessory"] as const) {
        const eid = d.equipment[slot];
        if (eid) {
          const def = EQUIPMENT_DEFS.find((e) => e.id === eid);
          if (def) power += def.power;
        }
      }
    }
    return sum + power;
  }, 0);
  return basePower + Math.round(disciplePower);
}

/** 计算驻守弟子对建筑效率的加成倍率（完整资质分档表） */
export function getGarrisonBonus(
  building: PlacedBuilding,
  disciples: { id: string; specialties: string[]; talent: number; rank: string; aptitudeElement: string }[]
): { multiplier: number; reason: string } {
  if (!building.garrisonDiscipleId) return { multiplier: 1, reason: "" };
  const d = disciples.find((x) => x.id === building.garrisonDiscipleId);
  if (!d) return { multiplier: 1, reason: "" };
  let mult = 1.0;
  const reasons: string[] = [];

  // 基础驻守加成：内门+5% 核心+10% 长老+15%
  if (d.rank === "inner") { mult += 0.05; reasons.push("内门+5%"); }
  else if (d.rank === "core") { mult += 0.10; reasons.push("核心+10%"); }
  else if (d.rank === "elder") { mult += 0.15; reasons.push("长老+15%"); }

  // 资质分档驻守表（GDD融合系统5）
  const talentQuality = d.talent >= 76 ? "legend" : d.talent >= 51 ? "epic" : d.talent >= 26 ? "rare" : "common";
  const bldType = building.buildingType;
  if (talentQuality === "legend" || talentQuality === "epic") {
    if (bldType === "trainingGround") { mult += 0.15; reasons.push("高阶弟子指导修炼+15%"); }
  }
  if (talentQuality === "epic" || talentQuality === "legend") {
    if (bldType === "alchemyRoom") { mult += 0.10; reasons.push("炼丹天赋+10%"); }
    if (bldType === "forge") { mult += 0.10; reasons.push("炼器天赋+10%"); }
  }
  if (talentQuality === "rare" || talentQuality === "epic" || talentQuality === "legend") {
    if (bldType === "spiritField") { mult += 0.08; reasons.push("灵田管理+8%"); }
  }
  // 任意→议事厅
  if (bldType === "sectHall") { mult += 0.03; reasons.push("管理岗+3%"); }
  // 聪慧特性→藏经阁+10%（当日）
  if (bldType === "library" && d.specialties.includes("管理")) { mult += 0.10; reasons.push("聪慧特性+10%"); }
  // 特长匹配→额外+10%
  const specToBldg: Record<string, string> = { "炼丹": "alchemyRoom", "炼器": "forge", "管理": "sectHall", "战斗": "trainingGround" };
  for (const spec of d.specialties) {
    if (specToBldg[spec] === bldType) { mult += 0.10; reasons.push(`特长(${spec})+10%`); }
  }

  return { multiplier: Math.round(mult * 100) / 100, reason: reasons.join(" · ") };
}

export function canConquerTerritory(sectPower: number, territoryPower: number): boolean {
  return sectPower >= territoryPower;
}

// ── Exploration (野外探险) ──

export interface ExplorationEvent {
  id: string;
  title: string;
  flavor: string;       // 剧情描述
  questionStem: string; // 考题题干
  options: Record<string, string>;
  correctAnswer: string[];
  /** 答对奖励 */
  reward: { herb?: number; ore?: number; pill?: number; spiritStones?: number; expBonus?: number };
  /** 答错保留比例 */
  failRetention: number; // 0.7
}/** 飞升轮回规则常量 */
export const ASCENSION_RULES = {
  /** 个人修为 — 完全重置 */
  CULTIVATION_RESET: true,
  
  /** 答题记录/错题 — 完全重置 */
  QUIZ_RESET: true,
  
  /** 宗门等级继承比例 */
  SECT_LEVEL_RATIO: 0.5,
  SECT_LEVEL_ROUND: "floor" as const,
  
  /** 灵石继承比例 + 上限 */
  SPIRIT_STONES_RATIO: 0.3,
  SPIRIT_STONES_CAP: 10000,
  
  /** 自选建筑 — 等级继承比例与宗门相同 */
  BUILDING_LEVEL_RATIO: 0.5,
  BUILDING_LEVEL_ROUND: "floor" as const,
  
  /** 精英弟子保留数量上限 */
  MAX_ELITE_DISCIPLES: 3,
  
  /** 自选建筑保留数量 */
  MAX_KEPT_BUILDINGS: 1,
} as const;

// ── 弟子档次标签（假六维视觉强化） ──

export type DiscipleTier = "普通修士" | "职场奇才" | "轮回天骄";

export function getDiscipleTier(specialType: string): DiscipleTier {
  if (specialType === "tianjiao") return "轮回天骄";
  if (specialType === "qicai") return "职场奇才";
  return "普通修士";
}

export function getDiscipleTierStyle(specialType: string): { label: string; color: string; bg: string; border: string } {
  if (specialType === "tianjiao") return {
    label: "轮回天骄",
    color: "#D4A017",
    bg: "linear-gradient(135deg, rgba(212,160,23,0.12), rgba(212,160,23,0.04))",
    border: "1px solid rgba(212,160,23,0.4)",
  };
  if (specialType === "qicai") return {
    label: "职场奇才",
    color: "#7F77DD",
    bg: "linear-gradient(135deg, rgba(127,119,221,0.12), rgba(127,119,221,0.04))",
    border: "1px solid rgba(127,119,221,0.3)",
  };
  return {
    label: "普通修士",
    color: "#888780",
    bg: "transparent",
    border: "1px solid rgba(136,135,128,0.2)",
  };
}

// ── 修仙界传闻频道 ──

export type NewsRarity = "common" | "rare" | "epic";
export type NewsScope = "self" | "ai" | "world" | "epic";
export type NewsCategory = "道心" | "据点" | "天骄" | "丹炼" | "世闻" | "史诗" | "准则";

export interface NewsEvent {
  id: string;
  day: number;
  text: string;
  rarity: NewsRarity;
  scope: NewsScope;
  category: NewsCategory;
  factionName?: string;
  factionIcon?: string;
  /** 是否永久保留（史诗纪事） */
  permanent?: boolean;
}

// ── 自家宗门专属传闻（金标，玩家行为触发）──
const SELF_NEWS: { category: NewsCategory; templates: string[] }[] = [
  {
    category: "道心",
    templates: [
      "宗主闭关刷题三日，道心震荡惊动四方修士。",
      "宗门学霸分超越【{target}】，登顶学霸榜前列！",
      "宗主闯心魔秘境，海量错题尽数勘破，道心暴涨。",
      "连击破三十！宗主神识通明，灵界震动。",
      "宗门全员刷题效率突破新高，藏经阁灯火通明。",
    ],
  },
  {
    category: "天骄",
    templates: [
      "{disciple}触发专属秘境，全宗收益短时暴涨！",
      "门下奇才【{disciple}】技艺精进，全宗振奋。",
      "同赛道天骄集齐，宗门全域效率小幅永久提升。",
      "天骄{diskiple}与宗门气运共鸣，灵脉涌动。",
      "{disciple}感悟天地法则，一朝突破境界。",
    ],
  },
  {
    category: "准则",
    templates: [
      "准则天宫传出消息，IFRS第十八条修订草案进入征求意见阶段。",
      "准则修订会僵持不下，天道总账又添一笔未达账项。",
      "有传言称准则天宫内部对收入确认条款分歧严重，恐影响灵算界灵气分配。",
      "天道总账审计组发现一处借贷不平，正在倒查三千年前的远古分录。",
      "四大会计楼联名上书准则天宫，呼吁尽快敲定新准则避免灵潮紊乱。",
    ],
  },
  {
    category: "据点",
    templates: [
      "我宗成功拿下【{territory}】据点，版图扩张！",
      "宗门总战力碾压老牌AI宗门【{target}】，震动灵界！",
      "炼丹房量产高阶丹丸，周边小宗前来求购丹方。",
      "全宗资源采集量突破历史新高，各建筑满负荷运转。",
      "护山大阵升级完成，宗门防御力大幅提升。",
    ],
  },
];

// ── 散修/中立世界传闻（灰标，填充空白）──
const WORLD_NEWS: { category: NewsCategory; templates: string[] }[] = [
  {
    category: "世闻",
    templates: [
      "散修柳如烟于落霞山拾得失传底稿，刷题效率大增。",
      "往届备考散修陈倦连破三重境界，道心稳固。",
      "零星魔修骚扰灵田，各地宗门增派弟子驻守。",
      "散修张无涯在坊市叫卖三道秘传解法，引众人围观。",
      "游离修士李星河偶得前贤笔记，修炼一日千里。",
    ],
  },
  {
    category: "据點",
    templates: [
      "无名散修发现废弃秘境，带回大量灵材分予路人。",
      "天降灵雨，灵田作物一夜成熟，采药人满载而归。",
      "山间道观重新开张，修士往来不绝。",
      "妖兽退潮，被占据点陆续回归中立状态。",
    ],
  },
  {
    category: "丹炼",
    templates: [
      "游方丹师展示失传丹方，围观修士大呼过瘾。",
      "灵材市集火爆，炼丹原料价格普涨两成。",
      "不知名修士炼出五品丹药，在坊市拍出天价。",
    ],
  },
];

// ── AI宗门动态（蓝标）──
const AI_NEWS: { category: NewsCategory; templates: string[] }[] = [
  {
    category: "准则",
    templates: [
      "准则天宫传出消息，IFRS第十八条修订草案进入征求意见阶段。",
      "准则修订会僵持不下，天道总账又添一笔未达账项。",
      "有传言称准则天宫内部对收入确认条款分歧严重，恐影响灵算界灵气分配。",
      "天道总账审计组发现一处借贷不平，正在倒查三千年前的远古分录。",
      "四大会计楼联名上书准则天宫，呼吁尽快敲定新准则避免灵潮紊乱。",
    ],
  },
  {
    category: "据点",
    templates: [
      "{name}大举攻占【{territory}】，连下多处据点！",
      "{name}举办宗门大比，各脉首席争夺出战资格。",
      "{name}宗主林逸风率天骄出征，震动周边。",
      "{name}扩大领地范围，新增灵脉开采点。",
      "{name}与{target}爆发资源争夺战，边境冲突升级。",
    ],
  },
  {
    category: "道心",
    templates: [
      "{name}多位首席进入闭关，冲榜势头强劲。",
      "{name}藏经阁扩容，弟子刷题效率大幅提升。",
      "{name}发现上古修行法门，全宗修为暴涨。",
      "{name}举办论道大会，广邀各宗交流切磋。",
    ],
  },
  {
    category: "丹炼",
    templates: [
      "{name}炼制出高阶丹药，引来天雷劫！",
      "{name}炼丹房量产五品悟道丹，流通灵界。",
      "{name}灵草园大丰收，炼丹材料储备充足。",
      "{name}丹师改良丹方，成丹率提升三成。",
    ],
  },
  {
    category: "世闻",
    templates: [
      "{name}发现一处上古洞府，弟子们纷纷前往探索。",
      "{name}巡山弟子发现灵脉异动，疑似新矿脉。",
      "{name}弟子在秘境中寻得稀有灵草。",
      "{name}开放坊市，周边散修纷纷前来交易。",
      "{name}长老开坛讲道，听者云集。",
    ],
  },
];

// ── 史诗珍闻（紫标，极低概率）──
const EPIC_NEWS_TEMPLATES: { category: NewsCategory; templates: string[] }[] = [
  {
    category: "史诗",
    templates: [
      "灵界多宗天骄齐聚秘境，争夺传世古籍题库！",
      "三大顶级宗门与玩家宗门同台争夺三界榜首！",
      "上古错题秘境解封，海量道心资源等待修士探索！",
      "天道异象！九色祥云笼罩灵界，至宝或将现世！",
      "灵界震荡！多位宗主踏入传说境界，万宗震动！",
    ],
  },
];

/** 生成自家宗门专属传闻（由玩家行为触发） */
export function generateSelfNews(
  category: NewsCategory,
  gameDay: number,
  vars?: { disciple?: string; territory?: string; target?: string },
): NewsEvent {
  const pool = SELF_NEWS.find((p) => p.category === category);
  if (!pool) throw new Error(`Unknown self-news category: ${category}`);
  const tmpl = pool.templates[Math.floor(Math.random() * pool.templates.length)];
  let text = tmpl;
  if (vars?.disciple) text = text.replace("{disciple}", vars.disciple);
  if (vars?.territory) text = text.replace("{territory}", vars.territory);
  if (vars?.target) text = text.replace("{target}", vars.target);
  else text = text.replace("{target}", "天道宗");
  const rarity = category === "天骄" ? "rare" : "common";
  return {
    id: `news_self_${gameDay}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    day: gameDay,
    text,
    rarity,
    scope: "self",
    category,
    permanent: false,
  };
}

/** 根据玩家近期行为权重生成当日AI+散修传闻 */
export function generateDailyNews(
  gameDay: number,
  factions: { name: string; icon: string; personality: string }[],
  playerStats: { totalCorrect: number; sectPower: number; territoryCount: number },
): NewsEvent[] {
  const news: NewsEvent[] = [];
  const studyWeight = Math.min(1, playerStats.totalCorrect / 500);
  const warWeight = Math.min(1, playerStats.sectPower / 1000);
  const isNight = gameDay % 2 === 0; // 模拟昼夜：偶数天为"夜"

  // ── AI宗门动态（蓝标）：每日 3~5 条 ──
  const aiCount = isNight ? 2 : 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < aiCount && factions.length > 0; i++) {
    const f = factions[Math.floor(Math.random() * factions.length)];
    const pool = AI_NEWS[Math.floor(Math.random() * AI_NEWS.length)];
    const tmpl = pool.templates[Math.floor(Math.random() * pool.templates.length)];
    let text = tmpl.replace("{name}", f.name);
    if (text.includes("{territory}")) text = text.replace("{territory}", "外围据点");
    if (text.includes("{target}")) {
      const other = factions[Math.floor(Math.random() * factions.length)];
      text = text.replace("{target}", other.name);
    }
    if (studyWeight > 0.6 && Math.random() < 0.3) text = text.replace("弟子们", "学霸弟子们");
    if (warWeight > 0.6 && Math.random() < 0.3) text = text.replace("妖兽", "妖兽群");
    news.push({
      id: `news_${gameDay}_ai_${i}`,
      day: gameDay,
      text,
      rarity: Math.random() < 0.15 ? "rare" : "common",
      scope: "ai",
      category: pool.category,
      factionName: f.name,
      factionIcon: f.icon,
    });
  }

  // ── 准则修订会新闻（黄标）：每日 1 条 ──
  const zjPool = SELF_NEWS.find(p => p.category === "准则");
  if (zjPool) {
    const zjTmpl = zjPool.templates[Math.floor(Math.random() * zjPool.templates.length)];
    news.push({
      id: `news_${gameDay}_zj_0`,
      day: gameDay,
      text: zjTmpl,
      rarity: "common",
      scope: "world",
      category: "准则",
    });
  }

  // ── 散修/中立传闻（灰标）：每日 2~4 条 ──
  const worldCount = isNight ? 1 + Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < worldCount; i++) {
    const pool = WORLD_NEWS[Math.floor(Math.random() * WORLD_NEWS.length)];
    const tmpl = pool.templates[Math.floor(Math.random() * pool.templates.length)];
    let text = tmpl.replace("{name}", factions.length > 0 ? factions[Math.floor(Math.random() * factions.length)].name : "灵界");
    news.push({
      id: `news_${gameDay}_w_${i}`,
      day: gameDay,
      text,
      rarity: "common",
      scope: "world",
      category: pool.category,
    });
  }

  // ── 史诗珍闻（紫标）：每周 1 条，低概率 ──
  if (gameDay > 0 && gameDay % 7 === 0 && Math.random() < 0.5) {
    const pool = EPIC_NEWS_TEMPLATES[0];
    const tmpl = pool.templates[Math.floor(Math.random() * pool.templates.length)];
    news.push({
      id: `news_${gameDay}_epic_0`,
      day: gameDay,
      text: tmpl,
      rarity: "epic",
      scope: "epic",
      category: "史诗",
      permanent: true,
    });
  }

  return news;
}

const NEWS_STORAGE_KEY = "game_news_feed";
const NEWS_EPIC_KEY = "game_news_epic";

export function getNewsFeed(): NewsEvent[] {
  const raw = localStorage.getItem(NEWS_STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

export function getEpicNews(): NewsEvent[] {
  const raw = localStorage.getItem(NEWS_EPIC_KEY);
  return raw ? JSON.parse(raw) : [];
}

export function saveNewsFeed(news: NewsEvent[]): void {
  // 分隔普通消息和史诗消息
  const epic = news.filter((n) => n.permanent || n.scope === "epic");
  const regular = news.filter((n) => !n.permanent && n.scope !== "epic");
  // 普通消息只保留最近 2 天
  const today = regular.length > 0 ? Math.max(...regular.map((n) => n.day)) : 0;
  const recent = regular.filter((n) => n.day >= today - 1);
  // 最多保留 20 条
  const sliced = recent.slice(-20);
  localStorage.setItem(NEWS_STORAGE_KEY, JSON.stringify(sliced));
  // 史诗消息永久保留（追加去重）
  const existingEpic = getEpicNews();
  const mergedEpic = [...existingEpic];
  for (const e of epic) {
    if (!mergedEpic.some((x) => x.id === e.id)) mergedEpic.push(e);
  }
  localStorage.setItem(NEWS_EPIC_KEY, JSON.stringify(mergedEpic.slice(-50)));
}

export function appendDailyNews(
  fresh: NewsEvent[],
  existing: NewsEvent[],
): NewsEvent[] {
  const allIds = new Set(existing.map((n) => n.id));
  const unique = fresh.filter((n) => !allIds.has(n.id));
  return [...unique, ...existing];
}

/** 追加1条自家宗门传闻（玩家行为触发后调用） */
export function pushSelfNews(news: NewsEvent): void {
  const existing = getNewsFeed();
  const updated = [news, ...existing];
  saveNewsFeed(updated);
}

/** 清空今日快讯（保留史诗） */
export function clearTodayNews(gameDay: number): void {
  const existing = getNewsFeed();
  const kept = existing.filter((n) => n.permanent || n.scope === "epic" || n.day < gameDay);
  localStorage.setItem(NEWS_STORAGE_KEY, JSON.stringify(kept));
}

// ── 战绩码导入导出（模拟异步社交） ──

/** 轻量快照：只导出核心数据，极小体积 */
export interface SectSnapshot {
  v: number;           // 版本号
  name: string;        // 宗门名
  master: string;      // 宗主名
  power: number;       // 总战力
  level: number;       // 宗门等级
  territories: number; // 据点数
  study: number;       // 累计答对
  ts: number;          // 生成时间戳
}

const SNAPSHOT_STORAGE_KEY = "game_imported_snapshots";
const SNAPSHOT_VERSION = 1;

/** 从当前状态生成战绩快照 */
export function createSnapshot(
  sectName: string,
  masterName: string,
  sectPower: number,
  sectLevel: number,
  territoryCount: number,
  totalCorrect: number,
): SectSnapshot {
  return {
    v: SNAPSHOT_VERSION,
    name: sectName,
    master: masterName,
    power: sectPower,
    level: sectLevel,
    territories: territoryCount,
    study: totalCorrect,
    ts: Date.now(),
  };
}

/** 导出战绩码（Base64） */
export function exportBattleCode(snapshot: SectSnapshot): string {
  const json = JSON.stringify(snapshot);
  return btoa(encodeURIComponent(json));
}

/** 导入战绩码（返回快照或 null） */
export function importBattleCode(code: string): SectSnapshot | null {
  try {
    const json = decodeURIComponent(atob(code));
    const data: SectSnapshot = JSON.parse(json);
    if (!data.v || !data.name) return null;
    if (data.v !== SNAPSHOT_VERSION) return null;
    return data;
  } catch {
    return null;
  }
}

/** 获取已导入的快照列表 */
export function getImportedSnapshots(): SectSnapshot[] {
  const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

/** 保存导入的快照（去重：同宗门名+同战力视为重复） */
export function saveImportedSnapshot(snapshot: SectSnapshot): { success: boolean; reason?: string } {
  const existing = getImportedSnapshots();
  const dup = existing.find((s) => s.name === snapshot.name && s.power === snapshot.power);
  if (dup) return { success: false, reason: "该宗门快照已存在" };
  const updated = [...existing, snapshot];
  localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(updated));
  return { success: true };
}

/** 删除某个导入的快照 */
export function removeImportedSnapshot(index: number): void {
  const existing = getImportedSnapshots();
  existing.splice(index, 1);
  localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(existing));
}

// ── 游商店铺 ──

export interface ShopItem {
  id: string;
  name: string;
  icon: string;
  price: number;
  /** 购买后存入的仓库key */
  targetKey: string;
  /** 目标ID（装备id/材料名等） */
  targetId: string;
  description: string;
  /** 每日限购数量，0=不限 */
  dailyLimit: number;
}

export const SHOP_ITEMS: ShopItem[] = [
  // ── 基础装备 ──
  { id: "shop_weapon_1", name: "木剑", icon: "🗡️", price: 50, targetKey: "game_equip_inventory", targetId: "weapon_1", description: "基础武器，+10战力", dailyLimit: 0 },
  { id: "shop_armor_1", name: "布甲", icon: "🛡️", price: 40, targetKey: "game_equip_inventory", targetId: "armor_1", description: "基础防具，+8战力", dailyLimit: 0 },
  { id: "shop_acc_1", name: "木灵佩", icon: "💍", price: 30, targetKey: "game_equip_inventory", targetId: "accessory_1", description: "基础饰品，+5战力+2灵石收益", dailyLimit: 0 },
  // ── 材料 ──
  { id: "shop_ore", name: "矿石", icon: "⛏️", price: 10, targetKey: "game_material_ore", targetId: "ore", description: "炼器基础材料", dailyLimit: 10 },
  { id: "shop_herb", name: "灵草", icon: "🌿", price: 8, targetKey: "game_material_herb", targetId: "herb", description: "炼丹基础材料", dailyLimit: 10 },
  { id: "shop_iron", name: "铁锭", icon: "⚙️", price: 25, targetKey: "game_material_iron", targetId: "iron", description: "中级炼器材料", dailyLimit: 5 },
  // ── 丹药 ──
  { id: "shop_pill", name: "培元丹", icon: "💊", price: 60, targetKey: "game_material_pill", targetId: "pill", description: "增强体质，永久战力+3", dailyLimit: 3 },
  // ── 古籍 ──
  { id: "shop_book", name: "残卷", icon: "📜", price: 100, targetKey: "game_ancient_book", targetId: "book", description: "解锁技能树节点所需", dailyLimit: 2 },
];

/** 商店限购计数器key */
function shopLimitKey(itemId: string): string {
  return `game_shop_limit_${itemId}_${new Date().toISOString().slice(0, 10)}`;
}

/** 检查是否可购买（含限购） */
export function canBuyShopItem(item: ShopItem): boolean {
  if (item.dailyLimit <= 0) return true;
  const raw = localStorage.getItem(shopLimitKey(item.id));
  const count = raw ? parseInt(raw, 10) : 0;
  return count < item.dailyLimit;
}

/** 执行购买 */
export function buyShopItem(item: ShopItem, playerStones: number): { success: boolean; msg: string } {
  if (playerStones < item.price) return { success: false, msg: `灵石不足！需要${item.price}💎` };
  if (!canBuyShopItem(item)) return { success: false, msg: "今日已买完" };

  // 记录限购
  if (item.dailyLimit > 0) {
    const key = shopLimitKey(item.id);
    const raw = localStorage.getItem(key);
    const count = raw ? parseInt(raw, 10) : 0;
    localStorage.setItem(key, String(count + 1));
  }

  // 存入对应仓库
  if (item.targetKey === "game_equip_inventory") {
    const raw = localStorage.getItem(item.targetKey);
    const inv: string[] = raw ? JSON.parse(raw) : [];
    inv.push(item.targetId);
    localStorage.setItem(item.targetKey, JSON.stringify(inv));
  } else if (item.targetKey === "game_material_ore") {
    const s = JSON.parse(localStorage.getItem("game_sect_state") || "{}");
    if (!s.materials) s.materials = {};
    s.materials.ore = (s.materials.ore || 0) + 1;
    localStorage.setItem("game_sect_state", JSON.stringify(s));
  } else if (item.targetKey === "game_material_herb") {
    const s = JSON.parse(localStorage.getItem("game_sect_state") || "{}");
    if (!s.materials) s.materials = {};
    s.materials.herb = (s.materials.herb || 0) + 1;
    localStorage.setItem("game_sect_state", JSON.stringify(s));
  } else if (item.targetKey === "game_material_iron") {
    const s = JSON.parse(localStorage.getItem("game_sect_state") || "{}");
    if (!s.materials) s.materials = {};
    s.materials.iron = (s.materials.iron || 0) + 1;
    localStorage.setItem("game_sect_state", JSON.stringify(s));
  } else if (item.targetKey === "game_material_pill") {
    const s = JSON.parse(localStorage.getItem("game_sect_state") || "{}");
    if (!s.materials) s.materials = {};
    s.materials.pill = (s.materials.pill || 0) + 1;
    localStorage.setItem("game_sect_state", JSON.stringify(s));
  } else if (item.targetKey === "game_ancient_book") {
    const s = JSON.parse(localStorage.getItem("game_sect_state") || "{}");
    s.ancientBooks = (s.ancientBooks || 0) + 1;
    localStorage.setItem("game_sect_state", JSON.stringify(s));
  }

  return { success: true, msg: `✅ 购入${item.icon}${item.name}` };
}
