<div align="center">

# Prompt Manager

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
# Dùng Playwright có sẵn, không cài global; cần Microsoft Edge.
$env:PLAYWRIGHT_MODULE = '<đường dẫn module playwright hiện có>'
npm run test:ui
```

UI tests thao tác app thật trên loopback, không gọi API LLM; một test HTTP lỗi lưu và một test filesystem lỗi được đánh dấu `SIMULATED DEPENDENCY`. Tauri vẫn là scaffold, chưa phải host production cho backend này. M1 chưa có watcher tự động hoặc khóa chống ghi đồng thời giữa ứng dụng ngoài; hash được kiểm tra ngay trước rename, vẫn còn cửa sổ race filesystem nhỏ. Generic document chưa có execution semantics; phần đó thuộc M2+.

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
Open [http://localhost:3000](http://localhost:3000) to access the desktop simulator layout.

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
