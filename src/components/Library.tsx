import React from 'react';
import { useUi } from '../settings';
import type { Pair } from '../settings';

const FAQ: [question: Pair, answer: Pair][] = [
  [['Changelog để làm gì?', 'What is a changelog for?'], ['Trả lời “câu chữ nào đã đổi”. Khi model bắt đầu trả lời khác đi, bạn mở changelog để biết nên nghi câu nào trước.', 'It answers which words changed. When answers start to differ, it tells you which sentence to suspect first.']],
  [['Rationale khác changelog ở đâu?', 'How does a rationale differ?'], ['Rationale trả lời “vì sao”: lỗi nào dẫn tới câu này, phần nào đang phụ trách, và vì sao sửa nhỏ hơn chưa đủ. Changelog có mỗi phiên bản một mục; rationale chỉ viết khi thiết kế đổi.', 'It answers why: which failure led here, which part owns it, and why a smaller fix was not enough. A changelog has an entry per version; a rationale is written only when the design changes.']],
  [['Còn audit?', 'And an audit?'], ['Audit trả lời “bảo đảm nào đã đổi”. Hai bản có thể khác nhiều chữ mà cùng nghĩa, hoặc chỉ mất một điều kiện mà hỏng cả quy tắc.', 'It answers which guarantees changed. Two versions can differ in many words yet mean the same, or lose one condition and break a rule.']],
  [['Tự viết một mục changelog thế nào?', 'How do I write an entry?'], ['Ghi theo bốn nhóm: đã thêm, thay đổi, đã bỏ, đã sửa. Mỗi dòng nêu quy tắc và phạm vi, trích nguyên câu nếu ngắn. Kết bằng ranh giới kiểm chứng: đã đo gì, đã thử gì, chưa thử gì.', 'Use four groups: added, changed, removed, fixed. Each line names the rule and its scope, quoting it if short. End with the verification boundary: what was measured, what was tested, what was not.']],
  [['Nhờ app viết thì app làm gì?', 'What does the app write for me?'], ['So sánh hai bản rồi ghi lại. App gửi phần khác nhau cho model bạn đã cấu hình và nhận về bản nháp. Số ký tự, mã SHA-256 và kiểu xuống dòng do app tự đo. Mục chỉ được duyệt khi bạn bấm duyệt, và trạng thái thử luôn bắt đầu là “chưa chạy”.', 'Compare two versions and record the change. The app sends the difference to the model you set up and gets a draft. Character counts, SHA-256 and line endings are measured by the app. An entry is accepted only when you accept it, and its test status always starts as “not run”.']],
  [['Đọc một mục changelog theo thứ tự nào?', 'In what order do I read an entry?'], ['Xem phần đã bỏ trước, vì mất một bảo vệ thường khó nhận ra nhất. Rồi tới thay đổi, đã thêm, và cuối cùng là ranh giới kiểm chứng để biết nên tin đến đâu.', 'Read what was removed first, since a lost guard is the hardest to notice. Then changed, then added, and last the verification boundary, to know how far to trust it.']],
  [['Vì sao “chưa chạy” lại quan trọng?', 'Why does “not run” matter?'], ['Đọc câu chữ chỉ cho biết quy tắc nói gì. Model có làm theo hay không phải thử mới biết.', 'Reading shows what a rule says. Only a test shows whether the model follows it.']],
];
export default function Library() {
  const { say } = useUi();
  return <section className="box">{FAQ.map(([question, answer], i) => <details key={i} open={i === 0}><summary>{say(question)}</summary><p>{say(answer)}</p></details>)}</section>;
}
