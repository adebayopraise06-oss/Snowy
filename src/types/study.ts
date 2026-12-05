export type QuestionType = 'multiple_choice' | 'true_false' | 'short_answer';
export type DifficultyLevel = 'foundational' | 'exam_ready' | 'challenge';
export type QuestionStyle = 'mixed' | 'multiple_choice' | 'short_answer';
export type StudyMode = 'quiz' | 'flashcards' | 'review';
export type SpacedRating = 'again' | 'hard' | 'good' | 'easy';

export interface StudyQuestion {
  id: string;
  type: QuestionType;
  topic: string;
  pageHint: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  flashcardFront: string;
  flashcardBack: string;
}

export interface StudyDeck {
  id: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  summary: string;
  topics: string[];
  difficulty: DifficultyLevel;
  questionStyle: QuestionStyle;
  createdAt: string;
  questions: StudyQuestion[];
}

export interface AnswerAttempt {
  questionId: string;
  userAnswer: string;
  isCorrect: boolean;
  feedback?: string;
  score?: number;
}

export interface SpacedRepetitionState {
  cardId: string;
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  lapses: number;
  lastRating: SpacedRating;
  nextReviewAt: string;
  lastReviewedAt: string;
}

export interface DeckProgress {
  attempts: Record<string, AnswerAttempt>;
  flaggedIds: string[];
  masteredCardIds: string[];
  spacedRepetition: Record<string, SpacedRepetitionState>;
}

export interface TopicAccuracy {
  topic: string;
  total: number;
  correct: number;
  accuracyPct: number;
}

export interface QuizSessionLog {
  id: string;
  deckId: string;
  deckTitle: string;
  fileName: string;
  completedAt: string;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  accuracyPct: number;
  scopeLabel: string;
  topicBreakdown: TopicAccuracy[];
}
