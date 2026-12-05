import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react';

interface TermsAndConditionsProps {
  onBackToStudio: () => void;
}

const OWNER_NAME = 'adebayopraise';
const OWNER_EMAIL = 'temmyadebayo16@gmail.com';
const EFFECTIVE_DATE = 'November 26, 2026';

export function TermsAndConditions({ onBackToStudio }: TermsAndConditionsProps) {
  return (
    <main className="max-w-[900px] mx-auto px-6 sm:px-8 py-8 lg:py-12 space-y-10">
      <section className="space-y-5 pb-6 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={onBackToStudio}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Studio</span>
        </button>

        <div className="space-y-2">
          <p className="text-xs font-mono text-sky-700 dark:text-sky-400">Legal &amp; Ownership</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
            Terms and Conditions
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
            Effective {EFFECTIVE_DATE} · Owned and operated by{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">{OWNER_NAME}</span>
          </p>
        </div>
      </section>

      {/* Ownership Declaration Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">Application Owner &amp; Rights Holder</p>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              {OWNER_NAME}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Snowy, its study question workflows, spaced-repetition flashcards, and progress tracking experience are owned by {OWNER_NAME}.
            </p>
          </div>
        </div>

        <a
          href={`mailto:${OWNER_EMAIL}?subject=Snowy%20Terms%20%26%20Ownership%20Inquiry`}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Contact {OWNER_NAME}</span>
        </a>
      </section>

      {/* Terms Body */}
      <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-10 space-y-8 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            01. Ownership &amp; Intellectual Property
          </h2>
          <p>
            Snowy (&ldquo;the Service&rdquo; or &ldquo;the App&rdquo;) is owned and operated by{' '}
            <strong className="text-slate-900 dark:text-slate-100">{OWNER_NAME}</strong> (&ldquo;the Owner&rdquo;). All rights, title, and interest in Snowy—including the application name, visual design, interface layout, study game mechanics, spaced-repetition scheduling logic, and progress analytics dashboard—belong exclusively to {OWNER_NAME}. You may not copy, resell, rebrand, or redistribute the application without prior written consent from the Owner.
          </p>
        </section>

        <section className="space-y-2 pt-6 border-t border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            02. Acceptance of Terms
          </h2>
          <p>
            By accessing or using Snowy, uploading PDF documents, practicing generated study questions or flashcards, or viewing logged quiz results, you agree to be bound by these Terms and Conditions. If you do not agree with any part of these terms, please discontinue using the application.
          </p>
        </section>

        <section className="space-y-2 pt-6 border-t border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            03. Uploaded PDFs &amp; Study Materials
          </h2>
          <p>
            You retain full ownership of any PDF documents you upload to Snowy. By submitting a PDF, you confirm that you have the right to use and process its contents for personal study purposes. Generated quizzes, flashcards, hints, and explanations are provided strictly for individual educational review.
          </p>
        </section>

        <section className="space-y-2 pt-6 border-t border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            04. Local Storage &amp; Progress Logs
          </h2>
          <p>
            Snowy stores your converted study decks, spaced-repetition intervals, and completed quiz session logs locally in your web browser. Uploaded PDF files are processed in memory solely to generate your study questions and are not permanently stored on external servers by the application. Clearing your browser storage will erase your saved decks and progress dashboard history.
          </p>
        </section>

        <section className="space-y-2 pt-6 border-t border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            05. Acceptable Use
          </h2>
          <p>
            You agree to use Snowy responsibly and only upload valid PDF documents under the 25 MB size limit. You must not attempt to overload the service, bypass file validation checks, upload malicious payloads, or use automated scraping tools against the application endpoints.
          </p>
        </section>

        <section className="space-y-2 pt-6 border-t border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            06. Educational Disclaimer &amp; Limitation of Liability
          </h2>
          <p>
            Questions, hints, short-answer evaluations, and study summaries generated from your PDFs are intended as study aids and are provided &ldquo;as is&rdquo; without warranties of any kind. Always verify critical facts against your original course materials or instructor guidance. To the fullest extent permitted by law, {OWNER_NAME} shall not be liable for any indirect or consequential damages arising from use of the application.
          </p>
        </section>

        <section className="space-y-2 pt-6 border-t border-slate-100 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            07. Updates &amp; Contact
          </h2>
          <p>
            The Owner ({OWNER_NAME}) reserves the right to modify or update Snowy and these Terms and Conditions at any time, with updates reflected by the effective date above. For questions regarding ownership, permissions, or these terms, contact{' '}
            <a
              href={`mailto:${OWNER_EMAIL}`}
              className="font-medium text-sky-700 dark:text-sky-400 hover:underline"
            >
              {OWNER_NAME}
            </a>
            .
          </p>
        </section>
      </article>
    </main>
  );
}
