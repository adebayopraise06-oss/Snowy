import type { DifficultyLevel } from '../types/study';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface StudyPreferences {
  defaultQuestionCount: number;
  defaultDifficulty: DifficultyLevel;
  defaultFlashcardFormat: 'question' | 'concept';
}

const THEME_KEY = 'snowy_theme_v1';
const PREFS_KEY = 'snowy_study_prefs_v1';

export function loadThemePreference(): ThemePreference {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') {
      return val;
    }
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Ignore storage errors
  }
  applyTheme(pref);
}

export function applyTheme(pref: ThemePreference): void {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldBeDark = pref === 'dark' || (pref === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', shouldBeDark);
}

export function loadStudyPreferences(): StudyPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      return {
        defaultQuestionCount: 10,
        defaultDifficulty: 'exam_ready',
        defaultFlashcardFormat: 'question',
      };
    }
    const parsed = JSON.parse(raw) as Partial<StudyPreferences>;
    const count =
      typeof parsed.defaultQuestionCount === 'number' &&
      [5, 10, 15, 20].includes(parsed.defaultQuestionCount)
        ? parsed.defaultQuestionCount
        : 10;
    const difficulty: DifficultyLevel =
      parsed.defaultDifficulty === 'foundational' ||
      parsed.defaultDifficulty === 'exam_ready' ||
      parsed.defaultDifficulty === 'challenge'
        ? parsed.defaultDifficulty
        : 'exam_ready';
    const flashcardFormat =
      parsed.defaultFlashcardFormat === 'concept' ? 'concept' : 'question';

    return {
      defaultQuestionCount: count,
      defaultDifficulty: difficulty,
      defaultFlashcardFormat: flashcardFormat,
    };
  } catch {
    return {
      defaultQuestionCount: 10,
      defaultDifficulty: 'exam_ready',
      defaultFlashcardFormat: 'question',
    };
  }
}

export function saveStudyPreferences(prefs: StudyPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}
