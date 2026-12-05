export interface OpayAccountInfo {
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
}

export interface BillingStatus {
  dailyLimit: number;
  usedToday: number;
  remainingToday: number | null;
  isUnlimited: boolean;
  entitlementToken?: string;
  priceNgn: number;
  paystackEnabled: boolean;
  payoutConfigured: boolean;
  paymentPlatformUrl: string;
  opayAccount: OpayAccountInfo | null;
}

export function isSafeExternalHttpsUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export interface ConsumeFlashcardResult {
  allowed: boolean;
  limitReached?: boolean;
  isUnlimited: boolean;
  dailyLimit: number;
  usedToday: number;
  remainingToday: number | null;
  error?: string;
}

export interface OwnerAuthState {
  needsSetup: boolean;
  envLocked: boolean;
  unlockCodeConfigured?: boolean;
  envLockedUnlockCode?: boolean;
}

export interface PasswordCheckMatch {
  id: string;
  label: string;
  detail: string;
}

export interface PasswordCheckResult {
  matched: boolean;
  matches: PasswordCheckMatch[];
}

export interface PaymentRecord {
  id: string;
  method: 'opay_transfer' | 'paystack';
  status: 'pending' | 'verified' | 'rejected';
  amountNgn: number;
  clientId: string;
  payerEmail: string;
  senderName: string;
  transferRef: string;
  paystackReference?: string;
  claimCode?: string;
  codeRedeemedAt?: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface OwnerDashboardData {
  payout: {
    accountNumber: string;
    accountName: string;
    bankCode: string;
    bankName: string;
    priceNgn: number;
    paymentPlatformUrl: string;
    updatedAt: string;
  };
  payoutConfigured: boolean;
  paystackEnabled: boolean;
  envLockedAccount: boolean;
  envLockedUnlockCode?: boolean;
  unlockCodeConfigured?: boolean;
  payments: PaymentRecord[];
}

const CLIENT_ID_KEY = 'snowy_study_client_id_v1';
const ENTITLEMENT_KEY = 'snowy_unlimited_entitlement_v1';
const PAYMENT_ID_KEY = 'snowy_unlimited_payment_id_v1';
const PENDING_PAYMENT_KEY = 'snowy_pending_payment_id_v1';

export const DEFAULT_FREE_DAILY_LIMIT = 10;

export function formatNgn(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 2500;
  return `₦${safe.toLocaleString('en-NG')}`;
}

export function getOrCreateStudyClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `snw_${crypto.randomUUID().replace(/-/g, '')}`
        : `snw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return 'snw_ephemeral_client';
  }
}

export function getStoredEntitlementToken(): string {
  try {
    return localStorage.getItem(ENTITLEMENT_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredPaymentId(): string {
  try {
    return localStorage.getItem(PAYMENT_ID_KEY) || '';
  } catch {
    return '';
  }
}

export function saveVerifiedEntitlement(token: string, paymentId?: string): void {
  try {
    if (token) {
      localStorage.setItem(ENTITLEMENT_KEY, token);
    }
    if (paymentId) {
      localStorage.setItem(PAYMENT_ID_KEY, paymentId);
      localStorage.removeItem(PENDING_PAYMENT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getStoredPendingPaymentId(): string {
  try {
    return localStorage.getItem(PENDING_PAYMENT_KEY) || '';
  } catch {
    return '';
  }
}

export function savePendingPaymentId(paymentId: string): void {
  try {
    localStorage.setItem(PENDING_PAYMENT_KEY, paymentId);
  } catch {
    // Ignore storage errors
  }
}

export function clearPendingPaymentId(): void {
  try {
    localStorage.removeItem(PENDING_PAYMENT_KEY);
  } catch {
    // Ignore storage errors
  }
}

function buildBillingHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'x-snowy-client-id': getOrCreateStudyClientId(),
  };
  const token = getStoredEntitlementToken();
  if (token) {
    headers['x-snowy-entitlement'] = token;
  }
  const paymentId = getStoredPaymentId();
  if (paymentId) {
    headers['x-snowy-payment-id'] = paymentId;
  }
  return headers;
}

export async function fetchBillingStatus(): Promise<BillingStatus> {
  const res = await fetch('/api/billing/status', {
    headers: buildBillingHeaders(),
  });
  const data = (await res.json()) as BillingStatus & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load flashcard plan status.');
  }
  if (data.entitlementToken) {
    saveVerifiedEntitlement(data.entitlementToken, getStoredPaymentId() || undefined);
  }
  return data;
}

export async function consumeDailyFlashcard(): Promise<ConsumeFlashcardResult> {
  const res = await fetch('/api/billing/flashcards/consume', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildBillingHeaders(),
    },
  });
  const data = (await res.json()) as ConsumeFlashcardResult;
  if (res.status === 402) {
    return {
      ...data,
      allowed: false,
      limitReached: true,
    };
  }
  if (!res.ok) {
    throw new Error(data.error || 'Could not record flashcard review.');
  }
  return data;
}

export async function submitOpayTransfer(params: {
  senderName: string;
  transferRef: string;
  payerEmail?: string;
}): Promise<{ paymentId: string; status: string; amountNgn: number }> {
  const res = await fetch('/api/billing/transfer/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildBillingHeaders(),
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    paymentId?: string;
    status?: string;
    amountNgn?: number;
    error?: string;
  };
  if (!res.ok || !data.paymentId) {
    throw new Error(data.error || 'Could not submit OPay transfer details.');
  }
  savePendingPaymentId(data.paymentId);
  return {
    paymentId: data.paymentId,
    status: data.status || 'pending',
    amountNgn: data.amountNgn || 2500,
  };
}

export async function checkTransferStatus(paymentId: string): Promise<{
  paymentId: string;
  status: 'pending' | 'verified' | 'rejected';
  claimCode?: string;
  redeemed?: boolean;
  entitlementToken?: string;
}> {
  const res = await fetch(
    `/api/billing/transfer/status?paymentId=${encodeURIComponent(paymentId)}`,
    {
      headers: buildBillingHeaders(),
    },
  );
  const data = (await res.json()) as {
    paymentId?: string;
    status?: 'pending' | 'verified' | 'rejected';
    claimCode?: string;
    redeemed?: boolean;
    entitlementToken?: string;
    error?: string;
  };
  if (!res.ok || !data.status) {
    throw new Error(data.error || 'Could not check transfer status.');
  }
  if (data.status === 'verified' && data.redeemed && data.entitlementToken) {
    saveVerifiedEntitlement(data.entitlementToken, paymentId);
  }
  return {
    paymentId: data.paymentId || paymentId,
    status: data.status,
    claimCode: data.claimCode,
    redeemed: data.redeemed,
    entitlementToken: data.entitlementToken,
  };
}

export async function redeemUnlockCode(code: string): Promise<{
  unlocked: boolean;
  paymentId: string;
  entitlementToken: string;
}> {
  const res = await fetch('/api/billing/unlock-code', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildBillingHeaders(),
    },
    body: JSON.stringify({ code }),
  });
  const data = (await res.json()) as {
    unlocked?: boolean;
    paymentId?: string;
    entitlementToken?: string;
    error?: string;
  };
  if (!res.ok || !data.unlocked || !data.entitlementToken) {
    throw new Error(data.error || 'Invalid unlock code.');
  }
  saveVerifiedEntitlement(data.entitlementToken, data.paymentId);
  return {
    unlocked: true,
    paymentId: data.paymentId || 'code_unlocked',
    entitlementToken: data.entitlementToken,
  };
}

export async function initializePaystackCheckout(email: string): Promise<{
  paymentId: string;
  reference: string;
  authorizationUrl: string;
  amountNgn: number;
}> {
  const res = await fetch('/api/billing/paystack/initialize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildBillingHeaders(),
    },
    body: JSON.stringify({ email }),
  });
  const data = (await res.json()) as {
    paymentId?: string;
    reference?: string;
    authorizationUrl?: string;
    amountNgn?: number;
    error?: string;
  };
  if (!res.ok || !data.authorizationUrl || !data.reference) {
    throw new Error(data.error || 'Could not start Paystack payment.');
  }
  return {
    paymentId: data.paymentId || '',
    reference: data.reference,
    authorizationUrl: data.authorizationUrl,
    amountNgn: data.amountNgn || 2500,
  };
}

export async function verifyPaystackReference(reference: string): Promise<{
  verified: boolean;
  paymentId: string;
  entitlementToken: string;
}> {
  const res = await fetch('/api/billing/paystack/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...buildBillingHeaders(),
    },
    body: JSON.stringify({ reference }),
  });
  const data = (await res.json()) as {
    verified?: boolean;
    paymentId?: string;
    entitlementToken?: string;
    error?: string;
  };
  if (!res.ok || !data.verified || !data.entitlementToken) {
    throw new Error(data.error || 'Could not verify Paystack transaction.');
  }
  saveVerifiedEntitlement(data.entitlementToken, data.paymentId);
  return {
    verified: true,
    paymentId: data.paymentId || '',
    entitlementToken: data.entitlementToken,
  };
}

export async function fetchOwnerAuthState(): Promise<OwnerAuthState> {
  const res = await fetch('/api/billing/owner/auth-state');
  const data = (await res.json()) as OwnerAuthState & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not check owner PIN status.');
  }
  return data;
}

export async function claimOwnerPin(pin: string): Promise<string> {
  const res = await fetch('/api/billing/owner/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Could not set owner PIN.');
  }
  return data.token;
}

export async function loginOwnerPin(pin: string): Promise<string> {
  const res = await fetch('/api/billing/owner/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'Incorrect owner PIN.');
  }
  return data.token;
}

export async function changeOwnerPin(ownerToken: string, newPin: string): Promise<void> {
  const res = await fetch('/api/billing/owner/change-pin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({ newPin }),
  });
  const data = (await res.json()) as { updated?: boolean; error?: string };
  if (!res.ok || !data.updated) {
    throw new Error(data.error || 'Could not update Owner PIN.');
  }
}

export async function fetchOwnerDashboard(ownerToken: string): Promise<OwnerDashboardData> {
  const res = await fetch('/api/billing/owner/dashboard', {
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const data = (await res.json()) as OwnerDashboardData & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Could not load owner OPay payout dashboard.');
  }
  return data;
}

export async function saveOwnerPayoutConfig(
  ownerToken: string,
  payload: {
    accountNumber: string;
    accountName: string;
    priceNgn: number;
    paymentPlatformUrl?: string;
    verifyWithPaystack?: boolean;
  },
): Promise<{ payout: OwnerDashboardData['payout']; paystackVerifiedName?: string }> {
  const res = await fetch('/api/billing/owner/payout-config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    payout?: OwnerDashboardData['payout'];
    paystackVerifiedName?: string;
    error?: string;
  };
  if (!res.ok || !data.payout) {
    throw new Error(data.error || 'Could not save OPay payout details.');
  }
  return {
    payout: data.payout,
    paystackVerifiedName: data.paystackVerifiedName,
  };
}

export async function saveOwnerUnlockCode(
  ownerToken: string,
  unlockCode: string,
): Promise<void> {
  const res = await fetch('/api/billing/owner/unlock-code', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({ unlockCode }),
  });
  const data = (await res.json()) as { updated?: boolean; error?: string };
  if (!res.ok || !data.updated) {
    throw new Error(data.error || 'Could not save unlock code.');
  }
}

export async function approveOrRejectPayment(
  ownerToken: string,
  paymentId: string,
  action: 'approve' | 'reject',
): Promise<PaymentRecord> {
  const res = await fetch('/api/billing/owner/approve-payment', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({ paymentId, action }),
  });
  const data = (await res.json()) as { payment?: PaymentRecord; error?: string };
  if (!res.ok || !data.payment) {
    throw new Error(data.error || 'Could not update payment status.');
  }
  return data.payment;
}

export async function checkOwnerPassword(
  ownerToken: string,
  candidate: string,
): Promise<PasswordCheckResult> {
  const res = await fetch('/api/billing/owner/check-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ownerToken}`,
    },
    body: JSON.stringify({ candidate }),
  });
  const data = (await res.json()) as Partial<PasswordCheckResult> & { error?: string };
  if (!res.ok || typeof data.matched !== 'boolean') {
    throw new Error(data.error || 'Could not check that password or code.');
  }
  return {
    matched: data.matched,
    matches: Array.isArray(data.matches) ? data.matches : [],
  };
}
