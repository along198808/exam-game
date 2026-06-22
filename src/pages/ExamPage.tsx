import { useState, useEffect, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import { getAllQuestions, isAnswerCorrect, getSubjectQuestions, getWeakSubjects } from "../data/questions";
import { examConfig } from "../data/questions";
import type { Question, ExamSubject } from "../data/types";
import { getRealm } from "../data/types";
import { storage } from "../storage/LocalStorage";
import { useAchievementCheck } from "../hooks/useAchievements";
import { ToastContainer } from "../components/ToastContainer";
import WrongQuestionContent from "../components/WrongQuestionContent";

// ── Tab zhi- ──
type ExamTab = "library" | "mock" | "wrong";

// ── Mock Exam Constants ──
const EXAM_OPTIONS = [10, 20, 30] as const;
const EXAM_TIME = { 10: 300, 20: 600, 30: 900 } as const;

export default function ExamPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<ExamTab>("library");

  return (
    <div className="exam-page">
      {/* ── Header（统一 sticky 风格） ── */}
      <div className="achieve-header">
        <button className="btn-back" onClick={() => navigate("/")}>← 返回首页</button>
        <h2 style={{ flex: 1, margin: 0, fontSize: 18 }}>🧘 问道</h2>
      </div>

      {/* ── Tab Nav ── */}
      <div style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
        {[
          { id: "library" as const, label: "考试题库", icon: "📚" },
          { id: "mock" as const, label: "限时模拟考", icon: "⏱" },
          { id: "wrong" as const, label: "错题本", icon: "📝" },
        ].map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{
            padding: "6px 16px", borderRadius: 5, fontSize: 13, cursor: "pointer",
            fontWeight: tab === t.id ? 700 : 400,
            border: tab === t.id ? "2px solid var(--color-azurite)" : "1px solid var(--border-soft)",
            background: tab === t.id ? "rgba(45,80,117,0.08)" : "var(--paper-light)",
            color: tab === t.id ? "var(--color-azurite)" : "var(--ink-light)",
          }}>{t.icon} {t.label}</button>
        ))}
      </div>

      {/* ── Tab 1: 考试题库 ── */}
      {tab === "library" && <ExamLibrary />}

      {/* ── Tab 2: 限时模拟考 ── */}
      {tab === "mock" && <MockExam />}

      {/* ── Tab 3: 错题本 ── */}
      {tab === "wrong" && <WrongQuestionContent />}
    </div>
  );
}

/* ════════════════════════════════════════
   考试题库 Tab
   ════════════════════════════════════════ */
function ExamLibrary() {
  const subjects: (ExamSubject & { count: number })[] = examConfig.subjects.map((s) => ({
    ...s,
    count: getSubjectQuestions(s.id).length,
  }));
  const total = subjects.reduce((sum, s) => sum + s.count, 0);
  const weakSubjects = getWeakSubjects();

  return (
    <div className="exam-list">
      <p style={{ fontSize: 11, color: "var(--ink-tip-light)", marginBottom: 10 }}>
        选择科目开始刷题，每题答对获得修为 + 灵石
      </p>
      <div className="exam-cards">
        {subjects.map((s) => {
          const weak = weakSubjects.find((w) => w.id === s.id);
          return (
            <Link key={s.id} to={`/answer/${encodeURIComponent(s.id)}`} className="exam-card">
              <div className="exam-card-dot" />
              <div className="exam-card-info">
                <h3>{s.name}</h3>
                <span className="exam-count">{s.count} 题</span>
              </div>
              {weak && (
                <span style={{
                  fontSize: 10, color: "#fff", background: "var(--color-cinnabar)",
                  borderRadius: 4, padding: "2px 6px", marginLeft: 4, whiteSpace: "nowrap",
                }}>
                  薄弱 ⚠️{weak.errorRate}%
                </span>
              )}
              <span className="exam-arrow">→</span>
            </Link>
          );
        })}
      </div>
      <p className="exam-total">总计 {total} 道题目</p>
      {weakSubjects.length > 0 && (
        <div className="weak-alert">
          <div style={{ marginBottom: 6 }}>⚠️ 薄弱章节：</div>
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
          <div className="weak-alert-detail" style={{ marginTop: 6 }}>点击章节直接刷题，针对性提升薄弱点</div>
        </div>
      )}
    </div>
  );
}

/* ════════════════════════════════════════
   限时模拟考 Tab
   ════════════════════════════════════════ */
function MockExam() {
  const navigate = useNavigate();
  const [count, setCount] = useState<number>(20);
  const [started, setStarted] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [results, setResults] = useState<{ correct: number; total: number; details: { q: Question; correct: boolean; picked: string[] }[] }>(
    { correct: 0, total: 0, details: [] }
  );
  const [timeLeft, setTimeLeft] = useState(0);
  const [finished, setFinished] = useState(false);
  const [expGained, setExpGained] = useState(0);

  const { toasts, check: checkAchievements, dismissToast } = useAchievementCheck();

  const start = useCallback(() => {
    const pool = getAllQuestions();
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
    setQuestions(shuffled);
    setTimeLeft(EXAM_TIME[count as keyof typeof EXAM_TIME]);
    setStarted(true);
    setFinished(false);
    setIndex(0);
    setSelected([]);
    setSubmitted(false);
    setExpGained(0);
    setResults({ correct: 0, total: 0, details: [] });
  }, [count]);

  useEffect(() => {
    if (!started || finished) return;
    if (timeLeft <= 0) { handleFinish(); return; }
    const t = setInterval(() => setTimeLeft((t) => t - 1), 1000);
    return () => clearInterval(t);
  }, [started, finished, timeLeft]);

  const current = questions[index];

  const handleSelect = (letter: string) => {
    if (submitted) return;
    setSelected((prev) => {
      if (current?.type === "single" || current?.type === "judge") return [letter];
      return prev.includes(letter) ? prev.filter((l) => l !== letter) : [...prev, letter];
    });
  };

  const handleSubmit = () => {
    if (!current || submitted) return;
    const correct = isAnswerCorrect(current, selected);
    setSubmitted(true);
    setResults((r) => ({
      correct: r.correct + (correct ? 1 : 0),
      total: r.total + 1,
      details: [...r.details, { q: current, correct, picked: selected }],
    }));
    if (correct) setExpGained((e) => e + 1);
  };

  const handleNext = () => {
    if (index < questions.length - 1) {
      setIndex((i) => i + 1);
      setSelected([]);
      setSubmitted(false);
    } else {
      handleFinish();
    }
  };

  const handleFinish = () => {
    const correctCount = results.correct + (submitted && current && isAnswerCorrect(current, selected) ? 1 : 0);
    const disciples = storage.getDisciples();
    const hasTianjiao = disciples.some((d) => d.specialType === "tianjiao" || d.specialUniqueId?.includes("smq"));
    const expPerCorrect = hasTianjiao ? 2 : 1;
    const exp = correctCount * expPerCorrect;

    const progress = storage.getProgress() || {
      cultivationLevel: "凡人", cultivationExp: 0, sectPower: 0,
      resources: { spiritStones: 0, cultivation: 0, disciples: 0 },
    };
    progress.cultivationExp += exp;
    progress.cultivationLevel = getRealm(progress.cultivationExp).name;
    storage.saveProgress(progress);

    const today = new Date().toISOString().slice(0, 10);
    const cult = storage.getDailyCultivation(today) || {
      date: today, baseGranted: false, quizExp: 0, comboExp: 0, totalExp: 0,
    };
    cult.quizExp += exp;
    cult.totalExp += exp;
    storage.saveDailyCultivation(cult);

    const total = results.total + (submitted && current ? 1 : 0);
    const accuracy = total > 0 ? correctCount / total : 0;
    const cum = storage.getCumulativeStats();
    cum.examCount += 1;
    cum.examBestAccuracy = Math.max(cum.examBestAccuracy, accuracy);
    cum.realmName = getRealm(progress.cultivationExp).name;
    storage.saveCumulativeStats(cum);
    checkAchievements(cum);

    const allDetails = [
      ...results.details,
      ...(submitted && current ? [{ q: current, correct: isAnswerCorrect(current, selected), picked: selected }] : []),
    ];
    for (const d of allDetails) {
      if (!d.correct) {
        storage.saveWrongQuestion({
          questionId: d.q.id, subject: d.q.subject,
          userAnswer: d.picked, correctAnswer: d.q.correctAnswer,
          wrongDate: new Date().toISOString().slice(0, 10), reviewed: false, reviewCount: 0,
        });
      }
    }

    setExpGained(exp);
    setFinished(true);
  };

  const finalCorrect = results.correct + (submitted && current && isAnswerCorrect(current, selected) ? 1 : 0);
  const finalTotal = results.total + (submitted && current ? 1 : 0);
  const finalAccuracy = finalTotal > 0 ? Math.round((finalCorrect / finalTotal) * 100) : 0;

  // Setup screen
  if (!started) {
    return (
      <div>
        <ToastContainer toasts={toasts} dismiss={dismissToast} />
        <div className="exam-setup">
          <h2 style={{ fontSize: 16, marginBottom: 6 }}>⏱ 限时模拟考</h2>
          <p className="exam-setup-desc">全科随机抽题 · 限时作答 · 检测真实水平</p>
          <div className="exam-count-select">
            {EXAM_OPTIONS.map((n) => (
              <button key={n} className={`exam-option-btn ${count === n ? "active" : ""}`} onClick={() => setCount(n)}>
                {n} 题（{Math.floor(EXAM_TIME[n] / 60)} 分钟）
              </button>
            ))}
          </div>
          <button className="btn-primary" onClick={start} style={{ marginBottom: 12 }}>开始考试</button>
          <div style={{ fontSize: 11, color: "var(--color-azurite)", background: "rgba(45,80,117,0.06)", borderRadius: 6, padding: "10px 14px", lineHeight: 1.7, border: "1px solid rgba(45,80,117,0.15)" }}>
            📌 本次收益说明<br />
            ✅ 答对可得少量修为（<strong>约日常刷题30%</strong>）<br />
            ❌ 无灵石、无连击加成、无丹药掉落、藏经阁/道心 buff 不生效<br />
            🏆 专属成就：考场稳手、限时达人、满分冲刺只在模拟考解锁<br />
            💡 适合每周 1-2 次阶段性自测，和日常刷题互补
          </div>
        </div>
      </div>
    );
  }

  // Results screen
  if (finished) {
    return (
      <div>
        <ToastContainer toasts={toasts} dismiss={dismissToast} />
        <div className="exam-result">
          <h2 style={{ fontSize: 16 }}>📊 模拟考完成</h2>
          <div className="exam-result-score">
            <span className="exam-score-num">{finalCorrect}/{finalTotal}</span>
            <span className="exam-score-pct">{finalAccuracy}%</span>
          </div>
          {expGained > 0 && (
            <div style={{ fontSize: 13, color: "var(--color-azurite)", marginBottom: 10, padding: "6px 12px", background: "rgba(45,80,117,0.06)", borderRadius: 6, display: "inline-block" }}>
              🧘 修为 +{expGained}
            </div>
          )}
          {expGained === 0 && (
            <div style={{ fontSize: 12, color: "var(--ink-tip-light)", marginBottom: 10 }}>
              答对才能获得修为，下次加油！
            </div>
          )}
          {finalAccuracy >= 90 && <div style={{ fontSize: 12, color: "var(--color-bamboo)", fontWeight: 600, marginBottom: 8 }}>🏆 优秀！你是考场稳手！</div>}
          {finalAccuracy === 100 && <div style={{ fontSize: 12, color: "#D4A017", fontWeight: 700, marginBottom: 8 }}>🎯 满分！完美通关！</div>}
          <div className="exam-detail-header">逐题回顾</div>
          <div className="exam-result-details">
            {results.details.map((d, i) => (
              <div key={i} className={`exam-detail-item ${d.correct ? "correct" : "wrong"}`}>
                <span>{d.correct ? "✅" : "❌"}</span>
                <span className="exam-detail-stem">{d.q.stem.slice(0, 40)}...</span>
                <span className="exam-detail-answer">答案: {d.q.correctAnswer.join(",")}</span>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 12 }}>
            <button className="btn-primary" onClick={start}>再来一次</button>
            <button className="btn-secondary" onClick={() => navigate("/")}>返回首页</button>
          </div>
        </div>
      </div>
    );
  }

  // Exam in progress
  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  const typeLabel = current?.type === "single" ? "单选题" : current?.type === "multi" ? "多选题" : "判断题";
  const liveCorrect = results.correct + (submitted && isAnswerCorrect(current, selected) ? 1 : 0);

  return (
    <div>
      <ToastContainer toasts={toasts} dismiss={dismissToast} />
      <div className="exam-header">
        <span className="exam-progress">{index + 1}/{questions.length}</span>
        <span className="exam-type">{typeLabel}</span>
        <span className={`exam-timer ${timeLeft < 60 ? "urgent" : ""}`}>⏱ {mins}:{String(secs).padStart(2, "0")}</span>
        <span style={{ fontSize: 10, color: "var(--color-azurite)", marginLeft: 8 }}>✅ {liveCorrect}/{results.total + (submitted ? 1 : 0)}</span>
        <button className="btn-quit" onClick={handleFinish}>交卷</button>
      </div>

      <div className="exam-stem"><p>{current?.stem}</p></div>

      <div className="answer-options">
        {current && Object.entries(current.options).map(([letter, text]) => {
          const isSelected = selected.includes(letter);
          const isCorrect = submitted && current.correctAnswer.includes(letter);
          const isWrong = submitted && isSelected && !current.correctAnswer.includes(letter);
          let cls = "option";
          if (isSelected && !submitted) cls += " selected";
          if (isCorrect && submitted) cls += " correct";
          if (isWrong && submitted) cls += " wrong";
          if (submitted && !isSelected && current.correctAnswer.includes(letter)) cls += " missed";
          return (
            <button key={letter} className={cls} onClick={() => handleSelect(letter)} disabled={submitted}>
              <span className="option-letter">{letter}</span>
              <span className="option-text">{text}</span>
            </button>
          );
        })}
      </div>

      {!submitted ? (
        <button className="btn-submit" onClick={handleSubmit} disabled={selected.length === 0}>提交</button>
      ) : (
        <div className="exam-nav">
          {current && (
            <div className={`result-badge ${isAnswerCorrect(current, selected) ? "correct" : "wrong"}`}>
              {isAnswerCorrect(current, selected) ? "✅ 正确" : `❌ 答案: ${current.correctAnswer.join(",")}`}
            </div>
          )}
          <button className="btn-next" onClick={handleNext}>
            {index < questions.length - 1 ? "下一题 →" : "查看结果"}
          </button>
        </div>
      )}
    </div>
  );
}
