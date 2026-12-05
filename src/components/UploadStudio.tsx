import { useEffect, useRef, useState } from 'react';
import type { DragEvent, ChangeEvent, FormEvent } from 'react';
import {
  FileText,
  Upload,
  ArrowRight,
  Trash2,
  BookOpen,
  Layers,
  CheckSquare,
  AlertCircle,
  Loader2,
  X,
  Share2,
} from 'lucide-react';
import type { DifficultyLevel, QuestionStyle, StudyDeck } from '../types/study';
import { formatBytes } from '../utils/storage';
import { createSampleLecturePdfFile } from '../utils/samplePdf';
import { ShareModal } from './ShareModal';

interface UploadStudioProps {
  savedDecks: StudyDeck[];
  defaultQuestionCount: number;
  defaultDifficulty: DifficultyLevel;
  isGenerating: boolean;
  generationStatus: string;
  generationError: string | null;
  onGenerateFromPdf: (params: {
    file: File;
    questionCount: number;
    difficulty: DifficultyLevel;
    questionStyle: QuestionStyle;
    focusTopic: string;
  }) => void;
  onOpenDeck: (deck: StudyDeck, mode?: 'quiz' | 'flashcards') => void;
  onDeleteDeck: (deckId: string) => void;
  onOpenProgress: () => void;
  onClearError: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

const QUESTION_COUNTS = [5, 10, 15, 20];

const DIFFICULTIES: Array<{ value: DifficultyLevel; label: string }> = [
  { value: 'foundational', label: 'Foundational' },
  { value: 'exam_ready', label: 'Exam Ready' },
  { value: 'challenge', label: 'Challenge' },
];

const QUESTION_STYLES: Array<{ value: QuestionStyle; label: string }> = [
  { value: 'mixed', label: 'Balanced Mix' },
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'short_answer', label: 'Short Answer' },
];

export function UploadStudio({
  savedDecks,
  defaultQuestionCount,
  defaultDifficulty,
  isGenerating,
  generationStatus,
  generationError,
  onGenerateFromPdf,
  onOpenDeck,
  onDeleteDeck,
  onOpenProgress,
  onClearError,
  fileInputRef,
}: UploadStudioProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [questionCount, setQuestionCount] = useState<number>(defaultQuestionCount);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(defaultDifficulty);
  const [questionStyle, setQuestionStyle] = useState<QuestionStyle>('mixed');
  const [focusTopic, setFocusTopic] = useState('');
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [sharingDeck, setSharingDeck] = useState<StudyDeck | null>(null);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    setQuestionCount(defaultQuestionCount);
  }, [defaultQuestionCount]);

  useEffect(() => {
    setDifficulty(defaultDifficulty);
  }, [defaultDifficulty]);

  const handleFilePicked = (file: File | null) => {
    setLocalValidationError(null);
    onClearError();
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setLocalValidationError('Please select a PDF document (.pdf).');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setLocalValidationError('PDF is larger than 25 MB. Please upload a smaller file.');
      return;
    }
    setSelectedFile(file);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    handleFilePicked(file);
    e.target.value = '';
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    handleFilePicked(file);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setLocalValidationError('Drop a PDF above or browse your computer first.');
      return;
    }
    onGenerateFromPdf({
      file: selectedFile,
      questionCount,
      difficulty,
      questionStyle,
      focusTopic,
    });
  };

  const handleTrySamplePdf = () => {
    const sampleFile = createSampleLecturePdfFile();
    setSelectedFile(sampleFile);
    setLocalValidationError(null);
    onClearError();
    onGenerateFromPdf({
      file: sampleFile,
      questionCount,
      difficulty,
      questionStyle,
      focusTopic,
    });
  };

  const activeError = localValidationError || generationError;

  return (
    <main className="max-w-[1200px] mx-auto px-6 sm:px-8 py-10 lg:py-14 space-y-16">
      {/* Hero + Upload Studio Split */}
      <section
        id="studio-upload"
        className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch"
      >
        <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
          <div className="space-y-4">
            <p className="text-sm font-medium text-sky-700 dark:text-sky-400">
              Active Recall Study Companion
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.1] [text-wrap:balance] max-w-xl">
              Turn any study PDF into practice questions in seconds.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Drop in lecture slides, textbook chapters, or research papers. Snowy reads every page and builds tailored quizzes, flashcards, and guided review notes.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6"
          >
            {/* Dropzone */}
            <div
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
              onClick={() => !isGenerating && fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !isGenerating) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              aria-label="Upload PDF document"
              className={`rounded-lg border-2 border-dashed p-6 sm:p-8 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${
                isDragging
                  ? 'border-sky-600 bg-sky-50/70 dark:bg-sky-950/40'
                  : selectedFile
                    ? 'border-sky-500/60 bg-slate-50 dark:bg-slate-950/60'
                    : 'border-slate-300 dark:border-slate-700 hover:border-sky-500 bg-slate-50/60 dark:bg-slate-950/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleFileInputChange}
                className="sr-only"
                disabled={isGenerating}
              />

              {selectedFile ? (
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-11 h-11 rounded-lg bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center shrink-0 text-sky-700 dark:text-sky-400">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        PDF document · {formatBytes(selectedFile.size)} · Ready to convert
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFile(null);
                      setLocalValidationError(null);
                    }}
                    disabled={isGenerating}
                    aria-label="Remove selected PDF"
                    className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center text-center space-y-2.5">
                  <div className="w-11 h-11 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Drop your PDF here, or click to browse
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Supports lecture slides, textbook chapters, and articles up to 25 MB
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Configuration controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Question Count
                </label>
                <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {QUESTION_COUNTS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setQuestionCount(count)}
                      className={`py-1.5 text-xs font-medium rounded-md tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                        questionCount === count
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
                  Difficulty
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {DIFFICULTIES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setDifficulty(item.value)}
                      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                        difficulty === item.value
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Question Style
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {QUESTION_STYLES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setQuestionStyle(item.value)}
                      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                        questionStyle === item.value
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="focus-topic" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Focus Area (Optional)
                </label>
                <input
                  id="focus-topic"
                  type="text"
                  value={focusTopic}
                  onChange={(e) => setFocusTopic(e.target.value)}
                  disabled={isGenerating}
                  maxLength={160}
                  placeholder="e.g. Chapter 4 mechanisms or formulas"
                  className="w-full h-[36px] px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-transparent"
                />
              </div>
            </div>

            {activeError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-sm text-red-800 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                <span>{activeError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <button
                type="submit"
                disabled={isGenerating}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-600 disabled:bg-sky-400 dark:disabled:bg-sky-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="tabular-nums">{generationStatus || 'Reading PDF & creating questions...'}</span>
                  </>
                ) : (
                  <>
                    <span>Convert PDF to Questions</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isGenerating}
                onClick={handleTrySamplePdf}
                className="text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-600 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Try with sample lecture PDF
              </button>
            </div>
          </form>
        </div>

        {/* Right visual editorial column */}
        <div className="lg:col-span-5 flex flex-col justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="relative h-64 sm:h-72 lg:h-full lg:min-h-[340px] bg-slate-100 dark:bg-slate-800">
            {!imgFailed ? (
              <img
                src="/src/assets/images/snowy_study_desk_1795756964419.jpg"
                alt="Neatly arranged study index cards and printed lecture pages in morning daylight"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-100 to-sky-50 dark:from-slate-900 dark:to-slate-800">
                <BookOpen className="w-10 h-10 text-sky-700 dark:text-sky-400 mb-3" />
                <p className="font-display text-lg font-semibold text-slate-800 dark:text-slate-100">
                  Snowy Study Studio
                </p>
              </div>
            )}
          </div>

          <div className="p-6 sm:p-7 border-t border-slate-200 dark:border-slate-800 space-y-4 bg-white dark:bg-slate-900">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Built for focused exam preparation
            </h2>
            <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
              <div className="flex items-start gap-3">
                <CheckSquare className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
                <p>Multiple choice, true/false, and open short-answer prompts grounded directly in your PDF.</p>
              </div>
              <div className="flex items-start gap-3">
                <Layers className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
                <p>Convert any question set into spaced-repetition flashcards and toggle between question and answer.</p>
              </div>
              <div className="flex items-start gap-3">
                <BookOpen className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
                <p>Track accuracy per PDF, share questions with friends, and export Markdown study sheets.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Saved Study Decks Library */}
      <section id="saved-decks" className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Saved Study Decks
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Decks created from your PDFs stay saved in this browser for instant review.
            </p>
          </div>
          <div className="flex items-center gap-4">
            {savedDecks.length > 0 && (
              <button
                type="button"
                onClick={onOpenProgress}
                className="text-xs font-semibold text-sky-700 dark:text-sky-400 hover:text-sky-800 dark:hover:text-sky-300 hover:underline cursor-pointer whitespace-nowrap"
              >
                View Progress Dashboard
              </button>
            )}
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {savedDecks.length} {savedDecks.length === 1 ? 'deck' : 'decks'}
            </span>
          </div>
        </div>

        {savedDecks.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">No study decks saved yet</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Upload your own PDF above or click &ldquo;Try with sample lecture PDF&rdquo; to generate your first question set.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {savedDecks.map((deck) => (
              <article
                key={deck.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {deck.questions.length} questions · {deck.difficulty.replace('_', ' ')} ·{' '}
                    {new Date(deck.createdAt).toLocaleDateString()}
                  </p>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {deck.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {deck.summary}
                  </p>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate pt-1">
                    {deck.fileName}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenDeck(deck, 'quiz')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Study Quiz</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenDeck(deck, 'flashcards')}
                      className="px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Flashcards
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSharingDeck(deck)}
                      aria-label={`Share ${deck.title}`}
                      className="p-2 text-slate-400 hover:text-sky-700 dark:hover:text-sky-400 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDeck(deck.id)}
                      aria-label={`Delete ${deck.title}`}
                      className="p-2 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {sharingDeck && (
        <ShareModal
          deck={sharingDeck}
          onClose={() => setSharingDeck(null)}
        />
      )}

      {/* Study Modes & How It Works */}
      <section id="study-modes" className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-8">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Three ways to study every PDF
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Switch freely between active testing, spaced-repetition flashcards, and printable reference notes.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-2">
            <p className="text-xs font-mono text-sky-700 dark:text-sky-400">01. Quiz Mode</p>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Guided Question Practice
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Answer multiple-choice, true/false, and written short-answer questions one at a time. Request a subtle hint, share individual questions with friends, and log results to your dashboard.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-mono text-sky-700 dark:text-sky-400">02. Spaced Repetition</p>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Flashcards &amp; Recall Scheduling
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Convert any PDF question set into flashcards, toggle between question and answer, and rate recall (Again, Hard, Good, Easy) so cards return right before you forget them.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-mono text-sky-700 dark:text-sky-400">03. Review Sheet</p>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Clean Answer Key &amp; Export
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Scan every question, answer, and PDF page reference grouped by topic. Print cleanly or export the entire deck to Markdown for your personal notes.
            </p>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="pt-4 border-t border-slate-200 dark:border-slate-800 pb-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              How Snowy processes your documents
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Your PDF is read directly to extract definitions, causal relationships, diagrams described in text, and key claims—never inventing outside facts. Questions and progress stay saved locally in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Choose a PDF
          </button>
        </div>
      </section>
    </main>
  );
}
