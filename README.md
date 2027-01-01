# PromptManager

> Remake v0.1.0 dùng canvas làm màn hình chính, với thanh công cụ gọn mở drawer Module, Template và Tài liệu. Kéo hoặc bấm để tạo nhiều instance Soạn, So sánh, Kiểm tra, Phiên bản và Testing; nối các cổng theo chức năng cần dùng. Template so sánh 2×2 đặt hai bản đầy đủ phía trên và hai panel thêm/bớt độc lập phía dưới. Vùng đọc/sửa tách/gắn được; **Lưu canvas** giữ graph, nguồn, form và tham chiếu M3 trong SQLite. Module **Phiên bản** có **Nơi cài đặt và trace**: liên kết file đã cài, đối chiếu byte với snapshot và giữ hash của file cấu hình đi kèm. Trace xác nhận quan sát file trên đĩa tại thời điểm kiểm tra, chưa xác nhận agent đã nạp cấu hình. Manifest phiên thử bất biến hiện ở trạng thái chuẩn bị, chưa thực thi. Bản v0.5.0 được giữ riêng ở `../Prompt-Manager`. Chưa làm M5, push hay phát hành remake. Xem [thiết kế hiện tại và kiểm chứng](docs/REMAKE.md).

**Version control, diff and audit for prompts, custom instructions and `AGENTS.md` files. A local-first desktop app for Windows, open source, with optional AI.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Version 0.1.0](https://img.shields.io/badge/version-0.1.0-blue.svg)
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
| **Ask an agent** | Claude, ChatGPT or Gemini, through the command-line tool you are signed in to (Claude Code, Codex, Antigravity) or an API key, or a model on this computer through Ollama or LM Studio, say whether each difference keeps, weakens, strengthens or drops the meaning. Simple mode answers at the quickest level; Advanced mode sets the model and the reasoning level. Input tokens are estimated before you ask and counted after. Without an AI, copy the question into any chat. |
| **Technical view** | In Advanced mode: the exact request and command line, an extra instruction for the agent, the threshold that pairs sentences, a regex filter, a log of AI calls with numbers only, and exports as `.patch`, a JSON report and SHA-256 hashes. |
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
| **Two languages** | Vietnamese and English, switched instantly. Simple and Advanced modes, light and dark themes. |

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

1. Get the source with Git:

   ```powershell
   git clone https://github.com/lead21pc/Prompt-Manager.git
   ```

   Or use **Code › Download ZIP** on GitHub; such a copy can tell you about new releases but cannot update itself.

2. Open the folder and double-click **`PromptManager.bat`**.

The first start downloads the libraries and builds the app, which can take a few minutes. Later starts open the app directly.

There is no `.exe`: the `.bat` file runs the source you have, so you can read it and change it. After you edit the source, open the same file and it rebuilds what changed. The steps are in [`desktop/launch.mjs`](desktop/launch.mjs).

**Update:** in **Settings › Updates**, press **Check for a new version**, then **Update**. The app checks once a day by itself unless you turn that off. It only moves forward to GitHub's version: if you edited the app's code or made commits of your own, it stops and says which. Then close the app and open the `.bat` file again. Your data is in `%APPDATA%\PromptManager`, outside the source folder.

**Uninstall:** delete the source folder. Delete `%APPDATA%\PromptManager` as well if you no longer need the version history, changelog and settings. Your own files stay where they are.

## Usage

1. The app starts in Vietnamese; press **EN** at the bottom left for English. On **Home**, add a folder, then choose an area. This opens **Write**, where you open or create a file.
2. Edit the file and press **Save file**. Nothing is written to your file until you save.
3. In **Compare**, drag two files onto A and B. Read the **Overview**, join the rules that were only reworded, and open **Differences** to read each one.
4. Press **Record change** when a difference is worth documenting, then describe it in **Changelog**.
5. In **Versions**, name the text you put to use and mark it as in use.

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
- The update check contacts GitHub once a day. Turn it off in **Settings › Updates**.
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
