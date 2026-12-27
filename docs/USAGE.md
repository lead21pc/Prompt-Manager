# User guide

[Back to README](../README.md) · [Development guide](DEVELOPMENT.md)

This guide covers the document workspace in the repository root. The interface is available in Vietnamese (default) and English; names in bold are the English button labels, and other actions are described.

## Interface and settings

| Tab | Use it to |
| --- | --- |
| Home | Choose an area, go on with a recent file or unsaved draft, add a folder, or create a file. |
| Write | Edit a file with its preview, variables, trial runs, or outline beside it. |
| Compare | Pick two files, from any folder, and read the coloured diff or only the differences. |
| Audit | Check a text by hand or with a model, whole or part by part. |
| Changelog | Turn recorded Changes into reviewed Entries. |
| Versions | Name and compare versions, follow the core of a project, and read the save history of a file. |
| Library | Read how to write changelogs, rationales, and audits, copy an outline, and see three project instructions compared. |
| Settings | Change the look, choose visible tabs, and connect AI providers. |

The language switch at the bottom left applies at once, including to an error already on screen, and keeps unsaved text. **Simple** hides measurements and rarely used controls; **Advanced** adds sources, revisions in comparisons, SHA-256 hashes, ranges, the structure check, and dates. Error and safety messages appear in both.

Settings are stored in localStorage for the browser profile or desktop app. By default the interface scale follows the window size.

An expand button lifts a panel above the page. Click outside it, press Esc, or use the button again to put it back; your reading position is kept.

## Areas

Custom Instruction holds text for the instruction box of an app. Prompt / Megaprompt holds text sent as a message. AGENTS.md holds rule files that coding tools read from a project, including `CLAUDE.md`, `SKILL.md`, Cursor, and Copilot files.

The app guesses the area from the file name, its folders, and whether the text has `{{variables}}`. A file it cannot place appears in every area. Change the area with the selector above the editor; the choice is stored in the app data, never in the file. Files of the other areas are folded under **Other areas** in the file list, and Compare lists everything.

## Open and edit documents

1. Start the application using the [README instructions](../README.md#install).
2. Add an existing folder on Home or in Write by entering its absolute path. The desktop app also provides a native folder picker. A folder added in Compare is only listed there; anywhere else it becomes the folder you work in.
3. Open a `.txt`, `.md`, `.mdc`, `.yaml`, or `.yml` file, or type a name to create one in the open folder. A name may include subfolders; without an extension it becomes `.md`. Creating never replaces an existing file.
4. Edit its raw text and explicitly save when ready.

Files stay in their original folder. The app also keeps an exact copy of each version it reads in its data directory, starting when you add a folder. Symlinks and junctions are not followed; `.git`, `node_modules`, and the workspace metadata directory are skipped during scanning.

UTF-8 with or without a BOM is supported. Saving preserves LF or CRLF. Files with mixed line endings can be read, but changed saves are refused to avoid silently normalizing the original bytes. Invalid YAML can still be inspected, edited as raw text, and compared.

Use the path filter to narrow the tree. Content search returns line numbers and excerpts, including matches from parsed Markdown/YAML structure. Rescan or search to observe files added, renamed, or deleted outside the app.

## Preview for a platform

The preview beside the editor follows the current draft, including unsaved edits, and never changes the file. The Prompt / Megaprompt area has its own panels instead, described below.

1. Choose a platform. Known filenames such as `CLAUDE.md`, `SKILL.md`, and `*.mdc` are detected; your choice is remembered per document.
2. Read the checks: characters or lines used, required frontmatter, and text that would be pasted unintentionally. For platforms with a hard character limit, the text past the limit is highlighted for the selected plan.
3. Switch between the raw text and basic Markdown formatting. Tables are not formatted, HTML/XML tags stay visible as text, and images are not loaded.
4. Copy puts the whole draft on the clipboard, even when it exceeds the limit.

Characters are counted as UTF-16 units; a platform may count some emoji differently. Platform limits change, so the panel shows when they were last checked. The limits for ChatGPT and Claude projects (8,000 and 32,768 characters) were read inside those apps; the vendors do not publish them. When a platform shows you another number, enter it under **Settings › Platform limits**. The preview and Versions use it at once, and one button brings back the figure of the app.

## Fill and try a prompt

These panels appear beside the editor in the Prompt / Megaprompt area. Values and answers are stored on this computer for that file and never go into it.

- **Fill blanks** shows a box for each `{{name}}` in the draft and the finished text below. Keep several sets of values. Copy puts the finished text on the clipboard; blanks left empty stay visible as written.
- **Trial run** sends the finished text to a connected provider and keeps the answer in A or B, then compares the two. Without a provider, paste answers from elsewhere. List what an answer must contain to have both checked for it. Two answers are two samples, not a measurement of the prompt.
- **Outline** (also in the other areas) lists the sections with their sizes and the rules that share most of their words. Select one to go to it.

## Drafts and save conflicts

Every keystroke is kept in the app's browser storage at once, and about a second later in the data folder on disk. Editing a draft does not change your file; only **Save file** does. When the app opens again it returns to the last file, its draft, and the cursor position. If the browser storage is cleared or damaged, the draft is taken from the data folder.

While you write, a recovery copy is kept every 5 minutes for 7 days. **Recovery copies** above the editor compares one with the current draft and brings it back as the draft. A discarded draft stays among the copies.

If the file changes externally, saving is blocked and the draft is retained. Reopening the file restores that draft with its original hash.

Revision snapshots are immutable. If a snapshot is found damaged while its exact original bytes are being read again, it is rewritten from those bytes; otherwise it is reported as unavailable. If snapshot storage is unavailable, saving is blocked before the file is written. If the file is written but metadata cannot be confirmed, the app reports that discrepancy and retains the draft; scan or reopen after storage is restored to recover the observed state.

## Versions and core

A version is a name on the exact text of a file at one moment. The app keeps that text, so later edits to the file do not change the version.

1. In Versions, record a version: choose the file, its name such as `v1.2`, where it is used, and an optional project or set name. A prompt needs a name.
2. Each place of use and project name is one line. Marking a version as in use replaces the previous one in that line only.
3. The app suggests which version came before from the numbers. Confirm or change it.
4. Tick two versions to compare them, in any order and from any line of the area.

A project instruction often starts from a general one. Record the general one as a version, in any folder, then choose it under **Core taken from**. The app shows how many sentences of that core are present word for word, which are not, and, when the general line has a newer version in use, what was added since. It compares wording only and changes nothing.

Removing a version removes its name, not the kept text or the file. A version that another one uses as its core or as its previous version cannot be removed.

## Revision history and comparison

Opening or observing a changed file records a revision backed by its original bytes. A revision's timestamp records when the app observed it, not when the document was originally created.

To compare documents:

1. Open the folders you need. Several folders can be listed at once, and adding, closing or reopening one leaves the current pair and result alone. The list is remembered for the next start.
2. Drag a file onto side A or B, or tick it. The first ticked file goes to A, the second to B, and further ones are offered in the selector of each side. Each side uses CURRENT, or in Advanced mode one of that document's revisions.
3. The comparison runs as soon as dragging or ticking completes a pair. After choosing in a selector or pasting text, press **Compare A/B**. Use the split or inline view and change navigation to inspect the line/word diff.

Drag the bar above the result to change the height of the picker; double-click it to reset. **Recent pairs** brings back one of the last eight pairs of files in one click, including its folders.

### Only the differences

**Automatic Diff** splits both texts into sentences and list items and shows only those that differ: changed, lost, added, or moved to another place. Select a kind to see it alone. **Show the whole text** returns to the full diff. This is done by comparing words, without AI, so a rule that was fully reworded appears as one lost and one added. Differences in bullets, spacing or line breaks appear only in the full diff.

**Ask Agents** sends the differences now listed to the chosen provider and shows an answer under each: same, weaker, stronger, different, lost, new, or unclear. Both whole texts go along when they fit, so that the model can find a rule that lives elsewhere; otherwise the panel says that only the list was sent. Long lists take several calls, and the number is shown before you ask. When the model says that a missing rule is still kept, it must quote the sentence that keeps it; the app checks the quote and warns when it is not in the text. The answers are an opinion about wording and are not stored. Without a provider, copy the question and paste it into any chat.

To compare a prompt from outside the app, leave a side without a file and paste the text into its box; no folder is needed. Pasted text is kept only while the app is open, and a comparison that uses it cannot be recorded as a Change, because there is no saved source to serve as evidence.

CURRENT means the file read from disk at comparison time. It does not mean an unsaved editor draft or an automatic fallback to the latest snapshot. Each side shows its file name; Advanced also shows the source identity and SHA-256 hash. A missing CURRENT file is an error; a historical revision remains usable if its snapshot is intact.

The path filter does not clear hidden comparison candidates. Reloading clears the pair; bring it back from Recent pairs. Editor drafts remain separate from the comparison. In split view, the two panes scroll independently; change navigation moves both to the selected change. The buttons above each side copy that version's text or expand it above the page; the button in the toolbar expands both sides.

CRLF and LF are equivalent for comparison, while a final newline remains significant. This physical comparison does not infer author intent or prove behavioral effects.

## Check by hand

The Audit tab works without AI. Paste a prompt or keep a selection, choose **Check by hand**, and answer each question with fine or problem, adding a note where needed. The app lists what it can measure: length, places that look unfilled, repeated lines, and lines with "always" or "never". Paste a second version to add a question about lost guarantees. Answers are stored on this computer for that exact text, and can be copied as Markdown. The result covers the wording only.

## Optional AI operations

Under **Settings › AI connection**, open the provider, tick **Allow use**, fill in what it asks for, and press **Save connection**. The **Base URL** of a cloud provider appears only in Advanced mode. Then choose a provider in the Audit tab. The model defaults to the saved one and can be changed in Advanced mode. No provider is required for the manual document or changelog workflow.

Select text from a saved CURRENT document or a historical snapshot, then keep one or two selections in the operation panel. An unsaved or stale CURRENT selection must be refreshed before use. A selected diff region can also be included.

| Operation | Intended output |
| --- | --- |
| Explain | Explain the selected material without rewriting it. |
| Audit | Find rule conflicts, duplicated ownership, over-broad triggers, and lost guarantees. Each finding carries a class, a quote, the responsible rule, the smallest fix, and a test. |
| Improve | Propose a replacement for selection A, using B as optional reference material. |
| Predict | Separate observed changes, semantic interpretations, and uncertain predicted effects. |

In Advanced mode, the result shows the source and context that were sent. Context is derived from nearby text or enclosing Markdown/YAML structure; it is bounded unless the full-document option is explicitly selected. Requests exceeding the 48,000-character limit are rejected; use the check below for longer text.

Audit reads wording, so it never confirms a behavioral failure. The application checks every quote against the material it sent and flags those that do not match. A lost guarantee can only be reported when two versions or a diff were supplied; otherwise the finding is shown as a regression risk.

### Check a long text part by part

Choose **Take the whole open file**, or keep a long passage. When it is longer than one part (about 12,000 characters), a separate panel splits it at its headings and audits the parts in order, one model call each. You can stop after the current part and continue later, and only failed parts are run again. The names of all parts are sent with each one, but not their text, so two clashing rules in different parts can be missed; check those passages together as A and B.

For Improve, preview the replacement before applying it. Applying changes only the current editor draft; save the file separately. Historical selections can receive suggestions but cannot be applied directly to CURRENT. Stale responses do not become applicable replacements. The results are kept only while the app is open, unlike the persistent changelog records below.

Command-line tools use the account already signed in to that tool. The app starts only `claude`, `codex`, or `gemini` from PATH, sends the text through standard input, runs it in an empty temporary folder, and requests no tools (Claude Code), a read-only sandbox (Codex), or default approvals, which refuse changes when nobody can confirm (Gemini). Leave the model as `default` to use the tool's own model. The text still goes to that tool's provider. Claude Code is started in safe mode, so your own `CLAUDE.md`, plugins and hooks do not influence the answer; Codex and Gemini may still apply the global instructions you set up in them.

Provider settings saved in the app take precedence for keys; Gemini can also use `GEMINI_API_KEY` from the process environment. If that variable is set when `db.json` is first created, the key is saved there unencrypted. Cloud providers require credentials. LM Studio and Ollama adapters can use a reachable local endpoint without a cloud API key. There is no automatic provider fallback for these workspace operations.

## Changelog and evidence

### Record a Change

Compare two sources, then explicitly record the comparison as a Change. When A and B come from two folders, the Change belongs to the folder of B, and its changelog can be opened from there. A zero-change comparison is rejected. Comparing, saving a file, or recording a revision does not automatically create a changelog Entry.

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

- **Structure** is measured from the recorded snapshots: characters as stored and as pasted, UTF-8 bytes, line endings, final newline, trailing whitespace, BOM, and SHA-256. In Advanced mode, the same line appears under the editor for the saved file.
- **Model behavior** starts as not run. Mark it user-reported or controlled only with a note giving the environment, method, and result. Accepting an Entry does not change this state.

Copy Markdown produces the saved Entry text followed by this boundary, ready for a changelog file. The boundary is generated by the application, not by the AI proposal.

A delayed response stays tied to its original Changes. If the selection changes while generation is in flight, reload the changelog to inspect the saved proposal for the original selection.

### Review states and evidence

An accepted Entry requires resolvable Change evidence. Accepted text and evidence are locked. To edit it, explicitly confirm reopening it as proposed, make the change, and accept it again. Rejected Entries remain retained and locked. There is no action that deletes this history.

Expand an Entry's evidence to read source paths, hashes, change ranges, and the relevant before/after lines; Advanced adds document IDs and revision information. If the original snapshot is missing or corrupt, the Entry and source metadata remain visible with an unavailable-evidence indication. The app does not substitute the current file or another revision.

### Dates

| Field | Meaning |
| --- | --- |
| `observedAt` | When a Change was recorded. |
| `entryCreatedAt` | When the Entry was created in the app. |
| `acceptedAt` | Its most recent acceptance time; retained while explicitly reopened. |
| `proposedHistoricalDate` | An unverified date proposal with a basis, uncertainty, and user/LLM origin. |

A missing historical date remains unknown. A date proposal stays proposed and unverified even after the Entry is accepted. It never becomes a verified date or the default ordering clock. Revision observation timestamps are not document creation dates.

## Data storage and backups

| Data | Browser run, by default | Windows desktop, by default |
| --- | --- | --- |
| Workspace metadata, revisions, Changes, Entries, evidence links | `data/workspace/workspace.sqlite` | `%APPDATA%\Prompt Manager\workspace\workspace.sqlite` |
| Immutable original bytes | `data/workspace/snapshots/<sha256>` | `%APPDATA%\Prompt Manager\workspace\snapshots\<sha256>` |
| Provider settings, and prompts left from version 0.1 | `data/db.json` | `%APPDATA%\Prompt Manager\db.json` |
| Areas, versions, drafts, and recovery copies | In `workspace.sqlite` above | In `workspace.sqlite` above |
| Newest draft, prompt values and answers, interface settings | Browser localStorage at the current origin | Electron localStorage in its user-data directory |
| Desktop diagnostics | Not applicable | `%APPDATA%\Prompt Manager\desktop.log` |

The document files themselves remain in the folders you registered. API keys in `db.json` are unencrypted. Protect backups and omit credentials and private content from issue reports.

SQLite schema version is currently **4**. Migrations from earlier versions only add tables and columns and do not replace revision storage. Newer or damaged databases are refused rather than reset, so an older application version cannot open a database that a newer one has upgraded.

For browser runs (`npm run dev` or `npm start`), `PROMPT_MANAGER_DB_PATH` changes the JSON path and `PROMPT_MANAGER_WORKSPACE_DATA` changes the workspace metadata directory. Without the latter override, workspace metadata defaults to a `workspace/` directory beside the configured JSON file. Desktop sets these paths from Electron user data instead; use an absolute `PROMPT_MANAGER_USER_DATA` path to select a different desktop data directory.

Before backing up or copying app data, close the application and stop its backend. Back up the entire workspace metadata directory, including snapshots, alongside the original document folders. Copy `db.json` separately if you need provider settings or prompts from version 0.1.

To move browser app data into a fresh desktop profile, back up the source, close both modes, and copy `db.json` plus the complete `workspace/` directory into a destination that has neither. Do not overwrite existing destination data. Registered workspace paths still point to the original document folders.

If storage is damaged, retain the original files for recovery. Re-registering documents in a new metadata directory reconstructs their current state, not the old revision identities or changelog history. Rename recognition is a bounded filesystem-identity/hash heuristic, not a guarantee across moves or replacements.

## Desktop troubleshooting

- The desktop backend uses `127.0.0.1:43127`. If that port is occupied, the app reports an error and exits; close the conflicting process before retrying.
- An unavailable user-data directory or backend failure produces an error dialog. Inspect `desktop.log` in the selected user-data directory.
- A backend crash is not automatically restarted. Close and reopen the app after resolving the cause.
- If `Prompt Manager.bat` stops, its window stays open with the reason: Node.js missing or too old, no connection for the first download, a build error, or the app being open while its source changed.
- To force a clean start, close the app, delete `node_modules`, `dist`, and `desktop-dist` in the source folder, and open the `.bat` file again. Your data is not in that folder.

For unresolved problems, open an [issue](https://github.com/lead21pc/Prompt-Manager/issues) with sanitized reproduction details.
