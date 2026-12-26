# Development guide

[Back to README](../README.md) · [User guide](USAGE.md)

## Source setup

Use Node.js 22.13.0 or later with `node:sqlite`, npm, and Git. Windows is the qualified desktop target. The checked-in `package-lock.json` is the dependency baseline.

```powershell
git clone https://github.com/lead21pc/Prompt-Manager.git
cd Prompt-Manager
npm ci
```

Electron downloads its runtime during installation. If your npm policy blocks its install script, review and allow that dependency's installation before continuing. Do not use the archived package files for the current application.

The current offline workflow needs no environment file. The existing `.env.example` contains older AI Studio deployment notes; it is not required setup for the document workspace. Configure providers through the app when testing optional AI features. Do not add actual credentials to tracked files.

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

Production serves built assets, does not start Vite, and does not enable renderer DevTools. The desktop backend runs as an Electron utility process and binds to `127.0.0.1:43127`. It must signal readiness before the window opens. Closing the app shuts down its backend; an unexpected backend exit is surfaced instead of automatically respawning it.

## Verification

From an installed checkout:

```powershell
npm run lint
npm test
npm run build
npm run desktop:compile
npm run test:ui
npm run test:desktop
```

| Command | Scope and prerequisites |
| --- | --- |
| `npm run lint` | TypeScript checking with `tsc --noEmit`. |
| `npm test` | Backend M0-M3, foundation, preview, verification, and message tests: every server message must have a Vietnamese and an English version; persistence, file handling, diff/selection provenance, provider fixtures, changelog states, and evidence. |
| `npm run build` | Vite frontend build and bundled Node server. |
| `npm run desktop:compile` | Electron main, preload, and utility-process backend bundles. |
| `npm run test:ui` | Browser workflows using Playwright and installed Microsoft Edge; build frontend assets first. |
| `npm run test:desktop` | Electron workflows and lifecycle/error tests; build assets and desktop bundles first. Requires a graphical Windows session and a free port 43127. |

UI and desktop suites use temporary app data. Provider-backed tests use loopback HTTP fixtures rather than live provider keys or billed model calls. Some dependency failures and native dialog return values are simulated; these checks do not establish end-to-end native picker completion or live model quality.

M3 tests cover migration/reopen, immutable CURRENT evidence, multiple documents, acceptance/rejection, explicit reopening, date proposals, provider errors, stale responses, and evidence loss. Its Electron test closes and restarts the app. Passing these tests does not establish behavior for every real document or provider.

The `PROMPT_MANAGER_TEST_EXE` override in `tests/desktop.test.ts` targets that host/lifecycle suite. The M2 and M3 desktop suites currently launch the source-checkout Electron app directly, so the override must not be described as testing all milestones against a packaged executable.

For a manual native-picker check, start the desktop app with a temporary data directory, open its workspace picker, select a fixture folder in the actual Windows dialog, edit and save a file, then close and reopen the app. Confirm the disk contents, revision history, and expected app-data location. Automated dialog fixtures do not replace this check.

## Windows packaging

```powershell
npm run desktop:build
```

The command builds production assets and Electron bundles, then uses electron-builder to create a Windows x64 portable ZIP under `release/`. The current filename pattern is `Prompt-Manager-<package-version>-win-x64.zip`. The package version comes from `package.json`; it is not a count of implemented milestones.

Extract the complete ZIP before running `Prompt Manager.exe`. The packaged backend uses Electron's runtime and bundled dependencies, so the receiving machine does not need Node.js or npm. Code signing, an installer target, automatic updates, and publication are not configured. Creating a local ZIP does not create a GitHub Release.

The M3 source-checkout production Electron flow has been exercised; its packaged executable has not been qualified. Validate the actual extracted artifact separately before making a release claim.

## Architecture and repository layout

The application uses React and TypeScript for the UI, Express for its local API, SQLite for workspace persistence, and Electron for the Windows host. Deterministic comparisons use the shared diff engine. AI operations reuse the common provider transport.

| Path | Responsibility |
| --- | --- |
| `src/App.tsx`, `src/shell.css` | Tabbed shell; all shell styles are scoped under `#pm`. |
| `src/settings.ts` | Interface settings, language, and `useUi()`. |
| `src/messages.ts` | Vietnamese/English table for server messages; add an entry with each new message. |
| `src/LegacyApp.tsx` | Older prompt library, opened from Settings in Advanced mode. |
| `src/components/DocumentWorkspace.tsx` | Document editor, revision views, comparison controls, and workspace integration. |
| `src/instruction-platforms.ts` | Platform profiles, limits with their check date, frontmatter parsing, and deterministic checks. |
| `src/verification.ts` | Wording for measured structure, behavioral evidence, and changelog export. |
| `src/components/InstructionPreview.tsx` | Read-only platform preview of the current draft. |
| `src/components/OperationPanel.tsx` | Selection-based AI operation review and draft application. |
| `src/components/ChangelogPanel.tsx` | Recorded Changes, Entry review, and evidence display. |
| `backend/workspace.ts` | Workspace identity, file access/save, snapshots, revisions, and SQLite initialization/migration. |
| `backend/document-diff.ts` | Shared physical line/word diff and facts. |
| `backend/llm-operation.ts` | Selection validation, context assembly, and structured M2 results. |
| `backend/changelog.ts` | Persistent Changes/Entries/evidence links, transitions, source resolution, and proposals. |
| `backend/execution.ts` | Shared provider calls used by workspace operations and older execution features. |
| `backend/workspace-api.ts` | Local document-workspace HTTP endpoints. |
| `server.ts` | Express host and retained older prompt-library API. |
| `desktop/` | Electron host, preload, utility backend, build, and packaging scripts. |
| `tests/` | Backend, browser, and desktop verification. |
| `legacy/`, `legacy_demo/` | Historical source archives, excluded from current entry points. |

Current workspace routes live under `/api/local`: workspace registration/scanning/search, document open/save, revisions, diff, AI operations, Changes, and changelog Entries. Source descriptors distinguish CURRENT document IDs from revision IDs. Hashes bind operations to the bytes actually observed; CURRENT has no fabricated revision ID.

SQLite schema version is 2. Its tables are `workspaces`, `documents`, `revisions`, `state`, `changes`, `changelog_entries`, and `changelog_evidence`. The last three are added transactionally when upgrading version 1. A Change references existing snapshot revisions; changelog storage does not duplicate full document contents. The older JSON library remains separate and is not automatically imported.

The desktop renderer has Node integration disabled, context isolation enabled, and sandboxing enabled. Its preload exposes the folder-picker boundary. Production navigation/new-window restrictions are implemented for the desktop origin. Host/Origin checks apply to both desktop and browser modes; browser mode accepts only loopback hostnames. These controls do not turn the application into an internet-facing or multi-user service.

## Configuration and troubleshooting

| Setting | Applies to | Purpose |
| --- | --- | --- |
| `PROMPT_MANAGER_DB_PATH` | Browser/source backend | Override the older library/provider JSON location. |
| `PROMPT_MANAGER_WORKSPACE_DATA` | Browser/source backend | Override the workspace SQLite/snapshot directory. |
| `PROMPT_MANAGER_USER_DATA` | Electron | Select a separate desktop user-data directory. Use an absolute path. |
| `GEMINI_API_KEY` | Provider transport | Optional Gemini key fallback if the saved provider configuration has no key. |

Desktop derives the first two paths from its selected user-data directory. For isolated manual desktop checks, set `PROMPT_MANAGER_USER_DATA` to an absolute temporary directory before launching, then remove the shell override afterwards. Preserve the original directory when investigating storage failures.

See the [user guide](USAGE.md#data-storage-and-backups) for schema compatibility, backups, and draft-storage boundaries. API keys in the JSON store are plaintext; never include them in commits, screenshots, or diagnostic attachments.

## Contribution expectations

Use a focused branch or fork for a pull request. Describe the concrete problem and resulting behavior, include reproduction steps for bugs, and report the checks actually run. Preserve unrelated local work and existing data formats unless the change specifically requires otherwise.

Keep observed diff facts, AI interpretations, predictions, and runtime verification distinct. Manual changelog use must remain available without a provider. Changes to persistence should test migration and historical evidence resolution, not just successful startup.

For substantial architecture or feature proposals, open an [issue](https://github.com/lead21pc/Prompt-Manager/issues) first. Use sanitized fixtures and logs; contributions should not depend on access to private documents or a maintainer's API key.
