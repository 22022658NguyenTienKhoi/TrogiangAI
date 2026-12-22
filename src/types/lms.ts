export type UserRole = 'instructor' | 'student' | 'admin';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  studentCode: string | null;
  avatarUrl: string | null;
  baseRole: UserRole;
  activeRole: UserRole;
}

export interface CourseItem {
  id: number;
  code: string;
  semester: string;
  title: string;
  description: string;
  assistantCount: number;
  aiMaterialCount: number;
}

export interface ClassCourseSummary {
  id: number;
  code: string;
  title: string;
  semester: string;
}

export interface ClassItem {
  id: number;
  name: string;
  description: string | null;
  studentCount: number;
  courses?: ClassCourseSummary[];
}

export interface ClassStudent {
  userId: number;
  email: string;
  fullName: string;
  studentCode: string;
  lastName: string;
  firstName: string;
}

export interface AssistantItemSummary {
  id: number;
  courseId: number;
  materialId: number | null;
  title: string;
  description: string;
  sortOrder: number;
  readingHtml: string;
}

export interface SlidePayload {
  theme?:
    | 'cover'
    | 'objectives'
    | 'callout'
    | 'architecture'
    | 'comparison'
    | 'code'
    | 'video'
    | 'pdf_page'
    | 'image_slide';
  moduleTag?: string;
  sessionTag?: string;
  kicker?: string;
  headline?: string;
  subtitle?: string;
  bullets?: Array<{ num?: string; title: string; detail?: string }>;
  highlightBox?: string;
  videoDuration?: string;
  videoQuote?: string;
  videoSubquote?: string;
  codeSnippet?: string;
  pageTag?: string;
  materialId?: number;
  pdfPage?: number;
  totalPages?: number;
  fileName?: string;
  extractedText?: string;
  preferPdfPreview?: boolean;
}

export interface LectureSlideItem {
  id: number;
  assistantId: number;
  itemType: 'slide' | 'video';
  sortOrder: number;
  displayLabel: string;
  title: string;
  slidePayload: SlidePayload;
  audioDurationSec: number;
  transcript: string;
  completed: boolean;
  questionCount: number;
}

export interface QuestionOption {
  key: 'A' | 'B' | 'C' | 'D';
  text: string;
}

export interface QuizQuestion {
  id: number;
  assistantItemId?: number | null;
  questionSetTitle?: string;
  stem: string;
  options: QuestionOption[];
  correctOption?: 'A' | 'B' | 'C' | 'D';
  explanation?: string;
}

export interface StudentAttemptSummary {
  userId: number;
  studentName: string;
  email: string;
  className: string;
  attemptCount: number;
  highestScore: number;
  lastAttemptAt: string;
  history: Array<{
    attemptId: number;
    score: number;
    totalQuestions: number;
    correctCount: number;
    status: string;
    startedAt: string;
    submittedAt: string | null;
  }>;
}

export interface ColdCallStat {
  id: number;
  className: string;
  questionStem: string;
  correctOption: string;
  targetLabel: string;
  durationSec: number;
  totalResponded: number;
  correctResponded: number;
  optionCounts: Record<'A' | 'B' | 'C' | 'D', number>;
  createdAt: string;
}

export interface ChatMessageRecord {
  id: number;
  userId: number;
  assistantId: number;
  assistantItemId: number | null;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface ChatFeedbackRecord {
  id: number;
  createdAt: string;
  senderName: string;
  senderEmail: string;
  classId: number | null;
  className: string | null;
  assistantId: number;
  assistantTitle: string;
  slideLabel: string;
  reasons: string[];
  comment: string | null;
  status: 'open' | 'reviewed' | 'resolved';
  handlerName: string | null;
  messageContent: string | null;
}

export interface GradeRow {
  id: number;
  userId: number;
  studentCode: string;
  lastName: string;
  firstName: string;
  fullName: string;
  email: string;
  classId: number;
  className: string;
  selfStudyScore: number;
  quizAvgScore: number;
  slidesCompleted: number;
  totalSlides: number;
}

export interface MaterialRecord {
  id: number;
  courseId: number;
  kind: 'source' | 'ai';
  title: string;
  description: string | null;
  fileName: string;
  fileSizeLabel: string;
  storageKey?: string | null;
  mimeType?: string | null;
  ingestionStatus: 'uploaded' | 'processing' | 'ready' | 'failed';
  createdAt: string;
  linkedAssistantId?: number | null;
  linkedAssistantTitle?: string | null;
}

export const FEEDBACK_REASONS = [
  'AI chưa hiểu câu hỏi',
  'AI trả lời thiếu / chưa đủ ý',
  'AI trả lời sai kiến thức',
  'AI giải thích khó hiểu',
  'AI quá dài',
  'Cần thêm ví dụ',
  'Cần hướng dẫn từng bước',
  'AI làm hộ quá nhiều',
  'AI không giúp em tiến bộ',
  'AI dùng kiến thức quá khó',
  'AI ngoài chương trình học',
  'Nội dung không phù hợp',
  'Khác',
] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  instructor: 'Giảng viên',
  student: 'Sinh viên',
  admin: 'Quản trị viên',
};
