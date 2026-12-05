import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Share2, X } from 'lucide-react';
import type { StudyDeck, StudyQuestion } from '../types/study';
import { createShareUrl, formatQuestionShareText } from '../utils/share';

interface ShareModalProps {
  deck: StudyDeck;
  initialQuestion?: StudyQuestion | null;
  onClose: () => void;
}

export function ShareModal({ deck, initialQuestion, onClose }: ShareModalProps) {
  const [scope, setScope] = useState<'question' | 'deck'>(
    initialQuestion ? 'question' : 'deck',
  );
  const [includeAnswerInText, setIncludeAnswerInText] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  const activeQuestion = scope === 'question' ? initialQuestion ?? deck.questions[0] : undefined;

  useEffect(() => {
    let cancelled = false;
    createShareUrl(deck, activeQuestion).then((url) => {
      if (!cancelled) {
        setShareUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [deck, activeQuestion]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const formattedMessage = activeQuestion
    ? formatQuestionShareText(activeQuestion, deck.title, includeAnswerInText, shareUrl)
    : `Study "${deck.title}" with me on Snowy (${deck.questions.length} questions from ${deck.fileName}):\n\n${shareUrl}`;

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard fallback ignored gracefully
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(formattedMessage);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // Clipboard fallback ignored gracefully
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || !shareUrl) {
      return;
    }
    try {
      await navigator.share({
        title: activeQuestion ? `Snowy Question: ${deck.title}` : `Snowy Study Set: ${deck.title}`,
        text: activeQuestion
          ? activeQuestion.question
          : `Practice ${deck.questions.length} study questions from ${deck.title} on Snowy.`,
        url: shareUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-7 space-y-6 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="share-modal-title" className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              Share with Friends
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Friends who open your link can answer interactively or save the set to their own Snowy studio.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope switcher when opened from a specific question */}
        {initialQuestion && deck.questions.length > 1 && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setScope('question')}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                scope === 'question'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              This Question Only
            </button>
            <button
              type="button"
              onClick={() => setScope('deck')}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                scope === 'deck'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Full Study Set ({deck.questions.length} Qs)
            </button>
          </div>
        )}

        {/* Shareable Link Section */}
        <div className="space-y-2.5">
          <label htmlFor="share-link-input" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Interactive Link
          </label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="share-link-input"
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.target.select()}
                className="w-full h-10 pl-9 pr-3 text-xs font-mono text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
            </button>
          </div>
        </div>

        {/* Copy as Chat Message Section */}
        <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Send as Text Message
            </span>
            {activeQuestion && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeAnswerInText}
                  onChange={(e) => setIncludeAnswerInText(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-600"
                />
                <span>Include answer</span>
              </label>
            )}
          </div>

          <pre className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap font-sans max-h-40 overflow-y-auto leading-relaxed">
            {formattedMessage}
          </pre>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleCopyText}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedText ? 'Message Copied' : 'Copy Message'}</span>
            </button>

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share via Device...</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
