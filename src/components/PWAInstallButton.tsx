import { useState } from 'react';
import { Check, Copy, Download, Laptop, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isDesktop, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled && variant === 'header') {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = () => {
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(window.location.origin).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const buttonLabel = isInstalled
    ? 'Installed on This Device'
    : isInstallable
      ? isDesktop
        ? 'Install on PC'
        : 'Install App'
      : isIOS
        ? 'Install on iOS'
        : 'Get PC App';

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleAction}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-500 hover:text-sky-700 dark:hover:text-sky-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
        >
          {isDesktop ? <Laptop className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
          <span>{buttonLabel}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={isInstalled}
          onClick={handleAction}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:bg-emerald-600 disabled:opacity-90 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          {isInstalled ? (
            <Check className="w-4 h-4" />
          ) : isDesktop ? (
            <Laptop className="w-4 h-4" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>{buttonLabel}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  {isIOS ? <Smartphone className="w-4 h-4" /> : <Laptop className="w-4 h-4" />}
                </div>
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {isIOS ? 'Install Snowy on iPhone / iPad' : 'Install Snowy on Your PC'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Runs in its own desktop window with offline access.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> to launch Snowy as a standalone app.
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {isInIframe && (
                  <p className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200">
                    You are viewing Snowy inside an embedded preview. Copy the app link below and open it directly in <strong>Chrome</strong> or <strong>Microsoft Edge</strong> on your PC to install it.
                  </p>
                )}
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Windows &amp; Linux (Chrome / Edge):
                  </p>
                  <p>
                    Click the <strong>Install Snowy</strong> icon in the browser address bar (or open the browser menu &rarr; <strong>Apps / Cast, save, and share &rarr; Install Snowy</strong>).
                  </p>
                </div>
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Mac (Safari / Chrome / Edge):
                  </p>
                  <p>
                    In Safari choose <strong>File &rarr; Add to Dock</strong>, or in Chrome/Edge click the <strong>Install</strong> icon in the address bar.
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {!isIOS ? (
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy App Link</span>
                    </>
                  )}
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Saved decks remain available</span>
    </div>
  );
}
