import { useState, useEffect } from "react";
import { storage } from "../storage/LocalStorage";
import { getAllQuestions, isAnswerCorrect } from "../data/questions";
import type { Question, WrongQuestionEntry } from "../data/types";

export default function WrongQuestionContent() {
  const [wrongEntries, setWrongEntries] = useState<WrongQuestionEntry[]>([]);
  const [reviewMode, setReviewMode] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [correctOnSubmit, setCorrectOnSubmit] = useState(false);

  useEffect(() => {
    setWrongEntries(storage.getWrongQuestions().filter((e) => !e.reviewed));
  }, []);

  const allQuestions = getAllQuestions();
  const wrongQuestions: (Question & { wrong: WrongQuestionEntry })[] = wrongEntries
    .map((we) => {
      const q = allQuestions.find((q) => q.id === we.questionId);
      return q ? { ...q, wrong: we } : null;
    })
    .filter(Boolean) as (Question & { wrong: WrongQuestionEntry })[];

  const current = wrongQuestions[currentIndex];

  const handleSelect = (letter: string) => {
    if (submitted) return;
    setSelected((prev) => {
      if (current?.type === "single" || current?.type === "judge") return [letter];
      return prev.includes(letter) ? prev.filter((l) => l !== letter) : [...prev, letter];
    });
  };

  const handleSubmit = () => {
    if (!current || submitted) return;
    setSubmitted(true);
    setCorrectOnSubmit(isAnswerCorrect(current, selected));
  };

  const removeIfCorrect = () => {
    if (correctOnSubmit && current) {
      storage.removeWrongQuestion(current.id);
      setWrongEntries((prev) => prev.filter((e) => e.questionId !== current.id));
    }
  };

  const resetReviewState = () => {
    setSelected([]);
    setSubmitted(false);
    setCorrectOnSubmit(false);
  };

  const handleNext = () => {
    if (correctOnSubmit) {
      removeIfCorrect();
    } else {
      setCurrentIndex((i) => i + 1);
    }
    resetReviewState();
  };

  const handlePrev = () => {
    removeIfCorrect();
    setCurrentIndex((i) => Math.max(0, i - 1));
    resetReviewState();
  };

  const handleBackToList = () => {
    removeIfCorrect();
    resetReviewState();
    setReviewMode(false);
  };

  const handleClearReviewed = () => {
    storage.clearReviewedWrongQuestions();
    setWrongEntries(storage.getWrongQuestions().filter((e) => !e.reviewed));
  };

  if (!reviewMode) {
    return (
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <span style={{ fontSize: 12, color: "var(--ink-tip-light)" }}>{wrongQuestions.length} 题待复习</span>
        </div>

        {wrongQuestions.length === 0 ? (
          <div style={{ textAlign: "center", padding: 24 }}>
            <p style={{ fontSize: 16, margin: "4px 0" }}>🎉 没有待复习的错题！</p>
            <p style={{ fontSize: 11, color: "var(--ink-tip-light)" }}>答题出错时会自动收录到这里</p>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <button className="btn-primary" onClick={() => setReviewMode(true)}
                style={{ flex: 1, textAlign: "center" }}>
                开始复习 ({wrongQuestions.length})
              </button>
              <button className="btn-secondary" onClick={handleClearReviewed}>清除已复习</button>
            </div>

            <div style={{ maxHeight: 400, overflowY: "auto" }}>
              {wrongQuestions.slice(0, 100).map((q, i) => (
                <div key={q.id}
                  onClick={() => { setCurrentIndex(i); setReviewMode(true); }}
                  style={{ padding: "8px 10px", borderBottom: "1px solid var(--ink-border-thin)", cursor: "pointer", fontSize: 12 }}
                >
                  <div style={{ display: "flex", gap: 8, color: "var(--ink-tip-light)", fontSize: 10, marginBottom: 2 }}>
                    <span>{q.wrong.subject}</span>
                    <span>{q.wrong.wrongDate}</span>
                  </div>
                  <div style={{ color: "var(--ink-text-normal)", marginBottom: 2 }}>{q.stem.slice(0, 80)}...</div>
                  <div style={{ color: "var(--color-cinnabar)", fontSize: 10 }}>
                    你的答案: {q.wrong.userAnswer.join(", ")}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  if (!current) {
    return (
      <div style={{ textAlign: "center", padding: 24 }}>
        <p style={{ fontSize: 16, margin: "4px 0" }}>🎉 所有错题已复习完毕！</p>
        <button className="btn-primary" onClick={handleBackToList}>返回列表</button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <button className="btn-back" onClick={handleBackToList}>← 列表</button>
        <span style={{ fontSize: 12, color: "var(--ink-tip-light)" }}>复习 {currentIndex + 1}/{wrongQuestions.length}</span>
      </div>

      <div className="answer-stem" style={{ marginBottom: 12 }}>
        <p>{current.stem}</p>
      </div>

      {(current as any).tableImage && (
        <div style={{ marginBottom: 12 }}>
          <img src={(current as any).tableImage} alt="表格" style={{ maxWidth: "100%", borderRadius: 8, border: "1px solid #ddd" }} />
        </div>
      )}

      <div className="answer-options" style={{ marginBottom: 12 }}>
        {Object.entries(current.options).map(([letter, text]) => {
          const isSelected = selected.includes(letter);
          const isCorrect = submitted && current.correctAnswer.includes(letter);
          const isWrong = submitted && isSelected && !current.correctAnswer.includes(letter);
          let className = "option";
          if (isSelected && !submitted) className += " selected";
          if (isCorrect && submitted) className += " correct";
          if (isWrong && submitted) className += " wrong";
          if (submitted && !isSelected && current.correctAnswer.includes(letter)) className += " missed";
          return (
            <button key={letter} className={className} onClick={() => handleSelect(letter)} disabled={submitted}>
              <span className="option-letter">{letter}</span>
              <span className="option-text">{text}</span>
            </button>
          );
        })}
      </div>

      {!submitted ? (
        <button className="btn-primary" onClick={handleSubmit} disabled={selected.length === 0}
          style={{ display: "block", width: "100%", marginBottom: 12 }}>
          提交答案
        </button>
      ) : (
        <>
          <div className="answer-result" style={{ marginBottom: 8 }}>
            {isAnswerCorrect(current, selected) ? "✅ 答对了！" : `❌ 正确答案: ${current.correctAnswer.join(", ")}`}
          </div>
          <div className="answer-analysis" style={{ marginBottom: 12 }}>
            <p>{current.analysis}</p>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
            {currentIndex > 0 ? (
              <button className="btn-secondary" onClick={handlePrev}>← 上一题</button>
            ) : null}
            {currentIndex < wrongQuestions.length - 1 ? (
              <button className="btn-primary" onClick={handleNext}>下一题 →</button>
            ) : (
              <button className="btn-primary" onClick={handleBackToList}>完成复习 ✓</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
