<div align="center">

# Prompt Manager

Root hiện tại chứa ứng dụng document workspace đến M3. Thư mục `legacy/` lưu nguyên root GitHub cũ tại commit `038f9f04d31909537a009d51aab722b4613d18a1`, chỉ để tham khảo lịch sử; không dùng làm đầu vào build. `legacy_demo/` là bản prototype đã được lưu trong lịch sử local trước lần đồng bộ này.

## M3 — Changelog và Evidence

Trong workspace, so sánh A/B rồi chọn **Ghi Change**. Chỉ thao tác này tạo Change; so sánh, lưu file và tạo revision không tự ghi changelog. Mở **Changelog**, chọn một hoặc nhiều Change, nhập **Entry thủ công**, chỉnh sửa và **Chấp nhận Entry** hoặc **Từ chối Entry**. Có bộ lọc tài liệu và trạng thái. Luồng thủ công không cần API key.

Change giữ UUID, workspace, định danh tài liệu hai bên, loại nguồn, SHA-256 và thời điểm ghi nhận. CURRENT vẫn mang loại CURRENT, đồng thời tham chiếu revision snapshot bất biến mà M1 đã lưu; không dùng file hiện tại để tái dựng lịch sử. **Xem evidence** hiển thị nguồn, timestamp revision được quan sát, hash, DiffFact, phạm vi dòng và văn bản trước/sau. Một Entry có thể gắn nhiều Change từ nhiều tài liệu. Nếu snapshot mất/hỏng, Entry vẫn được giữ và evidence báo unavailable, không đổi sang nguồn mới.

Entry bắt đầu ở `proposed`; người dùng chỉnh sửa rồi chọn `accepted` hoặc `rejected`. Entry accepted khóa văn bản/evidence; **Mở lại để sửa Entry** yêu cầu xác nhận, chuyển về proposed và cần chấp nhận lại. Không có thao tác xóa dữ liệu lịch sử trong M3. Thứ tự mặc định là thời điểm tạo Entry giảm dần, UUID phân định khi trùng thời điểm.

**Đề xuất changelog bằng LLM** dùng provider/model đã cấu hình và đường gọi provider chung với M2. Chỉ gửi nguồn và các dòng thay đổi của Change đã chọn (giới hạn 48000 ký tự); kết quả có nội dung, diễn giải và độ bất định. Đề xuất luôn là proposed, không tự chấp nhận; lưu bản đề xuất gốc cùng provider/model/thời điểm/hash để phân biệt với nội dung người dùng chỉnh. Phản hồi đến muộn vẫn gắn với Change ban đầu và không ghi vào lựa chọn mới; tải lại changelog để xem đề xuất cũ đã lưu.

`observedAt` là lúc ghi Change, `entryCreatedAt` là lúc tạo Entry, `acceptedAt` là lần chấp nhận gần nhất. Timestamp revision là lúc app quan sát revision, không phải ngày tạo tài liệu. Ngày lịch sử mặc định chưa xác định. Ngày đề xuất do người dùng hoặc LLM nhập luôn đi cùng căn cứ/độ bất định/nguồn và giữ nhãn proposed/chưa xác minh, kể cả sau khi chấp nhận Entry; không dùng để sắp xếp lịch sử. Không có hành động tự suy hoặc điền ngày.

SQLite hiện có nâng từ v1 lên v2 bằng migration cộng thêm trong transaction: `changes`, `changelog_entries`, `changelog_evidence`. Không đổi schema revision, không thêm database/snapshot store, không nhập dữ liệu prototype cũ. Ứng dụng cũ chỉ hỗ trợ v1 sẽ từ chối mở v2.

Kiểm chứng M3: `npm test`, `npm run test:ui`, `npm run lint`, `npm run build`, `npm run desktop:compile`, `npm run test:desktop`. Các kiểm thử LLM dùng HTTP stub tại loopback, không xác nhận chất lượng hoặc hành vi model thật. M3 không triển khai M4/M5, Git integration, export hoặc gắn kết quả diễn giải M2 làm evidence.

## M1.2 — so sánh nhiều tài liệu theo cặp

Trong cây thư mục, dùng **Lọc tên/đường dẫn** để lọc theo chuỗi con, không phân biệt hoa thường. Filter chỉ xét đường dẫn, không đọc nội dung; **Tìm** vẫn tìm nội dung/heading/YAML như M1. Checkbox chọn tập tài liệu để so sánh; click tên file vẫn mở editor. Filter ẩn một tài liệu không bỏ lựa chọn của nó.

Ở **So sánh tài liệu**, tài liệu đầu tiên được chọn điền A, tài liệu thứ hai điền B; chọn thêm không đổi cặp hiện tại. Hai dropdown tài liệu chỉ dùng tập đã chọn. Mỗi bên chọn độc lập **CURRENT** hoặc revision; **Đổi A/B** đổi cả tài liệu và nguồn. Bỏ tài liệu đang dùng sẽ để trống bên tương ứng. Đổi workspace hoặc tải lại ứng dụng xóa tập lựa chọn; không lưu phiên so sánh. Lịch sử revision của editor và chức năng đọc snapshot cũ vẫn giữ nguyên.

**So sánh A/B** đọc CURRENT từ filesystem tại lần bấm, không lấy draft hoặc tự thay bằng latest revision. Kết quả ghi rõ nguồn, đường dẫn, revision nếu có và SHA-256 từng bên. Mở CURRENT vẫn ghi nhận revision thật theo cơ chế quan sát của M1. Quét lại/tìm kiếm/mở/lưu thành công cập nhật trạng thái đã quan sát; nếu CURRENT của kết quả khác trạng thái đó hoặc mất file, kết quả bị xóa và yêu cầu so sánh lại. Không có watcher hoặc cam kết phát hiện tức thời. CURRENT bị mất báo lỗi; vẫn chọn được revision nếu snapshot còn nguyên.

**Hai cột** có hai vùng cuộn độc lập và vạch chia cố định 50/50. **Thay đổi trước/sau** và dropdown vùng thay đổi đưa cả hai pane tới cùng vùng, kể cả bên chỉ có ô trống khi thêm/xóa. **Liền dòng** dùng cùng kết quả; chuyển chế độ không tính diff lại. Mọi đường so sánh dùng chung `documentDiff`, không gọi LLM. Không đổi SQLite schema/revision/snapshots và không thêm dependency.

API mới: `POST /api/local/diff` nhận `{ left, right }`; mỗi nguồn là `{ kind: 'current', documentId }` hoặc `{ kind: 'revision', revisionId }`. Response có `left/right` mô tả nguồn và cùng mô hình rows/facts. `GET /api/local/diff?old=…&new=…` vẫn hoạt động, dùng chung đường tính toán, nay hỗ trợ revision khác tài liệu. Không tạo revision ID giả cho CURRENT.

Kiểm chứng M1.2: `npm run lint`, `npm run build`, `npm run desktop:compile`, `npm test`, `npm run test:ui`, `npm run test:desktop`. Test mới dùng corpus đủ dài, wheel input thật, đo `scrollTop` hai bên, kiểm tra vị trí hunk, phản hồi đến muộn, đổi nguồn, stale/delete và giữ draft. Bản exe/ASAR được đóng gói riêng trong `.cache/m12-package/` để kiểm thử; ZIP M1.1 trong `release/` không được thay thế bởi task M1.2.

## M1.1 — ứng dụng desktop Windows

Giải nén toàn bộ `release/Prompt-Manager-0.1.1-win-x64.zip` vào thư mục có quyền đọc, rồi mở **Prompt Manager.exe**. Giữ các file runtime đi kèm exe. Không cần Node/npm, terminal hay browser. Đây là bản portable dạng thư mục, không phải installer. Chưa cấu hình code signing; chưa có updater.

Electron mở backend Express bằng runtime Node đi kèm, chờ tín hiệu sẵn sàng rồi mở React. Production dùng assets đã build trong ASAR; không chạy Vite. Backend chỉ bind `127.0.0.1:43127`. Port cố định giữ origin/localStorage của draft qua restart; nếu bị chiếm, ứng dụng báo lỗi và thoát. Mở lần hai đưa cửa sổ hiện tại ra trước. Đóng app sẽ đóng HTTP, SQLite và backend; có thời hạn cưỡng chế dừng nếu cần. Backend lỗi không được tự spawn lại.

Renderer có `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`; không có filesystem API. Preload chỉ mở hộp thoại chọn thư mục và trả đường dẫn user chọn. Backend M1 vẫn kiểm tra root/path. Production chặn navigation/cửa sổ mới, không bật DevTools mặc định, có CSP và kiểm tra Host/Origin cho HTTP desktop.

Chọn **Mở workspace…** để dùng hộp thoại Windows; cách nhập đường dẫn tuyệt đối vẫn dùng được. Workspace là thư mục tài liệu do bạn sở hữu, không bị chuyển vào app-data. Editor/search/history/diff dùng offline, không cần cấu hình key.

Thư mục dữ liệu desktop là Electron `app.getPath('userData')`: mặc định trên Windows là `%APPDATA%\Prompt Manager`. Đã xác nhận bằng chính exe đóng gói. Bên trong:

- `workspace/workspace.sqlite`: metadata/identity M1, giữ schema hiện tại.
- `workspace/snapshots/<sha256>`: snapshot byte bất biến.
- `db.json`: thư viện/config/provider M0 legacy, không import vào document workspace.
- `desktop.log`: version, startup, đường dẫn SQLite, lỗi storage và backend; không ghi raw key/header/nội dung prompt hay tài liệu.
- `Local Storage/` cùng các thư mục Electron: draft và trạng thái renderer.

Dữ liệu này nằm ngoài thư mục giải nén/bundle và giữ qua restart/thay binaries. Desktop bỏ qua `PROMPT_MANAGER_DB_PATH`/`PROMPT_MANAGER_WORKSPACE_DATA` từ shell để dùng một bộ dữ liệu nhất quán. `PROMPT_MANAGER_USER_DATA` là đường dẫn tuyệt đối tùy chọn cho fixture hoặc vị trí dữ liệu riêng, không phải đường dẫn corpus. Browser/dev cũ vẫn dùng cấu hình M0/M1 ở phần dưới.

Không tự di chuyển dữ liệu dev. Nếu cần dùng lịch sử dev trong desktop: đóng cả hai ứng dụng, sao lưu `data/`, kiểm tra thư mục userData đích chưa có `db.json`/`workspace/`, rồi **copy** `data/db.json` và cả `data/workspace/` sang userData tương ứng. Không ghi đè đích đã có dữ liệu; giữ nguyên nguồn. Đường dẫn workspace đã đăng ký vẫn trỏ tới corpus cũ. Draft trong browser cũ không được tự copy sang Electron. Với thư mục dữ liệu đã tùy chỉnh, dùng đúng đường dẫn nguồn bạn đã cấu hình.

SQLite hỏng, schema mới hơn, snapshot không truy cập được hoặc workspace đã mất đều báo lỗi; không reset corpus/DB. Lỗi backend/app-data/port có hộp thoại. Key legacy tiếp tục chỉ đọc/ghi ở backend và vẫn plaintext trong `db.json`: mã hóa bằng `safeStorage` là việc liên quan nhưng tách riêng, chưa thay định dạng hay tự migrate secret trong M1.1.

### Build và kiểm chứng desktop

```powershell
npm install
npm run dev                  # browser/dev M0/M1 vẫn giữ
npm run desktop:dev          # Electron + Vite middleware
npm run desktop:build        # production + Electron + ZIP Windows x64
npm run desktop:start        # mở production build đã có
npm run lint
npm test
npm run test:ui              # Playwright project-local; cần Edge
npm run test:desktop         # build production/desktop trước
$env:PROMPT_MANAGER_TEST_EXE = "$PWD/release/win-unpacked/Prompt Manager.exe"
npm run test:desktop         # chạy chính exe đóng gói
Remove-Item Env:PROMPT_MANAGER_TEST_EXE
$env:PROMPT_MANAGER_TEST_DEV = '1'
npm run test:desktop         # luồng desktop dev
Remove-Item Env:PROMPT_MANAGER_TEST_DEV
```

Dependency Electron cần tải binary khi cài. Nếu npm chặn install script, chạy `node node_modules/electron/install.js` sau khi đã duyệt dependency; không cần thao tác này trên máy chỉ dùng bản ZIP. Bộ đóng gói dùng electron-builder với target Windows `zip`: [tài liệu Windows targets](https://www.electron.build/v26/docs/win/). Backend dùng [Electron utility process](https://www.electronjs.org/docs/latest/tutorial/process-model).

Tests desktop dùng dữ liệu tạm, chạy cửa sổ thật, kiểm tra offline/save/search/history/diff, restart/draft, process PID, crash, port conflict, app-data lỗi, SQLite hỏng, snapshots lỗi và M0 qua provider HTTP fixture cục bộ. Chỉ phần trả kết quả hộp thoại native và hộp thoại lỗi chặn được mô phỏng để chạy tự động; không mock core/API. Kiểm tra native thủ công: mở exe → **Mở workspace…** → chọn thư mục fixture → **Select Folder** → mở file từ cây → sửa/lưu → đóng/mở lại. Không gọi provider thật trong các kiểm thử này.

Kết quả kiểm chứng M1.1 ngày 10/12/2026: typecheck, production build/main/preload, 24 test M0/M1, 3 test UI và 5 test desktop đều PASS. Desktop đã chạy ở dev, production và exe giải nén từ ZIP sang thư mục khác; lần chạy ZIP dùng PATH chỉ có Windows, không có Node/npm, và không thêm file vào thư mục cài. Restart giữ metadata, snapshot, legacy execution và draft; PID backend đã thoát sau đóng app. Hộp thoại Windows thật đã mở và được quan sát qua accessibility, nhưng thao tác chọn thư mục native trọn vẹn NOT RUN do công cụ Windows lỗi geometry/activation; integration test thay kết quả dialog bằng fixture. Provider thật, code signing và installer NOT RUN/NOT CONFIGURED; artifact M1.1 là ZIP portable.

## M1 — workspace tài liệu local

Luồng M1 hiện tại dùng file `.txt`, `.md`, `.yaml`, `.yml` trên đĩa làm nguồn nội dung hiện tại. Các phần mô tả prototype bên dưới vẫn thuộc thư viện prompt legacy.

- Cần Node.js từ 22.13 với `node:sqlite`. Chạy `npm install`, `npm run dev`, mở `http://127.0.0.1:3000`.
- Trong **Workspace tài liệu**, nhập đường dẫn tuyệt đối tới thư mục có sẵn, chọn **Đăng ký thư mục**. Mở file từ cây thư mục, sửa raw text rồi **Lưu file**. Không cần API key.
- **Quét lại** hoặc tìm kiếm để cập nhật file được thêm/xóa/đổi tên bên ngoài. Kết quả tìm có dòng và đoạn trích; click để chọn dòng trong editor. Cấu trúc Markdown/YAML hiển thị phạm vi nguồn của bản đã lưu.
- Lịch sử cho phép chọn hai revision, đọc snapshot cũ, xem diff **Hai cột**/**Liền dòng** và chuyển vùng thay đổi. Cả hai chế độ dùng chung line/word diff, không gọi LLM.
- UTF-8/BOM và CRLF/LF được giữ khi lưu. Lưu không sửa nội dung giữ nguyên byte. Encoding không hỗ trợ được báo lỗi; file có line ending hỗn hợp chỉ đọc hoặc lưu không đổi, từ chối chuyển đổi âm thầm.
- Nếu file bị sửa bên ngoài, lưu trả conflict và giữ draft. **Mở lại file** phục hồi draft cùng hash gốc; sao chép/đối chiếu draft trước khi chọn **Bỏ draft / nạp lại**. Draft được giữ trong localStorage của cùng trình duyệt/origin; nếu hết quota, UI báo lỗi.
- Metadata ở `data/workspace/workspace.sqlite` (schema `user_version=1`); snapshot byte bất biến ở `data/workspace/snapshots/<sha256>`. Có thể đổi thư mục bằng `PROMPT_MANAGER_WORKSPACE_DATA`. Nếu cấu hình `PROMPT_MANAGER_DB_PATH`, thư mục workspace mặc định nằm cạnh JSON đó.
- SQLite giữ đăng ký workspace, document ID/path, revision và active workspace. File trên đĩa giữ nội dung hiện tại. JSON legacy được giữ nguyên, truy cập bằng **Thư viện prompt cũ**; không tự import/migrate `systemInstruction` và `template`.
- Snapshot lỗi chặn lưu; file được ghi qua file tạm + fsync + rename rồi mới commit revision. Nếu file đã ghi mà metadata lỗi, UI báo rõ và giữ draft; scan/mở lại sẽ phát hiện hash lệch và ghi nhận revision khi metadata hoạt động lại. SQLite hỏng không được reset và không xóa corpus: giữ bản lỗi để khôi phục/đối chiếu. Có thể chọn một thư mục metadata mới rồi đăng ký lại workspace để dựng lại trạng thái hiện tại; lịch sử/ID cũ không tự được phục hồi từ corpus.
- Nhận diện đổi tên là heuristic có giới hạn: filesystem ID duy nhất, cùng hash và đường dẫn cũ không còn. Trường hợp không xác định được xuất hiện như file cũ đã xóa + file mới. Symlink/junction không được theo; bỏ qua `.git`, `node_modules` và thư mục metadata.

Kiểm chứng bằng fixture tạm:

```powershell
npm run lint
npm run build
npm test
# Playwright đã là devDependency trong dự án; cần Microsoft Edge.
npm run test:ui
```

UI tests thao tác app thật trên loopback, không gọi API LLM; một test HTTP lỗi lưu và một test filesystem lỗi được đánh dấu `SIMULATED DEPENDENCY`. Electron là desktop host; scaffold Tauri, lockfile pnpm và gợi ý extension Tauri/Rust đã bị loại bỏ. M1 chưa có watcher tự động hoặc khóa chống ghi đồng thời giữa ứng dụng ngoài; hash được kiểm tra ngay trước rename, vẫn còn cửa sổ race filesystem nhỏ. Generic document chưa có execution semantics; phần đó thuộc M2+.

### A professional desktop IDE for Prompt Engineering.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](http://makeapullrequest.com)
[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)](https://github.com/your-username/prompt-manager/releases)

---

**Prompt Manager** is a desktop application built specifically for creating, maintaining, testing, benchmarking, and evolving prompts used with Large Language Models. It treats prompts as structured systems rather than plain text, combining version control, semantic analysis, regression testing, and sandboxed extensibility into a single desktop IDE.

[Explore Features](#feature-overview) • [Quick Start](#quick-start) • [Architecture](#architecture-overview) • [Semantic Diff](#semantic-diff-explained)

</div>

---

## Project Overview

In traditional software development, code undergoes strict version control, regression testing, performance profiling, and modular composition. In contrast, Large Language Model (LLM) prompts are frequently treated as transient strings stored in configuration files, text documents, or source code.

**Prompt Manager** bridges this engineering gap. It provides a dedicated workspace where prompts are designed, versioned, run against test fixtures, evaluated via customized plugins, and visualized architecturally.

---

## Why Prompt Manager Exists

### The Problem

Prompt engineering currently lacks the rigor of classical software engineering due to several key factors:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Traditional Text Editors                        │
└───────────────────┬────────────────────────────────┬───────────────────┘
                    │                                │
                    ▼                                ▼
       [ Unstructured Storage ]             [ Regression Risks ]
       Prompts are saved as plain           A small change in a prompt can
       text with no schema or context.      cause silent, massive failures.
                    │                                │
                    ▼                                ▼
        [ Git Diff Inadequacy ]             [ Missing Metrics ]
       Git only tracks line changes,       No built-in assertion engines to
       not shifts in semantic intent.      profile response quality.
```

*   **String-Based Architecture:** Prompts are embedded directly in application layers, making updates risky and dependent on full release cycles.
*   **Git Diff Blindness:** Traditional version control systems are designed for deterministic programming languages. They highlight modified characters, but they cannot evaluate whether a change alters the output's structural safety, emotional tone, or constraint-adherence.
*   **Invisible Regressions:** Modifying a single adjective can resolve an issue in one context while silently breaking structured JSON payloads in ten others.

### The Solution

Prompt Manager introduces an integrated suite built around **behavioral tracking**:

*   **Prompts as Structured Systems:** Every prompt is defined with dedicated system instructions, parameterized variable templates, and model parameters.
*   **Semantic Differentiation:** Leverages semantic evaluation engines to analyze and explain exactly how prompt updates affect model output, constraint compliance, reasoning depth, and expected downstream impact.
*   **Automated Benchmarking:** Bundles test fixtures and customizable assertion chains to verify prompt reliability before committing updates.

---

## Feature Overview

| Feature Category | Component | Description |
| :--- | :--- | :--- |
| **Workspace & Editing** | **Prompt Library** | Categorize, tag, and organize structured templates. |
| | **Prompt Versioning** | Linear history tracking of instructions, variables, and parameters. |
| | **Branches & Rollbacks** | Standard VCS branches for safely testing alternative structures. |
| | **Experiments Panel** | Run and save comparative test executions side-by-side. |
| **System Diagnostics** | **Semantic Diff** | Advanced comparison explaining behavioral, constraint, and impact changes. |
| | **Structural Diff** | High-contrast visualizer tracking block movements and variable additions. |
| | **Text Diff** | Raw character comparison across historical versions. |
| | **AI-Generated Changelogs**| Automatically summarizes the functional progression of your templates. |
| | **Version Recommendation** | Auto-evaluates historical branch runs to recommend the best production fit. |
| **Testing & Verification** | **Benchmark Suite** | Create test datasets with customizable schemas. |
| | **Regression Engine** | Run multi-turn mock execution runs and assert structural outputs. |
| | **Architecture Visualizer**| Graph rendering mapping system instructions, models, and variables. |
| **Integrations** | **Git Integration** | Sync local workspaces directly to remote repositories. |
| | **Local AI Integration** | Run and compile prompts using local Ollama/Llama.cpp runners. |
| | **Cloud AI Integration** | Full multi-provider routing (Gemini, OpenAI, Anthropic). |
| | **Plugin System** | Custom sandboxed Javascript transformers and evaluators. |

---

## Core Workflow

Prompt Manager aligns the prompt development lifecycle with traditional DevOps workflows:

```mermaid
graph TD
    A[Design structured prompt template] --> B[Define variable parameters & system guidelines]
    B --> C[Create branch for safe iteration]
    C --> D[Run edge-case variables through Fuzzer plugin]
    D --> E[Execute prompt in local / cloud testing sandbox]
    E --> F[Run automated regression suite & evaluate assertions]
    F --> G[Perform Semantic Diff of behavior changes]
    G --> H[Commit branch, auto-generate changelog & deploy]
```

---

## Architecture Overview

Prompt Manager decouples prompt construction from execution. Prompts are maintained in structured configuration layers, ran through pre-execution transformers, sent to the configured inference engine, and then analyzed by post-execution evaluators:

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           PROMPT CONFIG LAYER                           │
│  [ System Instructions ]    [ Variable Templates ]    [ Parameters ]   │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                            EXTENSION PIPELINE                           │
│  [ Pre-Execution: Transformers ] ──► [ Variable Security Fuzzers ]     │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        INFERENCE EXECUTION LAYER                        │
│          [ Gemini API ]      [ OpenAI ]      [ Local Runners ]          │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         POST-EXECUTION COMPLIANCE                       │
│    [ Tone & Empathy Graders ]      [ Structured Payload Checkers ]      │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        DIAGNOSTIC VISUALIZATION                         │
│   [ Semantic Diff View ]    [ Regression Suite ]    [ Architecture ]    │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Semantic Diff Explained

Traditional version control engines show you characters added and removed. Prompt Manager’s **Semantic Diff** explains the shift in prompt intent and behavioral expectations.

### Comparative Example

#### The Prompt Change
```diff
- You are a customer support agent. Answer customer queries politely.
+ You are a senior support specialist. Maintain absolute brand compliance.
+ Emphasize empathetic resolutions and provide clear, numbered troubleshooting steps.
```

#### Traditional Git Diff
```
- You are a customer support agent. Answer customer queries politely.
+ You are a senior support specialist. Maintain absolute brand compliance. Emphasize empathetic resolutions and provide clear, numbered troubleshooting steps.
```
*Provides zero insight into how LLM behavior, response schema, or compliance metrics will alter.*

#### Prompt Manager Semantic Diff

<details>
<summary><b>🔍 View Semantic Analysis Analysis (Click to Expand)</b></summary>

| Dimension | Assessment | Expected Impact |
| :--- | :--- | :--- |
| **Core Persona** | Upgraded from general assistant to senior specialist. | **Increase in structural rigidity** and domain authority. |
| **Task Constraints**| Added brand compliance and explicit numbered lists. | Response output will consistently utilize **ordered numeric tags**. |
| **Emotional Tone** | Apology/Empathy markers requested explicitly. | Tone will shift from passive-polite to **proactive-empathetic**. |
| **Reasoning Model** | Troubleshooting directive introduced. | **Longer generation output** with deeper chain-of-thought steps. |
| **Breaking Changes**| Strictly enforced compliance signature. | Existing regex parsers scanning for generic footers **may fail**. |

</details>

---

## Example Workflow

### 1. Register a Compliance Plugin
Create a Javascript transformer to automatically append standard compliance rules to your active system instructions before executing:

```javascript
// AeroTech Brand Guardrails Plugin
function transform(context) {
  const rule = "\n[BRAND COMPLIANCE: Emphasize empathetic resolution and structured debugging steps]";
  if (!context.systemInstruction.includes("BRAND COMPLIANCE")) {
    context.systemInstruction += rule;
  }
  return context;
}
```

### 2. Configure a Quality Evaluator
Set up a post-execution evaluator to programmatically assert tone compliance and score the response:

```javascript
// Sentiment & Empathy Evaluator Plugin
function evaluate(context) {
  const text = context.response || "";
  let score = 70;

  if (/sorry|apologize|sincere|regret/i.test(text)) {
    score += 15;
  }
  if (text.toLowerCase().includes("premium care")) {
    score += 15;
  }

  const finalScore = Math.max(0, Math.min(100, score));
  return {
    score: finalScore,
    passed: finalScore >= 80,
    details: `Computed safety and tone compliance score: ${finalScore}`
  };
}
```

---

## Comparison with Traditional Tools

| Feature Capabilities | Prompt Manager IDE | Standard IDE / Text Editor | Traditional Git Client |
| :--- | :---: | :---: | :---: |
| **Structured Variable Templates** | **Yes** | No | No |
| **Multi-Model Testing Sandbox**   | **Yes** | No | No |
| **Automated Variable Fuzzing**   | **Yes** | No | No |
| **Semantic & Tone Evaluation**    | **Yes** | No | No |
| **Expected Behavior Diffs**       | **Yes** | No | No |
| **Graphical Prompt Topology**     | **Yes** | No | No |

---

## Technology Stack

> [!NOTE]
> *This section is a development placeholder.*

*   **Frontend Core:** React, Tailwind CSS, Lucide Icons
*   **Animations & Visualizations:** Motion, D3.js (Topology Graph, Diff Trees)
*   **Runtime API & Service Layer:** Node.js Express, TypeScript, tsx
*   **Persistence:** Dynamic File Schema Engine (`database.json`)
*   **Inference Integration:** Google GenAI SDK (Gemini API)

---

## Screenshots

> [!NOTE]
> *This section is a documentation placeholder.*

| Multi-Model Testing Playground | Prompt Architecture Graph |
| :---: | :---: |
| `[PLACEHOLDER: playground_dashboard_mockup]` | `[PLACEHOLDER: topology_visualization_mockup]` |

---

## Installation

> [!NOTE]
> *This section is an onboarding placeholder.*

```bash
# Clone the workspace repository
git clone https://github.com/your-username/prompt-manager.git

# Enter prompt manager directory
cd prompt-manager

# Install platform dependencies
npm install
```

---

## Quick Start

```bash
# Start the local development server and Vite sandbox environment
npm run dev
```
Developer có thể mở [http://127.0.0.1:3000](http://127.0.0.1:3000) để debug browser. Người dùng desktop mở exe trong bản ZIP theo phần M1.1 ở trên.

---

## Roadmap

- [x] **Milestone 1-5:** Core workspace setup, structured variable parser, multi-model execution sandbox.
- [x] **Milestone 6-10:** Interactive D3.js Topology graphs, Semantic Diff assessment engines, and side-by-side branch comparisons.
- [x] **Milestone 11-14:** Regression suite assertions, mock execution runs, and automated changelogs.
- [x] **Milestone 15:** Sandboxed Extension API with Custom pre-execution Transformers, variable security Fuzzers, and Quality Evaluators.
- [ ] **Milestone 16:** Production review, performance profiling, and remote cloud database synchronization.

---

## Contributing

We welcome contributions to **Prompt Manager**! Whether you are designing evaluation plugins, improving the semantic parsing models, or styling the desktop dashboard:

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/amazing-extension`.
3. Commit your changes: `git commit -m 'Add custom evaluation plugin support'`.
4. Push to your branch: `git push origin feature/amazing-extension`.
5. Open a Pull Request.

---

## License

This project is open-source software licensed under the [MIT License](LICENSE).

---

## Acknowledgements

*   Thanks to the **Google GenAI Developer Relations** team for the inference SDK patterns.
*   Special thanks to prompt engineering practitioners whose workflows inspired this application.

---

<div align="center">
  <sub>Developed with care for Prompt & AI Engineers.</sub>
</div>
