import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  onNavigateHome: (sectionId?: string) => void;
  onOpenProgress: () => void;
  onOpenSettings: () => void;
  onStartNewUpload: () => void;
  hasSavedDecks: boolean;
  isProgressActive: boolean;
  isSettingsActive: boolean;
}

export function TopBar({
  onNavigateHome,
  onOpenProgress,
  onOpenSettings,
  onStartNewUpload,
  hasSavedDecks,
  isProgressActive,
  isSettingsActive,
}: TopBarProps) {
  return (
    <header className="no-print sticky top-0 z-30 bg-[#f7f9fc]/92 dark:bg-slate-950/92 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/90">
      <div className="max-w-[1200px] mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onNavigateHome()}
          className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-sm"
        >
          snowy
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
        >
          <button
            type="button"
            onClick={() => onNavigateHome('studio-upload')}
            className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-sm"
          >
            Study Studio
          </button>
          <button
            type="button"
            onClick={() => onNavigateHome('saved-decks')}
            className="hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-sm"
          >
            {hasSavedDecks ? 'Saved Decks' : 'Library'}
          </button>
          <button
            type="button"
            onClick={onOpenProgress}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-sm ${
              isProgressActive
                ? 'text-slate-900 dark:text-white underline underline-offset-4 decoration-sky-600 dark:decoration-sky-400 decoration-2'
                : 'hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600'
            }`}
          >
            Progress
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 rounded-sm ${
              isSettingsActive
                ? 'text-slate-900 dark:text-white underline underline-offset-4 decoration-sky-600 dark:decoration-sky-400 decoration-2'
                : 'hover:text-slate-900 dark:hover:text-white hover:underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600'
            }`}
          >
            Settings
          </button>
        </nav>

        <div className="shrink-0 flex items-center gap-2.5">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={onStartNewUpload}
            className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
          >
            Upload PDF
          </button>
        </div>
      </div>
    </header>
  );
}
