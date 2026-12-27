# Prompt Manager

A local workspace for creating, editing, auditing, comparing, previewing, and versioning custom instructions, prompts, megaprompts, and AGENTS.md files, with a changelog backed by source evidence.

Prompt Manager works with existing `.txt`, `.md`, `.mdc`, `.yaml`, and `.yml` files. Editing, platform preview, search, revision history, deterministic comparisons, and manual changelog entries work without an AI provider. Optional AI operations help explain, audit, improve, or predict the effects of selected changes; suggestions require user review.

**Status:** version 0.2.0. Windows only: other operating systems are not supported. The interface is available in Vietnamese and English and switches instantly; this documentation is in English.

[Getting started](#getting-started) · [User guide](docs/USAGE.md) · [Development](docs/DEVELOPMENT.md) · [Report an issue](https://github.com/lead21pc/Prompt-Manager/issues) · [MIT license](LICENSE)

## Features

| Area | Available functionality |
| --- | --- |
| Areas | Start from three areas: Custom Instruction, Prompt / Megaprompt, and AGENTS.md. The same tools serve all three. The app guesses where a file belongs; you can change it, and nothing is written into the file. |
| Documents | Create and edit UTF-8 files in their original folders; preserve BOM and LF/CRLF. Unsaved drafts are written to the data folder, with recovery copies every 5 minutes kept for 7 days. |
| Prompts | Fill `{{variables}}`, copy the finished text, run it twice and compare the answers (or paste answers from elsewhere), see an outline with the size of each section, and find rules that repeat. |
| Versions | Name versions, mark the one in use, see which came from which, compare any two, and record which version a project took its core from. The app reports when that core has moved on. |
| Navigation | Browse folders, filter paths, search content, and inspect Markdown/YAML structure. |
| Preview | Show the unsaved draft as ChatGPT, Claude Projects, Gemini Gems, Claude Code, Agent Skills, Copilot, Cursor, or AGENTS.md would receive it, with length limits and required fields checked. |
| History | Store immutable snapshots and inspect earlier revisions. |
| Comparison | Compare CURRENT files or revisions across documents, with split/inline views and change navigation. |
| Checking | Check any prompt by hand with a guided list and simple measurements, or ask an AI. Long text is checked part by part. Prompts copied from elsewhere can be pasted into Compare and Audit without saving a file. |
| AI assistance | Run Explain, Audit, Improve, or Predict on selected text or diff facts. Applying an improvement updates the draft; saving remains a separate action. |
| Changelog | Record a Change, attach one or more Changes to an Entry, review its evidence, then accept or reject it. |
| Library | Guides with outlines to copy for changelogs, rationales, and audits, a FAQ, and an analysis of three project instructions built on one core. |
| Interface | Eight tabs (Home, Write, Compare, Audit, Changelog, Versions, Library, Settings), Simple and Advanced modes, light and dark themes, adjustable diff colours, text size and scale. Designed for desktop windows from 960 px wide to 4K. |
| Desktop | Run the React interface and local backend in Electron on Windows. |

The project treats an instruction set as an engineered artifact: each version is a hypothesis about behavior, changes are described by the guarantee they affect, and evidence about the text is kept apart from evidence about the model. A physical diff describes changed text. AI interpretations and predictions do not establish verified runtime behavior. Changelog acceptance records a user decision, not a benchmark result.

## Getting started

### Requirements

- Node.js **22.13.0 or later**, with `node:sqlite` available.
- npm, which comes with Node.js. Git is optional: you can also download the source as a ZIP from GitHub.
- Windows x64. macOS and Linux are not supported.

Internet access is needed to install dependencies, including the Electron runtime. Ordinary document operations work offline after installation.

### Open the app

```powershell
git clone https://github.com/lead21pc/Prompt-Manager.git
```

Open the folder and double-click **`Prompt Manager.bat`**.

There is no packaged `.exe` of this app. The `.bat` file runs the source you have:

1. It checks that Node.js is recent enough.
2. It downloads the libraries when `package-lock.json` has changed, including the Electron runtime that draws the window. The first run needs a connection and can take a few minutes.
3. It builds the app when the source has changed. If the build fails, it shows the error and does not open an old build.
4. It opens the app and closes its own window.

To update, run `git pull` (or replace the folder with a new download) and open the same file. To change the app, edit the source and open the same file; no pull request is needed for your own copy. The steps are in [`desktop/launch.mjs`](desktop/launch.mjs). Your data lives in `%APPDATA%\Prompt Manager`, outside this folder, so updating the source does not touch it. (Only the browser mode below keeps its data in the checkout, under `data/`.)

If the app is open while the source has changed, close it first; the file says so instead of replacing files in use.

### Run in a browser

For development without the desktop window:

```powershell
npm ci
npm run dev
```

Open <http://127.0.0.1:3000>. Add an existing folder by its absolute path, then open a supported file. No API key or environment file is required.

## Basic workflow

1. On Home, choose an area, then add a folder or create a file.
2. Edit and explicitly save the file. The save history of each file is in Versions.
3. Record a version when you put a file to use, and mark it as in use.
4. Compare two files, versions, or pasted texts, and record a Change when the difference is worth documenting.
5. In Changelog, select one or more recorded Changes and write an Entry, or request an AI suggestion.
6. Inspect the evidence, edit the wording, and accept or reject the Entry.

See the [user guide](docs/USAGE.md) for draft recovery, AI configuration, evidence, dates, and data storage.

## AI configuration and data

Provider settings are in **Settings › AI connection**. Save a key and model there, then choose the provider in the Audit or Changelog tab; both read the saved settings when opened, so no restart is needed.

AI is optional and can come from a local model (LM Studio, Ollama), an installed command-line tool (Claude Code, Codex CLI, Gemini CLI, using its own sign-in), or an API (Gemini, OpenAI, Anthropic, OpenRouter, a custom endpoint). Availability depends on the configured endpoint, model, and credentials; this list is not a claim that every live provider has been tested.

- Selection operations send selected text, derived nearby context, any selected diff facts, and the optional instruction. Sending the full selected document is an explicit option.
- Changelog generation sends the selected Changes' provenance and changed lines, plus the optional instruction. It does not send the full workspace.
- External provider calls can transmit document content and paths to that provider. Review the source/context and provider configuration before running an operation.
- Provider API keys are stored **unencrypted** in the local `db.json`. Do not commit or share app data containing credentials.

Workspace metadata, snapshots, changelog records, and drafts are stored locally. [Storage locations and backup guidance](docs/USAGE.md#data-storage-and-backups) differ between browser and desktop runs.

## Current limitations

- Audit checks rule conflicts, ownership, triggers, and lost guarantees, but it does not map findings to your own rule or failure-mode catalogue. Checking part by part can miss two clashing rules in different parts.
- Core drift and similar rules are found by comparing text. Reworded rules are not recognised, and a missing sentence may have been left out on purpose.
- Preview reproduces content and length, not each platform's interface. Limits are dated data in `src/instruction-platforms.ts`; figures without a vendor source are labelled as unofficial.
- Technical details from the operating system or the YAML parser are shown as received.
- Only Windows x64 is supported. There is no installer, signed package, or automatic update; the app runs from its source folder.
- External file changes are observed on scan, search, open, or comparison; there is no filesystem watcher. Hash checks reduce overwrite risk but are not a cross-application filesystem lock.
- AI predictions and changelog suggestions require review. Automated provider tests use local HTTP fixtures, not live model quality evaluations.
- Not implemented: a plugin system, editing the kept text of a version, automatic Git changelogs, and semantic search.

## Development and verification

```powershell
npm run lint
npm test
npm run build
npm run desktop:compile
npm run test:ui
npm run test:desktop
```

Browser tests require Microsoft Edge. Desktop tests open actual Electron windows and require a graphical Windows session. See [development instructions](docs/DEVELOPMENT.md) for prerequisites, test scope, configuration, and repository layout.

## Contributing and support

Maintained by Sheeplark ([lead21pc](https://github.com/lead21pc)). Use [GitHub Issues](https://github.com/lead21pc/Prompt-Manager/issues) for reproducible bugs and feature proposals, and [pull requests](https://github.com/lead21pc/Prompt-Manager/pulls) for changes.

For a bug report, include the commit or package version, Windows and Node.js versions where applicable, exact reproduction steps, expected and actual behavior, and sanitized logs or a small sample document. Remove API keys and private document content.

Keep changes focused, explain the behavior being changed, and run the relevant checks in the [development guide](docs/DEVELOPMENT.md#verification). Discuss substantial changes in an issue before implementing them.

## Documentation and historical code

- [User guide](docs/USAGE.md): documents, comparisons, AI operations, changelogs, and recovery.
- [Development guide](docs/DEVELOPMENT.md): source setup, architecture, tests, and the launcher.
- [legacy/](legacy/): the previous GitHub root, preserved from commit `038f9f04d31909537a009d51aab722b4613d18a1`.
- [legacy_demo/](legacy_demo/): an earlier prototype retained in local development history.

The repository root contains the current application. The archived directories are historical references, not current setup instructions or build inputs. The prompt library of version 0.1 has been removed. If your data file still holds prompts from it, Settings offers to write them to the open folder as ordinary files; the old data is left as it is.

## License

Licensed under the [MIT License](LICENSE). Third-party dependencies retain their respective licenses.
