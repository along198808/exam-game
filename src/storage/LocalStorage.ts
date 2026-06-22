// ── LocalStorage implementation for Phase 1 ──
// In Phase 2, create CloudStorage.ts that also implements IStorage

import type { IStorage } from "./IStorage";
import type { DailyStats, PlayerProfile, LeaderboardEntry, PlayerProgress, WrongQuestionEntry, DailyCultivation, Playthrough, AscensionSnapshot, InheritedItems, SectState, AchievementEntry, AchievementCheckState, Disciple, Territory, TideState, MasteryData, DisciplePersonality, AptitudeElement, DiscipleSpecialty, PlacedBuilding } from "../data/types";
import { ASCENSION_RULES, createDefaultSect, ACHIEVEMENTS, generateTerritories, getTideState, createDefaultMastery, EXPEDITION_CONSTANTS, computeAutoYield } from "../data/types";

const KEYS = {
  PROFILE: "game_profile",
  PROGRESS: "game_progress",
  DAILY_PREFIX: "game_daily_",
  LEADERBOARD: "game_leaderboard",
  WRONG_QUESTIONS: "game_wrong_questions",
  CULTIVATION_PREFIX: "game_cult_",
  PLAYTHROUGH: "game_playthrough",
  ASCENSION_SNAPSHOT: "game_ascension_snapshot",
  SECT: "game_sect",
  ACHIEVEMENTS: "game_achievements",
  CUMULATIVE: "game_cumulative",
  DISCIPLES: "game_disciples",
  TERRITORIES: "game_territories",
  GAME_DAY: "game_day",
  MASTERY: "game_mastery",
  RECRUIT_COUNT: "game_recruit_count",
};

function getOrSet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function set(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export class LocalStorageImpl implements IStorage {
  // ── Profile ──
  getProfile(): PlayerProfile | null {
    return getOrSet<PlayerProfile | null>(KEYS.PROFILE, null);
  }

  saveProfile(profile: PlayerProfile): void {
    set(KEYS.PROFILE, profile);
  }

  // ── Daily Stats ──
  getDailyStats(date: string): DailyStats | null {
    return getOrSet<DailyStats | null>(KEYS.DAILY_PREFIX + date, null);
  }

  saveDailyStats(stats: DailyStats): void {
    set(KEYS.DAILY_PREFIX + stats.date, stats);
  }

  getRecentDailyStats(days: number): DailyStats[] {
    const result: DailyStats[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().slice(0, 10);
      const stats = this.getDailyStats(dateStr);
      if (stats) result.push(stats);
    }
    return result;
  }

  // ── Progress ──
  getProgress(): PlayerProgress | null {
    return getOrSet<PlayerProgress | null>(KEYS.PROGRESS, null);
  }

  saveProgress(progress: PlayerProgress): void {
    set(KEYS.PROGRESS, progress);
  }

  // ── Local Leaderboard (just your own history) ──
  getLeaderboard(): LeaderboardEntry[] {
    return getOrSet<LeaderboardEntry[]>(KEYS.LEADERBOARD, []);
  }

  submitLeaderboardEntry(entry: Omit<LeaderboardEntry, "rank">): void {
    const board = this.getLeaderboard();
    const updated: LeaderboardEntry = { ...entry, rank: 0 };
    board.push(updated);
    // Sort by daily questions desc, assign ranks
    board.sort((a, b) => b.dailyQuestions - a.dailyQuestions);
    board.forEach((e, i) => (e.rank = i + 1));
    // Keep only last 30 days of entries
    const trimmed = board.slice(0, 100);
    set(KEYS.LEADERBOARD, trimmed);
  }

  // ── Wrong Questions ──
  getWrongQuestions(): WrongQuestionEntry[] {
    return getOrSet<WrongQuestionEntry[]>(KEYS.WRONG_QUESTIONS, []);
  }

  saveWrongQuestion(entry: WrongQuestionEntry): void {
    const list = this.getWrongQuestions();
    const existing = list.findIndex((e) => e.questionId === entry.questionId);
    if (existing >= 0) {
      // Update existing: increment review count, update date
      list[existing] = { ...list[existing], ...entry, reviewCount: list[existing].reviewCount + 1 };
    } else {
      list.push(entry);
    }
    set(KEYS.WRONG_QUESTIONS, list);
  }

  removeWrongQuestion(questionId: string): void {
    const list = this.getWrongQuestions().filter((e) => e.questionId !== questionId);
    set(KEYS.WRONG_QUESTIONS, list);
  }

  clearReviewedWrongQuestions(): void {
    const list = this.getWrongQuestions().filter((e) => !e.reviewed);
    set(KEYS.WRONG_QUESTIONS, list);
  }

  // ── Daily Cultivation (base sign-in) ──
  getDailyCultivation(date: string): DailyCultivation | null {
    return getOrSet<DailyCultivation | null>(KEYS.CULTIVATION_PREFIX + date, null);
  }

  saveDailyCultivation(cult: DailyCultivation): void {
    set(KEYS.CULTIVATION_PREFIX + cult.date, cult);
  }

  // ── Playthrough / Ascension (data layer stubs; full UI later) ──

  getCurrentPlaythrough(): Playthrough {
    const pt = getOrSet<Playthrough | null>(KEYS.PLAYTHROUGH, null);
    if (pt) return pt;
    // Default: week 1, new game
    const defaultPt: Playthrough = {
      id: `run_${new Date().toISOString().slice(0, 10).replace(/-/g, "")}_001`,
      playNumber: 1,
      startDate: new Date().toISOString().slice(0, 10),
      ascended: false,
    };
    set(KEYS.PLAYTHROUGH, defaultPt);
    return defaultPt;
  }

  savePlaythrough(pt: Playthrough): void {
    set(KEYS.PLAYTHROUGH, pt);
  }

  ascendToNextPlaythrough(
    rawSnapshot: Omit<AscensionSnapshot, "inheritedSectLevel" | "inheritedSpiritStones" | "inheritedBuildingLevels">,
    eliteDisciples: string[],
    keptBuildingId: string | null,
  ): { snapshot: AscensionSnapshot; inherited: InheritedItems } {
    // Compute inherited values per ASCENSION_RULES
    const inheritedSectLevel = Math.floor(rawSnapshot.maxSectLevel * ASCENSION_RULES.SECT_LEVEL_RATIO);
    const inheritedSpiritStones = Math.min(
      Math.floor(rawSnapshot.totalSpiritStones * ASCENSION_RULES.SPIRIT_STONES_RATIO),
      ASCENSION_RULES.SPIRIT_STONES_CAP,
    );

    const inheritedBuildingLevels: Record<string, number> = {};
    for (const [buildingId, level] of Object.entries(rawSnapshot.maxBuildingLevels)) {
      if (keptBuildingId && buildingId === keptBuildingId) {
        // 2. 玩家自选保留的建筑，等级同步跟随宗门 50% 规则
        inheritedBuildingLevels[buildingId] = Math.floor(level * ASCENSION_RULES.BUILDING_LEVEL_RATIO);
      }
      // Non-kept buildings are not inherited — only the chosen one matters
    }

    const snapshot: AscensionSnapshot = {
      ...rawSnapshot,
      inheritedSectLevel,
      inheritedSpiritStones,
      inheritedBuildingLevels,
    };
    set(KEYS.ASCENSION_SNAPSHOT, snapshot);

    // Build InheritedItems
    const keptBuildingName = Object.keys(inheritedBuildingLevels)[0] || null;
    const inherited: InheritedItems = {
      playthroughId: `run_${new Date().toISOString().slice(0, 10).replace(/-/g, "")}_${String(rawSnapshot.playNumber + 1).padStart(3, "0")}`,
      sectLevel: inheritedSectLevel,
      spiritStones: inheritedSpiritStones,
      keptBuilding: keptBuildingName
        ? { id: keptBuildingName, name: keptBuildingName, level: inheritedBuildingLevels[keptBuildingName] }
        : null,
      eliteDisciples: eliteDisciples.slice(0, ASCENSION_RULES.MAX_ELITE_DISCIPLES),
      achievements: [], // filled by UI when achievements are implemented
    };

    // Create next playthrough
    const nextPt: Playthrough = {
      id: inherited.playthroughId,
      playNumber: rawSnapshot.playNumber + 1,
      startDate: new Date().toISOString().slice(0, 10),
      ascended: false,
      eliteDisciples: inherited.eliteDisciples,
      keptBuilding: keptBuildingName || undefined,
    };
    set(KEYS.PLAYTHROUGH, nextPt);

    return { snapshot, inherited };
  }

  getLastAscensionSnapshot(): AscensionSnapshot | null {
    return getOrSet<AscensionSnapshot | null>(KEYS.ASCENSION_SNAPSHOT, null);
  }

  // ── Sect / Building System ──

  getSectState(): SectState {
    const raw = getOrSet<any>(KEYS.SECT, null);
    if (!raw) return createDefaultSect();
    // ── Migration: ensure new fields exist on old data ──
    if (!raw.materials) raw.materials = { herb: 0, cinnabar: 0, pill: 0, ore: 0, iron: 0, equip: 0 };
    if (!raw.placedBuildings) raw.placedBuildings = [];
    if (!raw.buildings) raw.buildings = { library: 0, alchemyRoom: 0, trainingGround: 0 };
    // 新增建筑默认值
    if (raw.buildings && raw.buildings.questHall === undefined) raw.buildings.questHall = 0;
    if (raw.buildings && raw.buildings.vault === undefined) raw.buildings.vault = 0;
    if (raw.ancientBooks === undefined) raw.ancientBooks = 10;   // 技能树古籍
    if (!raw.officers) raw.officers = {};                         // 宗门官职
    return raw as SectState;
  }

  saveSectState(state: SectState): void {
    set(KEYS.SECT, state);
  }

  // ── Achievement System ──

  getAchievements(): AchievementEntry[] {
    return getOrSet<AchievementEntry[]>(KEYS.ACHIEVEMENTS, []);
  }

  unlockAchievement(id: string): AchievementEntry | null {
    const list = this.getAchievements();
    if (list.some((a) => a.id === id)) return null;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return null;
    const entry: AchievementEntry = {
      id,
      unlockedAt: new Date().toISOString().slice(0, 10),
      category: def.category,
    };
    list.push(entry);
    set(KEYS.ACHIEVEMENTS, list);
    return entry;
  }

  checkAchievements(state: AchievementCheckState): AchievementEntry[] {
    const list = this.getAchievements();
    const unlocked: AchievementEntry[] = [];
    for (const def of ACHIEVEMENTS) {
      if (list.some((a) => a.id === def.id)) continue;
      if (def.check(state)) {
        const entry = this.unlockAchievement(def.id);
        if (entry) unlocked.push(entry);
      }
    }
    return unlocked;
  }

  getCumulativeStats(): AchievementCheckState {
    const raw = getOrSet<any>(KEYS.CUMULATIVE, null);
    if (!raw) {
      return {
        totalAnswered: 0, totalCorrect: 0, maxComboEver: 0,
        realmName: "凡人", sectLevel: 1,
        libraryLevel: 0, alchemyLevel: 0, trainingLevel: 0,
        totalStonesEarned: 0, totalDaysActive: 0,
        dailyExpeditions: 0, lastExpeditionDate: null,
        daoHeart: 0, runeProgress: 0,
        firstClearedQuestions: [],
        stamina: EXPEDITION_CONSTANTS.BASE_DAILY_STAMINA,
        maxStamina: EXPEDITION_CONSTANTS.BASE_DAILY_STAMINA,
      };
    }
    // Migration: add new fields if missing
    if (raw.dailyExpeditions === undefined) raw.dailyExpeditions = 0;
    if (raw.lastExpeditionDate === undefined) raw.lastExpeditionDate = null;
    if (raw.daoHeart === undefined) raw.daoHeart = 0;
    if (raw.runeProgress === undefined) raw.runeProgress = 0;
    if (!raw.firstClearedQuestions) raw.firstClearedQuestions = [];
    if (raw.stamina === undefined) raw.stamina = EXPEDITION_CONSTANTS.BASE_DAILY_STAMINA;
    if (raw.maxStamina === undefined) raw.maxStamina = EXPEDITION_CONSTANTS.BASE_DAILY_STAMINA;
    if (raw.examCount === undefined) raw.examCount = 0;
    if (raw.examBestAccuracy === undefined) raw.examBestAccuracy = 0;
    return raw as AchievementCheckState;
  }

  saveCumulativeStats(state: AchievementCheckState): void {
    set(KEYS.CUMULATIVE, state);
  }

  // ── Disciple System ──

  /** 旧版弟子数据填充默认值（迁移兼容层） */
  private migrateDisciple(d: any): Disciple {
    const personalities: DisciplePersonality[] = ["正直","冷静","激进","谨慎"];
    const elements: AptitudeElement[] = ["金","木","水","火","土"];
    const allSpecialties: DiscipleSpecialty[] = ["炼丹","炼器","管理","战斗"];
    return {
      id: d.id,
      name: d.name,
      rank: d.rank,
      talent: d.talent,
      personality: d.personality ?? personalities[Math.floor(Math.random() * personalities.length)],
      aptitudeElement: d.aptitudeElement ?? elements[Math.floor(Math.random() * elements.length)],
      comprehension: d.comprehension ?? Math.max(1, Math.min(100, d.talent + Math.round((Math.random() - 0.5) * 30))),
      luck: d.luck ?? Math.round(Math.random() * 99) + 1,
      specialties: d.specialties ?? (() => {
        const n = Math.random() < 0.3 ? 2 : 1;
        return [...allSpecialties].sort(() => Math.random() - 0.5).slice(0, n);
      })(),
      level: d.level,
      exp: d.exp,
      expToNext: d.expToNext,
      recruitCost: d.recruitCost,
      avatar: d.avatar,
      status: d.status ?? "idle",
      missionTimeLeft: d.missionTimeLeft,
      // ── 技能树字段 ──
      skills: d.skills ?? [],
      skillPoints: d.skillPoints ?? 0,
      equipment: d.equipment ?? {},
      trait: d.trait,
      permanentPower: d.permanentPower ?? 0,
      // ── 寻访字段 ──
      missionEndTime: d.missionEndTime,
      missionDuration: d.missionDuration,
      // ── 驻守字段 ──
      garrisonBuilding: d.garrisonBuilding,
      // ── 渡劫字段 ──
      tribulationCooldown: d.tribulationCooldown,
      // ── 特殊弟子类型 ──
      specialType: d.specialType ?? "normal",
      specialUniqueId: d.specialUniqueId,
    };
  }

  getDisciples(): Disciple[] {
    const raw = getOrSet<any[]>(KEYS.DISCIPLES, []);
    return raw.map((d) => this.migrateDisciple(d));
  }

  saveDisciples(disciples: Disciple[]): void {
    set(KEYS.DISCIPLES, disciples);
  }

  // ── Territories ──

  getTerritories(): Territory[] {
    const t = getOrSet<Territory[] | null>(KEYS.TERRITORIES, null);
    if (t) return t;
    const fresh = generateTerritories();
    set(KEYS.TERRITORIES, fresh);
    return fresh;
  }

  saveTerritories(t: Territory[]): void {
    set(KEYS.TERRITORIES, t);
  }

  // ── Territory Collection (据点收益采集) ──

  /** 获取已占领据点的待采集产出
   *  根据最后采集时间计算累计小时数 × 每小时产出 */
  getPendingTerritoryYield(territories: Territory[]): Record<string, number> {
    const cols = getOrSet<Record<string, number>>("game_territory_collect", {});
    const now = Date.now();
    const pending: Record<string, number> = {};
    for (const t of territories) {
      if (!t.conquered || !t.conqueredAt) continue;
      const lastCollected = cols[t.id] ?? t.conqueredAt;
      const elapsedHours = Math.max(0, (now - lastCollected) / 3600000);
      let total = 0;
      if (t.hourlyYield.spiritStones) total += t.hourlyYield.spiritStones * elapsedHours;
      if (t.hourlyYield.ore) total += t.hourlyYield.ore * elapsedHours;
      if (t.hourlyYield.herb) total += t.hourlyYield.herb * elapsedHours;
      pending[t.id] = Math.floor(total);
    }
    return pending;
  }

  /** 采集指定据点的所有待领取收益，返回实际获得的灵石数量 */
  collectTerritoryYield(territoryId: string, territories: Territory[]): number {
    const cols = getOrSet<Record<string, number>>("game_territory_collect", {});
    const t = territories.find((x) => x.id === territoryId);
    if (!t || !t.conquered || !t.conqueredAt) return 0;
    const lastCollected = cols[territoryId] ?? t.conqueredAt;
    const elapsedHours = Math.max(0, (Date.now() - lastCollected) / 3600000);
    let yieldTotal = 0;
    if (t.hourlyYield.spiritStones) yieldTotal += Math.floor(t.hourlyYield.spiritStones * elapsedHours);
    if (t.hourlyYield.ore) yieldTotal += Math.floor(t.hourlyYield.ore * elapsedHours);
    if (t.hourlyYield.herb) yieldTotal += Math.floor(t.hourlyYield.herb * elapsedHours);
    cols[territoryId] = Date.now();
    set("game_territory_collect", cols);

    // 如果是灵石产出，直接加到 sect 灵石上
    if (t.hourlyYield.spiritStones && yieldTotal > 0) {
      const sect = this.getSectState();
      sect.spiritStones += yieldTotal;
      this.saveSectState(sect);
    }
    // 如果是材料，加到材料库存
    if (t.hourlyYield.ore && yieldTotal > 0) {
      const sect = this.getSectState();
      sect.materials.ore += yieldTotal;
      this.saveSectState(sect);
    }
    if (t.hourlyYield.herb && yieldTotal > 0) {
      const sect = this.getSectState();
      sect.materials.herb += yieldTotal;
      this.saveSectState(sect);
    }
    return yieldTotal;
  }

  /** 采集所有已占领据点的收益 */
  collectAllTerritories(territories: Territory[]): number {
    let total = 0;
    for (const t of territories) {
      if (t.conquered) {
        total += this.collectTerritoryYield(t.id, territories);
      }
    }
    return total;
  }

  // ── Disciple Auto Yield (弟子自动挂机产出) ──

  /** 结算弟子自动挂机产出，更新 lastAutoCollect，返回本次产出 */
  collectAutoYield(): { spiritStones: number; herb: number; ancientBooks: number } {
    const sect = this.getSectState();
    const disciples = this.getDisciples();
    if (!sect.lastAutoCollect) {
      sect.lastAutoCollect = Date.now();
      this.saveSectState(sect);
      return { spiritStones: 0, herb: 0, ancientBooks: 0 };
    }
    const yield_ = computeAutoYield(disciples, sect.lastAutoCollect, sect.placedBuildings, sect.buildings.library);
    if (yield_.spiritStones > 0) sect.spiritStones += yield_.spiritStones;
    if (yield_.herb > 0) sect.materials.herb += yield_.herb;
    if (yield_.ancientBooks > 0) sect.ancientBooks += yield_.ancientBooks;
    sect.lastAutoCollect = Date.now();
    this.saveSectState(sect);
    return yield_;
  }

  // ── Tide Cycle ──

  getGameDay(): number {
    return getOrSet<number>(KEYS.GAME_DAY, 1);
  }

  /** 90天总天数上限 */
  getMaxGameDay(): number {
    return 90;
  }

  /** 是否到达终局日（第90天） */
  isEndgame(): boolean {
    return this.getGameDay() >= this.getMaxGameDay();
  }

  advanceGameDay(): void {
    const d = this.getGameDay() + 1;
    set(KEYS.GAME_DAY, Math.min(d, this.getMaxGameDay()));
  }

  getTideState(): TideState {
    const day = this.getGameDay();
    const tide = getTideState(day);
    // Apply tide effects to cultivation
    return tide;
  }

  // ── Mastery System (掌握度) ──

  getMastery(): MasteryData {
    return getOrSet<MasteryData>(KEYS.MASTERY, createDefaultMastery());
  }

  saveMastery(m: MasteryData): void {
    set(KEYS.MASTERY, m);
  }

  recordStudyAttempt(subjectId: string, correct: boolean): void {
    const m = this.getMastery();
    const entry = m[subjectId] || { correct: 0, total: 0 };
    entry.total += 1;
    if (correct) entry.correct += 1;
    m[subjectId] = entry;
    set(KEYS.MASTERY, m);
  }

  // ── Recruit Pity System ──

  getRecruitCount(): number {
    return getOrSet<number>(KEYS.RECRUIT_COUNT, 0);
  }

  incrementRecruitCount(): void {
    set(KEYS.RECRUIT_COUNT, this.getRecruitCount() + 1);
  }

  resetRecruitCount(): void {
    set(KEYS.RECRUIT_COUNT, 0);
  }
}

/** Singleton instance */
export const storage = new LocalStorageImpl();
