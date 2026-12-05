import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Infinity as InfinityIcon,
  KeyRound,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  checkTransferStatus,
  clearPendingPaymentId,
  formatNgn,
  getStoredPendingPaymentId,
  initializePaystackCheckout,
  isSafeExternalHttpsUrl,
  redeemUnlockCode,
  submitOpayTransfer,
  verifyPaystackReference,
  type BillingStatus,
} from '../utils/billing';

interface UpgradeModalProps {
  billingStatus: BillingStatus;
  onUnlocked: () => void;
  onOpenOwnerSetup: () => void;
  onClose: () => void;
}

const OPAY_PLATFORM_URL = 'https://www.opayweb.com/';

export function UpgradeModal({
  billingStatus,
  onUnlocked,
  onOpenOwnerSetup,
  onClose,
}: UpgradeModalProps) {
  const hasCustomPlatformUrl = isSafeExternalHttpsUrl(billingStatus.paymentPlatformUrl);
  const [method, setMethod] = useState<'transfer' | 'paystack'>('transfer');
  const [copiedAccount, setCopiedAccount] = useState(false);

  // OPay Transfer & Receipt Confirmation state
  const [senderName, setSenderName] = useState('');
  const [transferRef, setTransferRef] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [pendingPaymentId, setPendingPaymentId] = useState<string>(() =>
    getStoredPendingPaymentId(),
  );
  const [transferStatus, setTransferStatus] = useState<'idle' | 'pending' | 'verified' | 'rejected'>(
    () => (getStoredPendingPaymentId() ? 'pending' : 'idle'),
  );
  const [verifiedClaimCode, setVerifiedClaimCode] = useState('');
  const [copiedClaimCode, setCopiedClaimCode] = useState(false);
  const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  // Unlock Code Redemption state
  const [unlockCodeInput, setUnlockCodeInput] = useState('');
  const [isRedeemingCode, setIsRedeemingCode] = useState(false);

  // Direct Paystack checkout state (only when PAYSTACK_SECRET_KEY is configured)
  const [paystackEmail, setPaystackEmail] = useState('');
  const [paystackCheckoutUrl, setPaystackCheckoutUrl] = useState('');
  const [paystackRef, setPaystackRef] = useState('');
  const [isStartingPaystack, setIsStartingPaystack] = useState(false);
  const [isVerifyingPaystack, setIsVerifyingPaystack] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const accountNumber = billingStatus.opayAccount?.accountNumber || '8029623112';
  const accountName = billingStatus.opayAccount?.accountName || 'temitayo';
  const bankName = billingStatus.opayAccount?.bankName || 'OPay (Nigeria)';
  const directPayHref = hasCustomPlatformUrl ? billingStatus.paymentPlatformUrl : OPAY_PLATFORM_URL;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyAccount = async () => {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleCopyClaimCode = async () => {
    if (!verifiedClaimCode) return;
    try {
      await navigator.clipboard.writeText(verifiedClaimCode);
      setCopiedClaimCode(true);
      setTimeout(() => setCopiedClaimCode(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSubmitTransfer = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmittingTransfer) return;
    setErrorMsg(null);
    setIsSubmittingTransfer(true);

    try {
      const result = await submitOpayTransfer({
        senderName: senderName.trim(),
        transferRef: transferRef.trim(),
        payerEmail: payerEmail.trim(),
      });
      setPendingPaymentId(result.paymentId);
      setVerifiedClaimCode('');
      setTransferStatus('pending');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not submit transfer details.');
    } finally {
      setIsSubmittingTransfer(false);
    }
  };

  const handleCheckTransferStatus = async () => {
    if (!pendingPaymentId || isCheckingStatus) return;
    setIsCheckingStatus(true);
    setErrorMsg(null);

    try {
      const result = await checkTransferStatus(pendingPaymentId);
      setTransferStatus(result.status);
      if (result.status === 'verified') {
        if (result.redeemed && result.entitlementToken) {
          onUnlocked();
          return;
        }
        if (result.claimCode) {
          setVerifiedClaimCode(result.claimCode);
          setUnlockCodeInput(result.claimCode);
        }
      } else if (result.status === 'rejected') {
        setErrorMsg('This transfer reference could not be matched. Please submit a valid receipt.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not check payment status.');
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleRedeemUnlockCode = async (e: FormEvent) => {
    e.preventDefault();
    if (isRedeemingCode) return;
    const trimmed = unlockCodeInput.trim();
    if (!trimmed) return;

    setErrorMsg(null);
    setIsRedeemingCode(true);
    try {
      await redeemUnlockCode(trimmed);
      onUnlocked();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid unlock code.');
    } finally {
      setIsRedeemingCode(false);
    }
  };

  const handleStartPaystack = async (e: FormEvent) => {
    e.preventDefault();
    if (isStartingPaystack) return;
    setErrorMsg(null);
    setIsStartingPaystack(true);

    try {
      const result = await initializePaystackCheckout(paystackEmail.trim());
      setPaystackCheckoutUrl(result.authorizationUrl);
      setPaystackRef(result.reference);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not start checkout.');
    } finally {
      setIsStartingPaystack(false);
    }
  };

  const handleVerifyPaystack = async () => {
    if (!paystackRef.trim() || isVerifyingPaystack) return;
    setErrorMsg(null);
    setIsVerifyingPaystack(true);

    try {
      await verifyPaystackReference(paystackRef.trim());
      onUnlocked();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not verify transaction.');
    } finally {
      setIsVerifyingPaystack(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 dark:bg-black/75 backdrop-blur-[2px] overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 space-y-5 shadow-xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-mono text-sky-700 dark:text-sky-400">
              Snowy Unlimited Flashcards
            </p>
            <h2
              id="upgrade-modal-title"
              className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100"
            >
              Unlock Unlimited Daily Flashcards
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Free accounts include {billingStatus.dailyLimit} flashcards per day. Upgrade once for unlimited daily reviews across all PDF decks.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Plan Comparison Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1.5">
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">Free Plan</p>
            <p className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {billingStatus.dailyLimit} cards / day
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Used today: {billingStatus.usedToday} / {billingStatus.dailyLimit}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50/60 dark:bg-sky-950/40 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-mono text-sky-700 dark:text-sky-400">Unlimited Pass</p>
              <InfinityIcon className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            </div>
            <p className="font-display text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatNgn(billingStatus.priceNgn)}{' '}
              <span className="text-xs font-normal text-slate-600 dark:text-slate-300">one-time</span>
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              No daily cap · Paid to {accountName} ({bankName})
            </p>
          </div>
        </div>

        {/* Optional Method Switcher when Paystack key is configured */}
        {billingStatus.paystackEnabled && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMethod('transfer');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                method === 'transfer'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>OPay &amp; Bank Transfer</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('paystack');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                method === 'paystack'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Card / Bank Checkout</span>
            </button>
          </div>
        )}

        {/* OPay Nigeria & Direct Clickable Payment Platform */}
        {method === 'transfer' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3.5">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium">
                  Pay {formatNgn(billingStatus.priceNgn)} to OPay Nigeria:
                </span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400">
                  {bankName}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums tracking-wide">
                    {accountNumber}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Account Name:{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {accountName}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAccount}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedAccount ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Number</span>
                    </>
                  )}
                </button>
              </div>

              {/* Prominent Clickable Pay Platform Button */}
              <a
                href={directPayHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors shadow-xs cursor-pointer"
              >
                <Landmark className="w-4 h-4" />
                <span>
                  {hasCustomPlatformUrl
                    ? `Pay ${formatNgn(billingStatus.priceNgn)} Now (Open Payment Platform)`
                    : `Pay ${formatNgn(billingStatus.priceNgn)} on OPay Platform`}
                </span>
                <ExternalLink className="w-4 h-4" />
              </a>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
                If not working, simply pay {formatNgn(billingStatus.priceNgn)} yourself on your bank app to{' '}
                <strong>{accountNumber}</strong> ({bankName} · <strong>{accountName}</strong>) and confirm your reference below.
              </p>
            </div>

            {transferStatus === 'verified' ? (
              <div className="p-4 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Reference Verified!
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Your transfer has been confirmed. Enter your unlock code below to activate Unlimited Flashcards.
                    </p>
                  </div>
                </div>

                {verifiedClaimCode && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800">
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Your Verified Code
                      </p>
                      <p className="font-mono text-base font-bold text-slate-900 dark:text-slate-100 tracking-wider">
                        {verifiedClaimCode}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyClaimCode}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                    >
                      {copiedClaimCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            ) : transferStatus === 'pending' && pendingPaymentId ? (
              <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/30 space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Reference submitted · {pendingPaymentId}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Once {accountName} verifies your transfer to OPay ({accountNumber}), click Check Verification Status below to get your unlock code for Unlimited Flashcards.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCheckTransferStatus}
                    disabled={isCheckingStatus}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    {isCheckingStatus ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>Check Verification Status</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      clearPendingPaymentId();
                      setPendingPaymentId('');
                      setVerifiedClaimCode('');
                      setTransferStatus('idle');
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Submit another reference
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitTransfer} className="space-y-3 pt-1">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Confirm your bank transfer reference below:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="opay-sender-name"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Sender Name
                    </label>
                    <input
                      id="opay-sender-name"
                      type="text"
                      required
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="Name on your bank account"
                      className="w-full h-10 px-3 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="opay-transfer-ref"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Bank Reference / Session ID
                    </label>
                    <input
                      id="opay-transfer-ref"
                      type="text"
                      required
                      value={transferRef}
                      onChange={(e) => setTransferRef(e.target.value)}
                      placeholder="e.g. 261205..."
                      className="w-full h-10 px-3 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="opay-payer-email"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Email (optional, for receipt)
                  </label>
                  <input
                    id="opay-payer-email"
                    type="email"
                    value={payerEmail}
                    onChange={(e) => setPayerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 px-3 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingTransfer}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {isSubmittingTransfer ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>Confirm My Reference ({formatNgn(billingStatus.priceNgn)})</span>
                </button>
              </form>
            )}
          </div>
        )}

        {/* Direct Card / Bank Checkout when PAYSTACK_SECRET_KEY is configured */}
        {method === 'paystack' && billingStatus.paystackEnabled && (
          <div className="space-y-4">
            {!paystackCheckoutUrl ? (
              <form onSubmit={handleStartPaystack} className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="paystack-email"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Email for Receipt
                  </label>
                  <input
                    id="paystack-email"
                    type="email"
                    required
                    value={paystackEmail}
                    onChange={(e) => setPaystackEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-10 px-3 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isStartingPaystack}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {isStartingPaystack ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CreditCard className="w-4 h-4" />
                  )}
                  <span>Pay {formatNgn(billingStatus.priceNgn)} on Payment Platform</span>
                </button>
              </form>
            ) : (
              <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/30 space-y-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Complete payment on checkout platform, then verify below
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={paystackCheckoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                  >
                    <span>Open Payment Platform</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={handleVerifyPaystack}
                    disabled={isVerifyingPaystack}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-sky-800 dark:text-sky-200 bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 hover:bg-sky-50 dark:hover:bg-sky-950/60 rounded-lg transition-colors cursor-pointer"
                  >
                    {isVerifyingPaystack ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    <span>Verify Reference ({paystackRef})</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Enter Unlock Code for Unlimited Cards */}
        <form
          onSubmit={handleRedeemUnlockCode}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5"
        >
          <label
            htmlFor="unlimited-unlock-code-input"
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            <KeyRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Enter Unlock Code to Get Unlimited Cards</span>
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="unlimited-unlock-code-input"
              type="text"
              autoComplete="off"
              required
              minLength={4}
              maxLength={100}
              value={unlockCodeInput}
              onChange={(e) => setUnlockCodeInput(e.target.value)}
              placeholder="Enter unlock code after verification"
              className="flex-1 h-10 px-3 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
            <button
              type="submit"
              disabled={isRedeemingCode || unlockCodeInput.trim().length < 4}
              className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {isRedeemingCode ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <InfinityIcon className="w-3.5 h-3.5" />
              )}
              <span>Unlock Unlimited</span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <p className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-lg px-3.5 py-2.5">
            {errorMsg}
          </p>
        )}

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Payments go to {accountName} ({bankName} · {accountNumber})
          </span>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenOwnerSetup();
            }}
            className="font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
          >
            Owner PIN &amp; Payouts
          </button>
        </div>
      </div>
    </div>
  );
}


