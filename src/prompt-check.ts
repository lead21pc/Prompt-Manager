import type { Pair } from './settings';

export interface PromptMeasures {
  chars: number;
  lines: number;
  blanks: string[];
  repeated: { text: string; lines: number[] }[];
  absolutes: number[];
}
/** Facts a person can use when checking by hand. Nothing here judges whether the prompt is good. */
export function measurePrompt(text: string): PromptMeasures {
  const lines = text.replace(/\r\n/g, '\n').split('\n'),
    seen = new Map<string, { text: string; lines: number[] }>();
  lines.forEach((line, i) => {
    const key = line
      .trim()
      .replace(/^([-*+#>]+|\d+[.)])\s+/, '')
      .toLocaleLowerCase();
    if (key.length < 20) return;
    const entry = seen.get(key) || { text: line.trim(), lines: [] };
    entry.lines.push(i + 1);
    seen.set(key, entry);
  });
  return {
    chars: text.length,
    lines: lines.length,
    blanks: [
      ...new Set(text.match(/\{\{[^{}\n]+\}\}|\[[\p{Lu}][\p{Lu}\p{N}_ ]+\]|<[\p{Lu}][\p{Lu}\p{N}_ ]+>/gu) || []),
    ],
    repeated: [...seen.values()].filter(entry => entry.lines.length > 1),
    absolutes: lines.flatMap((line, i) =>
      /(?<![\p{L}\p{N}])(luôn|không bao giờ|tuyệt đối|mọi lúc|always|never|under no circumstances)(?![\p{L}\p{N}])/iu.test(
        line,
      )
        ? [i + 1]
        : [],
    ),
  };
}

/** Each question is worded so that "fine" always means no problem was found. */
export const QUESTIONS: { id: string; ask: Pair; look: Pair; pair?: boolean }[] = [
  {
    id: 'goal',
    ask: ['Mục tiêu rõ ngay', 'The goal is clear at once'],
    look: [
      'Đọc một lượt là biết model phải làm ra cái gì, cho ai.',
      'One reading tells you what the model must produce, and for whom.',
    ],
  },
  {
    id: 'conflict',
    ask: ['Không có hai câu chống nhau', 'No two rules contradict each other'],
    look: [
      'Tìm hai câu không thể cùng làm theo, ví dụ “trả lời ngắn” và “giải thích đầy đủ”.',
      'Look for two rules that cannot both be followed, such as “be brief” and “explain fully”.',
    ],
  },
  {
    id: 'owner',
    ask: ['Mỗi việc do một quy tắc quản', 'Each decision belongs to one rule'],
    look: [
      'Cùng một việc được nhắc ở nhiều chỗ thì sửa một chỗ sẽ sót chỗ kia.',
      'When several places cover the same decision, fixing one leaves the others behind.',
    ],
  },
  {
    id: 'trigger',
    ask: ['Biết khi nào quy tắc áp dụng', 'It is clear when each rule applies'],
    look: [
      'Xem kỹ các câu “luôn” và “không bao giờ”: chúng có nên bật ở mọi câu trả lời không?',
      'Check every “always” and “never”: should it really apply to every answer?',
    ],
  },
  {
    id: 'missing',
    ask: ['Biết làm gì khi thiếu thông tin', 'It says what to do when information is missing'],
    look: ['Hỏi lại, nói không biết, hay tự giả định?', 'Ask back, say it does not know, or make an assumption?'],
  },
  {
    id: 'output',
    ask: ['Dạng kết quả rõ ràng', 'The output format is clear'],
    look: ['Độ dài, định dạng, ngôn ngữ, thứ tự các phần.', 'Length, format, language, order of the parts.'],
  },
  {
    id: 'examples',
    ask: ['Ví dụ khớp với quy tắc', 'Examples follow the rules'],
    look: [
      'Model thường bắt chước ví dụ nhiều hơn làm theo lời dặn.',
      'Models often copy an example more closely than they follow a rule.',
    ],
  },
  {
    id: 'blanks',
    ask: ['Không còn chỗ trống bỏ quên', 'No blanks were forgotten'],
    look: [
      'Các chỗ như {{tên}} hoặc [ĐIỀN VÀO] đã được điền hoặc cố ý để lại.',
      'Places such as {{name}} or [FILL IN] are filled or left on purpose.',
    ],
  },
  {
    id: 'lost',
    pair: true,
    ask: ['Không mất bảo đảm so với bản B', 'No guarantee was lost compared with B'],
    look: [
      'Đối chiếu theo ý nghĩa, không theo từ khóa: điều kiện, ngoại lệ, mức ưu tiên.',
      'Compare meaning, not keywords: conditions, exceptions, priority.',
    ],
  },
];
