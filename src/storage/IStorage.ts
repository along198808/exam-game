// ── Storage abstraction layer ──
// Phase 1: LocalStorage implementation
// Phase 2: Swap to CloudStorage (Supabase) without changing game logic

import type { DailyStats, PlayerProfile, LeaderboardEntry, PlayerProgress, WrongQuestionEntry, DailyCultivation, Playthrough, AscensionSnapshot, InheritedItems, SectState, AchievementEntry, AchievementCheckState, Disciple, Territory, TideState } from "../data/types";

/** Storage interface - all data access goes through this */
export interface IStorage {
  // Player
  getProfile(): PlayerProfile | null;
  saveProfile(profile: PlayerProfile): void;

  // Stats
  getDailyStats(date: string): DailyStats | null;
  saveDailyStats(stats: DailyStats): void;
  getRecentDailyStats(days: number): DailyStats[];

  // Progress
  getProgress(): PlayerProgress | null;
  saveProgress(progress: PlayerProgress): void;

  // Wrong questions
  getWrongQuestions(): WrongQuestionEntry[];
  saveWrongQuestion(entry: WrongQuestionEntry): void;
  removeWrongQuestion(questionId: string): void;
  clearReviewedWrongQuestions(): void;

  // Daily cultivation (base sign-in tracking)
  getDailyCultivation(date: string): DailyCultivation | null;
  saveDailyCultivation(cult: DailyCultivation): void;

  // Leaderboard (Phase 1: local only, Phase 2: cloud sync)
  getLeaderboard(): LeaderboardEntry[];
  submitLeaderboardEntry(entry: Omit<LeaderboardEntry, "rank">): void;

  // ── Playthrough / Ascension System ──
  // Data layer ready; UI to be implemented later.

  /** Get current playthrough info. Creates a default week-1 run if none exists. */
  getCurrentPlaythrough(): Playthrough;

  /** Save playthrough (e.g. mark ascended, pick elite disciples). */
  savePlaythrough(pt: Playthrough): void;

  /**
   * Record an ascension snapshot and create the next playthrough.
   * This is the "ascend" action — it freezes current progress, computes
   * inherited items per ASCENSION_RULES, and resets to a new week.
   * UI will call this when the player chooses to ascend.
   */
  ascendToNextPlaythrough(
    snapshot: Omit<AscensionSnapshot, "inheritedSectLevel" | "inheritedSpiritStones" | "inheritedBuildingLevels">,
    eliteDisciples: string[],
    keptBuildingId: string | null,
  ): { snapshot: AscensionSnapshot; inherited: InheritedItems };

  /** Get the ascension snapshot for the previous playthrough (for display). */
  getLastAscensionSnapshot(): AscensionSnapshot | null;

  // ── Sect / Building System ──

  /** Get current sect state. Creates default if none exists. */
  getSectState(): SectState;

  /** Save sect state (spirit stones, building levels). */
  saveSectState(state: SectState): void;

  // ── Achievement System ──

  /** Get all unlocked achievements. */
  getAchievements(): AchievementEntry[];

  /** Unlock a new achievement. No-op if already unlocked. */
  unlockAchievement(id: string): AchievementEntry | null;

  /** Check all achievements against current state. Returns newly unlocked ones. */
  checkAchievements(state: AchievementCheckState): AchievementEntry[];

  /** Get cumulative progress state (total correct, etc.) */
  getCumulativeStats(): AchievementCheckState;
  saveCumulativeStats(state: AchievementCheckState): void;

  // ── Disciple System ──

  getDisciples(): Disciple[];
  saveDisciples(disciples: Disciple[]): void;

  // ── Recruit Pity System ──

  /** 全局招募累计次数（跨周目，轮回不清零） */
  getRecruitCount(): number;
  /** 招募一次 +1 */
  incrementRecruitCount(): void;
  /** 保底触发后计数归零 */
  resetRecruitCount(): void;

  // ── Territories ──

  getTerritories(): Territory[];
  saveTerritories(t: Territory[]): void;

  // ── Tide Cycle ──

  getGameDay(): number;
  advanceGameDay(): void;
  getTideState(): TideState;
}
