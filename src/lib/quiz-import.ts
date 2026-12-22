import type { QuestionOption } from '../types/lms.ts';

export interface ParsedQuizDraft {
  questionSetTitle: string;
  stem: string;
  options: QuestionOption[];
  correctOption: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  slideOrder: number | null;
  assistantItemId?: number | null;
}

export interface QuizParseResult {
  questions: ParsedQuizDraft[];
  errors: string[];
}

export const QUIZ_TEMPLATE_CSV_HEADERS = [
  'Bo_de',
  'Cau_hoi',
  'Dap_an_A',
  'Dap_an_B',
  'Dap_an_C',
  'Dap_an_D',
  'Dap_an_dung',
  'Giai_thich',
  'Thu_tu_slide',
] as const;

export const QUIZ_TEMPLATE_SAMPLE_ROWS = [
  {
    questionSetTitle: 'Bộ đề Chương 1',
    stem: 'Mục tiêu chính của việc chuẩn hóa dữ liệu đầu vào trước khi huấn luyện mô hình là gì?',
    optionA: 'Đưa các đặc trưng về cùng thang đo để tối ưu gradient ổn định hơn',
    optionB: 'Xóa toàn bộ các mẫu dữ liệu có nhãn dương',
    optionC: 'Làm tăng kích thước tệp dữ liệu lên gấp nhiều lần',
    optionD: 'Bỏ qua bước kiểm tra giá trị bị thiếu',
    correctOption: 'A' as const,
    explanation:
      'Chuẩn hóa giúp các đặc trưng có thang đo đồng đều, tránh hiện tượng một số chiều lấn át khi tối ưu.',
    slideOrder: 1,
  },
  {
    questionSetTitle: 'Bộ đề Chương 1',
    stem: 'Trong đánh giá mô hình phân lớp mất cân bằng, chỉ số nào phản ánh cân bằng giữa Precision và Recall?',
    optionA: 'Mean Squared Error (MSE)',
    optionB: 'F1-Score',
    optionC: 'R-squared',
    optionD: 'Silhouette Score',
    correctOption: 'B' as const,
    explanation:
      'F1-Score là trung bình điều hòa giữa Precision và Recall, phù hợp khi dữ liệu lệch lớp.',
    slideOrder: 2,
  },
];

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildQuizTemplateCsv(): string {
  const headerLine = QUIZ_TEMPLATE_CSV_HEADERS.join(',');
  const dataLines = QUIZ_TEMPLATE_SAMPLE_ROWS.map((row) =>
    [
      row.questionSetTitle,
      row.stem,
      row.optionA,
      row.optionB,
      row.optionC,
      row.optionD,
      row.correctOption,
      row.explanation,
      row.slideOrder,
    ]
      .map(csvEscape)
      .join(','),
  );
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export function buildQuizTemplateJson(): string {
  return JSON.stringify(QUIZ_TEMPLATE_SAMPLE_ROWS, null, 2);
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function detectDelimiter(firstLine: string): ',' | ';' {
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semis++;
    }
  }
  return semis > commas ? ';' : ',';
}

function parseCsvMatrix(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstNewline = cleanText.indexOf('\n');
  const firstLine = firstNewline >= 0 ? cleanText.slice(0, firstNewline) : cleanText;
  const delimiter = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function normalizeCorrectOption(raw: string | undefined): 'A' | 'B' | 'C' | 'D' | null {
  const upper = (raw ?? '').trim().toUpperCase().replace(/[^A-D]/g, '');
  if (upper === 'A' || upper === 'B' || upper === 'C' || upper === 'D') {
    return upper;
  }
  return null;
}

function parseRecordObject(
  obj: Record<string, unknown>,
  rowLabel: string,
  defaultSetTitle: string,
): { draft?: ParsedQuizDraft; error?: string } {
  const normMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    normMap.set(normalizeHeaderKey(k), v);
  }

  const getStr = (...keys: string[]) => {
    for (const k of keys) {
      const val = normMap.get(k);
      if (typeof val === 'string' && val.trim()) return val.trim();
      if (typeof val === 'number' && Number.isFinite(val)) return String(val);
    }
    return '';
  };

  const stem = getStr('cauhoi', 'stem', 'question', 'noidungcauhoi');
  if (!stem) {
    return { error: `${rowLabel}: Thiếu nội dung câu hỏi (Cau_hoi / stem).` };
  }

  let optA = getStr('dapana', 'optiona', 'a');
  let optB = getStr('dapanb', 'optionb', 'b');
  let optC = getStr('dapanc', 'optionc', 'c');
  let optD = getStr('dapand', 'optiond', 'd');

  const rawOptions = normMap.get('options');
  if (Array.isArray(rawOptions)) {
    for (const item of rawOptions) {
      if (item && typeof item === 'object') {
        const key = String((item as { key?: unknown }).key ?? '').trim().toUpperCase();
        const text = String((item as { text?: unknown }).text ?? '').trim();
        if (key === 'A' && !optA) optA = text;
        if (key === 'B' && !optB) optB = text;
        if (key === 'C' && !optC) optC = text;
        if (key === 'D' && !optD) optD = text;
      }
    }
  }

  if (!optA || !optB || !optC || !optD) {
    return { error: `${rowLabel}: Cần nhập đủ 4 đáp án A, B, C, D.` };
  }

  const correct = normalizeCorrectOption(getStr('dapandung', 'correctoption', 'answer', 'correct'));
  if (!correct) {
    return { error: `${rowLabel}: Đáp án đúng phải là A, B, C hoặc D.` };
  }

  const slideRaw = getStr('thutuslide', 'slideorder', 'slide');
  const slideNum = slideRaw ? Number(slideRaw) : NaN;
  const slideOrder = Number.isInteger(slideNum) && slideNum > 0 ? slideNum : null;

  return {
    draft: {
      questionSetTitle: getStr('bode', 'questionsettitle', 'set') || defaultSetTitle,
      stem,
      options: [
        { key: 'A', text: optA },
        { key: 'B', text: optB },
        { key: 'C', text: optC },
        { key: 'D', text: optD },
      ],
      correctOption: correct,
      explanation:
        getStr('giaithich', 'explanation') || 'Đáp án đúng theo tài liệu bài giảng.',
      slideOrder,
    },
  };
}

export function parseQuizImportContent(
  content: string,
  fileName: string,
  defaultSetTitle: string,
): QuizParseResult {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const errors: string[] = [];
  const questions: ParsedQuizDraft[] = [];

  if (ext === 'json' || content.trim().startsWith('[') || content.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(content.replace(/^\uFEFF/, '')) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown }).questions)
          ? (parsed as { questions: unknown[] }).questions
          : null;
      if (!list) {
        return {
          questions: [],
          errors: ['Tệp JSON phải là một mảng danh sách câu hỏi `[...]` hoặc `{ "questions": [...] }`.'],
        };
      }
      list.forEach((item, idx) => {
        if (!item || typeof item !== 'object') {
          errors.push(`Mục #${idx + 1}: Dữ liệu không phải đối tượng câu hỏi hợp lệ.`);
          return;
        }
        const res = parseRecordObject(
          item as Record<string, unknown>,
          `Câu #${idx + 1}`,
          defaultSetTitle,
        );
        if (res.error) errors.push(res.error);
        else if (res.draft) questions.push(res.draft);
      });
      return { questions, errors };
    } catch {
      return { questions: [], errors: ['Tệp JSON không đúng cú pháp.'] };
    }
  }

  const matrix = parseCsvMatrix(content);
  if (matrix.length < 2) {
    return {
      questions: [],
      errors: ['Tệp CSV cần có dòng tiêu đề và ít nhất 1 dòng câu hỏi.'],
    };
  }

  const headers = matrix[0];
  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r];
    const rowObj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      rowObj[headers[c]] = cells[c] ?? '';
    }
    const res = parseRecordObject(rowObj, `Dòng ${r + 1}`, defaultSetTitle);
    if (res.error) errors.push(res.error);
    else if (res.draft) questions.push(res.draft);
  }

  return { questions, errors };
}
