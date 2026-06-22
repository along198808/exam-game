import { useState, useCallback, useRef, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  getSubjectQuestions,
  isAnswerCorrect,
  getAllQuestions,
  recordSubjectAnswer,
} from "../data/questions";
import type { Question } from "../data/types";
import { getRealm, getMaxComboReward, getLibraryExpMultiplier, getDaoXinMultiplier, recordDaoXinAction, getActiveStudyTransmigrators } from "../data/types";
import { storage } from "../storage/LocalStorage";
import { useAchievementCheck } from "../hooks/useAchievements";
import { ToastContainer } from "../components/ToastContainer";
import ConfirmModal from "../components/ConfirmModal";

function getFireLevel(combo: number): number {
  if (combo >= 10) return 5;
  if (combo >= 7) return 4;
  if (combo >= 5) return 3;
  if (combo >= 3) return 2;
  if (combo >= 1) return 1;
  return 0;
}

function getFireEmoji(level: number): string {
  if (level >= 4) return "🔥🔥";
  if (level >= 2) return "🔥";
  return "✨";
}

function generateParticles(count: number): { id: number; dx: number; dy: number; color: string }[] {
  const colors = ["var(--color-cinnabar)", "#f0c27a", "#fc5c7d", "#ffdd57", "#ff4500"];
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    dx: (Math.random() - 0.5) * 120,
    dy: -Math.random() * 100 - 20,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
}

export default function AnswerPage() {
  const { subjectId } = useParams<{ subjectId: string }>();
  const navigate = useNavigate();

  const pool = subjectId
    ? getSubjectQuestions(decodeURIComponent(subjectId))
    : getAllQuestions();

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [expGained, setExpGained] = useState(0);
  const [showExpPopup, setShowExpPopup] = useState(false);
  const [comboBreak, setComboBreak] = useState(false);
  const [brokenCombo, setBrokenCombo] = useState(0);  // 补答保留连击
  const [particles, setParticles] = useState<{ id: number; dx: number; dy: number; color: string }[]>([]);
  const [showParticles, setShowParticles] = useState(false);

  // Breakthrough state
  const [showBreakthrough, setShowBreakthrough] = useState(false);
  const [breakthroughInfo, setBreakthroughInfo] = useState<{
    from: string; fromIcon: string;
    to: string; toIcon: string;
  } | null>(null);
  const prevExpRef = useRef(0);

  const { toasts, check: checkAchievements, dismissToast } = useAchievementCheck();
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  const current = pool[currentIndex] as Question | undefined;
  const fireLevel = getFireLevel(combo);

  // ── 转世者·前世记忆：每日自动回忆正确答案 ──
  const TM_AUTO_KEY = "game_transmigrator_auto_today";
  const tmToday = localStorage.getItem(TM_AUTO_KEY) || "";
  const tmDate = tmToday === new Date().toISOString().slice(0, 10);
  const [tmUsed, setTmUsed] = useState(() => tmDate ? Number(localStorage.getItem("game_transmigrator_auto_count") ?? "0") : 0);
  const tmMax = getActiveStudyTransmigrators(storage.getDisciples()) * 4;
  const canAutoRecall = tmUsed < tmMax && current && !submitted && !selected.length;

  // 自动回忆：页面加载时自动填入正确答案
  useEffect(() => {
    if (!canAutoRecall || !current) return;
    const timer = setTimeout(() => {
      const autoAnswer = current.correctAnswer.split("").filter(Boolean);
      setSelected(autoAnswer);
      // 更新计数
      if (!tmDate) {
        localStorage.setItem(TM_AUTO_KEY, new Date().toISOString().slice(0, 10));
      }
      const newCount = tmUsed + 1;
      localStorage.setItem("game_transmigrator_auto_count", String(newCount));
      setTmUsed(newCount);
    }, 300);
    return () => clearTimeout(timer);
  }, [currentIndex]);

  const tmRemaining = tmMax - tmUsed;
  const hasTransmigratorBonus = tmMax > 0;

  const handleSelect = useCallback(
    (letter: string) => {
      if (submitted) return;
      setSelected((prev) => {
        if (current?.type === "single" || current?.type === "judge") {
          return [letter];
        }
        return prev.includes(letter)
          ? prev.filter((l) => l !== letter)
          : [...prev, letter];
      });
    },
    [submitted, current?.type]
  );

  const handleSubmit = useCallback(() => {
    if (!current || submitted) return;
    const correct = isAnswerCorrect(current, selected);
    // 记录章节答题统计
    if (subjectId) recordSubjectAnswer(subjectId, correct);
    // 道心：每次答题+1操作
    recordDaoXinAction();
    setSubmitted(true);
    setTotal((t) => t + 1);

    let gained = 0;
    let quizExp = 0;
    let comboReward = 0;
    let newCombo = 0;
    let sect = storage.getSectState();

    if (correct) {
      setScore((s) => s + 1);
      // 补答机制：如果之前答错连击断了，补答恢复50%
      if (brokenCombo > 0) {
        newCombo = Math.floor(brokenCombo * 0.5) + 1;
        setBrokenCombo(0);
      } else {
        newCombo = combo + 1;
      }
      setCombo(newCombo);
      setComboBreak(false);

      const libMultiplier = getLibraryExpMultiplier(sect.buildings.library);
      const maxReward = getMaxComboReward(sect.buildings.trainingGround);
      quizExp = Math.round(2 * libMultiplier);
      comboReward = Math.min(Math.floor(newCombo * 0.5), maxReward);
      const daoxin = getDaoXinMultiplier();
      gained = Math.round((quizExp + comboReward) * daoxin);
      sect.spiritStones += 1;
      // 5%概率答题掉落丹药
      if (Math.random() < 0.05) {
        sect.materials.pill = (sect.materials.pill || 0) + 1;
      }
      storage.saveSectState(sect);

      // Spawn particles on correct answer
      setParticles(generateParticles(6 + Math.min(newCombo, 10)));
      setShowParticles(true);
      setTimeout(() => setShowParticles(false), 900);
    }

    // ── Get/update progress ──
    const progress = storage.getProgress() || {
      cultivationLevel: "凡人",
      cultivationExp: 0,
      sectPower: 0,
      resources: { spiritStones: 0, cultivation: 0, disciples: 0 },
    };
    prevExpRef.current = progress.cultivationExp;
    const newExp = progress.cultivationExp + gained;
    const oldRealm = getRealm(progress.cultivationExp);
    const newRealm = getRealm(newExp);
    progress.cultivationExp = newExp;
    progress.cultivationLevel = newRealm.name;
    // 答题声望：答对+1，连击每5连+1
    if (correct) {
      progress.reputation = (progress.reputation || 0) + 1;
      if (newCombo > 0 && newCombo % 5 === 0) progress.reputation = (progress.reputation || 0) + 1;
    }
    storage.saveProgress(progress);

    if (correct) {
      // Check achievements
      const cum = storage.getCumulativeStats();
      cum.totalAnswered += 1;
      cum.totalCorrect += 1;
      cum.maxComboEver = Math.max(cum.maxComboEver, newCombo);
      cum.realmName = getRealm(progress.cultivationExp).name;
      cum.sectLevel = sect.level;
      cum.libraryLevel = sect.buildings.library;
      cum.alchemyLevel = sect.buildings.alchemyRoom;
      cum.trainingLevel = sect.buildings.trainingGround;
      cum.totalStonesEarned += 1;
      storage.saveCumulativeStats(cum);
      checkAchievements(cum);
    } else {
      // Combo break animation
      setComboBreak(true);
      if (combo > 0) setBrokenCombo(combo);  // 记录断连前连击，用于补答恢复
      setTimeout(() => setComboBreak(false), 600);
      setCombo(0);
      gained = 0;
    }
    setExpGained(gained);
    setShowExpPopup(true);
    setTimeout(() => setShowExpPopup(false), 2000);

    // Check breakthrough: compare old exp vs new exp
    if (oldRealm.name !== newRealm.name) {
      setBreakthroughInfo({
        from: oldRealm.name,
        fromIcon: oldRealm.icon,
        to: newRealm.name,
        toIcon: newRealm.icon,
      });
      setShowBreakthrough(true);
    }

    // Track quiz-exp in daily cultivation record
    const today = new Date().toISOString().slice(0, 10);
    const cult = storage.getDailyCultivation(today) || {
      date: today, baseGranted: false, quizExp: 0, comboExp: 0, totalExp: 0,
    };
    cult.quizExp += quizExp;
    cult.comboExp += comboReward;
    cult.totalExp += gained;
    storage.saveDailyCultivation(cult);

    // Update daily stats
    const existing = storage.getDailyStats(today) || {
      date: today,
      questionsAnswered: 0,
      questionsCorrect: 0,
      maxCombo: 0,
      combo: 0,
      accuracy: 0,
      wrongReviewed: 0,
    };
    existing.questionsAnswered += 1;
    if (correct) existing.questionsCorrect += 1;
    existing.combo = combo + (correct ? 1 : 0);
    existing.maxCombo = Math.max(existing.maxCombo, combo + (correct ? 1 : 0));
    existing.accuracy = existing.questionsCorrect / existing.questionsAnswered;
    storage.saveDailyStats(existing);

    // Save wrong answer
    if (!correct && current) {
      storage.saveWrongQuestion({
        questionId: current.id,
        subject: current.subject,
        userAnswer: selected,
        correctAnswer: current.correctAnswer,
        wrongDate: today,
        reviewed: false,
        reviewCount: 0,
      });
    }
  }, [current, submitted, selected, combo]);

  const handleNext = useCallback(() => {
    if (currentIndex < pool.length - 1) {
      setCurrentIndex((i) => i + 1);
      setSelected([]);
      setSubmitted(false);
    }
  }, [currentIndex, pool.length]);

  // Show empty state
  if (!pool.length) {
    return (
      <div className="answer-page">
        <div className="answer-empty">
          <h2>暂无题目</h2>
          <p>该科目还没有导入题库</p>
          <button onClick={() => navigate("/")}>返回首页</button>
        </div>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="answer-page">
        <div className="answer-empty">
          <h2>🎉 全部完成！</h2>
          <p>
            你答了 {total} 题，正确 {score} 题（{(total > 0 ? ((score / total) * 100).toFixed(1) : 0)}%）
          </p>
          <p>最高连击: {maxCombo}</p>
          <button onClick={() => navigate("/")}>返回首页</button>
        </div>
      </div>
    );
  }

  const typeLabel =
    current.type === "single" ? "单选题" : current.type === "multi" ? "多选题" : "判断题";

  return (
    <div className="answer-page">
      {/* ── 统一风格 sticky 头部 ── */}
      <div className="achieve-header">
        <button className="btn-back" onClick={() => navigate("/")}>← 返回首页</button>
        <h2>🗺 问道 · {decodeURIComponent(subjectId || "")}</h2>
        <span className="achieve-count">{pool.length}题 · {score}/{total}正确</span>
      </div>

      {/* Achievement toasts */}
      <ToastContainer toasts={toasts} dismiss={dismissToast} />

      {/* Breakthrough Modal */}
      {showBreakthrough && breakthroughInfo && (
        <div className="breakthrough-overlay" onClick={() => setShowBreakthrough(false)}>
          <div className="breakthrough-modal" onClick={(e) => e.stopPropagation()}>
            <span className="breakthrough-icon">{breakthroughInfo.toIcon}</span>
            <div className="breakthrough-title">✨ 境界突破 ✨</div>
            <div className="breakthrough-label">{breakthroughInfo.to}</div>
            <div className="breakthrough-from">
              <span>{breakthroughInfo.fromIcon} {breakthroughInfo.from}</span> → <strong>{breakthroughInfo.toIcon} {breakthroughInfo.to}</strong>
            </div>
            <div className="breakthrough-light" />
            <div className="breakthrough-desc">
              恭喜突破至{breakthroughInfo.to}！<br />
              修为已臻化境，修行之路更进一步。
            </div>
            <button className="breakthrough-btn" onClick={() => setShowBreakthrough(false)}>
              继续修炼
            </button>
          </div>
        </div>
      )}

      {/* Exp Popup */}
      {showExpPopup && expGained > 0 && (
        <div className={`exp-popup ${expGained >= 7 ? 'big' : ''}`}>
          +{expGained} 修为
        </div>
      )}

      {/* Combo Particles */}
      {showParticles && (
        <div className="combo-particles" style={{ top: '40%', left: '50%' }}>
          {particles.map((p) => (
            <div
              key={p.id}
              className="combo-particle"
              style={{
                background: p.color,
                '--dx': `${p.dx}px`,
                '--dy': `${p.dy}px`,
              } as React.CSSProperties}
            />
          ))}
        </div>
      )}

      <div className="answer-header">
        <span className="answer-progress">
          {currentIndex + 1} / {pool.length}
        </span>
        <span className="answer-type">{typeLabel}</span>
        <span className="answer-subject">{current.subject}</span>
        <span className="answer-year">{current.year}</span>
        <span className="answer-combo">
          <span className={`combo-indicator fire-${fireLevel} ${comboBreak ? 'combo-break' : ''}`}>
            <span className="combo-fire-emoji">{comboBreak ? '💥' : getFireEmoji(fireLevel)}</span>
            <span className="combo-count">{combo}</span>
            <span className="combo-label">连击</span>
          </span>
        </span>
        <span className="answer-daoxin" style={{
          fontSize: 11, color: "var(--color-azurite)", marginLeft: 8,
          padding: "2px 6px", borderRadius: 4, background: "var(--paper-light)",
        }}>
          道心 ×{getDaoXinMultiplier().toFixed(2)}
        </span>
        {hasTransmigratorBonus && (
          <span className="answer-transmigrator" style={{
            fontSize: 11, color: "#BA7517", marginLeft: 6,
            padding: "2px 6px", borderRadius: 4, background: "#FAEEDA",
          }}>
            🌀 {tmRemaining}/{tmMax}
          </span>
        )}
        <button onClick={() => setShowExitConfirm(true)}
          style={{ marginLeft: 8, padding: "2px 8px", borderRadius: 3, border: "1px solid var(--color-cinnabar)", background: "transparent", color: "var(--color-cinnabar)", fontSize: 10, cursor: "pointer" }}>
          退出
        </button>
      </div>

      <div className="answer-score-bar">
        <div className="score-item">
          正确 <strong>{score}</strong>
        </div>
        <div className="score-item">
          总题 <strong>{total}</strong>
        </div>
        <div className="score-item">
          正确率{" "}
          <strong>
            {total > 0 ? ((score / total) * 100).toFixed(1) : "0.0"}%
          </strong>
        </div>
        <div className="score-item">
          修为{" "}<strong>{storage.getProgress()?.cultivationExp || 0}</strong>
        </div>
      </div>

      <div className="answer-stem">
        <p>{current.stem}</p>
      </div>

      {(current as any).tableImage && (
        <div className="answer-table-image">
          <img
            src={(current as any).tableImage}
            alt="表格数据"
            style={{ maxWidth: "100%", borderRadius: 8, border: "1px solid #ddd" }}
          />
        </div>
      )}

      <div className="answer-options">
        {Object.entries(current.options).map(([letter, text]) => {
          const isSelected = selected.includes(letter);
          const isCorrect = submitted && current.correctAnswer.includes(letter);
          const isWrong = submitted && isSelected && !current.correctAnswer.includes(letter);

          let className = "option";
          if (isSelected && !submitted) className += " selected";
          if (isCorrect && submitted) className += " correct";
          if (isWrong && submitted) className += " wrong";
          if (submitted && !isSelected && current.correctAnswer.includes(letter))
            className += " missed";

          return (
            <button
              key={letter}
              className={className}
              onClick={() => handleSelect(letter)}
              disabled={submitted}
            >
              <span className="option-letter">{letter}</span>
              <span className="option-text">{text}</span>
            </button>
          );
        })}
      </div>

      {!submitted && (
        <button
          className="btn-submit"
          onClick={handleSubmit}
          disabled={selected.length === 0}
        >
          提交答案
        </button>
      )}

      {submitted && (
        <div className="answer-result">
          <div className={`result-badge ${selected.length > 0 && isAnswerCorrect(current, selected) ? "correct" : "wrong"}`}>
            {selected.length > 0 && isAnswerCorrect(current, selected)
              ? "✅ 回答正确！"
              : "❌ 回答错误"}
          </div>
          <div className="result-analysis">
            <p className="analysis-title">📖 解析：</p>
            <p className="analysis-text">{current.analysis}</p>
          </div>
          {currentIndex < pool.length - 1 && (
            <button className="btn-next" onClick={handleNext}>
              下一题 →
            </button>
          )}
        </div>
      )}

      <ConfirmModal
        open={showExitConfirm}
        title="退出答题"
        message="当前进度不会丢失，下次进入可继续答题"
        confirmText="退出"
        cancelText="继续答题"
        icon="🚪"
        onConfirm={() => { setShowExitConfirm(false); navigate("/"); }}
        onCancel={() => setShowExitConfirm(false)}
      />
    </div>
  );
}
