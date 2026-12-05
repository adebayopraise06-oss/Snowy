import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';
const MAX_PDF_BYTES = 25 * 1024 * 1024;

type DifficultyLevel = 'foundational' | 'exam_ready' | 'challenge';
type QuestionStyle = 'mixed' | 'multiple_choice' | 'short_answer';
type QuestionType = 'multiple_choice' | 'true_false' | 'short_answer';

interface RawGeneratedQuestion {
  type?: string;
  topic?: string;
  pageHint?: string;
  question?: string;
  options?: string[];
  correctAnswer?: string;
  explanation?: string;
  flashcardFront?: string;
  flashcardBack?: string;
}

interface RawGeneratedDeck {
  title?: string;
  summary?: string;
  topics?: string[];
  questions?: RawGeneratedQuestion[];
}

const ALLOWED_DIFFICULTIES = new Set<DifficultyLevel>(['foundational', 'exam_ready', 'challenge']);
const ALLOWED_STYLES = new Set<QuestionStyle>(['mixed', 'multiple_choice', 'short_answer']);

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  if (error instanceof Error && error.message.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      message: 'API key is not configured. Add GEMINI_API_KEY in Settings > Secrets to generate study questions.',
    };
  }

  const rawMsg = error instanceof Error ? error.message : String(error);
  const statusMatch = rawMsg.match(/\b(400|403|404|429|500|503)\b/);
  const statusNum = statusMatch ? Number(statusMatch[1]) : 500;

  if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED') || statusNum === 403) {
    return {
      status: 403,
      message: 'Your Gemini API key was rejected. Please verify it in Settings > Secrets.',
    };
  }
  if (rawMsg.includes('RESOURCE_EXHAUSTED') || statusNum === 429) {
    return {
      status: 429,
      message: 'Rate limit reached while processing your PDF. Please wait a moment and try again.',
    };
  }
  if (rawMsg.includes('NOT_FOUND') || statusNum === 404) {
    return {
      status: 502,
      message: 'The AI study model could not be reached right now. Please try again.',
    };
  }

  return {
    status: statusNum >= 400 && statusNum < 600 ? statusNum : 500,
    message: 'Could not process this request right now. Please check your PDF and try again.',
  };
}

function isPdfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 5) return false;
  const headerSlice = buffer.subarray(0, 64).toString('latin1');
  return headerSlice.includes('%PDF-');
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

const STUDY_DECK_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Concise study deck title (3-6 words).',
    },
    summary: {
      type: Type.STRING,
      description: '1-2 sentence overview of the PDF.',
    },
    topics: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 5 concise topic labels.',
    },
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            description: 'One of: multiple_choice, true_false, short_answer',
          },
          topic: {
            type: Type.STRING,
            description: 'Topic label from topics list.',
          },
          pageHint: {
            type: Type.STRING,
            description: 'Brief location hint, e.g. Page 2.',
          },
          question: {
            type: Type.STRING,
            description: 'Clear study question prompt.',
          },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '4 options for multiple_choice, ["True","False"] for true_false, or [] for short_answer.',
          },
          correctAnswer: {
            type: Type.STRING,
            description: 'Exact option string or concise 1-sentence model answer.',
          },
          explanation: {
            type: Type.STRING,
            description: '1 crisp sentence explaining why, grounded in the PDF.',
          },
          flashcardFront: {
            type: Type.STRING,
            description: 'Short active-recall flashcard prompt.',
          },
          flashcardBack: {
            type: Type.STRING,
            description: 'Crisp 1-sentence flashcard takeaway.',
          },
        },
        required: [
          'type',
          'topic',
          'pageHint',
          'question',
          'options',
          'correctAnswer',
          'explanation',
          'flashcardFront',
          'flashcardBack',
        ],
      },
    },
  },
  required: ['title', 'summary', 'topics', 'questions'],
};

function buildGenerationParams(req: Request, file: Express.Multer.File) {
  const rawCount = Number(req.body?.questionCount);
  const questionCount = Number.isFinite(rawCount) ? Math.min(20, Math.max(3, Math.round(rawCount))) : 10;

  const rawDifficulty = String(req.body?.difficulty || 'exam_ready') as DifficultyLevel;
  const difficulty: DifficultyLevel = ALLOWED_DIFFICULTIES.has(rawDifficulty) ? rawDifficulty : 'exam_ready';

  const rawStyle = String(req.body?.questionStyle || 'mixed') as QuestionStyle;
  const questionStyle: QuestionStyle = ALLOWED_STYLES.has(rawStyle) ? rawStyle : 'mixed';

  const focusTopic = sanitizeText(req.body?.focusTopic, 200);
  const originalFileName = sanitizeText(file.originalname || 'study-document.pdf', 140) || 'study-document.pdf';

  const difficultyDescription =
    difficulty === 'foundational'
      ? 'Foundational: core definitions, terms, and direct comprehension.'
      : difficulty === 'challenge'
        ? 'Challenge: synthesis, edge cases, and applying concepts.'
        : 'Exam Ready: conceptual understanding and cause-and-effect.';

  const styleInstruction =
    questionStyle === 'multiple_choice'
      ? 'Generate ONLY multiple_choice questions (4 concise options each).'
      : questionStyle === 'short_answer'
        ? 'Generate ONLY short_answer questions (concise 1-sentence model correctAnswer, options []).'
        : 'Generate roughly 60% multiple_choice (4 options), 20% true_false (["True","False"]), and 20% short_answer ([]).';

  const focusInstruction = focusTopic
    ? `Prioritize: "${focusTopic}". Cover it first, then fill remaining items with core concepts.`
    : 'Cover key concepts evenly across the PDF.';

  const prompt = [
    `Create exactly ${questionCount} concise, high-signal study questions strictly from the attached PDF.`,
    `Difficulty: ${difficultyDescription}`,
    `Format: ${styleInstruction}`,
    `Scope: ${focusInstruction}`,
    'Keep explanations and flashcard backs to 1 crisp sentence so the deck is fast to read.',
  ].join('\n');

  return {
    questionCount,
    difficulty,
    questionStyle,
    originalFileName,
    prompt,
  };
}

function normalizeDeckResponse(
  rawText: string,
  meta: {
    fileSize: number;
    originalFileName: string;
    difficulty: DifficultyLevel;
    questionStyle: QuestionStyle;
  },
) {
  let parsed: RawGeneratedDeck;
  try {
    parsed = JSON.parse(rawText) as RawGeneratedDeck;
  } catch {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Could not parse generated study questions. Please try again.');
    }
    parsed = JSON.parse(jsonMatch[0]) as RawGeneratedDeck;
  }

  const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('No readable study content was found in this PDF. Try a text-based PDF or clearer scan.');
  }

  const deckId = `deck_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const normalizedQuestions = rawQuestions
    .filter((q) => typeof q.question === 'string' && q.question.trim().length > 0)
    .map((q, idx) => {
      let qType: QuestionType = 'multiple_choice';
      if (q.type === 'true_false' || q.type === 'short_answer' || q.type === 'multiple_choice') {
        qType = q.type;
      }

      let options = Array.isArray(q.options)
        ? q.options.map((opt) => String(opt).trim()).filter(Boolean)
        : [];
      let correctAnswer = String(q.correctAnswer || '').trim();

      if (qType === 'true_false') {
        options = ['True', 'False'];
        correctAnswer = correctAnswer.toLowerCase().startsWith('f') ? 'False' : 'True';
      } else if (qType === 'multiple_choice') {
        if (options.length < 2) {
          qType = 'short_answer';
          options = [];
        } else if (!options.includes(correctAnswer)) {
          const fuzzyMatch = options.find((opt) => opt.toLowerCase() === correctAnswer.toLowerCase());
          correctAnswer = fuzzyMatch ?? options[0];
        }
      } else {
        options = [];
      }

      return {
        id: `${deckId}_q${idx + 1}`,
        type: qType,
        topic: sanitizeText(q.topic, 60) || 'Core Concepts',
        pageHint: sanitizeText(q.pageHint, 40) || 'Document',
        question: String(q.question).trim(),
        options,
        correctAnswer: correctAnswer || 'See explanation',
        explanation: String(q.explanation || 'Review the corresponding section in your PDF.').trim(),
        flashcardFront: String(q.flashcardFront || q.question).trim(),
        flashcardBack: String(q.flashcardBack || correctAnswer).trim(),
      };
    });

  const derivedTopics = Array.from(
    new Set(
      [
        ...(Array.isArray(parsed.topics) ? parsed.topics.map((t) => sanitizeText(t, 60)).filter(Boolean) : []),
        ...normalizedQuestions.map((q) => q.topic),
      ].filter(Boolean),
    ),
  ).slice(0, 8);

  return {
    id: deckId,
    title: sanitizeText(parsed.title, 100) || meta.originalFileName.replace(/\.pdf$/i, ''),
    fileName: meta.originalFileName,
    fileSizeBytes: meta.fileSize,
    summary: sanitizeText(parsed.summary, 600) || 'Study questions generated from your uploaded PDF.',
    topics: derivedTopics.length > 0 ? derivedTopics : ['Core Concepts'],
    difficulty: meta.difficulty,
    questionStyle: meta.questionStyle,
    createdAt: new Date().toISOString(),
    questions: normalizedQuestions,
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isPdfMime = file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
    if (isPdfMime || ext === '.pdf') {
      cb(null, true);
    } else {
      cb(new Error('Please upload a valid PDF file (.pdf).'));
    }
  },
});

const handlePdfUploadMiddleware = (req: Request, res: Response, next: NextFunction) => {
  upload.single('pdf')(req, res, (err: unknown) => {
    if (err) {
      const message =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'PDF file is too large. Please upload a PDF under 25 MB.'
          : err instanceof Error
            ? err.message
            : 'Invalid file upload.';
      res.status(400).json({ error: message });
      return;
    }
    next();
  });
};

const app = express();
app.use(express.json({ limit: '1mb' }));

// Fast streaming endpoint with ThinkingLevel.LOW + live NDJSON progress events
app.post('/api/study/generate-stream', handlePdfUploadMiddleware, async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`${JSON.stringify(payload)}\n`);
    }
  };

  try {
    const file = req.file;
    if (!file || !file.buffer) {
      res.status(400);
      sendEvent({ type: 'error', error: 'Please choose a PDF file to convert into study questions.' });
      res.end();
      return;
    }

    if (!isPdfBuffer(file.buffer)) {
      res.status(400);
      sendEvent({ type: 'error', error: 'The uploaded file does not appear to be a valid PDF document.' });
      res.end();
      return;
    }

    const { questionCount, difficulty, questionStyle, originalFileName, prompt } =
      buildGenerationParams(req, file);

    sendEvent({ type: 'status', stage: 'reading', totalCount: questionCount });

    const ai = getGenAIClient();
    const base64Pdf = file.buffer.toString('base64');

    const stream = await ai.models.generateContentStream({
      model: MODEL_NAME,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: base64Pdf,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You convert study PDFs into accurate, concise study questions and flashcards. Return strictly valid JSON matching the requested schema.',
        responseMimeType: 'application/json',
        responseSchema: STUDY_DECK_SCHEMA,
      },
    });

    let accumulated = '';
    let lastReportedCount = -1;

    for await (const chunk of stream) {
      const textPart = chunk.text ?? '';
      if (!textPart) continue;
      accumulated += textPart;

      const matches = accumulated.match(/"flashcardBack"\s*:/g);
      const count = matches ? matches.length : 0;
      if (count !== lastReportedCount) {
        lastReportedCount = count;
        sendEvent({
          type: 'progress',
          generatedCount: Math.min(questionCount, count),
          totalCount: questionCount,
        });
      }
    }

    const rawText = accumulated.trim();
    if (!rawText) {
      sendEvent({ type: 'error', error: 'Snowy received an empty response while reading your PDF. Please try again.' });
      res.end();
      return;
    }

    const deck = normalizeDeckResponse(rawText, {
      fileSize: file.size,
      originalFileName,
      difficulty,
      questionStyle,
    });

    sendEvent({ type: 'complete', deck });
    res.end();
  } catch (error) {
    const mapped = mapGeminiError(error);
    sendEvent({ type: 'error', error: mapped.message });
    res.end();
  }
});

// Fast JSON endpoint with ThinkingLevel.LOW
app.post('/api/study/generate', handlePdfUploadMiddleware, async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file || !file.buffer) {
      res.status(400).json({ error: 'Please choose a PDF file to convert into study questions.' });
      return;
    }

    if (!isPdfBuffer(file.buffer)) {
      res.status(400).json({ error: 'The uploaded file does not appear to be a valid PDF document.' });
      return;
    }

    const { difficulty, questionStyle, originalFileName, prompt } = buildGenerationParams(req, file);

    const ai = getGenAIClient();
    const base64Pdf = file.buffer.toString('base64');

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: base64Pdf,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You convert study PDFs into accurate, concise study questions and flashcards. Return strictly valid JSON matching the requested schema.',
        responseMimeType: 'application/json',
        responseSchema: STUDY_DECK_SCHEMA,
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Snowy received an empty response while reading your PDF. Please try again.' });
      return;
    }

    const deck = normalizeDeckResponse(rawText, {
      fileSize: file.size,
      originalFileName,
      difficulty,
      questionStyle,
    });

    res.json({ deck });
  } catch (error) {
    const mapped = mapGeminiError(error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/study/grade', async (req: Request, res: Response) => {
  try {
    const question = sanitizeText(req.body?.question, 800);
    const expectedAnswer = sanitizeText(req.body?.expectedAnswer, 1000);
    const explanation = sanitizeText(req.body?.explanation, 1000);
    const userAnswer = sanitizeText(req.body?.userAnswer, 1500);

    if (!question || !expectedAnswer || !userAnswer) {
      res.status(400).json({ error: 'Please write an answer before checking.' });
      return;
    }

    const ai = getGenAIClient();
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: [
        'Evaluate the student answer fairly against the expected concept.',
        `Question: ${question}`,
        `Expected answer: ${expectedAnswer}`,
        `Reference explanation: ${explanation}`,
        `Student answer: ${userAnswer}`,
        '',
        'Return JSON with isCorrect (true if core idea is accurate), score (0-100 integer), and feedback (1-2 supportive sentences).',
      ].join('\n'),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isCorrect: { type: Type.BOOLEAN },
            score: { type: Type.INTEGER },
            feedback: { type: Type.STRING },
          },
          required: ['isCorrect', 'score', 'feedback'],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as { isCorrect?: boolean; score?: number; feedback?: string };
    const score = typeof parsed.score === 'number' ? Math.min(100, Math.max(0, Math.round(parsed.score))) : 0;

    res.json({
      isCorrect: Boolean(parsed.isCorrect),
      score,
      feedback: sanitizeText(parsed.feedback, 500) || 'Compare your response with the model answer below.',
    });
  } catch (error) {
    const mapped = mapGeminiError(error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/study/hint', async (req: Request, res: Response) => {
  try {
    const question = sanitizeText(req.body?.question, 800);
    const correctAnswer = sanitizeText(req.body?.correctAnswer, 600);
    const topic = sanitizeText(req.body?.topic, 100);

    if (!question || !correctAnswer) {
      res.status(400).json({ error: 'Question details are required for a hint.' });
      return;
    }

    const ai = getGenAIClient();
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: [
        `Give a short 1-sentence Socratic hint without revealing the answer directly.`,
        `Topic: ${topic}`,
        `Question: ${question}`,
        `Answer (do NOT reveal): ${correctAnswer}`,
      ].join('\n'),
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const hint = sanitizeText(response.text, 300) || 'Focus on the core mechanism described in this section.';
    res.json({ hint });
  } catch (error) {
    const mapped = mapGeminiError(error);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ---------------------------------------------------------------------------
// Daily Flashcard Limit, OPay Nigeria Payouts & Owner PIN
// ---------------------------------------------------------------------------

const FREE_DAILY_FLASHCARD_LIMIT = 10;
const DEFAULT_OPAY_BANK_NAME = 'OPay (Nigeria)';
const DEFAULT_OPAY_BANK_CODE = '999992';
const DEFAULT_OPAY_ACCOUNT_NUMBER = '8029623112';
const DEFAULT_OPAY_ACCOUNT_NAME = 'temitayo';
const DEFAULT_UNLIMITED_PRICE_NGN = 2500;
const OWNER_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

interface PayoutConfig {
  accountNumber: string;
  accountName: string;
  bankCode: string;
  bankName: string;
  priceNgn: number;
  paymentPlatformUrl: string;
  updatedAt: string;
}

interface PaymentSubmission {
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

interface BillingStore {
  signingSecret: string;
  ownerPinHash: string;
  unlockCodeHash: string;
  payout: PayoutConfig;
  dailyUsage: Record<string, Record<string, number>>;
  unlimitedClientIds: string[];
  payments: PaymentSubmission[];
}

const DATA_DIR = path.resolve(__dirname, '.data');
const BILLING_STORE_PATH = path.join(DATA_DIR, 'billing-store.json');

function getTodayUtcKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function sanitizeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.startsWith('169.254.')
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function createDefaultStore(): BillingStore {
  return {
    signingSecret: crypto.randomBytes(32).toString('hex'),
    ownerPinHash: '',
    unlockCodeHash: '',
    payout: {
      accountNumber: DEFAULT_OPAY_ACCOUNT_NUMBER,
      accountName: DEFAULT_OPAY_ACCOUNT_NAME,
      bankCode: DEFAULT_OPAY_BANK_CODE,
      bankName: DEFAULT_OPAY_BANK_NAME,
      priceNgn: DEFAULT_UNLIMITED_PRICE_NGN,
      paymentPlatformUrl: '',
      updatedAt: new Date().toISOString(),
    },
    dailyUsage: {},
    unlimitedClientIds: [],
    payments: [],
  };
}

function loadBillingStore(): BillingStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(BILLING_STORE_PATH)) {
      const fresh = createDefaultStore();
      fs.writeFileSync(BILLING_STORE_PATH, JSON.stringify(fresh, null, 2), 'utf8');
      return fresh;
    }
    const raw = fs.readFileSync(BILLING_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<BillingStore>;
    const defaults = createDefaultStore();
    const safeStoredUrl = sanitizeHttpsUrl(parsed.payout?.paymentPlatformUrl) || '';
    return {
      signingSecret:
        typeof parsed.signingSecret === 'string' && parsed.signingSecret.length >= 32
          ? parsed.signingSecret
          : defaults.signingSecret,
      ownerPinHash: typeof parsed.ownerPinHash === 'string' ? parsed.ownerPinHash : '',
      unlockCodeHash: typeof parsed.unlockCodeHash === 'string' ? parsed.unlockCodeHash : '',
      payout: {
        accountNumber: parsed.payout?.accountNumber || defaults.payout.accountNumber,
        accountName: parsed.payout?.accountName || defaults.payout.accountName,
        bankCode: DEFAULT_OPAY_BANK_CODE,
        bankName: DEFAULT_OPAY_BANK_NAME,
        priceNgn:
          typeof parsed.payout?.priceNgn === 'number' && parsed.payout.priceNgn >= 100
            ? Math.round(parsed.payout.priceNgn)
            : defaults.payout.priceNgn,
        paymentPlatformUrl: safeStoredUrl,
        updatedAt: parsed.payout?.updatedAt || defaults.payout.updatedAt,
      },
      dailyUsage: parsed.dailyUsage && typeof parsed.dailyUsage === 'object' ? parsed.dailyUsage : {},
      unlimitedClientIds: Array.isArray(parsed.unlimitedClientIds) ? parsed.unlimitedClientIds : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
    };
  } catch {
    return createDefaultStore();
  }
}

function saveBillingStore(store: BillingStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const today = getTodayUtcKey();
  const prunedUsage: Record<string, Record<string, number>> = {};
  if (store.dailyUsage[today]) {
    prunedUsage[today] = store.dailyUsage[today];
  }
  store.dailyUsage = prunedUsage;
  fs.writeFileSync(BILLING_STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

function getEffectivePayout(store: BillingStore): PayoutConfig {
  const envAccount = process.env.OPAY_ACCOUNT_NUMBER?.trim() || '';
  const envPaymentUrl = sanitizeHttpsUrl(process.env.PAYMENT_PLATFORM_URL) || '';
  const envPriceRaw = Number(process.env.UNLIMITED_PRICE_NGN);
  const envPrice =
    Number.isFinite(envPriceRaw) && envPriceRaw >= 100 && envPriceRaw <= 1000000
      ? Math.round(envPriceRaw)
      : null;

  return {
    accountNumber: /^\d{10}$/.test(envAccount) ? envAccount : store.payout.accountNumber,
    accountName: store.payout.accountName || DEFAULT_OPAY_ACCOUNT_NAME,
    bankCode: DEFAULT_OPAY_BANK_CODE,
    bankName: DEFAULT_OPAY_BANK_NAME,
    priceNgn: store.payout.priceNgn || envPrice || DEFAULT_UNLIMITED_PRICE_NGN,
    paymentPlatformUrl: envPaymentUrl || store.payout.paymentPlatformUrl,
    updatedAt: store.payout.updatedAt,
  };
}

function getSigningKey(store: BillingStore): string {
  return process.env.SESSION_SIGNING_SECRET?.trim() || store.signingSecret;
}

function signTokenPayload(payload: Record<string, unknown>, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyTokenPayload<T extends Record<string, unknown>>(token: string, secret: string): T | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function hashPinScrypt(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPinScrypt(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(pin, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getClientIdFromRequest(req: Request): string {
  const raw = req.header('x-snowy-client-id')?.trim() || '';
  if (/^[a-zA-Z0-9_-]{8,80}$/.test(raw)) {
    return raw;
  }
  return 'snw_default_client';
}

function createEntitlementToken(store: BillingStore, clientId: string, paymentId: string): string {
  return signTokenPayload(
    {
      typ: 'unlimited',
      clientId,
      paymentId,
      iat: Date.now(),
    },
    getSigningKey(store),
  );
}

function resolveClientUnlimited(
  req: Request,
  store: BillingStore,
  clientId: string,
): { isUnlimited: boolean; entitlementToken?: string } {
  if (store.unlimitedClientIds.includes(clientId)) {
    const matchedPayment = store.payments.find(
      (p) => p.clientId === clientId && p.status === 'verified',
    );
    return {
      isUnlimited: true,
      entitlementToken: createEntitlementToken(store, clientId, matchedPayment?.id || 'verified'),
    };
  }

  const headerToken = req.header('x-snowy-entitlement')?.trim() || '';
  if (headerToken) {
    const parsed = verifyTokenPayload<{ typ?: string; clientId?: string }>(
      headerToken,
      getSigningKey(store),
    );
    if (parsed?.typ === 'unlimited') {
      return { isUnlimited: true };
    }
  }

  const headerPaymentId = req.header('x-snowy-payment-id')?.trim() || '';
  if (headerPaymentId) {
    const payment = store.payments.find(
      (p) =>
        p.id === headerPaymentId &&
        p.status === 'verified' &&
        (p.method === 'paystack' || Boolean(p.codeRedeemedAt)),
    );
    if (payment) {
      return {
        isUnlimited: true,
        entitlementToken: createEntitlementToken(store, clientId, payment.id),
      };
    }
  }

  return { isUnlimited: false };
}

const FAILED_ATTEMPTS_MAP = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(bucketKey: string, maxAttempts = 12, windowMs = 10 * 60 * 1000): boolean {
  const now = Date.now();
  const existing = FAILED_ATTEMPTS_MAP.get(bucketKey);
  if (!existing || existing.resetAt < now) {
    return true;
  }
  return existing.count < maxAttempts;
}

function recordFailedAttempt(bucketKey: string, windowMs = 10 * 60 * 1000): void {
  const now = Date.now();
  const existing = FAILED_ATTEMPTS_MAP.get(bucketKey);
  if (!existing || existing.resetAt < now) {
    FAILED_ATTEMPTS_MAP.set(bucketKey, { count: 1, resetAt: now + windowMs });
  } else {
    existing.count += 1;
  }
}

function clearFailedAttempts(bucketKey: string): void {
  FAILED_ATTEMPTS_MAP.delete(bucketKey);
}

function requireOwnerAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.header('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Owner PIN authentication required.' });
    return;
  }

  const store = loadBillingStore();
  const payload = verifyTokenPayload<{ typ?: string; exp?: number }>(token, getSigningKey(store));
  if (!payload || payload.typ !== 'owner' || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
    res.status(401).json({ error: 'Owner session expired. Please enter your PIN again.' });
    return;
  }

  next();
}

app.get('/api/billing/status', (req: Request, res: Response) => {
  const store = loadBillingStore();
  const clientId = getClientIdFromRequest(req);
  const today = getTodayUtcKey();
  const usedToday = store.dailyUsage[today]?.[clientId] ?? 0;
  const effectivePayout = getEffectivePayout(store);
  const { isUnlimited, entitlementToken } = resolveClientUnlimited(req, store, clientId);
  const remainingToday = isUnlimited ? null : Math.max(0, FREE_DAILY_FLASHCARD_LIMIT - usedToday);

  res.json({
    dailyLimit: FREE_DAILY_FLASHCARD_LIMIT,
    usedToday,
    remainingToday,
    isUnlimited,
    entitlementToken,
    priceNgn: effectivePayout.priceNgn,
    paystackEnabled: Boolean(process.env.PAYSTACK_SECRET_KEY?.trim()),
    payoutConfigured: /^\d{10}$/.test(effectivePayout.accountNumber),
    paymentPlatformUrl: effectivePayout.paymentPlatformUrl,
    opayAccount: {
      bankName: effectivePayout.bankName,
      bankCode: effectivePayout.bankCode,
      accountNumber: effectivePayout.accountNumber,
      accountName: effectivePayout.accountName,
    },
  });
});

app.post('/api/billing/flashcards/consume', (req: Request, res: Response) => {
  const store = loadBillingStore();
  const clientId = getClientIdFromRequest(req);
  const today = getTodayUtcKey();
  const usedToday = store.dailyUsage[today]?.[clientId] ?? 0;
  const { isUnlimited } = resolveClientUnlimited(req, store, clientId);

  if (isUnlimited) {
    res.json({
      allowed: true,
      isUnlimited: true,
      dailyLimit: FREE_DAILY_FLASHCARD_LIMIT,
      usedToday,
      remainingToday: null,
    });
    return;
  }

  if (usedToday >= FREE_DAILY_FLASHCARD_LIMIT) {
    res.status(402).json({
      allowed: false,
      limitReached: true,
      isUnlimited: false,
      dailyLimit: FREE_DAILY_FLASHCARD_LIMIT,
      usedToday,
      remainingToday: 0,
      error: `Daily free limit of ${FREE_DAILY_FLASHCARD_LIMIT} flashcards reached. Upgrade via OPay to unlock unlimited flashcards.`,
    });
    return;
  }

  const nextUsed = usedToday + 1;
  if (!store.dailyUsage[today]) {
    store.dailyUsage[today] = {};
  }
  store.dailyUsage[today][clientId] = nextUsed;
  saveBillingStore(store);

  res.json({
    allowed: true,
    isUnlimited: false,
    dailyLimit: FREE_DAILY_FLASHCARD_LIMIT,
    usedToday: nextUsed,
    remainingToday: Math.max(0, FREE_DAILY_FLASHCARD_LIMIT - nextUsed),
  });
});

app.post('/api/billing/transfer/submit', (req: Request, res: Response) => {
  const senderName = sanitizeText(req.body?.senderName, 100);
  const transferRef = sanitizeText(req.body?.transferRef, 100);
  const payerEmail = sanitizeText(req.body?.payerEmail, 140);

  if (senderName.length < 2) {
    res.status(400).json({ error: 'Please enter the sender name used for your OPay transfer.' });
    return;
  }
  if (transferRef.length < 3) {
    res.status(400).json({ error: 'Please enter your OPay transfer reference or session ID.' });
    return;
  }
  if (payerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
    return;
  }

  const store = loadBillingStore();
  const clientId = getClientIdFromRequest(req);
  const effectivePayout = getEffectivePayout(store);

  const paymentId = `OPAY_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const newPayment: PaymentSubmission = {
    id: paymentId,
    method: 'opay_transfer',
    status: 'pending',
    amountNgn: effectivePayout.priceNgn,
    clientId,
    payerEmail,
    senderName,
    transferRef,
    createdAt: new Date().toISOString(),
  };

  store.payments = [newPayment, ...store.payments].slice(0, 200);
  saveBillingStore(store);

  res.json({
    paymentId,
    status: 'pending',
    amountNgn: effectivePayout.priceNgn,
  });
});

app.get('/api/billing/transfer/status', (req: Request, res: Response) => {
  const paymentId = sanitizeText(req.query.paymentId, 80);
  if (!paymentId) {
    res.status(400).json({ error: 'Payment reference ID is required.' });
    return;
  }

  const store = loadBillingStore();
  const clientId = getClientIdFromRequest(req);
  const payment = store.payments.find((p) => p.id === paymentId);
  if (!payment) {
    res.status(404).json({ error: 'No transfer submission found for that reference.' });
    return;
  }

  const isOwnerOfSubmission = payment.clientId === clientId;
  const entitlementToken =
    payment.status === 'verified' && Boolean(payment.codeRedeemedAt) && isOwnerOfSubmission
      ? createEntitlementToken(store, payment.clientId, payment.id)
      : undefined;

  res.json({
    paymentId: payment.id,
    status: payment.status,
    claimCode:
      payment.status === 'verified' && isOwnerOfSubmission ? payment.claimCode : undefined,
    redeemed: Boolean(payment.codeRedeemedAt),
    entitlementToken,
  });
});

app.post('/api/billing/unlock-code', (req: Request, res: Response) => {
  const clientId = getClientIdFromRequest(req);
  const rateKey = `unlock:${req.ip || 'unknown'}:${clientId}`;
  if (!checkRateLimit(rateKey, 12, 10 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many code attempts. Please wait a few minutes and try again.' });
    return;
  }

  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (rawCode.length < 4 || rawCode.length > 100) {
    res.status(400).json({ error: 'Please enter a valid unlock code.' });
    return;
  }

  const store = loadBillingStore();
  const envUnlockCode = process.env.UNLIMITED_UNLOCK_CODE?.trim() || '';

  let matchedPayment: PaymentSubmission | undefined;
  let valid = false;

  if (envUnlockCode && constantTimeCompareStrings(rawCode, envUnlockCode)) {
    valid = true;
  } else if (store.unlockCodeHash && verifyPinScrypt(rawCode, store.unlockCodeHash)) {
    valid = true;
  } else {
    matchedPayment = store.payments.find(
      (p) =>
        p.status === 'verified' &&
        !p.codeRedeemedAt &&
        typeof p.claimCode === 'string' &&
        constantTimeCompareStrings(rawCode.toUpperCase(), p.claimCode.toUpperCase()),
    );
    if (matchedPayment) {
      valid = true;
    }
  }

  if (!valid) {
    recordFailedAttempt(rateKey);
    res.status(401).json({ error: 'Invalid or unverified unlock code. Please check your code and try again.' });
    return;
  }

  clearFailedAttempts(rateKey);
  if (matchedPayment) {
    matchedPayment.codeRedeemedAt = new Date().toISOString();
    if (matchedPayment.clientId && !store.unlimitedClientIds.includes(matchedPayment.clientId)) {
      store.unlimitedClientIds.push(matchedPayment.clientId);
    }
  }
  if (!store.unlimitedClientIds.includes(clientId)) {
    store.unlimitedClientIds.push(clientId);
  }
  saveBillingStore(store);

  const paymentId = matchedPayment?.id || 'code_unlocked';
  const entitlementToken = createEntitlementToken(store, clientId, paymentId);
  res.json({
    unlocked: true,
    paymentId,
    entitlementToken,
  });
});

app.post('/api/billing/paystack/initialize', async (req: Request, res: Response) => {
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim() || '';
  if (!paystackSecret) {
    res.status(503).json({
      error: 'Paystack checkout is not configured yet. Please use OPay Transfer or add PAYSTACK_SECRET_KEY in Secrets.',
    });
    return;
  }

  const email = sanitizeText(req.body?.email, 140);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address for Paystack.' });
    return;
  }

  const store = loadBillingStore();
  const clientId = getClientIdFromRequest(req);
  const effectivePayout = getEffectivePayout(store);
  const reference = `SNW_OPAY_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const paymentId = `PAY_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const origin = req.header('origin');
  const callbackUrl =
    origin && /^https?:\/\//i.test(origin)
      ? `${origin.replace(/\/$/, '')}/?paystack_ref=${encodeURIComponent(reference)}`
      : undefined;

  const initBody: Record<string, unknown> = {
    email,
    amount: effectivePayout.priceNgn * 100,
    currency: 'NGN',
    reference,
    metadata: {
      clientId,
      paymentId,
      opayAccountNumber: effectivePayout.accountNumber,
    },
  };
  if (callbackUrl) {
    initBody.callback_url = callbackUrl;
  }

  try {
    const psRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${paystackSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(initBody),
    });

    const psData = (await psRes.json()) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string; reference?: string };
    };

    if (!psRes.ok || !psData.status || !psData.data?.authorization_url) {
      res.status(502).json({
        error: psData.message || 'Paystack could not initialize checkout right now.',
      });
      return;
    }

    const newPayment: PaymentSubmission = {
      id: paymentId,
      method: 'paystack',
      status: 'pending',
      amountNgn: effectivePayout.priceNgn,
      clientId,
      payerEmail: email,
      senderName: email,
      transferRef: reference,
      paystackReference: psData.data.reference || reference,
      createdAt: new Date().toISOString(),
    };

    store.payments = [newPayment, ...store.payments].slice(0, 200);
    saveBillingStore(store);

    res.json({
      paymentId,
      reference: newPayment.paystackReference,
      authorizationUrl: psData.data.authorization_url,
      amountNgn: effectivePayout.priceNgn,
    });
  } catch {
    res.status(502).json({ error: 'Could not reach Paystack right now. Please try OPay Transfer.' });
  }
});

app.post('/api/billing/paystack/verify', async (req: Request, res: Response) => {
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim() || '';
  if (!paystackSecret) {
    res.status(503).json({ error: 'Paystack verification is not configured on this server.' });
    return;
  }

  const reference = sanitizeText(req.body?.reference, 120);
  if (!reference || !/^[a-zA-Z0-9_-]{4,120}$/.test(reference)) {
    res.status(400).json({ error: 'Invalid Paystack transaction reference.' });
    return;
  }

  const store = loadBillingStore();
  const clientId = getClientIdFromRequest(req);
  const effectivePayout = getEffectivePayout(store);

  try {
    const psRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${paystackSecret}`,
        },
      },
    );
    const psData = (await psRes.json()) as {
      status?: boolean;
      message?: string;
      data?: {
        status?: string;
        amount?: number;
        currency?: string;
        customer?: { email?: string };
      };
    };

    if (!psRes.ok || !psData.status || psData.data?.status !== 'success') {
      res.status(400).json({
        error: psData.message || 'This Paystack payment has not completed yet.',
      });
      return;
    }

    const expectedKobo = effectivePayout.priceNgn * 100;
    if (
      typeof psData.data.amount !== 'number' ||
      psData.data.amount < expectedKobo ||
      (psData.data.currency && psData.data.currency.toUpperCase() !== 'NGN')
    ) {
      res.status(400).json({ error: 'Paid amount or currency did not match the Unlimited Pass.' });
      return;
    }

    let payment = store.payments.find(
      (p) => p.paystackReference === reference || p.transferRef === reference,
    );
    const nowIso = new Date().toISOString();

    if (payment) {
      payment.status = 'verified';
      payment.verifiedAt = nowIso;
    } else {
      const createdPayment: PaymentSubmission = {
        id: `PAY_${Date.now().toString(36).toUpperCase()}`,
        method: 'paystack',
        status: 'verified',
        amountNgn: effectivePayout.priceNgn,
        clientId,
        payerEmail: psData.data.customer?.email || '',
        senderName: psData.data.customer?.email || 'Paystack Customer',
        transferRef: reference,
        paystackReference: reference,
        createdAt: nowIso,
        verifiedAt: nowIso,
      };
      payment = createdPayment;
      store.payments = [createdPayment, ...store.payments].slice(0, 200);
    }

    if (!store.unlimitedClientIds.includes(payment.clientId)) {
      store.unlimitedClientIds.push(payment.clientId);
    }
    if (!store.unlimitedClientIds.includes(clientId)) {
      store.unlimitedClientIds.push(clientId);
    }
    saveBillingStore(store);

    const entitlementToken = createEntitlementToken(store, clientId, payment.id);
    res.json({
      verified: true,
      paymentId: payment.id,
      entitlementToken,
    });
  } catch {
    res.status(502).json({ error: 'Could not verify Paystack transaction right now.' });
  }
});

app.get('/api/billing/owner/auth-state', (_req: Request, res: Response) => {
  const store = loadBillingStore();
  const envLocked = Boolean(process.env.OWNER_PIN?.trim());
  const needsSetup = !envLocked && !store.ownerPinHash;
  const envLockedUnlockCode = Boolean(process.env.UNLIMITED_UNLOCK_CODE?.trim());
  const unlockCodeConfigured = envLockedUnlockCode || Boolean(store.unlockCodeHash);
  res.json({
    needsSetup,
    envLocked,
    unlockCodeConfigured,
    envLockedUnlockCode,
  });
});

app.post('/api/billing/owner/claim', (req: Request, res: Response) => {
  const envPasscode = process.env.OWNER_PIN?.trim() || '';
  const store = loadBillingStore();

  if (envPasscode || store.ownerPinHash) {
    res.status(409).json({
      error: 'Owner PIN is already configured. Please enter your existing PIN to unlock.',
    });
    return;
  }

  const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (rawPin.length < 4 || rawPin.length > 100) {
    res.status(400).json({ error: 'Owner PIN or passcode must be 4 to 100 characters long.' });
    return;
  }

  store.ownerPinHash = hashPinScrypt(rawPin);
  saveBillingStore(store);

  const token = signTokenPayload(
    { typ: 'owner', iat: Date.now(), exp: Date.now() + OWNER_TOKEN_TTL_MS },
    getSigningKey(store),
  );
  res.json({ token });
});

app.post('/api/billing/owner/login', (req: Request, res: Response) => {
  const clientId = getClientIdFromRequest(req);
  const rateKey = `owner-login:${req.ip || 'unknown'}:${clientId}`;
  if (!checkRateLimit(rateKey, 10, 10 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many PIN attempts. Please wait a few minutes and try again.' });
    return;
  }

  const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (!rawPin) {
    res.status(400).json({ error: 'Please enter your Owner PIN or passcode.' });
    return;
  }

  const store = loadBillingStore();
  const envPasscode = process.env.OWNER_PIN?.trim() || '';

  let valid = false;
  if (envPasscode) {
    valid = constantTimeCompareStrings(rawPin, envPasscode);
  } else if (store.ownerPinHash) {
    valid = verifyPinScrypt(rawPin, store.ownerPinHash);
  } else {
    res.status(409).json({ error: 'No Owner PIN has been created yet. Make your PIN first.' });
    return;
  }

  if (!valid) {
    recordFailedAttempt(rateKey);
    res.status(401).json({ error: 'Incorrect Owner PIN.' });
    return;
  }

  clearFailedAttempts(rateKey);
  const token = signTokenPayload(
    { typ: 'owner', iat: Date.now(), exp: Date.now() + OWNER_TOKEN_TTL_MS },
    getSigningKey(store),
  );
  res.json({ token });
});

app.post('/api/billing/owner/change-pin', requireOwnerAuth, (req: Request, res: Response) => {
  if (process.env.OWNER_PIN?.trim()) {
    res.status(409).json({
      error: 'Owner PIN is locked to OWNER_PIN in Secrets. Update or remove it in Settings → Secrets.',
    });
    return;
  }

  const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';
  if (newPin.length < 4 || newPin.length > 100) {
    res.status(400).json({ error: 'New Owner PIN or passcode must be 4 to 100 characters long.' });
    return;
  }

  const store = loadBillingStore();
  store.ownerPinHash = hashPinScrypt(newPin);
  saveBillingStore(store);

  res.json({ updated: true });
});

app.get('/api/billing/owner/dashboard', requireOwnerAuth, (_req: Request, res: Response) => {
  const store = loadBillingStore();
  const effectivePayout = getEffectivePayout(store);
  const envLockedAccount = Boolean(process.env.OPAY_ACCOUNT_NUMBER?.trim());
  const envLockedUnlockCode = Boolean(process.env.UNLIMITED_UNLOCK_CODE?.trim());
  const unlockCodeConfigured = envLockedUnlockCode || Boolean(store.unlockCodeHash);

  res.json({
    payout: effectivePayout,
    payoutConfigured: /^\d{10}$/.test(effectivePayout.accountNumber),
    paystackEnabled: Boolean(process.env.PAYSTACK_SECRET_KEY?.trim()),
    envLockedAccount,
    envLockedUnlockCode,
    unlockCodeConfigured,
    payments: store.payments,
  });
});

app.post('/api/billing/owner/unlock-code', requireOwnerAuth, (req: Request, res: Response) => {
  if (process.env.UNLIMITED_UNLOCK_CODE?.trim()) {
    res.status(409).json({
      error: 'Unlock code is locked by UNLIMITED_UNLOCK_CODE in Secrets. Update it in Settings → Secrets.',
    });
    return;
  }

  const rawCode = typeof req.body?.unlockCode === 'string' ? req.body.unlockCode.trim() : '';
  if (rawCode.length < 4 || rawCode.length > 100) {
    res.status(400).json({ error: 'Unlock code must be at least 4 characters long.' });
    return;
  }

  const store = loadBillingStore();
  store.unlockCodeHash = hashPinScrypt(rawCode);
  saveBillingStore(store);

  res.json({ updated: true, unlockCodeConfigured: true });
});

app.post('/api/billing/owner/check-password', requireOwnerAuth, (req: Request, res: Response) => {
  const clientId = getClientIdFromRequest(req);
  const rateKey = `owner-check:${req.ip || 'unknown'}:${clientId}`;
  if (!checkRateLimit(rateKey, 15, 10 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many check attempts. Please wait a few minutes and try again.' });
    return;
  }

  const candidate = typeof req.body?.candidate === 'string' ? req.body.candidate.trim() : '';
  if (!candidate || candidate.length > 100) {
    res.status(400).json({ error: 'Please enter a password, PIN, or unlock code (1–100 characters).' });
    return;
  }

  const store = loadBillingStore();
  const matches: Array<{ id: string; label: string; detail: string }> = [];

  const envPasscode = process.env.OWNER_PIN?.trim() || '';
  if (envPasscode) {
    if (constantTimeCompareStrings(candidate, envPasscode)) {
      matches.push({
        id: 'owner_pin',
        label: 'Owner PIN / Passcode',
        detail: 'Matches OWNER_PIN in AI Studio Secrets.',
      });
    }
  } else if (store.ownerPinHash && verifyPinScrypt(candidate, store.ownerPinHash)) {
    matches.push({
      id: 'owner_pin',
      label: 'Owner PIN / Passcode',
      detail: 'Matches your saved in-app Owner PIN.',
    });
  }

  const envUnlockCode = process.env.UNLIMITED_UNLOCK_CODE?.trim() || '';
  if (envUnlockCode) {
    if (constantTimeCompareStrings(candidate, envUnlockCode)) {
      matches.push({
        id: 'unlock_code',
        label: 'Unlimited Cards Unlock Code',
        detail: 'Matches UNLIMITED_UNLOCK_CODE in AI Studio Secrets.',
      });
    }
  } else if (store.unlockCodeHash && verifyPinScrypt(candidate, store.unlockCodeHash)) {
    matches.push({
      id: 'unlock_code',
      label: 'Unlimited Cards Unlock Code',
      detail: 'Matches your saved in-app Unlimited Unlock Code.',
    });
  }

  const matchedClaim = store.payments.find(
    (p) =>
      p.status === 'verified' &&
      typeof p.claimCode === 'string' &&
      constantTimeCompareStrings(candidate.toUpperCase(), p.claimCode.toUpperCase()),
  );
  if (matchedClaim) {
    matches.push({
      id: 'claim_code',
      label: 'Verified Transfer Claim Code',
      detail: matchedClaim.codeRedeemedAt
        ? `Matches transfer ${matchedClaim.id} (${matchedClaim.senderName}) — already redeemed.`
        : `Matches transfer ${matchedClaim.id} (${matchedClaim.senderName}) — ready to redeem.`,
    });
  }

  if (matches.length === 0) {
    recordFailedAttempt(rateKey);
  } else {
    clearFailedAttempts(rateKey);
  }

  res.json({
    matched: matches.length > 0,
    matches,
  });
});

app.post('/api/billing/owner/payout-config', requireOwnerAuth, async (req: Request, res: Response) => {
  if (process.env.OPAY_ACCOUNT_NUMBER?.trim()) {
    res.status(409).json({
      error: 'OPay account number is locked by OPAY_ACCOUNT_NUMBER in Secrets.',
    });
    return;
  }

  const accountNumber = sanitizeText(req.body?.accountNumber, 20).replace(/\s+/g, '');
  let accountName = sanitizeText(req.body?.accountName, 100);
  const rawPrice = Number(req.body?.priceNgn);
  const verifyWithPaystack = Boolean(req.body?.verifyWithPaystack);
  const rawPaymentPlatformUrl =
    typeof req.body?.paymentPlatformUrl === 'string' ? req.body.paymentPlatformUrl.trim() : '';

  if (!/^\d{10}$/.test(accountNumber)) {
    res.status(400).json({ error: 'OPay account number must be 10 digits (e.g. 8029623112).' });
    return;
  }
  if (accountName.length < 2) {
    res.status(400).json({ error: 'Please enter the OPay account holder name.' });
    return;
  }
  if (!Number.isFinite(rawPrice) || rawPrice < 100 || rawPrice > 1000000) {
    res.status(400).json({ error: 'Unlimited Pass price must be between ₦100 and ₦1,000,000.' });
    return;
  }

  let validatedPaymentUrl = '';
  if (rawPaymentPlatformUrl) {
    const parsedUrl = sanitizeHttpsUrl(rawPaymentPlatformUrl);
    if (!parsedUrl) {
      res.status(400).json({
        error: 'Payment platform link must be a valid public https:// URL (e.g. Paystack, Flutterwave, Selar, or OPay link).',
      });
      return;
    }
    validatedPaymentUrl = parsedUrl;
  }

  let paystackVerifiedName: string | undefined;
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY?.trim() || '';
  if (verifyWithPaystack && paystackSecret) {
    try {
      const resolveRes = await fetch(
        `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${DEFAULT_OPAY_BANK_CODE}`,
        {
          headers: {
            Authorization: `Bearer ${paystackSecret}`,
          },
        },
      );
      const resolveData = (await resolveRes.json()) as {
        status?: boolean;
        message?: string;
        data?: { account_name?: string };
      };
      if (!resolveRes.ok || !resolveData.status || !resolveData.data?.account_name) {
        res.status(400).json({
          error: resolveData.message || 'Could not resolve this 10-digit OPay account with Paystack.',
        });
        return;
      }
      paystackVerifiedName = resolveData.data.account_name;
      accountName = paystackVerifiedName;
    } catch {
      res.status(502).json({ error: 'Could not reach Paystack account verification right now.' });
      return;
    }
  }

  const store = loadBillingStore();
  store.payout = {
    accountNumber,
    accountName,
    bankCode: DEFAULT_OPAY_BANK_CODE,
    bankName: DEFAULT_OPAY_BANK_NAME,
    priceNgn: Math.round(rawPrice),
    paymentPlatformUrl: validatedPaymentUrl,
    updatedAt: new Date().toISOString(),
  };
  saveBillingStore(store);

  res.json({
    payout: getEffectivePayout(store),
    paystackVerifiedName,
  });
});

app.post('/api/billing/owner/approve-payment', requireOwnerAuth, (req: Request, res: Response) => {
  const paymentId = sanitizeText(req.body?.paymentId, 80);
  const action = req.body?.action === 'reject' ? 'reject' : req.body?.action === 'approve' ? 'approve' : null;

  if (!paymentId || !action) {
    res.status(400).json({ error: 'Valid paymentId and action (approve or reject) are required.' });
    return;
  }

  const store = loadBillingStore();
  const payment = store.payments.find((p) => p.id === paymentId);
  if (!payment) {
    res.status(404).json({ error: 'Payment record not found.' });
    return;
  }

  payment.status = action === 'approve' ? 'verified' : 'rejected';
  payment.verifiedAt = new Date().toISOString();

  if (action === 'approve' && !payment.claimCode) {
    payment.claimCode = `SNW-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }

  saveBillingStore(store);
  res.json({ payment });
});

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  return {
    dosTime: (hours << 11) | (minutes << 5) | seconds,
    dosDate: ((year - 1980) << 9) | (month << 5) | day,
  };
}

function createZipArchive(entries: Array<{ archivePath: string; data: Buffer; mtime: Date }>): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.archivePath, 'utf8');
    const uncompressed = entry.data;
    const deflated = zlib.deflateRawSync(uncompressed);
    const useDeflate = deflated.length < uncompressed.length;
    const payload = useDeflate ? deflated : uncompressed;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(uncompressed);
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirSize = centralChunks.reduce((sum, buf) => sum + buf.length, 0);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDirSize, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, ...centralChunks, endRecord]);
}

const ALLOWED_ROOT_EXPORT_FILES = [
  'index.html',
  'metadata.json',
  'package.json',
  'server.ts',
  'tsconfig.json',
  'vite.config.ts',
  '.env.example',
  '.gitignore',
  'favicon.ico',
];
const ALLOWED_EXPORT_DIRS = ['src', 'public'];
const MAX_EXPORT_BYTES = 50 * 1024 * 1024;

function collectSafeGameFiles(rootDir: string): Array<{ archivePath: string; data: Buffer; mtime: Date }> {
  const normalizedRoot = path.resolve(rootDir);
  const entries: Array<{ archivePath: string; data: Buffer; mtime: Date }> = [];
  let totalBytes = 0;

  const tryAddFile = (fullPath: string, relativeArchivePath: string) => {
    const resolved = path.resolve(fullPath);
    if (!resolved.startsWith(normalizedRoot + path.sep)) return;
    if (!fs.existsSync(resolved)) return;

    const stat = fs.lstatSync(resolved);
    if (stat.isSymbolicLink() || !stat.isFile()) return;

    const baseName = path.basename(resolved);
    if (/^\.env/i.test(baseName) && baseName !== '.env.example') return;
    if (baseName === '.DS_Store') return;

    totalBytes += stat.size;
    if (totalBytes > MAX_EXPORT_BYTES) {
      throw new Error('Export archive size limit exceeded.');
    }

    entries.push({
      archivePath: relativeArchivePath.split(path.sep).join('/'),
      data: fs.readFileSync(resolved),
      mtime: stat.mtime,
    });
  };

  for (const rootFile of ALLOWED_ROOT_EXPORT_FILES) {
    tryAddFile(path.join(normalizedRoot, rootFile), rootFile);
  }

  const walkDir = (dirPath: string, relativeBase: string) => {
    const resolvedDir = path.resolve(dirPath);
    if (!resolvedDir.startsWith(normalizedRoot + path.sep)) return;
    if (!fs.existsSync(resolvedDir)) return;

    const dirStat = fs.lstatSync(resolvedDir);
    if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return;

    const items = fs.readdirSync(resolvedDir);
    items.sort((a, b) => a.localeCompare(b));

    for (const item of items) {
      if (item === 'node_modules' || item === 'dist' || item === '.git' || item === '.aistudio' || item === '.data') {
        continue;
      }
      const itemFull = path.join(resolvedDir, item);
      const itemRel = path.join(relativeBase, item);
      const itemStat = fs.lstatSync(itemFull);
      if (itemStat.isSymbolicLink()) continue;

      if (itemStat.isDirectory()) {
        walkDir(itemFull, itemRel);
      } else if (itemStat.isFile()) {
        tryAddFile(itemFull, itemRel);
      }
    }
  };

  for (const dirName of ALLOWED_EXPORT_DIRS) {
    walkDir(path.join(normalizedRoot, dirName), dirName);
  }

  return entries;
}

app.get('/api/billing/owner/export-game-files', requireOwnerAuth, (_req: Request, res: Response) => {
  try {
    const files = collectSafeGameFiles(__dirname);
    if (files.length === 0) {
      res.status(404).json({ error: 'No exportable game files were found.' });
      return;
    }

    const zipBuffer = createZipArchive(files);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="snowy-game-files.zip"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  } catch {
    res.status(500).json({ error: 'Could not package game files right now. Please try again.' });
  }
});

function buildAppInventorAiaEntries(
  rootDir: string,
  appUrl: string,
): Array<{ archivePath: string; data: Buffer; mtime: Date }> {
  const now = new Date();
  const normalizedRoot = path.resolve(rootDir);

  const projectProperties = [
    'main=appinventor.ai_snowy.SnowyStudy.Screen1',
    'name=SnowyStudy',
    'assets=../assets',
    'source=../src',
    'build=../build',
    'useslocation=False',
    'sizing=Responsive',
    'showlistsasjson=True',
    'actionbar=True',
    'theme=AppTheme.Light.DarkActionBar',
    'color.primary=&HFF0284C7',
    'color.primary.dark=&HFF0369A1',
    'color.accent=&HFF0EA5E9',
    '',
  ].join('\n');

  const screen1Json = {
    authURL: ['ai2.appinventor.mit.edu'],
    YaVersion: '226',
    Source: 'Form',
    Properties: {
      $Name: 'Screen1',
      $Type: 'Form',
      $Version: '30',
      AppName: 'SnowyStudy',
      Sizing: 'Responsive',
      Title: 'Snowy — Study Studio',
      Uuid: '0',
      $Components: [
        {
          $Name: 'WebViewer1',
          $Type: 'WebViewer',
          $Version: '10',
          HomeUrl: appUrl,
          FollowLinks: 'True',
          UsesLocation: 'False',
          Width: '-2',
          Height: '-2',
          Uuid: '1',
        },
      ],
    },
  };

  const screen1Scm = `#|\n$JSON\n${JSON.stringify(screen1Json)}\n|#\n`;
  const screen1Bky = [
    '<xml xmlns="https://developers.google.com/blockly/xml">',
    '  <yacodeblocks ya-version="226" language-version="36"></yacodeblocks>',
    '</xml>',
    '',
  ].join('\n');

  const readmeTxt = [
    'Snowy — Study Studio (MIT App Inventor / Kodular Project)',
    '',
    'How to open:',
    '1. Go to ai2.appinventor.mit.edu (or Kodular / Niotron).',
    '2. Choose Projects -> Import project (.aia) from my computer and upload SnowyStudy.aia.',
    '3. In Screen1 -> WebViewer1, verify HomeUrl points to your deployed Snowy HTTPS URL:',
    `   ${appUrl || '(Set your live HTTPS Snowy app URL in WebViewer1.HomeUrl)'}`,
    '4. Build -> Android App (.apk / .aab).',
    '',
  ].join('\n');

  const entries: Array<{ archivePath: string; data: Buffer; mtime: Date }> = [
    {
      archivePath: 'youngandroidproject/project.properties',
      data: Buffer.from(projectProperties, 'utf8'),
      mtime: now,
    },
    {
      archivePath: 'src/appinventor/ai_snowy/SnowyStudy/Screen1.scm',
      data: Buffer.from(screen1Scm, 'utf8'),
      mtime: now,
    },
    {
      archivePath: 'src/appinventor/ai_snowy/SnowyStudy/Screen1.bky',
      data: Buffer.from(screen1Bky, 'utf8'),
      mtime: now,
    },
    {
      archivePath: 'assets/README.txt',
      data: Buffer.from(readmeTxt, 'utf8'),
      mtime: now,
    },
  ];

  const iconPath = path.resolve(normalizedRoot, 'favicon.ico');
  if (iconPath.startsWith(normalizedRoot + path.sep) && fs.existsSync(iconPath)) {
    const iconStat = fs.lstatSync(iconPath);
    if (!iconStat.isSymbolicLink() && iconStat.isFile()) {
      entries.push({
        archivePath: 'assets/favicon.ico',
        data: fs.readFileSync(iconPath),
        mtime: iconStat.mtime,
      });
    }
  }

  return entries;
}

app.get('/api/billing/owner/export-aia', requireOwnerAuth, (req: Request, res: Response) => {
  try {
    const envAppUrl = sanitizeHttpsUrl(process.env.APP_URL) || '';
    const rawHost = sanitizeText(req.get('x-forwarded-host') || req.get('host'), 200);
    const derivedHostUrl = rawHost ? sanitizeHttpsUrl(`https://${rawHost}`) || '' : '';
    const appUrl = envAppUrl || derivedHostUrl;

    const aiaEntries = buildAppInventorAiaEntries(__dirname, appUrl);
    const aiaBuffer = createZipArchive(aiaEntries);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="SnowyStudy.aia"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(aiaBuffer.length));
    res.send(aiaBuffer);
  } catch {
    res.status(500).json({ error: 'Could not package .aia project right now. Please try again.' });
  }
});

async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Snowy server listening on http://localhost:${PORT}`);
  });
}

startServer();
