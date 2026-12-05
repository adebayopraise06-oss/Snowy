import type { DeckProgress, QuizSessionLog, StudyDeck, TopicAccuracy } from '../types/study';
import { isCardDue } from './spacedRepetition';

const DECKS_KEY = 'snowy_study_decks_v1';
const PROGRESS_KEY = 'snowy_study_progress_v1';
const QUIZ_LOGS_KEY = 'snowy_quiz_logs_v1';

export function loadSavedDecks(): StudyDeck[] {
  try {
    const raw = localStorage.getItem(DECKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudyDeck[]) : [];
  } catch {
    return [];
  }
}

export function saveDeck(deck: StudyDeck): StudyDeck[] {
  const existing = loadSavedDecks().filter((d) => d.id !== deck.id);
  const updated = [deck, ...existing].slice(0, 24);
  try {
    localStorage.setItem(DECKS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return updated;
}

export function deleteSavedDeck(deckId: string): StudyDeck[] {
  const updated = loadSavedDecks().filter((d) => d.id !== deckId);
  try {
    localStorage.setItem(DECKS_KEY, JSON.stringify(updated));
    const allProgress = loadAllProgress();
    delete allProgress[deckId];
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(allProgress));
    const remainingLogs = loadQuizLogs().filter((log) => log.deckId !== deckId);
    localStorage.setItem(QUIZ_LOGS_KEY, JSON.stringify(remainingLogs));
  } catch {
    // Ignore storage errors
  }
  return updated;
}

export function loadAllProgress(): Record<string, DeckProgress> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, DeckProgress>) : {};
  } catch {
    return {};
  }
}

export function loadDeckProgress(deckId: string): DeckProgress {
  const all = loadAllProgress();
  const entry = all[deckId];
  return {
    attempts: entry?.attempts ?? {},
    flaggedIds: Array.isArray(entry?.flaggedIds) ? entry.flaggedIds : [],
    masteredCardIds: Array.isArray(entry?.masteredCardIds) ? entry.masteredCardIds : [],
    spacedRepetition: entry?.spacedRepetition ?? {},
  };
}

export function saveDeckProgress(deckId: string, progress: DeckProgress): void {
  try {
    const all = loadAllProgress();
    all[deckId] = progress;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors
  }
}

export function loadQuizLogs(): QuizSessionLog[] {
  try {
    const raw = localStorage.getItem(QUIZ_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QuizSessionLog[]) : [];
  } catch {
    return [];
  }
}

export function appendQuizLog(log: QuizSessionLog): QuizSessionLog[] {
  const existing = loadQuizLogs();
  const updated = [log, ...existing].slice(0, 100);
  try {
    localStorage.setItem(QUIZ_LOGS_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
  return updated;
}

export function clearQuizLogs(): QuizSessionLog[] {
  try {
    localStorage.removeItem(QUIZ_LOGS_KEY);
  } catch {
    // Ignore storage errors
  }
  return [];
}

export interface DeckPerformanceSummary {
  deck: StudyDeck;
  answeredCount: number;
  correctCount: number;
  accuracyPct: number;
  dueCardsCount: number;
  masteredCardsCount: number;
  sessionCount: number;
  lastStudiedAt: string | null;
  topicStats: TopicAccuracy[];
  weakestTopic: TopicAccuracy | null;
}

export function computeDeckPerformance(
  deck: StudyDeck,
  progress: DeckProgress,
  logs: QuizSessionLog[],
): DeckPerformanceSummary {
  const deckLogs = logs.filter((l) => l.deckId === deck.id);
  const attempts = Object.values(progress.attempts);
  const answeredCount = deck.questions.filter((q) => Boolean(progress.attempts[q.id])).length;
  const correctCount = deck.questions.filter((q) => progress.attempts[q.id]?.isCorrect).length;

  // Prefer live attempts if user has answered questions, otherwise fall back to latest logged session
  const latestLog = deckLogs[0] ?? null;
  let accuracyPct = 0;
  if (answeredCount > 0) {
    accuracyPct = Math.round((correctCount / answeredCount) * 100);
  } else if (latestLog) {
    accuracyPct = latestLog.accuracyPct;
  }

  // Aggregate topic accuracy across logged sessions + current live attempts
  const topicTotals: Record<string, { correct: number; total: number }> = {};

  for (const log of deckLogs) {
    for (const tb of log.topicBreakdown) {
      if (!topicTotals[tb.topic]) {
        topicTotals[tb.topic] = { correct: 0, total: 0 };
      }
      topicTotals[tb.topic].correct += tb.correct;
      topicTotals[tb.topic].total += tb.total;
    }
  }

  // Always fold in current live attempts if no logs yet or if current attempts aren't logged yet
  if (deckLogs.length === 0 && attempts.length > 0) {
    for (const q of deck.questions) {
      const att = progress.attempts[q.id];
      if (!att) continue;
      if (!topicTotals[q.topic]) {
        topicTotals[q.topic] = { correct: 0, total: 0 };
      }
      topicTotals[q.topic].total += 1;
      if (att.isCorrect) topicTotals[q.topic].correct += 1;
    }
  }

  // Also factor spaced repetition lapses into weak topic detection
  const topicStats: TopicAccuracy[] = Object.entries(topicTotals)
    .filter(([, counts]) => counts.total > 0)
    .map(([topic, counts]) => ({
      topic,
      total: counts.total,
      correct: counts.correct,
      accuracyPct: Math.round((counts.correct / counts.total) * 100),
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct);

  const dueCardsCount = deck.questions.filter((q) =>
    isCardDue(progress.spacedRepetition[q.id]),
  ).length;

  const masteredCardsCount = deck.questions.filter((q) => {
    const sr = progress.spacedRepetition[q.id];
    return (sr && sr.repetitions >= 2 && sr.lastRating !== 'again') || progress.masteredCardIds.includes(q.id);
  }).length;

  const weakestTopic = topicStats.find((t) => t.accuracyPct < 80) ?? topicStats[0] ?? null;

  return {
    deck,
    answeredCount,
    correctCount,
    accuracyPct,
    dueCardsCount,
    masteredCardsCount,
    sessionCount: deckLogs.length,
    lastStudiedAt: latestLog?.completedAt ?? null,
    topicStats,
    weakestTopic,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function exportDeckAsMarkdown(deck: StudyDeck): void {
  const lines: string[] = [
    `# ${deck.title}`,
    `Source PDF: ${deck.fileName}`,
    `Summary: ${deck.summary}`,
    '',
    '---',
    '',
  ];

  deck.questions.forEach((q, idx) => {
    lines.push(`## ${idx + 1}. ${q.question}`);
    lines.push(`Topic: ${q.topic} | Reference: ${q.pageHint}`);
    if (q.options.length > 0) {
      lines.push('');
      q.options.forEach((opt, optIdx) => {
        const letter = String.fromCharCode(65 + optIdx);
        lines.push(`- ${letter}. ${opt}`);
      });
    }
    lines.push('');
    lines.push(`**Answer:** ${q.correctAnswer}`);
    lines.push(`**Explanation:** ${q.explanation}`);
    lines.push('');
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${deck.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'snowy-study-deck'}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAllStudyData(meta?: {
  theme?: string;
  preferences?: Record<string, unknown>;
}): void {
  const payload = {
    app: 'Snowy',
    owner: 'adebayopraise',
    exportedAt: new Date().toISOString(),
    theme: meta?.theme ?? 'light',
    preferences: meta?.preferences ?? null,
    decks: loadSavedDecks(),
    progress: loadAllProgress(),
    quizLogs: loadQuizLogs(),
  };

  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `snowy-study-export-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAllDecksAsMarkdown(): boolean {
  const decks = loadSavedDecks();
  if (decks.length === 0) return false;

  const sections = decks.map((deck) => {
    const lines: string[] = [
      `# ${deck.title}`,
      `Source PDF: ${deck.fileName}`,
      `Summary: ${deck.summary}`,
      '',
    ];
    deck.questions.forEach((q, idx) => {
      lines.push(`## ${idx + 1}. ${q.question}`);
      lines.push(`Topic: ${q.topic} | Reference: ${q.pageHint}`);
      if (q.options.length > 0) {
        lines.push('');
        q.options.forEach((opt, optIdx) => {
          const letter = String.fromCharCode(65 + optIdx);
          lines.push(`- ${letter}. ${opt}`);
        });
      }
      lines.push('');
      lines.push(`**Answer:** ${q.correctAnswer}`);
      lines.push(`**Explanation:** ${q.explanation}`);
      lines.push('');
    });
    return lines.join('\n');
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([sections.join('\n---\n\n')], {
    type: 'text/markdown;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `snowy-all-decks-${dateStamp}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}
