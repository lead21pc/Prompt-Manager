import type { Pair } from './settings';

export interface Guide {
  id: string;
  name: Pair;
  lead: Pair;
  steps: [Pair, Pair][];
  template?: Pair;
  reading?: Pair;
}
/** Original text. No line of anyone's instructions is quoted here; the project notes describe structure only. */
export const GUIDES: Guide[] = [
  {
    id: 'changelog',
    name: ['Changelog', 'Changelog'],
    lead: [
      'Changelog trả lời một câu: chữ nào đã đổi. Khi model bắt đầu trả lời khác đi, nó cho biết nên nghi câu nào trước.',
      'A changelog answers one question: which words changed. When answers start to differ, it tells you which sentence to suspect first.',
    ],
    steps: [
      [
        ['So hai bản có thật', 'Compare two real versions'],
        [
          'Đừng viết theo trí nhớ. Mở tab So sánh, chọn bản cũ và bản mới, rồi bấm “Ghi Change”. App giữ mã của cả hai bản làm căn cứ.',
          'Do not write from memory. Open Compare, choose the old and the new version, and press “Record change”. The app keeps the identity of both as evidence.',
        ],
      ],
      [
        ['Xếp vào bốn nhóm', 'Use four groups'],
        [
          'Đã thêm, thay đổi, đã bỏ, đã sửa. “Đã sửa” chỉ dùng khi bạn có bằng chứng về lỗi. Không chắc thì ghi vào “thay đổi”.',
          'Added, changed, removed, fixed. Use “fixed” only when you have evidence of the fault. If unsure, write “changed”.',
        ],
      ],
      [
        ['Mỗi dòng một quy tắc', 'One rule per line'],
        [
          'Nêu quy tắc, phạm vi, rồi khác biệt ở điều kiện, ngoại lệ hay mức ưu tiên. “Sửa mục trả lời” không giúp ai tìm ra lỗi.',
          'Name the rule, its scope, and what differs in its trigger, exception or priority. “Edited the answer section” helps nobody find a fault.',
        ],
      ],
      [
        ['Kết bằng ranh giới kiểm chứng', 'End with the verification boundary'],
        [
          'Ghi đã đo gì, đã thử gì, chưa thử gì. Đếm ký tự là đã đo. Model có làm theo hay không là chuyện khác, phải thử.',
          'State what was measured, what was tested and what was not. A character count is measured. Whether a model obeys is a separate matter and needs a test.',
        ],
      ],
    ],
    template: [
      '## v1.1 (ngày)\n\n### Đã thêm\n- [Quy tắc]: áp dụng khi [điều kiện], trừ [ngoại lệ].\n\n### Thay đổi\n- [Quy tắc]: trước là [cũ], giờ là [mới].\n\n### Đã bỏ\n- [Quy tắc]: [cố ý bỏ, hoặc đã nhập vào quy tắc nào].\n\n### Đã sửa\n- [Lỗi có bằng chứng]: [câu gây lỗi] đổi thành [câu mới].\n\n### Kiểm chứng\n- Đã đo: [số ký tự, giới hạn].\n- Đã thử: [câu hỏi thử và kết quả thấy được].\n- Chưa chạy: [phần còn lại].\n',
      '## v1.1 (date)\n\n### Added\n- [Rule]: applies when [trigger], except [exception].\n\n### Changed\n- [Rule]: was [old], now [new].\n\n### Removed\n- [Rule]: [dropped on purpose, or merged into which rule].\n\n### Fixed\n- [Fault with evidence]: [sentence that caused it] became [new sentence].\n\n### Verification\n- Measured: [characters, limit].\n- Tested: [test prompt and the result seen].\n- Not run: [everything else].\n',
    ],
    reading: [
      'Đọc phần đã bỏ trước, vì mất một bảo vệ là khó nhận ra nhất. Rồi tới thay đổi, đã thêm, và cuối cùng là kiểm chứng để biết nên tin đến đâu.',
      'Read what was removed first, since a lost guard is the hardest to notice. Then changed, then added, and last the verification, to know how far to trust it.',
    ],
  },
  {
    id: 'rationale',
    name: ['Rationale', 'Rationale'],
    lead: [
      'Rationale trả lời: vì sao có câu này. Nó giữ cho người sau, kể cả chính bạn, khỏi xóa một câu trông thừa nhưng đang chặn một lỗi có thật.',
      'A rationale answers why a sentence exists. It keeps the next person, including you, from deleting a line that looks spare but blocks a real failure.',
    ],
    steps: [
      [
        ['Bắt đầu từ lỗi', 'Start from the failure'],
        [
          'Chép lại câu hỏi đã gửi, câu trả lời sai và điều bạn mong đợi. Không có lỗi cụ thể thì chưa cần quy tắc mới.',
          'Copy the prompt you sent, the wrong answer, and what you expected. Without a concrete failure you do not need a new rule yet.',
        ],
      ],
      [
        ['Tìm quy tắc đang phụ trách', 'Find the rule already in charge'],
        [
          'Thường đã có một câu lo việc đó nhưng viết chưa rõ. Sửa câu ấy trước, vì thêm câu thứ hai tạo ra hai chủ cho một việc.',
          'There is often a sentence that covers it but is unclear. Fix that one first: a second sentence gives one decision two owners.',
        ],
      ],
      [
        ['Nói vì sao sửa nhỏ hơn chưa đủ', 'Say why a smaller fix is not enough'],
        [
          'Ghi một cách nhỏ hơn đã cân nhắc và nó hỏng ở đâu.',
          'Record one smaller option you considered and where it fails.',
        ],
      ],
      [
        ['Nêu cái giá', 'Name the cost'],
        [
          'Mỗi quy tắc tốn ký tự và có thể bật nhầm lúc. Ghi lúc nào nó không nên bật, và điều gì khiến bạn sẵn sàng bỏ nó.',
          'Every rule costs characters and can fire at the wrong time. Say when it should stay quiet, and what would make you drop it.',
        ],
      ],
    ],
    template: [
      '# Vì sao có [quy tắc]\n\n## Lỗi dẫn tới\nCâu hỏi: …\nCâu trả lời sai: …\nMong đợi: …\n\n## Quy tắc nào đang phụ trách\n…\n\n## Đã cân nhắc\n- [Cách nhỏ hơn]: chưa đủ vì …\n\n## Cái giá\n- Tốn … ký tự. Không nên bật khi …\n- Bỏ được khi …\n',
      '# Why [rule] exists\n\n## The failure\nPrompt: …\nWrong answer: …\nExpected: …\n\n## Rule already in charge\n…\n\n## Considered\n- [Smaller option]: not enough because …\n\n## Cost\n- Uses … characters. Should stay quiet when …\n- Can go when …\n',
    ],
    reading: [
      'Chỉ viết khi thiết kế đổi, không viết cho mỗi lần sửa chữ. Đọc nó trước khi định xóa một câu.',
      'Write one when the design changes, not for every edit. Read it before you delete a sentence.',
    ],
  },
  {
    id: 'audit',
    name: ['Audit', 'Audit'],
    lead: [
      'Audit trả lời: bảo đảm nào đã đổi. Hai bản có thể khác nhiều chữ mà cùng nghĩa, hoặc chỉ mất một điều kiện mà hỏng cả quy tắc.',
      'An audit answers which guarantees changed. Two versions can differ in many words and mean the same, or lose one condition and break a rule.',
    ],
    steps: [
      [
        ['Đọc theo nghĩa', 'Read for meaning'],
        [
          'Với mỗi quy tắc, ghi: khi nào bật, ngoại lệ, mức ưu tiên, và hành vi nó hứa.',
          'For each rule, note when it fires, its exceptions, its priority, and the behaviour it promises.',
        ],
      ],
      [
        ['Lần theo đường dẫn tới lỗi', 'Trace the path to a failure'],
        [
          'Từ câu chữ, tới cách model có thể hiểu, tới hậu quả. Không lần được thì đó là sở thích, không phải phát hiện.',
          'From the wording, to how a model could read it, to the result. If you cannot trace it, it is a preference, not a finding.',
        ],
      ],
      [
        ['Phân loại', 'Classify'],
        [
          'Xung đột quy tắc, mất bảo đảm, rủi ro, đánh đổi có chủ đích, nén giữ nghĩa, mơ hồ, hay chỉ đổi định dạng. Không có phát hiện nào cũng là kết quả hợp lệ.',
          'Rule conflict, lost guarantee, risk, deliberate trade-off, shorter with the same meaning, ambiguity, or format only. No findings is a valid result.',
        ],
      ],
      [
        ['Kèm một phép thử', 'Attach a test'],
        [
          'Mỗi phát hiện cần một câu hỏi thử và dấu hiệu thấy được để biết nó đúng hay sai.',
          'Each finding needs a test prompt and a visible sign that would settle it.',
        ],
      ],
    ],
    template: [
      '## Phát hiện 1: [một câu]\n- Loại: …\n- Trích: “…”\n- Dẫn tới lỗi thế nào: …\n- Quy tắc phụ trách: …\n- Sửa nhỏ nhất: …\n- Phép thử: gửi “…”, đúng nếu …\n- Chưa chắc: …\n\nTrạng thái: đã đọc câu chữ. Chưa chạy trên model.\n',
      '## Finding 1: [one sentence]\n- Class: …\n- Quote: “…”\n- How it leads to a failure: …\n- Rule in charge: …\n- Smallest fix: …\n- Test: send “…”, correct if …\n- Uncertain: …\n\nStatus: wording read. Not run on a model.\n',
    ],
    reading: [
      'Tab Kiểm tra làm được cả hai cách: tự kiểm bằng danh sách câu hỏi, hoặc nhờ AI. App tự đối chiếu trích dẫn của AI với văn bản đã gửi và báo khi không khớp.',
      'The Audit tab does both: check by hand with a list of questions, or ask an AI. The app compares each quote from the AI with the text that was sent and says so when it does not match.',
    ],
  },
  {
    id: 'versions',
    name: ['Phiên bản và core', 'Versions and core'],
    lead: [
      'Phiên bản là một cái tên gắn vào nguyên văn ở một thời điểm. Core là phần luật chung mà một dự án lấy từ bộ khác rồi viết thêm phần riêng.',
      'A version is a name on the exact text at one moment. A core is the shared rules a project takes from another set before adding its own.',
    ],
    steps: [
      [
        ['Đặt tên khi đem dùng', 'Name it when you use it'],
        [
          'Lưu file thì app tự giữ lịch sử. Chỉ ghi phiên bản khi bản đó được đem dùng hoặc đem thử, để cây phiên bản còn đọc được.',
          'Saving already keeps a history. Record a version when you put it to use or on trial, so the tree stays readable.',
        ],
      ],
      [
        ['Một dòng chỉ có một bản đang dùng', 'One version in use per line'],
        [
          'Mỗi dự án là một dòng riêng, dù cùng nằm trên một nền tảng. Đặt bản mới thành “Đang dùng” thì bản cũ tự chuyển sang “Đã thay”.',
          'Each project is its own line, even on the same platform. When a new version goes “In use”, the old one becomes “Replaced”.',
        ],
      ],
      [
        ['Ghi core lấy từ đâu', 'Record where the core came from'],
        [
          'Ở ChatGPT, hướng dẫn của Project thay cho hướng dẫn chung, nên CI dự án phải tự mang phần core. Bản sao đó không tự cập nhật.',
          'In ChatGPT, Project instructions replace your general ones, so a project CI has to carry the core itself. That copy does not update on its own.',
        ],
      ],
      [
        ['Core lệch thì đọc, đừng dán đè', 'When the core moves on, read before pasting'],
        [
          'Tab Phiên bản báo khi dòng nguồn đã sang bản mới và liệt kê câu mới thêm. Có câu dự án cố ý bỏ. App không biết ý bạn, nên không tự sửa.',
          'The Versions tab says when the source line has moved on and lists what was added. Some sentences were left out on purpose. The app cannot know your intent, so it changes nothing.',
        ],
      ],
    ],
  },
];

export const FAQ: [question: Pair, answer: Pair][] = [
  [
    ['Changelog, rationale và audit khác nhau ở đâu?', 'How do a changelog, a rationale and an audit differ?'],
    [
      'Changelog: chữ nào đổi. Rationale: vì sao. Audit: bảo đảm nào đổi. Mỗi phiên bản có một mục changelog; rationale chỉ viết khi thiết kế đổi; audit làm trước khi đem dùng hoặc khi model cư xử lạ.',
      'Changelog: which words changed. Rationale: why. Audit: which guarantees changed. Every version gets a changelog entry; a rationale is for design changes; an audit comes before use, or when a model behaves oddly.',
    ],
  ],
  [
    ['Nhờ app viết changelog thì app làm gì?', 'What does the app do when it writes a changelog for me?'],
    [
      'Bạn so hai bản và ghi Change. App gửi phần khác nhau cho AI bạn đã kết nối và nhận về bản nháp. Số ký tự, mã SHA-256 và kiểu xuống dòng do app tự đo. Mục chỉ được duyệt khi bạn bấm duyệt, và trạng thái thử luôn bắt đầu là “chưa chạy”.',
      'You compare two versions and record the change. The app sends the difference to the AI you connected and gets a draft. Character counts, SHA-256 and line endings are measured by the app. An entry is accepted only when you accept it, and its test status always starts as “not run”.',
    ],
  ],
  [
    ['Vì sao “chưa chạy” lại quan trọng?', 'Why does “not run” matter?'],
    [
      'Đọc câu chữ chỉ cho biết quy tắc nói gì. Model có làm theo hay không phải thử mới biết.',
      'Reading shows what a rule says. Only a test shows whether a model follows it.',
    ],
  ],
  [
    ['Viết instruction bằng tiếng Anh hay tiếng Việt?', 'Should instructions be in English?'],
    [
      'Không có câu trả lời chung. Giới hạn của nhiều nền tảng tính theo ký tự, nên hãy viết thử một quy tắc bằng hai thứ tiếng rồi xem tab Soạn đếm. Ngôn ngữ của luật và ngôn ngữ trả lời là hai chuyện riêng: muốn nhận tiếng Việt thì ghi rõ. Muốn biết bản nào được làm theo tốt hơn, chạy cùng một bộ câu hỏi trên cả hai.',
      'There is no general answer. Many platforms limit characters, so write one rule in both languages and see what the Write tab counts. The language of the rules and of the answers are separate: state the one you want back. To learn which is followed better, run the same test prompts on both.',
    ],
  ],
  [
    ['Ba khu khác nhau ở đâu?', 'How do the three areas differ?'],
    [
      'Custom Instruction nằm sẵn và áp dụng cho mọi câu hỏi, nên câu nào bật sai lúc sẽ gây hại nhiều lần. Prompt được gửi một lần cho một việc, nên cần đủ dữ kiện và dạng kết quả. AGENTS.md do công cụ viết code đọc trong dự án, nên cần lệnh chạy được và quy ước của chính dự án đó.',
      'A Custom Instruction is always there and applies to every question, so a rule that fires at the wrong time does harm again and again. A prompt is sent once for one job, so it needs the facts and the output format. AGENTS.md is read by coding tools inside a project, so it needs commands that work and the conventions of that project.',
    ],
  ],
  [
    ['Megaprompt dài thì kiểm thế nào?', 'How do I check a long megaprompt?'],
    [
      'Tab Soạn có “Dàn ý” để xem phần nào phình to và câu nào lặp. Tab Kiểm tra có “Kiểm từng phần”: app chia văn bản theo mục, gửi lần lượt và gộp phát hiện lại. Kiểm từng phần có thể bỏ sót hai câu chống nhau ở hai phần xa nhau; hãy đưa hai đoạn đó vào A và B để kiểm riêng.',
      'The Write tab has an “Outline” that shows which part has grown and which rules repeat. The Audit tab has “Check part by part”: the app splits the text by section, sends the parts in turn and gathers the findings. This can miss two clashing rules far apart; put those two passages in A and B and check them together.',
    ],
  ],
  [
    ['Mất điện hay app tắt đột ngột thì sao?', 'What if the power goes or the app closes suddenly?'],
    [
      'Từng chữ bạn gõ được giữ ngay trong app, và khoảng một giây sau được ghi vào thư mục dữ liệu trên đĩa. Cứ 5 phút app giữ thêm một bản khôi phục trong 7 ngày. File của bạn chỉ đổi khi bạn bấm Lưu file.',
      'Every keystroke is kept in the app at once and written to the data folder on disk about a second later. Every 5 minutes the app also keeps a recovery copy for 7 days. Your file changes only when you press Save file.',
    ],
  ],
];

export const PROJECTS: { name: string; base: string; job: Pair; rows: Pair[] }[] = [
  {
    name: 'FTH v3.4',
    base: 'Global v8.9',
    job: ['Xây một thế giới hư cấu', 'Building a fictional world'],
    rows: [
      [
        'Ai được biến một ý tưởng thành sự thật của thế giới truyện?',
        'Who may turn an idea into a fact of the story world?',
      ],
      [
        'Phần lớn giữ nghĩa, gom lên đầu và nén lại. Luật tiếng Việt thêm ngoại lệ cho tên riêng trong truyện.',
        'Mostly kept by meaning, gathered at the top and compressed. The Vietnamese rule gains an exception for names from the story.',
      ],
      [
        'Phân biệt điều đã chốt, bản cũ, giả định, mô phỏng và điều chưa biết. Chưa biết thì để ngỏ, không được bịa thêm.',
        'Tells settled facts, old versions, assumptions, simulations and unknowns apart. An unknown stays open and may not be filled in.',
      ],
      [
        'Phải qua một file điều hướng trước khi nói về trạng thái hiện tại. Thiếu file đó thì chỉ phần phụ thuộc dừng lại.',
        'A router file comes first whenever the current state matters. Without it, only the dependent work stops.',
      ],
      [
        'Model tự “chốt” một chi tiết vì nó khớp, hoặc kéo bản cũ về làm chuẩn.',
        'A model settles a detail because it fits, or brings an old version back as the baseline.',
      ],
    ],
  },
  {
    name: 'Revamp v3.1',
    base: 'Global v9.1.1',
    job: ['Sửa và thiết kế hệ thống', 'Repairing and designing systems'],
    rows: [
      ['Lỗi cụ thể nào đòi hỏi thay đổi này?', 'Which concrete failure requires this change?'],
      [
        'Tách thành một mục Core riêng ở đầu, dễ đối chiếu với Global nhất trong ba bản.',
        'Set apart as its own Core section at the top, the easiest of the three to check against the Global.',
      ],
      [
        'Một thang từ làm rõ câu chữ tới kiến trúc mới, phải nói vì sao bỏ qua bậc nhỏ. Tách chẩn đoán, thiết kế và thực hiện.',
        'A ladder from clarifying the wording up to a new architecture, with a reason for every rung skipped. Diagnosis, design and implementation are separate.',
      ],
      [
        'File điều hướng chỉ chọn việc và ngữ cảnh. Quyền quyết định vẫn ở CI.',
        'The router only chooses the task and its context. Authority stays with the CI.',
      ],
      [
        'Xây quá tay, lấy phát hiện làm cớ để tự mở rộng việc, và thêm luật chỉ để quản luật khác.',
        'Overbuilding, treating a finding as permission for more work, and adding rules only to govern other rules.',
      ],
    ],
  },
  {
    name: 'Hub v2.1',
    base: 'Global v9.1',
    job: ['Điều phối nhiều gói chuyên môn', 'Coordinating several specialist packages'],
    rows: [
      ['Ai giữ quyền, ai chỉ làm phần được giao?', 'Who holds authority, and who only does the assigned part?'],
      [
        'Viết lại thành câu đầy đủ và trộn vào từng mục. Nghĩa còn, chữ khác hẳn, nên đếm câu giống sẽ ra rất thấp.',
        'Rewritten in full sentences and woven into each section. The meaning is there in other words, so counting matching sentences gives a very low number.',
      ],
      [
        'Hub giữ việc đang làm, sự thật và quyền hành động. Gói chuyên môn chỉ trả về đầu vào có vai trò đã định.',
        'The Hub keeps the task, the facts and the right to act. A package only returns input in the role it was given.',
      ],
      [
        'Hỏi file điều hướng ở mỗi lượt. Có lượt không cần gói nào.',
        'Asks the router on every turn. Some turns need no package at all.',
      ],
      [
        'Báo “đã chọn” hay “đã gửi” như thể đã chạy xong, và để kết quả của một gói tự nâng quyền cho nó.',
        'Reporting “selected” or “sent” as if it had run, and letting the output of a package raise its own authority.',
      ],
    ],
  },
];
export const PROJECT_ROWS: Pair[] = [
  ['Câu hỏi nó xoay quanh', 'The question it turns on'],
  ['Phần core đi đâu', 'What became of the core'],
  ['Phần riêng quan trọng nhất', 'The most important part of its own'],
  ['Dùng file khác thế nào', 'How it uses other files'],
  ['Lỗi nó đang chặn', 'The failure it blocks'],
];
export const PROJECT_NOTES: [Pair, Pair][] = [
  [
    ['Cùng core, ba triết lí', 'One core, three philosophies'],
    [
      'Cả ba đều giữ các ý chung: chỉ đổi hướng khi có căn cứ, tách bằng chứng khỏi suy luận, và không báo xong khi chưa thấy kết quả. Khác nhau ở thứ mỗi bản coi là không được mất: FTH giữ quyền tác giả, Revamp giữ mức sửa nhỏ nhất, Hub giữ ranh giới trách nhiệm.',
      'All three keep the shared ideas: change direction only with grounds, separate evidence from inference, and never report success before seeing the result. They differ in what must not be lost: FTH protects authorship, Revamp the smallest fix, the Hub the lines of responsibility.',
    ],
  ],
  [
    ['Điều gì đang chứng minh điều gì', 'What proves what'],
    [
      'So câu chữ chứng minh được câu nào có mặt và câu nào không. Nó không chứng minh model làm theo, cũng không cho biết một câu vắng mặt là cố ý hay bỏ sót.',
      'Comparing the text proves which sentences are present and which are not. It does not prove that a model follows them, or tell whether a missing one was left out on purpose.',
    ],
  ],
  [
    ['Một ví dụ về lệch core', 'An example of drift'],
    [
      'Câu dặn rằng “quen thuộc không chứng minh là hiếm” có trong Revamp nhưng không thấy trong FTH và Hub. Có thể vì hai dự án kia không cần, có thể vì sót. Chỉ người viết trả lời được, và đó là lý do nên ghi rationale.',
      'The rule that familiarity is no proof of rarity is in Revamp but not in FTH or the Hub. Perhaps those projects do not need it, perhaps it was missed. Only the author can say, which is why a rationale is worth writing.',
    ],
  ],
  [
    ['Học được gì cho CI của bạn', 'What to take for your own CI'],
    [
      'Viết ra câu hỏi trung tâm của dự án trước. Lấy core, để nó thành một mục riêng nếu bạn muốn dễ đối chiếu sau này. Rồi chỉ thêm luật cho lỗi mà core chưa chặn được.',
      'Write down the central question of the project first. Take the core, and keep it as its own section if you want to check it easily later. Then add rules only for failures the core does not already block.',
    ],
  ],
];
