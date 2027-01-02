# Capability-PromptManager

**Write, compare, test and version the instructions you give to AI: custom instructions, prompts and agent rule files such as `AGENTS.md`. A local-first desktop app for Windows, open source, with optional AI.**

[![Test](https://github.com/lead21pc/Capability-PromptManager/actions/workflows/test.yml/badge.svg)](https://github.com/lead21pc/Capability-PromptManager/actions/workflows/test.yml)
[![Latest release](https://img.shields.io/github/v/release/lead21pc/Capability-PromptManager?sort=semver&display_name=tag)](https://github.com/lead21pc/Capability-PromptManager/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue.svg)
![Node.js 22.13 or later](https://img.shields.io/badge/node-%E2%89%A5%2022.13-brightgreen.svg)

English · [Tiếng Việt](README.vi.md)

![A demo: an AGENTS.md is edited and saved in Simple, compared with the shipped version in an overview and a list of differences, then opened on the Advanced canvas, where two text sources feed a Compare module and a two-sided diff, a module is added at the cursor with Space, and a trial is prepared from a template.](docs/images/demo.webp)

*The demo runs the real app on sample files. No AI is called.*

[Install](#install) · [Quick start](#quick-start) · [User guide](docs/USAGE.md) · [Development](docs/DEVELOPMENT.md) · [Roadmap](#roadmap) · [Contributing](CONTRIBUTING.md)

## Why

A set of instructions grows through many small edits. After a while it is hard to say which version is in use, what an edit removed, and whether a shorter wording still asks for the same thing. A plain text diff does not answer that: it marks every reworded sentence as deleted and added.

Capability-PromptManager treats instructions as something you engineer:

- **Every version is kept** with its exact text and SHA-256, and you can see which one it came from.
- **A change is described by the rule it affects**, with the two full texts as evidence.
- **Measurements stay apart from opinions.** What the app measured, what an AI thinks about the wording, and what a model was seen to do are three different things, and the app never presents one as another.

## Two ways to work

| | Simple | Advanced |
| --- | --- | --- |
| **Layout** | Tabs: Write, Compare, Audit, Changelog, Versions | A free canvas of modules joined by typed wires |
| **Best for** | Editing one file and reviewing a change | Several sources, side-by-side diffs, preparing trials |
| **Shared** | The same files, drafts, revisions and settings | The same files, drafts, revisions and settings |

Switch at any time from the top bar. Each side keeps its own place; **Open in Advanced** and **Open in Simple** carry a specific file or A/B pair across.

Both workbenches ship together under one version number. Simple is the tabbed app of 0.5.0, kept as it was; Advanced is new in 0.6.0. If you want the tabbed app on its own, [v0.5.0](https://github.com/lead21pc/Capability-PromptManager/releases/tag/v0.5.0) stays available.

## Features

| | |
| --- | --- |
| **Write with a preview** | Edit Markdown and text files in place and see the draft as ChatGPT, Claude, Gemini or a coding tool would receive it, with published length limits checked. |
| **Compare** | Any two files from any folders, a saved revision, or pasted text. An overview by section, length against a platform limit, the rules to read first, and a list of changed, lost, added and moved sentences. |
| **Reworded rules** | The app suggests which lost and added sentences may be one rule reworded. You join a pair or turn it down. |
| **Canvas modules** | Text source, Write, Read/edit, Compare, two-sided diff, Audit, Versions, run configuration, trial scenario and Testing. Press **Space** to add a module at the cursor, or drag from an output to create a compatible destination. |
| **Ask an agent** | Claude, ChatGPT or Gemini through a signed-in CLI (Claude Code, Codex, Antigravity) or an API key, or a model on this computer through Ollama or LM Studio, says whether each difference keeps, weakens, strengthens or drops a rule. Without an AI, copy the question into any chat. |
| **Behaviour test** | Give a coding agent the same tasks with version A and version B of an `AGENTS.md`, in a copy of a sample folder, and see how often each version passes. |
| **Versions and changelog** | Name versions, mark the one in use, see when a project fell behind its core, and turn a comparison into a changelog entry you accept or reject. |
| **Installed files** | Link the path where a tool reads its instructions to a version and record what is on disk. A trace never claims the tool loaded the file. |
| **Export** | Write a saved file where each tool reads it: `AGENTS.md`, `CLAUDE.md`, a skill, a Cursor rule or Copilot instructions. It never replaces a file. |
| **Plugins** | Add a tab, a panel, a preview platform, a check or an export format. Each plugin runs in an isolated frame with only the permissions you turn on. See [PLUGINS.md](docs/PLUGINS.md). |
| **Drafts that survive** | Drafts are written to disk as you type, with recovery copies every 5 minutes kept for 7 days. A file on disk changes only when you press **Save file**. |
| **Two languages** | Vietnamese and English, switched instantly, with light and dark themes. |

<details>
<summary>Screenshots</summary>

![Simple: the Compare overview with a summary line, a bar per section, both lengths against the ChatGPT limit, the rules to read first and a ring of kinds.](docs/images/simple-compare.webp)

![Advanced: two text sources wired into a Compare module and a two-sided diff that shows only the removed and added lines.](docs/images/advanced-canvas.webp)

</details>

## Install

**Requirements:** Windows x64, [Node.js](https://nodejs.org) 22.13 or later with npm, and an internet connection the first time, to download dependencies and Electron. Git is needed only to install with `git clone`.

1. Download **Source code (zip)** from the [latest release](https://github.com/lead21pc/Capability-PromptManager/releases/latest) and unzip it, or clone the release tag:

   ```powershell
   git clone --branch v0.6.0 --depth 1 https://github.com/lead21pc/Capability-PromptManager.git Capability-PromptManager
   cd Capability-PromptManager
   ```

2. Open `Capability-PromptManager.bat` (`PromptManager.bat` in v0.6.0). The first start installs dependencies from the lockfile and builds the app, which can take a few minutes. Later starts rebuild only what changed.

To run the steps by hand:

```powershell
npm ci
npm run build
npm run desktop:compile
npm run desktop:start
```

There is no installer or EXE yet, and the app does not update itself: download a newer release to update. macOS and Linux desktops are not tested.

## Quick start

1. Press **Create new board** and give it a name, or use **Open folder…** in the file list to work in a folder you already have.
2. In **Simple › Write**, open or create a file, edit it, and press **Save file** when you want the file on disk to change.
3. In **Compare**, tick two files or pick a revision, then read the overview and the differences before you accept a change.
4. Switch to **Advanced** to join several modules. Press **Space** on an empty spot of the canvas to add one.
5. Press **Save canvas** to keep the layout, sources and forms of a board across restarts.

The [user guide](docs/USAGE.md) covers every area in detail.

## Data, privacy and backups

| | |
| --- | --- |
| **Profile** | `%APPDATA%\PromptManager`: SQLite database, revision snapshots, drafts, settings and the files of boards made in the app |
| **Your folders** | Files in a workspace you opened stay where they are |
| **Local port** | `127.0.0.1:43128`, reachable only from this computer |
| **API keys** | Stored **unencrypted** in `db.json` in the profile |

- Nothing leaves your computer unless you call an AI. Then the text goes to the CLI, provider or local endpoint you chose.
- Close the app before you back up, and copy the whole profile together with your workspace folders.
- The profile of the older 0.5 line (`%APPDATA%\Prompt Manager`, port 43127) is separate and is not imported. Both versions can run side by side; see [recovery and separation](docs/REMAKE.md) to move data across by hand.
- Never attach a profile, a backup, `db.json` or an unchecked log to an issue.

## Status and limitations

Every pull request runs type checking, 140 backend tests, 46 browser tests and 18 Electron tests on Windows. The tests use temporary profiles and local CLI and HTTP fixtures, so they do not prove that every real provider or document set behaves the same.

- A wording comparison and a suggested rewording do not prove that two instructions mean the same.
- Changes made to files outside the app are found when you scan, open, search or compare, not the moment they happen.
- A behaviour test holds for the agent, model and sample folder it ran with. A few attempts are samples, not proof.
- Results that live only in memory, and model calls still running, do not resume after the app closes. Drafts and saved canvases do.

## Roadmap

- Run a prepared trial from the canvas and record its result with the hashes of both versions.
- Behaviour tests for custom instructions and system prompts through an API.
- Test drive instructions in a browser.
- An installer for people without Node.js.

Ideas and bug reports are welcome in [issues](https://github.com/lead21pc/Capability-PromptManager/issues).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request. The stack is React, TypeScript, Express, SQLite and Electron; [DEVELOPMENT.md](docs/DEVELOPMENT.md) explains how to run and test it.

## License

[MIT](LICENSE) © 2026 Sheeplark. Dependencies keep their own licenses. This project is not affiliated with or endorsed by any AI provider it mentions.
