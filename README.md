# Prompt Manager

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue.svg)
![Node.js 22.13 or later](https://img.shields.io/badge/node-%E2%89%A5%2022.13-brightgreen.svg)

Prompt Manager is a desktop app for writing, checking, comparing and versioning custom instructions, prompts and `AGENTS.md` files. It works on the text files you already have, on your own computer. AI is optional.

![Two rule files from two folders compared. Buttons count what changed, was lost, added and moved; an answer about the meaning stands under each difference.](docs/images/automatic-diff.webp)

*Sample files and sample answers.*

[Install](#install) · [Usage](#usage) · [User guide](docs/USAGE.md) · [Development](docs/DEVELOPMENT.md) · [Contributing](#contributing)

## Why

A set of instructions grows through many small edits. After a while it is hard to say which version is in use, what an edit removed, and whether a shorter wording still demands the same thing.

Prompt Manager treats instructions as something you engineer:

- Every version is kept with its exact text, and you can see which one it came from.
- A change is described by the rule it affects, with the two texts as evidence.
- What was measured in the text is kept apart from what a model was seen to do. A diff or an AI opinion never counts as a behavior test.

## Features

- **Three areas, one set of tools.** Custom Instruction, Prompt / Megaprompt, and AGENTS.md (with `CLAUDE.md`, `SKILL.md`, Cursor and Copilot rules).
- **Write with a preview.** See the draft as ChatGPT, Claude, Gemini or a coding tool would receive it, with length limits checked. You can correct a limit in Settings.
- **Compare across folders.** Open several folders at once, then drag or tick any two files, or paste text from elsewhere.
- **Automatic Diff.** Lists only what changed, was lost, was added, or moved.
- **Ask Agents.** Asks a connected AI whether each difference keeps, weakens, strengthens or drops the meaning. Without an AI, copy the question into any chat.
- **Versions.** Name versions, mark the one in use, and see when a project has fallen behind the core it was built on.
- **Changelog.** Turn a comparison into an entry with its evidence, then accept or reject it.
- **Audit.** Check a text by hand with a guided list, or with an AI, whole or part by part.
- **Prompt tools.** Fill `{{variables}}`, compare two answers, and find repeated rules.
- **Protection from crashes.** Drafts are written to disk as you type, with recovery copies every 5 minutes kept for 7 days.
- **Vietnamese and English**, switched instantly. Simple and Advanced modes, light and dark themes.

<details>
<summary>More screenshots</summary>

![The Write tab with the editor on the left and the platform preview on the right](docs/images/write.webp)

![The Compare tab in the dark theme with a side-by-side diff](docs/images/compare-dark.webp)

</details>

## Requirements

- Windows x64. Other operating systems are not supported.
- [Node.js](https://nodejs.org) 22.13.0 or later, which includes npm.
- An internet connection for the first start, to download the libraries.

## Install

1. Get the source, with Git or with **Code › Download ZIP** on GitHub:

   ```powershell
   git clone https://github.com/lead21pc/Prompt-Manager.git
   ```

2. Open the folder and double-click **`Prompt Manager.bat`**.

The first start downloads the libraries and builds the app, which can take a few minutes. Later starts open the app directly.

There is no `.exe`: the `.bat` file runs the source you have, so you can read it and change it. After you edit the source, open the same file and it rebuilds what changed. The steps are in [`desktop/launch.mjs`](desktop/launch.mjs).

**Update:** close the app, run `git pull` or replace the folder with a new download, then open the `.bat` file again. Your data is in `%APPDATA%\Prompt Manager`, outside the source folder.

**Uninstall:** delete the source folder. Delete `%APPDATA%\Prompt Manager` as well if you no longer need the version history, changelog and settings. Your own files stay where they are.

## Usage

1. The app starts in Vietnamese; press **EN** at the bottom left for English. On **Home**, add a folder, then choose an area. This opens **Write**, where you open or create a file.
2. Edit the file and press **Save file**. Nothing is written to your file until you save.
3. In **Compare**, choose two files. Press **Automatic Diff** to see only the differences.
4. Press **Record change** when a difference is worth documenting, then describe it in **Changelog**.
5. In **Versions**, name the text you put to use and mark it as in use.

The [user guide](docs/USAGE.md) covers every tab, backups and troubleshooting. **Library** in the app explains how to write changelogs, rationales and audits.

## AI and your data

Everything except the AI functions works without an account or an API key. To use AI, open **Settings › AI connection** and connect one of these:

- a local model through LM Studio or Ollama;
- an installed command-line tool: Claude Code, Codex CLI or Gemini CLI;
- an API: Gemini, OpenAI, Anthropic, OpenRouter, or a compatible endpoint of your own.

Know this before you connect one:

- The text you ask about is sent to the provider you chose. **Ask Agents** sends the listed differences and, when they fit, both whole texts.
- API keys are stored **unencrypted** in `db.json` in the data folder. Do not share that file.
- The data folder also holds full copies of the files in the folders you add. Treat it as private.
- Automated tests use a simulated provider. The quality of real AI answers has not been measured.

## Limitations

- Comparisons work on wording. A rule that was fully reworded appears as one lost and one added.
- The preview shows content and length, not the look of each platform. Limits that a vendor does not publish are labelled.
- Files changed by another program are noticed when you scan, search, open or compare, not at once.
- There is no installer, automatic update or plugin system.

## Development

```powershell
npm ci
npm run dev          # browser version at http://127.0.0.1:3000
npm run lint         # type check
npm test             # backend tests
npm run build
npm run test:ui      # browser tests, need Microsoft Edge
```

The app uses React, TypeScript, Express, SQLite and Electron. See the [development guide](docs/DEVELOPMENT.md) for the architecture, the desktop tests and the configuration.

`legacy/` and `legacy_demo/` hold earlier versions for reference. They are not part of the app.

## Contributing

Bug reports, ideas and pull requests are welcome.

- **Bugs:** open an [issue](https://github.com/lead21pc/Prompt-Manager/issues) with the version from `package.json`, your Windows and Node.js versions, the steps, and what you expected. Remove API keys and private text first.
- **Larger changes:** open an issue before you write the code.
- **Pull requests:** keep each one to a single topic and run the [checks](docs/DEVELOPMENT.md#verification). Write commits as `type: summary` (`feat`, `fix`, `docs`, `test`, `refactor`, `chore`), followed by a short paragraph on what changed.

## License

[MIT](LICENSE) © 2026 Sheeplark. Third-party libraries keep their own licenses.
