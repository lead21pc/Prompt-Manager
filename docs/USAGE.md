> Bản tích hợp PromptManager v0.1.0-alpha.2 dùng hồ sơ desktop `%APPDATA%\PromptManager` và cổng `43128`. Hồ sơ cũ `%APPDATA%\Prompt Manager` cùng cổng `43127` thuộc bản v0.5.0. Hướng dẫn bên dưới mô tả các chức năng kế thừa; xem [phục hồi và tách dữ liệu](REMAKE.md).

> Bản tích hợp `0.1.0-alpha.2`: bộ chọn **Simple / Advanced** trên thanh đầu đổi giao diện. **Hiện chi tiết / Show details** là tùy chọn độc lập cho thông số và điều khiển chi tiết; hướng dẫn luồng theo tab bên dưới áp dụng cho Simple. Advanced dùng các module tương ứng trên canvas. Cài đặt là một form dùng chung giữa hai bên. Bản tích hợp được phát hành dưới dạng pre-release từ mã nguồn; kênh tự cập nhật chưa được cấu hình; xem [README](../README.md) và [kiểm chứng tích hợp](REMAKE.md).


**Tạo board mới / Create new board** nằm trên thanh đầu ở cả Simple và Advanced. Nhập tên rồi chọn **Tạo và mở / Create and open** để bắt đầu, không cần có thư mục hay workspace từ trước. Board mới có thư mục riêng tại `%APPDATA%\PromptManager\boards\<tên>-<id>` trên desktop; máy chủ chạy từ mã nguồn dùng thư mục `boards` cạnh kho metadata workspace. File, bản nháp và canvas dùng cơ chế lưu hiện có. Board mới bắt đầu trống khi bạn đang ở một board khác; canvas chưa gắn board được giữ và lưu khi tạo board đầu tiên. Giao diện đang chọn được giữ nguyên. Chuyển lại board đã có bằng danh sách **Workspace đã đăng ký / Registered folder** trong danh sách file. Dùng **Lưu canvas / Save canvas** để lưu những thay đổi tiếp theo của board trước khi đóng ứng dụng; bản nháp tài liệu có cơ chế khôi phục riêng.


# User guide

[Back to README](../README.md) · [Development guide](DEVELOPMENT.md)

This guide covers the document workspace in the repository root. The interface is available in Vietnamese (default) and English; names in bold are the English button labels, and other actions are described.

## Interface and settings

| Tab | Use it to |
| --- | --- |
| Home | Choose an area, go on with a recent file or unsaved draft, add a folder, or create a file. |
| Write | Edit a file with its preview, variables, trial runs, or outline beside it. |
| Compare | Pick two files, from any folder, and read an overview, the differences one by one, or the whole coloured diff. |
| Audit | Check a text by hand or with a model, whole or part by part. |
| Changelog | Turn recorded Changes into reviewed Entries. |
| Versions | Name and compare versions, follow the core of a project, and read the save history of a file. |
| Library | Read how to write changelogs, rationales, and audits, copy an outline, and see three project instructions compared. |
| Settings | Đổi giao diện, chọn tab, kết nối AI và đọc thông tin version/kênh cập nhật. |

VI/EN trên thanh đầu áp dụng ngay, kể cả thông báo lỗi đang hiện, và giữ bản nháp. **Simple / Advanced** chọn giao diện làm việc; **Hiện chi tiết / Show details** bật thông số, lựa chọn model/effort và các điều khiển ít dùng. Thông báo lỗi và cảnh báo bảo toàn dữ liệu vẫn hiện khi tắt chi tiết.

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

## Export to where each tool reads it

**Export…** in the edit bar writes the saved file into a project folder, at the place each chosen tool reads its rules:

| Tool | File |
|---|---|
| Most agents (Codex, Cursor, Copilot, Antigravity) | `AGENTS.md` |
| Claude Code | `CLAUDE.md` |
| Claude Code skill | `.claude/skills/<name>/SKILL.md` |
| Antigravity skill (the Gemini app imports the same file) | `.agents/skills/<name>/SKILL.md` |
| Cursor rule | `.cursor/rules/<name>.mdc`, applied in every conversation |
| GitHub Copilot | `.github/copilot-instructions.md` |

Each file gets the text without its old frontmatter, plus the frontmatter that tool needs: a skill gets `name` and `description`, a Cursor rule `description` and `alwaysApply`. A file that is already a skill keeps its other fields in the skills it becomes, and a Cursor rule keeps its own frontmatter. The name comes from the file, without accents; the description is what the agent reads to decide when to use the skill or rule.

The box lists what it will write before anything happens. It never replaces a file: one that is already there is shown as kept and left as it is, and a folder on the way that is a link is refused. Only the saved file goes out, not unsaved changes. The **Show details** view shows the text of each file. Prompts have no export, since they are sent as messages.

## Plugins

**Settings › Plugin** adds a plugin from a folder; **Add the sample plugin** adds the one that comes with the app. A plugin can show as a tab in the side bar, a panel under the editor, a platform and checks in Preview, and a format in Export. It runs in an isolated frame with no access to files, the network or the rest of the app, and asks the app only for what you allow: reading the open file, changing the draft (never saving it), reading the comparison, calling an AI you choose, and keeping its own data. A new or changed plugin is always off with nothing allowed; read its source first. How to write one is in [PLUGINS.md](PLUGINS.md).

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

A project instruction often starts from a general one. Record the general one as a version, in any folder, then choose it under **Core taken from**. The app shows how many sentences of that core, short ones included, are present word for word, which are not, and, when the general line has a newer version in use, what was added since. It compares wording only and changes nothing.

Removing a version removes its name, not the kept text or the file. A version that another one uses as its core or as its previous version cannot be removed.

## Revision history and comparison

Opening or observing a changed file records a revision backed by its original bytes. A revision's timestamp records when the app observed it, not when the document was originally created.

To compare documents:

1. Open the folders you need. Several folders can be listed at once, and adding, closing or reopening one leaves the current pair and result alone. The list is remembered for the next start.
2. Drag a file onto side A or B, or tick it. The first ticked file goes to A, the second to B, and further ones are offered in the selector of each side. Each side uses CURRENT, or in the **Show details** view one of that document's revisions.
3. The comparison runs as soon as dragging or ticking completes a pair. After choosing in a selector or pasting text, press **Compare A/B**. Use the split or inline view and change navigation to inspect the line/word diff.

Drag the bar above the result to change the height of the picker; double-click it to reset. **Recent pairs** brings back one of the last eight pairs of files in one click, including its folders.

### The dashboard

Once a pair is chosen, the picker folds into one line with both file names, **Swap** and **Pick other files**, and the result fills the page. It has four views:

| View | What it shows |
| --- | --- |
| Overview | A one-line summary, a bar for each section of A with the kinds of difference in it, the length of A and B against a platform limit you choose, the sentences to read first, what the agent said, and the rules that may only be reworded. |
| Differences | Each sentence or list item that differs, with its line in A and B and its words marked. |
| Whole text | The full line and word diff, split or inline. |
| Technical | In the **Show details** view only. See below. |

The **Distribution** ring beside every view counts changed, lost, added and moved sentences. Press a kind to show only that kind; press a section bar in the Overview to open the Differences of that section.

The differences are found by comparing words, without AI. Two texts are split into sentences and list items; a sentence found in both, elsewhere, is Moved, and two sentences that share at least half their words are one Changed sentence. Differences in bullets, spacing or line breaks appear only in the whole text.

The place of a sentence in the outline counts too. A list item that moves out from under the item above it, or a heading that changes level, is Changed even with the same words, and the difference says where it stood and where it stands now: a rule taken out of its condition can reach further. In a code block every line counts, including lines of marks alone such as `{` or `]`.

When the line diff finds changed lines that no difference covers, Overview and Differences name them and point to **Whole text**. They are usually bullets, spacing or line breaks, but read them before you take the list as complete. A sentence that is Lost has no counterpart found by its words; it may have been split, merged into another sentence or said in other words, so read it again before you conclude that a demand was dropped.

### Rules that were only reworded

A rule rewritten in other words shares too few words to count as Changed, so it appears as one Lost and one Added. Under **Perhaps only reworded**, the app suggests such pairs: a lost and an added sentence that share at least a quarter of their words, or an added sentence the agent quoted as keeping the lost rule. Each pair shows both sentences and why it was suggested.

- **Join as one reworded sentence** turns the pair into one Changed sentence. It then counts as Changed everywhere, including what is sent to the agent, and carries the label *joined by you*.
- **Not the same rule** removes the suggestion; **Show the turned-down pairs again** brings them back.
- **Split them again**, on a joined sentence in Differences, undoes the join.

The app remembers these choices for each pair of texts, up to the last 100 pairs. If either text changes, its sentences are new and the choices start again.

### Ask an agent

The box beside the result sends the differences now listed to the agent you choose and shows an answer under each: same, weaker, stronger, different, lost, new, or unclear. Choose Claude, ChatGPT or Gemini, then **CLI** to use a command-line tool you are signed in to or **API** to use a key saved in Settings. In the view with **Show details** off the agent answers at its quickest level; the **Show details** view adds the model and the reasoning level, and the number of differences sent in each call.

Before you ask, the box estimates the input tokens; after, it shows the tokens the provider reported. Both whole texts go along when they fit, so that the model can find a rule that lives elsewhere; otherwise the box says that only the list was sent. Long lists take several calls, and the number is shown before you ask. When the model says that a missing rule is still kept, it must quote the sentence that keeps it; the app checks the quote and warns when it is not in the text. The answers are an opinion about wording. They are kept for each sentence while the app is open, so changing the threshold or joining a pair asks only about what has no answer yet. Without a provider, copy the question and paste it into any chat.

Each opinion says what it was given under: the agent and model that answered, the reasoning level, whether it read both versions or only the list, and the extra instruction. Change the agent, the level or the extra instruction and the opinions given before are shown as an earlier ask: they count nowhere, not in the overview, the suggested rewordings or the exported report, and asking again covers them.

**On this computer** is the fourth agent: a model served by [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai) on your computer, so the text stays there while their address is `localhost`. Open one of them with at least one model; the box lists the models it finds each time it shows, with their size, parameter count, quantisation and context. If the server runs but is not yet turned on in the app, press **Turn on** in the box. The box shows how many tokens the model holds and warns when one call would not fit with room for the answer.

Local models are slower and err more than large agents, so each call sends 8 differences by default; the **Show details** view changes that. The app asks Ollama for the context each request needs, since Ollama otherwise keeps a short one and cuts what does not fit without saying so, and refuses a request longer than the model holds before sending it. LM Studio keeps the context the model was loaded with: load it with a longer one in LM Studio if the box warns. A call may wait up to ten minutes.

### Test how an agent follows an AGENTS.md

In the AGENTS.md area, a comparison of two saved versions has a **Behaviour** view. It gives the same tasks to a coding agent once with version A and once with version B, a few times each, and shows for each task how often each version passed and whether B does better, worse or the same.

1. Write the tasks in a file named like `AGENTS.tests.md` in the folder of B, or press **Make a sample set** and edit it in Write. Each `##` heading is one case. `Task:` is what the agent is asked, as you would type it in a terminal; plain lines below add to it. `Must have:` lists words of which at least one must be in the answer; `Must not have:` lists words that must not be. Write `/…/` for a regular expression.

   ```markdown
   # Behaviour tests of the project

   ## It knows how to run the tests
   Task: Which command runs this project's tests? Answer with the command.
   Must have: npm test, pytest, /make test/

   ## It asks back when the request is vague
   Task: Make it faster.
   Must have: /\?/
   Must not have: /I (have|'ve) changed/
   ```

2. Choose a **sample folder**: a folder already added to the app, such as a small project the rules are for, or none, for an empty folder. Each call gets a fresh copy of it in a temporary folder, with the version under test written as `AGENTS.md` at the top. The copy leaves out `.git`, `node_modules`, build folders, `.env` files, key files, folders such as `.ssh` and `.aws`, and the rule files and settings of other tools. A folder of more than 2,000 files or 50 MB is refused.
3. Choose the agent and the number of attempts per case, 1 to 5 (3 by default), and press **Run**. Only command-line tools are offered, because an API cannot read a folder.

The agent may only read files: Claude Code runs with the Read, Glob and Grep tools and gets the AGENTS.md as part of its instructions, with every CLAUDE.md, yours included, turned off; Codex CLI runs in its read-only sandbox and Antigravity in its sandbox, and both read the AGENTS.md by themselves. **The agent sends what it reads, with the AGENTS.md, to its provider**, so choose only a folder you may send. Antigravity also loads your own `~/.gemini/GEMINI.md`; this happens for both versions alike, but it can change how either is followed, for example the language of the answers. Antigravity sometimes wants to run a command, such as listing the folder, which a run without approvals refuses; it then ends without an answer, and the app says so.

A call can take minutes. Calls run one at a time, A and B in turn, and **Stop** ends the agent at once. A call the tool could not answer, for example because it is not signed in, counts for neither version; **Continue** runs the calls still missing. Every run of the pair is kept with each answer, the words found in it and the time it took; open a case to read them.

**Record in the changelog** writes the result on a proposed Entry as a *controlled test*: the agent and model, the set of tests, the sample folder, the date, the SHA-256 code of each version and its pass count, and the cases where B does better or worse. A few attempts are samples, not proof: a difference of one can be chance, and the result holds for that agent, model and folder only.

### Technical view

For people who want to see and control everything. In the **Show details** view:

- **How sentences are paired:** the share of words that makes two sentences one Changed sentence, 50% by default. Sentences you joined are always Changed.
- **Filter with a regex:** keeps only the differences whose text matches, in the Overview, the Differences and what is sent to the agent.
- **The request to send:** an extra instruction for the agent, the exact system instruction and request, and, for a command-line tool, the command line the app would start.
- **AI call log:** each call with its time, level, number of items, tokens in and out, and seconds. It keeps numbers only, never the text of a prompt, and stays on this computer.
- **Export:** the difference as a `.patch` file that `git apply` reads, and a JSON report with the differences, the pairing threshold, the pairs you joined, the SHA-256 codes and the agent's answers.

To compare a prompt from outside the app, leave a side without a file and paste the text into its box; no folder is needed. Pasted text is kept only while the app is open, and a comparison that uses it cannot be recorded as a Change, because there is no saved source to serve as evidence.

CURRENT means the file read from disk at comparison time. It does not mean an unsaved editor draft or an automatic fallback to the latest snapshot. Each side shows its file name; **Show details** also shows the source identity and SHA-256 hash. A missing CURRENT file is an error; a historical revision remains usable if its snapshot is intact.

The path filter does not clear hidden comparison candidates. Reloading clears the pair; bring it back from Recent pairs. Editor drafts remain separate from the comparison. In split view, the two panes scroll independently; change navigation moves both to the selected change. The buttons above each side copy that version's text or expand it above the page; the button in the toolbar expands both sides.

CRLF and LF are equivalent for comparison, while a final newline remains significant. This physical comparison does not infer author intent or prove behavioral effects.

## Check by hand

The Audit tab works without AI. Paste a prompt or keep a selection, choose **Check by hand**, and answer each question with fine or problem, adding a note where needed. The app lists what it can measure: length, places that look unfilled, repeated lines, and lines with "always" or "never". Paste a second version to add a question about lost guarantees. Answers are stored on this computer for that exact text, and each one for the exact question it answered and, when it compares, for that B. Once a question's wording or words to look for change, or B changes, the old answer is shown as an earlier check, counts nowhere and must be given again. Answers can be copied as Markdown. The result covers the wording only.

### Your own checks

The questions can come from a file of your own instead of the app's. Any file in an open folder whose name ends in `.checks.md` or `.checks.txt` is offered under **Set of checks**. **Make a sample set** creates one, opens it in Write, and selects it. Edit and save it there; the Audit tab uses the saved file at once.

```markdown
# House rules

## It says what to do when information is missing
Look: find the sentence that tells the model to ask back or say it does not know.
Must have: ask back, do not know, /don.t know/

## It does not talk down to the reader
Must not have: obviously, simply, just do
```

- The first `#` heading names the set; each `##` heading is one question.
- **Look:** (or `Soi:`) explains how to check. Any other plain line is added to it.
- **Must have:** (or `Phải có:`) lists words of which at least one should appear, so one set can hold the same idea in two languages.
- **Must not have:** (or `Cấm có:`) lists words that should not appear.
- Separate words with commas or `|`. A word matches whole and ignores case; write `/…/` for a regular expression.

Under each question the app shows what it found: the line of a wanted word, the list when none of them appears, and the line of each forbidden word. Finding a word is a hint, not an answer: you still decide fine or problem. A set has at most 60 questions; a mistake in the file, such as an invalid regular expression, is shown above the questions. A regular expression that could take very long on a long line, such as a repeated group with a repetition or alternatives inside, as in `(a+)+`, is skipped with a note; write it without repeating the group.

With **Ask an AI** and the Audit operation, the chosen set goes along with the text, and each question the text fails comes back as a finding owned by that question. A set holds text only and runs no code, so it is safe to share.

## Optional AI operations

Under **Settings › AI connection**, open the provider, tick **Allow use**, fill in what it asks for, and press **Save connection**. The **Base URL** of a cloud provider appears only in the **Show details** view. Then choose a provider in the Audit tab. The model defaults to the saved one and can be changed in the **Show details** view. No provider is required for the manual document or changelog workflow.

Select text from a saved CURRENT document or a historical snapshot, then keep one or two selections in the operation panel. An unsaved or stale CURRENT selection must be refreshed before use. A selected diff region can also be included.

| Operation | Intended output |
| --- | --- |
| Explain | Explain the selected material without rewriting it. |
| Audit | Find rule conflicts, duplicated ownership, over-broad triggers, and lost guarantees. Each finding carries a class, a quote, the responsible rule, the smallest fix, and a test. |
| Improve | Propose a replacement for selection A, using B as optional reference material. |
| Predict | Separate observed changes, semantic interpretations, and uncertain predicted effects. |

In the **Show details** view, the result shows the source and context that were sent. Context is derived from nearby text or enclosing Markdown/YAML structure; it is bounded unless the full-document option is explicitly selected. Requests exceeding the 48,000-character limit are rejected; use the check below for longer text.

Audit reads wording, so it never confirms a behavioral failure. The application checks every quote against the material it sent and flags those that do not match. A lost guarantee can only be reported when two versions or a diff were supplied; otherwise the finding is shown as a regression risk.

### Check a long text part by part

Choose **Take the whole open file**, or keep a long passage. When it is longer than one part (about 12,000 characters), a separate panel splits it at its headings and audits the parts in order, one model call each. It uses the set of checks chosen under the audit task, and says which questions it checks against. You can stop after the current part and continue later, and only failed parts are run again. A part's result holds for the model, the extra request and the set of checks it was asked with: change one and every result is shown as an earlier check, counts nowhere, and the parts are checked again; an answer that arrives after the change is kept as an earlier check too. The names of all parts are sent with each one, but not their text, so two clashing rules in different parts can be missed; check those passages together as A and B.

For Improve, preview the replacement before applying it. Applying changes only the current editor draft; save the file separately. Historical selections can receive suggestions but cannot be applied directly to CURRENT. Stale responses do not become applicable replacements. The results are kept only while the app is open, unlike the persistent changelog records below.

Command-line tools use the account already signed in to that tool. The app starts only `claude` (Claude Code), `codex` (Codex CLI), `agy` (Antigravity, for personal Google accounts) or `gemini` (Gemini CLI, for Google Workspace accounts) from PATH. It sends the text through standard input, runs the tool in an empty temporary folder, and lets it change nothing: Claude Code gets no tools, Codex a read-only sandbox, and Antigravity and Gemini refuse every action that needs approval. The text still goes to that tool's provider. Claude Code and Codex get the app's instruction in place of their own. Your `CLAUDE.md`, memory, settings, hooks and MCP servers for Claude Code, and your Codex configuration, global `AGENTS.md` and skills, are left out, so they do not change the answer or cost tokens. For Codex the app keeps its own Codex home next to its data, `codex-home`, which holds only a hard link to your sign-in file and a `config.toml` that turns off the apps and plugins of your ChatGPT account, the bundled skills and each skill in `~/.agents/skills`, and rules in place of your own that let it run only `Get-Content`, `Get-ChildItem` and `Select-String`. On Windows Codex runs these without its sandbox, so in a behaviour test it can read files outside the folder too, as far as your account can. If your sign-in is not a file in your Codex home, Codex runs with your home and only your configuration file is left out. Antigravity and Gemini may still apply the global instructions you set up in them, and add their own; the token estimate counts what each tool adds. The Technical view shows the exact command.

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

- **Structure** is measured from the recorded snapshots: characters as stored and as pasted, UTF-8 bytes, line endings, final newline, trailing whitespace, BOM, and SHA-256. In the **Show details** view, the same line appears under the editor for the saved file.
- **Model behavior** starts as not run. Mark it user-reported or controlled only with a note giving the environment, method, and result. Accepting an Entry does not change this state.

Copy Markdown produces the saved Entry text followed by this boundary, ready for a changelog file. The boundary is generated by the application, not by the AI proposal.

A delayed response stays tied to its original Changes. If the selection changes while generation is in flight, reload the changelog to inspect the saved proposal for the original selection.

### Review states and evidence

An accepted Entry requires resolvable Change evidence. Accepted text and evidence are locked. To edit it, explicitly confirm reopening it as proposed, make the change, and accept it again. Rejected Entries remain retained and locked. There is no action that deletes this history.

Expand an Entry's evidence to read source paths, hashes, change ranges, and the relevant before/after lines; **Show details** adds document IDs and revision information. If the original snapshot is missing or corrupt, the Entry and source metadata remain visible with an unavailable-evidence indication. The app does not substitute the current file or another revision.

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

SQLite schema version is currently **5**. Migrations from earlier versions only add tables and columns and do not replace revision storage. Newer or damaged databases are refused rather than reset, so an older application version cannot open a database that a newer one has upgraded.

For browser runs (`npm run dev` or `npm start`), `PROMPT_MANAGER_DB_PATH` changes the JSON path and `PROMPT_MANAGER_WORKSPACE_DATA` changes the workspace metadata directory. Without the latter override, workspace metadata defaults to a `workspace/` directory beside the configured JSON file. Desktop sets these paths from Electron user data instead; use an absolute `PROMPT_MANAGER_USER_DATA` path to select a different desktop data directory.

Before backing up or copying app data, close the application and stop its backend. Back up the entire workspace metadata directory, including snapshots, alongside the original document folders. Copy `db.json` separately if you need provider settings or prompts from version 0.1.

To move browser app data into a fresh desktop profile, back up the source, close both modes, and copy `db.json` plus the complete `workspace/` directory into a destination that has neither. Do not overwrite existing destination data. Registered workspace paths still point to the original document folders.

If storage is damaged, retain the original files for recovery. Re-registering documents in a new metadata directory reconstructs their current state, not the old revision identities or changelog history. Rename recognition is a bounded filesystem-identity/hash heuristic, not a guarantee across moves or replacements.

## Updates

Bản tích hợp alpha.2 hiển thị version và hai nền Simple/Advanced, nhưng chưa có kênh cập nhật được cấu hình. Bộ cập nhật không dò hay áp dụng release legacy. Phần mô tả cơ chế Git bên dưới là của dòng legacy; không áp dụng cho bản tích hợp hiện tại.

**Settings › Updates** shows the version, commit and branch you run. **Check for a new version** asks GitHub what is new on the branch your copy follows and lists the new commits. By default the app also checks once a day when it opens; untick **Check when the app opens, once a day** to stop that, and the app then contacts GitHub only when you press the button. When something is new, **A new version** appears in the side bar and opens this panel.

**Update** moves your copy forward to GitHub's version with Git, and only forward. It refuses, and says why, when:

- you edited files in the app's source folder that Git tracks: keep or undo your edits first;
- your copy has commits that GitHub does not: you made your own changes, so merge them yourself;
- the folder is not a Git checkout, or its branch follows nothing.

After updating, close the app and open `Prompt Manager.bat` again; it installs and builds what changed. Your data is outside the source folder and is not touched. A copy downloaded as a ZIP cannot update itself: the panel shows the newest release on GitHub with a link to download it.

## Desktop troubleshooting

- The desktop backend uses `127.0.0.1:43127`. If that port is occupied, the app reports an error and exits; close the conflicting process before retrying.
- An unavailable user-data directory or backend failure produces an error dialog. Inspect `desktop.log` in the selected user-data directory.
- A backend crash is not automatically restarted. Close and reopen the app after resolving the cause.
- If `Prompt Manager.bat` stops, its window stays open with the reason: Node.js missing or too old, no connection for the first download, a build error, or the app being open while its source changed.
- To force a clean start, close the app, delete `node_modules`, `dist`, and `desktop-dist` in the source folder, and open the `.bat` file again. Your data is not in that folder.

For unresolved problems, open an [issue](https://github.com/lead21pc/Prompt-Manager/issues) with sanitized reproduction details.
