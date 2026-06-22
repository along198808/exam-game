import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { storage } from "../storage/LocalStorage";
import {
  calculateSectPower, canConquerTerritory, getTideState,
  EXPEDITION_CONSTANTS, getRealm, generateTerritories,
  generateWorldEvents, getWorldEvents, saveWorldEvents, type WorldEvent,
  generateAIFactions, getAIFactions, saveAIFactions, resolveAIAttacks,
  pushSelfNews, generateSelfNews, getDisciplePower,
  getTowerProgress,
} from "../data/types";
import type { Territory, Question, Disciple, WorldEvent, AIFaction } from "../data/types";
import { findSumuqin, isSwordBuffActive, activateSwordBuff, SUMUQIN_UNIQUE_ID, ZONE_IDS, getRealm, type ZoneId } from "../data/types";
import { getQuestionById, getRandomQuestions } from "../data/questions";
import BattleReport from "../components/BattleReport";
import BattleTeamModal from "../components/BattleTeamModal";
import ErrorBoundary from "../components/ErrorBoundary";
import TowerModal from "../components/TowerModal";
import DebateModal from "../components/DebateModal";
import AIFactionModal from "../components/AIFactionModal";
import NewsFeed from "../components/NewsFeed";
import BattleCodeModal from "../components/BattleCodeModal";
import ExamModal from "../components/ExamModal";
import ShopModal from "../components/ShopModal";

/** Deterministic jitter for territory positions (hash of id -> offset) */
function idHash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = ((h << 5) - h) + id.charCodeAt(i);
  return Math.abs(h);
}

/** 从错题池拉取3道题目，不够则用随机题补足 */
function getExpeditionQuestions(): Question[] {
  const wrongEntries = storage.getWrongQuestions();
  const wrongIds = new Set<string>();
  const wrongQuestions: Question[] = [];

  for (const entry of wrongEntries) {
    if (wrongIds.has(entry.questionId)) continue;
    const q = getQuestionById(entry.questionId);
    if (q) { wrongQuestions.push(q); wrongIds.add(entry.questionId); }
  }

  if (wrongQuestions.length >= EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION) {
    // Shuffle and take 3
    const shuffled = wrongQuestions.sort(() => Math.random() - 0.5);
    return shuffled.slice(0, EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION);
  }

  // Not enough wrong questions, supplement with random
  const supplement = getRandomQuestions(
    EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION - wrongQuestions.length
  );
  return [...wrongQuestions, ...supplement];
}

/** Quiz question mode */
type QuizMode = "expedition" | "study";
/** 探索速度 */
type ExpeditionSpeed = "quick" | "deep" | "idle"; // quick=3题×1.5, deep=5题×2, idle=挂机×1

/** 秘境探险事件剧本 */
const EXPEDITION_EVENTS = [
  { flavor: "你的弟子在一片废墟中发现了一块刻满法规的石碑。碑文残缺，但依稀可辨条文内容……", correct: "✅ 弟子领悟'上古法规'，全体挂机效率+5%（24h）", wrong: "❌ 弟子受石碑反噬，需回宗调息" },
  { flavor: "一头'凭证妖兽'挡在路口。它咆哮着：'想过去？先接我一招！'", correct: "✅ 击败妖兽，获得灵矿石×10", wrong: "❌ 被妖兽击退，材料丢失30%" },
  { flavor: "前方有一座古桥，桥头有仙人留下的考题。唯有答对才能通过。", correct: "✅ 仙人认可，获得稀有材料", wrong: "❌ 仙人不悦，桥头狂风大作" },
  { flavor: "密林深处发现一处灵泉。泉水旁的石壁上刻着一道考题。", correct: "✅ 破解机关，灵泉涌出灵石", wrong: "❌ 触发陷阱，泉水干涸" },
  { flavor: "一位游方老者拦住去路：'年轻人，老朽有一题相问，答对赠你一场造化。'", correct: "✅ 老者点头赞许，赠予丹药", wrong: "❌ 老者摇头离去" },
  { flavor: "洞窟深处，一尊上古机关兽缓缓启动。胸口的铭文闪烁不止。", correct: "✅ 破解铭文，机关兽让路", wrong: "❌ 机关兽喷出迷雾" },
];

interface QuizState {
  active: boolean;
  mode: QuizMode;
  speed: ExpeditionSpeed;
  questions: Question[];
  /** 探索队员ID列表 */
  teamIds: string[];
  step: number;
  correctCount: number;
  finished: boolean;
  allCorrect: boolean;
  rewards: { stones: number; exp: number; ore?: number; herb?: number };
  selected: string[];
  submitted: boolean;
  wrongAttempted: boolean;
  firstClearIds: string[];
}

const emptyQuiz: QuizState = {
  active: false, mode: "expedition", speed: "quick",
  questions: [], teamIds: [],
  step: 0, correctCount: 0, finished: false, allCorrect: true,
  rewards: { stones: 0, exp: 0, ore: 0, herb: 0 },
  selected: [], submitted: false, wrongAttempted: false,
  firstClearIds: [],
};

export default function WorldMapPage() {
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const [bgLoaded, setBgLoaded] = useState(false);
  const [showBgMap, setShowBgMap] = useState(true); // 底图背景切换
  const [territories, setTerritories] = useState<Territory[]>([]);

  // 预加载底图
  useEffect(() => {
    const img = new Image();
    img.onload = () => { bgImgRef.current = img; setBgLoaded(true); };
    img.src = "/textures/worldmap_bg2.jpg";
  }, []);
  const [sect, setSect] = useState(() => storage.getSectState());
  const [disciples] = useState(() => storage.getDisciples());
  const [message, setMessage] = useState("");
  const [selectedTerritory, setSelectedTerritory] = useState<Territory | null>(null);
  const [canAffordExp, setCanAffordExp] = useState(false);
  const [quiz, setQuiz] = useState<QuizState>({ ...emptyQuiz });
  const [battleTerritory, setBattleTerritory] = useState<Territory | null>(null);
  const [battleTarget, setBattleTarget] = useState<{territory: Territory} | null>(null);

  useEffect(() => {
    const stored = storage.getTerritories();
    // 🆕 检查据点名是否过期（如"金鳌岛"→"六扇门"），过期则重置
    const freshNames = generateTerritories().map(t => t.name);
    const isStale = stored.length !== freshNames.length ||
      stored.some((t, i) => t.name !== freshNames[i]);
    if (isStale) {
      localStorage.removeItem("game_territories");
      localStorage.removeItem("game_territory_collect");
    }
    setTerritories(isStale ? storage.getTerritories() : stored);
  }, []);

  /** 检查据点是否已解锁：需同时满足天数 + 前一个据点已攻占（线性推进路线） */
  const isTerritoryUnlocked = (t: Territory, gameDay: number, territories: Territory[]) => {
    // 天数门槛
    if (gameDay < t.unlockCondition) return false;
    // 连锁门槛：需要前一个据点已被攻占（territory_N 需要 territory_{N-1} 已占领）
    const idNum = parseInt(t.id.replace('territory_', ''));
    if (idNum <= 1) return true;
    const prev = territories.find(x => x.id === `territory_${idNum - 1}`);
    return prev ? prev.conquered : true;
  };

  const sectPower = calculateSectPower(sect.level, disciples);

  // ── Daily expedition reset ──
  const getExpeditionCumulative = useCallback(() => {
    const cum = storage.getCumulativeStats();
    const today = new Date().toISOString().slice(0, 10);
    if (cum.lastExpeditionDate !== today) {
      cum.dailyExpeditions = 0;
      cum.lastExpeditionDate = today;
      storage.saveCumulativeStats(cum);
    }
    return cum;
  }, []);

  useEffect(() => {
    const cum = getExpeditionCumulative();
    const remaining = EXPEDITION_CONSTANTS.DAILY_LIMIT - cum.dailyExpeditions;
    const affordable = sect.spiritStones >= EXPEDITION_CONSTANTS.COST;
    setCanAffordExp(remaining > 0 && affordable);
  }, [sect.spiritStones, getExpeditionCumulative]);

  // ── Conquer ──
  const conquer = useCallback((t: Territory) => {
    // 检查是否有可出战的弟子
    const battleReady = disciples.filter(d => d.status === "idle" && !d.garrisonBuilding);
    if (battleReady.length < 3) {
      setMessage(`至少需要 3 名闲置弟子才能出战，当前只有 ${battleReady.length} 人`);
      setTimeout(() => setMessage(""), 2500);
      return;
    }
    setBattleTarget({ territory: t });
    setSelectedTerritory(null);
  }, [disciples]);

  // 战斗结束回调 — 实际占领
  const finishBattle = useCallback(() => {
    if (!battleTerritory) return;
    const now = Date.now();
    const updated = territories.map((ter) =>
      ter.id === battleTerritory.id ? { ...ter, conquered: true, conqueredAt: now } : ter
    );
    setTerritories(updated);
    storage.saveTerritories(updated);
    // 🆕 精英据点击败额外奖励
    if (battleTerritory.elite) {
      const s = storage.getSectState();
      s.ancientBooks += 2;
      s.spiritStones += 30;
      if (Math.random() < 0.5) s.materials.pill = (s.materials.pill || 0) + 1;
      storage.saveSectState(s);
    }
    // 检测全据点占领 → 全局buff
    const allConquered = updated.every(t => t.conquered);
    if (allConquered) {
      localStorage.setItem("game_all_territory_buff", "true");
    }
    // 触发据点攻占传闻
    pushSelfNews(generateSelfNews("据点", storage.getGameDay(), { territory: battleTerritory.name }));
    setBattleTerritory(null);
    setSelectedTerritory(null);
  }, [battleTerritory, territories]);

  // ── BattleTeamModal 回调 ──
  const handleTerritoryVictory = useCallback((_survivorIds: string[], _result: import("../data/calcCombatStats").BattleResult) => {
    if (!battleTarget) return;
    // 标记据点占领
    const now = Date.now();
    const updated = territories.map((ter) =>
      ter.id === battleTarget.territory.id ? { ...ter, conquered: true, conqueredAt: now } : ter
    );
    setTerritories(updated);
    storage.saveTerritories(updated);
    // 精英据点额外奖励
    if (battleTarget.territory.elite) {
      const s = storage.getSectState();
      s.ancientBooks += 2;
      s.spiritStones += 30;
      if (Math.random() < 0.5) s.materials.pill = (s.materials.pill || 0) + 1;
      storage.saveSectState(s);
    }
    // 全据点占领全局buff
    if (updated.every(t => t.conquered)) {
      localStorage.setItem("game_all_territory_buff", "true");
    }
    // 触发传闻
    pushSelfNews(generateSelfNews("据点", storage.getGameDay(), { territory: battleTarget.territory.name }));
    setMessage(`🎉 攻占 ${battleTarget.territory.name} 成功！`);
    setTimeout(() => setMessage(""), 2000);
    setBattleTarget(null);
    setSelectedTerritory(null);
  }, [battleTarget, territories]);

  const handleTerritoryDefeat = useCallback((_participantIds: string[], _result: import("../data/calcCombatStats").BattleResult) => {
    setMessage(`💀 攻占 ${battleTarget?.territory.name} 失败，非天骄弟子冷却 5 分钟`);
    setTimeout(() => setMessage(""), 3000);
    setBattleTarget(null);
    // 保持据点选中以便再战
  }, [battleTarget]);

  // ── Collect yield ──
  const [showExpeditionSetup, setShowExpeditionSetup] = useState(false);
  const [expeditionSpeed, setExpeditionSpeed] = useState<ExpeditionSpeed>("quick");
  const [expeditionTeam, setExpeditionTeam] = useState<string[]>([]);
  const expeditionDisciples = disciples.filter((d) => d.rank !== "outer" || d.status === "idle");
  // ── World events ──
  const [worldEvents, setWorldEvents] = useState<WorldEvent[]>(() => {
    const existing = getWorldEvents();
    if (existing.length > 0) return existing;
    const fresh = generateWorldEvents(storage.getGameDay());
    saveWorldEvents(fresh);
    return fresh;
  });
  const [eventMsg, setEventMsg] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<WorldEvent | null>(null);
  const [worldBattleEvent, setWorldBattleEvent] = useState<WorldEvent | null>(null);
  const collectYield = useCallback((territoryId: string) => {
    const amount = storage.collectTerritoryYield(territoryId, territories);
    if (amount > 0) {
      setSect((prev) => ({ ...prev }));
      setMessage(`💰 采集 ${amount} 资源`);
      setTimeout(() => setMessage(""), 2000);
    } else {
      setMessage("暂无待采集收益");
      setTimeout(() => setMessage(""), 2000);
    }
  }, [territories]);

  // ── Assign garrison ──
  const assignGarrison = useCallback((territoryId: string, discipleId: string) => {
    const updated = territories.map((t) =>
      t.id === territoryId ? { ...t, garrisonDiscipleId: discipleId } : t
    );
    setTerritories(updated);
    storage.saveTerritories(updated);
    // 同步到弟子数据
    const ds = storage.getDisciples();
    const t = updated.find((x) => x.id === territoryId);
    storage.saveDisciples(ds.map((d: any) =>
      d.id === discipleId ? { ...d, garrisonBuilding: t ? `territory_${t.id}` : undefined } : d
    ));
    setMessage("✅ 已指派弟子驻守");
    setTimeout(() => setMessage(""), 2000);
  }, [territories]);

  const removeGarrison = useCallback((territoryId: string) => {
    const old = territories.find((t) => t.id === territoryId);
    const discipleId = old?.garrisonDiscipleId;
    const updated = territories.map((t) =>
      t.id === territoryId ? { ...t, garrisonDiscipleId: undefined } : t
    );
    setTerritories(updated);
    storage.saveTerritories(updated);
    // 清除弟子驻守标记
    if (discipleId) {
      const ds = storage.getDisciples();
      storage.saveDisciples(ds.map((d: any) =>
        d.id === discipleId ? { ...d, garrisonBuilding: undefined } : d
      ));
    }
    setMessage("🔄 弟子已撤离");
    setTimeout(() => setMessage(""), 2000);
  }, [territories]);

  // 据点派驻选人状态
  const [showTerritoryPicker, setShowTerritoryPicker] = useState<string | null>(null);
  const [showTower, setShowTower] = useState(false);
  const [selectedZone, setSelectedZone] = useState<string>("中州");
  const [zoneFirstVisit, setZoneFirstVisit] = useState<Record<string, boolean>>(() => {
    const saved = localStorage.getItem("game_zone_visited");
    return saved ? JSON.parse(saved) : { 中州: true };
  });
  const [showDebate, setShowDebate] = useState(false);
  const [showAIFactions, setShowAIFactions] = useState(false);
  const [showNews, setShowNews] = useState(false);
  const [showBattleCode, setShowBattleCode] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [showExam, setShowExam] = useState(false);
  const [showEvents] = useState(true); // 世界事件始终展开
  const [aiMsg, setAiMsg] = useState("");
  // ── AI Factions ──
  const [aiFactions] = useState<AIFaction[]>(() => {
    const existing = getAIFactions();
    if (existing.length > 0) {
      const gameDay = storage.getGameDay();
      const result = resolveAIAttacks(existing, storage.getTerritories(), gameDay);
      if (result.attacked.length > 0) saveAIFactions(result.updatedFactions);
      return result.updatedFactions;
    }
    const fresh = generateAIFactions(storage.getGameDay());
    saveAIFactions(fresh);
    return fresh;
  });

  // ── Start expedition (resource challenge) ──
  const startExpedition = useCallback(() => {
    const cum = getExpeditionCumulative();
    const remaining = EXPEDITION_CONSTANTS.DAILY_LIMIT - cum.dailyExpeditions;
    if (remaining <= 0) {
      setMessage("⚠️ 今日资源挑战次数已用完！");
      setTimeout(() => setMessage(""), 3000);
      return;
    }
    // 显示队伍/速度选择界面
    sessionStorage.setItem("world_scrollY", String(window.scrollY));
    setShowExpeditionSetup(true);
    setExpeditionSpeed("quick");
    // 默认选内门以上弟子
    const available = disciples.filter((d) => d.rank !== "outer" && d.status === "idle");
    const defaultTeam = available.slice(0, Math.min(3, available.length));
    setExpeditionTeam(defaultTeam.map((d) => d.id));
  }, [sect, getExpeditionCumulative, disciples]);

  /** 实际开始秘境（setup确认后） */
  const launchExpedition = useCallback(() => {
    // 保存滚动位置
    sessionStorage.setItem("world_scrollY", String(window.scrollY));
    setShowExpeditionSetup(false);
    const cum = getExpeditionCumulative();
    cum.dailyExpeditions += 1;
    storage.saveCumulativeStats(cum);

    if (expeditionSpeed === "idle") {
      // 挂机模式：不答题，自动结算（×1倍率，固定材料）
      const baseMat = 3;
      const s = storage.getSectState();
      s.spiritStones += 10;
      s.materials.ore += baseMat;
      s.materials.herb += baseMat;
      storage.saveSectState(s);
      setMessage("⏳ 挂机探索完成！获得灵石+10 矿石+3 灵草+3");
      setTimeout(() => setMessage(""), 3000);
      return;
    }

    const qCount = expeditionSpeed === "deep" ? 5 : 3;
    const pool = getExpeditionQuestions();
    const questions = pool.slice(0, Math.min(qCount, pool.length));
    setQuiz({
      active: true, mode: "expedition", speed: expeditionSpeed,
      questions, teamIds: expeditionTeam,
      step: 0, correctCount: 0, finished: false, allCorrect: true,
      rewards: { stones: 0, exp: 0 },
      selected: [], submitted: false, wrongAttempted: false,
      firstClearIds: [],
    });
  }, [expeditionSpeed, expeditionTeam, getExpeditionCumulative]);

  // ── Start study mode (静心研习) ──
  const startStudy = useCallback(() => {
    sessionStorage.setItem("world_scrollY", String(window.scrollY));
    const questions = getExpeditionQuestions();
    setQuiz({
      active: true, mode: "study", questions,
      step: 0, correctCount: 0, finished: false, allCorrect: true,
      rewards: { stones: 0, exp: 0 },
      selected: [], submitted: false, wrongAttempted: false,
      firstClearIds: [],
    });
  }, []);

  // ── Quiz answer handler (shared by expedition + study) ──
  const handleQuizSelect = useCallback((letter: string) => {
    setQuiz((q) => {
      if (q.submitted || q.finished) return q;
      const current = q.questions[q.step];
      if (!current) return q;
      if (current.type === "single" || current.type === "judge") {
        return { ...q, selected: [letter] };
      }
      return {
        ...q,
        selected: q.selected.includes(letter)
          ? q.selected.filter((l) => l !== letter)
          : [...q.selected, letter],
      };
    });
  }, []);

  const handleQuizSubmit = useCallback(() => {
    setQuiz((q) => {
      if (q.submitted || q.finished) return q;
      const current = q.questions[q.step];
      if (!current) return q;

      const userSel = [...q.selected].sort();
      const correctAns = [...current.correctAnswer].sort();
      const isCorrect = userSel.length === correctAns.length &&
        userSel.every((a, i) => a === correctAns[i]);

      if (!isCorrect) {
        // Wrong: show analysis, don't advance
        return { ...q, submitted: true, wrongAttempted: true };
      }

      // Correct!
      const newCorrectCount = q.correctCount + 1;
      // 连击里程碑触发传闻
      if (newCorrectCount === 10 || newCorrectCount === 30 || newCorrectCount === 50) {
        pushSelfNews(generateSelfNews("道心", storage.getGameDay()));
      }
      // Check if this is a first-clear (never wrong-attempted this round + never first-cleared before)
      const cum = storage.getCumulativeStats();
      const historicallyCleared = cum.firstClearedQuestions.includes(current.id);
      const isFirstClear = !q.wrongAttempted && !historicallyCleared;
      const newFirstClearIds = isFirstClear
        ? [...q.firstClearIds, current.id]
        : q.firstClearIds;

      // Save persistent first-clear for expedition mode
      if (isFirstClear && q.mode === "expedition") {
        cum.firstClearedQuestions.push(current.id);
        storage.saveCumulativeStats(cum);
        // 答对→全员buff（+5%挂机效率24h）
        localStorage.setItem("game_expedition_buff", Date.now().toString());
      } else if (!isCorrect && q.mode === "expedition" && !q.wrongAttempted) {
        // 首次答错→弟子受伤标记（2小时内挂机效率-20%）
        localStorage.setItem("game_expedition_injury", (Date.now() + 2 * 3600000).toString());
      }

      const totalQ = q.speed === "deep" ? EXPEDITION_CONSTANTS.DEEP_QUESTIONS : EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION;
      const isLast = q.step >= totalQ - 1;

      if (isLast) {
        // Quiz finished — compute tiered rewards
        const fcCount = newFirstClearIds.length;
        const maxFC = totalQ;
        let multiplier = 0.2;
        if (fcCount >= maxFC) multiplier = q.speed === "deep" ? EXPEDITION_CONSTANTS.DEEP_MULTIPLIER : EXPEDITION_CONSTANTS.ALL_CORRECT_MULTIPLIER;
        else if (fcCount >= maxFC - 1) multiplier = 1.0;
        else if (fcCount >= 1) multiplier = 0.5;

        let stones = 0;
        let exp = 0;
        let materials: { ore?: number; herb?: number } = {};
        if (q.mode === "expedition") {
          const baseStones = totalQ * EXPEDITION_CONSTANTS.STONES_PER_CORRECT;
          const baseExp = totalQ * EXPEDITION_CONSTANTS.EXP_PER_CORRECT;
          stones = Math.round(baseStones * multiplier);
          exp = Math.round(baseExp * multiplier);
          // 材料掉落：首通越多材料越多
          const baseMat = fcCount * 2;
          materials = { ore: baseMat, herb: baseMat };
          // 队员机缘加成（每点机缘+1%收益）
          const luckBonus = q.teamIds.length > 0 ? (() => {
            const allD = storage.getDisciples();
            const team = allD.filter((d) => q.teamIds.includes(d.id));
            const avgLuck = team.length > 0 ? team.reduce((s, d) => s + (d.luck || 50), 0) / team.length : 50;
            return 1 + (avgLuck - 50) / 100;
          })() : 1;
          stones = Math.round(stones * luckBonus);
          exp = Math.round(exp * luckBonus);
          if (materials.ore) materials.ore = Math.round(materials.ore * luckBonus);
          if (materials.herb) materials.herb = Math.round(materials.herb * luckBonus);

          // Pay out rewards
          const s = storage.getSectState();
          s.spiritStones += stones;
          if (materials.ore) s.materials.ore += materials.ore;
          if (materials.herb) s.materials.herb += materials.herb;
          storage.saveSectState(s);
          // 探险buff：首通≥1时触发全员挂机buff 24h
          if (fcCount >= 1) localStorage.setItem("game_expedition_buff", Date.now().toString());
          // 无首通时标记弟子受伤2h
          if (fcCount === 0) localStorage.setItem("game_expedition_injury", (Date.now() + 2 * 3600000).toString());
          // 弟子经验掉落
          const progress = storage.getProgress();
          if (progress && exp > 0) {
            progress.cultivationExp += exp;
            progress.cultivationLevel = getRealm(progress.cultivationExp).name;
            // 秘境首通每题+2声望
            progress.reputation = (progress.reputation || 0) + fcCount * 2;
            storage.saveProgress(progress);
          }
          cum.totalStonesEarned += stones;
          if (progress) cum.realmName = getRealm(progress.cultivationExp).name;
          // Rune progress: +5 only if at least 2 first-clear
          if (fcCount >= 2) cum.runeProgress = Math.min(100, cum.runeProgress + 5);
          storage.saveCumulativeStats(cum);
          storage.checkAchievements(cum);
          setSect((prev) => ({ ...prev, spiritStones: prev.spiritStones + stones }));
        } else {
          // Study mode
          storage.recordStudyAttempt(current.subject, true);
          const studyCum = storage.getCumulativeStats();
          studyCum.daoHeart += EXPEDITION_CONSTANTS.DAO_HEART_PER_CORRECT;
          storage.saveCumulativeStats(studyCum);
        }

        return {
          ...q, submitted: true, finished: true,
          correctCount: newCorrectCount,
          allCorrect: fcCount === 3,
          firstClearIds: newFirstClearIds,
          rewards: { stones, exp, ...materials },
        };
      }

      // Not last: advance to next question
      return {
        ...q,
        submitted: false, selected: [], wrongAttempted: false,
        step: q.step + 1,
        correctCount: newCorrectCount,
        allCorrect: q.allCorrect,
        firstClearIds: newFirstClearIds,
        rewards: { stones: 0, exp: 0 },
      };
    });
  }, []);

  // ── Retry current question (扣体力/免费) ──
  const handleQuizRetry = useCallback(() => {
    setQuiz((q) => {
      if (!q.submitted || q.finished) return q;
      if (q.mode === "expedition") {
        const cum = storage.getCumulativeStats();
        if (cum.stamina < EXPEDITION_CONSTANTS.RETRY_STAMINA_COST) {
          setMessage("⚠️ 体力不足，无法重试，可先研读解析记忆知识点");
          setTimeout(() => setMessage(""), 3000);
          return q;
        }
        cum.stamina -= EXPEDITION_CONSTANTS.RETRY_STAMINA_COST;
        storage.saveCumulativeStats(cum);
      }
      return { ...q, submitted: false, selected: [] };
    });
  }, []);

  const closeQuiz = useCallback(() => {
    setQuiz({ ...emptyQuiz });
    // 恢复滚动位置（12:50 bugfix：模态框关闭后页面回顶部）
    requestAnimationFrame(() => window.scrollTo(0, parseInt(sessionStorage.getItem("world_scrollY") || "0")));
  }, []);

  // ── Canvas map drawing + redraw on resize ──
  useEffect(() => {
    const drawMap = () => {
    const canvas = canvasRef.current;
    if (!canvas || territories.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    // 计算 Canvas 尺寸：基于父容器宽度和地图比例，精确匹配底图
    const parentW = canvas.parentElement?.getBoundingClientRect().width || 600;
    const maxContainerH = window.innerHeight * 0.78; // 不超过 78vh
    const computedH = Math.min(parentW * (834 / 784), maxContainerH);
    canvas.style.height = computedH + "px";
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);
    const W = rect.width;
    const H = rect.height;

    // 坐标整体下移10% + 右移7% (底部收窄避免文字溢出)
    const TERRITORY_POSITIONS: [number, number][] = [
      [0.14,0.20],[0.25,0.13],[0.40,0.21],[0.55,0.09],[0.69,0.22],[0.84,0.19],
      [0.09,0.38],[0.27,0.32],[0.41,0.35],[0.55,0.33],[0.70,0.36],[0.85,0.33],
      [0.13,0.48],[0.26,0.47],[0.40,0.50],[0.53,0.48],[0.68,0.51],[0.96,0.54],
      [0.13,0.62],[0.26,0.66],[0.40,0.64],[0.53,0.62],[0.68,0.65],[0.84,0.63],
      [0.09,0.76],[0.27,0.85],[0.55,1.00],[0.55,0.81],[0.70,0.79],[0.90,0.78],
    ];

    const posMap = territories.map((t, idx) => {
      const [pctX, pctY] = idx < TERRITORY_POSITIONS.length
        ? TERRITORY_POSITIONS[idx]
        : [0.5, 0.5]; // 兜底
      const seed = idHash(t.id);
      const jitterX = ((seed % 5) - 2) * 0.004;
      const jitterY = ((seed >> 3) % 5 - 2) * 0.004;
      return {
        t,
        x: Math.round(W * Math.max(0.02, Math.min(0.98, pctX + jitterX))),
        y: Math.round(H * Math.max(0.02, Math.min(0.96, pctY + jitterY))),
        row: t.gridRow,
        col: t.gridCol,
      };
    });

    const tide = getTideState(storage.getGameDay());

    // 底图：直接绘制在 Canvas 上，保证永远和 Canvas 完全对齐
    if (showBgMap) {
      if (bgImgRef.current && bgLoaded) {
        // 用 cover 方式绘制：保持比例填满 Canvas
        const img = bgImgRef.current;
        const imgRatio = img.width / img.height;
        const canvasRatio = W / H;
        let sx = 0, sy = 0, sw = img.width, sh = img.height;
        if (canvasRatio > imgRatio) {
          sh = img.width / canvasRatio;
          sy = (img.height - sh) / 2;
        } else {
          sw = img.height * canvasRatio;
          sx = (img.width - sw) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
      } else {
        ctx.clearRect(0, 0, W, H);
      }
    } else {
      const bgStart = "#EDEADE";
      const bgEnd = "#D4CFC0";
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, bgStart);
      grad.addColorStop(1, bgEnd);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // 据点数间连接线（底图模式下变淡）
    ctx.strokeStyle = showBgMap ? "rgba(180,174,159,0.25)" : "rgba(200,194,179,0.35)";
    ctx.lineWidth = 0.8;
    for (let i = 0; i < posMap.length; i++) {
      for (let j = i + 1; j < posMap.length; j++) {
        const a = posMap[i], b = posMap[j];
        const dr = Math.abs(a.row - b.row);
        const dc = Math.abs(a.col - b.col);
        if (dr <= 1 && dc <= 1 && (dr + dc) > 0) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          const cpx = (a.x + b.x) / 2 + (a.row - b.row) * 8;
          const cpy = (a.y + b.y) / 2 + (a.col - b.col) * 6;
          ctx.quadraticCurveTo(cpx, cpy, b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // ── Exploration points (秘境探索点，每天随机刷新3-5个) ──
    const expoPositions = (() => {
      const positions: { x: number; y: number; label: string; icon: string }[] = [];
      const names = ["迷雾遗迹", "灵泉洞", "古战场", "封印塔", "仙灵谷", "落星潭", "风鸣谷"];
      const icons = ["🏚️", "💧", "⚔️", "🔮", "🌸", "⭐", "🌪️"];
      const todaySeed = storage.getGameDay() * 7 + 13;
      const count = 3 + (todaySeed % 3);
      for (let i = 0; i < count; i++) {
        const seed = (todaySeed * (i + 1) * 31) % 9973;
        const x = 40 + (seed % (W - 80));
        const y = 30 + ((seed * 7) % (H - 80));
        const tooClose = posMap.some((p) => Math.hypot(p.x - x, p.y - y) < 40);
        if (tooClose) continue;
        const idx = i % names.length;
        positions.push({ x, y, label: names[idx], icon: icons[idx] });
      }
      return positions;
    })();
    for (const ep of expoPositions) {
      // 呼吸脉冲：更快周期 + 更大范围
      const pulse = Math.sin(Date.now() / 500 + ep.x * 0.05) * 0.5 + 0.5;
      const glowPulse = Math.sin(Date.now() / 400 + ep.x * 0.03 + 1) * 0.3 + 0.7;

      // 外层大光晕（呼吸）
      const outerGlow = ctx.createRadialGradient(ep.x, ep.y, 4, ep.x, ep.y, 22);
      outerGlow.addColorStop(0, `rgba(255, 200, 80, ${0.3 * glowPulse})`);
      outerGlow.addColorStop(1, "rgba(255, 200, 80, 0)");
      ctx.fillStyle = outerGlow;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, 22, 0, Math.PI * 2);
      ctx.fill();

      // 脉冲外环
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, 8 + pulse * 6, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 180, 60, ${0.6 * (1 - pulse)})`;
      ctx.lineWidth = 2;
      ctx.stroke();

      // 白色底圈
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, 10, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.7 + pulse * 0.3})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 200, 80, ${0.5 + pulse * 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 图标
      ctx.font = "13px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#333";
      ctx.fillText(ep.icon, ep.x, ep.y + 0.5);

      // 标签字体变大加背景
      ctx.font = "bold 10px sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.textBaseline = "top";
      const tw = ctx.measureText(ep.label).width;
      ctx.fillRect(ep.x - tw / 2 - 3, ep.y + 14, tw + 6, 12);
      ctx.fillStyle = "#9E2B25";
      ctx.fillText(ep.label, ep.x, ep.y + 14);
    }

    // ── 宗门山门（玩家初始据点标记） ──
    const baseX = W * 0.06;
    const baseY = H * 0.20;
    ctx.beginPath();
    ctx.arc(baseX, baseY, 16, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fill();
    ctx.strokeStyle = "rgba(79,112,65,0.6)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(baseX, baseY, 12, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(79,112,65,0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // 山门文字
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    if (showBgMap) {
      const tww = ctx.measureText("🏠 清风山门").width;
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath();
      ctx.roundRect(baseX - tww/2 - 4, baseY - 30, tww + 8, 16, 3);
      ctx.fill();
    }
    ctx.fillStyle = "#4F7041";
    ctx.fillText("🏠 清风山门", baseX, baseY - 14);
    ctx.font = "9px sans-serif";
    ctx.fillStyle = "#4F7041";
    ctx.textBaseline = "top";
    ctx.fillText("初始宗门", baseX, baseY + 18);

    // ── Drawing helpers ──
    function drawTower(cx: number, cy: number, size: number, color: string) {
      // 金色塔楼: 三层底座 + 尖顶
      const s = size;
      ctx.fillStyle = color;
      // 底座
      ctx.fillRect(cx - s*0.35, cy - s*0.15, s*0.7, s*0.3);
      // 中层
      ctx.fillRect(cx - s*0.28, cy - s*0.45, s*0.56, s*0.3);
      // 顶层
      ctx.fillRect(cx - s*0.2, cy - s*0.65, s*0.4, s*0.2);
      // 尖顶
      ctx.beginPath();
      ctx.moveTo(cx - s*0.22, cy - s*0.65);
      ctx.lineTo(cx, cy - s*0.9);
      ctx.lineTo(cx + s*0.22, cy - s*0.65);
      ctx.closePath();
      ctx.fill();
    }
    function drawHouse(cx: number, cy: number, size: number, color: string) {
      // 简易房屋: 矩形+三角屋顶
      const s = size;
      ctx.fillStyle = color;
      // 屋身
      ctx.fillRect(cx - s*0.3, cy - s*0.15, s*0.6, s*0.3);
      // 屋顶
      ctx.beginPath();
      ctx.moveTo(cx - s*0.38, cy - s*0.15);
      ctx.lineTo(cx, cy - s*0.5);
      ctx.lineTo(cx + s*0.38, cy - s*0.15);
      ctx.closePath();
      ctx.fill();
    }
    function drawRing(cx: number, cy: number, radius: number, color: string, pulse: boolean) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = pulse ? 2.5 : 1.5;
      ctx.setLineDash(pulse ? [4, 4] : []);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ── Territory markers ──
    // 检测AI占领据点（简化：用localStorage标记）
    const aiOwnedTerritories = new Set<string>();
    try {
      const raw = localStorage.getItem("game_ai_conquered_territories");
      if (raw) JSON.parse(raw).forEach((id: string) => aiOwnedTerritories.add(id));
    } catch {}

    for (const p of posMap) {
      const isSelected = selectedTerritory?.id === p.t.id;
      const canTake = canConquerTerritory(sectPower, p.t.requiredPower);
      const isLocked = !isTerritoryUnlocked(p.t, storage.getGameDay(), territories);
      const isAI = aiOwnedTerritories.has(p.t.id);

      // 底图模式显示精美标记，简洁模式保持圆圈
      const useFancy = showBgMap;

      if (useFancy) {
        // ── 底图模式：塔楼/房屋 + 光环 ──
        // 终极据点（天道宫/百草园/万剑山等最后6个）用龙纹紫金塔
        const isLegendary = p.t.requiredPower >= 3000;
        const markerSize = isLegendary ? 18 : p.t.elite ? 15 : 12;

        // 终极据点：紫金神龙光环
        if (isLegendary) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, markerSize + 14, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(127,119,221,0.08)";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(p.x, p.y, markerSize + 8, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(127,119,221,0.18)";
          ctx.fill();
          drawRing(p.x, p.y, markerSize + 4, "rgba(127,119,221,0.5)", true);
        }

        // 底图模式下加白色底圈，提高可见度
        if (showBgMap) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, markerSize + 8, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255,255,255,0.55)";
          ctx.fill();
          ctx.strokeStyle = "rgba(200,200,200,0.5)";
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }

        // 光环：被占→绿环，AI占→红环，可选→淡绿，锁定→灰
        if (p.t.conquered && !isAI) {
          // 玩家占领: 绿色外发光
          ctx.beginPath();
          ctx.arc(p.x, p.y, markerSize + 4, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(79,112,65,0.15)";
          ctx.fill();
          drawRing(p.x, p.y, markerSize + 4, "rgba(79,112,65,0.5)", false);
          ctx.fillStyle = "rgba(79,112,65,0.08)";
          ctx.beginPath();
          ctx.arc(p.x, p.y, markerSize + 10, 0, Math.PI * 2);
          ctx.fill();
        }
        if (isAI) {
          // AI占领: 红色外发光
          ctx.beginPath();
          ctx.arc(p.x, p.y, markerSize + 4, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(158,43,37,0.15)";
          ctx.fill();
          drawRing(p.x, p.y, markerSize + 4, "rgba(158,43,37,0.5)", false);
          ctx.fillStyle = "rgba(158,43,37,0.06)";
          ctx.beginPath();
          ctx.arc(p.x, p.y, markerSize + 10, 0, Math.PI * 2);
          ctx.fill();
        }
        if (canTake && !isLocked && !p.t.conquered && !isAI) {
          drawRing(p.x, p.y, markerSize + 3, "rgba(79,112,65,0.35)", true);
        }

        // 标记本身：终极紫金塔 / 精英金塔 / 普通灰房
        if (isLegendary) {
          // 终极据点：紫金神龙塔
          const glow = ctx.createRadialGradient(p.x, p.y - 4, 0, p.x, p.y - 4, markerSize * 2);
          glow.addColorStop(0, "rgba(127,119,221,0.2)");
          glow.addColorStop(1, "rgba(127,119,221,0)");
          ctx.fillStyle = glow;
          ctx.fillRect(p.x - markerSize*2, p.y - markerSize*2, markerSize*4, markerSize*4);
          // 神龙塔 = 大号金塔
          drawTower(p.x, p.y, markerSize, "#7F77DD");
          drawTower(p.x, p.y, markerSize - 4, "#C8922A");
          ctx.strokeStyle = "#534AB7";
          ctx.lineWidth = 1.2;
          ctx.strokeRect(p.x - markerSize*0.35, p.y - markerSize*0.15, markerSize*0.7, markerSize*0.3);
          // 皇冠标记
          ctx.font = "12px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillText("👑", p.x, p.y - markerSize - 2);
        } else if (p.t.elite) {
          // 金色塔楼 + 发光
          const glow = ctx.createRadialGradient(p.x, p.y - 4, 0, p.x, p.y - 4, markerSize * 1.5);
          glow.addColorStop(0, "rgba(255,200,50,0.12)");
          glow.addColorStop(1, "rgba(255,200,50,0)");
          ctx.fillStyle = glow;
          ctx.fillRect(p.x - markerSize*1.5, p.y - markerSize*1.5, markerSize*3, markerSize*3);
          drawTower(p.x, p.y, markerSize, "#C8922A");
          // 勾边
          ctx.strokeStyle = "#A07A20";
          ctx.lineWidth = 0.8;
          ctx.strokeRect(p.x - markerSize*0.35, p.y - markerSize*0.15, markerSize*0.7, markerSize*0.3);
        } else {
          // 灰色房屋
          drawHouse(p.x, p.y, markerSize, "#8A8880");
          ctx.strokeStyle = "#6A6860";
          ctx.lineWidth = 0.6;
          ctx.strokeRect(p.x - markerSize*0.3, p.y - markerSize*0.15, markerSize*0.6, markerSize*0.3);
        }

        // 锁定状态：🔒 显示在第1层光环上方
        if (isLocked) {
          ctx.font = "bold 12px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "bottom";
          ctx.fillStyle = "rgba(60,60,60,0.8)";
          ctx.fillText("🔒", p.x, p.y - markerSize - 12);
        }

        // 选中高亮
        if (isSelected) {
          const radius = markerSize + 6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
          ctx.strokeStyle = "#2D5075";
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // 名称标签（底图模式下加白色背景提高可读性）
        const labelY = p.y - markerSize - 8;
        ctx.font = "bold 11px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        if (showBgMap) {
          // 测量文字宽度画背景
          const textW = ctx.measureText(p.t.name).width;
          ctx.fillStyle = "rgba(255,255,255,0.75)";
          ctx.beginPath();
          ctx.roundRect(p.x - textW/2 - 4, labelY - 12, textW + 8, 14, 3);
          ctx.fill();
          ctx.strokeStyle = "rgba(200,200,200,0.4)";
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
        ctx.fillStyle = p.t.elite ? "#5A3A08" : "#333330";
        ctx.fillText(p.t.name, p.x, labelY);

        // 占领标记
        if (p.t.conquered && !isAI) {
          ctx.font = "8px sans-serif";
          ctx.fillStyle = "#4F7041";
          ctx.textBaseline = "top";
          ctx.fillText("✓ 已占", p.x + 1, p.y + markerSize + 4);
        }
        if (isAI) {
          ctx.font = "8px sans-serif";
          ctx.fillStyle = "#9E2B25";
          ctx.textBaseline = "top";
          ctx.fillText("⚔ AI占", p.x + 1, p.y + markerSize + 4);
        }
      } else {
        // ── 简洁模式：保持原始圆圈样式 ──
        const r = isSelected ? 14 : 12;
        const fillColor = p.t.conquered ? "rgba(79,112,65,0.6)" : canTake && !isLocked ? "rgba(79,112,65,0.3)" : "rgba(112,112,112,0.2)";
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.strokeStyle = "rgba(200,194,179,0.5)";
        ctx.lineWidth = 1;
        ctx.stroke();
        if (isLocked) {
          ctx.font = "10px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#707070";
          ctx.fillText("🔒", p.x, p.y + 0.5);
        } else if (isSelected) {
          ctx.strokeStyle = "#2D5075";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        ctx.font = "11px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#444444";
          ctx.fillText(p.t.icon, p.x, p.y + 0.5);
          const labelAbove = p.t.gridRow % 2 === 1;
          const labelY = labelAbove ? p.y - r - 24 : p.y + r + 10;
          ctx.font = "9px sans-serif";
          ctx.fillStyle = "#444444";
          ctx.textAlign = "center";
          ctx.textBaseline = labelAbove ? "bottom" : "top";
          ctx.fillText(p.t.name, p.x, labelAbove ? p.y - r - 4 : p.y + r + 10);
          if (p.t.conquered) {
            ctx.font = "8px sans-serif";
            ctx.fillStyle = "#4F7041";
            ctx.textBaseline = labelAbove ? "top" : "bottom";
            ctx.fillText("✓已占", p.x, labelAbove ? p.y - r - 36 : p.y + r + 28);
          }
      }
    }
    }; // close drawMap
    drawMap();
    window.addEventListener("resize", drawMap);
    return () => window.removeEventListener("resize", drawMap);
  }, [territories, sectPower, selectedTerritory, quiz.active, showExpeditionSetup, showBgMap, bgLoaded]);

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const W = rect.width;
    const H = rect.height;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let closest: Territory | null = null;
    let minDist = 20;
    // 必须和 drawMap 中的 TERRITORY_POSITIONS 完全一致
    const TERRITORY_POSITIONS: [number, number][] = [
      [0.14,0.20],[0.25,0.13],[0.40,0.21],[0.55,0.09],[0.69,0.22],[0.84,0.19],
      [0.09,0.38],[0.27,0.32],[0.41,0.35],[0.55,0.33],[0.70,0.36],[0.85,0.33],
      [0.13,0.48],[0.26,0.47],[0.40,0.50],[0.53,0.48],[0.68,0.51],[0.96,0.54],
      [0.13,0.62],[0.26,0.66],[0.40,0.64],[0.53,0.62],[0.68,0.65],[0.84,0.63],
      [0.09,0.76],[0.27,0.85],[0.55,1.00],[0.55,0.81],[0.70,0.79],[0.90,0.78],
    ];
    for (const [idx, t] of territories.entries()) {
      const [pctX, pctY] = idx < TERRITORY_POSITIONS.length ? TERRITORY_POSITIONS[idx] : [0.5, 0.5];
      const seed = idHash(t.id);
      const jx = ((seed % 5) - 2) * 0.004 * W;
      const jy = ((seed >> 3) % 5 - 2) * 0.004 * H;
      const tx = W * pctX + jx;
      const ty = H * pctY + jy;
      const dist = Math.sqrt((mx - tx) ** 2 + (my - ty) ** 2);
      if (dist < minDist) { minDist = dist; closest = t; }
    }
    // Check exploration points (同步Canvas绘制逻辑)
    const names = ["迷雾遗迹", "灵泉洞", "古战场", "封印塔", "仙灵谷", "落星潭", "风鸣谷"];
    const todaySeed = storage.getGameDay() * 7 + 13;
    const expoCount = 3 + (todaySeed % 3);
    for (let i = 0; i < expoCount; i++) {
      const seed = (todaySeed * (i + 1) * 31) % 9973;
      const ex = 40 + (seed % (W - 80));
      const ey = 30 + ((seed * 7) % (H - 80));
      const dist = Math.sqrt((mx - ex) ** 2 + (my - ey) ** 2);
      if (dist < 15) {
        // Clicked on exploration point - start expedition
        const cum = getExpeditionCumulative();
        const remaining = EXPEDITION_CONSTANTS.DAILY_LIMIT - cum.dailyExpeditions;
        if (remaining <= 0) {
          setMessage("⚠️ 今日资源挑战次数已用完！");
          setTimeout(() => setMessage(""), 3000);
          return;
        }
        setMessage(`🗺️ 发现${names[i]}！开始探索...`);
        setTimeout(() => setMessage(""), 1000);
        startExpedition();
        return;
      }
    }
    if (closest && selectedTerritory?.id === closest.id) setSelectedTerritory(null);
    else if (closest) setSelectedTerritory(closest);
    else setSelectedTerritory(null);
  }, [territories, selectedTerritory]);

  /* ── 秘境探险setup变量 ── */
  const expeditionAvailable = disciples.filter((d) => d.status === "idle" && d.rank !== "outer" && !d.garrisonBuilding);
  const sortedExpeditionAvailable = [...expeditionAvailable].sort((a, b) => getDisciplePower(b) - getDisciplePower(a));
  if (showExpeditionSetup && expeditionTeam.length === 0 && sortedExpeditionAvailable.length > 0) {
    setTimeout(() => setExpeditionTeam(sortedExpeditionAvailable.slice(0, 3).map((d) => d.id)), 0);
  }

  const tide = getTideState(storage.getGameDay());
  const tideLabel = tide.phase === "surge" ? "📜 准则生效期" : tide.phase === "calm" ? "☀ 准则平缓期" : "🌑 准则空窗期";
  const tideBonus = tide.phase === "surge" ? "修炼+30%" : tide.phase === "ebb" ? "修炼-20% 炼丹+25%" : "无加成";

  const cum = getExpeditionCumulative();
  const expRemaining = EXPEDITION_CONSTANTS.DAILY_LIMIT - cum.dailyExpeditions;
  const conqueredCount = territories.filter((t) => t.conquered).length;
  const isEndgame = storage.isEndgame();
  const allConquered = conqueredCount >= 30;

  const totalYields = territories.filter(t => t.conquered).reduce(
    (acc, t) => {
      if (t.hourlyYield.ore) acc.ore = (acc.ore || 0) + t.hourlyYield.ore;
      if (t.hourlyYield.herb) acc.herb = (acc.herb || 0) + t.hourlyYield.herb;
      if (t.hourlyYield.spiritStones) acc.stones = (acc.stones || 0) + t.hourlyYield.spiritStones;
      return acc;
    }, {} as Record<string, number>
  );

  /* ── Quiz Modal (shared by expedition + study) ── */
  if (quiz.active) {
    const current = quiz.questions[quiz.step];
    const isExpedition = quiz.mode === "expedition";
    const isStudy = quiz.mode === "study";

    // Finished screen
    if (quiz.finished) {
      const fcCount = quiz.firstClearIds.length;
      return (
        <div className="expedition-overlay" onClick={closeQuiz}>
          <div className="expedition-card" onClick={(e) => e.stopPropagation()} style={{ textAlign: "center" }}>
            {isExpedition ? (
              <>
                <div className="exp-head" style={{ justifyContent: "center" }}>
                  <span className="exp-title-icon">⛺</span>
                  <span>资源挑战</span>
                </div>
                <div className="exp-result" style={{ background: fcCount >= 2 ? "rgba(79,112,65,0.1)" : "rgba(158,43,37,0.08)", border: `1px solid ${fcCount >= 2 ? "var(--color-bamboo)" : "var(--color-cinnabar)"}` }}>
                  <div className="exp-result-icon">{fcCount >= 3 ? "🎉" : fcCount >= 1 ? "👍" : "😔"}</div>
                  <div className="exp-result-title">
                    {fcCount >= 3 ? "三题首通！" : fcCount === 2 ? `首通 ${fcCount}/3` : fcCount === 1 ? `首通 ${fcCount}/3` : "未获首通"}
                  </div>
                  <div className="exp-result-sub">
                    答对 {quiz.correctCount}/3 · 首通 {fcCount}/3
                    {fcCount === 3 && <span style={{ display: "block", color: "var(--color-bamboo)" }}>首次作答全对，境界稳固！</span>}
                    {fcCount === 2 && <span style={{ display: "block", color: "var(--color-cinnabar)" }}>部分首通，再接再厉</span>}
                    {fcCount <= 1 && <span style={{ display: "block", color: "var(--ink-tip-light)" }}>每题都可重试直到答对，首通标记永久保留</span>}
                  </div>
                  {quiz.rewards.stones > 0 && (
                    <div className="exp-result-rewards">
                      <span>💎 +{quiz.rewards.stones} 灵石</span>
                      <span>✨ +{quiz.rewards.exp} 修为</span>
                      {quiz.rewards.ore && quiz.rewards.ore > 0 && <span>⛏ +{quiz.rewards.ore} 矿石</span>}
                      {quiz.rewards.herb && quiz.rewards.herb > 0 && <span>🌿 +{quiz.rewards.herb} 灵草</span>}
                      {fcCount >= 2 && <span>📜 符文进度+5</span>}
                    </div>
                  )}
                  {quiz.rewards.stones === 0 && (
                    <div className="exp-result-sub" style={{ color: "var(--ink-light)", marginTop: 4 }}>
                      本轮无灵石修为奖励，每道题再答对一次即可练习掌握度
                    </div>
                  )}
                  {/* ── 剑意传承触发 ── */}
                  {isExpedition && fcCount >= 2 && (() => {
                    const teamHasSumuqin = disciples.some((d) => quiz.teamIds.includes(d.id) && d.specialUniqueId === SUMUQIN_UNIQUE_ID);
                    if (!teamHasSumuqin || isSwordBuffActive()) return null;
                    // 30%概率触发
                    if (Math.random() < 0.3) {
                      activateSwordBuff();
                      return (
                        <div style={{
                          marginTop: 8, padding: "10px 14px", borderRadius: 6,
                          background: "linear-gradient(135deg, rgba(212,160,23,0.12), rgba(79,112,65,0.08))",
                          border: "1.5px solid #D4A017",
                          fontSize: 12, lineHeight: 1.6,
                        }}>
                          <div style={{ fontWeight: 700, color: "#D4A017", marginBottom: 2 }}>
                            ⚔️ 剑意传承触发！苏慕晴专属
                          </div>
                          <div style={{ color: "var(--ink-text-normal)" }}>
                            苏慕晴在秘境中感应到上古剑心残念，剑意灌体！<br/>
                            <strong>全员战力 +10% · 持续24小时</strong>（秘境战斗至多触发1次/日）
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })()}
                </div>
              </>
            ) : (
              <>
                <div className="exp-head" style={{ justifyContent: "center" }}>
                  <span className="exp-title-icon">📖</span>
                  <span>静心研习</span>
                </div>
                <div className="exp-result success" style={{ background: "rgba(45,80,117,0.1)" }}>
                  <div className="exp-result-icon">🧘</div>
                  <div className="exp-result-title">研习完成</div>
                  <div className="exp-result-sub">答对 {quiz.correctCount}/3 题</div>
                  <div className="exp-result-rewards" style={{ color: "var(--color-azurite)" }}>
                    <span>📚 掌握度 + 练习</span>
                    {quiz.correctCount > 0 && <span>💫 道心 +{quiz.correctCount}</span>}
                  </div>
                </div>
              </>
            )}
            <button className="btn-expedition" onClick={closeQuiz} style={{ marginTop: 16 }}>继续探索</button>
          </div>
        </div>
      );
    }

    if (!current) return null;

    const typeLabel = current.type === "single" ? "单选题" : current.type === "multi" ? "多选题" : "判断题";

    const letterMap = Object.keys(current.options);
    // Check if user's answer matches the correct one
    const userSorted = [...quiz.selected].sort();
    const correctSorted = [...current.correctAnswer].sort();
    const isAnswerCorrect = quiz.submitted &&
      userSorted.length === correctSorted.length &&
      userSorted.every((a, i) => a === correctSorted[i]);

      return (
      <div className="expedition-overlay" onClick={closeQuiz}>
        <div className="expedition-card" onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className="exp-head">
            <span className="exp-title-icon">{isExpedition ? "⛺" : "📖"}</span>
            <span>{isExpedition ? "秘境探险" : "静心研习"}</span>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: 12, color: "var(--ink-light)", marginRight: 8 }}>
              {quiz.step + 1}/{EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION}
            </span>
            <button onClick={closeQuiz} style={{
              background: "none", border: "none", cursor: "pointer", fontSize: 16, color: "var(--ink-light)",
              padding: "2px 6px", borderRadius: 4, lineHeight: 1,
            }} title="退出">✕</button>
          </div>
          {/* 探险事件剧情 */}
          {isExpedition && (() => {
            const evt = EXPEDITION_EVENTS[quiz.step % EXPEDITION_EVENTS.length];
            return (
              <div style={{ padding: "10px 14px", background: "var(--paper-light)", borderRadius: 10, margin: "8px 0", fontSize: 13, color: "var(--color-azurite)", lineHeight: 1.6, border: "1px solid var(--border-ink)" }}>
                🗺️ {evt.flavor}
              </div>
            );
          })()}
          <div className="exp-subtitle">
            {current.subject} · {typeLabel}
            {isExpedition && <span style={{ marginLeft: 8, color: "var(--color-cinnabar)" }}>全对才有奖励</span>}
          </div>

          {/* Question stem */}
          <p className="exp-q">{current.stem}</p>

          {!quiz.submitted && quiz.selected.length > 0 && (
            <div className="exp-selected-hint">已选 {quiz.selected.length} 项</div>
          )}

          {/* Options */}
          <div className="exp-options">
            {letterMap.map((letter) => {
              const text = current.options[letter];
              const isSelected = quiz.selected.includes(letter);
              const showCorrect = quiz.submitted && current.correctAnswer.includes(letter);
              const showWrong = quiz.submitted && isSelected && !current.correctAnswer.includes(letter);

              let optClass = "exp-option";
              if (isSelected && !quiz.submitted) optClass += " selected";
              if (showCorrect) optClass += " correct";
              if (showWrong) optClass += " wrong";

              return (
                <button
                  key={letter}
                  className={optClass}
                  onClick={() => !quiz.submitted && handleQuizSelect(letter)}
                  disabled={quiz.submitted}
                >
                  <span className="exp-opt-letter">{letter}</span>
                  <span className="exp-opt-text">{text}</span>
                  {showCorrect && <span style={{ marginLeft: "auto", color: "var(--color-bamboo)" }}>✓</span>}
                  {showWrong && <span style={{ marginLeft: "auto", color: "var(--color-cinnabar)" }}>✗</span>}
                </button>
              );
            })}
          </div>

          {/* Submit / Analysis / Retry */}
          {!quiz.submitted ? (
            <button
              className="btn-expedition"
              onClick={handleQuizSubmit}
              disabled={quiz.selected.length === 0}
              style={{ marginTop: 16 }}
            >
              提交答案
            </button>
          ) : isAnswerCorrect ? (
            <div className="exp-analysis" style={{ marginTop: 12 }}>
              {isExpedition && (() => {
                const evt = EXPEDITION_EVENTS[quiz.step % EXPEDITION_EVENTS.length];
                return <p style={{ fontSize: 12, color: "var(--color-bamboo)", fontWeight: 600, marginBottom: 6 }}>{evt.correct}</p>;
              })()}
              <p className="analysis-title" style={{ fontSize: 13, fontWeight: 700, color: "var(--ink-text-normal)" }}>
                📖 解析：
              </p>
              <p className="analysis-text" style={{ fontSize: 12, color: "var(--ink-tip-light)", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                {current.analysis}
              </p>
              <button className="btn-expedition" onClick={handleQuizSubmit} style={{ marginTop: 12 }}>
                {quiz.step < EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION - 1 ? "下一题 →" : "查看结果"}
              </button>
            </div>
          ) : (
            <div className="exp-analysis" style={{ marginTop: 12 }}>
              {isExpedition && (() => {
                const evt = EXPEDITION_EVENTS[quiz.step % EXPEDITION_EVENTS.length];
                return <p style={{ fontSize: 12, color: "var(--color-cinnabar)", fontWeight: 600, marginBottom: 6 }}>{evt.wrong}</p>;
              })()}
              <p className="analysis-title" style={{ fontSize: 13, fontWeight: 700, color: "var(--color-cinnabar)" }}>
                ❌ 答错了
              </p>
              <p className="analysis-text" style={{ fontSize: 12, color: "var(--ink-tip-light)", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                {current.analysis}
              </p>
              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <button
                  className="btn-expedition"
                  onClick={handleQuizRetry}
                  disabled={isExpedition && (() => {
                    const cum = storage.getCumulativeStats();
                    return cum.stamina < EXPEDITION_CONSTANTS.RETRY_STAMINA_COST;
                  })()}
                  style={{ flex: 1 }}
                  title={isExpedition && storage.getCumulativeStats().stamina < EXPEDITION_CONSTANTS.RETRY_STAMINA_COST
                    ? "体力不足，先看解析记忆知识点" : ""}
                >
                  {isExpedition
                    ? `重试此题（-${EXPEDITION_CONSTANTS.RETRY_STAMINA_COST}体力）`
                    : "重试此题"}
                </button>
                <button
                  className="btn-expedition"
                  onClick={handleQuizSubmit}
                  style={{ flex: 1, background: "var(--ink-tip-light)" }}
                >
                  {quiz.step < EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION - 1 ? "跳过" : "查看结果"}
                </button>
              </div>
              {isExpedition && storage.getCumulativeStats().stamina < EXPEDITION_CONSTANTS.RETRY_STAMINA_COST && (
                <div style={{ marginTop: 6, fontSize: 11, color: "var(--ink-light)", textAlign: "center" }}>
                  体力不足，无法重试 · 可先研读解析记忆知识点
                </div>
              )}
            </div>
          )}

          <div className="exp-footer">
            <span>
              悟道: {quiz.correctCount}/
              {(() => {
                const totalQ = isExpedition
                  ? (quiz.speed === "deep" ? EXPEDITION_CONSTANTS.DEEP_QUESTIONS : EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION)
                  : quiz.questions.length;
                return totalQ;
              })()}
              {quiz.step > 0 || quiz.submitted ? `  · 错: ${(quiz.step + (quiz.submitted ? 1 : 0)) - quiz.correctCount}` : ""}
            </span>
            <span>
              {isExpedition && `⚡${storage.getCumulativeStats().stamina}体力`}
              {isExpedition && quiz.step > 0 && `  · 剩余 ${(() => {
                const totalQ = quiz.speed === "deep" ? EXPEDITION_CONSTANTS.DEEP_QUESTIONS : EXPEDITION_CONSTANTS.QUESTIONS_PER_EXPEDITION;
                return totalQ - quiz.step - (quiz.submitted ? 1 : 0);
              })()}题`}
              {isStudy && "无限次"}
            </span>
          </div>
        </div>
      </div>
    );
  }

  /* ── Main page ── */
  return (
    <div className="world-page">
      <div className="world-header">
        <button className="btn-back" onClick={() => navigate("/")}>← 返回首页</button>
        <h2>🗺 世界</h2>
        <span className="world-power">⚔ {sectPower}</span>
      </div>

      {message && <div className="sect-toast success">{message}</div>}

      {/* ── 信息条 ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, fontSize: 12, color: "var(--ink-text-normal)", flexWrap: "wrap" }}>
        <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ display:"inline-block", width:8, height:8, borderRadius:"50%", background:"rgba(79,112,65,0.6)" }} /> 已占领</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ display:"inline-block", width:8, height:8, borderRadius:"50%", background:"rgba(79,112,65,0.3)" }} /> 可攻占</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ display:"inline-block", width:8, height:8, borderRadius:"50%", background:"rgba(112,112,112,0.25)" }} /> 战力不足</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 10 }}>
            <span style={{ display:"inline-flex", gap:1, alignItems:"center" }}>
              <span style={{ display:"inline-block", width:36, height:4, borderRadius:2, background:"var(--border-soft)", overflow:"hidden", verticalAlign:"middle" }}>
                <span style={{ display:"block", height:"100%", width:`${(conqueredCount / 30) * 100}%`, background:"var(--color-bamboo)" }} />
              </span>
            </span>
            <span style={{ color:"var(--ink-tip-light)" }}>{conqueredCount}/30</span>
          </span>
          <span className="ws-card-info" style={{ fontSize: 10 }}>{tideLabel} · 第 {tide.gameDay} 天</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 3, background: "#fff3e0", border: "1px solid var(--color-ochre, #D4A017)", borderRadius: 4, padding: "1px 6px", fontSize: 10, color: "#854f0b", fontWeight: 600 }}>🌊 {tideBonus}</span>
        </span>
        <button className="palette-btn" style={{ fontSize: 11, padding: "4px 10px", marginLeft: "auto" }}
          onClick={() => setShowBgMap(v => !v)}>
          {showBgMap ? "🌟 水墨底图" : "📄 简洁模式"}
        </button>
      </div>

      <div className="world-layout">
        {/* ── 九州区域切换器 ── */}
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6, justifyContent: "center" }}>
          {ZONE_IDS.map((z) => {
            const isActive = selectedZone === z;
            const isUnlocked = zoneFirstVisit[z] || z === "中州";
            return (
              <div key={z} onClick={() => isUnlocked && setSelectedZone(z)}
                style={{
                  padding: "3px 10px", borderRadius: 4, cursor: isUnlocked ? "pointer" : "not-allowed",
                  fontSize: 11, fontWeight: isActive ? 700 : 400,
                  background: isActive ? "var(--color-azurite)" : "var(--paper-light)",
                  color: isActive ? "#fff" : isUnlocked ? "var(--ink-text-normal)" : "var(--ink-tip-light)",
                  border: isActive ? "1px solid var(--color-azurite)" : "1px solid var(--ink-border-thin)",
                  opacity: isUnlocked ? 1 : 0.5, transition: "all 0.15s",
                }}>
                {isUnlocked ? z : `🔒 ${z}`}
              </div>
            );
          })}
        </div>

        <div className={`world-map-container${showBgMap ? " has-bg" : ""}`}>
          <canvas
            ref={canvasRef}
            className="world-canvas"
            onClick={handleCanvasClick}
          />
        </div>
      </div>

        <div className="world-below-map">
          {/* ── 第一排：六大入口 ── */}
          <div style={{ display: "flex", gap: 6, width: "100%", marginBottom: 6 }}>
            <div style={{ flex: 1, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "8px 4px", textAlign: "center", fontSize: 10, display: "flex", flexDirection: "column", minHeight: 85 }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>⛺ 错题秘境</div>
              <div style={{ color: "var(--color-bamboo)", fontSize: 9 }}>今日 {expRemaining}/3 次</div>
              <div style={{ margin: "4px 0", height: 3, background: "var(--border-soft)", borderRadius: 2, overflow: "hidden" }}>
                <div style={{ width: `${(cum.stamina / EXPEDITION_CONSTANTS.MAX_STAMINA) * 100}%`, height: "100%", background: "var(--color-bamboo)" }} />
              </div>
              <div style={{ color: "var(--ink-tip-light)", fontSize: 9, marginBottom: 4 }}>体力 {cum.stamina}/{EXPEDITION_CONSTANTS.MAX_STAMINA}</div>
              <button className="btn-small" onClick={startExpedition} disabled={expRemaining <= 0}
                style={{ marginTop: "auto", width: "100%", background: expRemaining > 0 ? "var(--color-bamboo)" : "var(--border-soft)", color: "#fff", border: "none", borderRadius: 4, padding: "3px 0", fontSize: 10, cursor: expRemaining > 0 ? "pointer" : "default" }}>
                {expRemaining <= 0 ? "已用完" : "进入"}
              </button>
            </div>
            <div style={{ flex: 1, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "8px 4px", textAlign: "center", fontSize: 10, display: "flex", flexDirection: "column", minHeight: 85 }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>🗼 考功司秘境</div>
              <div style={{ color: "var(--color-cinnabar)", fontSize: 9 }}>{getTowerProgress()}/50层</div>
              <div style={{ color: "var(--ink-tip-light)", fontSize: 9, margin: "4px 0" }}>当前第{getTowerProgress()}层</div>
              <button className="btn-small" onClick={() => setShowTower(true)}
                style={{ marginTop: "auto", width: "100%", background: "var(--color-cinnabar)", color: "#fff", border: "none", borderRadius: 4, padding: "3px 0", fontSize: 10, cursor: "pointer" }}>
                进入
              </button>
            </div>
            <div style={{ flex: 1, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "8px 4px", textAlign: "center", fontSize: 10, display: "flex", flexDirection: "column", minHeight: 85 }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>🎙️ 论道台</div>
              <div style={{ color: "var(--ink-tip-light)", fontSize: 9 }}>AI论道</div>
              <div style={{ color: "var(--color-azurite)", fontSize: 9, margin: "4px 0" }}>胜率 {(cum.debateWins/(cum.debateWins+cum.debateLosses||1)*100||0).toFixed(0)}%</div>
              <button className="btn-small" onClick={() => setShowDebate(true)}
                style={{ marginTop: "auto", width: "100%", background: "var(--color-azurite)", color: "#fff", border: "none", borderRadius: 4, padding: "3px 0", fontSize: 10, cursor: "pointer" }}>
                进入
              </button>
            </div>
            <div style={{ flex: 1, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "8px 4px", textAlign: "center", fontSize: 10, display: "flex", flexDirection: "column", minHeight: 85 }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>📜 传闻</div>
              <div style={{ color: "var(--ink-tip-light)", fontSize: 9 }}>修仙界动态</div>
              <div style={{ color: "var(--color-ochre)", fontSize: 9, margin: "4px 0" }}>{worldEvents.length}条新传闻</div>
              <button className="btn-small" onClick={() => setShowNews(true)}
                style={{ marginTop: "auto", width: "100%", background: "var(--color-azurite)", color: "#fff", border: "none", borderRadius: 4, padding: "3px 0", fontSize: 10, cursor: "pointer" }}>
                查看
              </button>
            </div>
            <div style={{ flex: 1, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "8px 4px", textAlign: "center", fontSize: 10, display: "flex", flexDirection: "column", minHeight: 85 }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>🏛️ 战绩</div>
              <div style={{ color: "var(--ink-tip-light)", fontSize: 9 }}>分享与导入</div>
              <div style={{ color: "var(--ink-text-normal)", fontSize: 9, margin: "4px 0" }}>⚔ {sectPower}</div>
              <button className="btn-small" onClick={() => setShowBattleCode(true)}
                style={{ marginTop: "auto", width: "100%", background: "#D4A017", color: "#fff", border: "none", borderRadius: 4, padding: "3px 0", fontSize: 10, cursor: "pointer" }}>
                分享
              </button>
            </div>
            <div style={{ flex: 1, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "8px 4px", textAlign: "center", fontSize: 10, display: "flex", flexDirection: "column", minHeight: 85 }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>🏪 商店</div>
              <div style={{ color: "var(--ink-tip-light)", fontSize: 9 }}>云游商人</div>
              <div style={{ color: "var(--ink-text-normal)", fontSize: 9, margin: "4px 0" }}>💎 {sect.spiritStones}</div>
              <button className="btn-small" onClick={() => setShowShop(true)}
                style={{ marginTop: "auto", width: "100%", background: "var(--color-bamboo)", color: "#fff", border: "none", borderRadius: 4, padding: "3px 0", fontSize: 10, cursor: "pointer" }}>
                逛逛
              </button>
            </div>
          </div>
          {/* ── 第二排：月度殿试、静心研习、世界事件 ── */}
          <div style={{ display: "flex", gap: 6, width: "100%" }}>
            <div style={{ flex: "0.7 1 0", minWidth: 100, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "8px 6px", fontSize: 10, borderLeft: "3px solid var(--color-cinnabar)", display: "flex", flexDirection: "column", textAlign: "center" }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>🎓 月度殿试</div>
              <div style={{ color: "var(--ink-tip-light)", fontSize: 9 }}>50题不限时·可选题库</div>
              <div style={{ color: "var(--color-cinnabar)", fontSize: 9, margin: "2px 0" }}>本月 0/50</div>
              <button className="btn-small" onClick={() => setShowExam(true)}
                style={{ marginTop: "auto", width: "100%", background: "linear-gradient(135deg, var(--color-cinnabar), var(--color-ochre))", color: "#fff", border: "none", borderRadius: 4, padding: "3px 0", fontSize: 9, cursor: "pointer" }}>
                开始殿试
              </button>
            </div>
            <div style={{ flex: "0.7 1 0", minWidth: 100, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "8px 6px", fontSize: 10, borderLeft: "3px solid var(--color-azurite)", display: "flex", flexDirection: "column", textAlign: "center" }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>📖 静心研习</div>
              <div style={{ color: "var(--ink-tip-light)", fontSize: 9 }}>无消耗·无限次</div>
              <div style={{ color: "var(--color-azurite)", fontSize: 9, margin: "2px 0" }}>今日 {cum.totalStudyAttempts||0}题</div>
              <button className="btn-small" onClick={startStudy}
                style={{ marginTop: "auto", width: "100%", background: "var(--color-azurite)", color: "#fff", border: "none", borderRadius: 4, padding: "3px 0", fontSize: 9, cursor: "pointer" }}>
                开始研习
              </button>
            </div>
            <div style={{ flex: "2.8 1 0", minWidth: 180, background: "var(--paper-light)", border: "1px solid var(--ink-border-thin)", borderRadius: 6, padding: "6px 8px", fontSize: 10, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <div style={{ fontWeight: 600, marginBottom: 3, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10 }}>
                <span>🌍 世界事件</span>
                <button className="btn-small" onClick={() => { const fresh = generateWorldEvents(storage.getGameDay()); setWorldEvents(fresh); saveWorldEvents(fresh); }}
                  style={{ background: "transparent", border: "1px solid var(--ink-border-thin)", padding: "1px 5px", borderRadius: 3, fontSize: 8, cursor: "pointer", color: "var(--ink-tip-light)" }}>
                  🔄
                </button>
              </div>
              <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", gap: 0 }}>
                {worldEvents.slice(0, 4).map((evt) => (
                  <div key={evt.id} onClick={() => setSelectedEvent(evt)} style={{
                    display: "flex", alignItems: "center", gap: 3,
                    padding: "2px 4px", borderRadius: 2, cursor: "pointer",
                    lineHeight: 1.4, fontSize: 9,
                  }}>
                    <span style={{ flexShrink: 0 }}>{evt.icon}</span>
                    <span style={{ fontWeight: 600, flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "40%" }}>{evt.title}</span>
                    <span style={{ color: "var(--ink-light)", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>· {evt.desc}</span>
                    <span style={{ color: "var(--color-cinnabar)", flexShrink: 0, marginLeft: 2 }}>⚡{evt.requiredPower}</span>
                  </div>
                ))}
                {worldEvents.length === 0 && (
                  <div style={{ color: "var(--ink-tip-light)", fontSize: 9, padding: 2 }}>暂无世界事件</div>
                )}
              </div>
              {worldEvents.length > 4 && (
                <div style={{ fontSize: 8, color: "var(--ink-tip-light)", textAlign: "right" }}>+{worldEvents.length - 4} 更多</div>
              )}
            </div>
          </div>
        </div>

      {(() => {
      if (!selectedTerritory) return null;
      const selIsLocked = !isTerritoryUnlocked(selectedTerritory, storage.getGameDay(), territories);
      return (
        <div className="breakthrough-overlay" onClick={() => setSelectedTerritory(null)} style={{ zIndex: 10000 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "var(--paper-base)", borderRadius: 8, maxWidth: 400, width: "90%", padding: 16, boxShadow: "0 4px 20px rgba(0,0,0,0.15)" }}>
            <div className="td-header">
              <span className="td-icon">{selectedTerritory.icon}</span>
              <span className="td-name">{selectedTerritory.name}</span>
              {selectedTerritory.elite && <span className="td-badge" style={{ background:"#D4A017", color:"#fff" }}>精英</span>}
              {selectedTerritory.conquered && <span className="td-badge conquered">已占领</span>}
              <button onClick={() => setSelectedTerritory(null)} style={{ background: "none", border: "none", fontSize: 16, cursor: "pointer", color: "var(--ink-light)", marginLeft: "auto" }}>✕</button>
            </div>
            <div className="td-body">
              <div className="td-desc">{selectedTerritory.description}</div>
              {selectedTerritory.elite && !selectedTerritory.conquered && (
                <div className="td-row" style={{ color: "#D4A017" }}><span>⚡ 精英据点</span><strong>首胜古籍+2 灵石+30 概率丹药+1</strong></div>
              )}
              <div className="td-row"><span>所需战力</span><strong>{selectedTerritory.requiredPower}</strong></div>
              <div className="td-row"><span>每小时产出</span>
                <span>
                  {selectedTerritory.hourlyYield.ore && `⛏ ${selectedTerritory.hourlyYield.ore} `}
                  {selectedTerritory.hourlyYield.herb && `🌿 ${selectedTerritory.hourlyYield.herb} `}
                  {selectedTerritory.hourlyYield.spiritStones && `💎 ${selectedTerritory.hourlyYield.spiritStones} `}
                  {!selectedTerritory.hourlyYield.ore && !selectedTerritory.hourlyYield.herb && !selectedTerritory.hourlyYield.spiritStones && "无"}
                </span>
              </div>
              {selectedTerritory.conquered && (
                <>
                <div className="td-row"><span>待采集收益</span>
                  <strong style={{ color: "var(--color-bamboo)" }}>
                    {(() => {
                      const pending = storage.getPendingTerritoryYield([selectedTerritory]);
                      const amt = pending[selectedTerritory.id] ?? 0;
                      return amt > 0 ? `${amt} 资源` : "暂无";
                    })()}
                  </strong>
                </div>
                <div className="td-row"><span>驻守弟子</span>
                  <span>
                    {selectedTerritory.garrisonDiscipleId
                      ? (() => {
                          const g = disciples.find((d) => d.id === selectedTerritory.garrisonDiscipleId);
                          return g ? `${g.avatar && g.avatar.startsWith("/") ? "🖼️" : g.avatar} ${g.name} (产量+20%)` : "已指派";
                        })()
                      : "无"}
                  </span>
                </div>
                </>
              )}
            </div>
            {selectedTerritory.conquered ? (
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <button className="btn-conquer" onClick={() => { collectYield(selectedTerritory.id); }}>
                  📥 采集收益
                </button>
                {selectedTerritory.garrisonDiscipleId ? (
                  <button className="btn-conquer" onClick={() => removeGarrison(selectedTerritory.id)}
                    style={{ background: "var(--ink-tip-light)" }}>
                    🚫 撤离驻守
                  </button>
                ) :
                  <button className="btn-conquer" onClick={() => {
                    const available = disciples.filter((d) => d.status === "idle" && d.rank !== "outer" && !d.garrisonBuilding);
                    if (available.length === 0) {
                      setMessage("无可派出的内门以上弟子");
                      setTimeout(() => setMessage(""), 2000);
                      return;
                    }
                    setShowTerritoryPicker(showTerritoryPicker === selectedTerritory.id ? null : selectedTerritory.id);
                  }}
                    style={{ background: "var(--color-azurite)" }}>
                    🛡️ 指派弟子驻守
                  </button>
                }
                {showTerritoryPicker === selectedTerritory.id && (
                  <div style={{
                    display: "flex", flexWrap: "wrap", gap: 3, marginTop: 4,
                    padding: 6, background: "var(--paper-light)", borderRadius: 6,
                  }}>
                    {disciples.filter((d) => d.status === "idle" && d.rank !== "outer" && !d.garrisonBuilding).map((d) => (
                      <button key={d.id} className="btn-small"
                        onClick={() => { assignGarrison(selectedTerritory.id, d.id); setShowTerritoryPicker(null); }}
                        title={`资质${d.talent} Lv.${d.level} ${d.specialties?.join("/") || ""}`}
                        style={{ borderColor: "var(--color-azurite)", color: "var(--color-azurite)", fontSize: 10, padding: "3px 6px" }}>
                        {d.avatar} {d.name}
                        <span style={{ display: "block", fontSize: 8, color: "var(--ink-tip-light)" }}>
                          ⭐{d.talent} Lv.{d.level} {d.specialties?.[0] || ""}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <button
                className="btn-conquer"
                onClick={() => { if (!selIsLocked) { conquer(selectedTerritory); setSelectedTerritory(null); }}}
                disabled={selIsLocked}
              >
                {selIsLocked ? `🔒 第${selectedTerritory.unlockCondition}天开放` : "⚔ 攻占此地"}
              </button>
            )}
          </div>
        </div>
      );
      })()}

      {battleTarget && (
        <BattleTeamModal
          disciples={disciples}
          enemyPower={battleTarget.territory.requiredPower}
          enemyName={`据点·${battleTarget.territory.name}`}
          enemyCount={3}
          onClose={() => setBattleTarget(null)}
          onVictory={handleTerritoryVictory}
          onDefeat={handleTerritoryDefeat}
        />
      )}

      {selectedEvent && (
        <div className="breakthrough-overlay" onClick={() => setSelectedEvent(null)} style={{ zIndex: 10000 }}>
          <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 400, textAlign: "center", padding: "24px" }}>
            <div style={{ fontSize: 36, marginBottom: 8 }}>{selectedEvent.icon}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 4 }}>{selectedEvent.title}</div>
            <div style={{ fontSize: 12, color: "var(--ink-light)", marginBottom: 12, lineHeight: 1.6 }}>
              {selectedEvent.desc}
            </div>
            <div style={{
              padding: "8px 12px", background: "var(--paper-light)", borderRadius: 6, marginBottom: 12,
              fontSize: 11, color: "var(--ink-tip-light)", display: "flex", justifyContent: "center", gap: 12,
            }}>
              <span>⚡需求 {selectedEvent.requiredPower}</span>
              <span>💎 +{selectedEvent.reward.spiritStones}</span>
              {selectedEvent.reward.ore ? <span>⛏ +{selectedEvent.reward.ore}</span> : null}
              {selectedEvent.reward.herb ? <span>🌿 +{selectedEvent.reward.herb}</span> : null}
              {selectedEvent.reward.ancientBooks ? <span>📚 +{selectedEvent.reward.ancientBooks}</span> : null}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setSelectedEvent(null)}
                style={{
                  flex: 1, padding: "10px", borderRadius: 6, border: "1px solid #ddd",
                  background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 12, cursor: "pointer",
                }}>
                取消
              </button>
              <button
                onClick={() => {
                  if (sectPower < selectedEvent.requiredPower) {
                    setEventMsg(`战力不足！需要 ${selectedEvent.requiredPower}`);
                    setTimeout(() => setEventMsg(""), 2000);
                    setSelectedEvent(null);
                    return;
                  }
                  // 妖兽潮/秘境洞开 → 出战战斗
                  if (selectedEvent.type === "beast_tide" || selectedEvent.type === "mystic_cave") {
                    setWorldBattleEvent(selectedEvent);
                    setSelectedEvent(null);
                    return;
                  }
                  // 天降灵宝/云游商人 → 直接索取奖励
                  const s = storage.getSectState();
                  s.spiritStones += selectedEvent.reward.spiritStones;
                  if (selectedEvent.reward.ore) s.materials.ore += selectedEvent.reward.ore;
                  if (selectedEvent.reward.herb) s.materials.herb += selectedEvent.reward.herb;
                  if (selectedEvent.reward.ancientBooks) s.ancientBooks += selectedEvent.reward.ancientBooks;
                  storage.saveSectState(s);
                  const remaining = worldEvents.filter((x) => x.id !== selectedEvent.id);
                  setWorldEvents(remaining);
                  saveWorldEvents(remaining);
                  setEventMsg(`🎉 完成${selectedEvent.title}！获得 💎+${selectedEvent.reward.spiritStones}${selectedEvent.reward.ore ? ` ⛏+${selectedEvent.reward.ore}` : ""}${selectedEvent.reward.herb ? ` 🌿+${selectedEvent.reward.herb}` : ""}${selectedEvent.reward.ancientBooks ? ` 📚+${selectedEvent.reward.ancientBooks}` : ""}`);
                  setTimeout(() => setEventMsg(""), 3000);
                  setSelectedEvent(null);
                }}
                disabled={sectPower < selectedEvent.requiredPower}
                style={{
                  flex: 1, padding: "10px", borderRadius: 6, border: "none",
                  background: sectPower >= selectedEvent.requiredPower
                    ? "linear-gradient(135deg, var(--color-bamboo), #5DCAA5)"
                    : "#ccc",
                  color: "#fff", fontSize: 12, fontWeight: 600, cursor: sectPower >= selectedEvent.requiredPower ? "pointer" : "not-allowed",
                }}>
                {sectPower >= selectedEvent.requiredPower ? "派遣弟子探索" : `战力不足 (⚡${sectPower}/${selectedEvent.requiredPower})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {worldBattleEvent && (
        <BattleTeamModal
          disciples={disciples}
          enemyPower={worldBattleEvent.requiredPower}
          enemyName={worldBattleEvent.title}
          enemyCount={3}
          onVictory={() => {
            const evt = worldBattleEvent;
            setWorldBattleEvent(null);
            const s = storage.getSectState();
            s.spiritStones += evt.reward.spiritStones;
            if (evt.reward.ore) s.materials.ore += evt.reward.ore;
            if (evt.reward.herb) s.materials.herb += evt.reward.herb;
            if (evt.reward.ancientBooks) s.ancientBooks += evt.reward.ancientBooks;
            storage.saveSectState(s);
            const remaining = worldEvents.filter((x) => x.id !== evt.id);
            setWorldEvents(remaining);
            saveWorldEvents(remaining);
            setEventMsg(`🎉 讨伐${evt.title}成功！获得 💎+${evt.reward.spiritStones}${evt.reward.ore ? ` ⛏+${evt.reward.ore}` : ""}${evt.reward.herb ? ` 🌿+${evt.reward.herb}` : ""}${evt.reward.ancientBooks ? ` 📚+${evt.reward.ancientBooks}` : ""}`);
            setTimeout(() => setEventMsg(""), 3000);
          }}
          onDefeat={() => {
            setWorldBattleEvent(null);
            setEventMsg("💔 讨伐失败，重整旗鼓！");
            setTimeout(() => setEventMsg(""), 2000);
          }}
          onClose={() => setWorldBattleEvent(null)}
        />
      )}

      {showTower && (
        <ErrorBoundary>
          <TowerModal
            disciples={disciples}
            onClose={() => setShowTower(false)}
          />
        </ErrorBoundary>
      )}

      {showDebate && (
        <ErrorBoundary>
          <DebateModal
            disciples={disciples}
            onClose={() => setShowDebate(false)}
          />
        </ErrorBoundary>
      )}

      {showAIFactions && (
        <ErrorBoundary>
          <AIFactionModal
            disciples={disciples}
            territories={territories}
            onClose={() => setShowAIFactions(false)}
            onAttack={(msg) => { setAiMsg(msg); setTimeout(() => setAiMsg(""), 2000); }}
          />
        </ErrorBoundary>
      )}

      {showNews && (
        <ErrorBoundary>
          <NewsFeed
            factions={aiFactions}
            onClose={() => setShowNews(false)}
            gameDay={storage.getGameDay()}
            playerStats={{
              totalCorrect: storage.getCumulativeStats().totalCorrect,
              sectPower: sectPower,
              territoryCount: territories.filter((t) => t.conquered).length,
            }}
          />
        </ErrorBoundary>
      )}

      {showBattleCode && (
        <ErrorBoundary>
          <BattleCodeModal
            disciples={disciples}
            territories={territories}
            onClose={() => setShowBattleCode(false)}
          />
        </ErrorBoundary>
      )}

      {showShop && (
        <ErrorBoundary>
          <ShopModal onClose={() => setShowShop(false)} />
        </ErrorBoundary>
      )}

      {showExam && (
        <ErrorBoundary>
          <ExamModal onClose={() => setShowExam(false)} />
        </ErrorBoundary>
      )}

      {showExpeditionSetup && (
        <div className="expedition-overlay" onClick={() => { setShowExpeditionSetup(false); requestAnimationFrame(() => window.scrollTo(0, parseInt(sessionStorage.getItem("world_scrollY") || "0"))); }}>
          <div className="expedition-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <div className="exp-head" style={{ justifyContent: "center" }}>
              <span className="exp-title-icon">⛺</span>
              <span>秘境探险准备</span>
            </div>
            <div style={{ margin: "12px 0" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 6 }}>
                选择队员（最多3人）· 已选 {expeditionTeam.length}/3
              </div>
              <div className="disciple-list" style={{ maxHeight: 200, overflowY: "auto", gap: 4 }}>
                {sortedExpeditionAvailable.map((d) => {
                  const selected = expeditionTeam.includes(d.id);
                  const dp = getDisciplePower(d);
                  return (
                    <button key={d.id} onClick={() => {
                      if (selected) setExpeditionTeam(expeditionTeam.filter((id) => id !== d.id));
                      else if (expeditionTeam.length < 3) setExpeditionTeam([...expeditionTeam, d.id]);
                    }}
                      style={{ display: "flex", alignItems: "center", gap: 6, width: "100%", padding: "5px 8px", borderRadius: 6,
                        border: selected ? "2px solid var(--color-azurite)" : "1.5px solid var(--ink-border-thin)",
                        background: selected ? "rgba(45,80,117,0.06)" : "var(--paper-base)",
                        fontSize: 11, cursor: "pointer", textAlign: "left", boxSizing: "border-box" }}>
                      <span>
                        {d.avatar && d.avatar.startsWith("/")
                          ? <img src={d.avatar} alt={d.name} style={{ width: 16, height: 16, borderRadius: "50%", objectFit: "cover", verticalAlign: "middle" }} />
                          : d.avatar}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{d.name}</div>
                        <div style={{ fontSize: 9, color: "var(--ink-tip-light)", display: "flex", gap: 4 }}>
                          <span>⚡{dp}</span>
                          <span>{d.rank === "core" ? "核心" : d.rank === "inner" ? "内门" : d.rank === "elder" ? "长老" : "外门"}</span>
                        </div>
                      </div>
                      <span style={{ fontSize: 10, color: "var(--color-azurite)", fontWeight: 700 }}>
                        {sortedExpeditionAvailable.indexOf(d) + 1}
                      </span>
                    </button>
                  );
                })}
                {sortedExpeditionAvailable.length === 0 && <div style={{ fontSize: 11, color: "var(--ink-tip-light)", padding: 12, textAlign: "center" }}>暂无空闲弟子可派遣</div>}
              </div>
            </div>
            <div style={{ margin: "12px 0" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 6 }}>探索深度</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setExpeditionSpeed("quick")}
                  style={{ flex: 1, padding: "10px", borderRadius: 8, border: expeditionSpeed === "quick" ? "2px solid var(--color-azurite)" : "1.5px solid var(--ink-border-thin)", background: expeditionSpeed === "quick" ? "var(--paper-light)" : "var(--paper-base)", cursor: "pointer", textAlign: "center" }}>
                  <div style={{ fontSize: 16 }}>⚡</div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>快速探索</div>
                  <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>3题 · ×1.5</div>
                </button>
                <button onClick={() => setExpeditionSpeed("deep")}
                  style={{ flex: 1, padding: "10px", borderRadius: 8, border: expeditionSpeed === "deep" ? "2px solid var(--color-azurite)" : "1.5px solid var(--ink-border-thin)", background: expeditionSpeed === "deep" ? "var(--paper-light)" : "var(--paper-base)", cursor: "pointer", textAlign: "center" }}>
                  <div style={{ fontSize: 16 }}>🔥</div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>深度探索</div>
                  <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>5题 · ×2.0</div>
                </button>
                <button onClick={() => setExpeditionSpeed("idle")}
                  style={{ flex: 1, padding: "10px", borderRadius: 8, border: expeditionSpeed === "idle" ? "2px solid var(--color-azurite)" : "1.5px solid var(--ink-border-thin)", background: expeditionSpeed === "idle" ? "var(--paper-light)" : "var(--paper-base)", cursor: "pointer", textAlign: "center" }}>
                  <div style={{ fontSize: 16 }}>⏳</div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>挂机探索</div>
                  <div style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>自动 · ×1.0</div>
                </button>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button className="btn-expedition" onClick={launchExpedition}
                disabled={expeditionTeam.length === 0} style={{ flex: 1 }}>
                出发！
              </button>
              <button className="btn-expedition" onClick={() => { setShowExpeditionSetup(false); requestAnimationFrame(() => window.scrollTo(0, parseInt(sessionStorage.getItem("world_scrollY") || "0"))); }}
                style={{ flex: 1, background: "var(--ink-tip-light)" }}>取消</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
