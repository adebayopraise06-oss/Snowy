import type { DifficultyLevel, QuestionStyle, QuestionType, StudyDeck, StudyQuestion } from '../types/study';

interface CompactQuestion {
  t: QuestionType;
  tp: string;
  ph: string;
  q: string;
  o: string[];
  a: string;
  e: string;
  ff: string;
  fb: string;
}

interface CompactSharePayload {
  v: 1;
  ti: string;
  fn: string;
  su: string;
  df: DifficultyLevel;
  qs: QuestionStyle;
  items: CompactQuestion[];
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    await writer.write(new Uint8Array(input));
    await writer.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function decompressDeflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    await writer.write(new Uint8Array(input));
    await writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

function cleanStr(val: unknown, maxLen: number, fallback: string = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen) || fallback;
}

export async function createShareUrl(
  deck: StudyDeck,
  singleQuestion?: StudyQuestion,
): Promise<string> {
  const sourceQuestions = singleQuestion ? [singleQuestion] : deck.questions.slice(0, 20);
  const payload: CompactSharePayload = {
    v: 1,
    ti: singleQuestion ? `${deck.title} (Shared Question)` : deck.title,
    fn: deck.fileName,
    su: singleQuestion
      ? `Shared question on ${singleQuestion.topic} from ${deck.fileName}.`
      : deck.summary,
    df: deck.difficulty,
    qs: deck.questionStyle,
    items: sourceQuestions.map((q) => ({
      t: q.type,
      tp: q.topic,
      ph: q.pageHint,
      q: q.question,
      o: q.options,
      a: q.correctAnswer,
      e: q.explanation,
      ff: q.flashcardFront,
      fb: q.flashcardBack,
    })),
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await compressDeflateRaw(jsonBytes);

  const token = compressed
    ? `z1.${toBase64Url(compressed)}`
    : `v1.${toBase64Url(jsonBytes)}`;

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}#share=${token}`;
}

export async function decodeShareFromHash(hash: string): Promise<StudyDeck | null> {
  if (!hash || !hash.startsWith('#share=')) return null;
  const token = hash.slice('#share='.length).trim();
  if (!token || token.length > 100000) return null;

  try {
    let jsonText = '';
    if (token.startsWith('z1.')) {
      const bytes = fromBase64Url(token.slice(3));
      const decompressed = await decompressDeflateRaw(bytes);
      if (!decompressed) return null;
      jsonText = new TextDecoder().decode(decompressed);
    } else if (token.startsWith('v1.')) {
      const bytes = fromBase64Url(token.slice(3));
      jsonText = new TextDecoder().decode(bytes);
    } else {
      return null;
    }

    const parsed = JSON.parse(jsonText) as Partial<CompactSharePayload>;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.items) || parsed.items.length === 0) {
      return null;
    }

    const allowedDifficulties = new Set<DifficultyLevel>(['foundational', 'exam_ready', 'challenge']);
    const allowedStyles = new Set<QuestionStyle>(['mixed', 'multiple_choice', 'short_answer']);
    const allowedTypes = new Set<QuestionType>(['multiple_choice', 'true_false', 'short_answer']);

    const deckId = `shared_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const questions: StudyQuestion[] = parsed.items
      .slice(0, 25)
      .filter((item) => item && typeof item.q === 'string' && item.q.trim().length > 0)
      .map((item, idx) => {
        const qType: QuestionType = allowedTypes.has(item.t) ? item.t : 'multiple_choice';
        const options = Array.isArray(item.o)
          ? item.o.slice(0, 6).map((opt) => cleanStr(opt, 300)).filter(Boolean)
          : [];
        const questionText = cleanStr(item.q, 800);
        const answerText = cleanStr(item.a, 800, 'See explanation');

        return {
          id: `${deckId}_q${idx + 1}`,
          type: qType === 'multiple_choice' && options.length < 2 ? 'short_answer' : qType,
          topic: cleanStr(item.tp, 80, 'Shared Topic'),
          pageHint: cleanStr(item.ph, 50, 'Shared'),
          question: questionText,
          options: qType === 'true_false' ? ['True', 'False'] : options,
          correctAnswer: answerText,
          explanation: cleanStr(item.e, 800, 'Shared study question.'),
          flashcardFront: cleanStr(item.ff, 800, questionText),
          flashcardBack: cleanStr(item.fb, 800, answerText),
        };
      });

    if (questions.length === 0) return null;

    const topics = Array.from(new Set(questions.map((q) => q.topic))).slice(0, 8);
    const difficulty: DifficultyLevel =
      parsed.df && allowedDifficulties.has(parsed.df) ? parsed.df : 'exam_ready';
    const questionStyle: QuestionStyle =
      parsed.qs && allowedStyles.has(parsed.qs) ? parsed.qs : 'mixed';

    return {
      id: deckId,
      title: cleanStr(parsed.ti, 120, 'Shared Study Set'),
      fileName: cleanStr(parsed.fn, 140, 'shared-notes.pdf'),
      fileSizeBytes: 0,
      summary: cleanStr(parsed.su, 600, 'Study questions shared with you in Snowy.'),
      topics: topics.length > 0 ? topics : ['Shared Topic'],
      difficulty,
      questionStyle,
      createdAt: new Date().toISOString(),
      questions,
    };
  } catch {
    return null;
  }
}

export function formatQuestionShareText(
  question: StudyQuestion,
  deckTitle: string,
  includeAnswer: boolean,
  shareUrl?: string,
): string {
  const lines: string[] = [
    `Snowy Study Question (${deckTitle})`,
    '',
    question.question,
  ];

  if (question.options.length > 0) {
    lines.push('');
    question.options.forEach((opt, idx) => {
      lines.push(`${String.fromCharCode(65 + idx)}. ${opt}`);
    });
  }

  if (includeAnswer) {
    lines.push('');
    lines.push(`Answer: ${question.correctAnswer}`);
    lines.push(`Why: ${question.explanation}`);
  }

  if (shareUrl) {
    lines.push('');
    lines.push(`Try it in Snowy: ${shareUrl}`);
  }

  return lines.join('\n');
}
