import { useState, useEffect } from "react";
import { storage } from "../storage/LocalStorage";
import { getRandomQuestions } from "../data/questions";
import { isAnswerCorrect } from "../data/questions";
import type { Question } from "../data/types";

interface Props {
  onClose: () => void;
}

export default function ExamModal({ onClose }: Props) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setQuestions(getRandomQuestions(50));
  }, []);

  const current = questions[idx];

  const handleSelect = (letter: string) => {
    if (submitted) return;
    if (!current) return;
    if (current.type === "single" || current.type === "judge") {
      setSelected([letter]);
    } else {
      setSelected((prev) => prev.includes(letter) ? prev.filter((l) => l !== letter) : [...prev, letter]);
    }
  };

  const handleSubmit = () => {
    if (!current || selected.length === 0) return;
    const correct = isAnswerCorrect(current, selected);
    setSubmitted(true);
    if (correct) setScore((s) => s + 1);
  };

  const handleNext = () => {
    if (idx < 49) {
      setIdx(idx + 1);
      setSelected([]);
      setSubmitted(false);
    } else {
      // 殿试结束
      setFinished(true);
      const sect = storage.getSectState();
      const rewardBooks = Math.floor(score / 5);
      const rewardStones = score * 5;
      sect.ancientBooks += rewardBooks;
      sect.spiritStones += rewardStones;
      storage.saveSectState(sect);
      setMsg(`🎉 殿试完成！答对 ${score}/50 题，获得 📚+${rewardBooks} 💎+${rewardStones}`);
    }
  };

  if (questions.length === 0) return null;

  if (finished) {
    return (
      <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
        <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
          style={{ maxWidth: 420, textAlign: "center", padding: "24px" }}>
          <div style={{ fontSize: 42, marginBottom: 8 }}>🎓</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 4 }}>月度殿试 · 成绩</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 8 }}>
            <div style={{ textAlign: "center", padding: "6px 12px", borderRadius: 6, background: "rgba(45,80,117,0.08)" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "var(--color-azurite)" }}>{score}</div>
              <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>答对</div>
            </div>
            <div style={{ textAlign: "center", padding: "6px 12px", borderRadius: 6, background: "rgba(212,160,23,0.08)" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "#D4A017" }}>{Math.round(score / 50 * 100)}%</div>
              <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>正确率</div>
            </div>
            <div style={{ textAlign: "center", padding: "6px 12px", borderRadius: 6, background: "rgba(79,112,65,0.08)" }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: "var(--color-bamboo)" }}>{score >= 40 ? "甲" : score >= 30 ? "乙" : score >= 20 ? "丙" : "丁"}</div>
              <div style={{ fontSize: 9, color: "var(--ink-tip-light)" }}>品级</div>
            </div>
          </div>
          {msg && <div style={{ fontSize: 12, color: "var(--color-bamboo)", marginBottom: 10, lineHeight: 1.6 }}>{msg}</div>}
          <button onClick={onClose}
            style={{ padding: "10px 32px", borderRadius: 8, border: "none",
              background: "linear-gradient(135deg, var(--color-azurite), var(--color-azurite))", color: "#fff",
              fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
            完成
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="breakthrough-overlay" onClick={onClose} style={{ zIndex: 10000 }}>
      <div className="recruit-modal" onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 520, textAlign: "center", padding: "20px", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: "var(--color-azurite)", marginBottom: 8 }}>
          🎓 月度殿试 {idx + 1}/50
          <span style={{ fontSize: 12, color: "var(--ink-light)", marginLeft: 8 }}>答对 {score} 题</span>
        </div>

        {current && (
          <>
            <div style={{
              background: "var(--paper-light)", borderRadius: 8, padding: "12px 14px",
              fontSize: 14, color: "#333", lineHeight: 1.6, marginBottom: 12, textAlign: "left",
            }}>
              <div style={{ fontSize: 11, color: "var(--ink-tip-light)", marginBottom: 4 }}>
                {current.subject} · {current.type === "single" ? "单选题" : current.type === "multi" ? "多选题" : "判断题"}
              </div>
              {current.stem}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
              {Object.entries(current.options).map(([letter, text]) => {
                const isSelected = selected.includes(letter);
                const isCorrect = submitted && current.correctAnswer.includes(letter);
                const isWrong = submitted && isSelected && !current.correctAnswer.includes(letter);
                return (
                  <button key={letter} onClick={() => handleSelect(letter)}
                    disabled={submitted}
                    style={{
                      display: "block", width: "100%", padding: "10px 14px", borderRadius: 8,
                      border: isCorrect ? "2px solid var(--color-bamboo)" : isWrong ? "2px solid var(--color-cinnabar)" :
                             isSelected ? "2px solid var(--color-azurite)" : "1.5px solid #eee",
                      background: isCorrect ? "rgba(79,112,65,0.1)" : isWrong ? "rgba(158,43,37,0.08)" :
                                   isSelected ? "var(--paper-light)" : "#fff",
                      cursor: submitted ? "default" : "pointer", textAlign: "left", fontSize: 13,
                    }}>
                    <strong>{letter}.</strong> {text}
                  </button>
                );
              })}
            </div>

            {submitted && (
              <div style={{ fontSize: 12, color: selected.length > 0 && isAnswerCorrect(current, selected) ? "var(--color-bamboo)" : "var(--color-cinnabar)", marginBottom: 8 }}>
                {selected.length > 0 && isAnswerCorrect(current, selected) ? "✅ 正确！" : "❌ 错误"}
                <div style={{ fontSize: 11, color: "var(--ink-tip-light)", marginTop: 4, textAlign: "left", padding: "8px 10px", background: "var(--paper-light)", borderRadius: 6 }}>
                  <strong>解析：</strong>{current.analysis}
                </div>
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              {!submitted ? (
                <button onClick={handleSubmit} disabled={selected.length === 0}
                  style={{
                    flex: 1, padding: "10px", borderRadius: 8, border: "none",
                    background: selected.length > 0 ? "linear-gradient(135deg, var(--color-azurite), var(--color-azurite))" : "var(--border-soft)",
                    color: selected.length > 0 ? "#fff" : "var(--ink-light)", fontSize: 14,
                    cursor: selected.length > 0 ? "pointer" : "not-allowed",
                  }}>
                  提交答案
                </button>
              ) : (
                <button onClick={handleNext}
                  style={{
                    flex: 1, padding: "10px", borderRadius: 8, border: "none",
                    background: "linear-gradient(135deg, var(--color-bamboo), #5DCAA5)", color: "#fff",
                    fontSize: 14, cursor: "pointer",
                  }}>
                  {idx < 49 ? "下一题 →" : "查看成绩"}
                </button>
              )}
              <button onClick={onClose}
                style={{ padding: "10px 16px", borderRadius: 8, border: "1px solid #ddd",
                  background: "var(--paper-base)", color: "var(--ink-tip-light)", fontSize: 14, cursor: "pointer" }}>
                退出
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
