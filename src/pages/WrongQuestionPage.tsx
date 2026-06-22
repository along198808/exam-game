import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { storage } from "../storage/LocalStorage";
import { getAllQuestions, isAnswerCorrect } from "../data/questions";
import type { Question, WrongQuestionEntry } from "../data/types";

export default function WrongQuestionPage() {
  const navigate = useNavigate();
  const [wrongEntries, setWrongEntries] = useState<WrongQuestionEntry[]>([]);
  const [reviewMode, setReviewMode] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [correctOnSubmit, setCorrectOnSubmit] = useState(false);

  // Load wrong questions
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

  // Handle answer selection
  const handleSelect = (letter: string) => {
    if (submitted) return;
    setSelected((prev) => {
      if (current?.type === "single" || current?.type === "judge") return [letter];
      return prev.includes(letter) ? prev.filter((l) => l !== letter) : [...prev, letter];
    });
  };

  // Submit — only show analysis, don't advance/remove yet
  const handleSubmit = () => {
    if (!current || submitted) return;
    setSubmitted(true);
    setCorrectOnSubmit(isAnswerCorrect(current, selected));
  };

  // Remove current question from wrong list if answered correctly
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

  // Next question
  const handleNext = () => {
    if (correctOnSubmit) {
      // Correct → array shrinks by 1, same index points to next question
      removeIfCorrect();
    } else {
      // Wrong → array unchanged, need to advance index
      setCurrentIndex((i) => i + 1);
    }
    resetReviewState();
  };

  // Previous question
  const handlePrev = () => {
    removeIfCorrect();
    setCurrentIndex((i) => Math.max(0, i - 1));
    resetReviewState();
  };

  // Back to list
  const handleBackToList = () => {
    removeIfCorrect();
    resetReviewState();
    setReviewMode(false);
  };

  // Clear all reviewed
  const handleClearReviewed = () => {
    storage.clearReviewedWrongQuestions();
    setWrongEntries(storage.getWrongQuestions().filter((e) => !e.reviewed));
  };

  // Back to home
  const handleGoHome = () => navigate("/");

  if (!reviewMode) {
    // ── List view ──
    return (
      <div className="wrong-page">
        <div className="wrong-header">
          <button className="btn-back" onClick={handleGoHome}>← 返回</button>
          <h2>📝 错题本</h2>
          <span className="wrong-count">{wrongQuestions.length} 题待复习</span>
        </div>

        {wrongQuestions.length === 0 ? (
          <div className="wrong-empty">
            <p>🎉 没有待复习的错题！</p>
            <p className="wrong-empty-sub">答题出错时会自动收录到这里</p>
          </div>
        ) : (
          <>
            <div className="wrong-actions">
              <button className="btn-primary" onClick={() => setReviewMode(true)}>
                开始复习 ({wrongQuestions.length})
              </button>
              <button className="btn-secondary" onClick={handleClearReviewed}>
                清除已复习
              </button>
            </div>

            <div className="wrong-list">
              {wrongQuestions.slice(0, 100).map((q, i) => (
                <div
                  key={q.id}
                  className="wrong-item"
                  onClick={() => {
                    setCurrentIndex(i);
                    setReviewMode(true);
                  }}
                >
                  <div className="wrong-item-meta">
                    <span className="wrong-item-subject">{q.wrong.subject}</span>
                    <span className="wrong-item-date">{q.wrong.wrongDate}</span>
                  </div>
                  <div className="wrong-item-stem">{q.stem.slice(0, 80)}...</div>
                  <div className="wrong-item-answer">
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

  // ── Review mode ──
  if (!current) {
    return (
      <div className="wrong-page">
        <div className="wrong-empty">
          <p>🎉 所有错题已复习完毕！</p>
          <button className="btn-primary" onClick={handleBackToList}>返回列表</button>
        </div>
      </div>
    );
  }

  return (
    <div className="wrong-page">
      <div className="wrong-review-header">
        <button className="btn-back" onClick={handleBackToList}>← 列表</button>
        <span>复习 {currentIndex + 1}/{wrongQuestions.length}</span>
      </div>

      <div className="wrong-review-question">
        <div className="answer-stem">
          <p>{current.stem}</p>
        </div>

        {(current as any).tableImage && (
          <div className="answer-table-image">
            <img src={(current as any).tableImage} alt="表格" style={{ maxWidth: "100%", borderRadius: 8, border: "1px solid #ddd" }} />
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
            if (submitted && !isSelected && current.correctAnswer.includes(letter)) className += " missed";

            return (
              <button key={letter} className={className} onClick={() => handleSelect(letter)} disabled={submitted}>
                <span className="option-letter">{letter}</span>
                <span className="option-text">{text}</span>
              </button>
            );
          })}
        </div>

        <div className="answer-actions">
          {!submitted ? (
            <button className="btn-primary" onClick={handleSubmit} disabled={selected.length === 0}>
              提交答案
            </button>
          ) : (
            <>
              <div className="answer-result">
                {isAnswerCorrect(current, selected)
                  ? "✅ 答对了！"
                  : `❌ 正确答案: ${current.correctAnswer.join(", ")}`}
              </div>
              <div className="answer-analysis">
                <p>{current.analysis}</p>
              </div>
            </>
          )}

          {/* Always show navigation when submitted */}
          {submitted && (
            <div className="wrong-nav">
              {currentIndex > 0 && (
                <button className="btn-secondary" onClick={handlePrev}>
                  ← 上一题
                </button>
              )}
              {(currentIndex < wrongQuestions.length - 1) && (
                <button className="btn-primary" onClick={handleNext}>
                  下一题 →
                </button>
              )}
              {currentIndex >= wrongQuestions.length - 1 && (
                <button className="btn-primary" onClick={handleBackToList}>
                  完成复习 ✓
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
