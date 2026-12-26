# Prompt Manager

A local workspace for creating, editing, auditing, comparing, and previewing custom instructions across AI platforms, with a changelog backed by source evidence.

Prompt Manager works with existing `.txt`, `.md`, `.mdc`, `.yaml`, and `.yml` files. Editing, platform preview, search, revision history, deterministic comparisons, and manual changelog entries work without an AI provider. Optional AI operations help explain, audit, improve, or predict the effects of selected changes; suggestions require user review.

**Status:** actively developed through M3 (Changelog + Evidence). Windows desktop is the tested platform. The interface is available in Vietnamese and English and switches instantly; this documentation is in English.

[Getting started](#getting-started) · [User guide](docs/USAGE.md) · [Development](docs/DEVELOPMENT.md) · [Report an issue](https://github.com/lead21pc/Prompt-Manager/issues) · [MIT license](LICENSE)

## Features

| Area | Available functionality |
| --- | --- |
| Documents | Edit UTF-8 files in their original folders; preserve BOM and LF/CRLF; keep unsaved drafts locally. |
| Navigation | Browse folders, filter paths, search content, and inspect Markdown/YAML structure. |
| Preview | Show the unsaved draft as ChatGPT, Claude Projects, Gemini Gems, Claude Code, Agent Skills, Copilot, Cursor, or AGENTS.md would receive it, with length limits and required fields checked. |
| History | Store immutable snapshots and inspect earlier revisions. |
| Comparison | Compare CURRENT files or revisions across documents, with split/inline views and change navigation. |
| Checking | Check any prompt by hand with a guided list and simple measurements, or ask an AI. Prompts copied from elsewhere can be pasted into Compare and Audit without saving a file. |
| AI assistance | Run Explain, Audit, Improve, or Predict on selected text or diff facts. Applying an improvement updates the draft; saving remains a separate action. |
| Changelog | Record a Change, attach one or more Changes to an Entry, review its evidence, then accept or reject it. |
| Interface | Seven tabs (Write, Compare, Audit, Changelog, Versions, Library, Settings), Simple and Advanced modes, light and dark themes, adjustable diff colours, text size and scale. Designed for desktop windows from 960 px wide to 4K. |
| Desktop | Run the React interface and local backend in Electron on Windows. |

The project treats an instruction set as an engineered artifact: each version is a hypothesis about behavior, changes are described by the guarantee they affect, and evidence about the text is kept apart from evidence about the model. A physical diff describes changed text. AI interpretations and predictions do not establish verified runtime behavior. Changelog acceptance records a user decision, not a benchmark result.

## Getting started

### Requirements

- Node.js **22.13.0 or later**, with `node:sqlite` available.
- npm and Git.
- Windows for the tested Electron desktop workflow.

Internet access is needed to install dependencies, including the Electron runtime. Ordinary document operations work offline after installation.

### Run in a browser

```powershell
git clone https://github.com/lead21pc/Prompt-Manager.git
cd Prompt-Manager
npm ci
npm run dev
```

Open <http://127.0.0.1:3000>. Register an existing folder using its absolute path, then open a supported file. No API key or environment file is required for this workflow.

### Run the Windows desktop app

From the same checkout, build and launch the production desktop application:

```powershell
npm run build
npm run desktop:compile
npm run desktop:start
```

For Electron development with Vite, use `npm run desktop:dev` instead.

To create a portable Windows x64 ZIP, run `npm run desktop:build`. The output is written to `release/`; extract the entire ZIP and open `Prompt Manager.exe`. Node.js and npm are required to build from source, but not to run the extracted application. Build from the current checkout to include the current features; an older local ZIP may contain an earlier implementation.

## Basic workflow

1. Register a folder and open a document.
2. Edit and explicitly save the file. Use revision history to inspect earlier snapshots.
3. Select comparison candidates and choose the source for each side: CURRENT or a revision.
4. Compare A/B and explicitly record a Change when the diff is worth documenting.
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

- Creating a new document from the app and platform-specific AI audits are not implemented yet. Audit checks rule conflicts, ownership, triggers, and lost guarantees, but it does not map findings to your own rule or failure-mode catalogue.
- Preview reproduces content and length, not each platform's interface. Limits are dated data in `src/instruction-platforms.ts`; figures without a vendor source are labelled as unofficial.
- The older prompt library is not translated, and technical details from the operating system or the YAML parser are shown as received.
- Windows is the tested desktop target; macOS and Linux packaging have not been qualified.
- Code signing, an installer, and automatic updates are not configured. The Windows package is a portable ZIP.
- External file changes are observed on scan, search, open, or comparison; there is no filesystem watcher. Hash checks reduce overwrite risk but are not a cross-application filesystem lock.
- AI predictions and changelog suggestions require review. Automated provider tests use local HTTP fixtures, not live model quality evaluations.
- The current M3 packaged executable has not been exercised; M3 has been tested in Electron production mode from the source checkout.
- M4/M5 work, version lineage and deployment profiles, rationale reconstruction, document A/B execution, automatic Git changelogs, and semantic search are not implemented in the document workspace.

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
- [Development guide](docs/DEVELOPMENT.md): source setup, architecture, tests, and packaging.
- [legacy/](legacy/): the previous GitHub root, preserved from commit `038f9f04d31909537a009d51aab722b4613d18a1`.
- [legacy_demo/](legacy_demo/): an earlier prototype retained in local development history.

The repository root contains the current application. The archived directories are historical references, not current setup instructions or build inputs. The older prompt-library view is still available from Settings in Advanced mode; its prototype features should not be read as document-workspace capabilities.

## License

Licensed under the [MIT License](LICENSE). Third-party dependencies retain their respective licenses.
