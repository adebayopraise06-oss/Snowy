import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileText,
  FolderArchive,
  Infinity as InfinityIcon,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { DifficultyLevel } from '../types/study';
import type { StudyPreferences, ThemePreference } from '../utils/theme';
import { exportAllDecksAsMarkdown, exportAllStudyData } from '../utils/storage';
import { PWAInstallButton } from './PWAInstallButton';
import {
  approveOrRejectPayment,
  changeOwnerPin,
  checkOwnerPassword,
  claimOwnerPin,
  fetchOwnerAuthState,
  fetchOwnerDashboard,
  formatNgn,
  loginOwnerPin,
  saveOwnerPayoutConfig,
  saveOwnerUnlockCode,
  type BillingStatus,
  type OwnerAuthState,
  type OwnerDashboardData,
  type PasswordCheckResult,
} from '../utils/billing';

interface SettingsViewProps {
  theme: ThemePreference;
  onChangeTheme: (theme: ThemePreference) => void;
  preferences: StudyPreferences;
  onChangePreferences: (prefs: StudyPreferences) => void;
  savedDecksCount: number;
  quizLogsCount: number;
  onClearLogs: () => void;
  onOpenTerms: () => void;
  onBackToStudio: () => void;
  billingStatus: BillingStatus;
  onOpenUpgradeModal: () => void;
  ownerToken: string;
  onSetOwnerToken: (token: string) => void;
  onBillingUpdated: () => Promise<void> | void;
}

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  {
    value: 'light',
    label: 'Light',
    description: 'Crisp alpine daylight paper',
    icon: Sun,
  },
  {
    value: 'dark',
    label: 'Dark',
    description: 'Low-glare midnight slate',
    icon: Moon,
  },
  {
    value: 'system',
    label: 'System',
    description: 'Follows your device theme',
    icon: Monitor,
  },
];

const QUESTION_COUNTS = [5, 10, 15, 20];
const DIFFICULTIES: Array<{ value: DifficultyLevel; label: string }> = [
  { value: 'foundational', label: 'Foundational' },
  { value: 'exam_ready', label: 'Exam Ready' },
  { value: 'challenge', label: 'Challenge' },
];

export function SettingsView({
  theme,
  onChangeTheme,
  preferences,
  onChangePreferences,
  savedDecksCount,
  quizLogsCount,
  onClearLogs,
  onOpenTerms,
  onBackToStudio,
  billingStatus,
  onOpenUpgradeModal,
  ownerToken,
  onSetOwnerToken,
  onBillingUpdated,
}: SettingsViewProps) {
  const [downloadingFiles, setDownloadingFiles] = useState(false);
  const [downloadedFiles, setDownloadedFiles] = useState(false);
  const [downloadingAia, setDownloadingAia] = useState(false);
  const [downloadedAia, setDownloadedAia] = useState(false);
  const [exportedJson, setExportedJson] = useState(false);
  const [exportedMd, setExportedMd] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Owner PIN & OPay payout controls state
  const [authState, setAuthState] = useState<OwnerAuthState | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [newPinInput, setNewPinInput] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [isChangingPin, setIsChangingPin] = useState(false);
  const [isSubmittingPin, setIsSubmittingPin] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [ownerSuccess, setOwnerSuccess] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<OwnerDashboardData | null>(null);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(false);

  const [editAccountNumber, setEditAccountNumber] = useState(
    billingStatus.opayAccount?.accountNumber || '8029623112',
  );
  const [editAccountName, setEditAccountName] = useState(
    billingStatus.opayAccount?.accountName || 'temitayo',
  );
  const [editPriceNgn, setEditPriceNgn] = useState(String(billingStatus.priceNgn || 2500));
  const [editPaymentPlatformUrl, setEditPaymentPlatformUrl] = useState(
    billingStatus.paymentPlatformUrl || '',
  );
  const [unlockCodeDraft, setUnlockCodeDraft] = useState('');
  const [isSavingUnlockCode, setIsSavingUnlockCode] = useState(false);
  const [isSavingPayout, setIsSavingPayout] = useState(false);
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(null);

  // Unified Password & Code Checker state
  const [showPasswordChecker, setShowPasswordChecker] = useState(false);
  const [checkCandidate, setCheckCandidate] = useState('');
  const [showCheckCandidate, setShowCheckCandidate] = useState(false);
  const [isCheckingPassword, setIsCheckingPassword] = useState(false);
  const [checkResult, setCheckResult] = useState<PasswordCheckResult | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [showClaimCodes, setShowClaimCodes] = useState(false);
  const [copiedClaimId, setCopiedClaimId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchOwnerAuthState()
      .then((state) => {
        if (active) setAuthState(state);
      })
      .catch(() => {
        if (active) setAuthState({ needsSetup: false, envLocked: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const loadDashboard = useCallback(
    async (token: string) => {
      if (!token) return;
      setIsLoadingDashboard(true);
      setOwnerError(null);
      try {
        const data = await fetchOwnerDashboard(token);
        setDashboard(data);
        setEditAccountNumber(data.payout.accountNumber);
        setEditAccountName(data.payout.accountName);
        setEditPriceNgn(String(data.payout.priceNgn));
        setEditPaymentPlatformUrl(data.payout.paymentPlatformUrl || '');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not load owner payout dashboard.';
        if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('authentication')) {
          onSetOwnerToken('');
          setDashboard(null);
        }
        setOwnerError(msg);
      } finally {
        setIsLoadingDashboard(false);
      }
    },
    [onSetOwnerToken],
  );

  useEffect(() => {
    if (ownerToken) {
      loadDashboard(ownerToken);
    } else {
      setDashboard(null);
    }
  }, [ownerToken, loadDashboard]);

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmittingPin) return;
    const trimmed = pinInput.trim();
    if (!trimmed) return;

    setOwnerError(null);
    setOwnerSuccess(null);
    setIsSubmittingPin(true);

    try {
      const token = authState?.needsSetup
        ? await claimOwnerPin(trimmed)
        : await loginOwnerPin(trimmed);
      setPinInput('');
      onSetOwnerToken(token);
      setAuthState((prev) => (prev ? { ...prev, needsSetup: false } : { needsSetup: false, envLocked: false }));
      setOwnerSuccess(authState?.needsSetup ? 'Owner PIN created and unlocked.' : 'Owner controls unlocked.');
    } catch (err) {
      setOwnerError(err instanceof Error ? err.message : 'Could not verify Owner PIN.');
    } finally {
      setIsSubmittingPin(false);
    }
  };

  const handleSavePayout = async (verifyWithPaystack: boolean) => {
    if (!ownerToken || isSavingPayout) return;
    setOwnerError(null);
    setOwnerSuccess(null);
    setIsSavingPayout(true);

    try {
      const result = await saveOwnerPayoutConfig(ownerToken, {
        accountNumber: editAccountNumber.trim(),
        accountName: editAccountName.trim(),
        priceNgn: Number(editPriceNgn),
        paymentPlatformUrl: editPaymentPlatformUrl.trim(),
        verifyWithPaystack,
      });
      setEditAccountNumber(result.payout.accountNumber);
      setEditAccountName(result.payout.accountName);
      setEditPriceNgn(String(result.payout.priceNgn));
      setEditPaymentPlatformUrl(result.payout.paymentPlatformUrl || '');
      setOwnerSuccess(
        result.paystackVerifiedName
          ? `Verified (${result.paystackVerifiedName}) and saved.`
          : 'OPay payout details updated.',
      );
      await loadDashboard(ownerToken);
      await onBillingUpdated();
    } catch (err) {
      setOwnerError(err instanceof Error ? err.message : 'Could not save OPay payout details.');
    } finally {
      setIsSavingPayout(false);
    }
  };

  const handlePaymentAction = async (paymentId: string, action: 'approve' | 'reject') => {
    if (!ownerToken || processingPaymentId) return;
    setOwnerError(null);
    setOwnerSuccess(null);
    setProcessingPaymentId(paymentId);

    try {
      await approveOrRejectPayment(ownerToken, paymentId, action);
      setOwnerSuccess(
        action === 'approve'
          ? 'Transfer verified — learner can now use their verification code or unlock code for Unlimited Flashcards.'
          : 'Transfer submission declined.',
      );
      await loadDashboard(ownerToken);
      await onBillingUpdated();
    } catch (err) {
      setOwnerError(err instanceof Error ? err.message : 'Could not update transfer status.');
    } finally {
      setProcessingPaymentId(null);
    }
  };

  const handleSaveUnlockCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!ownerToken || isSavingUnlockCode) return;
    const trimmed = unlockCodeDraft.trim();
    if (trimmed.length < 4) {
      setOwnerError('Unlock code must be at least 4 characters long.');
      return;
    }

    setOwnerError(null);
    setOwnerSuccess(null);
    setIsSavingUnlockCode(true);

    try {
      await saveOwnerUnlockCode(ownerToken, trimmed);
      setUnlockCodeDraft('');
      setOwnerSuccess('Unlimited unlock code saved.');
      await loadDashboard(ownerToken);
    } catch (err) {
      setOwnerError(err instanceof Error ? err.message : 'Could not save unlock code.');
    } finally {
      setIsSavingUnlockCode(false);
    }
  };

  const handleChangeOwnerPin = async (e: FormEvent) => {
    e.preventDefault();
    if (!ownerToken || isChangingPin) return;
    const trimmed = newPinInput.trim();
    if (trimmed.length < 4) {
      setOwnerError('New Owner PIN must be at least 4 characters long.');
      return;
    }

    setOwnerError(null);
    setOwnerSuccess(null);
    setIsChangingPin(true);

    try {
      await changeOwnerPin(ownerToken, trimmed);
      setNewPinInput('');
      setOwnerSuccess('Owner PIN updated.');
    } catch (err) {
      setOwnerError(err instanceof Error ? err.message : 'Could not update Owner PIN.');
    } finally {
      setIsChangingPin(false);
    }
  };

  const handleCheckPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!ownerToken || isCheckingPassword) return;
    const trimmed = checkCandidate.trim();
    if (!trimmed) {
      setCheckError('Enter any password, PIN, or code to check.');
      return;
    }

    setCheckError(null);
    setCheckResult(null);
    setIsCheckingPassword(true);
    try {
      const result = await checkOwnerPassword(ownerToken, trimmed);
      setCheckResult(result);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Could not check password or code.');
    } finally {
      setIsCheckingPassword(false);
    }
  };

  const handleCopyClaimCode = (paymentId: string, code: string) => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedClaimId(paymentId);
    setTimeout(() => setCopiedClaimId(null), 2000);
  };

  const handleDownloadGameFiles = async () => {
    if (!ownerToken || downloadingFiles) return;
    setDownloadingFiles(true);
    setDownloadError(null);

    try {
      const response = await fetch('/api/billing/owner/export-game-files', {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || 'Could not download game files right now.');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'snowy-game-files.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setDownloadedFiles(true);
      setTimeout(() => setDownloadedFiles(false), 2500);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Could not download game files right now.',
      );
    } finally {
      setDownloadingFiles(false);
    }
  };

  const handleDownloadAiaFile = async () => {
    if (!ownerToken || downloadingAia) return;
    setDownloadingAia(true);
    setDownloadError(null);

    try {
      const response = await fetch('/api/billing/owner/export-aia', {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errPayload?.error || 'Could not download .aia project right now.');
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'SnowyStudy.aia';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setDownloadedAia(true);
      setTimeout(() => setDownloadedAia(false), 2500);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Could not download .aia project right now.',
      );
    } finally {
      setDownloadingAia(false);
    }
  };

  const handleExportStudyJson = () => {
    setDownloadError(null);
    exportAllStudyData({
      theme,
      preferences: { ...preferences },
    });
    setExportedJson(true);
    setTimeout(() => setExportedJson(false), 2500);
  };

  const handleExportAllMarkdown = () => {
    setDownloadError(null);
    const ok = exportAllDecksAsMarkdown();
    if (ok) {
      setExportedMd(true);
      setTimeout(() => setExportedMd(false), 2500);
    }
  };

  return (
    <main className="max-w-[900px] mx-auto px-6 sm:px-8 py-8 lg:py-12 space-y-8">
      <section className="space-y-5 pb-6 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={onBackToStudio}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Studio</span>
        </button>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-mono text-sky-700 dark:text-sky-400">Preferences</p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
              Settings
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Customize appearance, flashcard plan, OPay payouts, and locally saved history.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowPasswordChecker((prev) => !prev)}
            aria-expanded={showPasswordChecker}
            aria-label="Check passwords and codes for everything"
            title="Check passwords and codes for everything"
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap ${
              showPasswordChecker
                ? 'bg-sky-600 text-white border-sky-600 hover:bg-sky-700'
                : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-500'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>Check Passwords</span>
          </button>
        </div>
      </section>

      {showPasswordChecker && (
        <section
          aria-label="Password and Code Checker"
          className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-xl p-6 sm:p-8 space-y-5 shadow-xs"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Password &amp; Code Checker
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Check the status of every password, PIN, and unlock code in Snowy, or test any entry to see what it unlocks.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswordChecker(false)}
              aria-label="Close password checker"
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Overview of every configured credential */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1">
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                1. Owner PIN / Passcode
              </p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {authState?.envLocked
                  ? 'Configured in Secrets (OWNER_PIN)'
                  : authState?.needsSetup
                    ? 'Not set yet'
                    : 'Configured (In-App PIN)'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1">
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                2. Unlimited Cards Unlock Code
              </p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {(dashboard?.envLockedUnlockCode ?? authState?.envLockedUnlockCode)
                  ? 'Configured in Secrets (UNLIMITED_UNLOCK_CODE)'
                  : (dashboard?.unlockCodeConfigured ?? authState?.unlockCodeConfigured)
                    ? 'Configured (In-App Code)'
                    : 'Not set yet'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1">
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                3. Verified Transfer Claim Codes
              </p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {ownerToken && dashboard
                  ? `${dashboard.payments.filter((p) => p.status === 'verified' && p.claimCode && !p.codeRedeemedAt).length} active · ${dashboard.payments.filter((p) => p.status === 'verified' && p.claimCode && p.codeRedeemedAt).length} redeemed`
                  : 'Unlock with Owner PIN below to inspect'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1">
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                4. Paystack Checkout Key
              </p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {billingStatus.paystackEnabled
                  ? 'Configured in Secrets (PAYSTACK_SECRET_KEY)'
                  : 'Not configured'}
              </p>
            </div>
          </div>

          {!ownerToken ? (
            <form
              onSubmit={handlePinSubmit}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-3"
            >
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {authState?.needsSetup
                    ? 'Create your Owner PIN to enable password checking'
                    : 'Enter Owner PIN to check any password or code'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {authState?.envLocked
                    ? 'Your PIN is verified against OWNER_PIN in AI Studio Secrets.'
                    : 'Once unlocked, you can test any password or code and inspect active transfer claim codes.'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <input
                    type={showPin ? 'text' : 'password'}
                    autoComplete="off"
                    required
                    minLength={authState?.needsSetup ? 4 : 1}
                    maxLength={100}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder={authState?.needsSetup ? 'Make 4+ character Owner PIN or passcode' : 'Enter Owner PIN or passcode'}
                    aria-label="Owner PIN for password checker"
                    className="w-full h-10 pl-3.5 pr-10 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((s) => !s)}
                    aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={isSubmittingPin || !pinInput.trim()}
                  className="h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSubmittingPin ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>{authState?.needsSetup ? 'Make PIN & Unlock' : 'Unlock Checker'}</span>
                </button>
              </div>
              {ownerError && (
                <p className="text-xs text-red-700 dark:text-red-400">{ownerError}</p>
              )}
            </form>
          ) : (
            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <form onSubmit={handleCheckPassword} className="space-y-2.5">
                <label
                  htmlFor="check-everything-password-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Test Any Password, Owner PIN, or Unlock Code
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      id="check-everything-password-input"
                      type={showCheckCandidate ? 'text' : 'password'}
                      autoComplete="off"
                      required
                      maxLength={100}
                      value={checkCandidate}
                      onChange={(e) => {
                        setCheckCandidate(e.target.value);
                        if (checkResult) setCheckResult(null);
                      }}
                      placeholder="Type any password, PIN, or code to check..."
                      className="w-full h-10 pl-3.5 pr-10 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCheckCandidate((s) => !s)}
                      aria-label={showCheckCandidate ? 'Hide typed password' : 'Show typed password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showCheckCandidate ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={isCheckingPassword || !checkCandidate.trim()}
                    className="h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isCheckingPassword ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    <span>Check Everything</span>
                  </button>
                </div>
              </form>

              {checkError && (
                <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg px-3.5 py-2.5">
                  {checkError}
                </p>
              )}

              {checkResult && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                    checkResult.matched
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  {checkResult.matched ? (
                    <>
                      <p className="font-semibold">
                        Verified match ({checkResult.matches.length}):
                      </p>
                      <ul className="space-y-1">
                        {checkResult.matches.map((m) => (
                          <li key={m.id} className="flex flex-wrap items-center gap-1.5">
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span className="font-semibold">{m.label}:</span>
                            <span>{m.detail}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p>
                      No match found — that entry does not match your current Owner PIN, Unlimited Unlock Code, or any verified transfer claim code.
                    </p>
                  )}
                </div>
              )}

              {/* Generated Transfer Claim Codes */}
              {dashboard &&
                dashboard.payments.some((p) => p.status === 'verified' && p.claimCode) && (
                  <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Verified Transfer Claim Codes
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowClaimCodes((s) => !s)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        {showClaimCodes ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Hide codes</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Reveal codes</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="space-y-2">
                      {dashboard.payments
                        .filter((p) => p.status === 'verified' && p.claimCode)
                        .map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {p.senderName}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 ml-2">
                                {p.codeRedeemedAt ? 'Redeemed' : 'Active'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <code className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {showClaimCodes ? p.claimCode : 'SNW-••••••••'}
                              </code>
                              <button
                                type="button"
                                onClick={() => handleCopyClaimCode(p.id, p.claimCode || '')}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded cursor-pointer"
                              >
                                {copiedClaimId === p.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                For security, passwords stored in Secrets or encrypted on the server are never displayed in plain text. Test any entry above to verify which feature it unlocks.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Flashcard Plan & Daily Limit */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Flashcard Plan &amp; Daily Limit
            </h2>
            {billingStatus.isUnlimited ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1.5">
                <InfinityIcon className="w-4 h-4" />
                <span>Unlimited Flashcards Unlocked — no daily study cap</span>
              </p>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                Free Plan ·{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {billingStatus.usedToday} / {billingStatus.dailyLimit}
                </strong>{' '}
                flashcards reviewed today
              </p>
            )}
          </div>

          {!billingStatus.isUnlimited ? (
            <button
              type="button"
              onClick={onOpenUpgradeModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <InfinityIcon className="w-4 h-4" />
              <span>Upgrade to Unlimited ({formatNgn(billingStatus.priceNgn)})</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg">
              <Check className="w-3.5 h-3.5" />
              <span>Unlimited Pass Active</span>
            </span>
          )}
        </div>
      </section>

      {/* OPay Payout Account & Make / Enter Owner PIN */}
      <section
        id="owner-payout-settings"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              OPay Payout Account
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-700 dark:text-emerald-400">
              <Landmark className="w-3.5 h-3.5" />
              <span>Nigeria · NGN</span>
            </span>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Unlimited Flashcard payments are linked directly to your Nigerian OPay account.
          </p>
        </div>

        {/* Linked OPay Account Card */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {billingStatus.opayAccount?.bankName || 'OPay (Nigeria)'} · Bank Code{' '}
              {billingStatus.opayAccount?.bankCode || '999992'}
            </p>
            <p className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-wide">
              {billingStatus.opayAccount?.accountNumber || '8029623112'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Account Name:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {billingStatus.opayAccount?.accountName || 'temitayo'}
              </strong>
            </p>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Unlimited Pass Price</p>
            <p className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatNgn(billingStatus.priceNgn)}
            </p>
          </div>
        </div>

        {/* Directly under OPay account: Make or Enter Owner PIN */}
        {!ownerToken ? (
          <form
            onSubmit={handlePinSubmit}
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {authState?.needsSetup ? 'Make Owner PIN' : 'Enter Owner PIN'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {authState?.needsSetup
                    ? 'Create your 4+ character owner PIN or passcode to manage OPay payout settings and confirm learner transfers.'
                    : 'Enter your owner PIN or passcode to edit OPay payout details or confirm pending OPay transfers.'}
                </p>
                {authState?.envLocked && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    PIN is currently set via <code className="font-mono">OWNER_PIN</code> in AI Studio Secrets. Update or remove that secret in Settings &rarr; Secrets to change it.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <input
                  type={showPin ? 'text' : 'password'}
                  autoComplete="off"
                  required
                  minLength={authState?.needsSetup ? 4 : 1}
                  maxLength={100}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder={authState?.needsSetup ? 'Make 4+ character Owner PIN or passcode' : 'Enter Owner PIN or passcode'}
                  aria-label={authState?.needsSetup ? 'Make Owner PIN' : 'Enter Owner PIN'}
                  className="w-full h-10 pl-3.5 pr-10 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={isSubmittingPin || !pinInput.trim()}
                className="h-10 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {isSubmittingPin ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>{authState?.needsSetup ? 'Make PIN & Unlock' : 'Enter PIN & Unlock'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-6 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Owner Controls Unlocked</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadDashboard(ownerToken)}
                  disabled={isLoadingDashboard}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDashboard ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSetOwnerToken('');
                    setOwnerSuccess(null);
                    setOwnerError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Lock</span>
                </button>
              </div>
            </div>

            {/* Edit OPay Payout Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="owner-opay-number"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  OPay Account Number (10 digits)
                </label>
                <input
                  id="owner-opay-number"
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  disabled={dashboard?.envLockedAccount || isSavingPayout}
                  value={editAccountNumber}
                  onChange={(e) => setEditAccountNumber(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="owner-opay-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Account Name
                </label>
                <input
                  id="owner-opay-name"
                  type="text"
                  disabled={dashboard?.envLockedAccount || isSavingPayout}
                  value={editAccountName}
                  onChange={(e) => setEditAccountName(e.target.value)}
                  className="w-full h-10 px-3 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="owner-pass-price"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Unlimited Price (NGN)
                </label>
                <input
                  id="owner-pass-price"
                  type="number"
                  min={100}
                  max={1000000}
                  disabled={dashboard?.envLockedAccount || isSavingPayout}
                  value={editPriceNgn}
                  onChange={(e) => setEditPriceNgn(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 disabled:opacity-60"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="owner-payment-platform-url"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Payment Platform Link (optional https:// URL)
              </label>
              <input
                id="owner-payment-platform-url"
                type="url"
                disabled={isSavingPayout}
                value={editPaymentPlatformUrl}
                onChange={(e) => setEditPaymentPlatformUrl(e.target.value)}
                placeholder="https://flutterwave.com/pay/... or https://selar.co/... or https://paystack.com/pay/..."
                className="w-full h-10 px-3 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 disabled:opacity-60"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                When set, the Pay button in the upgrade dialog opens this payment platform directly. Leave blank to open OPay Web directly.
              </p>
            </div>

            {dashboard?.envLockedAccount ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                OPay payout fields are locked by <code className="font-mono">OPAY_ACCOUNT_NUMBER</code> in Secrets.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isSavingPayout}
                  onClick={() => handleSavePayout(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {isSavingPayout ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Save OPay Details</span>
                </button>
              </div>
            )}

            {authState?.envLocked ? (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-1">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Owner PIN Managed in Secrets
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Your Owner PIN is set via <code className="font-mono">OWNER_PIN</code> in AI Studio &rarr; Settings &rarr; Secrets. Update that secret to your new passcode, or remove it there to change the PIN directly here.
                </p>
              </div>
            ) : (
              <form
                onSubmit={handleChangeOwnerPin}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-2.5"
              >
                <label
                  htmlFor="owner-change-pin-input"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Change Owner PIN
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      id="owner-change-pin-input"
                      type={showNewPin ? 'text' : 'password'}
                      autoComplete="off"
                      required
                      minLength={4}
                      maxLength={100}
                      value={newPinInput}
                      onChange={(e) => setNewPinInput(e.target.value)}
                      placeholder="Enter new 4+ character PIN or passcode"
                      className="w-full h-9 pl-3 pr-9 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPin((s) => !s)}
                      aria-label={showNewPin ? 'Hide new PIN' : 'Show new PIN'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showNewPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={isChangingPin || newPinInput.trim().length < 4}
                    className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isChangingPin ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="w-3.5 h-3.5" />
                    )}
                    <span>Update PIN</span>
                  </button>
                </div>
              </form>
            )}

            {/* Unlimited Unlock Code Setup */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Unlimited Cards Unlock Code
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {dashboard?.unlockCodeConfigured ? 'Configured' : 'Not set yet'}
                </span>
              </div>
              {dashboard?.envLockedUnlockCode ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Unlock code is managed by <code className="font-mono">UNLIMITED_UNLOCK_CODE</code> in Settings &rarr; Secrets.
                </p>
              ) : (
                <form onSubmit={handleSaveUnlockCode} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    autoComplete="off"
                    required
                    minLength={4}
                    maxLength={100}
                    value={unlockCodeDraft}
                    onChange={(e) => setUnlockCodeDraft(e.target.value)}
                    placeholder="Set unlock code for verified buyers"
                    className="flex-1 h-9 px-3 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                  <button
                    type="submit"
                    disabled={isSavingUnlockCode || unlockCodeDraft.trim().length < 4}
                    className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isSavingUnlockCode ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>Save Unlock Code</span>
                  </button>
                </form>
              )}
            </div>

            {/* Submitted OPay Transfers */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Submitted OPay Transfers &amp; Payments
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {dashboard?.payments.length ?? 0} records
                </span>
              </div>

              {isLoadingDashboard && !dashboard ? (
                <div className="py-6 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading payment records...</span>
                </div>
              ) : !dashboard || dashboard.payments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  No OPay transfer submissions yet. When a learner sends {formatNgn(billingStatus.priceNgn)} to your OPay account and submits their reference, it appears here for confirmation.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {dashboard.payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="p-4 bg-white dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {payment.senderName}
                          </span>
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatNgn(payment.amountNgn)}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                              payment.status === 'verified'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                                : payment.status === 'rejected'
                                  ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-400'
                                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {payment.status}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                          Ref: {payment.transferRef} · ID: {payment.id}
                          {payment.payerEmail ? ` · ${payment.payerEmail}` : ''}
                          {payment.claimCode ? ` · Code: ${payment.claimCode}` : ''}
                        </p>
                      </div>

                      {payment.status === 'pending' && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={processingPaymentId === payment.id}
                            onClick={() => handlePaymentAction(payment.id, 'approve')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Confirm Receipt</span>
                          </button>
                          <button
                            type="button"
                            disabled={processingPaymentId === payment.id}
                            onClick={() => handlePaymentAction(payment.id, 'reject')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 hover:bg-red-100 dark:hover:bg-red-950/80 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Decline</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Admin Download & Export */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Download &amp; Export Game Files
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Owner-only tools to download Snowy&apos;s source archive or export saved study decks and progress.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={handleDownloadAiaFile}
                  disabled={downloadingAia}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:border-sky-500 dark:hover:border-sky-500 hover:bg-sky-50/40 dark:hover:bg-sky-950/30 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                      {downloadingAia ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : downloadedAia ? (
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Smartphone className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {downloadingAia
                          ? 'Packaging .aia...'
                          : downloadedAia
                            ? 'AIA Project Downloaded'
                            : 'Download App (.aia)'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        MIT App Inventor project (.aia)
                      </p>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                </button>

                <button
                  type="button"
                  onClick={handleDownloadGameFiles}
                  disabled={downloadingFiles}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:border-sky-500 dark:hover:border-sky-500 hover:bg-sky-50/40 dark:hover:bg-sky-950/30 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                      {downloadingFiles ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : downloadedFiles ? (
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <FolderArchive className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {downloadingFiles
                          ? 'Packaging Files...'
                          : downloadedFiles
                            ? 'Game Files Downloaded'
                            : 'Download Game Files'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Source code, assets &amp; server (.zip)
                      </p>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                </button>

                <button
                  type="button"
                  onClick={handleExportStudyJson}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 hover:border-sky-500 dark:hover:border-sky-500 hover:bg-sky-50/40 dark:hover:bg-sky-950/30 text-left transition-colors cursor-pointer flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                      {exportedJson ? (
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <FileDown className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {exportedJson ? 'Study Data Exported' : 'Export Study Data'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        Decks, flashcards &amp; logs (.json)
                      </p>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                </button>
              </div>

              {savedDecksCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Export all {savedDecksCount} saved {savedDecksCount === 1 ? 'deck' : 'decks'} as readable Markdown notes.
                  </span>
                  <button
                    type="button"
                    onClick={handleExportAllMarkdown}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {exportedMd ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <FileText className="w-3.5 h-3.5" />
                    )}
                    <span>{exportedMd ? 'Markdown Exported' : 'Export All Decks (.md)'}</span>
                  </button>
                </div>
              )}

              {downloadError && (
                <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg px-3.5 py-2">
                  {downloadError}
                </p>
              )}
            </div>
          </div>
        )}

        {ownerError && (
          <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg px-3.5 py-2.5">
            {ownerError}
          </p>
        )}
        {ownerSuccess && (
          <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 rounded-lg px-3.5 py-2.5">
            {ownerSuccess}
          </p>
        )}
      </section>

      {/* Install on PC & Offline Desktop App */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Install Snowy on PC
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Download and install Snowy onto your Windows, Mac, or Linux desktop to open it in its own window with offline access to saved decks.
          </p>
        </div>
        <PWAInstallButton variant="card" />
      </section>

      {/* Appearance: Light / Dark / System */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Appearance
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Switch between Light mode, Dark mode, or match your system preference.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Color theme">
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isSelected = theme === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onChangeTheme(opt.value)}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex items-start gap-3 ${
                  isSelected
                    ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/50 dark:border-sky-500'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                    isSelected
                      ? 'bg-sky-600 border-sky-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {opt.label}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {opt.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Default Study Settings */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Default Study Configuration
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Applied automatically whenever you upload a new PDF.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Default Question Count
            </label>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {QUESTION_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() =>
                    onChangePreferences({ ...preferences, defaultQuestionCount: count })
                  }
                  className={`py-1.5 text-xs font-medium rounded-md tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                    preferences.defaultQuestionCount === count
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {count} Qs
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Default Difficulty
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {DIFFICULTIES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() =>
                    onChangePreferences({ ...preferences, defaultDifficulty: item.value })
                  }
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                    preferences.defaultDifficulty === item.value
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2 max-w-sm">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Default Flashcard Prompt Style
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() =>
                onChangePreferences({ ...preferences, defaultFlashcardFormat: 'question' })
              }
              className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                preferences.defaultFlashcardFormat === 'question'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Question &amp; Answer
            </button>
            <button
              type="button"
              onClick={() =>
                onChangePreferences({ ...preferences, defaultFlashcardFormat: 'concept' })
              }
              className={`py-1.5 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                preferences.defaultFlashcardFormat === 'concept'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Concept Recall
            </button>
          </div>
        </div>
      </section>

      {/* Data & Ownership */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Local Browser Data
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              {savedDecksCount} saved PDF {savedDecksCount === 1 ? 'deck' : 'decks'} ·{' '}
              {quizLogsCount} logged quiz {quizLogsCount === 1 ? 'session' : 'sessions'}
            </p>
          </div>

          {quizLogsCount > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 hover:bg-red-100 dark:hover:bg-red-950/70 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Quiz History</span>
            </button>
          )}
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>Snowy · Owned by adebayopraise</span>
          <button
            type="button"
            onClick={onOpenTerms}
            className="font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
          >
            View Terms &amp; Conditions
          </button>
        </div>
      </section>
    </main>
  );
}

