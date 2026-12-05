import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { UploadStudio } from './components/UploadStudio';
import { StudyWorkspace } from './components/StudyWorkspace';
import { ProgressDashboard } from './components/ProgressDashboard';
import { TermsAndConditions } from './components/TermsAndConditions';
import { SettingsView } from './components/SettingsView';
import { UpgradeModal } from './components/UpgradeModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import {
  consumeDailyFlashcard,
  DEFAULT_FREE_DAILY_LIMIT,
  fetchBillingStatus,
  verifyPaystackReference,
  type BillingStatus,
} from './utils/billing';
import type {
  DifficultyLevel,
  QuestionStyle,
  QuizSessionLog,
  StudyDeck,
  StudyMode,
} from './types/study';
import {
  appendQuizLog,
  clearQuizLogs,
  deleteSavedDeck,
  loadQuizLogs,
  loadSavedDecks,
  saveDeck,
} from './utils/storage';
import { decodeShareFromHash } from './utils/share';
import {
  applyTheme,
  loadStudyPreferences,
  loadThemePreference,
  saveStudyPreferences,
  saveThemePreference,
  type StudyPreferences,
  type ThemePreference,
} from './utils/theme';

type AppView = 'studio' | 'workspace' | 'progress' | 'settings' | 'terms';

export default function App() {
  const [savedDecks, setSavedDecks] = useState<StudyDeck[]>(() => loadSavedDecks());
  const [quizLogs, setQuizLogs] = useState<QuizSessionLog[]>(() => loadQuizLogs());
  const [theme, setTheme] = useState<ThemePreference>(() => loadThemePreference());
  const [preferences, setPreferences] = useState<StudyPreferences>(() => loadStudyPreferences());
  const [view, setView] = useState<AppView>('studio');
  const [activeDeck, setActiveDeck] = useState<StudyDeck | null>(null);
  const [isSharedDeck, setIsSharedDeck] = useState(false);
  const [workspaceInitialMode, setWorkspaceInitialMode] = useState<StudyMode>('quiz');
  const [workspaceInitialTopic, setWorkspaceInitialTopic] = useState<string>('ALL');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStatus, setGenerationStatus] = useState<string>('');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [billingStatus, setBillingStatus] = useState<BillingStatus>({
    dailyLimit: DEFAULT_FREE_DAILY_LIMIT,
    usedToday: 0,
    remainingToday: DEFAULT_FREE_DAILY_LIMIT,
    isUnlimited: false,
    priceNgn: 2500,
    paystackEnabled: false,
    payoutConfigured: true,
    paymentPlatformUrl: '',
    opayAccount: {
      bankName: 'OPay (Nigeria)',
      bankCode: '999992',
      accountNumber: '8029623112',
      accountName: 'temitayo',
    },
  });
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  // Owner session Bearer token lives strictly in React memory (never persisted to browser storage)
  const [ownerToken, setOwnerToken] = useState('');

  const refreshBillingStatus = useCallback(async () => {
    try {
      const next = await fetchBillingStatus();
      setBillingStatus(next);
    } catch {
      // Keep previous status snapshot if server is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    const syncBillingOnMount = async () => {
      const params = new URLSearchParams(window.location.search);
      const paystackRef = params.get('paystack_ref');
      if (paystackRef) {
        try {
          await verifyPaystackReference(paystackRef);
        } catch {
          // Verification can be retried from the modal if needed
        } finally {
          params.delete('paystack_ref');
          const qs = params.toString();
          const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
          window.history.replaceState(null, '', nextUrl);
        }
      }
      await refreshBillingStatus();
    };
    syncBillingOnMount();
  }, [refreshBillingStatus]);

  const handleConsumeFlashcard = useCallback(async (): Promise<boolean> => {
    try {
      const result = await consumeDailyFlashcard();
      setBillingStatus((prev) => ({
        ...prev,
        dailyLimit: result.dailyLimit,
        usedToday: result.usedToday,
        remainingToday: result.remainingToday,
        isUnlimited: result.isUnlimited,
      }));
      return Boolean(result.allowed);
    } catch {
      return billingStatus.isUnlimited;
    }
  }, [billingStatus.isUnlimited]);

  // Keep DOM .dark class synchronized with theme preference & OS changes
  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return;

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [theme]);

  const handleChangeTheme = (nextTheme: ThemePreference) => {
    setTheme(nextTheme);
    saveThemePreference(nextTheme);
  };

  const handleChangePreferences = (nextPrefs: StudyPreferences) => {
    setPreferences(nextPrefs);
    saveStudyPreferences(nextPrefs);
  };

  // Decode shared question/deck links (#share=...) on load or hashchange
  useEffect(() => {
    const loadFromHash = async () => {
      const hash = window.location.hash;
      if (!hash.startsWith('#share=')) return;
      const decoded = await decodeShareFromHash(hash);
      if (decoded) {
        setActiveDeck(decoded);
        setIsSharedDeck(true);
        setWorkspaceInitialMode('quiz');
        setWorkspaceInitialTopic('ALL');
        setView('workspace');
      }
    };

    loadFromHash();
    window.addEventListener('hashchange', loadFromHash);
    return () => window.removeEventListener('hashchange', loadFromHash);
  }, []);

  const clearShareHash = () => {
    if (window.location.hash.startsWith('#share=')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  };

  const handleNavigateHome = (sectionId?: string) => {
    clearShareHash();
    setView('studio');
    setActiveDeck(null);
    setIsSharedDeck(false);
    if (sectionId) {
      requestAnimationFrame(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenProgress = () => {
    clearShareHash();
    setView('progress');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSettings = () => {
    clearShareHash();
    setView('settings');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenTerms = () => {
    clearShareHash();
    setView('terms');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenDeck = (deck: StudyDeck, mode: StudyMode = 'quiz', topic: string = 'ALL') => {
    setActiveDeck(deck);
    setIsSharedDeck(false);
    setWorkspaceInitialMode(mode);
    setWorkspaceInitialTopic(topic);
    setView('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveSharedDeck = (deck: StudyDeck) => {
    const updated = saveDeck(deck);
    setSavedDecks(updated);
    setIsSharedDeck(false);
    clearShareHash();
  };

  const handleStartNewUpload = () => {
    clearShareHash();
    if (view !== 'studio') {
      setView('studio');
      setActiveDeck(null);
      setIsSharedDeck(false);
      requestAnimationFrame(() => {
        const el = document.getElementById('studio-upload');
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => fileInputRef.current?.click(), 180);
      });
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleGenerateFromPdf = async ({
    file,
    questionCount,
    difficulty,
    questionStyle,
    focusTopic,
  }: {
    file: File;
    questionCount: number;
    difficulty: DifficultyLevel;
    questionStyle: QuestionStyle;
    focusTopic: string;
  }) => {
    setIsGenerating(true);
    setGenerationStatus('Reading PDF...');
    setGenerationError(null);

    try {
      const formData = new FormData();
      formData.append('pdf', file);
      formData.append('questionCount', String(questionCount));
      formData.append('difficulty', difficulty);
      formData.append('questionStyle', questionStyle);
      if (focusTopic.trim()) {
        formData.append('focusTopic', focusTopic.trim());
      }

      const res = await fetch('/api/study/generate-stream', {
        method: 'POST',
        body: formData,
      });

      if (!res.body) {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to generate study questions from PDF.');
        }
        const deck = data.deck as StudyDeck;
        const updated = saveDeck(deck);
        setSavedDecks(updated);
        handleOpenDeck(deck, 'quiz', 'ALL');
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedDeck: StudyDeck | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          const event = JSON.parse(line) as {
            type: string;
            stage?: string;
            generatedCount?: number;
            totalCount?: number;
            deck?: StudyDeck;
            error?: string;
          };

          if (event.type === 'status') {
            setGenerationStatus('Reading PDF...');
          } else if (event.type === 'progress') {
            const count = event.generatedCount ?? 0;
            const total = event.totalCount ?? questionCount;
            setGenerationStatus(
              count > 0
                ? `Generating questions (${count}/${total})...`
                : 'Drafting questions...',
            );
          } else if (event.type === 'error') {
            throw new Error(event.error || 'Failed to generate study questions from PDF.');
          } else if (event.type === 'complete' && event.deck) {
            completedDeck = event.deck;
          }
        }
      }

      if (!completedDeck) {
        throw new Error('Could not finish generating questions. Please try again.');
      }

      const updated = saveDeck(completedDeck);
      setSavedDecks(updated);
      handleOpenDeck(completedDeck, 'quiz', 'ALL');
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : 'Could not convert this PDF right now. Please try again.',
      );
    } finally {
      setIsGenerating(false);
      setGenerationStatus('');
    }
  };

  const handleDeleteDeck = (deckId: string) => {
    const updated = deleteSavedDeck(deckId);
    setSavedDecks(updated);
    setQuizLogs(loadQuizLogs());
    if (activeDeck?.id === deckId) {
      setActiveDeck(null);
      setView('studio');
    }
  };

  const handleQuizLogged = (log: QuizSessionLog) => {
    const updated = appendQuizLog(log);
    setQuizLogs(updated);
  };

  const handleClearLogs = () => {
    setQuizLogs(clearQuizLogs());
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f9fc] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopBar
        onNavigateHome={handleNavigateHome}
        onOpenProgress={handleOpenProgress}
        onOpenSettings={handleOpenSettings}
        onStartNewUpload={handleStartNewUpload}
        hasSavedDecks={savedDecks.length > 0}
        isProgressActive={view === 'progress'}
        isSettingsActive={view === 'settings'}
      />

      <div className="flex-1">
        {view === 'settings' ? (
          <SettingsView
            theme={theme}
            onChangeTheme={handleChangeTheme}
            preferences={preferences}
            onChangePreferences={handleChangePreferences}
            savedDecksCount={savedDecks.length}
            quizLogsCount={quizLogs.length}
            onClearLogs={handleClearLogs}
            onOpenTerms={handleOpenTerms}
            onBackToStudio={() => handleNavigateHome()}
            billingStatus={billingStatus}
            onOpenUpgradeModal={() => setIsUpgradeModalOpen(true)}
            ownerToken={ownerToken}
            onSetOwnerToken={setOwnerToken}
            onBillingUpdated={refreshBillingStatus}
          />
        ) : view === 'terms' ? (
          <TermsAndConditions onBackToStudio={() => handleNavigateHome()} />
        ) : view === 'progress' ? (
          <ProgressDashboard
            savedDecks={savedDecks}
            quizLogs={quizLogs}
            onBackToStudio={() => handleNavigateHome()}
            onOpenDeckStudy={handleOpenDeck}
            onClearLogs={handleClearLogs}
          />
        ) : view === 'workspace' && activeDeck ? (
          <StudyWorkspace
            deck={activeDeck}
            initialMode={workspaceInitialMode}
            initialTopic={workspaceInitialTopic}
            defaultFlashcardFormat={preferences.defaultFlashcardFormat}
            isSharedDeck={isSharedDeck}
            onSaveSharedDeck={handleSaveSharedDeck}
            onBackToStudio={() => handleNavigateHome()}
            onQuizLogged={handleQuizLogged}
            onOpenProgressDashboard={handleOpenProgress}
            billingStatus={billingStatus}
            onConsumeFlashcard={handleConsumeFlashcard}
            onOpenUpgradeModal={() => setIsUpgradeModalOpen(true)}
          />
        ) : (
          <UploadStudio
            savedDecks={savedDecks}
            defaultQuestionCount={preferences.defaultQuestionCount}
            defaultDifficulty={preferences.defaultDifficulty}
            isGenerating={isGenerating}
            generationStatus={generationStatus}
            generationError={generationError}
            onGenerateFromPdf={handleGenerateFromPdf}
            onOpenDeck={(deck, mode) => handleOpenDeck(deck, mode ?? 'quiz', 'ALL')}
            onDeleteDeck={handleDeleteDeck}
            onOpenProgress={handleOpenProgress}
            onClearError={() => setGenerationError(null)}
            fileInputRef={fileInputRef}
          />
        )}
      </div>

      <footer className="no-print border-t border-slate-200 dark:border-slate-800 bg-[#f7f9fc] dark:bg-slate-950 py-6">
        <div className="max-w-[1200px] mx-auto px-6 sm:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>© 2026 Snowy · Owned by adebayopraise</span>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={handleOpenProgress}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              Progress
            </button>
            <button
              type="button"
              onClick={handleOpenSettings}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              Settings
            </button>
            <button
              type="button"
              onClick={handleOpenTerms}
              className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </footer>
      {isUpgradeModalOpen && (
        <UpgradeModal
          billingStatus={billingStatus}
          onUnlocked={async () => {
            await refreshBillingStatus();
            setIsUpgradeModalOpen(false);
          }}
          onOpenOwnerSetup={() => {
            setIsUpgradeModalOpen(false);
            clearShareHash();
            setView('settings');
            requestAnimationFrame(() => {
              document.getElementById('owner-payout-settings')?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              });
            });
          }}
          onClose={() => setIsUpgradeModalOpen(false)}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}
