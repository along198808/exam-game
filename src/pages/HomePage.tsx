import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { getWeakSubjects } from "../data/questions";
import { storage } from "../storage/LocalStorage";
import {
  getRealm, getRealmProgress, getSectLevelDef,
  ACHIEVEMENTS, REALMS, getTideState,
  getDaoXinMultiplier, getDaoXinProgress, getDaoXinNextStep,
  SUMUQIN_ACQUIRE, isSumuqinRecruited,
  generateSumuqin, generateDisciple, pushSelfNews, generateSelfNews,
  calculateSectPower,
} from "../data/types";
import type { DailyStats, DailyCultivation } from "../data/types";
import { useAchievementCheck } from "../hooks/useAchievements";
import { ToastContainer } from "../components/ToastContainer";

export default function HomePage() {
  const [dailyStats, setDailyStats] = useState<DailyStats | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [cultivationExp, setCultivationExp] = useState(0);
  const [dailyCult, setDailyCult] = useState<DailyCultivation | null>(null);
  const [justSignedIn, setJustSignedIn] = useState(false);
  const [autoYield, setAutoYield] = useState<{ spiritStones: number; herb: number; ancientBooks: number } | null>(null);
  const [tideAlert, setTideAlert] = useState<string | null>(null);
  const [welcomeTip, setWelcomeTip] = useState(() => {
    return !localStorage.getItem("game_welcome_done");
  });
  const [tutorialStep, setTutorialStep] = useState(() => {
    const raw = localStorage.getItem("game_tutorial_step");
    if (raw === "done") return -1;
    return Number(raw || "1");
  });
  // 灵潮引导Step3-4
  const [tideTutorial, setTideTutorial] = useState<string | null>(() => {
    const tideDone = localStorage.getItem("game_tide_tutorial_done");
    if (tideDone === "all") return null;
    const tide = getTideState(storage.getGameDay());
    if (tide.phase === "surge" && tideDone !== "surge") return "surge";
    if (tide.phase === "ebb" && (tideDone === "surge" || tideDone === null)) return "ebb";
    return null;
  });

  const dismissWelcome = () => {
    localStorage.setItem("game_welcome_done", "true");
    setWelcomeTip(false);
  };

  const { toasts, check: checkAchievements, dismissToast } = useAchievementCheck();
  const [showRealms, setShowRealms] = useState(false);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    const progress = storage.getProgress() || {
      cultivationLevel: "凡人",
      cultivationExp: 0,
      sectPower: 0,
      resources: { spiritStones: 0, cultivation: 0, disciples: 0 },
    };

    // ── Daily sign-in ──
    const cult = storage.getDailyCultivation(today) || {
      date: today, baseGranted: false, quizExp: 0, comboExp: 0, totalExp: 0,
    };
    if (!cult.baseGranted) {
      const BASE_DAILY = 30;
      progress.cultivationExp += BASE_DAILY;
      progress.cultivationLevel = getRealm(progress.cultivationExp).name;
      storage.saveProgress(progress);
      cult.baseGranted = true;
      cult.totalExp += BASE_DAILY;
      storage.saveDailyCultivation(cult);
      setJustSignedIn(true);
      setTimeout(() => setJustSignedIn(false), 3000);
      // Update days active
      const cum = storage.getCumulativeStats();
      cum.totalDaysActive += 1;
      storage.saveCumulativeStats(cum);
      checkAchievements(cum);
    }

    setCultivationExp(progress.cultivationExp);
    setDailyCult(cult);
    setDailyStats(storage.getDailyStats(today));
    setWrongCount(storage.getWrongQuestions().filter((e) => !e.reviewed).length);

    // Initial achievement check on load
    checkAchievements(storage.getCumulativeStats());

    // ── 弟子自动挂机产出结算（含藏经阁古籍 + 灵根共鸣 + 奇才词条） ──
    const yield_ = storage.collectAutoYield();
    if (yield_.spiritStones > 0 || yield_.herb > 0 || yield_.ancientBooks > 0) {
      setAutoYield(yield_);
      setTimeout(() => setAutoYield(null), 5000);
    }
    // ── 灵潮周期提示 ──
    const tide = getTideState(storage.getGameDay());
    const lastTidePhase = localStorage.getItem("game_last_tide_phase");
    if (lastTidePhase !== tide.phase) {
      localStorage.setItem("game_last_tide_phase", tide.phase);
      if (tide.phase === "surge") setTideAlert("📜 准则生效期！修炼效率+30%，趁准则红利多答题冲境界！");
      else if (tide.phase === "ebb") setTideAlert("🌑 准则空窗期，修炼效率-20%，炼丹/炼器效率+25%，适合搞生产！");
      setTimeout(() => setTideAlert(null), 6000);
    }

    // ── 开局赠送苏慕晴（新玩家首次打开即得，不等进弟子页） ──
    const hasSumuqin = isSumuqinRecruited(storage.getDisciples());
    if (!hasSumuqin && !localStorage.getItem("game_sumuqin_gift")) {
      const existingNames = new Set<string>();
      const smq = generateSumuqin(existingNames);
      storage.saveDisciples([...storage.getDisciples(), smq]);
      localStorage.setItem("game_sumuqin_gift", "true");
      pushSelfNews(generateSelfNews("天骄", storage.getGameDay() || 0, { disciple: smq.name }));
    }

    // ── 轮回赠送奇才（第二次及以上周目开局赠送1位） ──
    const pt = storage.getCurrentPlaythrough();
    if (pt.playNumber > 1 && !localStorage.getItem("game_reincarnation_qicai_given")) {
      const existingNames = new Set(storage.getDisciples().map(d => d.name));
      const qicai = generateDisciple(true, existingNames);
      qicai.recruitCost = 0;
      storage.saveDisciples([...storage.getDisciples(), qicai]);
      localStorage.setItem("game_reincarnation_qicai_given", "true");
      pushSelfNews(generateSelfNews("奇才", storage.getGameDay() || 0, { disciple: qicai.name }));
    }
  }, []);

  const realm = getRealm(cultivationExp);
  const realmProgress = getRealmProgress(cultivationExp);
  const sect = storage.getSectState();
  const sectDef = getSectLevelDef(sect.level);
  const disciples = storage.getDisciples();
  const achievements = storage.getAchievements();
  const reputation = (storage.getProgress() || { reputation: 0 }).reputation || 0;

  const weakSubjects = getWeakSubjects();

  const baseExp = dailyCult?.baseGranted ? 30 : 0;
  const quizExp = dailyCult?.quizExp || 0;
  const comboExp = dailyCult?.comboExp || 0;
  const sectPower = calculateSectPower(sect.level, disciples);
  const achieveUnlocked = achievements.length;
  const achieveTotal = ACHIEVEMENTS.length;

  return (
    <div className="home-page">
      <ToastContainer toasts={toasts} dismiss={dismissToast} />

      <div className="hero">
        <h1>金融民工修仙传</h1>
        <p className="hero-sub">刷题渡劫 · 宗门飞升</p>
      </div>

      {/* ── Cultivation Realm ── */}
      <section className="realm-panel">
        <div className="realm-header">
          <span className="realm-icon">{realm.icon}</span>
          <span className="realm-name">{realm.name}</span>
          <span className="realm-exp">{cultivationExp} 修为</span>
          <span className="realm-exp" style={{ marginLeft: 8 }}>🏅 {reputation} 声望</span>
        </div>
        {realmProgress.next && (
          <div className="realm-progress-bar">
            <div
              className="realm-progress-fill"
              style={{ width: `${Math.round(realmProgress.progress * 100)}%` }}
            />
            <span className="realm-progress-label">
              {Math.round(realmProgress.progress * 100)}% → {realmProgress.next.icon} {realmProgress.next.name}
            </span>
          </div>
        )}
      </section>

      {/* ── Sign-in Alert ── */}
      {justSignedIn && (
        <div className="signin-alert">🧘 今日修炼完成 · 修为 +30</div>
      )}
      {tideAlert && (
        <div className="signin-alert">{tideAlert}</div>
      )}

      {/* ── 新手指引 Step 1 ── */}
      {welcomeTip && (
        <div className="card-base" style={{ padding: "16px 20px", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <span style={{ fontSize: 24 }}>🧘</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, color: "var(--ink-title-heavy)" }}>欢迎来到修仙世界！</div>
              <div style={{ fontSize: 12, color: "var(--ink-tip-light)" }}>你刚刚踏入修行之路，每日签到即得30修为保底</div>
            </div>
            <button onClick={dismissWelcome} style={{ marginLeft: "auto", background: "none", border: "none", fontSize: 20, color: "var(--ink-light)", cursor: "pointer" }}>✕</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12 }}>
            <div style={{ background: "var(--paper-disabled-btn)", borderRadius: 4, padding: 10, textAlign: "center" }}>📖 答题→修为+灵石</div>
            <div style={{ background: "var(--paper-disabled-btn)", borderRadius: 4, padding: 10, textAlign: "center" }}>⛩ 宗门→升级建筑</div>
            <div style={{ background: "var(--paper-disabled-btn)", borderRadius: 4, padding: 10, textAlign: "center" }}>🧑‍🎓 弟子→招募修炼</div>
            <div style={{ background: "var(--paper-disabled-btn)", borderRadius: 4, padding: 10, textAlign: "center" }}>🗺 世界→攻占据点</div>
          </div>
        </div>
      )}

      {/* ── 弟子自动挂机产出 ── */}
      {autoYield && (autoYield.spiritStones > 0 || autoYield.herb > 0 || autoYield.ancientBooks > 0) && (
        <div className="tip-positive">
          🧑‍🎓 弟子挂机产出：
          {autoYield.spiritStones > 0 && <span> 💎+{autoYield.spiritStones}</span>}
          {autoYield.herb > 0 && <span> 🌿+{autoYield.herb}</span>}
          {autoYield.ancientBooks > 0 && <span> 📚+{autoYield.ancientBooks}</span>}
        </div>
      )}

      {/* ── 新手指引Step2-4 ── */}
      {tutorialStep === 2 && (
        <div className="tutorial-banner">
          <span style={{ fontSize: 24 }}>📖</span>
          <div style={{ flex: 1, fontSize: 13 }}>试试点击「开始答题」，答对题获得修为和灵石！</div>
          <button className="btn-small" onClick={() => { localStorage.setItem("game_tutorial_step", "3"); setTutorialStep(3); }} style={{ background: "var(--color-ochre)", border: "none", color: "#fff" }}>我知道了</button>
        </div>
      )}
      {tutorialStep === 3 && (
        <div className="tutorial-banner">
          <span style={{ fontSize: 24 }}>🧑‍🎓</span>
          <div style={{ flex: 1, fontSize: 13 }}>去「弟子」页面招募弟子，帮你自动产出资源！</div>
          <button className="btn-small" onClick={() => { localStorage.setItem("game_tutorial_step", "4"); setTutorialStep(4); }} style={{ background: "var(--color-ochre)", border: "none", color: "#fff" }}>我知道了</button>
        </div>
      )}
      {tutorialStep === 4 && (
        <div className="tutorial-banner">
          <span style={{ fontSize: 24 }}>🗺️</span>
          <div style={{ flex: 1, fontSize: 13 }}>去「世界」页面攻占第一个据点，获得每小时资源产出！</div>
          <button className="btn-small" onClick={() => { localStorage.setItem("game_tutorial_step", "done"); setTutorialStep(-1); }} style={{ background: "var(--color-ochre)", border: "none", color: "#fff" }}>我知道了</button>
        </div>
      )}

      {/* ── 灵潮引导 Step3 ── */}
      {tideTutorial === "surge" && (
        <div style={{ background: "rgba(79,112,65,0.22)", border: "1px solid var(--color-bamboo)", borderRadius: 4, padding: "12px 16px", marginBottom: 12, display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 24 }}>🌊</span>
          <div style={{ flex: 1, fontSize: 13, color: "var(--color-bamboo)" }}>
            <strong>准则生效期开始了！</strong>修炼效率+30%，趁现在多答题冲境界吧！
          </div>
          <button className="btn-small" onClick={() => { localStorage.setItem("game_tide_tutorial_done", "surge"); setTideTutorial(null); }} style={{ background: "var(--color-ochre)", border: "none", color: "#fff" }}>知道了</button>
        </div>
      )}
      {/* ── 灵潮引导 Step4 ── */}
      {tideTutorial === "ebb" && (
        <div style={{ background: "rgba(158,43,37,0.1)", border: "1px solid var(--color-cinnabar)", borderRadius: 4, padding: "12px 16px", marginBottom: 12, display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 24 }}>🌑</span>
          <div style={{ flex: 1, fontSize: 13, color: "var(--color-cinnabar)" }}>
            <strong>灵衰期了。</strong>修炼效率-20%，但炼丹/炼器效率+25%！去「宗门」页面加工材料吧。
          </div>
          <button className="btn-small" onClick={() => { localStorage.setItem("game_tide_tutorial_done", "all"); setTideTutorial(null); }} style={{ background: "var(--color-ochre)", border: "none", color: "#fff" }}>知道了</button>
        </div>
      )}

      {/* ── Realm Explorer ── */}
      <div className="realm-explorer-toggle" onClick={() => setShowRealms(!showRealms)}>
        <span>{showRealms ? "▼" : "▶"} 境界图谱</span>
        <span style={{ fontSize: 11, color: "var(--ink-light)" }}>查看全境界修为需求</span>
      </div>
      {showRealms && (
        <section className="realm-explorer">
          {REALMS.map((r, i) => {
            const isCurrent = r.name === realm.name;
            const isLocked = cultivationExp < r.minExp;
            const pct = r.maxExp === Infinity ? 1 : (cultivationExp - r.minExp) / (r.maxExp - r.minExp);
            return (
              <div key={r.name} className={`realm-tier ${isCurrent ? "current" : ""} ${isLocked && !isCurrent ? "locked" : ""}`}>
                <div className="realm-tier-header">
                  <span className="realm-tier-icon">{r.icon}</span>
                  <span className="realm-tier-name">{r.name}</span>
                  {isCurrent && <span className="realm-tier-badge">当前</span>}
                  {!isCurrent && !isLocked && <span className="realm-tier-badge passed">已突破</span>}
                </div>
                <div className="realm-tier-exp">
                  {r.minExp.toLocaleString()} ~ {r.maxExp === Infinity ? "∞" : r.maxExp.toLocaleString()} 修为
                </div>
                {isCurrent && realmProgress.next && (
                  <div className="realm-tier-bar">
                    <div className="realm-tier-fill" style={{ width: `${Math.min(100, Math.max(0, pct * 100))}%` }} />
                  </div>
                )}
                {isLocked && (
                  <div className="realm-tier-lock">🔒 需 {r.minExp.toLocaleString()} 修为</div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* ── Resource Bar ── */}
      <div className="resource-bar">
        <div className="resource-item"><span className="r-icon">🏛️</span><span className="r-val">Lv.{sect.level}</span><span className="r-label">{sectDef.name}</span></div>
        <div className="resource-item"><span className="r-icon">👥</span><span className="r-val">{disciples.length}</span><span className="r-label">弟子</span></div>
        <div className="resource-item"><span className="r-icon">⚔️</span><span className="r-val">{sectPower.toLocaleString()}</span><span className="r-label">战力</span></div>
        <div className="resource-item"><span className="r-icon">🏆</span><span className="r-val">{achieveUnlocked}/{achieveTotal}</span><span className="r-label">成就</span></div>
        <div className="resource-item"><span className="r-icon">💎</span><span className="r-val">{sect.spiritStones.toLocaleString()}</span><span className="r-label">灵石</span></div>
        <div className="resource-item"><span className="r-icon">⛏️</span><span className="r-val">{sect.materials.ore}</span><span className="r-label">矿石</span></div>
        <div className="resource-item"><span className="r-icon">🌿</span><span className="r-val">{sect.materials.herb}</span><span className="r-label">灵草</span></div>
        <div className="resource-item"><span className="r-icon">📚</span><span className="r-val">{sect.ancientBooks}</span><span className="r-label">古籍</span></div>
      </div>

      {/* ── Today's Stats ── */}
      <section className="stats-panel">
        <h2>📈 今日修为</h2>
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          marginBottom: 12, padding: "6px 10px", borderRadius: 4,
          background: "var(--paper-light)", fontSize: 12, border: "1px solid var(--ink-border-thin)",
        }}>
          <span style={{ fontWeight: 700, color: "var(--ink-text-normal)" }}>道心 ×{getDaoXinMultiplier().toFixed(2)}</span>
          <div style={{ flex: 1, height: 6, background: "var(--progress-track)", borderRadius: 2 }}>
            <div style={{ width: `${getDaoXinProgress() * 100}%`, height: 6, background: "var(--color-ochre)", borderRadius: 2, transition: "width 0.3s" }} />
          </div>
          <span style={{ color: "var(--ink-tip-light)", fontSize: 10 }}>再{getDaoXinNextStep()}次满效率</span>
        </div>
        <div className="cult-breakdown">
          <div className="cult-row" title="每日登录自动获得30基础修为">
            <span className="cult-label">🧘 基础修炼</span>
            <span className="cult-value">+{baseExp}</span>
          </div>
          <div className="cult-row" title="答对一题获得基础修为 × 藏经阁倍率 × 道心倍数">
            <span className="cult-label">📖 答题修炼</span>
            <span className="cult-value">+{quizExp}</span>
          </div>
          <div className="cult-row" title="连续答对获得额外修为，上限受演武场等级影响">
            <span className="cult-label">🔥 连击加成</span>
            <span className="cult-value">+{comboExp}</span>
          </div>
          <div className="cult-row" title="答题模式下答对可获得修为，模拟考不获得修为">
            <span className="cult-label">💡 小提示</span>
            <span className="cult-value" style={{ color: "var(--ink-tip-light)", fontSize: 10 }}>答题模式有效</span>
          </div>
          <div className="cult-row cult-total">
            <span className="cult-label">合计今日修为</span>
            <span className="cult-value">+{baseExp + quizExp + comboExp}</span>
          </div>
        </div>
        <div className="stats-grid" style={{ marginTop: 16 }}>
          <div className="stat-card" title="今日答题总数">
            <span className="stat-value">{dailyStats?.questionsAnswered || 0}</span>
            <span className="stat-label">答题</span>
          </div>
          <div className="stat-card" title="今日答题正确率">
            <span className="stat-value">
              {dailyStats?.questionsAnswered ? Math.round(dailyStats.accuracy * 100) + "%" : "--"}
            </span>
            <span className="stat-label">正确率</span>
          </div>
          <div className="stat-card" title="今日最高连击数">
            <span className="stat-value">{dailyStats?.maxCombo || 0}</span>
            <span className="stat-label">最大连击</span>
          </div>
          <div className="stat-card stat-card-wrong" title="等待复习的错题数">
            <span className="stat-value">{wrongCount}</span>
            <span className="stat-label">待复习</span>
          </div>
        </div>
        <div className="stats-actions" style={{ display: "flex", gap: 8, marginTop: 12 }}>
          {wrongCount > 0 && (
            <Link to="/wrong" className="btn-primary" style={{ flex: 1, textAlign: "center" }}>
              📝 复习 ({wrongCount})
            </Link>
          )}
        </div>
      </section>

      {/* ── 薄弱章节提醒 ── */}
      {weakSubjects.length > 0 && (
        <section className="exam-list" style={{ marginBottom: 16 }}>
          <h2 style={{ fontSize: 15, marginBottom: 8 }}>⚠️ 薄弱章节</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {weakSubjects.map((w) => (
              <Link key={w.id} to={`/answer/${encodeURIComponent(w.id)}`}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 4,
                  padding: "4px 10px", borderRadius: 4, fontSize: 11,
                  background: "rgba(212,160,23,0.08)", color: "var(--color-ochre)",
                  border: "1px solid rgba(212,160,23,0.25)", textDecoration: "none",
                  cursor: "pointer",
                }}>
                {w.name} <span style={{ fontWeight: 700 }}>{w.errorRate}%</span>
                <span style={{ fontSize: 9 }}>→刷题</span>
              </Link>
            ))}
          </div>
          <div style={{ marginTop: 6, fontSize: 11, color: "var(--ink-tip-light)" }}>点击章节直接刷题，针对性提升薄弱点。所有题库已整合至「问道」页面</div>
        </section>
      )}

      {/* ── 天骄·苏慕晴 解锁进度 ── */}
      {!isSumuqinRecruited(disciples) && (() => {
        const qicaiHave = disciples.filter((d) => d.specialType === "qicai").length;
        const haveStones = sect.spiritStones;
        const haveBooks = sect.ancientBooks;
        const needStones = SUMUQIN_ACQUIRE.costStones;
        const needBooks = SUMUQIN_ACQUIRE.costBooks;
        const needQicai = SUMUQIN_ACQUIRE.minQicaiCount;
        const sectLvl = sect.level;
        const needLvl = SUMUQIN_ACQUIRE.minSectLevel;
        const items = [
          { label: "宗门等级", cur: sectLvl, max: needLvl, ok: sectLvl >= needLvl },
          { label: "奇才弟子", cur: qicaiHave, max: needQicai, ok: qicaiHave >= needQicai },
          { label: "灵石", cur: haveStones, max: needStones, ok: haveStones >= needStones },
          { label: "古籍", cur: haveBooks, max: needBooks, ok: haveBooks >= needBooks },
        ];
        const done = items.filter((i) => i.ok).length;
        return (
          <section style={{ marginBottom: 16 }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 6, marginBottom: 8,
              fontSize: 13, fontWeight: 600, color: "#D4A017",
            }}>
              ⭐ 剑心天骄·苏慕晴 解锁进度 ({done}/{items.length})
            </div>
            <div style={{
              height: 6, borderRadius: 3, background: "var(--progress-track)", marginBottom: 8,
            }}>
              <div style={{
                width: `${(done / items.length) * 100}%`, height: 6, borderRadius: 3,
                background: "linear-gradient(90deg, #D4A017, #F5D06A)",
                transition: "width 0.4s",
              }} />
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11, color: "var(--ink-text-normal)" }}>
              {items.map((it) => (
                <span key={it.label} style={{
                  padding: "2px 8px", borderRadius: 4,
                  background: it.ok ? "rgba(79,112,65,0.1)" : "var(--paper-light)",
                  border: it.ok ? "1px solid var(--color-bamboo)" : "1px solid var(--ink-border-thin)",
                  color: it.ok ? "var(--color-bamboo)" : "var(--ink-tip-light)",
                }}>
                  {it.label} {it.cur}/{it.max} {it.ok ? "✅" : ""}
                </span>
              ))}
              <Link to="/disciple" style={{
                padding: "2px 8px", borderRadius: 4, fontSize: 11,
                color: "var(--color-azurite)", textDecoration: "none",
                border: "1px solid var(--color-azurite)",
              }}>前往结缘 →</Link>
            </div>
          </section>
        );
      })()}

      <section className="coming-soon">
        <p>📌 CPA · 法考 · 考公 · 更多考试即将上线</p>
      </section>
    </div>
  );
}
