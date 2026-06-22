// ── Question loader ──

import type { Question, ExamConfig } from "./types";
import examConfigRaw from "./exam-config.json";

import questions_持续督导 from "./questions/持续督导.json";
import questions_定价销售 from "./questions/定价销售.json";
import questions_财务顾问 from "./questions/财务顾问.json";

export const examConfig = examConfigRaw as ExamConfig;

const questionBundles: Record<string, Question[]> = {
  "持续督导": questions_持续督导 as Question[],
  "定价销售": questions_定价销售 as Question[],
  "财务顾问": questions_财务顾问 as Question[],
};

export function getSubjectQuestions(subjectId: string): Question[] {
  return questionBundles[subjectId] || [];
}

export function getAllQuestions(): Question[] {
  return Object.values(questionBundles).flat();
}

export function getRandomQuestions(count: number, subjectId?: string): Question[] {
  const pool = [...(subjectId ? getSubjectQuestions(subjectId) : getAllQuestions())];
  const shuffled = pool.sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(count, shuffled.length));
}

export function isAnswerCorrect(question: Question, userAnswer: string[]): boolean {
  if (userAnswer.length !== question.correctAnswer.length) return false;
  const sorted = [...userAnswer].sort();
  const correct = [...question.correctAnswer].sort();
  return sorted.every((a, i) => a === correct[i]);
}

/** 根据 ID 查找题目 */
export function getQuestionById(id: string): Question | undefined {
  for (const bundle of Object.values(questionBundles)) {
    const found = bundle.find((q) => q.id === id);
    if (found) return found;
  }
  return undefined;
}

// ── 薄弱章节跟踪 ──
interface SubjectErrorStats {
  answered: number;
  wrong: number;
}

/** 获取各章节答题错误统计 */
export function getSubjectStats(): Record<string, SubjectErrorStats> {
  try {
    const raw = localStorage.getItem("game_subject_stats");
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

/** 记录一次答题结果（按章节） */
export function recordSubjectAnswer(subjectId: string, correct: boolean): void {
  const stats = getSubjectStats();
  if (!stats[subjectId]) stats[subjectId] = { answered: 0, wrong: 0 };
  stats[subjectId].answered++;
  if (!correct) stats[subjectId].wrong++;
  localStorage.setItem("game_subject_stats", JSON.stringify(stats));
}

/** 获取薄弱章节列表（错误率>40%且答题数>=3的章节） */
export function getWeakSubjects(): { id: string; name: string; errorRate: number }[] {
  const stats = getSubjectStats();
  const result: { id: string; name: string; errorRate: number }[] = [];
  const subjects = examConfig.subjects;
  for (const s of subjects) {
    const st = stats[s.id];
    if (st && st.answered >= 3) {
      const rate = st.wrong / st.answered;
      if (rate > 0.4) {
        result.push({ id: s.id, name: s.name, errorRate: Math.round(rate * 100) });
      }
    }
  }
  return result.sort((a, b) => b.errorRate - a.errorRate);
}
