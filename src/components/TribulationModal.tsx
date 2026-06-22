import { useState, useEffect, useCallback } from "react";
import type { Question, Disciple } from "../data/types";
import {
  getTribulationPassThreshold, TRIBULATION_QUESTION_COUNT,
  TRIBULATION_COOLDOWN_MS, getTribulationReward,
} from "../data/types";
import { getRandomQuestions } from "../data/questions";

interface Props {
  disciple: Disciple;
  allDisciples: Disciple[];
  hasUltimateSpecSkill: boolean;
  onClose: () => void;
  onSuccess: (updated: Disciple, expGain: number, talentGain: number) => void;
  onFailure: (updated: Disciple) => void;
}

type Phase = "setup" | "quiz" | "result";

export default function TribulationModal({
  disciple, allDisciples, hasUltimateSpecSkill,
  onClose, onSuccess, onFailure,
}: Props) {
  const [phase, setPhase] = useState<Phase>("setup");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);

  const threshold = getTribulationPassThreshold(hasUltimateSpecSkill);
  const minCorrect = Math.ceil(TRIBULATION_QUESTION_COUNT * threshold);
  const reward = getTribulationReward(disciple);

  const startQuiz = useCallback(() => {
    const pool = getRandomQuestions(TRIBULATION_QUESTION_COUNT);
    setQuestions(pool);
    setIndex(0);
    setSelected([]);
    setSubmitted(false);
    setCorrectCount(0);
    setPhase("quiz");
  }, []);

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
    const isCorrect = current.correctAnswer.every((a) => selected.includes(a))
      && selected.length === current.correctAnswer.length;
    if (isCorrect) setCorrectCount((c) => c + 1);
    setSubmitted(true);
  };

  const handleNext = () => {
    if (index < questions.length - 1) {
      setIndex((i) => i + 1);
      setSelected([]);
      setSubmitted(false);
    } else {
      // 最后一道题已完成，correctCount 已包含本次结果
      const finalPassed = correctCount >= minCorrect;
      const expGain = disciple.level * 15 + disciple.comprehension * 2;
      const talentGain = Math.round(disciple.talent * 0.05 + 1);
      const updated: Disciple = {
        ...disciple,
        level: finalPassed ? disciple.level + 1 : disciple.level,
        talent: finalPassed ? Math.min(100, disciple.talent + talentGain) : disciple.talent,
        exp: finalPassed ? 0 : disciple.exp,
        expToNext: disciple.expToNext,
        tribulationCooldown: finalPassed ? undefined : Date.now() + TRIBULATION_COOLDOWN_MS,
        status: "idle",
      };
      if (finalPassed) {
        onSuccess(updated, expGain, talentGain);
      } else {
        onFailure(updated);
      }
    }
  };

  // Setup screen
  if (phase === "setup") {
    return (
      <div className="breakthrough-overlay" onClick={onClose}>
        <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: 420, textAlign: "center", padding: "24px" }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>⚡</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 8 }}>
            {disciple.name} · 渡劫试炼
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-tip-light)", marginBottom: 12 }}>
            答对 {minCorrect}/{TRIBULATION_QUESTION_COUNT} 题即渡劫成功
          </div>
          <div style={{
            background: "var(--paper-light)", borderRadius: 8, padding: "12px",
            fontSize: 12, color: "var(--ink-tip-light)", textAlign: "left", marginBottom: 16,
          }}>
            <div>当前境界：{disciple.level <= 3 ? "凡人" : disciple.level <= 6 ? "练气期" : disciple.level <= 9 ? "筑基期" : "金丹期"}</div>
            <div>渡劫后等级：Lv.{disciple.level} → Lv.{disciple.level + 1}</div>
            <div>资质 +{reward.talentGain} · 修为 +{reward.expGain}</div>
            <div style={{ color: "var(--cinnabar)", marginTop: 4 }}>📋 {TRIBULATION_QUESTION_COUNT} 道随机题 · {Math.round(threshold * 100)}% 正确率</div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={startQuiz}
              style={{ flex: 1, padding: "10px", borderRadius: 8, border: "none",
                background: "linear-gradient(135deg, var(--gold), var(--cinnabar))", color: "#fff",
                fontSize: 14, cursor: "pointer", minHeight: 44 }}>
              开始渡劫
            </button>
            <button onClick={onClose}
              style={{ padding: "10px 16px", borderRadius: 8, border: "1px solid #ddd",
                background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 14, cursor: "pointer" }}>
              取消
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Quiz in progress
  if (!current) return null;

  return (
    <div className="breakthrough-overlay" onClick={onClose}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 500, textAlign: "left", padding: "20px 24px" }}>
        
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <span style={{ fontSize: 16, fontWeight: 700, color: "var(--color-azurite)" }}>
            ⚡ 渡劫试炼 · {disciple.name}
          </span>
          <span style={{ fontSize: 12, color: "var(--color-bamboo)", fontWeight: 600 }}>
            ✅ {correctCount}/{TRIBULATION_QUESTION_COUNT}
          </span>
        </div>

        {/* Progress bar */}
        <div style={{ height: 4, background: "#eee", borderRadius: 2, marginBottom: 12 }}>
          <div style={{
            height: "100%", borderRadius: 2,
            background: "linear-gradient(90deg, var(--gold), var(--cinnabar))",
            width: `${((index + (submitted ? 1 : 0)) / TRIBULATION_QUESTION_COUNT) * 100}%`,
            transition: "width 0.3s",
          }} />
        </div>

        {/* Question */}
        <div className="exam-stem" style={{ marginBottom: 12 }}>
          <p style={{ fontSize: 14, color: "#333" }}>{current.stem}</p>
        </div>

        {/* Options */}
        <div className="answer-options" style={{ marginBottom: 12 }}>
          {Object.entries(current.options).map(([letter, text]) => {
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

        {/* Submit / Next */}
        {!submitted ? (
          <button className="btn-submit" onClick={handleSubmit}
            disabled={selected.length === 0}
            style={{ width: "100%", padding: 10, borderRadius: 8, border: "none",
              background: "var(--color-azurite)", color: "#fff", fontSize: 14, cursor: "pointer",
              opacity: selected.length === 0 ? 0.5 : 1 }}>
            提交答案
          </button>
        ) : (
          <div className="exam-nav">
            <div className={`result-badge ${submitted && current.correctAnswer.every((a) => selected.includes(a))
              && selected.length === current.correctAnswer.length ? "correct" : "wrong"}`}>
              {submitted && current.correctAnswer.every((a) => selected.includes(a))
                && selected.length === current.correctAnswer.length
                ? "✅ 正确"
                : `❌ 答案: ${current.correctAnswer.join(",")}`}
            </div>
            <button className="btn-next" onClick={handleNext}
              style={{ width: "100%", padding: 10, borderRadius: 8, border: "none",
                background: "var(--color-cinnabar)", color: "#fff", fontSize: 14, cursor: "pointer" }}>
              {index < questions.length - 1 ? "下一题 →" : "查看结果"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
