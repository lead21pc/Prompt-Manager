# Development guide

[Back to README](../README.md) · [User guide](USAGE.md)

## Source setup

Use Node.js 22.13.0 or later with `node:sqlite`, npm, and Git. Windows is the qualified desktop target. The checked-in `package-lock.json` is the dependency baseline.

```powershell
git clone --branch v0.6.0 https://github.com/lead21pc/Capability-PromptManager.git Capability-PromptManager
cd Capability-PromptManager
npm ci
```

Electron downloads its runtime the first time it is used.

The current offline workflow needs no environment file. Configure providers through the app when testing optional AI features. Do not add actual credentials to tracked files.

## Run modes

### Browser development

```powershell
npm run dev
```

The Express backend serves the API and Vite middleware at <http://127.0.0.1:3000>. It binds to loopback. Local app data defaults to `data/` under the checkout.

### Browser production

```powershell
npm run build
$env:NODE_ENV = 'production'
npm start
```

Stop the server when finished, then clear the shell override before using development mode:

```powershell
Remove-Item Env:NODE_ENV
```

The build creates frontend assets and `dist/server.cjs`. The source-run production backend still requires the installed Node dependencies.

### Electron development

```powershell
npm run desktop:dev
```

This compiles the main/preload/backend bundles and opens Electron with Vite middleware. Its data directory follows the desktop rules, not the browser checkout's `data/` directory.

### Electron production from source

```powershell
npm run build
npm run desktop:compile
npm run desktop:start
```

Production serves built assets, does not start Vite, and does not enable renderer DevTools. The desktop backend runs as an Electron utility process and binds to `127.0.0.1:43128`. It must signal readiness before the window opens. Closing the app shuts down its backend; an unexpected backend exit is surfaced instead of automatically respawning it.

## Verification

From an installed checkout:

```powershell
npm run format:check
npm run lint
npm test
npm run build
npm run desktop:compile
npm run test:ui
npm run test:desktop
```

| Command | Scope and prerequisites |
| --- | --- |
| `node desktop/launch.mjs --check` | Installs and builds when needed, as `Capability-PromptManager.bat` does, without opening the window. |
| `npm run format`, `npm run format:check` | Prettier for `.ts`, `.tsx` and `.mjs` files, with the settings in `.prettierrc.json`; CI fails when a file is not formatted. |
| `npm run lint` | TypeScript checking with `tsc --noEmit`. |
| `npm test` | Backend tests, including documents, versions, sections, and messages: every server message must have a Vietnamese and an English version; persistence, file handling, diff/selection provenance, provider fixtures, changelog states, and evidence. |
| `npm run build` | Vite frontend build and bundled Node server. |
| `npm run desktop:compile` | Electron main, preload, and utility-process backend bundles. |
| `npm run test:ui` | Browser workflows using Playwright and installed Microsoft Edge; build frontend assets first. |
| `npm run test:desktop` | Electron workflows and lifecycle/error tests; build assets and desktop bundles first. Requires a graphical Windows session and a free port 43128. |
| `npm run test:cli` | Live calls to the Claude Code, Codex, Antigravity and Gemini command-line tools on PATH, with your own sign-in; tools not found are skipped. Real model calls that count against your accounts, so it is not part of `npm test` or CI. |

Each suite picks its files by name, so a new test file needs no change to `package.json`: `tests/*-ui.test.ts` runs in `npm run test:ui`, `tests/*-desktop.test.ts` in `npm run test:desktop`, `tests/*-live.test.ts` is for live calls, and every other `tests/*.test.ts` runs in `npm test`.

UI and desktop suites use temporary app data. Provider-backed tests use loopback HTTP fixtures rather than live provider keys or billed model calls. Some dependency failures and native dialog return values are simulated; these checks do not establish end-to-end native picker completion or live model quality.

The changelog tests cover migration/reopen, immutable CURRENT evidence, multiple documents, acceptance/rejection, explicit reopening, date proposals, provider errors, stale responses, and evidence loss. The Electron test closes and restarts the app. Passing these tests does not establish behavior for every real document or provider.

For a manual native-picker check, start the desktop app with a temporary data directory, open its workspace picker, select a fixture folder in the actual Windows dialog, edit and save a file, then close and reopen the app. Confirm the disk contents, revision history, and expected app-data location. Automated dialog fixtures do not replace this check.

## Launcher

The app is distributed as source; there is no `.exe` build. `Capability-PromptManager.bat` only checks that Node.js exists and runs `desktop/launch.mjs`, which:

- compares the content of `package-lock.json` with `node_modules/.prompt-manager` and runs `npm ci` when they differ;
- compares the content of the source files with `desktop-dist/.source` and runs both builds when they differ;
- refuses to do either while port 43128 is in use, because Windows locks the files of a running app;
- starts Electron with this folder and exits.

A marker is written only after its step succeeded. Edits under `src/`, `backend/`, `desktop/`, or the configuration files are therefore picked up by opening the `.bat` file again. The `.bat` file stays ASCII with CRLF line endings; the messages with Vietnamese letters are in the launcher.

## Architecture and repository layout

The application uses React and TypeScript for the UI, Express for its local API, SQLite for workspace persistence, and Electron for the Windows host. Deterministic comparisons use the shared diff engine. AI operations reuse the common provider transport.

| Path | Responsibility |
| --- | --- |
| `src/App.tsx`, `src/shell.css` | Tabbed shell; all shell styles are scoped under `#pm`. |
| `src/settings.ts` | Interface settings, language, and `useUi()`. |
| `src/messages.ts` | Vietnamese/English table for server messages; add an entry with each new message. |
| `src/document-kind.ts` | The three areas, the guess for a file, and `{{variables}}`. |
| `src/sections.ts` | Splitting text at headings, parts for the audit, and similar rules. |
| `src/library.ts` | Text of the guides, FAQ, and project analysis. |
| `src/components/Home.tsx` | Front page with the three areas. |
| `src/components/PromptTools.tsx` | Panel beside the editor: variables, trial run, outline, preview. |
| `src/components/VersionPanel.tsx` | Version tree and core report. |
| `src/components/SectionAudit.tsx` | Audit part by part through the ordinary audit operation. |
| `src/components/DocumentWorkspace.tsx` | Document editor, revision views, open folders, and workspace integration. |
| `src/components/ComparisonPanel.tsx` | Picking A and B, recent pairs, the splitter, and recording a Change. |
| `src/components/CompareDashboard.tsx` | The four views of a comparison, the Distribution ring, the suggested rewordings and the Technical view. |
| `src/components/AutomaticDiff.tsx`, `src/components/AgentBox.tsx` | The list of differences, and the box that asks an agent about them. |
| `src/compare-summary.ts` | The summary line, differences per section, what to read first, and suggested rewordings. |
| `src/agents.ts` | The three agents, their models and reasoning levels, and the token estimate. |
| `src/check-sets.ts`, `src/components/CheckSets.tsx` | Reading `.checks.md` files, matching their words, and choosing a set. |
| `src/agent-tests.ts`, `src/components/BehaviorTest.tsx`, `backend/behavior.ts` | Behaviour tests of an AGENTS.md: reading `.tests.md` files, scoring answers, copying the sample folder, running a command-line agent on version A and B, and the changelog note. |
| `src/components/Updates.tsx`, `backend/updates.ts` | Checking GitHub for a newer version and updating by fast-forward only. |
| `src/components/FileTree.tsx`, `src/components/popout.tsx` | Draggable file list; panels lifted above the page with the browser's popover. |
| `src/differences.ts` | Splits two texts into sentences and finds what changed, was lost, added, or moved, at a chosen threshold and with the pairs a person joined. Shared by the interface and the server. |
| `src/instruction-platforms.ts` | Platform profiles, limits with their check date, frontmatter parsing, and deterministic checks. |
| `src/verification.ts` | Wording for measured structure, behavioral evidence, and changelog export. |
| `src/components/InstructionPreview.tsx` | Read-only platform preview of the current draft. |
| `src/components/OperationPanel.tsx` | Selection-based AI operation review and draft application. |
| `src/components/ChangelogPanel.tsx` | Recorded Changes, Entry review, and evidence display. |
| `backend/workspace.ts` | Workspace identity, file access/save, snapshots, revisions, and SQLite initialization/migration. |
| `backend/versions.ts` | Named versions, their lines, and the core comparison. |
| `backend/document-diff.ts` | Shared physical line/word diff and facts. |
| `backend/llm-operation.ts` | Selection validation, context assembly, and structured results. |
| `backend/changelog.ts` | Persistent Changes/Entries/evidence links, transitions, source resolution, and proposals. |
| `src/plugin-types.ts`, `src/plugin-host.ts`, `backend/plugins.ts`, `src/components/Plugin*.tsx`, `plugins/outline-check` | Plugins: the manifest and permissions, the page's side of the messages, installing and serving the sandboxed frame, and the sample. See [PLUGINS.md](PLUGINS.md). |
| `src/export-formats.ts`, `backend/export.ts`, `src/components/ExportPanel.tsx` | Export: where each tool reads its rules, the frontmatter it needs, and writing new files only. Update `EXPORTS_CHECKED_AT` with the places. |
| `backend/local-models.ts`, `src/local-ai.ts` | Ollama and LM Studio on this computer: their models, the context of each, and how a request is fitted to it. |
| `backend/execution.ts`, `backend/cli-provider.ts` | Shared provider calls for workspace operations and trial runs; the command-line tools that may be started and how their output is read. |
| `backend/workspace-api.ts` | Local document-workspace HTTP endpoints. |
| `server.ts` | Express host, provider settings, and trial runs. |
| `desktop/` | Electron host, preload, utility backend, build script, and launcher. |
| `tests/` | Backend, browser, and desktop verification. |

Current workspace routes live under `/api/local`: workspace registration/scanning/search, document open/save, revisions, diff, AI operations, behaviour tests, export, Changes, and changelog Entries. Plugins (`/plugins`) install from a folder, start off, and are served in a sandboxed frame at `/plugins/:id/frame`; their data and AI calls are checked against what was allowed on the server too. Export (`POST /export`) writes only new files under an absolute folder; with `dry: true` it only reports which would be new and which are already there. One workspace is active; scanning or registering with `activate: false` reads a further folder for Compare without changing that. A Change belongs to the workspace of its newer side, and the older side may come from another one. Source descriptors distinguish CURRENT document IDs from revision IDs. Hashes bind operations to the bytes actually observed; CURRENT has no fabricated revision ID.

SQLite schema version is 5. Each upgrade step adds tables and columns in its own transaction and never rewrites revision storage. A Change and a version both reference existing snapshot revisions; document contents are not duplicated. `drafts` and `recovery` hold unsaved text. `behavior_runs` holds a behaviour test as it was frozen at its start (both versions, the cases, the agent) and `behavior_calls` each answer, so that a changelog note can point at what was observed. A version's `target` is the place of use, optionally followed by `#` and a line name.

The desktop renderer has Node integration disabled, context isolation enabled, and sandboxing enabled. Its preload exposes the folder-picker boundary. Production navigation/new-window restrictions are implemented for the desktop origin. Host/Origin checks apply to both desktop and browser modes; browser mode accepts only loopback hostnames. These controls do not turn the application into an internet-facing or multi-user service.

## Configuration and troubleshooting

| Setting | Applies to | Purpose |
| --- | --- | --- |
| `PROMPT_MANAGER_DB_PATH` | Browser run | Override the provider settings JSON location. |
| `PROMPT_MANAGER_WORKSPACE_DATA` | Browser run | Override the workspace SQLite/snapshot directory. |
| `PROMPT_MANAGER_USER_DATA` | Electron | Select a separate desktop user-data directory. Use an absolute path. |
| `GEMINI_API_KEY` | Provider transport | Optional Gemini key fallback if the saved provider configuration has no key. It is saved unencrypted if it is set when `db.json` is first created. |

Desktop derives the first two paths from its selected user-data directory. For isolated manual desktop checks, set `PROMPT_MANAGER_USER_DATA` to an absolute temporary directory before launching, then remove the shell override afterwards. Preserve the original directory when investigating storage failures.

See the [user guide](USAGE.md#data-storage-and-backups) for schema compatibility, backups, and draft-storage boundaries. API keys in the JSON store are plaintext; never include them in commits, screenshots, or diagnostic attachments.

## Contribution expectations

Use a focused branch or fork for a pull request. Describe the concrete problem and resulting behavior, include reproduction steps for bugs, and report the checks actually run. Preserve unrelated local work and existing data formats unless the change specifically requires otherwise.

Keep observed diff facts, AI interpretations, predictions, and runtime verification distinct. Manual changelog use must remain available without a provider. Changes to persistence should test migration and historical evidence resolution, not just successful startup.

For substantial architecture or feature proposals, open an [issue](https://github.com/lead21pc/Capability-PromptManager/issues) first. Use sanitized fixtures and logs; contributions should not depend on access to private documents or a maintainer's API key.
