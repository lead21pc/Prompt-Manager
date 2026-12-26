# User guide

[Back to README](../README.md) · [Development guide](DEVELOPMENT.md)

This guide covers the document workspace in the repository root. The interface is available in Vietnamese (default) and English; actions below are described rather than presented as exact button labels.

## Interface and settings

| Tab | Use it to |
| --- | --- |
| Write | Open a folder, edit a file, and preview it for a platform. |
| Compare | Pick two files or revisions and read the coloured diff. |
| Audit | Send a kept passage or change to a model. |
| Changelog | Turn recorded Changes into reviewed Entries. |
| Versions | Read or compare earlier revisions of the open file. |
| Library | Read why changelogs, audits, and rationales exist and how to write them. |
| Settings | Change the look, choose visible tabs, and connect AI providers. |

The language switch at the bottom left applies at once, including to an error already on screen, and keeps unsaved text. **Simple** hides measurements and rarely used controls; **Advanced** adds sources, revisions in comparisons, SHA-256 hashes, ranges, the structure check, dates, and the older prompt library. Error and safety messages appear in both.

Settings are stored in localStorage for the browser profile or desktop app. By default the interface scale follows the window size.

## Open and edit documents

1. Start the application using the [README instructions](../README.md#getting-started).
2. Register an existing folder by entering its absolute path. The desktop app also provides a native folder picker.
3. Open a `.txt`, `.md`, `.mdc`, `.yaml`, or `.yml` file from the folder tree.
4. Edit its raw text and explicitly save when ready.

Files stay in their original folder. The app does not copy the working documents into its data directory. Symlinks and junctions are not followed; `.git`, `node_modules`, and the workspace metadata directory are skipped during scanning.

UTF-8 with or without a BOM is supported. Saving preserves LF or CRLF. Files with mixed line endings can be read, but changed saves are refused to avoid silently normalizing the original bytes. Invalid YAML can still be inspected, edited as raw text, and compared.

Use the path filter to narrow the tree. Content search returns line numbers and excerpts, including matches from parsed Markdown/YAML structure. Rescan or search to observe files added, renamed, or deleted outside the app.

## Preview for a platform

The preview beside the editor follows the current draft, including unsaved edits, and never changes the file.

1. Choose a platform. Known filenames such as `CLAUDE.md`, `SKILL.md`, and `*.mdc` are detected; your choice is remembered per document.
2. Read the checks: characters or lines used, required frontmatter, and text that would be pasted unintentionally. For platforms with a hard character limit, the text past the limit is highlighted for the selected plan.
3. Switch between the raw text and basic Markdown formatting. Tables are not formatted, HTML/XML tags stay visible as text, and images are not loaded.
4. Copy puts the whole draft on the clipboard, even when it exceeds the limit.

Characters are counted as UTF-16 units; a platform may count some emoji differently. Platform limits change, so the panel shows when they were last checked.

## Drafts and save conflicts

Drafts are kept in localStorage for the same application origin and browser profile. Editing a draft does not change the file on disk. Local draft storage can fail, for example when its quota is exhausted; the UI reports the failure.

If the file changes externally, saving is blocked and the draft is retained. Reopening the file can restore that draft with its original hash. Copy or compare unsaved text before explicitly discarding the draft and reloading disk content.

Revision snapshots are immutable. If a snapshot is found damaged while its exact original bytes are being read again, it is rewritten from those bytes; otherwise it is reported as unavailable. If snapshot storage is unavailable, saving is blocked before the file is written. If the file is written but metadata cannot be confirmed, the app reports that discrepancy and retains the draft; scan or reopen after storage is restored to recover the observed state.

## Revision history and comparison

Opening or observing a changed file records a revision backed by its original bytes. A revision's timestamp records when the app observed it, not when the document was originally created.

To compare documents:

1. Check the comparison candidates in the folder tree. Clicking a filename opens the editor independently.
2. Choose document A and document B. Each side can use CURRENT or one of that document's revisions.
3. Compare A/B. Use the split or inline view and change navigation to inspect the deterministic line/word diff.

To compare a prompt from outside the app, leave a side without a file and paste the text into its box; no folder is needed. Pasted text is kept only while the app is open, and a comparison that uses it cannot be recorded as a Change, because there is no saved source to serve as evidence.

CURRENT means the file read from disk at comparison time. It does not mean an unsaved editor draft or an automatic fallback to the latest snapshot. Each side displays its source identity and SHA-256 hash. A missing CURRENT file is an error; a historical revision remains usable if its snapshot is intact.

The path filter does not clear hidden comparison candidates. Changing workspace or reloading clears comparison selections. Editor drafts remain separate from the comparison. In split view, the two panes scroll independently; change navigation moves both to the selected change. The buttons above each side copy that version's text or expand it to fill the tab; the button in the toolbar expands both sides.

CRLF and LF are equivalent for comparison, while a final newline remains significant. This physical comparison does not infer author intent or prove behavioral effects.

## Check by hand

The Audit tab works without AI. Paste a prompt or keep a selection, choose **Check by hand**, and answer each question with fine or problem, adding a note where needed. The app lists what it can measure: length, places that look unfilled, repeated lines, and lines with "always" or "never". Paste a second version to add a question about lost guarantees. Answers are stored on this computer for that exact text, and can be copied as Markdown. The result covers the wording only.

## Optional AI operations

Save provider settings under Settings › AI connection, then choose a provider in the Audit tab. The model defaults to the saved one and can be changed in Advanced mode. No provider is required for the manual document or changelog workflow.

Select text from a saved CURRENT document or a historical snapshot, then keep one or two selections in the operation panel. An unsaved or stale CURRENT selection must be refreshed before use. A selected diff region can also be included.

| Operation | Intended output |
| --- | --- |
| Explain | Explain the selected material without rewriting it. |
| Audit | Find rule conflicts, duplicated ownership, over-broad triggers, and lost guarantees. Each finding carries a class, a quote, the responsible rule, the smallest fix, and a test. |
| Improve | Propose a replacement for selection A, using B as optional reference material. |
| Predict | Separate observed changes, semantic interpretations, and uncertain predicted effects. |

The panel shows the source/context sent with the operation. Context is derived from nearby text or enclosing Markdown/YAML structure; it is bounded unless the full-document option is explicitly selected. Requests exceeding the 48,000-character limit are rejected.

Audit reads wording, so it never confirms a behavioral failure. The application checks every quote against the material it sent and flags those that do not match. A lost guarantee can only be reported when two versions or a diff were supplied; otherwise the finding is shown as a regression risk.

For Improve, preview the replacement before applying it. Applying changes only the current editor draft; save the file separately. Historical selections can receive suggestions but cannot be applied directly to CURRENT. Stale responses do not become applicable replacements. M2 operation results are session-only, unlike the persistent changelog records below.

Command-line tools use the account already signed in to that tool. The app starts only `claude`, `codex`, or `gemini` from PATH, sends the text through standard input, runs it in an empty temporary folder, and requests no tools (Claude Code), a read-only sandbox (Codex), or default approvals, which refuse changes when nobody can confirm (Gemini). Leave the model as `default` to use the tool's own model. The text still goes to that tool's provider. Claude Code is started in safe mode, so your own `CLAUDE.md`, plugins and hooks do not influence the answer; Codex and Gemini may still apply the global instructions you set up in them.

Provider settings saved in the app take precedence for keys; Gemini can also use `GEMINI_API_KEY` from the process environment. Cloud providers require credentials. LM Studio and Ollama adapters can use a reachable local endpoint without a cloud API key. There is no automatic provider fallback for these workspace operations.

## Changelog and evidence

### Record a Change

Compare two sources, then explicitly record the comparison as a Change. A zero-change comparison is rejected. Comparing, saving a file, or recording a revision does not automatically create a changelog Entry.

A Change keeps a stable ID, workspace identity, both document/source descriptors, hashes, and its observation time. CURRENT sources retain their CURRENT kind while referencing the immutable revision snapshots already created by the workspace. Later edits or deletion of the source file do not rebind the recorded Change.

### Write or generate an Entry

1. Open Changelog and select one or more recorded Changes.
2. Create a manual Entry, or expand AI generation and choose a provider/model.
3. Review and edit the proposed text. Attach additional selected Changes if needed.
4. Inspect the evidence, then explicitly accept or reject the Entry.

One Entry can cover Changes from multiple documents. Filter by document or by `proposed`, `accepted`, and `rejected` status. Entries are ordered by creation time descending, with ID as the tie-breaker.

AI generation sends selected Changes' provenance and changed lines, plus any optional instruction. The payload is limited to 48,000 characters. It saves a proposed Entry, never an accepted one. Provider/model metadata, source hashes, and the original proposal text are retained so user edits remain distinguishable from the original model output.

### Verification boundary

Each Entry separates what was measured from what was observed:

- **Structure** is measured from the recorded snapshots: characters as stored and as pasted, UTF-8 bytes, line endings, final newline, trailing whitespace, BOM, and SHA-256. The same line appears under the editor for the saved file.
- **Model behavior** starts as not run. Mark it user-reported or controlled only with a note giving the environment, method, and result. Accepting an Entry does not change this state.

Copy Markdown produces the saved Entry text followed by this boundary, ready for a changelog file. The boundary is generated by the application, not by the AI proposal.

A delayed response stays tied to its original Changes. If the selection changes while generation is in flight, reload the changelog to inspect the saved proposal for the original selection.

### Review states and evidence

An accepted Entry requires resolvable Change evidence. Accepted text and evidence are locked. To edit it, explicitly confirm reopening it as proposed, make the change, and accept it again. Rejected Entries remain retained and locked. M3 provides no history deletion action.

Expand an Entry's evidence to read source paths, document IDs, revision information, hashes, change ranges, and the relevant before/after lines. If the original snapshot is missing or corrupt, the Entry and source metadata remain visible with an unavailable-evidence indication. The app does not substitute the current file or another revision.

### Dates

| Field | Meaning |
| --- | --- |
| `observedAt` | When a Change was recorded. |
| `entryCreatedAt` | When the Entry was created in the app. |
| `acceptedAt` | Its most recent acceptance time; retained while explicitly reopened. |
| `proposedHistoricalDate` | An unverified date proposal with a basis, uncertainty, and user/LLM origin. |

A missing historical date remains unknown. A date proposal stays proposed and unverified even after the Entry is accepted. It never becomes a verified date or the default ordering clock. Revision observation timestamps are not document creation dates.

## Data storage and backups

| Data | Browser/source run, by default | Windows desktop, by default |
| --- | --- | --- |
| Workspace metadata, revisions, Changes, Entries, evidence links | `data/workspace/workspace.sqlite` | `%APPDATA%\Prompt Manager\workspace\workspace.sqlite` |
| Immutable original bytes | `data/workspace/snapshots/<sha256>` | `%APPDATA%\Prompt Manager\workspace\snapshots/<sha256>` |
| Older prompt library and provider settings | `data/db.json` | `%APPDATA%\Prompt Manager\db.json` |
| Drafts and interface settings | Browser localStorage at the current origin | Electron localStorage in its user-data directory |
| Desktop diagnostics | Not applicable | `%APPDATA%\Prompt Manager\desktop.log` |

The document files themselves remain in the folders you registered. API keys in `db.json` are unencrypted. Protect backups and omit credentials and private content from issue reports.

SQLite schema version is currently **3**. Migrations from versions 1 and 2 only add tables and do not replace revision storage. Newer or damaged databases are refused rather than reset, so an older application version cannot open a database that a newer one has upgraded.

For browser/source runs, `PROMPT_MANAGER_DB_PATH` changes the JSON path and `PROMPT_MANAGER_WORKSPACE_DATA` changes the workspace metadata directory. Without the latter override, workspace metadata defaults to a `workspace/` directory beside the configured JSON file. Desktop sets these paths from Electron user data instead; use an absolute `PROMPT_MANAGER_USER_DATA` path to select a different desktop data directory.

Before backing up or copying app data, close the application and stop its backend. Back up the entire workspace metadata directory, including snapshots, alongside the original document folders. Copy `db.json` separately if you need provider settings or the older library. Browser and Electron drafts belong to their respective profiles and are not automatically migrated.

To move browser app data into a fresh desktop profile, back up the source, close both modes, and copy `db.json` plus the complete `workspace/` directory into a destination that has neither. Do not overwrite existing destination data. Registered workspace paths still point to the original document folders.

If storage is damaged, retain the original files for recovery. Re-registering documents in a new metadata directory reconstructs their current state, not the old revision identities or changelog history. Rename recognition is a bounded filesystem-identity/hash heuristic, not a guarantee across moves or replacements.

## Desktop troubleshooting

- The desktop backend uses `127.0.0.1:43127`. If that port is occupied, the app reports an error and exits; close the conflicting process before retrying.
- An unavailable user-data directory or backend failure produces an error dialog. Inspect `desktop.log` in the selected user-data directory.
- A backend crash is not automatically restarted. Close and reopen the app after resolving the cause.
- Extract the entire portable package. Keeping only the executable omits required runtime files.

For unresolved problems, open an [issue](https://github.com/lead21pc/Prompt-Manager/issues) with sanitized reproduction details.
