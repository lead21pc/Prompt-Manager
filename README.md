# PromptManager

> Bản tích hợp **0.1.0-alpha.2** có hai giao diện: **Simple** khôi phục luồng bản gốc **0.5.0**; **Advanced** tiếp nối canvas của nền **0.1.0-alpha.1**. Chuyển bằng bộ chọn trên thanh đầu cửa sổ, dùng chung tài liệu/bản nháp và nhớ ngữ cảnh riêng. **Hiện chi tiết** độc lập với giao diện. Advanced giữ module, dây nối, nguồn A/B đầy đủ, cấu hình/tình huống và manifest đã chuẩn bị; **Lưu canvas** để giữ board qua restart. Trace M4 là quan sát file trên đĩa, chưa chứng minh agent nạp cấu hình. Chưa làm M5, push, tạo tag hoặc phát hành. Xem [thiết kế và kiểm chứng](docs/REMAKE.md).

**Version control, diff and audit for prompts, custom instructions and `AGENTS.md` files. A local-first desktop app for Windows, open source, with optional AI.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
**Version: `0.1.0-alpha.2`** · nền Simple `0.5.0` · nền Advanced `0.1.0-alpha.1`
![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue.svg)
![Node.js 22.13 or later](https://img.shields.io/badge/node-%E2%89%A5%2022.13-brightgreen.svg)

PromptManager helps you write, compare, check and version the instructions you give to ChatGPT, Claude, Gemini and coding agents. It works on the Markdown and text files you already have, on your own computer. It shows which rules an edit may have lost, which ones it may only have reworded, and which version is in use. AI can help, but nothing needs it.

![A demo of Compare: two rule files from two folders, an overview of the differences by section, a lost and an added rule joined as one rewording, an agent's opinion under each difference, the Technical view, and a set of the user's own checks.](docs/images/demo.webp)

*The demo uses sample files and a simulated AI.*

[Install](#install) · [Usage](#usage) · [User guide](docs/USAGE.md) · [Development](docs/DEVELOPMENT.md) · [FAQ](#faq) · [Contributing](#contributing)

## Why

A set of instructions grows through many small edits. After a while it is hard to say which version is in use, what an edit removed, and whether a shorter wording still demands the same thing. A plain text diff does not answer that: it marks every reworded sentence as deleted and added.

PromptManager treats instructions as something you engineer:

- **Every version is kept** with its exact text, and you can see which one it came from.
- **A change is described by the rule it affects**, with the two texts as evidence.
- **Measurements stay apart from opinions.** What the app measured in the text, what an AI thinks about the wording, and what a model was seen to do are three different things, and the app never presents one as another.

## Features

| | |
| --- | --- |
| **Compare dashboard** | Compare any two files from any folders, or pasted text. An overview gives a one-line summary, the differences per section, the length of both versions against a platform limit, and the rules to read first. A ring of kinds filters by changed, lost, added and moved. |
| **Reworded rules** | The app suggests which lost and added sentences may be one rule reworded. You join a pair or turn it down. What is left has no counterpart found yet, and needs reading before you call it lost. |
| **Ask an agent** | Claude, ChatGPT or Gemini, through the command-line tool you are signed in to (Claude Code, Codex, Antigravity) or an API key, or a model on this computer through Ollama or LM Studio, say whether each difference keeps, weakens, strengthens or drops the meaning. With **Show details** off, answers use the quickest level; **Show details** exposes the model and the reasoning level. Input tokens are estimated before you ask and counted after. Without an AI, copy the question into any chat. |
| **Technical view** | With **Show details** enabled: the exact request and command line, an extra instruction for the agent, the threshold that pairs sentences, a regex filter, a log of AI calls with numbers only, and exports as `.patch`, a JSON report and SHA-256 hashes. |
| **Your own checks** | A file named `name.checks.md` holds your own questions, with words that must or must not appear. Use it to check by hand or send it with an AI audit. It holds text only, so it can be shared safely. |
| **Write with a preview** | See the draft as ChatGPT, Claude, Gemini or a coding tool would receive it, with length limits checked. Correct a limit in Settings. |
| **Versions** | Name versions, mark the one in use, and see when a project has fallen behind the core it was built on. |
| **Behaviour test** | Give a coding agent the same tasks with version A and version B of an `AGENTS.md`, in a copy of a sample folder, and see which version it follows. Words that must or must not appear in each answer score it, and the result can go into the changelog. |
| **Export** | Write a saved file where each tool reads its rules: `AGENTS.md`, `CLAUDE.md`, a Claude Code or Antigravity skill, a Cursor rule or Copilot instructions. It never replaces a file. |
| **Plugins** | Add a tab, a panel, a Preview platform, a check or an export format. Each plugin runs in an isolated frame and gets only the permissions you turn on, one by one. See [PLUGINS.md](docs/PLUGINS.md). |
| **Changelog** | Turn a comparison into an entry with its evidence, then accept or reject it. |
| **Prompt tools** | Fill `{{variables}}`, compare two answers, find repeated rules, and audit a long text part by part. |
| **Crash protection** | Drafts are written to disk as you type, with recovery copies every 5 minutes kept for 7 days. |
| **Updates** | The app tells you when GitHub has a newer version and updates only when none of your own edits would be overwritten. |
| **Two languages** | Vietnamese and English, switched instantly. Simple and Advanced workbenches, an independent **Show details** option, light and dark themes. |

It covers three kinds of text: custom instructions, prompts and megaprompts, and agent rule files such as `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, Cursor and Copilot rules.

<details>
<summary>More screenshots</summary>

![The overview of a comparison: a summary line, a stacked bar for each section, the length of A and B against the ChatGPT limit, the rules to read first, and a ring of kinds beside it.](docs/images/overview.webp)

![The list of differences with an agent's opinion under each one and a pair of sentences joined by the user.](docs/images/differences.webp)

![The Technical view in the dark theme: the pairing threshold, a regex filter and the exact request.](docs/images/technical-dark.webp)

![The Audit tab checking a pasted prompt by hand against a set of the user's own checks.](docs/images/checks.webp)

![The Write tab with the editor on the left and the platform preview on the right.](docs/images/write.webp)

</details>

## Requirements

- Windows x64. Other operating systems are not supported.
- [Node.js](https://nodejs.org) 22.13.0 or later, which includes npm.
- An internet connection for the first start, to download the libraries.
- Git, if you want the app to update itself.

## Install

Bản tích hợp alpha.2 hiện chỉ được kiểm chứng trong checkout local; chưa push hoặc phát hành. Nhánh `main` trên GitHub thuộc dòng legacy, nên clone mặc định chưa lấy được bản tích hợp này.

Trong checkout tích hợp hiện có, mở **`PromptManager.bat`**. Lần đầu launcher cài thư viện theo lockfile và build; các lần sau dùng bản build hiện tại hoặc build lại nếu mã đổi. Chưa có gói `.exe`. Chi tiết nằm trong [`desktop/launch.mjs`](desktop/launch.mjs).

**Cập nhật:** kênh cập nhật của bản tích hợp chưa cấu hình. Cài đặt hiển thị version đang chạy; bản tích hợp không nhận release hoặc tự cập nhật theo dòng legacy. Dữ liệu ở `%APPDATA%\PromptManager`, riêng với hồ sơ cũ; không tự nhập dữ liệu legacy khi đổi Simple/Advanced.

**Uninstall:** delete the source folder. Delete `%APPDATA%\PromptManager` as well if you no longer need the version history, changelog and settings. Your own files stay where they are.

## Usage

1. Hồ sơ mới vào **Simple**; hồ sơ canvas hiện có giữ **Advanced**. Bộ chọn **Simple / Advanced**, **VI / EN** và **Hiện chi tiết** ở thanh đầu. Cài đặt cho phép khởi động bằng lần dùng trước hoặc một giao diện cố định.
2. Trong Simple, mở thư mục, chọn khu và mở/tạo tài liệu. Sửa rồi bấm **Lưu file**; gõ bản nháp chưa thay file trên đĩa.
3. Trong **So sánh**, chọn file/revision hoặc dán hai nguồn đầy đủ A/B. Đọc tổng quan, khác biệt hoặc cả bài; ghi Change vào Nhật ký khi cần lưu lập luận và bằng chứng.
4. Advanced dùng khay Module/Template hoặc **Space** trên canvas. Kéo cổng đầu ra ra nền để tạo module đích tương thích. Bấm switch chỉ trở lại ngữ cảnh riêng; **Mở trong Advanced / Simple** chuyển nguồn tường minh, giữ revision ghim và không sao chép kết quả thực thi.
5. Trong Advanced, **Lưu canvas** giữ graph, nguồn, form và tham chiếu đã chọn qua restart. Tác vụ đang chạy tiếp tục trong phiên khi đổi giao diện; không tự chạy lại sau khi đóng ứng dụng. Bản nháp tài liệu được lưu cục bộ; cấu hình/tình huống cần lưu thành record hoặc giữ trong bản canvas đã lưu.

The [user guide](docs/USAGE.md) covers every tab, backups and troubleshooting. **Library** in the app explains how to write changelogs, rationales and audits.

## AI and your data

Everything except the AI functions works without an account or an API key. To use AI, open **Settings › AI connection** and connect one of these:

- an installed command-line tool you are signed in to: Claude Code, Codex CLI, Antigravity (`agy`), or Gemini CLI for Google Workspace accounts;
- an API: Anthropic, OpenAI, Gemini, OpenRouter, or a compatible endpoint of your own;
- a model on this computer through Ollama or LM Studio, which the app lists with its size and context length. Nothing leaves the computer.

Know this before you connect one:

- The text you ask about is sent to the provider you chose. Asking about differences sends the listed differences and, when they fit, both whole texts. The Technical view shows exactly what is sent.
- API keys are stored **unencrypted** in `db.json` in the data folder. Do not share that file.
- The data folder also holds full copies of the files in the folders you add. Treat it as private.
- Kênh cập nhật bản tích hợp chưa cấu hình; kiểm tra cập nhật hiện không hỏi GitHub hoặc nhận release legacy.
- Answers about meaning were measured on sample pairs written for the purpose, not on real instruction sets. An AI answer is an opinion about wording, not a behavior test.

## Limitations

- Comparisons work on wording. The app suggests rewordings, but only you or an agent can say that two sentences mean the same.
- The preview shows content and length, not the look of each platform. Limits that a vendor does not publish are labelled.
- Files changed by another program are noticed when you scan, search, open or compare, not at once.
- There is no installer.
- Plugins run in an isolated frame. In an ordinary browser a plugin could still try WebRTC; the desktop app blocks that too.
- A behaviour test shows what an agent did with a few tasks, not how it behaves in general.

## FAQ

**Is this a prompt library?** No. It manages the files you keep yourself, wherever they are, and focuses on what changed between versions and why.

**Does it need an API key?** No. Writing, comparing, versioning, the changelog and checking by hand all work offline. AI is an option, and a signed-in command-line tool works without a key.

**How is it different from `git diff`?** A text diff compares lines. PromptManager compares sentences and list items, ignores bullets and line breaks but not how items are nested, points to changed lines its sentences leave out, tells moved rules from lost ones, suggests rewordings, and can ask an agent whether the meaning survived. It also keeps versions and evidence without needing Git.

**Can I use it for `AGENTS.md` or `CLAUDE.md`?** Yes. Agent rule files are one of the three areas, with a preview of how each tool reads them.

**Why Windows only?** It is built and tested on Windows alone, and the launcher, the desktop window and the paths follow Windows conventions.

## Development

```powershell
npm ci
npm run dev          # browser version at http://127.0.0.1:3000
npm run lint         # type check
npm test             # backend tests
npm run build
npm run test:ui      # browser tests, need Microsoft Edge
npm run test:desktop # Electron tests
```

The app uses React, TypeScript, Express, SQLite and Electron. See the [development guide](docs/DEVELOPMENT.md) for the architecture, the tests and the configuration.

`legacy/` and `legacy_demo/` hold earlier versions for reference. They are not part of the app.

## Contributing

Bug reports, ideas and pull requests are welcome.

- **Bugs:** open an [issue](https://github.com/lead21pc/Prompt-Manager/issues) with the version from `package.json`, your Windows and Node.js versions, the steps, and what you expected. Remove API keys and private text first.
- **Larger changes:** open an issue before you write the code.
- **Pull requests:** keep each one to a single topic and run the [checks](docs/DEVELOPMENT.md#verification). Write commits as `type: summary` (`feat`, `fix`, `docs`, `test`, `refactor`, `chore`), followed by a short paragraph on what changed.

## License

[MIT](LICENSE) © 2026 Sheeplark. Third-party libraries keep their own licenses.
