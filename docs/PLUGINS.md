# Writing a plugin

A plugin adds a tab, a panel, a Preview platform, a check or an export format to Capability-PromptManager. It runs in an isolated frame: it cannot read files, reach the network or touch the rest of the app. It can only ask the app, by message, for the things the person allowed it, one permission at a time. A plugin starts off when it is added, with nothing allowed, and its source can be read in Settings before it is turned on.

The sample in [`plugins/outline-check`](../plugins/outline-check) uses every place a plugin can show. Copy it to start.

## Files

A plugin is a folder with two files:

| File | What it holds |
|---|---|
| `plugin.json` | Its id, name, version, the permissions it asks for and the places it shows. |
| an `.html` file, named by `entry` | All of its page: markup, inline `<style>` and inline `<script>`. Up to 512 KB. |

Nothing else is copied. A plugin cannot load scripts, styles, fonts or pictures from a file or a host; inline them, or use `data:` addresses for pictures and fonts.

```json
{
  "id": "outline-check",
  "name": ["Dàn ý và soát", "Outline and checks"],
  "version": "1.0.0",
  "author": "Your name",
  "description": ["Mô tả tiếng Việt", "English description"],
  "entry": "index.html",
  "permissions": ["file.read", "draft.write", "storage"],
  "contributes": {
    "tab": { "title": ["Dàn ý", "Outline"] },
    "panel": { "title": ["Dàn ý của file", "Outline of the file"] },
    "preview": { "title": ["Dàn ý", "Outline"] },
    "check": { "title": ["Soát nhanh", "Quick checks"] },
    "export": { "title": ["Dàn ý (Markdown)", "Outline (Markdown)"], "path": "outline/{name}.md" }
  }
}
```

- `id`: lowercase letters, digits and hyphens, up to 40 characters. Installing a folder with the same id replaces the plugin.
- `name`, `description` and each `title`: one string, or a Vietnamese and an English text.
- `version`: `1.0.0` form.
- `contributes`: at least one place. `preview`, `check` and `export` receive the open file, so a plugin with any of them must ask for `file.read`, and they show only once the person allows it.
- `export.path`: a path inside the folder the person exports to, ending in `.md`, `.mdc` or `.txt`, with no hidden folder (no `.git`, `.vscode` and the like, whose files can run code). `{name}` is the name typed in the Export box.

## The permissions

| Permission | What the plugin can do with it |
|---|---|
| `file.read` | Read the path and text of the open file, unsaved changes included. |
| `draft.write` | Replace the draft of the open file. It never saves: the person still presses **Save file**. |
| `compare.read` | Read the two versions being compared and the changed lines. |
| `ai` | Send text to the AI the person chose for this plugin in Settings, and get the answer. The text leaves the computer if that AI is outside it. |
| `storage` | Keep up to 1 MB of its own data, on this computer. |

A plugin whose source changes comes back off, with nothing allowed and none of its old data, even under the same id and version: the app cannot tell an update from another plugin that took the same id. Changing what it may do starts it again, so it never runs with an old set of permissions.

## Talking to the app

The app gives every plugin `window.pm` before its own script runs:

```js
// Ask the app for something. Rejects with a message, in the app's language, if the permission is missing.
const file = await pm.call('file.read');          // { path, kind, text, saved } or null when no file is open

// Answer the app, for the check and export places.
pm.handle('check', ({ text, path }) => [{ level: 'warn', text: 'Something to look at', line: 3 }]);
pm.handle('export', ({ text, path, name, description }) => '# The file to write\n');

// Hear from the app.
pm.on('file', () => { /* the open file or its draft changed: call file.read again */ });
pm.on('text', ({ text, path }) => { /* preview only: the text to show */ });
pm.on('comparison', () => { /* a new comparison: call compare.read */ });
pm.on('lang', ({ lang }) => { /* 'vi' or 'en' */ });
```

| Call | Needs | Gives |
|---|---|---|
| `app.context` | nothing | `{ lang, point, granted, version }` |
| `ui.height`, `{ px }` | nothing | Sets the height of a panel or preview, from 60 to 1600 pixels. |
| `file.read` | `file.read` | `{ path, kind, text, saved }`, or `null` |
| `draft.write`, `{ text, path }` | `draft.write` | `{ ok: true }`. `path` is the one `file.read` gave; the write is refused if another file is open now. Not in the hidden frame of checks and exports. |
| `compare.read` | `compare.read` | `{ a: { path, text }, b: { path, text }, changes: [{ type, oldLine, newLine, oldText, newText }] }`, or `null` |
| `ai.call`, `{ text }` | `ai` | `{ success, text, error, usage }` |
| `storage.get`, `{ key }` / `storage.all` | `storage` | The value, or `null` / every key and value |
| `storage.set`, `{ key, value }` | `storage` | `{ ok: true }`; a `null` value removes the key |

The frame's address tells which place it is shown in: `new URLSearchParams(location.search).get('point')` is `tab`, `panel`, `preview` or `worker`. Checks and exports run in a hidden `worker` frame, which has a few seconds to answer. A check answers with up to 100 items, each with a `level` of `ok`, `info`, `warn` or `error`, a `text` and, if it helps, a `line`. An export answers with the text of the file. The app writes it only where nothing is yet, as for every other export.

## What the frame stops

The page is served with a policy that gives it an origin of its own (`sandbox allow-scripts`, without `allow-same-origin`) and lets it load nothing (`default-src 'none'`). So a plugin:

- cannot `fetch` anything, this app's own server included, nor load a picture, a script or a style from an address;
- cannot read the app's page, its storage or its cookies, and has no storage of its own except through `storage`;
- cannot open windows, submit forms or move the app to another page;
- cannot move its own frame anywhere but this app's server, because the app's page allows frames from itself only (`frame-src 'self'`).

In the desktop app, the window also refuses every request that does not go to the app's own server, and WebRTC cannot reach a host directly. In an ordinary browser that last guard is missing, so a plugin could still try WebRTC: use the desktop app, and plugins whose source you have read.

## Trying a plugin

1. Open **Settings › Plugin**, paste the folder's path and press **Add plugin** (in the desktop app, **Choose a folder…** works too).
2. Press **View source** and read it.
3. Turn it on, then allow what it needs, one permission at a time.
4. After a change to the files, add the folder again: the plugin comes back off.

The app keeps its copy in the data folder, under `workspace/plugins/<id>/`, with what was allowed in `state.json`. **Remove** deletes that folder, the plugin's own data included.
