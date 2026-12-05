import type { SpacedRating, SpacedRepetitionState } from '../types/study';

const DAY_MS = 24 * 60 * 60 * 1000;
const AGAIN_MINUTES = 10;

export function createInitialSpacedState(cardId: string): SpacedRepetitionState {
  return {
    cardId,
    repetitions: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    lapses: 0,
    lastRating: 'good',
    nextReviewAt: new Date(0).toISOString(),
    lastReviewedAt: '',
  };
}

/**
 * Computes the next SM-2 spaced repetition state for a flashcard rating.
 */
export function scheduleNextReview(
  prev: SpacedRepetitionState | undefined,
  cardId: string,
  rating: SpacedRating,
  now: Date = new Date(),
): SpacedRepetitionState {
  const current = prev ?? createInitialSpacedState(cardId);
  const nowMs = now.getTime();

  let repetitions = current.repetitions;
  let intervalDays = current.intervalDays;
  let easeFactor = current.easeFactor;
  let lapses = current.lapses;
  let nextReviewMs = nowMs;

  if (rating === 'again') {
    repetitions = 0;
    intervalDays = 0;
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
    lapses += 1;
    nextReviewMs = nowMs + AGAIN_MINUTES * 60 * 1000;
  } else if (rating === 'hard') {
    if (repetitions === 0) {
      intervalDays = 1;
      repetitions = 1;
    } else {
      intervalDays = Math.max(1, Math.round(Math.max(1, intervalDays) * 1.2));
      repetitions += 1;
    }
    easeFactor = Math.max(1.3, Number((easeFactor - 0.15).toFixed(2)));
    nextReviewMs = nowMs + intervalDays * DAY_MS;
  } else if (rating === 'good') {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
    nextReviewMs = nowMs + intervalDays * DAY_MS;
  } else {
    // easy
    if (repetitions === 0) {
      intervalDays = 4;
    } else if (repetitions === 1) {
      intervalDays = 8;
    } else {
      intervalDays = Math.max(2, Math.round(intervalDays * easeFactor * 1.3));
    }
    repetitions += 1;
    easeFactor = Number((easeFactor + 0.15).toFixed(2));
    nextReviewMs = nowMs + intervalDays * DAY_MS;
  }

  return {
    cardId,
    repetitions,
    intervalDays,
    easeFactor,
    lapses,
    lastRating: rating,
    nextReviewAt: new Date(nextReviewMs).toISOString(),
    lastReviewedAt: now.toISOString(),
  };
}

export function previewIntervalLabel(
  prev: SpacedRepetitionState | undefined,
  cardId: string,
  rating: SpacedRating,
): string {
  if (rating === 'again') return `${AGAIN_MINUTES}m`;
  const simulated = scheduleNextReview(prev, cardId, rating);
  const d = simulated.intervalDays;
  if (d <= 0) return 'Today';
  if (d === 1) return '1 day';
  if (d < 30) return `${d} days`;
  const months = Math.round(d / 30);
  return months === 1 ? '1 mo' : `${months} mos`;
}

export function isCardDue(state: SpacedRepetitionState | undefined, nowMs: number = Date.now()): boolean {
  if (!state || !state.lastReviewedAt) return true;
  const dueMs = Date.parse(state.nextReviewAt);
  if (Number.isNaN(dueMs)) return true;
  return dueMs <= nowMs;
}

export function formatNextReviewRelative(state: SpacedRepetitionState | undefined): string {
  if (!state || !state.lastReviewedAt) return 'New card';
  const diffMs = Date.parse(state.nextReviewAt) - Date.now();
  if (diffMs <= 0) return 'Due now';
  const mins = Math.round(diffMs / (60 * 1000));
  if (mins < 60) return `In ${Math.max(1, mins)}m`;
  const hours = Math.round(diffMs / (60 * 60 * 1000));
  if (hours < 24) return `In ${hours}h`;
  const days = Math.round(diffMs / DAY_MS);
  return days === 1 ? 'In 1 day' : `In ${days} days`;
}
