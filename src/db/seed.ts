import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  assistantItems,
  assistants,
  chatFeedback,
  chatMessages,
  classes,
  coldCallSessions,
  courseClasses,
  courses,
  enrollments,
  gradeRecords,
  materials,
  questions,
  quizAttempts,
  type QuestionOption,
  type SlidePayload,
  users,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

const SEED_STUDENTS: Array<{
  uid: string;
  email: string;
  studentCode: string;
  lastName: string;
  firstName: string;
  selfStudy: number;
  quizAvg: number;
  slidesDone: number;
}> = [
  {
    uid: 'seed_st_01',
    email: 'ngocdiepgl142@gmail.com',
    studentCode: 'NGOCDIEPGL142',
    lastName: '5000TN Nguyễn Thị Ngọc',
    firstName: 'Diệp',
    selfStudy: 2.37,
    quizAvg: 5.63,
    slidesDone: 22,
  },
  {
    uid: 'seed_st_02',
    email: 'anh5566361@gmail.com',
    studentCode: 'ANH5566361',
    lastName: '',
    firstName: 'Anh',
    selfStudy: 0,
    quizAvg: 4.11,
    slidesDone: 22,
  },
  {
    uid: 'seed_st_03',
    email: 'ankhang0209@gmail.com',
    studentCode: 'ANKHANG0209',
    lastName: 'An',
    firstName: 'Khang',
    selfStudy: 2.17,
    quizAvg: 2.63,
    slidesDone: 22,
  },
  {
    uid: 'seed_st_04',
    email: 'binhlongduy@gmail.com',
    studentCode: 'BINHLONGDUY',
    lastName: 'Bình',
    firstName: 'Nguyên',
    selfStudy: 2.52,
    quizAvg: 3.35,
    slidesDone: 1,
  },
  {
    uid: 'seed_st_05',
    email: 'hoanglam1209@gmail.com',
    studentCode: 'HOANGLAM1209',
    lastName: 'Bùi Hoàng',
    firstName: 'Lâm',
    selfStudy: 1.45,
    quizAvg: 6.2,
    slidesDone: 1,
  },
  {
    uid: 'seed_st_06',
    email: 'mcantu270@gmail.com',
    studentCode: 'MCANTU270',
    lastName: 'Cẩm',
    firstName: 'Tú',
    selfStudy: 3.1,
    quizAvg: 7.4,
    slidesDone: 1,
  },
  {
    uid: 'seed_st_07',
    email: 'chuyenvht@gmail.com',
    studentCode: 'CHUYENVHT',
    lastName: 'Vũ Hữu',
    firstName: 'Chuyên',
    selfStudy: 0,
    quizAvg: 0,
    slidesDone: 0,
  },
  {
    uid: 'seed_st_08',
    email: 'datphathen@gmail.com',
    studentCode: 'DATPHATHEN',
    lastName: 'Nguyễn Thành',
    firstName: 'Đạt',
    selfStudy: 1.8,
    quizAvg: 5.5,
    slidesDone: 1,
  },
  {
    uid: 'seed_st_09',
    email: 'phanthuydung95@gmail.com',
    studentCode: 'PHANTHUYDUNG95',
    lastName: 'Phan Thùy',
    firstName: 'Dung',
    selfStudy: 8.9,
    quizAvg: 9.85,
    slidesDone: 22,
  },
  {
    uid: 'seed_st_10',
    email: 'trainc91@gmail.com',
    studentCode: 'TRAINC91',
    lastName: 'Trần INC (Không',
    firstName: 'rõ)',
    selfStudy: 0.43,
    quizAvg: 8.63,
    slidesDone: 22,
  },
  {
    uid: 'seed_st_11',
    email: 'tuanagribank1983@gmail.com',
    studentCode: 'TUANAGRIBANK1983',
    lastName: 'Nguyễn Minh',
    firstName: 'Tuấn',
    selfStudy: 3.16,
    quizAvg: 6.5,
    slidesDone: 18,
  },
  {
    uid: 'seed_st_12',
    email: 'dzdts96@gmail.com',
    studentCode: 'DZDTS96',
    lastName: 'Hoàng Anh',
    firstName: 'Nguyễn',
    selfStudy: 7.45,
    quizAvg: 9.3,
    slidesDone: 20,
  },
  {
    uid: 'seed_st_13',
    email: 'ngocanhtran8104@gmail.com',
    studentCode: 'NGOCANHTRAN8104',
    lastName: 'Trần Ngọc',
    firstName: 'Anh',
    selfStudy: 3.69,
    quizAvg: 4.42,
    slidesDone: 14,
  },
  {
    uid: 'seed_st_14',
    email: 'tranngocnhienhuong@gmail.com',
    studentCode: 'TRANNGOCNHIENHUONG',
    lastName: 'Trần Ngọc Nhiên',
    firstName: 'Hương',
    selfStudy: 3.47,
    quizAvg: 5.33,
    slidesDone: 16,
  },
  {
    uid: 'seed_st_15',
    email: 'tranthikimyen183@gmail.com',
    studentCode: 'TRANTHIKIMYEN183',
    lastName: 'Trần Thị Kim',
    firstName: 'Yến',
    selfStudy: 0.19,
    quizAvg: 3.15,
    slidesDone: 8,
  },
  {
    uid: 'seed_st_16',
    email: 'hoangthuthao2512@gmail.com',
    studentCode: 'HOANGTHUTHAO2512',
    lastName: 'Hoàng Thu',
    firstName: 'Thảo',
    selfStudy: 6.4,
    quizAvg: 8.95,
    slidesDone: 22,
  },
  {
    uid: 'seed_st_17',
    email: 'nguyenquangthang189@gmail.com',
    studentCode: 'NGUYENQUANGTHANG',
    lastName: 'Nguyễn Quang',
    firstName: 'Thắng',
    selfStudy: 5.85,
    quizAvg: 8.1,
    slidesDone: 19,
  },
  {
    uid: 'seed_st_18',
    email: 'vucuong100582@gmail.com',
    studentCode: 'VUCUONG100582',
    lastName: 'Vũ',
    firstName: 'Cường',
    selfStudy: 4.9,
    quizAvg: 7.6,
    slidesDone: 15,
  },
];

const LESSON3_SLIDES: Array<{
  itemType: 'slide' | 'video';
  sortOrder: number;
  displayLabel: string;
  title: string;
  audioDurationSec: number;
  transcript: string;
  slidePayload: SlidePayload;
}> = [
  {
    itemType: 'slide',
    sortOrder: 1,
    displayLabel: '1',
    title: 'Tổng quan Buổi 3: RAG và Xử lý tài liệu Việt',
    audioDurationSec: 23,
    transcript:
      'Đây là slide giới thiệu nội dung cho Buổi học số 3, thuộc Module 3: Vibe Coding & AI Chatbot. Trong buổi này, chúng ta sẽ tìm hiểu hai chủ đề chính: khái niệm "RAG là gì?" và phương pháp "Xử lý tài liệu tiếng Việt" (Document Processing). Buổi học này là nền tảng cho cụm chuyên đề về RAG (Kiến trúc tra cứu tài liệu AI), kéo dài từ buổi 3 đến buổi 7.',
    slidePayload: {
      theme: 'cover',
      moduleTag: 'MODULE 3',
      sessionTag: 'BUỔI 3',
      headline: 'Vibe Coding & AI Chatbot',
      subtitle: 'RAG là gì & Document Processing tài liệu tiếng Việt',
      kicker: 'CHƯƠNG TRÌNH ĐÀO TẠO ỨNG DỤNG AI VÀ PHÂN TÍCH DỮ LIỆU NÂNG CAO',
      pageTag: '01 / 22',
    },
  },
  {
    itemType: 'video',
    sortOrder: 2,
    displayLabel: '1.1',
    title: 'Video 1',
    audioDurationSec: 925,
    transcript:
      'Video bài giảng trực quan: Chào các anh chị, chúng ta bước vào buổi 3 của Module 3 nhé. Ở hai buổi trước, chúng ta đã làm quen với tư duy Vibe Coding. Hôm nay ta tìm hiểu cách RAG giúp LLM tra cứu quy định nội bộ Agribank và sinh câu trả lời kèm trích dẫn nguồn theo đúng tinh thần audit trail.',
    slidePayload: {
      theme: 'video',
      headline: 'RAG là gì? — Tinh thần Audit Trail trong Kiểm toán Nội bộ',
      videoDuration: '15:25',
      videoQuote:
        'Kiểm toán đòi hỏi mọi kết luận phải truy được về nguồn. RAG sinh câu trả lời kèm trích dẫn — đúng tinh thần audit trail.',
      videoSubquote: 'Đây là khác biệt cốt lõi so với việc hỏi thẳng ChatGPT.',
      pageTag: '1.1 / 22',
    },
  },
  {
    itemType: 'slide',
    sortOrder: 3,
    displayLabel: '2',
    title: 'Mục tiêu buổi học',
    audioDurationSec: 33,
    transcript:
      'Slide này giới thiệu các mục tiêu chính mà bạn sẽ đạt được sau buổi học. Thứ nhất, bạn sẽ hiểu rõ về kiến trúc RAG (Retrieval-Augmented Generation) với hai giai đoạn cốt lõi: Ingest (Nạp dữ liệu) và Query (Truy vấn). Thứ hai, bạn sẽ có khả năng xử lý nhiều loại tài liệu tiếng Việt khác nhau, từ PDF số hóa, PDF dạng ảnh (scan), cho đến file DOCX và Excel. Cuối cùng, bạn sẽ biết cách làm sạch và chuẩn hóa văn bản tiếng Việt, tạo nền tảng vững chắc cho kỹ thuật "chunking" (phân đoạn văn bản) ở buổi sau.',
    slidePayload: {
      theme: 'objectives',
      kicker: 'MỞ ĐẦU',
      headline: 'Sau buổi học này, bạn sẽ...',
      bullets: [
        { num: '1', title: 'Hiểu kiến trúc RAG hai giai đoạn: Ingest (offline) và Query (online)' },
        { num: '2', title: 'Xử lý được PDF số hóa, PDF scan (OCR), DOCX, Excel tiếng Việt' },
        { num: '3', title: 'Làm sạch văn bản tiếng Việt, sẵn sàng cho bước chunking ở buổi sau' },
      ],
      pageTag: '02 / 22',
    },
  },
  {
    itemType: 'slide',
    sortOrder: 4,
    displayLabel: '3',
    title: "Hạn chế của LLM và hiện tượng 'ảo giác' (Hallucination)",
    audioDurationSec: 45,
    transcript:
      'Slide này trình bày về một vấn đề cốt lõi khi ứng dụng các Mô hình Ngôn ngữ Lớn (LLM) thuần túy như ChatGPT vào môi trường doanh nghiệp. Thứ nhất, hiện tượng "ảo giác" (Hallucination): LLM hoạt động bằng cách dự đoán từ tiếp theo dựa trên kho kiến thức chung, không bị ràng buộc bởi tài liệu nội bộ. Thứ hai, LLM không nắm được các thông tư, quy định riêng của Agribank nếu không được cung cấp ngữ cảnh qua RAG.',
    slidePayload: {
      theme: 'callout',
      kicker: 'VẤN ĐỀ CẦN GIẢI QUYẾT',
      headline:
        'LLM thuần trả lời dựa trên kiến thức đã học — nên dễ bịa (hallucination) và không biết quy định nội bộ của Agribank.',
      highlightBox:
        'Hỏi thẳng ChatGPT về "Thông tư 41" có thể nhận câu trả lời nghe hợp lý — nhưng sai hoàn toàn nội dung.',
      pageTag: '03 / 22',
    },
  },
  {
    itemType: 'slide',
    sortOrder: 5,
    displayLabel: '4',
    title: 'Kiến trúc RAG 2 giai đoạn: Ingest & Query',
    audioDurationSec: 40,
    transcript:
      'Kiến trúc RAG tách biệt rõ hai luồng xử lý. Giai đoạn Ingest chạy ngoại tuyến (offline): Tài liệu gốc được trích xuất văn bản, làm sạch, phân đoạn (Chunking), chuyển thành vector (Embedding) và lưu vào Vector Database. Giai đoạn Query chạy trực tuyến (online): Câu hỏi người dùng được mã hóa thành vector, tìm các đoạn liên quan nhất trong Vector DB, sau đó ghép làm ngữ cảnh cho LLM sinh câu trả lời kèm trích dẫn.',
    slidePayload: {
      theme: 'architecture',
      kicker: 'KIẾN TRÚC CỐT LÕI',
      headline: 'RAG = Retrieval-Augmented Generation',
      bullets: [
        { num: 'Ingest', title: 'Tài liệu → Trích xuất & Làm sạch → Chunking → Embedding → Vector DB' },
        { num: 'Query', title: 'Câu hỏi → Embedding → Truy vấn Top-K → Prompt + Ngữ cảnh → LLM + Trích dẫn' },
        { num: 'Điểm giao', title: 'Vector Database đóng vai trò cầu nối lưu trữ & tìm kiếm ngữ nghĩa giữa 2 giai đoạn' },
      ],
      pageTag: '04 / 22',
    },
  },
  {
    itemType: 'slide',
    sortOrder: 6,
    displayLabel: '5',
    title: 'Xử lý PDF số hóa vs PDF scan (OCR) tiếng Việt',
    audioDurationSec: 38,
    transcript:
      'Trong thực tế ngân hàng, tài liệu PDF chia làm hai loại. Với PDF số hóa có sẵn text layer, thư viện PyMuPDF (fitz) đọc trực tiếp rất nhanh và chính xác. Với PDF scan chỉ chứa ảnh chụp văn bản có dấu đỏ, cần chuyển trang thành ảnh qua Pillow và nhận dạng ký tự quang học bằng pytesseract với gói ngôn ngữ tiếng Việt lang="vie".',
    slidePayload: {
      theme: 'comparison',
      kicker: 'XỬ LÝ TÀI LIỆU TIẾNG VIỆT',
      headline: 'Phân biệt Digital PDF và Scanned PDF',
      bullets: [
        { num: 'Digital PDF', title: 'Có sẵn lớp văn bản (text layer) — dùng PyMuPDF (fitz) trích xuất tức thì' },
        { num: 'Scanned PDF', title: 'Chỉ chứa hình ảnh — dùng Pillow + pytesseract với tham số lang="vie" để OCR' },
        { num: 'Rủi ro OCR', title: 'Sai một ký tự trong số hiệu Thông tư làm sai lệch hoàn toàn trích dẫn (Garbage in, garbage out)' },
      ],
      pageTag: '05 / 22',
    },
  },
  {
    itemType: 'slide',
    sortOrder: 7,
    displayLabel: '6',
    title: 'Làm sạch & Chuẩn hóa Unicode NFC tiếng Việt',
    audioDurationSec: 36,
    transcript:
      'Một lỗi kinh điển khi làm RAG tiếng Việt là trộn lẫn bảng mã tổ hợp (NFD) và dựng sẵn (NFC). Chuỗi "Hợp đồng tín dụng" ở dạng NFD sẽ không khớp khi tìm kiếm bằng chuẩn NFC. Ngoài ra, ta cần loại bỏ header, footer và số trang lặp lại ở mỗi trang PDF để các chunk không bị nhiễu thông tin không liên quan.',
    slidePayload: {
      theme: 'code',
      kicker: 'CHUẨN HÓA VĂN BẢN',
      headline: 'Chuẩn hóa Unicode NFC & Loại bỏ nhiễu',
      codeSnippet: `import unicodedata, re

def clean_vietnamese_text(raw: str) -> str:
    # 1. Chuẩn hóa về Unicode dựng sẵn (NFC)
    text = unicodedata.normalize("NFC", raw)
    # 2. Loại bỏ header/footer và khoảng trắng thừa
    text = re.sub(r"Trang\\s+\\d+\\s*/\\s*\\d+", "", text)
    return re.sub(r"\\s+", " ", text).strip()`,
      pageTag: '06 / 22',
    },
  },
  {
    itemType: 'slide',
    sortOrder: 8,
    displayLabel: '7',
    title: 'Trích xuất bảng biểu DOCX & Excel giữ cấu trúc',
    audioDurationSec: 34,
    transcript:
      'Với văn bản Word (.docx) ta sử dụng python-docx để duyệt qua cả đoạn văn và bảng biểu. Với file báo cáo Excel (.xlsx), openpyxl cho phép đọc từng sheet, giữ nguyên tiêu đề cột và chuyển từng dòng thành câu mô tả rõ nghĩa trước khi đưa vào bước chunking.',
    slidePayload: {
      theme: 'objectives',
      kicker: 'TÀI LIỆU VĂN PHÒNG',
      headline: 'Xử lý DOCX và Excel trong quy trình Ingest',
      bullets: [
        { num: 'DOCX', title: 'Thư viện python-docx trích xuất đoạn văn, tiêu đề và cấu trúc bảng biểu' },
        { num: 'Excel', title: 'Thư viện openpyxl đọc dữ liệu dạng bảng và chuyển đổi thành Markdown Table' },
        { num: 'Audit', title: 'Lưu metadata: tên file, số trang, tên sheet, điều khoản để trích dẫn chính xác' },
      ],
      pageTag: '07 / 22',
    },
  },
  {
    itemType: 'slide',
    sortOrder: 9,
    displayLabel: '8',
    title: 'Tổng kết & Chuẩn bị cho Buổi 4 (Chunking)',
    audioDurationSec: 29,
    transcript:
      'Tổng kết buổi 3: Chất lượng đầu vào quyết định hoàn toàn chất lượng đầu ra của hệ thống RAG. Hãy hoàn thành 20 câu trắc nghiệm trong mục Bài tập AI và xem Bài đọc để tải mã nguồn mẫu trước khi bước sang kỹ thuật Chunking ở buổi 4.',
    slidePayload: {
      theme: 'callout',
      kicker: 'TỔNG KẾT BUỔI 3',
      headline: 'Chất lượng trích xuất & làm sạch tiếng Việt quyết định 70% độ chính xác của RAG.',
      highlightBox:
        'Thực hành tiếp theo: Chạy notebook chuẩn hóa NFC + OCR trên bộ hồ sơ tín dụng mẫu trong mục Bài đọc.',
      pageTag: '08 / 22',
    },
  },
];

const LESSON3_QUESTIONS: Array<{
  slideIndex?: number; // 1-based slide sortOrder if tied to Hỏi trên lớp
  stem: string;
  options: QuestionOption[];
  correctOption: 'A' | 'B' | 'C' | 'D';
  explanation: string;
}> = [
  {
    slideIndex: 3, // Slide 2 (Mục tiêu buổi học)
    stem: 'Dựa trên các mục tiêu của buổi học, trình tự hợp lý để xây dựng phần xử lý dữ liệu cho một hệ thống RAG tiếng Việt là gì?',
    options: [
      { key: 'A', text: 'Chunking -> Xử lý loại tài liệu -> Làm sạch & Chuẩn hóa.' },
      { key: 'B', text: 'Làm sạch & Chuẩn hóa -> Chunking -> Xử lý loại tài liệu.' },
      { key: 'C', text: 'Xử lý loại tài liệu -> Chunking -> Làm sạch & Chuẩn hóa.' },
      { key: 'D', text: 'Xử lý loại tài liệu -> Làm sạch & Chuẩn hóa -> Chunking.' },
    ],
    correctOption: 'D',
    explanation: 'Trước hết cần đọc/trích xuất đúng từng loại tài liệu (PDF/DOCX/Excel), sau đó làm sạch & chuẩn hóa Unicode NFC rồi mới phân đoạn (Chunking).',
  },
  {
    slideIndex: 3, // Second question for Slide 2 (allows Đổi câu hỏi!)
    stem: 'Trong giai đoạn Ingest, bước xử lý nào là cần thiết trước khi có thể làm sạch và chuẩn hóa văn bản đối với tài liệu PDF scan?',
    options: [
      { key: 'A', text: 'Nhận dạng ký tự quang học (OCR)' },
      { key: 'B', text: 'Phân đoạn văn bản (Chunking)' },
      { key: 'C', text: 'Vector hóa văn bản (Embedding)' },
      { key: 'D', text: 'Nén file PDF để giảm dung lượng' },
    ],
    correctOption: 'A',
    explanation: 'PDF scan chỉ là ảnh chụp trang giấy nên bắt buộc phải qua bước OCR để chuyển hình ảnh thành chuỗi ký tự văn bản trước khi làm sạch.',
  },
  {
    slideIndex: 1, // Slide 1
    stem: 'Trong giai đoạn Ingest của luồng xử lý RAG, quy trình nào sau đây là đúng?',
    options: [
      { key: 'A', text: 'Tài liệu -> Embedding -> Chunking -> Lưu vào Vector DB.' },
      { key: 'B', text: 'Tài liệu -> Lưu vào Vector DB -> Chunking -> Embedding.' },
      { key: 'C', text: 'Tài liệu -> Chunking -> Embedding -> Lưu vào Vector DB.' },
      { key: 'D', text: 'Tài liệu -> Chunking -> Lưu vào Vector DB -> Embedding.' },
    ],
    correctOption: 'C',
    explanation: 'Tài liệu sau khi làm sạch phải được chia thành các chunk, chuyển từng chunk thành vector (Embedding) rồi mới lưu trữ vào Vector DB.',
  },
  {
    slideIndex: 7,
    stem: 'Tại sao việc loại bỏ header và footer lặp lại là một bước xử lý quan trọng trước khi thực hiện chunking?',
    options: [
      { key: 'A', text: 'Để giảm kích thước file lưu trữ cuối cùng.' },
      { key: 'B', text: 'Để tăng tốc độ của quá trình embedding vector.' },
      { key: 'C', text: 'Để tránh tạo ra các chunk chứa thông tin nhiễu, không liên quan.' },
      { key: 'D', text: 'Để đảm bảo văn bản tuân thủ chuẩn Unicode NFC.' },
    ],
    correctOption: 'C',
    explanation: 'Header/footer lặp lại ở mọi trang làm nhiễu ngữ nghĩa của các đoạn văn bản và gây sai lệch kết quả truy xuất tương đồng.',
  },
  {
    slideIndex: 6,
    stem: 'Một lỗi OCR làm sai một ký tự trong số hiệu Thông tư có thể làm toàn bộ trích dẫn vô nghĩa. Điều này minh họa cho nguyên tắc nào trong xử lý dữ liệu?',
    options: [
      { key: 'A', text: 'Tối ưu hóa tốc độ xử lý là quan trọng nhất.' },
      { key: 'B', text: 'Mọi mô hình ngôn ngữ đều có thể bịa đặt thông tin.' },
      { key: 'C', text: 'Chất lượng đầu vào quyết định chất lượng đầu ra (Garbage in, garbage out).' },
      { key: 'D', text: 'Chunking là kỹ năng quan trọng nhất trong RAG.' },
    ],
    correctOption: 'C',
    explanation: 'Nếu dữ liệu trích xuất đầu vào bị sai số hiệu văn bản, hệ thống truy xuất và LLM sẽ sinh ra trích dẫn sai lệch (Garbage in, garbage out).',
  },
  {
    stem: 'Sự khác biệt cốt lõi giữa một LLM thuần và một hệ thống RAG khi trả lời câu hỏi về quy định nội bộ là gì?',
    options: [
      { key: 'A', text: 'Hệ thống RAG trả lời nhanh hơn LLM thuần.' },
      { key: 'B', text: 'LLM thuần không thể hiểu được tiếng Việt.' },
      { key: 'C', text: 'LLM thuần dễ bịa đặt, còn RAG có thể trích dẫn nguồn.' },
      { key: 'D', text: 'Hệ thống RAG không cần đến mô hình ngôn ngữ lớn (LLM).' },
    ],
    correctOption: 'C',
    explanation: 'RAG truy tìm đoạn tài liệu nội bộ liên quan trước khi trả lời và đính kèm trích dẫn nguồn giúp kiểm chứng thông tin.',
  },
  {
    stem: 'Để trích xuất văn bản từ một tài liệu PDF chỉ chứa hình ảnh (PDF scan), phương pháp nào sau đây là phù hợp nhất?',
    options: [
      { key: 'A', text: 'Sử dụng kết hợp pytesseract và Pillow để thực hiện OCR.' },
      { key: 'B', text: 'Dùng thư viện PyMuPDF (fitz) để đọc trực tiếp text layer.' },
      { key: 'C', text: 'Sử dụng thư viện python-docx để chuyển đổi và đọc.' },
      { key: 'D', text: 'Dùng thư viện openpyxl để trích xuất dữ liệu dạng bảng.' },
    ],
    correctOption: 'A',
    explanation: 'PDF scan không có text layer nên cần dùng Pillow xử lý hình ảnh kết hợp pytesseract để nhận dạng ký tự quang học (OCR).',
  },
  {
    stem: 'Khả năng sinh câu trả lời kèm trích dẫn nguồn của hệ thống RAG hỗ trợ trực tiếp cho nguyên tắc nào trong kiểm toán?',
    options: [
      { key: 'A', text: 'Mọi kết luận phải có khả năng truy được về nguồn (audit trail).' },
      { key: 'B', text: 'Kiểm toán viên phải luôn giữ thái độ hoài nghi nghề nghiệp.' },
      { key: 'C', text: 'Đánh giá rủi ro và xác định mức độ trọng yếu.' },
      { key: 'D', text: 'Thu thập đầy đủ bằng chứng kiểm toán thích hợp.' },
    ],
    correctOption: 'A',
    explanation: 'Trích dẫn rõ tên văn bản, điều khoản và số trang đáp ứng trực tiếp yêu cầu truy vết nguồn gốc (audit trail).',
  },
  {
    stem: 'Khi xử lý một file PDF số hóa (digital PDF) có chứa lớp văn bản (text layer), thư viện nào cho phép trích xuất text nhanh và chính xác nhất?',
    options: [
      { key: 'A', text: 'pytesseract' },
      { key: 'B', text: 'Pillow' },
      { key: 'C', text: 'python-docx' },
      { key: 'D', text: 'PyMuPDF (fitz)' },
    ],
    correctOption: 'D',
    explanation: 'PyMuPDF (fitz) đọc trực tiếp text layer trong Digital PDF với tốc độ rất cao và giữ đúng thứ tự văn bản.',
  },
  {
    stem: 'Quá trình OCR một tài liệu tiếng Việt cho ra kết quả sai nhiều ký tự và mất dấu. Đâu là giải pháp cần kiểm tra và áp dụng đầu tiên?',
    options: [
      { key: 'A', text: 'Chuyển tài liệu sang định dạng .docx trước khi OCR.' },
      { key: 'B', text: 'Tăng kích thước của các chunk văn bản.' },
      { key: 'C', text: 'Chuẩn hóa Unicode về dạng NFD thay vì NFC.' },
      { key: 'D', text: 'Đảm bảo đã chỉ định gói ngôn ngữ tiếng Việt (ví dụ lang="vie").' },
    ],
    correctOption: 'D',
    explanation: 'Mặc định Tesseract chỉ dùng tiếng Anh; phải khai báo lang="vie" để nhận dạng đúng dấu thanh tiếng Việt.',
  },
  {
    stem: 'Phân tích quy trình xử lý cho thấy sự khác biệt cơ bản giữa PDF số hóa và PDF scan nằm ở bước nào?',
    options: [
      { key: 'A', text: 'Chuẩn hóa Unicode.' },
      { key: 'B', text: 'Loại bỏ header và footer.' },
      { key: 'C', text: 'Lưu trữ vào Vector DB.' },
      { key: 'D', text: 'Trích xuất văn bản thô ban đầu.' },
    ],
    correctOption: 'D',
    explanation: 'Digital PDF đọc trực tiếp text layer còn Scanned PDF phải chạy OCR; các bước làm sạch và chunking phía sau giống nhau.',
  },
  {
    stem: 'Làm thế nào kiến trúc RAG có thể biến một LLM (như GPT, Claude) thành "chuyên gia nội bộ" và giảm thiểu hiện tượng bịa đặt thông tin (hallucination)?',
    options: [
      { key: 'A', text: 'Bằng cách cung cấp ngữ cảnh từ tài liệu nội bộ đáng tin cậy.' },
      { key: 'B', text: 'Bằng cách huấn luyện lại LLM từ đầu với dữ liệu nội bộ.' },
      { key: 'C', text: 'Bằng cách tăng số lượng tham số của mô hình LLM.' },
      { key: 'D', text: 'Bằng cách chỉ cho phép người dùng đặt câu hỏi dạng đóng.' },
    ],
    correctOption: 'A',
    explanation: 'RAG bơm đúng các đoạn văn bản nội bộ đã truy xuất vào prompt làm ngữ cảnh ràng buộc cho LLM.',
  },
  {
    stem: 'Khi tìm kiếm chuỗi "Hợp đồng tín dụng", hệ thống không trả về kết quả dù văn bản chắc chắn có chuỗi này. Vấn đề kỹ thuật nào có khả năng gây ra lỗi này nhất?',
    options: [
      { key: 'A', text: 'File PDF bị lỗi không đọc được.' },
      { key: 'B', text: 'Kích thước chunk quá lớn.' },
      { key: 'C', text: 'Văn bản chưa được chuẩn hóa Unicode (NFC).' },
      { key: 'D', text: 'Header và footer chưa được loại bỏ.' },
    ],
    correctOption: 'C',
    explanation: 'Sự khác biệt giữa Unicode tổ hợp (NFD) và dựng sẵn (NFC) khiến hai chuỗi tiếng Việt nhìn giống hệt nhau nhưng khác mã byte.',
  },
  {
    stem: 'Trong kiến trúc RAG (Retrieval-Augmented Generation), Vector DB đóng vai trò là gì?',
    options: [
      { key: 'A', text: 'Công cụ để làm sạch và chuẩn hóa văn bản.' },
      { key: 'B', text: 'Điểm giao nhau giữa giai đoạn Ingest và Query.' },
      { key: 'C', text: 'Mô hình ngôn ngữ lớn (LLM) để sinh câu trả lời.' },
      { key: 'D', text: 'Thư viện để tách văn bản thành các đoạn (chunk).' },
    ],
    correctOption: 'B',
    explanation: 'Ingest ghi các vector chunk vào Vector DB, còn Query tìm kiếm trên chính Vector DB đó để lấy ngữ cảnh.',
  },
  {
    stem: 'Thư viện Python nào phù hợp nhất để đọc dữ liệu bảng tính từ tệp Excel (.xlsx) trong quy trình xử lý tài liệu RAG?',
    options: [
      { key: 'A', text: 'openpyxl' },
      { key: 'B', text: 'python-docx' },
      { key: 'C', text: 'pytesseract' },
      { key: 'D', text: 'PyMuPDF' },
    ],
    correctOption: 'A',
    explanation: 'openpyxl chuyên dụng để đọc và ghi dữ liệu các trang tính Excel (.xlsx) trong Python.',
  },
  {
    stem: 'Giai đoạn Ingest trong hệ thống RAG thường được thực thi theo cơ chế nào?',
    options: [
      { key: 'A', text: 'Chạy trực tuyến (online) mỗi khi có người dùng gửi câu hỏi.' },
      { key: 'B', text: 'Chạy ngoại tuyến (offline) khi nạp hoặc cập nhật tài liệu mới.' },
      { key: 'C', text: 'Chạy trên trình duyệt của người dùng bằng JavaScript.' },
      { key: 'D', text: 'Chỉ chạy sau khi LLM đã sinh xong câu trả lời.' },
    ],
    correctOption: 'B',
    explanation: 'Ingest được thực hiện ngoại tuyến khi nạp tài liệu vào kho tri thức để tối ưu độ trễ lúc người dùng truy vấn.',
  },
  {
    stem: 'Lưu trữ metadata (tên tệp, số trang, điều khoản) cùng với mỗi vector chunk mang lại lợi ích trực tiếp gì?',
    options: [
      { key: 'A', text: 'Giảm một nửa dung lượng lưu trữ của Vector DB.' },
      { key: 'B', text: 'Cho phép lọc nguồn và hiển thị trích dẫn chính xác trong câu trả lời.' },
      { key: 'C', text: 'Loại bỏ hoàn toàn nhu cầu dùng mô hình Embedding.' },
      { key: 'D', text: 'Tự động dịch tài liệu sang tiếng Anh.' },
    ],
    correctOption: 'B',
    explanation: 'Metadata giúp hệ thống trích dẫn đúng văn bản, số trang và hỗ trợ lọc theo phạm vi tài liệu.',
  },
  {
    stem: 'Vì sao nên chuyển bảng dữ liệu Excel sang định dạng Markdown Table hoặc câu mô tả có kèm tiêu đề cột trước khi Chunking?',
    options: [
      { key: 'A', text: 'Để tăng độ dài văn bản lên gấp đôi.' },
      { key: 'B', text: 'Để bảo toàn mối liên hệ ngữ nghĩa giữa tên cột và giá trị từng dòng.' },
      { key: 'C', text: 'Vì Vector DB chỉ đọc được file ảnh PNG.' },
      { key: 'D', text: 'Để mã hóa dữ liệu nhạy cảm.' },
    ],
    correctOption: 'B',
    explanation: 'Nếu mất tiêu đề cột, các con số rời rạc trong bảng sẽ mất ngữ cảnh và mô hình không hiểu ý nghĩa của chúng.',
  },
  {
    stem: 'Trong Python, hàm chuẩn nào được dùng để chuẩn hóa văn bản tiếng Việt sang dạng Unicode NFC?',
    options: [
      { key: 'A', text: 'unicodedata.normalize("NFC", text)' },
      { key: 'B', text: 're.normalize("UTF-8", text)' },
      { key: 'C', text: 'json.dumps(text, ensure_ascii=True)' },
      { key: 'D', text: 'os.path.normpath(text)' },
    ],
    correctOption: 'A',
    explanation: 'Module unicodedata tích hợp sẵn trong Python cung cấp hàm normalize("NFC", text) để đưa mọi ký tự tiếng Việt về chuẩn dựng sẵn.',
  },
  {
    stem: 'Trong giai đoạn Query của RAG, bước nào diễn ra ngay sau khi người dùng gửi câu hỏi?',
    options: [
      { key: 'A', text: 'Chạy OCR lại toàn bộ kho tài liệu PDF.' },
      { key: 'B', text: 'Chuyển câu hỏi thành vector Embedding và tìm các chunk tương đồng trong Vector DB.' },
      { key: 'C', text: 'Xóa toàn bộ bảng dữ liệu trong Vector DB.' },
      { key: 'D', text: 'Huấn luyện lại trọng số mô hình LLM.' },
    ],
    correctOption: 'B',
    explanation: 'Câu hỏi được biến đổi thành vector bằng cùng mô hình Embedding để truy xuất Top-K đoạn văn bản tương đồng nhất.',
  },
];

async function runSeed(): Promise<void> {
  const existing = await db.select({ value: count() }).from(courses);
  if (Number(existing[0]?.value ?? 0) > 0) {
    return;
  }

  // 1. Course
  const [course] = await db
    .insert(courses)
    .values({
      code: 'AgriBank26_V2',
      semester: 'Học kỳ 1',
      title: 'Ứng dụng AI và phân tích dữ liệu nâng cao - AgriBank (Version 2)',
      description: 'Ứng dụng AI và phân tích dữ liệu nâng cao - AgriBank (Version 2)',
    })
    .returning();

  // 2. Classes
  const [class1, class2] = await db
    .insert(classes)
    .values([
      {
        name: 'ArgiBank',
        description: null,
        studentCount: 78,
      },
      {
        name: 'Ứng dụng AI và phân tích dữ liệu nâng cao - AgriBank',
        description: null,
        studentCount: 95,
      },
    ])
    .returning();

  await db.insert(courseClasses).values([
    { courseId: course.id, classId: class1.id },
    { courseId: course.id, classId: class2.id },
  ]);

  // 3. Seed Students + Enrollments + Grade Records
  const insertedUsers = await db
    .insert(users)
    .values(
      SEED_STUDENTS.map((s) => ({
        uid: s.uid,
        email: s.email,
        fullName: `${s.lastName} ${s.firstName}`.trim(),
        studentCode: s.studentCode,
        activeRole: 'student',
      })),
    )
    .returning();

  const userByUid = new Map(insertedUsers.map((u) => [u.uid, u]));

  await db.insert(enrollments).values(
    SEED_STUDENTS.map((s) => ({
      classId: class1.id,
      userId: userByUid.get(s.uid)!.id,
      studentCode: s.studentCode,
      lastName: s.lastName,
      firstName: s.firstName,
    })),
  );

  await db.insert(gradeRecords).values(
    SEED_STUDENTS.map((s) => ({
      courseId: course.id,
      classId: class1.id,
      userId: userByUid.get(s.uid)!.id,
      selfStudyScore: s.selfStudy,
      quizAvgScore: s.quizAvg,
      slidesCompleted: s.slidesDone,
      totalSlides: 22,
    })),
  );

  // 4. AI Materials & Assistants (Modules 1..10)
  const moduleDefs = [
    {
      num: '01',
      short: '1',
      file: '01_Vibe_Coding_Foundations.pdf',
      size: '1.84 MB',
      topic: 'Tư duy Vibe Coding & Thiết kế hệ thống AI',
      reading: `<p><strong>Tài liệu buổi 1:</strong></p><ol><li><a href="https://docs.python.org/3/" target="_blank" rel="noopener noreferrer">1) Notes nội dung buổi học số 1</a></li><li><a href="https://docs.python.org/3/tutorial/" target="_blank" rel="noopener noreferrer">2) Bài thực hành buổi 1 — Thiết lập môi trường AI</a></li></ol>`,
    },
    {
      num: '02',
      short: '2',
      file: '02_Prompt_Engineering_Agentic.pdf',
      size: '2.12 MB',
      topic: 'Kỹ thuật Prompt Engineering & Agentic Workflow',
      reading: `<p><strong>Tài liệu buổi 2:</strong></p><ol><li><a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">1) Tài liệu chuẩn hóa Prompt hệ thống</a></li><li><a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">2) Bài thực hành buổi 2</a></li></ol>`,
    },
    {
      num: '03',
      short: '3',
      file: '03_RAG_Document_Processing_VN.pdf',
      size: '2.65 MB',
      topic: 'RAG là gì & Document Processing tài liệu tiếng Việt',
      reading: `<p><strong>Bài thực hành 3:</strong> <a href="https://docs.python.org/3/library/unicodedata.html" target="_blank" rel="noopener noreferrer">Link tài liệu chuẩn hóa Unicode NFC</a></p><p><strong>Video hướng dẫn:</strong> <a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">Link hướng dẫn xây dựng Pipeline Ingest</a></p><p><strong>Bộ dữ liệu mẫu:</strong> Hồ sơ quy định tín dụng &amp; Thông tư 41 (PDF số hóa &amp; PDF scan).</p>`,
    },
    {
      num: '04',
      short: '4',
      file: '04_Chunking_Strategies_Vietnamese.pdf',
      size: '1.92 MB',
      topic: 'Chiến lược Chunking: Fixed-size, Semantic & Hierarchical',
      reading: `<p><strong>Tài liệu buổi 4:</strong></p><ol><li><a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">1) Notes chiến lược Chunking tiếng Việt</a></li><li><a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">2) Bài thực hành buổi 4</a></li></ol>`,
    },
    {
      num: '05',
      short: '5',
      file: '05_Embedding_VectorDB_Chroma.pdf',
      size: '2.30 MB',
      topic: 'Embedding & Vector Database (ChromaDB / pgvector)',
      reading: `<p><strong>Tài liệu buổi 5:</strong></p><ol><li><a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">1) Notes nội dung buổi học số 5</a></li><li><a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">2) Bài thực hành buổi 5</a></li><li><a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">3) Video hướng dẫn thực hành</a></li><li><a href="https://ai.google.dev/gemini-api/docs" target="_blank" rel="noopener noreferrer">4) Link code bài tập buổi 5 (06_mẫu.zip)</a></li></ol>`,
    },
    {
      num: '06',
      short: '6',
      file: '06_Hybrid_Search_Reranking.pdf',
      size: '1.76 MB',
      topic: 'Hybrid Search (BM25 + Dense Vector) & Reranking',
      reading: `<p><strong>Tài liệu buổi 6:</strong> Kết hợp tìm kiếm từ khóa BM25 với tìm kiếm ngữ nghĩa Vector.</p>`,
    },
    {
      num: '07',
      short: '7',
      file: '07_RAG_Evaluation_Audit_Trail.pdf',
      size: '1.48 MB',
      topic: 'Đánh giá hệ thống RAG (RAGAS) & Audit Trail',
      reading: `<p><strong>Tài liệu buổi 7:</strong> Các chỉ số Faithfulness, Answer Relevance và Context Precision.</p>`,
    },
    {
      num: '08',
      short: '8',
      file: '08_AI_Agent_Tool_Calling.pdf',
      size: '2.04 MB',
      topic: 'Xây dựng AI Agent & Function Calling cho Nghiệp vụ Ngân hàng',
      reading: `<p><strong>Tài liệu buổi 8:</strong> Thiết kế công cụ tra cứu lãi suất, hạn mức và kiểm tra tuân thủ.</p>`,
    },
    {
      num: '09',
      short: '9',
      file: '09_SQL_Agent_Analytics.pdf',
      size: '1.63 MB',
      topic: 'Text-to-SQL Agent & Phân tích dữ liệu tự động',
      reading: `<p><strong>Tài liệu buổi 9:</strong> Sinh truy vấn SQL an toàn với quyền read-only và kiểm tra schema.</p>`,
    },
    {
      num: '10',
      short: '10',
      file: '10_Knowledge_Graph_Neo4j.pdf',
      size: '1.05 MB',
      topic: 'GraphRAG & Knowledge Graph với Neo4j',
      reading: `<p><strong>Tài liệu buổi 10:</strong> Biểu diễn quan hệ khách hàng, tài sản bảo đảm và rủi ro tín dụng bằng đồ thị tri thức.</p>`,
    },
  ];

  const insertedMaterials = await db
    .insert(materials)
    .values(
      moduleDefs.map((m) => ({
        courseId: course.id,
        kind: 'ai',
        title: `Module 3 - Bài ${m.short}`,
        description: null,
        fileName: m.file,
        fileSizeLabel: m.size,
        ingestionStatus: 'uploaded',
      })),
    )
    .returning();

  const insertedAssistants = await db
    .insert(assistants)
    .values(
      moduleDefs.map((m, idx) => ({
        courseId: course.id,
        materialId: insertedMaterials[idx].id,
        title: `Module 3 - Bài ${m.num}`,
        description: `Module 3 - Bài ${m.short}`,
        sortOrder: idx + 1,
        readingHtml: m.reading,
      })),
    )
    .returning();

  // 5. Seed Slides & Questions for all assistants (Lesson 3 gets the complete detailed deck + 20 questions!)
  const assistant3 = insertedAssistants[2]; // Module 3 - Bài 03

  const lesson3InsertedItems = await db
    .insert(assistantItems)
    .values(
      LESSON3_SLIDES.map((s) => ({
        assistantId: assistant3.id,
        itemType: s.itemType,
        sortOrder: s.sortOrder,
        displayLabel: s.displayLabel,
        title: s.title,
        slidePayload: s.slidePayload,
        audioDurationSec: s.audioDurationSec,
        transcript: s.transcript,
      })),
    )
    .returning();

  const itemBySortOrder = new Map(lesson3InsertedItems.map((i) => [i.sortOrder, i]));

  const insertedL3Questions = await db
    .insert(questions)
    .values(
      LESSON3_QUESTIONS.map((q) => ({
        assistantId: assistant3.id,
        assistantItemId: q.slideIndex ? itemBySortOrder.get(q.slideIndex)?.id ?? null : null,
        questionSetTitle: 'Bộ đề chuẩn - RAG & Xử lý tài liệu Việt',
        stem: q.stem,
        options: q.options,
        correctOption: q.correctOption,
        explanation: q.explanation,
      })),
    )
    .returning();

  // Seed starter slides & questions for other modules so every single lesson is interactive!
  for (let i = 0; i < insertedAssistants.length; i++) {
    if (i === 2) continue;
    const asst = insertedAssistants[i];
    const def = moduleDefs[i];

    const [s1, s2, s3] = await db
      .insert(assistantItems)
      .values([
        {
          assistantId: asst.id,
          itemType: 'slide',
          sortOrder: 1,
          displayLabel: '1',
          title: `Tổng quan ${asst.title}: ${def.topic}`,
          audioDurationSec: 25,
          transcript: `Chào mừng anh chị đến với ${asst.title}: ${def.topic}. Trong bài học này, chúng ta sẽ tìm hiểu kiến trúc cốt lõi, các tình huống ứng dụng thực tế tại Agribank và quy trình triển khai từng bước.`,
          slidePayload: {
            theme: 'cover',
            moduleTag: 'MODULE 3',
            sessionTag: `BUỔI ${def.short}`,
            headline: 'Vibe Coding & AI Chatbot',
            subtitle: def.topic,
            kicker: 'CHƯƠNG TRÌNH ĐÀO TẠO ỨNG DỤNG AI VÀ PHÂN TÍCH DỮ LIỆU NÂNG CAO',
            pageTag: '01 / 03',
          },
        },
        {
          assistantId: asst.id,
          itemType: 'slide',
          sortOrder: 2,
          displayLabel: '2',
          title: `Mục tiêu chính — ${asst.title}`,
          audioDurationSec: 30,
          transcript: `Sau khi hoàn thành ${asst.title}, học viên sẽ nắm vững các khái niệm trọng tâm về ${def.topic}, phân tích được ưu nhược điểm của từng phương pháp và áp dụng ngay vào bài tập thực hành.`,
          slidePayload: {
            theme: 'objectives',
            kicker: 'MỤC TIÊU BÀI HỌC',
            headline: 'Sau buổi học này, bạn sẽ...',
            bullets: [
              { num: '1', title: `Nắm vững nền tảng lý thuyết và quy trình của ${def.topic}` },
              { num: '2', title: 'Thực hành triển khai trực tiếp trên dữ liệu nghiệp vụ ngân hàng' },
              { num: '3', title: 'Đánh giá chất lượng đầu ra và tối ưu hóa độ chính xác hệ thống' },
            ],
            pageTag: '02 / 03',
          },
        },
        {
          assistantId: asst.id,
          itemType: 'slide',
          sortOrder: 3,
          displayLabel: '3',
          title: `Ứng dụng thực tế — ${def.topic}`,
          audioDurationSec: 28,
          transcript: `Trong môi trường doanh nghiệp ngân hàng, ${def.topic} giúp tự động hóa quy trình kiểm tra hồ sơ, tra cứu quy định chính xác và đảm bảo tính minh bạch dữ liệu.`,
          slidePayload: {
            theme: 'callout',
            kicker: 'ỨNG DỤNG DOANH NGHIỆP',
            headline: `${def.topic} tạo nền tảng vận hành AI an toàn và kiểm soát được rủi ro.`,
            highlightBox: `Mọi kết quả sinh ra bởi AI đều cần có khả năng kiểm chứng và đối chiếu nguồn gốc rõ ràng.`,
            pageTag: '03 / 03',
          },
        },
      ])
      .returning();

    await db.insert(questions).values([
      {
        assistantId: asst.id,
        assistantItemId: s2.id,
        questionSetTitle: `Bộ đề ${asst.title}`,
        stem: `Mục tiêu trọng tâm khi áp dụng "${def.topic}" trong hệ thống AI doanh nghiệp là gì?`,
        options: [
          { key: 'A', text: 'Tăng tính chính xác, khả năng kiểm chứng và hiệu quả xử lý nghiệp vụ.' },
          { key: 'B', text: 'Thay thế hoàn toàn các quy định kiểm soát nội bộ.' },
          { key: 'C', text: 'Chỉ phục vụ mục đích hiển thị giao diện.' },
          { key: 'D', text: 'Bỏ qua bước làm sạch và đánh giá dữ liệu.' },
        ],
        correctOption: 'A',
        explanation: `Mục tiêu cốt lõi của ${def.topic} là nâng cao độ chính xác và khả năng kiểm chứng trong vận hành thực tế.`,
      },
      {
        assistantId: asst.id,
        assistantItemId: s3.id,
        questionSetTitle: `Bộ đề ${asst.title}`,
        stem: `Yếu tố nào cần được ưu tiên hàng đầu khi triển khai ${def.topic} với dữ liệu nội bộ Agribank?`,
        options: [
          { key: 'A', text: 'Bảo mật dữ liệu, trích dẫn nguồn minh bạch và kiểm thử định kỳ.' },
          { key: 'B', text: 'Tải toàn bộ dữ liệu mật lên công cụ công khai không kiểm soát.' },
          { key: 'C', text: 'Không cần theo dõi phản hồi người dùng.' },
          { key: 'D', text: 'Sử dụng một cấu hình duy nhất cho mọi loại dữ liệu.' },
        ],
        correctOption: 'A',
        explanation: 'An toàn thông tin, minh bạch nguồn gốc và giám sát chất lượng là yêu cầu bắt buộc trong tài chính ngân hàng.',
      },
    ]);
    void s1;
  }

  // 6. Seed Quiz Attempts (matching Tuấn 6.5 and Hoàng anh Nguyễn 9.3 visible in the video!)
  const tuan = userByUid.get('seed_st_11')!;
  const hoangAnh = userByUid.get('seed_st_12')!;
  const thuyDung = userByUid.get('seed_st_09')!;
  const tranInc = userByUid.get('seed_st_10')!;
  const ngocDiep = userByUid.get('seed_st_01')!;

  await db.insert(quizAttempts).values([
    {
      userId: tuan.id,
      assistantId: assistant3.id,
      classId: class1.id,
      startedAt: new Date('2026-08-05T08:30:00Z'),
      submittedAt: new Date('2026-08-05T08:52:00Z'),
      score: 6.5,
      totalQuestions: 20,
      correctCount: 13,
      status: 'submitted',
      answers: {},
    },
    {
      userId: hoangAnh.id,
      assistantId: assistant3.id,
      classId: class1.id,
      startedAt: new Date('2026-08-03T14:10:00Z'),
      submittedAt: new Date('2026-08-03T14:35:00Z'),
      score: 9.3,
      totalQuestions: 20,
      correctCount: 19,
      status: 'submitted',
      answers: {},
    },
    {
      userId: thuyDung.id,
      assistantId: insertedAssistants[0].id,
      classId: class1.id,
      startedAt: new Date('2026-08-02T09:00:00Z'),
      submittedAt: new Date('2026-08-02T09:20:00Z'),
      score: 10,
      totalQuestions: 20,
      correctCount: 20,
      status: 'submitted',
      answers: {},
    },
    {
      userId: tranInc.id,
      assistantId: insertedAssistants[1].id,
      classId: class1.id,
      startedAt: new Date('2026-08-02T10:15:00Z'),
      submittedAt: new Date('2026-08-02T10:40:00Z'),
      score: 9.34,
      totalQuestions: 20,
      correctCount: 19,
      status: 'submitted',
      answers: {},
    },
    {
      userId: ngocDiep.id,
      assistantId: assistant3.id,
      classId: class1.id,
      startedAt: new Date('2026-08-04T15:00:00Z'),
      submittedAt: new Date('2026-08-04T15:30:00Z'),
      score: 8.5,
      totalQuestions: 20,
      correctCount: 17,
      status: 'submitted',
      answers: {},
    },
  ]);

  // 7. Seed a Cold Call session for Thống kê trả lời
  if (insertedL3Questions[0]) {
    await db.insert(coldCallSessions).values({
      assistantId: assistant3.id,
      classId: class1.id,
      questionId: insertedL3Questions[0].id,
      targetUserId: null,
      targetLabel: 'Tất cả (78 sinh viên)',
      durationSec: 20,
      totalResponded: 64,
      correctResponded: 53,
      optionCounts: { A: 4, B: 3, C: 4, D: 53 },
    });
  }

  // 8. Seed Chat Feedback example so moderation table can be tested immediately
  const [sampleMsg] = await db
    .insert(chatMessages)
    .values({
      userId: ngocDiep.id,
      assistantId: assistant3.id,
      assistantItemId: lesson3InsertedItems[2].id,
      role: 'assistant',
      content: 'Kiến trúc RAG gồm 2 giai đoạn Ingest và Query giúp tra cứu tài liệu nội bộ trước khi trả lời.',
    })
    .returning();

  await db.insert(chatFeedback).values([
    {
      messageId: sampleMsg.id,
      userId: ngocDiep.id,
      classId: class1.id,
      assistantId: assistant3.id,
      assistantItemId: lesson3InsertedItems[2].id,
      slideLabel: 'Slide 2 / 22',
      reasons: ['Cần thêm ví dụ', 'Cần hướng dẫn từng bước'],
      comment: 'Mong AI cho thêm ví dụ cụ thể về trích dẫn Thông tư 41 của Agribank.',
      status: 'open',
      handlerName: null,
    },
  ]);

  void eq;
}
