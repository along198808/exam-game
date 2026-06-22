import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { storage } from "../storage/LocalStorage";
import { generateDisciple, getTalentQuality, getTideState, DISCIPLE_IDLE_YIELD, EQUIPMENT_DEFS, getEquipBonus, getTrait, getDiscipleRealmName, getDaoXinMultiplier, getDisciplePower, getDiscipleTier, getDiscipleTierStyle, SPECIAL_TYPE_LABELS, pushSelfNews, generateSelfNews,
  checkSwordResonanceConditions, generateSumuqin, isSumuqinRecruited, SUMUQIN_ACQUIRE, SUMUQIN_UNIQUE_ID,
  isWenyuanRecruited, generateWenyuan, checkWenyuanConditions, WENYUAN_ACQUIRE, WENYUAN_UNIQUE_ID,
  generateTransmigrator,
  getActiveTianjiaoIds, toggleTianjiaoActive, getActiveRosterLimit, saveActiveTianjiaoIds,
  getSoulCrystalCount, getSoulCrystalDomainBonus,
  getAllBiographies,
} from "../data/types";
import type { Disciple, EquipmentSlot } from "../data/types";
import { useAchievementCheck } from "../hooks/useAchievements";
import { ToastContainer } from "../components/ToastContainer";
import { useDebounceClick } from "../utils/debounce";
import SkillTreePanel from "../components/SkillTreePanel";
import ErrorBoundary from "../components/ErrorBoundary";
import TribulationModal from "../components/TribulationModal";
import ExpeditionModal from "../components/ExpeditionModal";
import ConfirmModal from "../components/ConfirmModal";
import EquipmentModal from "../components/EquipmentModal";
import GarrisonModal from "../components/GarrisonModal";
import BiographyModal from "../components/BiographyModal";
import ReincarnationHall from "../components/ReincarnationHall";
import { canAttemptTribulation, hasSkillAmongDisciples, checkExpeditionCompletion, canPromoteRank, RANK_PROMOTION, ANCIENT_BOOK_EXP, PILL_EXP, ORE_PER_POWER, ORE_COST_PER, MAX_ORE_POWER, RECALL_COST, RECALL_COOLDOWN, type ExpeditionEvent } from "../data/types";
import SpecialBadge from "../components/SpecialBadge";

/** 属性说明 tooltip — 这些加成已在修炼计算中生效！ */
const ATTR_TOOLTIPS: Record<string, string> = {
  资质: "决定修炼基础经验，资质×0.3 计入每轮修炼收益。品质越高培养价值越大。",
  性格: "修炼时已生效：激进→经验+20%、冷静→灵石消耗-50%、正直→灵石消耗-20%、谨慎→经验+10%。",
  灵根: "宗门有对应建筑时修炼经验+15%：金→炼器阁、木→灵田、水→炼丹房、火→议事厅、土→修炼室。",
  悟性: "每轮修炼经验 = (资质×0.3 + 悟性×0.4 + 5) × 各种加成，悟性越高修炼越快。",
  机缘: "影响弟子探险收益和稀有事件触发概率，每点+1%收益率。",
  特长: "弟子擅长的领域。驻守对应建筑时效率+10%，同类特长越多加成越高。",
};

const RANK_LABELS: Record<string, string> = {
  outer: "外门弟子", inner: "内门弟子", core: "核心弟子", elder: "长老",
};
const RANK_COLORS: Record<string, string> = {
  outer: "var(--ink-light)", inner: "var(--bamboo)", core: "var(--cinnabar)", elder: "var(--gold-light)",
};

/** 弟子境界体系：等级 → 境界名 */
const DISCIPLE_REALMS = [
  { minLv: 1,  name: "凡人",   icon: "🧑" },
  { minLv: 4,  name: "练气期", icon: "💨" },
  { minLv: 7,  name: "筑基期", icon: "🪨" },
  { minLv: 10, name: "金丹期", icon: "✨" },
  { minLv: 13, name: "元婴期", icon: "👶" },
  { minLv: 16, name: "化神期", icon: "🌌" },
];

function getDiscipleRealm(level: number): { name: string; icon: string } {
  let realm = DISCIPLE_REALMS[0];
  for (const r of DISCIPLE_REALMS) {
    if (level >= r.minLv) realm = r;
  }
  return realm;
}

/** 修炼每次消耗灵石（性格 冷静 → 减半） */
function getCultivationCost(level: number, personality?: string): number {
  let base = 5;
  if (level <= 3) base = 5;
  else if (level <= 6) base = 10;
  else if (level <= 9) base = 25;
  else if (level <= 12) base = 50;
  else base = 80;
  // 性格加成：冷静→成本-50%，正直→成本-20%
  if (personality === "冷静") return Math.floor(base * 0.5);
  if (personality === "正直") return Math.floor(base * 0.8);
  return base;
}

/** 计算修炼总加成倍率，返回 {倍率, 明细} */
function computeCultivationBonuses(disciple: Disciple): { multiplier: number; details: string[] } {
  const details: string[] = [];
  let mult = 1.0;

  // 1. 性格加成
  if (disciple.personality === "激进") { mult *= 1.2; details.push("性格(激进): 经验+20%"); }
  else if (disciple.personality === "谨慎") { mult *= 1.1; details.push("性格(谨慎): 经验+10%"); }
  else if (disciple.personality === "正直") { details.push("性格(正直): 灵石-20%"); }
  else if (disciple.personality === "冷静") { details.push("性格(冷静): 灵石-50%"); }

  // 2. 灵根加成：宗门有匹配建筑时+15%
  const elementToBuilding: Record<string, string[]> = {
    "金": ["forge"], "木": ["spiritField"], "水": ["alchemyRoom"],
    "火": ["sectHall"], "土": ["trainingGround"],
  };
  const matchingTypes = elementToBuilding[disciple.aptitudeElement] || [];
  const sect = storage.getSectState();
  const hasMatching = (sect.placedBuildings || []).some((b) => matchingTypes.includes(b.buildingType));
  if (hasMatching) {
    mult *= 1.15;
    details.push(`灵根(${disciple.aptitudeElement}): 建筑匹配+15%`);
  }

  // 3. 灵潮周期加成
  const tide = getTideState(storage.getGameDay());
  if (tide.phase === "surge") { mult *= tide.surgeMultiplier; details.push(`📜 准则生效期: 修炼+30%`); }
  else if (tide.phase === "ebb") { mult *= tide.ebbMultiplier; details.push(`🌑 灵衰期: 修炼-20%`); }

  return {
    multiplier: Math.round(mult * 100) / 100,
    details: details.length > 0 ? details : ["无加成"],
  };
}

/** 性格 → Emoji */
const PERSONALITY_ICON: Record<string, string> = {
  "正直": "⚖️", "冷静": "🧊", "激进": "🔥", "谨慎": "🛡️",
};
/** 灵根 → Emoji */
const ELEMENT_ICON: Record<string, string> = {
  "金": "⚜️", "木": "🌿", "水": "💧", "火": "🔥", "土": "⛰️",
};
/** 特长 → Emoji */
const SPECIALTY_ICON: Record<string, string> = {
  "炼丹": "🧪", "炼器": "⚒️", "管理": "📋", "战斗": "🗡️",
};

/** 根据宗门等级可招募的弟子最高品阶 */
function maxRecruitRank(sectLevel: number): "outer" | "inner" | "core" | "elder" {
  if (sectLevel >= 7) return "elder";
  if (sectLevel >= 5) return "core";
  if (sectLevel >= 3) return "inner";
  return "outer";
}

export default function DisciplePage() {
  const navigate = useNavigate();
  const [disciples, setDisciples] = useState<Disciple[]>([]);
  const [recruitOption, setRecruitOption] = useState<Disciple | null>(null);
  const [showRecruitModal, setShowRecruitModal] = useState(false);  // 弹窗显隐，与候选数据分离
  const [isPityRecruit, setIsPityRecruit] = useState(false);  // 当前弹窗是否触发保底
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [lastCultivation, setLastCultivation] = useState<{ id: string; expGain: number; details: string[] } | null>(null);
  const [coolingDown, setCoolingDown] = useState<Set<string>>(new Set());
  // 召回冷却持久化到 localStorage（防切页面丢失）
  const [recallCooldown, setRecallCooldown] = useState<Set<string>>(() => {
    const raw = localStorage.getItem("game_recall_cooldown");
    if (!raw) return new Set<string>();
    try {
      const map: Record<string, number> = JSON.parse(raw);
      const now = Date.now();
      const active = new Set<string>();
      for (const [id, end] of Object.entries(map)) {
        if (end > now) active.add(id);
      }
      return active;
    } catch { return new Set<string>(); }
  });

  /** 持久化召回冷却到 localStorage：添加冷却（同时写入结束时间） */
  const addRecallCooldown = (id: string, endTime: number) => {
    setRecallCooldown((prev) => new Set(prev).add(id));
    const raw = localStorage.getItem("game_recall_cooldown");
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    map[id] = endTime;
    localStorage.setItem("game_recall_cooldown", JSON.stringify(map));
  };

  /** 清除单个召回冷却 */
  const removeRecallCooldown = (id: string) => {
    setRecallCooldown((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    const raw = localStorage.getItem("game_recall_cooldown");
    if (!raw) return;
    const map: Record<string, number> = JSON.parse(raw);
    delete map[id];
    localStorage.setItem("game_recall_cooldown", JSON.stringify(map));
  };
  const [processing, setProcessing] = useState(false);
  const [skillTreeDisciple, setSkillTreeDisciple] = useState<Disciple | null>(null);
  const [tribulationDisciple, setTribulationDisciple] = useState<Disciple | null>(null);
  const [tribMsg, setTribMsg] = useState("");
  const [expeditionDisciple, setExpeditionDisciple] = useState<Disciple | null>(null);
  const [expMsg, setExpMsg] = useState("");
  const [currentEvent, setCurrentEvent] = useState<{ event: ExpeditionEvent; discipleName: string } | null>(null);
  // 确认弹窗状态
  const [confirmRecall, setConfirmRecall] = useState<Disciple | null>(null);
  const [confirmDismiss, setConfirmDismiss] = useState<Disciple | null>(null);
  const [garrisonDisciple, setGarrisonDisciple] = useState<Disciple | null>(null);
  const [showBiography, setShowBiography] = useState(false);
  const [showHall, setShowHall] = useState(false);
  // 招募刷新计数
  const [freeRefreshes, setFreeRefreshes] = useState(() => {
    const raw = localStorage.getItem("game_recruit_refresh_date");
    const today = new Date().toISOString().slice(0, 10);
    if (raw === today) {
      return Number(localStorage.getItem("game_recruit_refresh_count") ?? "0");
    }
    return 0;
  });
  const { toasts, check: checkAchievements, dismissToast } = useAchievementCheck();
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const [equipDisciple, setEquipDisciple] = useState<Disciple | null>(null);
  const [equipInitialSlot, setEquipInitialSlot] = useState<EquipmentSlot | null>(null);

  // ── 剑意共鸣奇遇（苏慕晴获取流程） ──
  const hasSumuqin = isSumuqinRecruited(disciples);
  const swordEventDone = localStorage.getItem("game_sword_resonance_done") === "true";
  const canTriggerSword = !hasSumuqin && !swordEventDone;
  const swordCond = checkSwordResonanceConditions(
    storage.getSectState().level,
    (storage.getDailyStats(new Date().toISOString().slice(0, 10)) || { maxCombo: 0 }).maxCombo,
    disciples.filter((d) => d.specialType === "qicai").length,
  );
  const [swordMsg, setSwordMsg] = useState("");

  const handleSwordRecruit = () => {
    const sect = storage.getSectState();
    if (sect.spiritStones < SUMUQIN_ACQUIRE.costStones) {
      setSwordMsg(`灵石不足！需要 ${SUMUQIN_ACQUIRE.costStones}💎`);
      setTimeout(() => setSwordMsg(""), 3000);
      return;
    }
    if (sect.ancientBooks < SUMUQIN_ACQUIRE.costBooks) {
      setSwordMsg(`古籍不足！需要 ${SUMUQIN_ACQUIRE.costBooks} 本`);
      setTimeout(() => setSwordMsg(""), 3000);
      return;
    }
    // 扣除消耗
    sect.spiritStones -= SUMUQIN_ACQUIRE.costStones;
    sect.ancientBooks -= SUMUQIN_ACQUIRE.costBooks;
    storage.saveSectState(sect);
    // 生成苏慕晴
    const existingNames = new Set(disciples.map((d) => d.name));
    const smq = generateSumuqin(existingNames);
    const updated = [...disciples, smq];
    saveDisciples(updated);
    localStorage.setItem("game_sword_resonance_done", "true");
    const hist = JSON.parse(localStorage.getItem("game_reprint_history") || "[]");
    if (smq.specialUniqueId && !hist.includes(smq.specialUniqueId)) {
      hist.push(smq.specialUniqueId);
      localStorage.setItem("game_reprint_history", JSON.stringify(hist));
    }
    setSwordMsg(`⭐ 剑心天骄「${smq.name}」加入宗门！`);
    setTimeout(() => setSwordMsg(""), 4000);
    showMsg(`⭐ 剑心天骄「${smq.name}」加入宗门！`, "success");
    pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: smq.name }));
  };

  // 轮回赠送：检测到飞升标记则自动添加1次免费奇才招募
  useEffect(() => {
    const gift = localStorage.getItem("game_reincarnation_qicai");
    if (gift === "true" && disciples.length > 0) {
      const existingNames = new Set(disciples.map((d) => d.name));
      const qicai = generateDisciple(true, existingNames);
      qicai.recruitCost = 0;
      const updated = [...disciples, qicai];
      saveDisciples(updated);
      localStorage.removeItem("game_reincarnation_qicai");
      showMsg(`🎉 轮回馈赠！奇才修士「${qicai.name}」加入宗门`, "success");
      pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: qicai.name }));
    }
  }, [disciples.length]);

  // 轮回保底说明
  const [showPityInfo, setShowPityInfo] = useState(false);

  useEffect(() => {
    const all = storage.getDisciples();
    // 检查是否有已完成任务的弟子
    let changed = false;
    const updated = all.map((d) => {
      const result = checkExpeditionCompletion(d, all);
      if (result) {
        changed = true;
        // 发放奖励
        const sect = storage.getSectState();
        sect.spiritStones += result.reward.spiritStones;
        sect.materials.ore += result.reward.ore;
        sect.materials.herb += result.reward.herb;
        sect.ancientBooks += result.reward.ancientBooks;
        storage.saveSectState(sect);
        setExpMsg(`${d.name} 寻访归来！获得 💎+${result.reward.spiritStones} ⛏+${result.reward.ore} 🌿+${result.reward.herb}${result.reward.ancientBooks > 0 ? ` 📚+${result.reward.ancientBooks}` : ""}`);
        setTimeout(() => setExpMsg(""), 5000);
        // 奇遇弹窗
        if (result.event) {
          setCurrentEvent({ event: result.event, discipleName: d.name });
          // 转世者发现事件 → 自动生成转世者
          if (result.event.id === "transmigrator_found") {
            const existingNames = new Set(updated.map((dd) => dd.name));
            const tm = generateTransmigrator(existingNames);
            setTimeout(() => {
              const cur = storage.getDisciples();
              storage.saveDisciples([...cur, tm]);
              setDisciples([...cur, tm]);
              setMessage({ text: `🌀 转世者「${tm.name}」加入宗门！（${tm.trait === "t_pastlife" ? "刷题型·每日4次自动回忆" : "经营型·驻守消耗-10%"}）`, type: "success" });
              setTimeout(() => setMessage(null), 5000);
              pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: tm.name }));
            }, 500);
          }
        }
        return result.updated;
      }
      return d;
    });
    if (changed) {
      storage.saveDisciples(updated);
      setDisciples(updated);
    } else {
      setDisciples(all);
    }
    // ── 开局赠送苏慕晴（新玩家自动获取） ──
    if (all.length === 0 && !localStorage.getItem("game_sumuqin_gift")) {
      const existingNames = new Set<string>();
      const smq = generateSumuqin(existingNames);
      storage.saveDisciples([smq]);
      setDisciples([smq]);
      localStorage.setItem("game_sumuqin_gift", "true");
      // 记录到复刻池历史
      const hist = JSON.parse(localStorage.getItem("game_reprint_history") || "[]");
      if (smq.specialUniqueId && !hist.includes(smq.specialUniqueId)) {
        hist.push(smq.specialUniqueId);
        localStorage.setItem("game_reprint_history", JSON.stringify(hist));
      }
      setMessage({ text: `⭐ 天骄「${smq.name}」随你踏上修行之路`, type: "success" });
      setTimeout(() => setMessage(null), 4000);
      pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: smq.name }));
    }
  }, []);

  const showMsg = (text: string, type: "success" | "error") => {
    setMessage({ text, type });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setMessage(null), 2500);
  };

  const saveDisciples = (d: Disciple[]) => {
    setDisciples(d);
    storage.saveDisciples(d);
  };

  const handleRecruit = () => {
    if (processing) return;
    setProcessing(true);
    setTimeout(() => setProcessing(false), 300);
    const sect = storage.getSectState();
    const maxRank = maxRecruitRank(sect.level);
    const rankOrder = ["outer", "inner", "core", "elder"];

    // 先递增，再判定：第30次招募时计数正好=30，触发保底
    storage.incrementRecruitCount();
    const recruitCount = storage.getRecruitCount();
    const isPity = recruitCount >= 30;

    // 收集已有弟子名字用于防重名
    const existingNames = new Set(disciples.map((d) => d.name));

    let candidate: Disciple;
    if (isPity) {
      candidate = generateDisciple(true, existingNames); // 强制出奇才
      candidate.recruitCost = 0;          // 保底免费招募
      storage.resetRecruitCount();        // 保底触发，计数归零
    } else {
      candidate = generateDisciple(false, existingNames);
    }

    // 品阶上限过滤
    while (rankOrder.indexOf(candidate.rank) > rankOrder.indexOf(maxRank)) {
      candidate = isPity ? generateDisciple(true, existingNames) : generateDisciple(false, existingNames);
      if (isPity) candidate.recruitCost = 0; // 重新生成后也保持免费
    }

    setIsPityRecruit(isPity);
    setShowRecruitModal(true);
    setRecruitOption(candidate);
  };

  const openRecruitModal = () => {
    if (recruitOption) {
      // 已有候选人未招募/未刷新，直接打开弹窗
      setShowRecruitModal(true);
    } else {
      handleRecruit();
    }
  };

  const handleRefreshRecruit = () => {
    if (!recruitOption) return;
    const today = new Date().toISOString().slice(0, 10);
    const savedDate = localStorage.getItem("game_recruit_refresh_date");
    let count = 0;
    if (savedDate === today) {
      count = Number(localStorage.getItem("game_recruit_refresh_count") ?? "0");
    }

    // 免费次数：基础1次
    const maxFree = 1;
    if (count < maxFree) {
      // 免费刷新
      count += 1;
      localStorage.setItem("game_recruit_refresh_date", today);
      localStorage.setItem("game_recruit_refresh_count", String(count));
      setFreeRefreshes(count);
      handleRecruit();
      showMsg(`🔄 免费刷新（今日剩余 ${maxFree - count} 次）`, "success");
      return;
    }

    // 付费刷新
    const refreshCost = 10;
    const sect = storage.getSectState();
    if (sect.spiritStones < refreshCost) {
      showMsg(`灵石不足！刷新需要 ${refreshCost}💎，当前 ${sect.spiritStones}💎`, "error");
      setShowRecruitModal(false);
      setRecruitOption(null);  // 灵石不足时自动关闭弹窗
      return;
    }
    sect.spiritStones -= refreshCost;
    storage.saveSectState(sect);
    handleRecruit();
    showMsg(`🔄 消耗 ${refreshCost}💎 刷新`, "success");
  };

  const confirmRecruit = () => {
    if (processing) return;
    setProcessing(true);
    setTimeout(() => setProcessing(false), 300);
    if (!recruitOption) return;
    const sect = storage.getSectState();
    if (sect.spiritStones < recruitOption.recruitCost) {
      showMsg(`灵石不足！需要 ${recruitOption.recruitCost} 灵石，当前 ${sect.spiritStones}`, "error");
      return;
    }
    sect.spiritStones -= recruitOption.recruitCost;
    storage.saveSectState(sect);
    const updated = [...disciples, recruitOption];
    saveDisciples(updated);
    showMsg(`加入宗门！ ${recruitOption.name} 加入宗门！`, "success");
    checkAchievements(storage.getCumulativeStats());
    // 奇才/天骄招募触发传闻
    if (recruitOption.specialType === "qicai" || recruitOption.specialType === "tianjiao") {
      pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: recruitOption.name }));
    }
    setRecruitOption(null);
    setShowRecruitModal(false);
  };

  const handleTrain = (id: string) => {
    if (processing) return;
    // 冷却检查
    if (coolingDown.has(id)) {
      showMsg("该弟子正在调息中，请稍后再试", "error");
      return;
    }
    setProcessing(true);
    setTimeout(() => setProcessing(false), 300);
    const sect = storage.getSectState();
    const disciple = disciples.find((d) => d.id === id);
    if (!disciple || disciple.status !== "idle") return;

    // 计算各种加成
    const bonuses = computeCultivationBonuses(disciple);
    const cost = getCultivationCost(disciple.level, disciple.personality);

    if (sect.spiritStones < cost) {
      showMsg(`灵石不足！修炼需要 ${cost} 灵石，当前 ${sect.spiritStones}`, "error");
      return;
    }

    // 扣除灵石
    sect.spiritStones -= cost;
    storage.saveSectState(sect);

    const updated = disciples.map((d) => {
      if (d.id !== id) return d;
      // 修炼成长：基础经验 × 所有加成
      const baseExp = d.talent * 0.3 + d.comprehension * 0.4 + 5;
      const finalExp = Math.round(baseExp * bonuses.multiplier);
      let newExp = d.exp + finalExp;
      let newLevel = d.level;
      let newExpToNext = d.expToNext;
      let leveled = false;
      while (newExp >= newExpToNext) {
        newExp -= newExpToNext;
        newLevel += 1;
        newExpToNext = Math.round(newExpToNext * 2.0);
        leveled = true;
      }
      if (leveled) {
        const oldRealm = getDiscipleRealm(d.level).name;
        const newRealm = getDiscipleRealm(newLevel).name;
        if (oldRealm !== newRealm) {
          showMsg(`${d.name} 突破至 ${newRealm}！`, "success");
        }
      }
      // 记录本次修炼详情
      setLastCultivation({ id: d.id, expGain: finalExp, details: bonuses.details });
      return { ...d, exp: newExp, level: newLevel, expToNext: newExpToNext, status: "idle" as const };
    });
    saveDisciples(updated);

    // 设置冷却（3秒）
    setCoolingDown((prev) => new Set(prev).add(id));
    setTimeout(() => {
      setCoolingDown((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 5000); // 冷却5秒，防止狂点升级太快
  };

  const handleDismiss = (id: string) => {
    // 永不淘汰：改为转岗（重置为外门Lv.1 + 清空技能），不是遣散
    const d = disciples.find((x) => x.id === id);
    if (!d) return;
    setConfirmDismiss(d);
  };

  const doDismiss = (d: Disciple) => {
    const updated = disciples.map((disc) => {
      if (disc.id !== d.id) return disc;
      return {
        ...disc,
        rank: "outer" as const,
        level: 1,
        exp: 0,
        expToNext: 30,
        skills: [],
        skillPoints: 0,
        tribulationCooldown: undefined,
        status: "idle" as const,
      };
    });
    saveDisciples(updated);
    showMsg(`🔄 ${d.name} 已转岗为外门弟子，技能点已清空`, "success");
    setConfirmDismiss(null);
  };

  /** 召回外出寻访弟子 — 直接执行，跳过确认弹窗 */
  const handleRecall = (d: Disciple) => {
    const duration = (d.missionDuration ?? 60) as 30 | 60 | 120 | 600 | 1440;
    if (recallCooldown.has(d.id)) { showMsg(`${d.name} 正在调息，稍后再试`, "error"); return; }
    const sect = storage.getSectState();
    const cost = RECALL_COST[duration] ?? RECALL_COST[30];
    if (sect.spiritStones < cost) {
      showMsg(`灵石不足！召回路费需要 ${cost}💎（当前 ${sect.spiritStones}💎）`, "error");
      return;
    }
    doRecall(d);
  };

  const doRecall = (d: Disciple) => {
    const duration = (d.missionDuration ?? 60) as 30 | 60 | 120 | 600 | 1440;
    const sect = storage.getSectState();
    const cost = RECALL_COST[duration] ?? RECALL_COST[30];
    if (sect.spiritStones < cost) {
      showMsg(`灵石不足（${sect.spiritStones}💎）！召回路费需要 ${cost}💎`, "error");
      setConfirmRecall(null);
      return;
    }

    // 扣除路费
    sect.spiritStones -= cost;
    // 结算全额奖励（长线按比例折算）
    const hasFld_b1 = hasSkillAmongDisciples(disciples, "fld_b1");
    const hasFld_b2 = hasSkillAmongDisciples(disciples, "fld_b2");
    const hasFld_u1 = hasSkillAmongDisciples(disciples, "fld_u1");

    // 长线任务按进度折算
    let progressRatio = 1;
    if (duration > 120 && d.missionEndTime) {
      const elapsed = Date.now() - (d.missionEndTime - duration * 60 * 1000);
      const total = duration * 60 * 1000;
      progressRatio = Math.max(0, Math.min(1, elapsed / total));
    }

    const luckMult = 1 + (d.luck - 50) / 200;
    const rawMult = duration / 60;
    const diminishingMult = duration <= 120 ? rawMult : 2 + (rawMult - 2) * 0.35;
    const finalMult = diminishingMult * (duration > 120 ? progressRatio : 1);
    let stones = Math.round((5 + Math.random() * 10) * finalMult * luckMult);
    let ore = Math.round((1 + Math.random() * 3) * finalMult * luckMult);
    let herb = Math.round((1 + Math.random() * 3) * finalMult * luckMult);
    if (hasFld_b1) { ore = Math.round(ore * 1.2); herb = Math.round(herb * 1.2); }
    const books = (hasFld_b2 && Math.random() < 0.3) ? 1 + Math.floor(Math.random() * 2) : 0;
    if (hasFld_u1 && d.luck > 60 && Math.random() < 0.4) {
      stones = Math.round(stones * 1.5);
      ore = Math.round(ore * 1.3);
      herb = Math.round(herb * 1.3);
    }
    sect.spiritStones += Math.max(1, stones);
    sect.materials.ore += Math.max(0, ore);
    sect.materials.herb += Math.max(0, herb);
    sect.ancientBooks += books;
    storage.saveSectState(sect);

    // 清除寻访状态
    const updated = disciples.map((x) => x.id === d.id
      ? { ...x, status: "idle" as const, missionEndTime: undefined, missionDuration: undefined }
      : x);
    saveDisciples(updated);
    setDisciples(updated);

    // 设置召回冷却（长线按进度折算，不设冷却）
    const cooldownMs = RECALL_COOLDOWN[duration] ?? RECALL_COOLDOWN[30];
    if (cooldownMs > 0) {
      addRecallCooldown(d.id, Date.now() + cooldownMs);
      setTimeout(() => { removeRecallCooldown(d.id); }, cooldownMs);
    }

    showMsg(`🔙 ${d.name} 已召回！获得 💎+${Math.max(1,stones)} ⛏+${Math.max(0,ore)} 🌿+${Math.max(0,herb)}${books > 0 ? ` 📚+${books}` : ""}（路费 -${cost}💎）`, "success");
    setConfirmRecall(null);
  };

  const maxDisciples = (() => { const s = storage.getSectState(); return s.level + 2; })();

  // ── 一键修炼：只对托管弟子执行 ──
  const handleTrainAll = () => {
    const sect = storage.getSectState();
    let totalCost = 0;
    let trainedCount = 0;

    // 只对已托管的空闲弟子修炼
    const autoDiscs = disciples.filter((d) => autoIds.has(d.id) && d.status === "idle" && !coolingDown.has(d.id));
    if (autoDiscs.length === 0) {
      showMsg("没有托管中的空闲弟子，先给弟子点⭐托管", "error");
      return;
    }
    for (const d of autoDiscs) {
      const cost = getCultivationCost(d.level, d.personality);
      totalCost += cost;
    }
    if (sect.spiritStones < totalCost) {
      showMsg(`灵石不足！一键修炼 ${autoDiscs.length} 名托管弟子需要 ${totalCost}💎，当前 ${sect.spiritStones}💎`, "error");
      return;
    }

    sect.spiritStones -= totalCost;
    storage.saveSectState(sect);

    const updated = disciples.map((d) => {
      if (!autoIds.has(d.id) || d.status !== "idle" || coolingDown.has(d.id)) return d;
      const bonuses = computeCultivationBonuses(d);
      let newExp = d.exp + bonuses.expGain;
      let newLevel = d.level;
      let newExpToNext = d.expToNext;
      while (newExp >= newExpToNext) {
        newExp -= newExpToNext;
        newLevel += 1;
        newExpToNext = Math.round(newExpToNext * 2.0);
      }
      trainedCount++;
      return { ...d, exp: newExp, level: newLevel, expToNext: newExpToNext };
    });

    saveDisciples(updated);
    setDisciples(updated);
    showMsg(`🧘 一键修炼完成！${trainedCount} 名托管弟子修炼，消耗 ${totalCost}💎`, "success");
  };

  // ── 弟子自动托管状态（localStorage） ──
  const [autoIds, setAutoIds] = useState<Set<string>>(() => {
    const raw = localStorage.getItem("game_disciple_auto");
    return new Set<string>(raw ? JSON.parse(raw) : []);
  });

  const toggleAuto = (id: string) => {
    setAutoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      localStorage.setItem("game_disciple_auto", JSON.stringify([...next]));
      return next;
    });
  };

  // 页面加载时：托管弟子自动修炼一次
  useEffect(() => {
    if (autoIds.size === 0) return;
    const sect = storage.getSectState();
    let totalCost = 0;
    const autoDiscs = disciples.filter((d) => autoIds.has(d.id) && d.status === "idle" && !coolingDown.has(d.id));
    if (autoDiscs.length === 0) return;
    for (const d of autoDiscs) totalCost += getCultivationCost(d.level, d.personality);
    if (sect.spiritStones < totalCost) return; // 灵石不够就不自动

    sect.spiritStones -= totalCost;
    storage.saveSectState(sect);

    const updated = disciples.map((d) => {
      if (!autoIds.has(d.id) || d.status !== "idle" || coolingDown.has(d.id)) return d;
      const bonuses = computeCultivationBonuses(d);
      let newExp = d.exp + bonuses.expGain;
      let newLevel = d.level;
      let newExpToNext = d.expToNext;
      while (newExp >= newExpToNext) {
        newExp -= newExpToNext;
        newLevel += 1;
        newExpToNext = Math.round(newExpToNext * 2.0);
      }
      return { ...d, exp: newExp, level: newLevel, expToNext: newExpToNext };
    });
    saveDisciples(updated);
    setDisciples(updated);
    setLastCultivation({ id: "auto", expGain: 0, details: [] });
  }, [autoIds]);

  /** 一键派遣：批量分配空闲弟子外出寻访 */
  const [showBatchModal, setShowBatchModal] = useState(false);
  const handleBatchDispatch = (mode: "均衡" | "离线") => {
    const idle = disciples.filter((d) => d.status === "idle" && d.rank !== "outer" && !d.garrisonBuilding);
    if (idle.length === 0) { showMsg("没有可用弟子（需内门以上且未驻守）", "error"); setShowBatchModal(false); return; }

    const sect = storage.getSectState();
    let totalCost = 0;
    const updated = disciples.map((d) => {
      if (d.status !== "idle") return d;
      if (d.rank === "outer") return d;
      let dur: number;
      let taskType: string = "典籍寻访";
      if (mode === "离线") {
        dur = d.rank === "inner" ? 600 : 1440; // 内门10h，核心+长老24h
      } else {
        // 均衡模式：特长匹配 + 填短档
        if (d.specialties?.includes("战斗")) taskType = d.level >= 5 ? "秘境剿匪" : "矿脉探索";
        else if (d.specialties?.includes("炼丹")) taskType = "灵草采集";
        else taskType = "典籍寻访";
        dur = d.rank === "elder" || d.rank === "core" ? 120 : 60;
      }
      const cost = dur <= 120 ? (dur === 30 ? 3 : dur === 60 ? 5 : 10) : (dur === 600 ? 20 : 30);
      totalCost += cost;
      if (sect.spiritStones < totalCost) return d; // 灵石不够就跳过
      return {
        ...d,
        status: "mission" as const,
        missionEndTime: Date.now() + dur * 60 * 1000,
        missionDuration: dur,
        missionType: taskType as any,
      };
    });
    if (totalCost > 0) {
      sect.spiritStones -= totalCost;
      storage.saveSectState(sect);
    }
    const sent = updated.filter((d) => d.status === "mission").length - disciples.filter((d) => d.status === "mission").length;
    saveDisciples(updated);
    showMsg(`🚀 一键派遣完成！${sent} 名弟子已出发（路费 -${totalCost}💎）`, "success");
    setShowBatchModal(false);
  };

  // ── 建筑满员引导提示 ──
  const buildFullTip = (() => {
    const sects = storage.getSectState();
    const buildings = sects.placedBuildings || [];
    if (buildings.length === 0) return null;
    const garrCount = buildings.filter((b: any) => b.garrisonDiscipleId).length;
    const allFull = garrCount >= buildings.length;
    const idleFree = disciples.filter((d) => d.status === "idle" && !d.garrisonBuilding).length;
    if (!allFull || idleFree === 0) return null;
    return `🏗️ 当前${idleFree}名空闲弟子，所有建筑已满员。可建造更多灵田/藏经阁安排驻守`;
  })();

  // ── 提取自卡片按钮的内联函数 ──
  const handleAncientBookCultivate = (d: Disciple) => {
    const sect = storage.getSectState();
    if (sect.ancientBooks < 1) { showMsg(`古籍不足！当前拥有 ${sect.ancientBooks} 本`, "error"); return; }
    const expGain = ANCIENT_BOOK_EXP * (d.trait === "t_insight" ? 1.2 : 1);
    sect.ancientBooks -= 1;
    storage.saveSectState(sect);
    let newExp = d.exp + expGain;
    let newLevel = d.level;
    let newExpToNext = d.expToNext;
    while (newExp >= newExpToNext) {
      newExp -= newExpToNext;
      newLevel += 1;
      newExpToNext = Math.round(newExpToNext * 2.0);
    }
    const updated = disciples.map((x) => x.id === d.id
      ? { ...x, exp: newExp, level: newLevel, expToNext: newExpToNext } : x);
    saveDisciples(updated);
    setDisciples(updated);
    showMsg(`📖 悟道完成！${d.name} 修为+${Math.round(expGain)}`, "success");
  };
  const handlePillFeed = (d: Disciple) => {
    const sect = storage.getSectState();
    if (sect.materials.pill < 1) { showMsg(`丹药不足！当前拥有 ${sect.materials.pill} 枚`, "error"); return; }
    const expGain = PILL_EXP * (d.trait === "t_alchemy" ? 1.3 : 1);
    sect.materials.pill -= 1;
    storage.saveSectState(sect);
    let newExp = d.exp + expGain;
    let newLevel = d.level;
    let newExpToNext = d.expToNext;
    while (newExp >= newExpToNext) {
      newExp -= newExpToNext;
      newLevel += 1;
      newExpToNext = Math.round(newExpToNext * 2.0);
    }
    const updated = disciples.map((x) => x.id === d.id
      ? { ...x, exp: newExp, level: newLevel, expToNext: newExpToNext } : x);
    saveDisciples(updated);
    setDisciples(updated);
    showMsg(`💊 ${d.name} 服用了悟道丹，修为+${Math.round(expGain)}`, "success");
  };
  const handleOreTemper = (d: Disciple) => {
    const sect = storage.getSectState();
    if (d.permanentPower >= MAX_ORE_POWER) { showMsg(`${d.name} 矿石淬体已达上限(${MAX_ORE_POWER})`, "error"); return; }
    const oreCost = ORE_COST_PER;
    if (sect.materials.ore < oreCost) { showMsg(`矿石不足！需要 ${oreCost} 块（当前 ${sect.materials.ore}）`, "error"); return; }
    sect.materials.ore -= oreCost;
    storage.saveSectState(sect);
    const updated = disciples.map((x) => x.id === d.id
      ? { ...x, permanentPower: Math.min(MAX_ORE_POWER, x.permanentPower + ORE_PER_POWER) } : x);
    saveDisciples(updated);
    setDisciples(updated);
    showMsg(`⛏ ${d.name} 淬体完成！永久战力+${ORE_PER_POWER}`, "success");
  };
  const handlePromote = (d: Disciple) => {
    const sect = storage.getSectState();
    const prom = canPromoteRank(d, sect);
    if (!prom) { showMsg("无法晋升", "error"); return; }
    if (!prom.ok) { showMsg(prom.reason, "error"); return; }
    sect.ancientBooks -= prom.cost.books;
    sect.materials.pill -= prom.cost.pills;
    if (prom.cost.ore) sect.materials.ore -= prom.cost.ore;
    sect.spiritStones -= prom.cost.stones;
    storage.saveSectState(sect);
    const updated = disciples.map((x) =>
      x.id === d.id ? { ...x, rank: prom.nextRank } : x
    );
    saveDisciples(updated);
    showMsg(`🎉 ${d.name} 晋升为${RANK_PROMOTION[prom.nextRank]?.label || prom.nextRank}弟子！`, "success");
  };

  return (
    <div className="disciple-page">
      <ErrorBoundary fallback={
        <div style={{ padding: 20, textAlign: "center", color: "var(--color-cinnabar)", fontSize: 13 }}>
          ⚠️ 弟子页面渲染出错，请刷新页面重试
        </div>
      }>
      <ToastContainer toasts={toasts} dismiss={dismissToast} />
      <div className="disciple-header">
        <button className="btn-back" onClick={() => navigate("/")}>← 返回首页</button>
        <h2>🧑‍🎓 弟子</h2>
        <span className="disciple-count">{disciples.length} 名</span>
        <button onClick={handleTrainAll}
          style={{
            marginLeft: 8, padding: "6px 12px", borderRadius: 6,
            border: "1.5px solid var(--color-azurite)", background: "rgba(45,80,117,0.1)", color: "var(--color-azurite)",
            fontSize: 11, fontWeight: 600, cursor: "pointer",
          }}
          title="一键修炼所有⭐托管弟子，外门杂役不受影响">
          🧘 一键修炼
        </button>
        <button onClick={() => setShowBatchModal(true)}
          style={{
            marginLeft: 4, padding: "6px 12px", borderRadius: 6,
            border: "1.5px solid var(--color-bamboo)", background: "#e1f5e8", color: "var(--color-bamboo)",
            fontSize: 11, fontWeight: 600, cursor: "pointer",
          }}
          title="一键派遣空闲弟子外出寻访（内门以上）">
          🚀 一键派遣
        </button>
        <span style={{
          marginLeft: 8, fontSize: 11, color: "var(--color-azurite)",
          padding: "4px 8px", borderRadius: 4, background: "var(--paper-light)",
        }}>
          道心 ×{getDaoXinMultiplier().toFixed(2)}
        </span>
      </div>

      {/* 自动挂机产出信息 */}
      {disciples.length > 0 && (
        <div className="signin-alert" style={{ background: "var(--paper-light)", borderColor: "var(--color-azurite)", color: "var(--color-azurite)", marginBottom: 12, fontSize: 12 }}>
          🧑‍🎓 弟子自动挂机每小时产出：
          {Object.entries(DISCIPLE_IDLE_YIELD).map(([rank, yield_]) => {
            const cnt = disciples.filter((d) => d.rank === rank).length;
            if (cnt === 0) return null;
            const label = { outer: "外门", inner: "内门", core: "核心", elder: "长老" }[rank] || rank;
            return (
              <span key={rank} style={{ marginLeft: 8 }}>
                {label}×{cnt}
                {yield_.spiritStones > 0 && <span> 💎{yield_.spiritStones}/h</span>}
                {yield_.herb > 0 && <span> 🌿{yield_.herb}/h</span>}
              </span>
            );
          })}
          <div style={{ fontSize: 10, color: "var(--ink-light)", marginTop: 2 }}>离线也累积，上限24小时，上线自动领取</div>
        </div>
      )}

      {/* 建筑满员引导提示 */}
      {buildFullTip && (
        <div style={{
          padding: "8px 12px", marginBottom: 10, borderRadius: 6,
          background: "#fff8e6", border: "1px solid #f0c040", color: "#8a6d00",
          fontSize: 12, lineHeight: 1.5,
        }}>
          {buildFullTip}
        </div>
      )}

      {/* ── 剑意共鸣 — 苏慕晴·剑心天骄 获取入口 ── */}
      {canTriggerSword && swordCond.ok && (
        <div style={{
          marginBottom: 12, padding: "14px 16px", borderRadius: 8,
          background: "linear-gradient(135deg, rgba(212,160,23,0.12), rgba(212,160,23,0.04))",
          border: "2px solid #D4A017",
          boxShadow: "0 0 16px rgba(212,160,23,0.25)",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <span style={{ fontSize: 28 }}>⭐</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: "#D4A017" }}>剑意共鸣</div>
              <div style={{ fontSize: 11, color: "var(--ink-tip-light)" }}>
                一位天资绝世的剑修感应到了你的召唤……
              </div>
            </div>
          </div>
          <div style={{ fontSize: 11, color: "var(--ink-text-normal)", lineHeight: 1.6, marginBottom: 10 }}>
            苏慕晴·剑心天骄 — 天生剑骨，资质150，自带3条专属词条。<br/>
            结缘条件：消耗{SUMUQIN_ACQUIRE.costStones}💎 + {SUMUQIN_ACQUIRE.costBooks}本古籍
            <span style={{ color: "var(--color-bamboo)", fontWeight: 600, marginLeft: 6 }}>（条件已满足）</span>
          </div>
          {swordMsg ? (
            <div style={{ fontSize: 12, color: swordMsg.includes("加入") ? "var(--color-bamboo)" : "var(--color-cinnabar)", fontWeight: 600 }}>
              {swordMsg}
            </div>
          ) : hasSumuqin ? (
            <div style={{ fontSize: 12, color: "var(--color-bamboo)", fontWeight: 600 }}>
              ✅ 苏慕晴已在宗门
            </div>
          ) : (
            <button onClick={handleSwordRecruit}
              style={{
                padding: "8px 24px", borderRadius: 6, border: "none",
                background: "linear-gradient(135deg, #D4A017, #F5D06A)", color: "#3d2e00",
                fontWeight: 700, fontSize: 13, cursor: "pointer",
                boxShadow: "0 2px 8px rgba(212,160,23,0.3)",
              }}>
              ⭐ 结缘 · 剑心天骄
            </button>
          )}
        </div>
      )}
      {canTriggerSword && !swordCond.ok && (
        <div style={{
          marginBottom: 12, padding: "10px 14px", borderRadius: 6,
          background: "var(--paper-light)", border: "1px dashed #D4A017",
          fontSize: 11, color: "var(--ink-tip-light)",
        }}>
          <span style={{ fontWeight: 600, color: "#D4A017" }}>⭐ 剑心天骄·苏慕晴</span>
          — 获取条件未满足：
          <ul style={{ margin: "4px 0 0 14px", padding: 0, lineHeight: 1.7 }}>
            {swordCond.reasons.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </div>
      )}

      {/* ── 文渊·文书天骄 解锁任务链 ── */}
      {hasSumuqin && !isWenyuanRecruited(disciples) && (() => {
        const cum = storage.getCumulativeStats();
        const sect = storage.getSectState();
        const wyCond = checkWenyuanConditions(disciples, cum, sect.spiritStones, sect.ancientBooks);
        const items = [
          { label: "拥有苏慕晴", cur: 1, max: 1, ok: true },
          { label: "累计答题", cur: cum.totalAnswered, max: WENYUAN_ACQUIRE.totalAnswered, ok: cum.totalAnswered >= WENYUAN_ACQUIRE.totalAnswered },
          { label: "奇才弟子", cur: disciples.filter((d) => d.specialType === "qicai").length, max: WENYUAN_ACQUIRE.needQicaiCount, ok: disciples.filter((d) => d.specialType === "qicai").length >= WENYUAN_ACQUIRE.needQicaiCount },
          { label: "连击峰值", cur: cum.maxComboEver, max: WENYUAN_ACQUIRE.peakCombo, ok: cum.maxComboEver >= WENYUAN_ACQUIRE.peakCombo },
          { label: "灵石", cur: sect.spiritStones, max: WENYUAN_ACQUIRE.costStones, ok: sect.spiritStones >= WENYUAN_ACQUIRE.costStones },
          { label: "古籍", cur: sect.ancientBooks, max: WENYUAN_ACQUIRE.costBooks, ok: sect.ancientBooks >= WENYUAN_ACQUIRE.costBooks },
        ];
        const done = items.filter((i) => i.ok).length;
        return (
          <div style={{
            marginBottom: 12, padding: "12px 16px", borderRadius: 6,
            background: wyCond.ok ? "rgba(45,80,117,0.08)" : "var(--paper-light)",
            border: wyCond.ok ? "2px solid var(--color-azurite)" : "1.5px dashed var(--color-azurite)",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <span style={{ fontSize: 16 }}>📜</span>
              <span style={{ fontWeight: 600, fontSize: 13, color: "var(--color-azurite)" }}>
                文渊·文书天骄 解锁 ({done}/{items.length})
              </span>
            </div>
            <div style={{ height: 4, borderRadius: 2, background: "var(--progress-track)", marginBottom: 6 }}>
              <div style={{ width: `${(done / items.length) * 100}%`, height: 4, borderRadius: 2, background: "var(--color-azurite)", transition: "width 0.4s" }} />
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, fontSize: 10 }}>
              {items.map((it) => (
                <span key={it.label} style={{
                  padding: "1px 6px", borderRadius: 3,
                  background: it.ok ? "rgba(79,112,65,0.1)" : "var(--paper-disabled-btn, #f5f5f5)",
                  border: it.ok ? "1px solid var(--color-bamboo)" : "1px solid #eee",
                  color: it.ok ? "var(--color-bamboo)" : "var(--ink-tip-light)",
                }}>
                  {it.label} {it.cur}/{it.max}
                </span>
              ))}
            </div>
            {wyCond.ok && (
              <button onClick={() => {
                const sect2 = storage.getSectState();
                const names = new Set(disciples.map((d) => d.name));
                sect2.spiritStones -= WENYUAN_ACQUIRE.costStones;
                sect2.ancientBooks -= WENYUAN_ACQUIRE.costBooks;
                storage.saveSectState(sect2);
                const wy = generateWenyuan(names);
                const updated = [...disciples, wy];
                storage.saveDisciples(updated);
                setDisciples(updated);
                setMessage({ text: `📜 文渊「${wy.name}」加入宗门！`, type: "success" });
                setTimeout(() => setMessage(null), 4000);
                pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: wy.name }));
              }} style={{
                marginTop: 8, padding: "6px 16px", borderRadius: 4, border: "none",
                background: "var(--color-azurite)", color: "#fff", fontSize: 11, cursor: "pointer",
              }}>
                📜 结缘·文渊（消耗{WENYUAN_ACQUIRE.costStones}💎 + {WENYUAN_ACQUIRE.costBooks}📚）
              </button>
            )}
          </div>
        );
      })()}

      {message && (
        <div className={`sect-toast ${message.type}`}>{message.text}</div>
      )}

      {/* 修炼反馈 */}
      {lastCultivation && (
        <div className="levelup-toast">
          <span className="levelup-icon">🧘</span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>修炼完成 — 经验 +{lastCultivation.expGain}</div>
            <div style={{ fontSize: 11, color: "var(--ink-tip-light)", marginTop: 2 }}>
              {lastCultivation.details.join(" · ")}
            </div>
          </div>
          <button className="levelup-close" onClick={() => setLastCultivation(null)}>✕</button>
        </div>
      )}

      {/* Recruit modal — 点击外部不再关闭，防止免刷新BUG */}
      {showRecruitModal && recruitOption && (
        <div className="breakthrough-overlay" onClick={() => {}}>
          <div className="recruit-modal" onClick={(e) => e.stopPropagation()}>
            <button className="recruit-close-btn" onClick={() => setShowRecruitModal(false)}>✕</button>
            <span className="recruit-avatar">
              {recruitOption.avatar && recruitOption.avatar.startsWith("/")
                ? <img src={recruitOption.avatar} alt={recruitOption.name} style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover" }} />
                : recruitOption.avatar}
            </span>
            <div className="recruit-name">{recruitOption.name}</div>
            <div className="recruit-rank" style={{ color: RANK_COLORS[recruitOption.rank] }}>
              {RANK_LABELS[recruitOption.rank]}
            </div>
            <div className="recruit-stats">
              <div className="recruit-stat">
                <span>资质</span>
                <strong>{recruitOption.talent}</strong>
              </div>
              <div className="recruit-stat">
                <span>等级</span>
                <strong>{recruitOption.level}</strong>
              </div>
              <div className="recruit-stat">
                <span>花费</span>
                <strong style={isPityRecruit ? { color: "var(--color-gold, #D4A017)", fontSize: 15 } : {}}>
                  {isPityRecruit ? "0💎（保底免费）" : `${recruitOption.recruitCost}💎`}
                </strong>
              </div>
            </div>
            {isPityRecruit && (
              <div style={{ textAlign: "center", margin: "4px 0 8px" }}>
                <span style={{ display: "inline-block", background: "linear-gradient(135deg, #7F77DD, #D4A017)", color: "#fff", padding: "3px 14px", borderRadius: 12, fontSize: 12, fontWeight: 700, letterSpacing: 1 }}>
                  ⭐ 保底触发 — 免费招募！
                </span>
              </div>
            )}
            <div style={{ fontSize: 11, color: "var(--ink-tip-light)", textAlign: "center", marginBottom: 6 }}>
              当前灵石 💎{storage.getSectState().spiritStones}
            </div>
            {/* 品质标签 */}
            <div className="recruit-quality" style={{ color: getTalentQuality(recruitOption.talent).color }}
                 title={ATTR_TOOLTIPS.资质}>
              {getTalentQuality(recruitOption.talent).label}资质 · {recruitOption.talent}
            </div>
            {/* 性格 + 灵根 */}
            <div className="recruit-traits">
              <span title={ATTR_TOOLTIPS.性格}>{PERSONALITY_ICON[recruitOption.personality]} {recruitOption.personality}</span>
              <span title={ATTR_TOOLTIPS.灵根}>{ELEMENT_ICON[recruitOption.aptitudeElement]} {recruitOption.aptitudeElement}灵根</span>
            </div>
            {/* 悟性 + 机缘 */}
            <div className="recruit-substats">
              <span title={ATTR_TOOLTIPS.悟性}>悟性 {recruitOption.comprehension}</span>
              <span title={ATTR_TOOLTIPS.机缘}>机缘 {recruitOption.luck}</span>
            </div>
            {/* 特长 */}
            <div className="recruit-specs">
              {recruitOption.specialties.map((s) => (
                <span key={s} className="spec-tag">{SPECIALTY_ICON[s]} {s}</span>
              ))}
            </div>
            {recruitOption.trait && (() => {
              const td = getTrait(recruitOption.trait);
              if (!td) return null;
              return (
                <div className="recruit-specs" style={{ marginTop: 4 }}>
                  <span className="spec-tag" style={{ background: td.type === "positive" ? "#e1f5e8" : "#fce8e8", color: td.type === "positive" ? "var(--color-bamboo)" : "var(--color-cinnabar)" }}>
                    {td.type === "positive" ? "✨" : "⚠️"} {td.name}：{td.desc}
                  </span>
                </div>
              );
            })()}
            <div className="recruit-actions">
              <button className="btn-primary" onClick={confirmRecruit}>招募</button>
              {!isPityRecruit && (
                <button className="btn-secondary" onClick={handleRefreshRecruit}>
                  🔄 再看看{freeRefreshes < 1 ? "(免费)" : "(10💎)"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {(() => {
        const sect = storage.getSectState();
        const maxRank = maxRecruitRank(sect.level);
        const rankCosts: Record<string, number> = { outer: 20, inner: 50, core: 120, elder: 300 };
        const minCost = rankCosts[maxRank === "elder" ? "elder" : maxRank === "core" ? "inner" : "outer"];
        return (
        <div style={{ marginBottom: 16 }}>
          <button
            className="btn-recruit"
            onClick={openRecruitModal}
            disabled={sect.spiritStones < minCost}
            title={`灵石 ${sect.spiritStones}💎 · 可招至${RANK_LABELS[maxRank]} · 最低 ${minCost}💎 起\n已招募 ${disciples.length} 人 · 奇才概率 3% · 保底 ${storage.getRecruitCount()}/30`}
          >
            🎯 招募弟子 ({minCost}💎起)
          </button>
          <div style={{ fontSize: 12, color: "var(--ink-light)", marginTop: 4, textAlign: "center" }}>
            💎 {sect.spiritStones} · 弟子 {disciples.length} 人
            · 保底 {storage.getRecruitCount()}/30
            <span
              style={{ marginLeft: 4, cursor: "help", fontSize: 11, color: "var(--color-azurite)" }}
              onClick={() => setShowPityInfo(!showPityInfo)}
              title="奇才弟子随轮回消散，但抽卡阵法记忆累计次数，保底进度永久保留。每轮回免费赠送1次奇才招募。"
            >ℹ️</span>
            {sect.spiritStones < minCost && (
              <span style={{ color: "var(--danger-color, #c0392b)", marginLeft: 8 }}>
                (灵石不足，最少需 {minCost}💎)
              </span>
            )}
          </div>
          {showPityInfo && (
            <div style={{
              marginTop: 6, padding: "8px 12px", borderRadius: 6, fontSize: 11,
              background: "rgba(45,80,117,0.06)", border: "1px solid rgba(45,80,117,0.15)",
              color: "var(--ink-text-normal)", lineHeight: 1.6,
            }}>
              &#128214; 奇才弟子随轮回重置而消散，但宗门抽卡阵法记忆累计抽数，<strong>保底进度永久保留</strong>。
              <br/>轮回时自动补偿 5 次保底计数，并免费赠送一次奇才招募，减轻重置损失。
              <br/>天骄弟子不受轮回影响，完整保留至下一周目。
            </div>
          )}
        </div>
        );
      })()}

      {/* ── 复刻池 + 魂晶系统 ── */}
      {(() => {
        const HIST_KEY = "game_reprint_history";
        const REPRINT_PITY_KEY = "game_reprint_pity";
        const REPRINT_DAILY_KEY = "game_reprint_daily";
        const history: string[] = JSON.parse(localStorage.getItem(HIST_KEY) || "[]");
        // 获取宗门数据（用于按钮禁用的灵石检查）
        const sect = storage.getSectState();
        const BASE_COST = 100;
        // 检测玩家当前拥有或曾经拥有过哪些天骄
        const currentTianjiaoIds = disciples.filter(d=>d.specialType==="tianjiao"&&d.specialUniqueId).map(d=>d.specialUniqueId!);
        const knownHistory = [...new Set([...history, ...currentTianjiaoIds])];
        // 保存最新列表
        if (knownHistory.length > history.length) {
          localStorage.setItem(HIST_KEY, JSON.stringify(knownHistory));
        }
        const hasReprintTargets = knownHistory.length > 0;
        const today = new Date().toISOString().slice(0,10);
        const dailyRaw = localStorage.getItem(REPRINT_DAILY_KEY);
        const dailyCount = dailyRaw?.startsWith(today) ? Number(dailyRaw.split("|")[1] ?? 0) : 0;
        const DAILY_LIMIT = 10;
        const reprintPity = Number(localStorage.getItem(REPRINT_PITY_KEY) ?? "0");

        // 魂晶信息
        const soulInfo = knownHistory.map(id => ({
          id,
          label: id === SUMUQIN_UNIQUE_ID ? "苏慕晴" : id === WENYUAN_UNIQUE_ID ? "文渊" : id,
          count: getSoulCrystalCount(id),
          bonus: getSoulCrystalDomainBonus(id),
        }));
        const hasSoul = soulInfo.some(s => s.count > 0);

        // ── 天骄专属被动：魂晶效果展示 ──
        const tianjiaoPassives: Record<string, { name: string; desc: string; getEffect: (soul: number) => string }> = {
          [SUMUQIN_UNIQUE_ID]: {
            name: "苏慕晴·剑心",
            desc: "天道碎片每枚领域+0.3%，上限55%",
            getEffect: (soul) => {
              const pct = Math.min(soul * 0.003, 0.15);
              return `据点伤害+${Math.floor(soul * 0.02 * 100)}%`;
            },
          },
          [WENYUAN_UNIQUE_ID]: {
            name: "文渊·文书",
            desc: "天道碎片每枚模拟考道心+0.01",
            getEffect: (soul) => `模拟考道心+${(soul * 0.01).toFixed(2)}`,
          },
        };

        const doReprintDraw = () => {
          if (dailyCount >= DAILY_LIMIT) { showMsg("今日复刻次数已用完（上限10次）", "error"); return; }
          const sect = storage.getSectState();
          const BASE_COST = 100;
          if (sect.spiritStones < BASE_COST) { showMsg(`灵石不足！需要 ${BASE_COST}💎`, "error"); return; }
          sect.spiritStones -= BASE_COST;
          storage.saveSectState(sect);
          // 记录每日次数
          localStorage.setItem(REPRINT_DAILY_KEY, `${today}|${dailyCount + 1}`);
          // 抽取逻辑
          const targetId = knownHistory[Math.floor(Math.random() * knownHistory.length)];
          const hasIt = disciples.some(d => d.specialUniqueId === targetId);
          if (!hasIt) {
            // 获得新天骄（复制已有的天骄）
            const existing = disciples.find(d=>d.specialUniqueId===targetId);
            if (existing) {
              const newDisc = {...existing, id:"reprint_"+Date.now()};
              const upd = [...disciples, newDisc];
              saveDisciples(upd);
              showMsg(`⭐ 复刻成功！「${existing.name}」再次加入宗门`, "success");
              pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: existing.name }));
            }
          } else {
            // 已有该天骄 → 魂晶计数 +1（魂晶系统预留）
            const soulKey = `game_soul_${targetId}`;
            const curSoul = Number(localStorage.getItem(soulKey) ?? "0");
            localStorage.setItem(soulKey, String(curSoul + 1));
            localStorage.setItem(REPRINT_PITY_KEY, String(reprintPity + 1));
            showMsg(`已拥有该天骄，化作天道碎片×1（总计${curSoul + 1}枚）`, "success");
          }
        };

        if (!hasReprintTargets) return null;
        const reprintCost = 100;
        return (
        <div style={{ margin: "8px 0 16px", padding: "10px 14px", borderRadius: 8, border: "1px solid rgba(212,160,23,0.3)", background: "rgba(212,160,23,0.04)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <div style={{ fontSize: 13, fontWeight: 500, color: "#D4A017" }}>
              🌀 复刻池 · 历史天骄
            </div>
            <div style={{ fontSize: 11, color: "var(--ink-light)" }}>
              已解锁 {knownHistory.length} 位 · 今日 {dailyCount}/{DAILY_LIMIT}
            </div>
          </div>
          {hasSoul && (
            <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 6 }}>
              {soulInfo.filter(s => s.count > 0).map(s => {
                const passive = tianjiaoPassives[s.id];
                return (
                  <div key={s.id} style={{ fontSize: 10, padding: "4px 8px", borderRadius: 4, background: "rgba(212,160,23,0.08)", border: "1px solid rgba(212,160,23,0.2)" }}>
                    <span style={{ color: "#D4A017", fontWeight: 500 }}>💎 {passive?.name || s.id}</span>
                    <span style={{ color: "var(--ink-light)", marginLeft: 4 }}>
                      天道碎片×{s.count} | 领域+{(s.bonus * 100).toFixed(1)}% | {passive ? passive.getEffect(s.count) : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
            <button onClick={doReprintDraw} disabled={dailyCount >= DAILY_LIMIT || sect.spiritStones < BASE_COST}
              style={{ padding: "6px 16px", borderRadius: 6, border: "1px solid #D4A017", background: dailyCount>=DAILY_LIMIT?"#eee":"linear-gradient(135deg,#D4A017,#F5D06A)", color: dailyCount>=DAILY_LIMIT?"#999":"#3d2e00", fontSize: 12, fontWeight: 600, cursor: dailyCount>=DAILY_LIMIT||sect.spiritStones<BASE_COST?"not-allowed":"pointer" }}>
              🌀 复刻抽取 ({reprintCost}💎)
            </button>
            <span style={{ fontSize: 10, color: "var(--ink-tip-light)" }}>
              {dailyCount >= DAILY_LIMIT ? "今日已达上限" : `花费${reprintCost}灵石随机抽取1位历史天骄`}
            </span>
          </div>
        </div>
        );
      })()}

      {/* ── 传记入口按钮 ── */}
      <div style={{ margin: "0 0 12px", display: "flex", gap: 8 }}>
        <button onClick={() => setShowBiography(true)} style={{
          padding: "6px 14px", borderRadius: 6, border: "1px solid var(--border-soft)",
          background: "var(--paper-light)", color: "var(--ink-text-normal)",
          fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
        }}>
          📜 人物传记
        </button>
        <button onClick={() => setShowHall(true)} style={{
          padding: "6px 14px", borderRadius: 6, border: "1px solid var(--border-soft)",
          background: "var(--paper-light)", color: "var(--ink-text-normal)",
          fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
        }}>
          🏛️ 轮回祠堂
        </button>
      </div>

      <div className="disciple-page-body">
      <div className="disciple-list">
        {(() => {
          const sortedDisciples = [...disciples].sort((a,b)=>{const o={tianjiao:0,qicai:1};return(o[a.specialType||"normal"]??2)-(o[b.specialType||"normal"]??2)});
          return sortedDisciples.map((d) => {
          const quality = getTalentQuality(d.talent);
          const realm = getDiscipleRealm(d.level);
          const nextRealm = getDiscipleRealm(d.level + 1);
          const isTianjiao = d.specialType === "tianjiao";
          const isQicai = d.specialType === "qicai";
          if (isTianjiao) {
            const active = getActiveTianjiaoIds();
            const isActive = active.has(d.id);
            const imgSrc = d.avatar && d.avatar.startsWith("/") ? d.avatar : d.specialUniqueId?.includes("smq") ? "/images/SuMuqing.png" : null;
            return (
              <div key={d.id} className="disciple-card disciple-card-tianjiao" style={{ position:"relative" }}>
                <span className="tianjiao-label" title="轮回重修归来的天骄弟子，拥有专属词条与特殊成长路线，激活后可解锁独特技能">⭐ 轮回天骄</span>
                <span onClick={()=>{toggleTianjiaoActive(d.id);window.location.reload();}} style={{position:"absolute",top:4,right:4,fontSize:10,cursor:"pointer",padding:"2px 5px",borderRadius:3,zIndex:20,background:isActive?"#D4A017":"var(--paper-light)",color:isActive?"#fff":"var(--ink-tip-light)",border:"1px solid #D4A017"}} title={isActive?"点击将天骄切换为供奉状态，解除其专属技能激活":"点击将天骄上场，激活其专属词条与技能"}>{isActive?"上场":"供奉"}</span>
                <div className="tianjiao-tier-badge">{getDiscipleTier("tianjiao")}</div>
                <div className="tianjiao-left" onClick={(e)=>e.stopPropagation()}>
                  <div className="disciple-card-header">
                    {d.avatar&&d.avatar.startsWith("/")?<img className="disciple-avatar-img" src={d.avatar} alt={d.name} />:d.specialUniqueId?.includes("smq")?<img className="disciple-avatar-img" src="/images/SuMuqing.png" alt={d.name} />:<span className="disciple-avatar">{d.avatar}</span>}
                    <SpecialBadge specialType={d.specialType||"normal"} />
                    <div className="disciple-info">
                      <span className="disciple-name">{d.name}</span>
                      <span className="disciple-rank" style={{color:RANK_COLORS[d.rank]}}>{RANK_LABELS[d.rank]}</span>
                      {d.specialType&&d.specialType!=="normal"&&(()=>{const si=SPECIAL_TYPE_LABELS[d.specialType];return si?<span style={{fontSize:10,color:si.color,marginLeft:4}}>{si.icon} {si.label}</span>:null;})()}
                    </div>
                    <div style={{textAlign:"right"}}>
                      <span className="disciple-level">Lv.{d.level}</span>
                      <div className="disciple-realm">{realm.icon} {realm.name}</div>
                      <div style={{fontSize:10,color:"var(--color-cinnabar)",fontWeight:700,marginTop:1}}>⚔️ {getDisciplePower(d)}</div>
                    </div>
                  </div>
                  <div onClick={(e)=>e.stopPropagation()}>
                    <div className="disciple-talent-row"><div className="disciple-talent-bar" style={{flex:1}} title={ATTR_TOOLTIPS["资质"]}><div className="disciple-talent-fill" style={{width:d.talent+"%",background:quality.color}} /></div><span className="disciple-quality" style={{color:quality.color}} title={ATTR_TOOLTIPS["资质"]}>{quality.label}</span></div>
                    <div className="disciple-traits-row"><span className="trait-item" title={ATTR_TOOLTIPS["性格"]}>{PERSONALITY_ICON[d.personality]} {d.personality}</span><span className="trait-item" title={ATTR_TOOLTIPS["灵根"]}>{ELEMENT_ICON[d.aptitudeElement]} {d.aptitudeElement}灵根</span>{d.specialties.map((s)=><span key={s} className="trait-item spec" title={ATTR_TOOLTIPS["特长"]}>{SPECIALTY_ICON[s]} {s}</span>)}{d.trait&&(()=>{const td=getTrait(d.trait);if(!td)return null;return <span className="trait-item" title={td.desc+(td.effect?"（"+td.effect+"）":"")} style={{color:td.type==="positive"?"var(--color-bamboo)":"var(--color-cinnabar)"}}>{td.type==="positive"?"✨":"⚠️"} {td.name}</span>;})()}</div>
                    <div className="disciple-substat-row"><div className="substat-item" title={ATTR_TOOLTIPS["悟性"]}><span className="substat-label">悟性</span><div className="substat-bar"><div className="substat-fill" style={{width:d.comprehension+"%",background:"var(--color-azurite)"}} /></div><span className="substat-val">{d.comprehension}</span></div><div className="substat-item" title={ATTR_TOOLTIPS["机缘"]}><span className="substat-label">机缘</span><div className="substat-bar"><div className="substat-fill" style={{width:d.luck+"%",background:"linear-gradient(90deg,var(--gold),var(--cinnabar-light))"}} /></div><span className="substat-val">{d.luck}</span></div></div>
                    <div style={{display:"flex",gap:4,justifyContent:"center",marginTop:2,fontSize:8,color:"var(--ink-tip-light)"}}><span title="根骨">● 根骨 {d.talent}</span><span title="悟性" style={{color:"var(--color-azurite)"}}>● 悟性 {d.comprehension}</span><span title="机缘" style={{color:"#D4A017"}}>● 机缘 {d.luck}</span><span title="潜力" style={{color:"var(--color-bamboo)"}}>● 潜力 {Math.round(d.talent*0.7+d.comprehension*0.3)}</span><span title="魅力" style={{color:"#c0392b"}}>● 魅力 {Math.round(d.luck*0.5+d.comprehension*0.3+d.talent*0.2)}</span><span title="聪慧" style={{color:"#8e44ad"}}>● 聪慧 {Math.round((d.comprehension+d.talent)/2)}</span></div>
                    <div className="disciple-exp-row"><span className="exp-label">修炼</span><div className="disciple-exp-bar" title={"突破至"+nextRealm.name+"需达到Lv."+(d.level+1)}><div className="disciple-exp-fill" style={{width:(d.exp/d.expToNext*100)+"%"}} /></div><span className="exp-text">{d.exp}/{d.expToNext}</span></div>
                    <div style={{display:"flex",gap:4,marginBottom:6}}>{(["weapon","armor","accessory"]).map((slot)=>{const eid=d.equipment?.[slot];const def=eid?EQUIPMENT_DEFS.find(e=>e.id===eid):undefined;const sl=slot==="weapon"?"🗡️":slot==="armor"?"🛡️":"💍";const sn=slot==="weapon"?"武器":slot==="armor"?"防具":"饰品";return(<div key={slot} onClick={()=>{setEquipDisciple(d);setEquipInitialSlot(slot as EquipmentSlot);}} style={{flex:1,borderRadius:8,textAlign:"center",background:"var(--paper-light)",border:def?"1.5px solid var(--color-azurite)":"1.5px dashed #ddd",padding:"6px 4px",cursor:"pointer"}}><div style={{fontSize:10,color:"var(--ink-light)",marginBottom:2}}>{sl} {sn}</div>{def?<div style={{fontSize:12,fontWeight:600,color:"var(--color-azurite)"}}>{def.icon} {def.name}</div>:<div style={{fontSize:11,color:"#ccc"}}>空</div>}</div>);})}</div>
                    <div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:2}}>
                      <button onClick={()=>handleTrain(d.id)} disabled={d.status!=="idle"||coolingDown.has(d.id)} title={(()=>{const bc=getCultivationCost(d.level);const ac=getCultivationCost(d.level,d.personality);const cs=ac<bc?"💎"+ac+"（原"+bc+"）":"💎"+bc;return"修炼消耗 "+cs+" | "+computeCultivationBonuses(d).details.join(" | ");})()} style={{flex:"1 0 auto",minWidth:0,padding:"6px 8px",borderRadius:6,border:"1.5px solid #378ADD",background:"#f0f7ff",color:"#378ADD",fontSize:11,fontWeight:600,cursor:"pointer",opacity:d.status!=="idle"||coolingDown.has(d.id)?0.4:1}}>{coolingDown.has(d.id)?"⏳ 调息":d.status==="idle"?"🧘 修炼":"修炼中"}</button>
                      <button onClick={()=>setSkillTreeDisciple(d)} disabled={d.status==="mission"} title={d.status==="mission"?"需驻守藏经阁方可开启推演，当前外出寻访中无法使用":"参悟功法，消耗古籍和技能点解锁技能树"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":"var(--color-azurite)"),background:d.status==="mission"?"var(--paper-light)":"#f5f0ff",color:d.status==="mission"?"var(--ink-light)":"var(--color-azurite)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>📖 推演</button>
                      {d.level>=4&&(<button onClick={()=>setTribulationDisciple(d)} title={(()=>{const c=canAttemptTribulation(d,false);return c.ok?"渡劫试炼，答对题提升境界":c.reason;})()} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-cinnabar)",background:"#fff5f0",color:"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:"pointer"}}>⚡ 渡劫</button>)}
                      <button onClick={()=>{if(d.garrisonBuilding){showMsg(d.name+" 正在驻守中，请解除驻守后再派遣寻访","error");return;}setExpeditionDisciple(d);}} disabled={d.status==="mission"||!!d.garrisonBuilding} title={d.status==="mission"?"正在寻访中":d.garrisonBuilding?"正在驻守中，请先解除驻守":"派遣弟子外出寻访，带回资源"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid #5DCAA5",background:"#f0fff5",color:"var(--color-bamboo)",fontSize:11,fontWeight:600,cursor:"pointer",opacity:d.status==="mission"||d.garrisonBuilding?0.4:1}}>{d.status==="mission"?"⏳ 寻访中":d.garrisonBuilding?"📍驻守中":"🌍 寻访"}</button>
                      <button onClick={()=>setGarrisonDisciple(d)} disabled={d.status==="mission"} title={d.status==="mission"?"弟子正在外出寻访，归宗后方可派驻":d.garrisonBuilding?"已驻守 · 点击调整岗位":"派驻弟子到宗门建筑"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":d.garrisonBuilding?"var(--color-azurite)":"var(--color-azurite)"),background:d.status==="mission"?"var(--paper-light)":d.garrisonBuilding?"#e8e4ff":"var(--paper-light)",color:d.status==="mission"?"var(--ink-light)":d.garrisonBuilding?"var(--color-ochre)":"var(--color-azurite)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>{d.garrisonBuilding?"📍已驻守":"🏛️驻守"}</button>
                      <button onClick={()=>handleDismiss(d.id)} disabled={d.status==="mission"} title={d.status==="mission"?"弟子正在外出寻访，归宗后方可重塑":"将弟子重置为外门 Lv.1，清空等级和技能，从头培养"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":"var(--color-cinnabar)"),background:d.status==="mission"?"var(--paper-light)":"#fff5f0",color:d.status==="mission"?"var(--ink-light)":"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>🔄 重塑</button>
                      {d.status==="mission"&&(<button onClick={()=>handleRecall(d)} disabled={recallCooldown.has(d.id)} title={recallCooldown.has(d.id)?"召回后调息中，稍后再试":"提前结束寻访，已收集资源全额保留，弟子即刻返回宗门"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-cinnabar)",background:"#fff5f0",color:"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:recallCooldown.has(d.id)?"not-allowed":"pointer",opacity:recallCooldown.has(d.id)?0.5:1}}>{recallCooldown.has(d.id)?"⏳ 调息":"🔙 召回"}</button>)}
                      <button onClick={()=>handleAncientBookCultivate(d)} title="消耗1本古籍给弟子增加修为。悟道奇才+20%" style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--cinnabar)",background:"var(--paper-light)",color:"var(--cinnabar)",fontSize:11,fontWeight:600,cursor:"pointer"}}>📖 悟道 (古籍:{(storage.getSectState()).ancientBooks})</button>
                      <button onClick={()=>handlePillFeed(d)} title="消耗1枚悟道丹给弟子增加修为。丹道奇才+30%" style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-bamboo)",background:"#e1f5e8",color:"var(--color-bamboo)",fontSize:11,fontWeight:600,cursor:"pointer"}}>💊 喂丹 (剩余:{(storage.getSectState()).materials.pill})</button>
                      <button onClick={()=>handleOreTemper(d)} title={"消耗"+ORE_COST_PER+"矿石提升"+ORE_PER_POWER+"永久战力，上限"+MAX_ORE_POWER+"。炼器弟子消耗-20%"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid #378ADD",background:"#f0f7ff",color:"#378ADD",fontSize:11,fontWeight:600,cursor:"pointer"}}>⛏ 淬体 (矿石:{Math.min((storage.getSectState()).materials.ore,999)})</button>
                      {(()=>{const sect=storage.getSectState();const prom=canPromoteRank(d,sect);if(!prom)return null;const cs=[prom.cost.books>0?"📜×"+prom.cost.books:"",prom.cost.pills>0?"💊×"+prom.cost.pills:"",prom.cost.ore?"⛏×"+prom.cost.ore:"",prom.cost.cycleMat?"🌀×"+prom.cost.cycleMat:"",prom.cost.stones>0?"💎"+prom.cost.stones:""].filter(Boolean).join(" ");return(<button onClick={()=>handlePromote(d)} title={prom.ok?"消耗 "+cs+" 晋升为"+(RANK_PROMOTION[prom.nextRank]?.label||prom.nextRank)+"弟子":prom.reason} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(prom.ok?"var(--cinnabar)":"var(--border-soft)"),background:"var(--paper-light)",color:prom.ok?"var(--cinnabar)":"var(--ink-light)",fontSize:11,fontWeight:600,cursor:prom.ok?"pointer":"not-allowed",opacity:prom.ok?1:0.5}}>⬆ 晋升</button>);})()}
                      <button onClick={(e)=>{e.stopPropagation();toggleAuto(d.id);}} title={autoIds.has(d.id)?"托管中：页面加载时自动修炼":"开启托管后页面加载时自动修炼"} style={{flex:"0 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(autoIds.has(d.id)?"var(--color-bamboo)":"var(--border-soft)"),background:autoIds.has(d.id)?"#e1f5e8":"var(--paper-light)",color:autoIds.has(d.id)?"var(--color-bamboo)":"var(--ink-light)",fontSize:11,fontWeight:600,cursor:"pointer",minWidth:44}}>{autoIds.has(d.id)?"⭐ 托管":"☆ 托管"}</button>
                    </div>
                    <div style={{fontSize:11,color:"var(--ink-light)",marginTop:4,lineHeight:1.4}}>{d.status==="mission"?"🚶 外出寻访中，可悟道/喂丹/淬体；召回归宗后可派驻宗门建筑、使用推演":recallCooldown.has(d.id)?"⏳ 调息冷却中，冷却结束后可再次外派/换岗":d.garrisonBuilding?"🏛️ 驻守中，持续产出资源":"空闲中，可修炼/派遣寻访/派驻建筑"}</div>
                  </div>
                </div>
              </div>
            );
          }
          if (isQicai) {
            const imgSrc = d.avatar && d.avatar.startsWith("/") ? d.avatar : d.specialUniqueId?.includes("smq") ? "/images/SuMuqing.png" : null;
            return (
              <div key={d.id} className="disciple-card disciple-card-qicai">
                <span className="qicai-label">🔮 奇才修士</span>
                <div className="qicai-header">
                  {imgSrc?<img className="qicai-portrait-img" src={imgSrc} alt={d.name} />:<span className="qicai-portrait-fallback">{d.avatar}</span>}
                  <SpecialBadge specialType="qicai" />
                  <div className="qicai-info"><span className="disciple-name">{d.name}</span><span className="disciple-rank" style={{color:RANK_COLORS[d.rank]}}>{RANK_LABELS[d.rank]}</span></div>
                  <div style={{textAlign:"right"}}>
                    <span className="disciple-level">Lv.{d.level}</span>
                    <div className="disciple-realm">{realm.icon} {realm.name}</div>
                    <div style={{fontSize:10,color:"var(--color-cinnabar)",fontWeight:700,marginTop:1}}>⚔️ {getDisciplePower(d)}</div>
                  </div>
                </div>
                <div onClick={(e)=>e.stopPropagation()}>
                  <div className="disciple-talent-row" style={{marginTop:6}}><div className="disciple-talent-bar" style={{flex:1}} title={ATTR_TOOLTIPS["资质"]}><div className="disciple-talent-fill" style={{width:d.talent+"%",background:quality.color}} /></div><span className="disciple-quality" style={{color:quality.color,fontSize:11}}>{quality.label}</span></div>
                  <div className="disciple-traits-row"><span className="trait-item" title={ATTR_TOOLTIPS["性格"]}>{PERSONALITY_ICON[d.personality]} {d.personality}</span><span className="trait-item" title={ATTR_TOOLTIPS["灵根"]}>{ELEMENT_ICON[d.aptitudeElement]} {d.aptitudeElement}灵根</span>{d.specialties.slice(0,2).map((s)=><span key={s} className="trait-item spec" title={ATTR_TOOLTIPS["特长"]}>{SPECIALTY_ICON[s]} {s}</span>)}{d.trait&&(()=>{const td=getTrait(d.trait);if(!td)return null;return <span className="trait-item" style={{color:td.type==="positive"?"var(--color-bamboo)":"var(--color-cinnabar)"}} title={td.desc+(td.effect?"（"+td.effect+"）":"")}>{td.type==="positive"?"✨":"⚠️"} {td.name}</span>;})()}</div>
                  <div className="disciple-substat-row"><div className="substat-item" title={ATTR_TOOLTIPS["悟性"]}><span className="substat-label">悟性</span><div className="substat-bar"><div className="substat-fill" style={{width:d.comprehension+"%",background:"var(--color-azurite)"}} /></div><span className="substat-val">{d.comprehension}</span></div><div className="substat-item" title={ATTR_TOOLTIPS["机缘"]}><span className="substat-label">机缘</span><div className="substat-bar"><div className="substat-fill" style={{width:d.luck+"%",background:"linear-gradient(90deg,var(--gold),var(--cinnabar-light))"}} /></div><span className="substat-val">{d.luck}</span></div></div>
                  <div className="disciple-exp-row" style={{marginBottom:4}}><span className="exp-label">修炼</span><div className="disciple-exp-bar" title={"突破至"+nextRealm.name+"需达到Lv."+(d.level+1)}><div className="disciple-exp-fill" style={{width:(d.exp/d.expToNext*100)+"%"}} /></div><span className="exp-text">{d.exp}/{d.expToNext}</span></div>
                  <div style={{display:"flex",gap:4,marginBottom:6}}>{(["weapon","armor","accessory"]).map((slot)=>{const eid=d.equipment?.[slot];const def=eid?EQUIPMENT_DEFS.find(e=>e.id===eid):undefined;const sl=slot==="weapon"?"🗡️":slot==="armor"?"🛡️":"💍";const sn=slot==="weapon"?"武器":slot==="armor"?"防具":"饰品";return(<div key={slot} onClick={()=>{setEquipDisciple(d);setEquipInitialSlot(slot as EquipmentSlot);}} style={{flex:1,borderRadius:8,textAlign:"center",background:"var(--paper-light)",border:def?"1.5px solid var(--color-azurite)":"1.5px dashed #ddd",padding:"6px 4px",cursor:"pointer"}}><div style={{fontSize:10,color:"var(--ink-light)",marginBottom:2}}>{sl} {sn}</div>{def?<div style={{fontSize:12,fontWeight:600,color:"var(--color-azurite)"}}>{def.name}</div>:<div style={{fontSize:12,color:"#ccc"}}>空</div>}</div>);})}</div>
                  <div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:2}}>
                    <button onClick={()=>handleTrain(d.id)} disabled={d.status!=="idle"||coolingDown.has(d.id)} title={(()=>{const bc=getCultivationCost(d.level);const ac=getCultivationCost(d.level,d.personality);const cs=ac<bc?"💎"+ac+"（原"+bc+"）":"💎"+bc;return"修炼消耗 "+cs+" | "+computeCultivationBonuses(d).details.join(" | ");})()} style={{flex:"1 0 auto",minWidth:0,padding:"6px 8px",borderRadius:6,border:"1.5px solid #378ADD",background:"#f0f7ff",color:"#378ADD",fontSize:11,fontWeight:600,cursor:"pointer",opacity:d.status!=="idle"||coolingDown.has(d.id)?0.4:1}}>{coolingDown.has(d.id)?"⏳ 调息":d.status==="idle"?"🧘 修炼":"修炼中"}</button>
                    <button onClick={()=>setSkillTreeDisciple(d)} disabled={d.status==="mission"} title={d.status==="mission"?"需驻守藏经阁方可开启推演，当前外出寻访中无法使用":"参悟功法，消耗古籍和技能点解锁技能树"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":"var(--color-azurite)"),background:d.status==="mission"?"var(--paper-light)":"#f5f0ff",color:d.status==="mission"?"var(--ink-light)":"var(--color-azurite)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>📖 推演</button>
                    {d.level>=4&&(<button onClick={()=>setTribulationDisciple(d)} title={(()=>{const c=canAttemptTribulation(d,false);return c.ok?"渡劫试炼，答对题提升境界":c.reason;})()} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-cinnabar)",background:"#fff5f0",color:"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:"pointer"}}>⚡ 渡劫</button>)}
                    <button onClick={()=>{if(d.garrisonBuilding){showMsg(d.name+" 正在驻守中，请解除驻守后再派遣寻访","error");return;}setExpeditionDisciple(d);}} disabled={d.status==="mission"||!!d.garrisonBuilding} title={d.status==="mission"?"正在寻访中":d.garrisonBuilding?"正在驻守中，请先解除驻守":"派遣弟子外出寻访，带回资源"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid #5DCAA5",background:"#f0fff5",color:"var(--color-bamboo)",fontSize:11,fontWeight:600,cursor:"pointer",opacity:d.status==="mission"||d.garrisonBuilding?0.4:1}}>{d.status==="mission"?"⏳ 寻访中":d.garrisonBuilding?"📍驻守中":"🌍 寻访"}</button>
                    <button onClick={()=>setGarrisonDisciple(d)} disabled={d.status==="mission"} title={d.status==="mission"?"弟子正在外出寻访，归宗后方可派驻":d.garrisonBuilding?"已驻守 · 点击调整岗位":"派驻弟子到宗门建筑"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":d.garrisonBuilding?"var(--color-azurite)":"var(--color-azurite)"),background:d.status==="mission"?"var(--paper-light)":d.garrisonBuilding?"#e8e4ff":"var(--paper-light)",color:d.status==="mission"?"var(--ink-light)":d.garrisonBuilding?"var(--color-ochre)":"var(--color-azurite)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>{d.garrisonBuilding?"📍已驻守":"🏛️驻守"}</button>
                    <button onClick={()=>handleDismiss(d.id)} disabled={d.status==="mission"} title={d.status==="mission"?"弟子正在外出寻访，归宗后方可重塑":"将弟子重置为外门 Lv.1，清空等级和技能，从头培养"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":"var(--color-cinnabar)"),background:d.status==="mission"?"var(--paper-light)":"#fff5f0",color:d.status==="mission"?"var(--ink-light)":"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>🔄 重塑</button>
                    {d.status==="mission"&&(<button onClick={()=>handleRecall(d)} disabled={recallCooldown.has(d.id)} title={recallCooldown.has(d.id)?"召回后调息中，稍后再试":"提前结束寻访，已收集资源全额保留，弟子即刻返回宗门"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-cinnabar)",background:"#fff5f0",color:"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:recallCooldown.has(d.id)?"not-allowed":"pointer",opacity:recallCooldown.has(d.id)?0.5:1}}>{recallCooldown.has(d.id)?"⏳ 调息":"🔙 召回"}</button>)}
                    <button onClick={()=>handleAncientBookCultivate(d)} title="消耗1本古籍给弟子增加修为。悟道奇才+20%" style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--cinnabar)",background:"var(--paper-light)",color:"var(--cinnabar)",fontSize:11,fontWeight:600,cursor:"pointer"}}>📖 悟道 (古籍:{(storage.getSectState()).ancientBooks})</button>
                    <button onClick={()=>handlePillFeed(d)} title="消耗1枚悟道丹给弟子增加修为。丹道奇才+30%" style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-bamboo)",background:"#e1f5e8",color:"var(--color-bamboo)",fontSize:11,fontWeight:600,cursor:"pointer"}}>💊 喂丹 (剩余:{(storage.getSectState()).materials.pill})</button>
                    <button onClick={()=>handleOreTemper(d)} title={"消耗"+ORE_COST_PER+"矿石提升"+ORE_PER_POWER+"永久战力，上限"+MAX_ORE_POWER+"。炼器弟子消耗-20%"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid #378ADD",background:"#f0f7ff",color:"#378ADD",fontSize:11,fontWeight:600,cursor:"pointer"}}>⛏ 淬体 (矿石:{Math.min((storage.getSectState()).materials.ore,999)})</button>
                    {(()=>{const sect2=storage.getSectState();const prom=canPromoteRank(d,sect2);if(!prom)return null;const cs=[prom.cost.books>0?"📜×"+prom.cost.books:"",prom.cost.pills>0?"💊×"+prom.cost.pills:"",prom.cost.ore?"⛏×"+prom.cost.ore:"",prom.cost.cycleMat?"🌀×"+prom.cost.cycleMat:"",prom.cost.stones>0?"💎"+prom.cost.stones:""].filter(Boolean).join(" ");return(<button onClick={()=>handlePromote(d)} title={prom.ok?"消耗 "+cs+" 晋升为"+(RANK_PROMOTION[prom.nextRank]?.label||prom.nextRank)+"弟子":prom.reason} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(prom.ok?"var(--cinnabar)":"var(--border-soft)"),background:"var(--paper-light)",color:prom.ok?"var(--cinnabar)":"var(--ink-light)",fontSize:11,fontWeight:600,cursor:prom.ok?"pointer":"not-allowed",opacity:prom.ok?1:0.5}}>⬆ 晋升</button>);})()}
                    <button onClick={(e)=>{e.stopPropagation();toggleAuto(d.id);}} title={autoIds.has(d.id)?"托管中：页面加载时自动修炼":"开启托管后页面加载时自动修炼"} style={{flex:"0 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(autoIds.has(d.id)?"var(--color-bamboo)":"var(--border-soft)"),background:autoIds.has(d.id)?"#e1f5e8":"var(--paper-light)",color:autoIds.has(d.id)?"var(--color-bamboo)":"var(--ink-light)",fontSize:11,fontWeight:600,cursor:"pointer",minWidth:44}}>{autoIds.has(d.id)?"⭐ 托管":"☆ 托管"}</button>
                  </div>
                  <div style={{fontSize:11,color:"var(--ink-light)",marginTop:4}}>{d.status==="mission"?"🚶 外出寻访中，可悟道/喂丹/淬体；召回归宗后可派驻宗门建筑、使用推演":recallCooldown.has(d.id)?"⏳ 调息冷却中，冷却结束后可再次外派/换岗":d.garrisonBuilding?"🏛️ 驻守中，持续产出资源":"空闲中，可修炼/派遣寻访/派驻建筑"}</div>
                </div>
              </div>
            );
          }
          return (
            <div key={d.id} className="disciple-card disciple-card-normal">
              <div className="normal-header">
                <div className="normal-avatar-placeholder">凡</div>
                <SpecialBadge specialType="normal" />
                <div className="disciple-info"><span className="disciple-name">{d.name}</span><span className="disciple-rank" style={{color:RANK_COLORS[d.rank]}}>{RANK_LABELS[d.rank]}</span></div>
                <div style={{textAlign:"right"}}>
                  <span className="disciple-level">Lv.{d.level}</span>
                  <div className="disciple-realm">{realm.icon} {realm.name}</div>
                  <div style={{fontSize:10,color:"var(--color-cinnabar)",fontWeight:700,marginTop:1}}>⚔️ {getDisciplePower(d)}</div>
                </div>
              </div>
              <div onClick={(e)=>e.stopPropagation()}>
                <div className="disciple-talent-row" style={{marginTop:6}}><div className="disciple-talent-bar" style={{flex:1}} title={ATTR_TOOLTIPS["资质"]}><div className="disciple-talent-fill" style={{width:d.talent+"%",background:quality.color}} /></div><span className="disciple-quality" style={{color:quality.color}}>{quality.label}</span></div>
                <div className="disciple-traits-row"><span className="trait-item" title={ATTR_TOOLTIPS["性格"]}>{PERSONALITY_ICON[d.personality]} {d.personality}</span><span className="trait-item" title={ATTR_TOOLTIPS["灵根"]}>{ELEMENT_ICON[d.aptitudeElement]} {d.aptitudeElement}灵根</span>{d.specialties.map((s)=><span key={s} className="trait-item spec" title={ATTR_TOOLTIPS["特长"]}>{SPECIALTY_ICON[s]} {s}</span>)}</div>
                <div className="disciple-substat-row"><div className="substat-item" title={ATTR_TOOLTIPS["悟性"]}><span className="substat-label">悟性</span><div className="substat-bar"><div className="substat-fill" style={{width:d.comprehension+"%",background:"var(--color-azurite)"}} /></div><span className="substat-val">{d.comprehension}</span></div><div className="substat-item" title={ATTR_TOOLTIPS["机缘"]}><span className="substat-label">机缘</span><div className="substat-bar"><div className="substat-fill" style={{width:d.luck+"%",background:"linear-gradient(90deg,var(--gold),var(--cinnabar-light))"}} /></div><span className="substat-val">{d.luck}</span></div></div>
                <div style={{display:"flex",gap:4,justifyContent:"center",marginTop:2,fontSize:8,color:"var(--ink-tip-light)"}}><span title="根骨">● 根骨 {d.talent}</span><span title="悟性" style={{color:"var(--color-azurite)"}}>● 悟性 {d.comprehension}</span><span title="机缘" style={{color:"#D4A017"}}>● 机缘 {d.luck}</span><span title="潜力" style={{color:"var(--color-bamboo)"}}>● 潜力 {Math.round(d.talent*0.7+d.comprehension*0.3)}</span><span title="魅力" style={{color:"#c0392b"}}>● 魅力 {Math.round(d.luck*0.5+d.comprehension*0.3+d.talent*0.2)}</span><span title="聪慧" style={{color:"#8e44ad"}}>● 聪慧 {Math.round((d.comprehension+d.talent)/2)}</span></div>
                <div className="disciple-exp-row" style={{marginBottom:4}}><span className="exp-label">修炼</span><div className="disciple-exp-bar"><div className="disciple-exp-fill" style={{width:(d.exp/d.expToNext*100)+"%"}} /></div><span className="exp-text">{d.exp}/{d.expToNext}</span></div>
                <div style={{display:"flex",gap:4,marginBottom:6}}>{(["weapon","armor","accessory"]).map((slot)=>{const eid=d.equipment?.[slot];const def=eid?EQUIPMENT_DEFS.find(e=>e.id===eid):undefined;const sl=slot==="weapon"?"🗡️":slot==="armor"?"🛡️":"💍";const sn=slot==="weapon"?"武器":slot==="armor"?"防具":"饰品";return(<div key={slot} onClick={()=>{setEquipDisciple(d);setEquipInitialSlot(slot as EquipmentSlot);}} style={{flex:1,borderRadius:8,textAlign:"center",background:"var(--paper-light)",border:def?"1.5px solid var(--color-azurite)":"1.5px dashed #ddd",padding:"6px 4px",cursor:"pointer"}}><div style={{fontSize:10,color:"var(--ink-light)",marginBottom:2}}>{sl} {sn}</div>{def?<div style={{fontSize:11,fontWeight:600,color:"var(--color-azurite)"}}>{def.name}</div>:<div style={{fontSize:11,color:"#ccc"}}>空</div>}</div>);})}</div>
                <div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:2}}>
                  <button onClick={()=>handleTrain(d.id)} disabled={d.status!=="idle"||coolingDown.has(d.id)} title={(()=>{const bc=getCultivationCost(d.level);const ac=getCultivationCost(d.level,d.personality);const cs=ac<bc?"💎"+ac+"（原"+bc+"）":"💎"+bc;return"修炼消耗 "+cs+" | "+computeCultivationBonuses(d).details.join(" | ");})()} style={{flex:"1 0 auto",minWidth:0,padding:"6px 8px",borderRadius:6,border:"1.5px solid #378ADD",background:"#f0f7ff",color:"#378ADD",fontSize:11,fontWeight:600,cursor:"pointer",opacity:d.status!=="idle"||coolingDown.has(d.id)?0.4:1}}>{coolingDown.has(d.id)?"⏳ 调息":d.status==="idle"?"🧘 修炼":"修炼中"}</button>
                  <button onClick={()=>setSkillTreeDisciple(d)} disabled={d.status==="mission"} title={d.status==="mission"?"需驻守藏经阁方可开启推演，当前外出寻访中无法使用":"参悟功法，消耗古籍和技能点解锁技能树"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":"var(--color-azurite)"),background:d.status==="mission"?"var(--paper-light)":"#f5f0ff",color:d.status==="mission"?"var(--ink-light)":"var(--color-azurite)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>📖 推演</button>
                  {d.level>=4&&(<button onClick={()=>setTribulationDisciple(d)} title={(()=>{const c=canAttemptTribulation(d,false);return c.ok?"渡劫试炼，答对题提升境界":c.reason;})()} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-cinnabar)",background:"#fff5f0",color:"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:"pointer"}}>⚡ 渡劫</button>)}
                  <button onClick={()=>{if(d.garrisonBuilding){showMsg(d.name+" 正在驻守中，请解除驻守后再派遣寻访","error");return;}setExpeditionDisciple(d);}} disabled={d.status==="mission"||!!d.garrisonBuilding} title={d.status==="mission"?"正在寻访中":d.garrisonBuilding?"正在驻守中，请先解除驻守":"派遣弟子外出寻访，带回资源"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid #5DCAA5",background:"#f0fff5",color:"var(--color-bamboo)",fontSize:11,fontWeight:600,cursor:"pointer",opacity:d.status==="mission"||d.garrisonBuilding?0.4:1}}>{d.status==="mission"?"⏳ 寻访中":d.garrisonBuilding?"📍驻守中":"🌍 寻访"}</button>
                  <button onClick={()=>setGarrisonDisciple(d)} disabled={d.status==="mission"} title={d.status==="mission"?"弟子正在外出寻访，归宗后方可派驻":d.garrisonBuilding?"已驻守 · 点击调整岗位":"派驻弟子到宗门建筑"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":d.garrisonBuilding?"var(--color-azurite)":"var(--color-azurite)"),background:d.status==="mission"?"var(--paper-light)":d.garrisonBuilding?"#e8e4ff":"var(--paper-light)",color:d.status==="mission"?"var(--ink-light)":d.garrisonBuilding?"var(--color-ochre)":"var(--color-azurite)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>{d.garrisonBuilding?"📍已驻守":"🏛️驻守"}</button>
                  <button onClick={()=>handleDismiss(d.id)} disabled={d.status==="mission"} title={d.status==="mission"?"弟子正在外出寻访，归宗后方可重塑":"将弟子重置为外门 Lv.1，清空等级和技能，从头培养"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(d.status==="mission"?"var(--border-soft)":"var(--color-cinnabar)"),background:d.status==="mission"?"var(--paper-light)":"#fff5f0",color:d.status==="mission"?"var(--ink-light)":"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:d.status==="mission"?"not-allowed":"pointer",opacity:d.status==="mission"?0.5:1}}>🔄 重塑</button>
                  {d.status==="mission"&&(<button onClick={()=>handleRecall(d)} disabled={recallCooldown.has(d.id)} title={recallCooldown.has(d.id)?"召回后调息中，稍后再试":"提前结束寻访，已收集资源全额保留，弟子即刻返回宗门"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-cinnabar)",background:"#fff5f0",color:"var(--color-cinnabar)",fontSize:11,fontWeight:600,cursor:recallCooldown.has(d.id)?"not-allowed":"pointer",opacity:recallCooldown.has(d.id)?0.5:1}}>{recallCooldown.has(d.id)?"⏳ 调息":"🔙 召回"}</button>)}
                  <button onClick={()=>handleAncientBookCultivate(d)} title="消耗1本古籍给弟子增加修为。悟道奇才+20%" style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--cinnabar)",background:"var(--paper-light)",color:"var(--cinnabar)",fontSize:11,fontWeight:600,cursor:"pointer"}}>📖 悟道 (古籍:{(storage.getSectState()).ancientBooks})</button>
                  <button onClick={()=>handlePillFeed(d)} title="消耗1枚悟道丹给弟子增加修为。丹道奇才+30%" style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid var(--color-bamboo)",background:"#e1f5e8",color:"var(--color-bamboo)",fontSize:11,fontWeight:600,cursor:"pointer"}}>💊 喂丹 (剩余:{(storage.getSectState()).materials.pill})</button>
                  <button onClick={()=>handleOreTemper(d)} title={"消耗"+ORE_COST_PER+"矿石提升"+ORE_PER_POWER+"永久战力，上限"+MAX_ORE_POWER+"。炼器弟子消耗-20%"} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid #378ADD",background:"#f0f7ff",color:"#378ADD",fontSize:11,fontWeight:600,cursor:"pointer"}}>⛏ 淬体 (矿石:{Math.min((storage.getSectState()).materials.ore,999)})</button>
                  {(()=>{const sect2=storage.getSectState();const prom=canPromoteRank(d,sect2);if(!prom)return null;const cs=[prom.cost.books>0?"📜×"+prom.cost.books:"",prom.cost.pills>0?"💊×"+prom.cost.pills:"",prom.cost.ore?"⛏×"+prom.cost.ore:"",prom.cost.cycleMat?"🌀×"+prom.cost.cycleMat:"",prom.cost.stones>0?"💎"+prom.cost.stones:""].filter(Boolean).join(" ");return(<button onClick={()=>handlePromote(d)} title={prom.ok?"消耗 "+cs+" 晋升为"+(RANK_PROMOTION[prom.nextRank]?.label||prom.nextRank)+"弟子":prom.reason} style={{flex:"1 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(prom.ok?"var(--cinnabar)":"var(--border-soft)"),background:"var(--paper-light)",color:prom.ok?"var(--cinnabar)":"var(--ink-light)",fontSize:11,fontWeight:600,cursor:prom.ok?"pointer":"not-allowed",opacity:prom.ok?1:0.5}}>⬆ 晋升</button>);})()}
                  <button onClick={(e)=>{e.stopPropagation();toggleAuto(d.id);}} title={autoIds.has(d.id)?"托管中：页面加载时自动修炼":"开启托管后页面加载时自动修炼"} style={{flex:"0 0 auto",padding:"6px 8px",borderRadius:6,border:"1.5px solid "+(autoIds.has(d.id)?"var(--color-bamboo)":"var(--border-soft)"),background:autoIds.has(d.id)?"#e1f5e8":"var(--paper-light)",color:autoIds.has(d.id)?"var(--color-bamboo)":"var(--ink-light)",fontSize:11,fontWeight:600,cursor:"pointer",minWidth:44}}>{autoIds.has(d.id)?"⭐ 托管":"☆ 托管"}</button>
                </div>
                <div style={{fontSize:11,color:"var(--ink-light)",marginTop:4}}>{d.status==="mission"?"🚶 外出寻访中，可悟道/喂丹/淬体；召回归宗后可派驻宗门建筑、使用推演":recallCooldown.has(d.id)?"⏳ 调息冷却中，冷却结束后可再次外派/换岗":d.garrisonBuilding?"🏛️ 驻守中，持续产出资源":"空闲中，可修炼/派遣寻访/派驻建筑"}</div>
              </div>
            </div>
          );
          })
        })()}
        {disciples.length === 0 && (
          <div className="disciple-empty">
            <p>暂无弟子</p>
            <p className="disciple-empty-sub">招募弟子为你效力</p>
          </div>
        )}
      </div>
      </div>

      {skillTreeDisciple && (
        <ErrorBoundary>
          <SkillTreePanel
            disciple={skillTreeDisciple}
            onClose={() => setSkillTreeDisciple(null)}
            onUpdate={(updated) => {
              setDisciples((prev) => prev.map((d) => d.id === updated.id ? updated : d));
              setSkillTreeDisciple(updated);
            }}
          />
        </ErrorBoundary>
      )}

      {tribulationDisciple && (
        <ErrorBoundary>
          <TribulationModal
            disciple={tribulationDisciple}
            allDisciples={disciples}
            hasUltimateSpecSkill={disciples.some((d) => d.skills.includes("spec_u1"))}
            onClose={() => setTribulationDisciple(null)}
            onSuccess={(updated, expGain, talentGain) => {
              storage.saveDisciples(disciples.map((d) => d.id === updated.id ? updated : d));
              setDisciples((prev) => prev.map((d) => d.id === updated.id ? updated : d));
              setTribulationDisciple(null);
              setTribMsg(`⚡ 渡劫成功！${updated.name} 突破至 Lv.${updated.level}！`);
              setTimeout(() => setTribMsg(""), 4000);
            }}
            onFailure={(updated) => {
              storage.saveDisciples(disciples.map((d) => d.id === updated.id ? updated : d));
              setDisciples((prev) => prev.map((d) => d.id === updated.id ? updated : d));
              setTribulationDisciple(null);
              setTribMsg(`💔 渡劫失败！${updated.name} 需要 30 分钟调息`);
              setTimeout(() => setTribMsg(""), 4000);
            }}
          />
        </ErrorBoundary>
      )}

      {/* 奇遇弹窗 */}
      {currentEvent && (
        <div className="breakthrough-overlay" onClick={() => setCurrentEvent(null)} style={{ zIndex: 10000 }}>
          <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 400, textAlign: "center", padding: "28px 24px" }}>
            <div style={{ fontSize: 42, marginBottom: 8 }}>{currentEvent.event.icon}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 4 }}>
              ✨ 奇遇！{currentEvent.event.title}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-tip-light)", marginBottom: 2 }}>
              {currentEvent.discipleName} 在寻访途中遇到了奇遇
            </div>
            <div style={{
              background: "var(--paper-light)", borderRadius: 8, padding: "12px 14px",
              fontSize: 13, color: "#555", lineHeight: 1.6, marginTop: 12,
              textAlign: "left",
            }}>
              {currentEvent.event.description}
            </div>
            <div style={{
              background: "#f9fff9", borderRadius: 8, padding: "10px 14px",
              border: "1px solid #e1f5e8", fontSize: 12, color: "var(--color-bamboo)",
              marginTop: 10, textAlign: "left",
            }}>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>额外收获</div>
              <div>
                {currentEvent.event.reward.spiritStones ? `💎+${currentEvent.event.reward.spiritStones} ` : ""}
                {currentEvent.event.reward.ore ? `⛏+${currentEvent.event.reward.ore} ` : ""}
                {currentEvent.event.reward.herb ? `🌿+${currentEvent.event.reward.herb} ` : ""}
                {currentEvent.event.reward.ancientBooks ? `📚+${currentEvent.event.reward.ancientBooks} ` : ""}
                {currentEvent.event.reward.special ? `✨${currentEvent.event.reward.special}` : ""}
              </div>
            </div>
            <button onClick={() => setCurrentEvent(null)}
              style={{
                marginTop: 16, padding: "10px 32px", borderRadius: 8, border: "none",
                  background: "linear-gradient(135deg, var(--gold), var(--cinnabar))", color: "#fff",
                fontSize: 14, fontWeight: 600, cursor: "pointer",
              }}>
              收下机缘
            </button>
          </div>
        </div>
      )}

      {expeditionDisciple && (
        <ErrorBoundary>
          <ExpeditionModal
            disciple={expeditionDisciple}
            allDisciples={disciples}
            onClose={() => setExpeditionDisciple(null)}
            onDispatch={(updated, _duration) => {
              storage.saveDisciples(disciples.map((d) => d.id === updated.id ? updated : d));
              setDisciples((prev) => prev.map((d) => d.id === updated.id ? updated : d));
              setExpeditionDisciple(null);
              setExpMsg(`🌍 ${updated.name} 已出发寻访！`);
              setTimeout(() => setExpMsg(""), 4000);
            }}
          />
        </ErrorBoundary>
      )}

      {/* 驻守弹窗 */}
      {garrisonDisciple && (
        <ErrorBoundary>
          <GarrisonModal
            disciple={garrisonDisciple}
            onClose={() => setGarrisonDisciple(null)}
            onAssigned={(msg: string) => {
              setDisciples(storage.getDisciples());
              setGarrisonDisciple(null);
              showMsg(msg, "success");
            }}
          />
        </ErrorBoundary>
      )}

      {/* 传记弹窗 */}
      {showBiography && (
        <BiographyModal
          biographies={getAllBiographies(disciples)}
          onClose={() => setShowBiography(false)}
        />
      )}
      {/* 轮回祠堂弹窗 */}
      {showHall && (
        <ReincarnationHall
          disciples={disciples}
          onClose={() => setShowHall(false)}
        />
      )}

      {/* 一键派遣弹窗 */}
      {showBatchModal && (
        <div className="breakthrough-overlay" onClick={() => setShowBatchModal(false)} style={{ zIndex: 10000 }}>
          <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 380, textAlign: "center", padding: "24px" }}>
            <div style={{ fontSize: 32, marginBottom: 4 }}>🚀</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 12 }}>
              一键派遣
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-tip-light)", marginBottom: 16 }}>
              自动分配空闲弟子外出寻访，外门弟子不参与
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button onClick={() => handleBatchDispatch("均衡")}
                style={{
                  padding: "12px", borderRadius: 8, border: "1.5px solid var(--color-azurite)",
                  background: "var(--paper-light)", color: "var(--color-azurite)", fontSize: 13,
                  fontWeight: 600, cursor: "pointer", textAlign: "left",
                }}>
                <div style={{ fontWeight: 700 }}>🎯 均衡自动模式</div>
                <div style={{ fontSize: 11, color: "var(--ink-tip-light)", marginTop: 2 }}>
                  匹配特长分配任务，优先填满120min中短档，高阶弟子自动长线
                </div>
              </button>
              <button onClick={() => handleBatchDispatch("离线")}
                style={{
                  padding: "12px", borderRadius: 8, border: "1.5px solid var(--cinnabar)",
                  background: "var(--paper-light)", color: "var(--cinnabar)", fontSize: 13,
                  fontWeight: 600, cursor: "pointer", textAlign: "left",
                }}>
                <div style={{ fontWeight: 700 }}>🌙 离线挂机模式</div>
                <div style={{ fontSize: 11, color: "var(--ink-tip-light)", marginTop: 2 }}>
                  全部高阶统一分配10h/24h长线寻访，适合下线前批量操作
                </div>
              </button>
              <button onClick={() => setShowBatchModal(false)}
                style={{
                  padding: "10px", borderRadius: 8, border: "1px solid #ddd",
                  background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 13, cursor: "pointer",
                }}>
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 确认弹窗 — 替换原生 confirm() */}
      <ConfirmModal
        open={confirmRecall !== null}
        title="召回弟子"
        message={confirmRecall ? `提前召回将终止本次寻访，已收集资源全额保留，弟子立刻返回宗门（需消耗 ${(() => { const dur = (confirmRecall.missionDuration ?? 60) as 30 | 60 | 120 | 600 | 1440; return RECALL_COST[dur] ?? RECALL_COST[30]; })()}💎路费），是否确认？` : ""}
        icon="🔙"
        confirmText="确认召回"
        onConfirm={() => confirmRecall && doRecall(confirmRecall)}
        onCancel={() => setConfirmRecall(null)}
      />
      <ConfirmModal
        open={confirmDismiss !== null}
        title="重塑弟子"
        message={confirmDismiss ? `确定将 ${confirmDismiss.name} 重塑为外门弟子？\n\n修炼等级和品阶将重置为 Lv.1 外门，技能点清空。但不会被永久遣散，可以重新培养。` : ""}
        icon="🔄"
        confirmText="确认重塑"
        onConfirm={() => confirmDismiss && doDismiss(confirmDismiss)}
        onCancel={() => setConfirmDismiss(null)}
      />

      {/* Toast messages */}
      {tribMsg && (
        <div className="sect-toast" style={{
          position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)",
          background: tribMsg.includes("成功") ? "#e1f5e8" : "#fce8e8",
          color: tribMsg.includes("成功") ? "var(--color-bamboo)" : "var(--color-cinnabar)",
          padding: "12px 24px", borderRadius: 8, fontSize: 14, fontWeight: 600,
          zIndex: 9999,
        }}>
          {tribMsg}
        </div>
      )}
      {expMsg && (
        <div className="sect-toast" style={{
          position: "fixed", bottom: 70, left: "50%", transform: "translateX(-50%)",
          background: "var(--paper-light)", color: "var(--color-azurite)",
          padding: "12px 24px", borderRadius: 8, fontSize: 14, fontWeight: 600,
          zIndex: 9999,
        }}>
          {expMsg}
        </div>
      )}

      {equipDisciple && (
        <ErrorBoundary>
          <EquipmentModal
            disciple={equipDisciple}
            allDisciples={disciples}
            initialSlot={equipInitialSlot}
            onClose={() => { setEquipDisciple(null); setEquipInitialSlot(null); }}
            onEquip={(updated) => {
              const list = disciples.map((d) => d.id === updated.id ? updated : d);
              saveDisciples(list);
              setEquipDisciple(null);
              setEquipInitialSlot(null);
              showMsg("⚒️ 装备已更新", "success");
            }}
          />
        </ErrorBoundary>
      )}
      </ErrorBoundary>
    </div>
  );
}
