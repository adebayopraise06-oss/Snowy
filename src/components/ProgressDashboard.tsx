import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Layers,
  ListChecks,
  Trash2,
} from 'lucide-react';
import type { QuizSessionLog, StudyDeck, StudyMode } from '../types/study';
import { computeDeckPerformance, loadAllProgress } from '../utils/storage';

interface ProgressDashboardProps {
  savedDecks: StudyDeck[];
  quizLogs: QuizSessionLog[];
  onBackToStudio: () => void;
  onOpenDeckStudy: (deck: StudyDeck, mode: StudyMode, topic?: string) => void;
  onClearLogs: () => void;
}

interface AggregatedTopicRow {
  deck: StudyDeck;
  topic: string;
  correct: number;
  total: number;
  accuracyPct: number;
}

export function ProgressDashboard({
  savedDecks,
  quizLogs,
  onBackToStudio,
  onOpenDeckStudy,
  onClearLogs,
}: ProgressDashboardProps) {
  const [selectedDeckId, setSelectedDeckId] = useState<string>('ALL');

  const allProgress = useMemo(() => loadAllProgress(), [savedDecks, quizLogs]);

  const deckSummaries = useMemo(() => {
    return savedDecks.map((deck) => {
      const progress = allProgress[deck.id] ?? {
        attempts: {},
        flaggedIds: [],
        masteredCardIds: [],
        spacedRepetition: {},
      };
      return computeDeckPerformance(deck, progress, quizLogs);
    });
  }, [savedDecks, allProgress, quizLogs]);

  const filteredSummaries = useMemo(() => {
    if (selectedDeckId === 'ALL') return deckSummaries;
    return deckSummaries.filter((s) => s.deck.id === selectedDeckId);
  }, [deckSummaries, selectedDeckId]);

  const filteredLogs = useMemo(() => {
    if (selectedDeckId === 'ALL') return quizLogs;
    return quizLogs.filter((l) => l.deckId === selectedDeckId);
  }, [quizLogs, selectedDeckId]);

  const kpis = useMemo(() => {
    let totalAnswered = 0;
    let totalCorrect = 0;
    let dueCards = 0;

    if (filteredLogs.length > 0) {
      for (const log of filteredLogs) {
        totalAnswered += log.answeredCount;
        totalCorrect += log.correctCount;
      }
    } else {
      for (const summary of filteredSummaries) {
        totalAnswered += summary.answeredCount;
        totalCorrect += summary.correctCount;
      }
    }

    for (const summary of filteredSummaries) {
      dueCards += summary.dueCardsCount;
    }

    const accuracyPct = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

    return {
      accuracyPct,
      totalAnswered,
      totalCorrect,
      sessionsCount: filteredLogs.length,
      dueCards,
    };
  }, [filteredLogs, filteredSummaries]);

  const topicRows: AggregatedTopicRow[] = useMemo(() => {
    const rows: AggregatedTopicRow[] = [];
    for (const summary of filteredSummaries) {
      for (const t of summary.topicStats) {
        rows.push({
          deck: summary.deck,
          topic: t.topic,
          correct: t.correct,
          total: t.total,
          accuracyPct: t.accuracyPct,
        });
      }
    }
    return rows.sort((a, b) => a.accuracyPct - b.accuracyPct || a.correct - b.correct);
  }, [filteredSummaries]);

  const weakAreas = useMemo(
    () => topicRows.filter((row) => row.accuracyPct < 75),
    [topicRows],
  );

  return (
    <main className="max-w-[1200px] mx-auto px-6 sm:px-8 py-8 lg:py-10 space-y-10">
      {/* Header */}
      <section className="space-y-5 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Studio</span>
          </button>

          {savedDecks.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="progress-pdf-filter" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Document:
              </label>
              <select
                id="progress-pdf-filter"
                value={selectedDeckId}
                onChange={(e) => setSelectedDeckId(e.target.value)}
                className="h-9 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="ALL">All PDF Documents ({savedDecks.length})</option>
                {savedDecks.map((deck) => (
                  <option key={deck.id} value={deck.id}>
                    {deck.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-mono text-sky-700 dark:text-sky-400">Progress Tracking</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
            Study Accuracy &amp; Focus Areas
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Every completed quiz and spaced-repetition review is logged per PDF so you can spot weak topics and turn them into targeted practice.
          </p>
        </div>
      </section>

      {savedDecks.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            No study data recorded yet
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            Upload a PDF and complete a quiz or spaced-repetition flashcard session to see your accuracy metrics and topic diagnostics here.
          </p>
          <button
            type="button"
            onClick={onBackToStudio}
            className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
          >
            Upload Your First PDF
          </button>
        </section>
      ) : (
        <>
          {/* 4-column KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Accuracy</p>
              <p className="font-display text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {kpis.totalAnswered > 0 ? `${kpis.accuracyPct}%` : '—'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {kpis.totalAnswered > 0
                  ? `${kpis.totalCorrect} of ${kpis.totalAnswered} answered right`
                  : 'Complete a quiz to measure'}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Logged Quizzes</p>
              <p className="font-display text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {kpis.sessionsCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Across {filteredSummaries.length} {filteredSummaries.length === 1 ? 'PDF' : 'PDFs'}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Flashcards Due Now</p>
              <p className="font-display text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {kpis.dueCards}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Ready for spaced repetition</p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Areas to Improve</p>
              <p className="font-display text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {weakAreas.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Topics below 75% accuracy</p>
            </div>
          </section>

          {/* Areas That Need Improvement */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 space-y-5">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                    Areas That Need Improvement
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                    Topics sorted from lowest to highest accuracy across your logged attempts.
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  {topicRows.length} {topicRows.length === 1 ? 'topic' : 'topics'}
                </span>
              </div>

              {topicRows.length === 0 ? (
                <div className="py-8 text-center border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    No topic accuracy logged yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Answer questions in Quiz Mode and finish a session to pinpoint which sections of your PDFs need more practice.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {topicRows.map((row) => {
                    const needsWork = row.accuracyPct < 75;
                    return (
                      <div
                        key={`${row.deck.id}_${row.topic}`}
                        className="py-4 first:pt-2 last:pb-1 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {row.topic}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {row.deck.title} · {row.correct}/{row.total} correct
                            </p>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {needsWork ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                                <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span>{row.accuracyPct}% · Needs Practice</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{row.accuracyPct}% · Strong</span>
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-4">
                          <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                needsWork ? 'bg-amber-500' : 'bg-emerald-600 dark:bg-emerald-500'
                              }`}
                              style={{ width: `${Math.max(4, row.accuracyPct)}%` }}
                            />
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenDeckStudy(row.deck, 'quiz', row.topic)}
                              className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 hover:underline cursor-pointer whitespace-nowrap"
                            >
                              Practice Quiz
                            </button>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                              ·
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenDeckStudy(row.deck, 'flashcards', row.topic)}
                              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline cursor-pointer whitespace-nowrap"
                            >
                              Flashcards
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Per-PDF Performance Breakdown */}
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 space-y-5">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                  By PDF Document
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                  Accuracy, due flashcards, and quick launch per PDF.
                </p>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSummaries.map((summary) => (
                  <article key={summary.deck.id} className="py-4 first:pt-2 last:pb-1 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {summary.deck.title}
                        </h3>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {summary.deck.fileName}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                        {summary.answeredCount > 0 || summary.sessionCount > 0
                          ? `${summary.accuracyPct}%`
                          : '—'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      {summary.sessionCount} {summary.sessionCount === 1 ? 'quiz' : 'quizzes'} logged ·{' '}
                      {summary.dueCardsCount} due for review ·{' '}
                      {summary.weakestTopic
                        ? `Focus: ${summary.weakestTopic.topic} (${summary.weakestTopic.accuracyPct}%)`
                        : `${summary.deck.questions.length} questions`}
                    </p>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenDeckStudy(summary.deck, 'quiz')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <ListChecks className="w-3.5 h-3.5" />
                        <span>Study Quiz</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDeckStudy(summary.deck, 'flashcards')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Flashcards ({summary.dueCardsCount} due)</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Quiz Session History Log */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Logged Quiz Results
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                  Chronological record of completed quiz sessions for each PDF document.
                </p>
              </div>

              {quizLogs.length > 0 && (
                <button
                  type="button"
                  onClick={onClearLogs}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 bg-slate-50 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear History</span>
                </button>
              )}
            </div>

            {filteredLogs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center border-t border-slate-100 dark:border-slate-800">
                No completed quiz sessions logged yet. Finish a quiz and click &ldquo;Finish &amp; Log Results&rdquo; to log your score.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-3 pr-4">Date</th>
                      <th className="py-3 pr-4">PDF Document</th>
                      <th className="py-3 pr-4">Scope</th>
                      <th className="py-3 pr-4 text-right">Score</th>
                      <th className="py-3 pr-4 text-right">Accuracy</th>
                      <th className="py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {filteredLogs.map((log) => {
                      const matchingDeck = savedDecks.find((d) => d.id === log.deckId);
                      const isStrong = log.accuracyPct >= 75;
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                          <td className="py-3.5 pr-4 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                            {new Date(log.completedAt).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-3.5 pr-4">
                            <p className="font-medium text-slate-900 dark:text-slate-100">{log.deckTitle}</p>
                            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                              {log.fileName}
                            </p>
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {log.scopeLabel}
                          </td>
                          <td className="py-3.5 pr-4 text-right font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {log.correctCount} / {log.answeredCount}
                          </td>
                          <td className="py-3.5 pr-4 text-right tabular-nums whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                isStrong ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {isStrong ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              )}
                              <span>{log.accuracyPct}%</span>
                            </span>
                          </td>
                          <td className="py-3.5 text-right whitespace-nowrap">
                            {matchingDeck ? (
                              <button
                                type="button"
                                onClick={() => onOpenDeckStudy(matchingDeck, 'quiz')}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                <span>Review</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400 dark:text-slate-500">Deleted</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
