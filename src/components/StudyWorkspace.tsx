import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  AlertCircle,
  Download,
  HelpCircle,
  Layers,
  ListChecks,
  FileText,
  Printer,
  RotateCcw,
  Loader2,
  Repeat,
  BarChart3,
  Share2,
  BookmarkPlus,
  Lock,
  Infinity as InfinityIcon,
} from 'lucide-react';
import { ShareModal } from './ShareModal';
import {
  DEFAULT_FREE_DAILY_LIMIT,
  formatNgn,
  type BillingStatus,
} from '../utils/billing';
import type {
  AnswerAttempt,
  DeckProgress,
  QuizSessionLog,
  SpacedRating,
  StudyDeck,
  StudyMode,
  StudyQuestion,
  TopicAccuracy,
} from '../types/study';
import { exportDeckAsMarkdown, loadDeckProgress, saveDeckProgress } from '../utils/storage';
import {
  formatNextReviewRelative,
  isCardDue,
  previewIntervalLabel,
  scheduleNextReview,
} from '../utils/spacedRepetition';

interface StudyWorkspaceProps {
  deck: StudyDeck;
  initialMode?: StudyMode;
  initialTopic?: string;
  defaultFlashcardFormat?: 'question' | 'concept';
  isSharedDeck?: boolean;
  onSaveSharedDeck?: (deck: StudyDeck) => void;
  onBackToStudio: () => void;
  onQuizLogged: (log: QuizSessionLog) => void;
  onOpenProgressDashboard: () => void;
  billingStatus?: BillingStatus;
  onConsumeFlashcard?: () => Promise<boolean>;
  onOpenUpgradeModal?: () => void;
}

type FlashcardQueueFilter = 'due' | 'all' | 'focus';
type FlashcardPromptFormat = 'concept' | 'question';

export function StudyWorkspace({
  deck,
  initialMode = 'quiz',
  initialTopic = 'ALL',
  defaultFlashcardFormat = 'question',
  isSharedDeck = false,
  onSaveSharedDeck,
  onBackToStudio,
  onQuizLogged,
  onOpenProgressDashboard,
  billingStatus,
  onConsumeFlashcard,
  onOpenUpgradeModal,
}: StudyWorkspaceProps) {
  const [shareModalTarget, setShareModalTarget] = useState<{
    question?: StudyQuestion | null;
  } | null>(null);
  const [mode, setMode] = useState<StudyMode>(initialMode);
  const [selectedTopic, setSelectedTopic] = useState<string>(initialTopic);
  const [onlyFlaggedOrMissed, setOnlyFlaggedOrMissed] = useState(false);

  const [progress, setProgress] = useState<DeckProgress>(() => loadDeckProgress(deck.id));
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const lastLoggedSignatureRef = useRef<string>('');

  // Short-answer & hint states
  const [shortAnswerDraft, setShortAnswerDraft] = useState('');
  const [isGrading, setIsGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [hintsByQuestion, setHintsByQuestion] = useState<Record<string, string>>({});
  const [isLoadingHint, setIsLoadingHint] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);

  // Spaced-repetition flashcard states
  const [cardQueueFilter, setCardQueueFilter] = useState<FlashcardQueueFilter>('due');
  const [cardPromptFormat, setCardPromptFormat] = useState<FlashcardPromptFormat>(defaultFlashcardFormat);
  const [cardIndex, setCardIndex] = useState(0);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const [requeuedIds, setRequeuedIds] = useState<string[]>([]);
  const [sessionReviewedCount, setSessionReviewedCount] = useState(0);
  const [isConsumingCard, setIsConsumingCard] = useState(false);

  const dailyLimit = billingStatus?.dailyLimit ?? DEFAULT_FREE_DAILY_LIMIT;
  const usedToday = billingStatus?.usedToday ?? 0;
  const isUnlimited = billingStatus?.isUnlimited ?? false;
  const isFlashcardDailyLimitReached = !isUnlimited && usedToday >= dailyLimit;

  useEffect(() => {
    setProgress(loadDeckProgress(deck.id));
    setMode(initialMode);
    setSelectedTopic(initialTopic);
    setCardPromptFormat(defaultFlashcardFormat);
    setCurrentIndex(0);
    setCardIndex(0);
    setIsCardFlipped(false);
    setRequeuedIds([]);
    setSessionReviewedCount(0);
    setShowSummary(false);
    setOnlyFlaggedOrMissed(false);
    setShortAnswerDraft('');
    setGradeError(null);
    setHintError(null);
    lastLoggedSignatureRef.current = '';
  }, [deck.id, initialMode, initialTopic, defaultFlashcardFormat]);

  const updateProgress = useCallback(
    (updater: (prev: DeckProgress) => DeckProgress) => {
      setProgress((prev) => {
        const next = updater(prev);
        saveDeckProgress(deck.id, next);
        return next;
      });
    },
    [deck.id],
  );

  const filteredQuestions = useMemo(() => {
    return deck.questions.filter((q) => {
      if (selectedTopic !== 'ALL' && q.topic !== selectedTopic) return false;
      if (onlyFlaggedOrMissed) {
        const isFlagged = progress.flaggedIds.includes(q.id);
        const attempt = progress.attempts[q.id];
        const isMissed = attempt && !attempt.isCorrect;
        if (!isFlagged && !isMissed) return false;
      }
      return true;
    });
  }, [deck.questions, selectedTopic, onlyFlaggedOrMissed, progress.flaggedIds, progress.attempts]);

  const dueCardsCount = useMemo(() => {
    return filteredQuestions.filter((q) => isCardDue(progress.spacedRepetition[q.id])).length;
  }, [filteredQuestions, progress.spacedRepetition]);

  const focusCardsCount = useMemo(() => {
    return filteredQuestions.filter((q) => {
      const sr = progress.spacedRepetition[q.id];
      const attempt = progress.attempts[q.id];
      return (
        progress.flaggedIds.includes(q.id) ||
        attempt?.isCorrect === false ||
        sr?.lastRating === 'again' ||
        sr?.lastRating === 'hard' ||
        (sr && sr.lapses > 0)
      );
    }).length;
  }, [filteredQuestions, progress.spacedRepetition, progress.attempts, progress.flaggedIds]);

  const flashcardDeck = useMemo(() => {
    let base: StudyQuestion[];
    if (cardQueueFilter === 'due') {
      base = filteredQuestions.filter(
        (q) => isCardDue(progress.spacedRepetition[q.id]) || requeuedIds.includes(q.id),
      );
    } else if (cardQueueFilter === 'focus') {
      base = filteredQuestions.filter((q) => {
        const sr = progress.spacedRepetition[q.id];
        const attempt = progress.attempts[q.id];
        return (
          progress.flaggedIds.includes(q.id) ||
          attempt?.isCorrect === false ||
          sr?.lastRating === 'again' ||
          sr?.lastRating === 'hard' ||
          (sr && sr.lapses > 0)
        );
      });
    } else {
      base = filteredQuestions;
    }

    if (requeuedIds.length === 0) return base;
    const regular = base.filter((q) => !requeuedIds.includes(q.id));
    const tail = base.filter((q) => requeuedIds.includes(q.id));
    return [...regular, ...tail];
  }, [
    filteredQuestions,
    cardQueueFilter,
    progress.spacedRepetition,
    progress.attempts,
    progress.flaggedIds,
    requeuedIds,
  ]);

  const safeQuizIndex = Math.min(currentIndex, Math.max(0, filteredQuestions.length - 1));
  const currentQuestion: StudyQuestion | undefined = filteredQuestions[safeQuizIndex];

  const safeCardIndex = Math.min(cardIndex, Math.max(0, flashcardDeck.length - 1));
  const currentCard: StudyQuestion | undefined = flashcardDeck[safeCardIndex];
  const currentCardSpaced = currentCard ? progress.spacedRepetition[currentCard.id] : undefined;

  const currentAttempt = currentQuestion ? progress.attempts[currentQuestion.id] : undefined;

  useEffect(() => {
    if (currentQuestion) {
      const existing = progress.attempts[currentQuestion.id];
      setShortAnswerDraft(existing?.userAnswer ?? '');
      setGradeError(null);
      setHintError(null);
    }
  }, [currentQuestion?.id]);

  const totalAnswered = useMemo(
    () => deck.questions.filter((q) => Boolean(progress.attempts[q.id])).length,
    [deck.questions, progress.attempts],
  );

  const totalCorrect = useMemo(
    () => deck.questions.filter((q) => progress.attempts[q.id]?.isCorrect).length,
    [deck.questions, progress.attempts],
  );

  const accuracyPct = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  const recordQuizSessionIfNeeded = useCallback(() => {
    const answeredQs = filteredQuestions.filter((q) => Boolean(progress.attempts[q.id]));
    if (answeredQs.length === 0) return;

    const signature = answeredQs
      .map((q) => `${q.id}:${progress.attempts[q.id]?.isCorrect ? '1' : '0'}:${progress.attempts[q.id]?.userAnswer}`)
      .join('|');

    if (signature === lastLoggedSignatureRef.current) {
      return;
    }
    lastLoggedSignatureRef.current = signature;

    const correctCount = answeredQs.filter((q) => progress.attempts[q.id]?.isCorrect).length;
    const sessionAccuracy = Math.round((correctCount / answeredQs.length) * 100);

    const topicMap: Record<string, { total: number; correct: number }> = {};
    for (const q of answeredQs) {
      if (!topicMap[q.topic]) {
        topicMap[q.topic] = { total: 0, correct: 0 };
      }
      topicMap[q.topic].total += 1;
      if (progress.attempts[q.id]?.isCorrect) {
        topicMap[q.topic].correct += 1;
      }
    }

    const topicBreakdown: TopicAccuracy[] = Object.entries(topicMap).map(([topic, counts]) => ({
      topic,
      total: counts.total,
      correct: counts.correct,
      accuracyPct: Math.round((counts.correct / counts.total) * 100),
    }));

    const scopeLabel = onlyFlaggedOrMissed
      ? 'Flagged & Missed'
      : selectedTopic !== 'ALL'
        ? `Topic: ${selectedTopic}`
        : 'Full Document Quiz';

    const log: QuizSessionLog = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      deckId: deck.id,
      deckTitle: deck.title,
      fileName: deck.fileName,
      completedAt: new Date().toISOString(),
      totalQuestions: filteredQuestions.length,
      answeredCount: answeredQs.length,
      correctCount,
      accuracyPct: sessionAccuracy,
      scopeLabel,
      topicBreakdown,
    };

    onQuizLogged(log);
  }, [filteredQuestions, progress.attempts, onlyFlaggedOrMissed, selectedTopic, deck, onQuizLogged]);

  const handleFinishQuiz = () => {
    recordQuizSessionIfNeeded();
    setShowSummary(true);
  };

  const handleSelectOption = useCallback(
    (option: string) => {
      if (!currentQuestion || progress.attempts[currentQuestion.id]) return;
      const isCorrect = option === currentQuestion.correctAnswer;
      const attempt: AnswerAttempt = {
        questionId: currentQuestion.id,
        userAnswer: option,
        isCorrect,
      };
      updateProgress((prev) => ({
        ...prev,
        attempts: {
          ...prev.attempts,
          [currentQuestion.id]: attempt,
        },
      }));
    },
    [currentQuestion, progress.attempts, updateProgress],
  );

  const handleGradeShortAnswer = async () => {
    if (!currentQuestion || !shortAnswerDraft.trim() || isGrading) return;
    setIsGrading(true);
    setGradeError(null);

    try {
      const res = await fetch('/api/study/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: currentQuestion.question,
          expectedAnswer: currentQuestion.correctAnswer,
          explanation: currentQuestion.explanation,
          userAnswer: shortAnswerDraft.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not grade answer.');
      }

      const attempt: AnswerAttempt = {
        questionId: currentQuestion.id,
        userAnswer: shortAnswerDraft.trim(),
        isCorrect: Boolean(data.isCorrect),
        feedback: String(data.feedback || ''),
        score: typeof data.score === 'number' ? data.score : undefined,
      };

      updateProgress((prev) => ({
        ...prev,
        attempts: {
          ...prev.attempts,
          [currentQuestion.id]: attempt,
        },
      }));
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : 'Could not check your answer.');
    } finally {
      setIsGrading(false);
    }
  };

  const handleRevealModelAnswer = () => {
    if (!currentQuestion) return;
    const attempt: AnswerAttempt = {
      questionId: currentQuestion.id,
      userAnswer: shortAnswerDraft.trim() || '(Self-reviewed model answer)',
      isCorrect: true,
      feedback: 'Marked as reviewed against the model answer.',
    };
    updateProgress((prev) => ({
      ...prev,
      attempts: {
        ...prev.attempts,
        [currentQuestion.id]: attempt,
      },
    }));
  };

  const handleRequestHint = useCallback(async () => {
    if (!currentQuestion || isLoadingHint || hintsByQuestion[currentQuestion.id]) return;
    setIsLoadingHint(true);
    setHintError(null);
    try {
      const res = await fetch('/api/study/hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: currentQuestion.question,
          correctAnswer: currentQuestion.correctAnswer,
          topic: currentQuestion.topic,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load hint.');
      }
      setHintsByQuestion((prev) => ({
        ...prev,
        [currentQuestion.id]: String(data.hint || ''),
      }));
    } catch (err) {
      setHintError(err instanceof Error ? err.message : 'Hint unavailable right now.');
    } finally {
      setIsLoadingHint(false);
    }
  }, [currentQuestion, isLoadingHint, hintsByQuestion]);

  const toggleFlag = (questionId: string) => {
    updateProgress((prev) => {
      const exists = prev.flaggedIds.includes(questionId);
      return {
        ...prev,
        flaggedIds: exists
          ? prev.flaggedIds.filter((id) => id !== questionId)
          : [...prev.flaggedIds, questionId],
      };
    });
  };

  const handleResetQuiz = () => {
    lastLoggedSignatureRef.current = '';
    updateProgress((prev) => ({
      ...prev,
      attempts: {},
    }));
    setCurrentIndex(0);
    setShowSummary(false);
    setOnlyFlaggedOrMissed(false);
    setShortAnswerDraft('');
  };

  const handleRetryFlaggedOrMissed = () => {
    const targetIds = deck.questions
      .filter((q) => progress.flaggedIds.includes(q.id) || progress.attempts[q.id]?.isCorrect === false)
      .map((q) => q.id);

    if (targetIds.length === 0) return;

    lastLoggedSignatureRef.current = '';
    updateProgress((prev) => {
      const nextAttempts = { ...prev.attempts };
      targetIds.forEach((id) => {
        if (nextAttempts[id] && !nextAttempts[id].isCorrect) {
          delete nextAttempts[id];
        }
      });
      return {
        ...prev,
        attempts: nextAttempts,
      };
    });
    setOnlyFlaggedOrMissed(true);
    setSelectedTopic('ALL');
    setCurrentIndex(0);
    setShowSummary(false);
    setMode('quiz');
  };

  const handleConvertToFlashcards = (focusMissedOnly: boolean = false) => {
    setIsCardFlipped(false);
    setCardIndex(0);
    setCardPromptFormat(defaultFlashcardFormat);
    setCardQueueFilter(focusMissedOnly ? 'focus' : dueCardsCount > 0 ? 'due' : 'all');
    setMode('flashcards');
    setShowSummary(false);
  };

  const handleRateFlashcard = useCallback(
    async (rating: SpacedRating) => {
      if (!currentCard || isConsumingCard) return;

      if (!isUnlimited && onConsumeFlashcard) {
        setIsConsumingCard(true);
        try {
          const allowed = await onConsumeFlashcard();
          if (!allowed) {
            onOpenUpgradeModal?.();
            return;
          }
        } finally {
          setIsConsumingCard(false);
        }
      }

      const updatedState = scheduleNextReview(
        progress.spacedRepetition[currentCard.id],
        currentCard.id,
        rating,
      );

      updateProgress((prev) => {
        const shouldMaster = rating === 'good' || rating === 'easy';
        const nextMastered = shouldMaster
          ? Array.from(new Set([...prev.masteredCardIds, currentCard.id]))
          : prev.masteredCardIds.filter((id) => id !== currentCard.id);

        return {
          ...prev,
          masteredCardIds: nextMastered,
          spacedRepetition: {
            ...prev.spacedRepetition,
            [currentCard.id]: updatedState,
          },
        };
      });

      setSessionReviewedCount((c) => c + 1);
      setIsCardFlipped(false);

      if (rating === 'again') {
        setRequeuedIds((prev) => [...prev.filter((id) => id !== currentCard.id), currentCard.id]);
      } else {
        setRequeuedIds((prev) => prev.filter((id) => id !== currentCard.id));
        if (cardQueueFilter === 'all' && safeCardIndex < flashcardDeck.length - 1) {
          setCardIndex((i) => i + 1);
        } else if (cardQueueFilter !== 'all') {
          setCardIndex((i) => Math.min(i, Math.max(0, flashcardDeck.length - 2)));
        }
      }
    },
    [
      currentCard,
      isConsumingCard,
      isUnlimited,
      onConsumeFlashcard,
      onOpenUpgradeModal,
      progress.spacedRepetition,
      updateProgress,
      cardQueueFilter,
      safeCardIndex,
      flashcardDeck.length,
    ],
  );

  // Keyboard shortcuts for Quiz & Flashcards
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) {
        return;
      }

      if (mode === 'quiz' && !showSummary && currentQuestion) {
        if (
          (currentQuestion.type === 'multiple_choice' || currentQuestion.type === 'true_false') &&
          !currentAttempt
        ) {
          const num = Number(e.key);
          if (num >= 1 && num <= currentQuestion.options.length) {
            e.preventDefault();
            handleSelectOption(currentQuestion.options[num - 1]);
            return;
          }
        }
        if (e.key === 'h' || e.key === 'H') {
          e.preventDefault();
          handleRequestHint();
          return;
        }
        if (e.key === 'ArrowRight' && safeQuizIndex < filteredQuestions.length - 1) {
          e.preventDefault();
          setCurrentIndex((i) => i + 1);
          return;
        }
        if (e.key === 'ArrowLeft' && safeQuizIndex > 0) {
          e.preventDefault();
          setCurrentIndex((i) => i - 1);
        }
      }

      if (mode === 'flashcards' && currentCard) {
        if (e.code === 'Space') {
          e.preventDefault();
          setIsCardFlipped((f) => !f);
        } else if (isCardFlipped && e.key === '1') {
          e.preventDefault();
          handleRateFlashcard('again');
        } else if (isCardFlipped && e.key === '2') {
          e.preventDefault();
          handleRateFlashcard('hard');
        } else if (isCardFlipped && e.key === '3') {
          e.preventDefault();
          handleRateFlashcard('good');
        } else if (isCardFlipped && e.key === '4') {
          e.preventDefault();
          handleRateFlashcard('easy');
        } else if (e.key === 'ArrowRight' && safeCardIndex < flashcardDeck.length - 1) {
          e.preventDefault();
          setIsCardFlipped(false);
          setCardIndex((i) => i + 1);
        } else if (e.key === 'ArrowLeft' && safeCardIndex > 0) {
          e.preventDefault();
          setIsCardFlipped(false);
          setCardIndex((i) => i - 1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    showSummary,
    currentQuestion,
    currentAttempt,
    safeQuizIndex,
    filteredQuestions.length,
    currentCard,
    isCardFlipped,
    safeCardIndex,
    flashcardDeck.length,
    handleSelectOption,
    handleRequestHint,
    handleRateFlashcard,
  ]);

  const missedOrFlaggedCount = useMemo(() => {
    return deck.questions.filter(
      (q) => progress.flaggedIds.includes(q.id) || progress.attempts[q.id]?.isCorrect === false,
    ).length;
  }, [deck.questions, progress.flaggedIds, progress.attempts]);

  return (
    <main className="max-w-[1200px] mx-auto px-6 sm:px-8 py-8 lg:py-10 space-y-8">
      {/* Workspace Header */}
      <section className="no-print space-y-5 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Studio</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {isSharedDeck && onSaveSharedDeck && (
              <button
                type="button"
                onClick={() => onSaveSharedDeck(deck)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Save to My Decks</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShareModalTarget({ question: null })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
            {mode !== 'flashcards' && (
              <button
                type="button"
                onClick={() => handleConvertToFlashcards(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Convert to Flashcards</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenProgressDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Progress</span>
            </button>
            <button
              type="button"
              onClick={() => exportDeckAsMarkdown(deck)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Notes</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {deck.fileName} · {deck.questions.length} questions · {deck.difficulty.replace('_', ' ')}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
              {deck.title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{deck.summary}</p>
          </div>

          {/* Mode Switcher */}
          <div
            role="tablist"
            aria-label="Study mode"
            className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg self-start lg:self-end shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'quiz'}
              onClick={() => {
                setMode('quiz');
                setShowSummary(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'quiz'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Quiz Mode</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'flashcards'}
              onClick={() => {
                setMode('flashcards');
                setIsCardFlipped(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'flashcards'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Flashcards ({dueCardsCount} due)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'review'}
              onClick={() => setMode('review')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'review'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Review Sheet</span>
            </button>
          </div>
        </div>

        {/* Topic & Focus Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedTopic('ALL');
                setCurrentIndex(0);
                setCardIndex(0);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                selectedTopic === 'ALL'
                  ? 'bg-slate-900 dark:bg-sky-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All Topics
            </button>
            {deck.topics.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => {
                  setSelectedTopic(topic);
                  setCurrentIndex(0);
                  setCardIndex(0);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  selectedTopic === topic
                    ? 'bg-slate-900 dark:bg-sky-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {topic}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            <span>
              Answered: <strong className="text-slate-900 dark:text-slate-100">{totalAnswered}</strong> / {deck.questions.length}
            </span>
            {totalAnswered > 0 && (
              <span>
                Accuracy: <strong className="text-slate-900 dark:text-slate-100">{accuracyPct}%</strong>
              </span>
            )}
            {onlyFlaggedOrMissed && (
              <button
                type="button"
                onClick={() => {
                  setOnlyFlaggedOrMissed(false);
                  setCurrentIndex(0);
                }}
                className="text-sky-700 dark:text-sky-400 font-medium hover:underline cursor-pointer whitespace-nowrap"
              >
                Show all questions
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Empty Filter State */}
      {filteredQuestions.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            No questions match this filter
          </p>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Switch back to All Topics or clear the flagged/missed filter to continue studying.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedTopic('ALL');
              setOnlyFlaggedOrMissed(false);
              setCurrentIndex(0);
              setCardIndex(0);
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
          >
            Reset Filters
          </button>
        </section>
      ) : null}

      {/* MODE 1: QUIZ MODE */}
      {mode === 'quiz' && filteredQuestions.length > 0 && (
        <>
          {showSummary ? (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-10 max-w-3xl mx-auto space-y-8">
              <div className="space-y-2">
                <p className="text-xs font-mono text-sky-700 dark:text-sky-400">Quiz Result Logged</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
                  {accuracyPct >= 80
                    ? 'Strong command of the material'
                    : accuracyPct >= 50
                      ? 'Solid progress — review missed concepts'
                      : 'Good first pass — revisit key sections'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Your quiz results for {deck.fileName} have been logged to your Progress Dashboard.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-4 border-y border-slate-200 dark:border-slate-800 py-6">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Questions Answered</p>
                  <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                    {totalAnswered} / {deck.questions.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Accuracy</p>
                  <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                    {accuracyPct}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Flagged / Missed</p>
                  <p className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
                    {missedOrFlaggedCount}
                  </p>
                </div>
              </div>

              {/* Topic breakdown */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">By Topic</h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {deck.topics.map((topic) => {
                    const topicQs = deck.questions.filter((q) => q.topic === topic);
                    const topicAnswered = topicQs.filter((q) => progress.attempts[q.id]).length;
                    const topicCorrect = topicQs.filter((q) => progress.attempts[q.id]?.isCorrect).length;
                    const topicPct = topicAnswered > 0 ? Math.round((topicCorrect / topicAnswered) * 100) : 0;

                    return (
                      <div key={topic} className="flex items-center justify-between px-4 py-3 text-sm">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{topic}</span>
                        <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                          {topicCorrect}/{topicQs.length} correct ({topicPct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {missedOrFlaggedCount > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleRetryFlaggedOrMissed}
                      className="px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Practice Flagged &amp; Missed ({missedOrFlaggedCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConvertToFlashcards(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Repeat className="w-4 h-4" />
                      <span>Study Missed as Flashcards</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onOpenProgressDashboard}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Open Progress Dashboard</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetQuiz}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Restart Quiz</span>
                </button>
              </div>
            </section>
          ) : currentQuestion ? (
            <section className="max-w-3xl mx-auto space-y-5">
              {/* Progress bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    Question {safeQuizIndex + 1} of {filteredQuestions.length}
                  </span>
                  <span>
                    {currentQuestion.topic} · {currentQuestion.pageHint}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-600 dark:bg-sky-500 transition-transform duration-200 origin-left"
                    style={{
                      transform: `scaleX(${(safeQuizIndex + 1) / filteredQuestions.length})`,
                    }}
                  />
                </div>
              </div>

              {/* Question Card */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2">
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {currentQuestion.type === 'multiple_choice'
                        ? 'Multiple Choice'
                        : currentQuestion.type === 'true_false'
                          ? 'True or False'
                          : 'Short Answer'}
                    </p>
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {currentQuestion.question}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShareModalTarget({ question: currentQuestion })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFlag(currentQuestion.id)}
                      aria-pressed={progress.flaggedIds.includes(currentQuestion.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                        progress.flaggedIds.includes(currentQuestion.id)
                          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{progress.flaggedIds.includes(currentQuestion.id) ? 'Flagged' : 'Flag'}</span>
                    </button>
                  </div>
                </div>

                {/* Hint Drawer */}
                {hintsByQuestion[currentQuestion.id] && (
                  <div className="p-4 rounded-lg bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sm text-slate-700 dark:text-slate-200">
                    <span className="font-semibold text-sky-900 dark:text-sky-300">Hint: </span>
                    {hintsByQuestion[currentQuestion.id]}
                  </div>
                )}
                {hintError && <p className="text-xs text-red-600 dark:text-red-400">{hintError}</p>}

                {/* Answer Input Area */}
                {(currentQuestion.type === 'multiple_choice' || currentQuestion.type === 'true_false') && (
                  <div className="space-y-2.5">
                    {currentQuestion.options.map((option, optIdx) => {
                      const isAnswered = Boolean(currentAttempt);
                      const isSelected = currentAttempt?.userAnswer === option;
                      const isRightOption = option === currentQuestion.correctAnswer;

                      let buttonStyle =
                        'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 hover:border-sky-400 dark:hover:border-sky-500 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-800 dark:text-slate-100';
                      if (isAnswered) {
                        if (isRightOption) {
                          buttonStyle =
                            'border-emerald-500 dark:border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200';
                        } else if (isSelected && !isRightOption) {
                          buttonStyle =
                            'border-red-400 dark:border-red-700 bg-red-50/70 dark:bg-red-950/40 text-red-950 dark:text-red-200';
                        } else {
                          buttonStyle =
                            'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 text-slate-500 dark:text-slate-500';
                        }
                      }

                      return (
                        <button
                          key={`${currentQuestion.id}_opt_${optIdx}`}
                          type="button"
                          disabled={isAnswered}
                          onClick={() => handleSelectOption(option)}
                          className={`w-full text-left px-4 py-3.5 rounded-lg border transition-colors flex items-center justify-between gap-4 ${
                            isAnswered ? 'cursor-default' : 'cursor-pointer'
                          } ${buttonStyle} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600`}
                        >
                          <div className="flex items-start gap-3">
                            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums shrink-0">
                              {optIdx + 1}.
                            </span>
                            <span className="text-sm font-medium leading-relaxed">{option}</span>
                          </div>

                          {isAnswered && isRightOption && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Correct</span>
                            </span>
                          )}
                          {isAnswered && isSelected && !isRightOption && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400 shrink-0">
                              <AlertCircle className="w-4 h-4" />
                              <span>Your pick</span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {currentQuestion.type === 'short_answer' && (
                  <div className="space-y-3">
                    <textarea
                      rows={4}
                      value={shortAnswerDraft}
                      onChange={(e) => setShortAnswerDraft(e.target.value)}
                      disabled={Boolean(currentAttempt) || isGrading}
                      placeholder="Write your explanation in your own words..."
                      className="w-full p-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 focus:bg-white dark:focus:bg-slate-950"
                    />
                    {gradeError && <p className="text-xs text-red-600 dark:text-red-400">{gradeError}</p>}

                    {!currentAttempt && (
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={handleGradeShortAnswer}
                          disabled={!shortAnswerDraft.trim() || isGrading}
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {isGrading ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Checking answer...</span>
                            </>
                          ) : (
                            <span>Check My Answer</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleRevealModelAnswer}
                          disabled={isGrading}
                          className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Reveal Model Answer
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Answer Feedback & Explanation */}
                {currentAttempt && (
                  <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center gap-2">
                      {currentAttempt.isCorrect ? (
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            Correct
                            {typeof currentAttempt.score === 'number' ? ` · ${currentAttempt.score}/100` : ''}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-700 dark:text-red-400">
                          <AlertCircle className="w-4 h-4" />
                          <span>
                            Needs Review
                            {typeof currentAttempt.score === 'number' ? ` · ${currentAttempt.score}/100` : ''}
                          </span>
                        </span>
                      )}
                    </div>

                    {currentAttempt.feedback && (
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{currentAttempt.feedback}</p>
                    )}

                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                      {currentQuestion.type === 'short_answer' && (
                        <p className="text-sm text-slate-900 dark:text-slate-100">
                          <span className="font-semibold">Model Answer: </span>
                          {currentQuestion.correctAnswer}
                        </p>
                      )}
                      <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">Explanation: </span>
                        {currentQuestion.explanation}
                      </p>
                    </div>
                  </div>
                )}

                {/* Card Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <div>
                    {!currentAttempt && !hintsByQuestion[currentQuestion.id] && (
                      <button
                        type="button"
                        onClick={handleRequestHint}
                        disabled={isLoadingHint}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 transition-colors cursor-pointer"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>{isLoadingHint ? 'Thinking of a hint...' : 'Show Hint (H)'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeQuizIndex === 0}
                      onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Previous</span>
                    </button>

                    {safeQuizIndex < filteredQuestions.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setCurrentIndex((i) => i + 1)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Next Question</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleFinishQuiz}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Finish &amp; Log Results</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Question Number Strip */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2">
                {filteredQuestions.map((q, idx) => {
                  const att = progress.attempts[q.id];
                  const isFlagged = progress.flaggedIds.includes(q.id);
                  const isActive = idx === safeQuizIndex;

                  let dotClass =
                    'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-500';
                  if (att) {
                    dotClass = att.isCorrect
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                      : 'bg-red-50 dark:bg-red-950/60 border-red-300 dark:border-red-700 text-red-800 dark:text-red-300';
                  }
                  if (isActive) {
                    dotClass = 'bg-slate-900 dark:bg-sky-600 border-slate-900 dark:border-sky-600 text-white';
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIndex(idx)}
                      aria-label={`Jump to question ${idx + 1}`}
                      className={`relative w-8 h-8 rounded-md border text-xs font-mono tabular-nums transition-colors cursor-pointer ${dotClass} ${
                        isFlagged ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-950' : ''
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
        </>
      )}

      {/* MODE 2: SPACED-REPETITION FLASHCARDS */}
      {mode === 'flashcards' && filteredQuestions.length > 0 && (
        <section className="max-w-3xl mx-auto space-y-6">
          {/* Spaced Repetition Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setCardQueueFilter('due');
                    setCardIndex(0);
                    setIsCardFlipped(false);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    cardQueueFilter === 'due'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Due Now ({dueCardsCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCardQueueFilter('all');
                    setCardIndex(0);
                    setIsCardFlipped(false);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    cardQueueFilter === 'all'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  All Cards ({filteredQuestions.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCardQueueFilter('focus');
                    setCardIndex(0);
                    setIsCardFlipped(false);
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    cardQueueFilter === 'focus'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Needs Focus ({focusCardsCount})
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Card style:</span>
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setCardPromptFormat('question');
                      setIsCardFlipped(false);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      cardPromptFormat === 'question'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Question &amp; Answer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCardPromptFormat('concept');
                      setIsCardFlipped(false);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      cardPromptFormat === 'concept'
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Concept Recall
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              {isUnlimited ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                  <InfinityIcon className="w-4 h-4" />
                  <span>Unlimited Flashcards Active</span>
                </span>
              ) : (
                <>
                  <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                    Daily free limit:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {usedToday} / {dailyLimit}
                    </strong>{' '}
                    reviewed today
                  </span>
                  {onOpenUpgradeModal && (
                    <button
                      type="button"
                      onClick={onOpenUpgradeModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <InfinityIcon className="w-3.5 h-3.5" />
                      <span>Go Unlimited ({formatNgn(billingStatus?.priceNgn ?? 2500)})</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          {isFlashcardDailyLimitReached ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 text-center space-y-5">
              <div className="w-12 h-12 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-400 flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <p className="text-xs font-mono text-sky-700 dark:text-sky-400 tabular-nums">
                  {usedToday} / {dailyLimit} FREE FLASHCARDS USED TODAY
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
                  Daily Flashcard Limit Reached
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  You have reviewed all {dailyLimit} free flashcards for today. Unlock Unlimited Flashcards for a one-time {formatNgn(billingStatus?.priceNgn ?? 2500)} payment to OPay Nigeria, or return tomorrow for a fresh daily allowance.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {onOpenUpgradeModal && (
                  <button
                    type="button"
                    onClick={onOpenUpgradeModal}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
                  >
                    <InfinityIcon className="w-4 h-4" />
                    <span>Unlock Unlimited Flashcards</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMode('quiz')}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  Continue in Quiz Mode
                </button>
              </div>
            </div>
          ) : flashcardDeck.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
              <div className="w-11 h-11 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {cardQueueFilter === 'due'
                    ? 'All due flashcards reviewed'
                    : 'No cards in Needs Focus yet'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {cardQueueFilter === 'due'
                    ? `You reviewed ${sessionReviewedCount} ${sessionReviewedCount === 1 ? 'card' : 'cards'} this session. Cards will return automatically according to their spaced-repetition schedule.`
                    : 'Cards rated Again or Hard—or missed in Quiz Mode—appear here for targeted practice.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCardQueueFilter('all');
                    setCardIndex(0);
                    setIsCardFlipped(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer"
                >
                  Browse All {filteredQuestions.length} Cards
                </button>
                <button
                  type="button"
                  onClick={() => setMode('quiz')}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  Return to Quiz Mode
                </button>
              </div>
            </div>
          ) : currentCard ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                <span>
                  Card {safeCardIndex + 1} of {flashcardDeck.length} · {currentCard.topic} ·{' '}
                  {currentCard.pageHint}
                </span>
                <span>
                  {formatNextReviewRelative(currentCardSpaced)}
                  {currentCardSpaced && currentCardSpaced.repetitions > 0
                    ? ` · ${currentCardSpaced.repetitions} review${currentCardSpaced.repetitions === 1 ? '' : 's'}`
                    : ''}
                </span>
              </div>

              {/* Interactive Question / Answer Flip Card */}
              <div className="perspective-1000">
                <div
                  onClick={() => setIsCardFlipped((f) => !f)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setIsCardFlipped((f) => !f);
                    }
                  }}
                  aria-label="Toggle between question and answer"
                  className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-xl"
                >
                  <div
                    className={`grid grid-cols-1 w-full transition-transform duration-200 preserve-3d ${
                      isCardFlipped ? 'rotate-y-180' : ''
                    }`}
                  >
                    {/* Question Side */}
                    <div
                      aria-hidden={isCardFlipped}
                      className={`col-start-1 row-start-1 min-h-[340px] w-full min-w-0 backface-hidden rotate-y-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-9 flex flex-col justify-between gap-5 ${
                        isCardFlipped ? 'pointer-events-none' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-medium text-sky-700 dark:text-sky-400">Question</span>
                        <span className="break-words">{currentCard.pageHint}</span>
                      </div>

                      <div className="my-auto py-2 space-y-4 min-w-0">
                        <p className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                          {cardPromptFormat === 'question'
                            ? currentCard.question
                            : currentCard.flashcardFront}
                        </p>

                        {cardPromptFormat === 'question' && currentCard.options.length > 0 && (
                          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            {currentCard.options.map((opt, idx) => (
                              <li
                                key={`${currentCard.id}_fc_opt_${idx}`}
                                className="text-xs text-slate-600 dark:text-slate-300 px-3 py-2 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 break-words min-w-0"
                              >
                                <span className="font-mono text-slate-400 dark:text-slate-500 mr-1.5">
                                  {String.fromCharCode(65 + idx)}.
                                </span>
                                {opt}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <p className="text-xs text-slate-400 dark:text-slate-500 text-center pt-1">
                        Click card, press Space, or use the toggle button below to reveal answer
                      </p>
                    </div>

                    {/* Answer Side */}
                    <div
                      aria-hidden={!isCardFlipped}
                      className={`col-start-1 row-start-1 min-h-[340px] w-full min-w-0 backface-hidden rotate-y-180 bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 rounded-xl p-6 sm:p-9 flex flex-col justify-between gap-5 ${
                        !isCardFlipped ? 'pointer-events-none' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sky-700 dark:text-sky-400">
                        <span className="font-mono font-medium">Answer &amp; Explanation</span>
                        <span className="break-words">{currentCard.pageHint}</span>
                      </div>

                      <div className="space-y-3 my-auto py-2 min-w-0">
                        <p className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                          {cardPromptFormat === 'question'
                            ? currentCard.correctAnswer
                            : currentCard.flashcardBack}
                        </p>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                          {currentCard.explanation}
                        </p>
                      </div>

                      <p className="text-xs text-slate-400 dark:text-slate-500 text-center pt-1">
                        Rate how well you recalled this to schedule your next review
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Explicit Question / Answer Toggle + Spaced Repetition Rating Bar */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeCardIndex === 0}
                      onClick={() => {
                        setIsCardFlipped(false);
                        setCardIndex((i) => Math.max(0, i - 1));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Prev</span>
                    </button>
                    <button
                      type="button"
                      disabled={safeCardIndex >= flashcardDeck.length - 1}
                      onClick={() => {
                        setIsCardFlipped(false);
                        setCardIndex((i) => Math.min(flashcardDeck.length - 1, i + 1));
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Skip</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsCardFlipped((f) => !f)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span>{isCardFlipped ? 'Show Question' : 'Show Answer'}</span>
                  </button>
                </div>

                {/* Spaced Repetition Confidence Ratings */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {isCardFlipped
                        ? 'How well did you recall the answer? (Keys 1–4)'
                        : 'Reveal the answer first, or rate your recall directly'}
                    </span>
                    <span className="font-mono tabular-nums">
                      Ease {currentCardSpaced ? currentCardSpaced.easeFactor.toFixed(2) : '2.50'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        {
                          rating: 'again' as SpacedRating,
                          label: '1. Again',
                          sub: 'Forgot · re-queue',
                          tone: 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/40 hover:bg-red-100/70 dark:hover:bg-red-950/70 text-red-900 dark:text-red-200',
                        },
                        {
                          rating: 'hard' as SpacedRating,
                          label: '2. Hard',
                          sub: 'Needed effort',
                          tone: 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100/70 dark:hover:bg-amber-950/70 text-amber-900 dark:text-amber-200',
                        },
                        {
                          rating: 'good' as SpacedRating,
                          label: '3. Good',
                          sub: 'Recalled cleanly',
                          tone: 'border-sky-200 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100/70 dark:hover:bg-sky-950/70 text-sky-900 dark:text-sky-200',
                        },
                        {
                          rating: 'easy' as SpacedRating,
                          label: '4. Easy',
                          sub: 'Instant recall',
                          tone: 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200',
                        },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.rating}
                        type="button"
                        disabled={isConsumingCard}
                        onClick={() => handleRateFlashcard(item.rating)}
                        className={`px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-60 ${item.tone}`}
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold">{item.label}</span>
                          <span className="text-[11px] font-mono tabular-nums opacity-80">
                            {previewIntervalLabel(currentCardSpaced, currentCard.id, item.rating)}
                          </span>
                        </div>
                        <p className="text-[11px] opacity-80 mt-0.5">{item.sub}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </section>
      )}

      {/* MODE 3: REVIEW SHEET */}
      {mode === 'review' && filteredQuestions.length > 0 && (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 no-print">
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              Complete Study Sheet ({filteredQuestions.length} items)
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleConvertToFlashcards(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Practice as Flashcards</span>
              </button>
              {missedOrFlaggedCount > 0 && (
                <button
                  type="button"
                  onClick={handleRetryFlaggedOrMissed}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Quiz Flagged &amp; Missed ({missedOrFlaggedCount})
                </button>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            {filteredQuestions.map((q, idx) => (
              <article key={q.id} className="p-6 sm:p-8 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">
                    {String(idx + 1).padStart(2, '0')} · {q.topic} · {q.pageHint}
                  </span>
                  <div className="flex items-center gap-3 no-print">
                    {progress.flaggedIds.includes(q.id) && (
                      <span className="text-amber-700 dark:text-amber-400 font-medium">Flagged for review</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setShareModalTarget({ question: q })}
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Share Question</span>
                    </button>
                  </div>
                </div>

                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {q.question}
                </h3>

                {q.options.length > 0 && (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {q.options.map((opt, optIdx) => {
                      const isAnswer = opt === q.correctAnswer;
                      return (
                        <li
                          key={`${q.id}_rev_${optIdx}`}
                          className={`text-sm px-3 py-2 rounded-md border ${
                            isAnswer
                              ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-200 font-medium'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {String.fromCharCode(65 + optIdx)}. {opt}
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="pt-2 space-y-1 text-sm">
                  <p className="text-slate-900 dark:text-slate-100">
                    <span className="font-semibold">Answer: </span>
                    {q.correctAnswer}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">Explanation: </span>
                    {q.explanation}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {shareModalTarget && (
        <ShareModal
          deck={deck}
          initialQuestion={shareModalTarget.question}
          onClose={() => setShareModalTarget(null)}
        />
      )}
    </main>
  );
}
