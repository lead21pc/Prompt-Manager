# Capability-PromptManager

**Viết, so sánh, thử và quản lý phiên bản hướng dẫn cho AI: custom instruction, prompt và file luật cho agent như `AGENTS.md`. Ứng dụng desktop chạy trên máy, cho Windows, mã nguồn mở, AI là tùy chọn.**

[![Test](https://github.com/lead21pc/Capability-PromptManager/actions/workflows/test.yml/badge.svg)](https://github.com/lead21pc/Capability-PromptManager/actions/workflows/test.yml)
[![Bản phát hành mới nhất](https://img.shields.io/github/v/release/lead21pc/Capability-PromptManager?sort=semver&display_name=tag)](https://github.com/lead21pc/Capability-PromptManager/releases/latest)
[![Giấy phép MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue.svg)
![Node.js từ 22.13](https://img.shields.io/badge/node-%E2%89%A5%2022.13-brightgreen.svg)

[English](README.md) · Tiếng Việt

![Demo: sửa và lưu một AGENTS.md trong Simple, so sánh với bản đã phát hành qua trang tổng quan và danh sách khác biệt, rồi mở trên canvas Advanced: hai nguồn văn bản nối vào module So sánh và bảng diff hai phía, thêm module tại con trỏ bằng phím Space, và chuẩn bị một phiên thử từ template.](docs/images/demo.webp)

*Demo chạy ứng dụng thật trên file mẫu, giao diện tiếng Anh. Không gọi AI.*

[Cài đặt](#cài-đặt) · [Bắt đầu nhanh](#bắt-đầu-nhanh) · [Hướng dẫn](docs/USAGE.md) · [Phát triển](docs/DEVELOPMENT.md) · [Lộ trình](#lộ-trình) · [Đóng góp](CONTRIBUTING.md)

## Vì sao cần

Một bộ hướng dẫn lớn lên qua rất nhiều lần sửa nhỏ. Sau một thời gian, khó nói bản nào đang dùng, lần sửa nào đã bỏ mất điều gì, và câu viết gọn hơn có còn đòi hỏi đúng như cũ không. Diff văn bản thông thường không trả lời được: nó coi mỗi câu viết lại là một câu bị xóa và một câu mới.

Capability-PromptManager coi hướng dẫn là thứ cần làm kỹ thuật:

- **Giữ mọi phiên bản** với nguyên văn và SHA-256, biết bản nào sinh ra từ bản nào.
- **Mô tả thay đổi theo quy tắc bị ảnh hưởng**, kèm toàn văn hai bản làm bằng chứng.
- **Tách phép đo khỏi ý kiến.** Điều app đo được, điều AI nhận xét về câu chữ và điều model thực sự làm là ba thứ khác nhau, và app không bao giờ trình bày thứ này thành thứ kia.

## Hai cách làm việc

| | Simple | Advanced |
| --- | --- | --- |
| **Bố cục** | Theo tab: Soạn, So sánh, Kiểm tra, Nhật ký, Phiên bản | Canvas tự do gồm các module nối bằng dây theo kiểu dữ liệu |
| **Hợp với** | Sửa một file và xem lại một thay đổi | Nhiều nguồn, diff đặt cạnh nhau, chuẩn bị phiên thử |
| **Dùng chung** | Cùng file, bản nháp, revision và thiết lập | Cùng file, bản nháp, revision và thiết lập |

Đổi giao diện bất cứ lúc nào trên thanh đầu. Mỗi bên giữ chỗ đang làm của nó; **Mở trong Advanced** và **Mở trong Simple** mang đúng một file hoặc một cặp A/B sang bên kia.

Hai giao diện phát hành chung dưới một số phiên bản. Simple là app theo tab của 0.5.0, giữ nguyên như cũ; Advanced mới có từ 0.6.0. Nếu chỉ muốn dùng app theo tab, [v0.5.0](https://github.com/lead21pc/Capability-PromptManager/releases/tag/v0.5.0) vẫn còn đó.

## Tính năng

| | |
| --- | --- |
| **Soạn kèm xem trước** | Sửa trực tiếp file Markdown và text, xem bản nháp như ChatGPT, Claude, Gemini hay công cụ lập trình sẽ nhận, kèm kiểm tra giới hạn độ dài đã công bố. |
| **So sánh** | Hai file bất kỳ từ các thư mục khác nhau, một revision đã lưu, hoặc văn bản dán. Tổng quan theo từng phần, độ dài so với giới hạn nền tảng, các quy tắc cần đọc trước, và danh sách câu đổi, mất, thêm, dời chỗ. |
| **Quy tắc chỉ viết lại** | App gợi ý cặp câu mất và câu thêm có thể là một quy tắc được viết lại. Bạn ghép cặp hoặc bỏ gợi ý. |
| **Module trên canvas** | Nguồn văn bản, Soạn, Đọc/sửa, So sánh, diff hai phía, Kiểm tra, Phiên bản, cấu hình chạy, tình huống thử và Testing. Bấm **Space** để thêm module tại con trỏ, hoặc kéo từ một đầu ra để tạo module đích phù hợp. |
| **Hỏi agent** | Claude, ChatGPT hoặc Gemini qua CLI đã đăng nhập (Claude Code, Codex, Antigravity) hoặc khóa API, hay model trên máy qua Ollama hoặc LM Studio, cho biết mỗi khác biệt giữ, làm yếu, làm mạnh hay bỏ một quy tắc. Không có AI thì sao chép câu hỏi sang cửa sổ chat bất kỳ. |
| **Thử hành vi** | Giao cùng bộ việc cho agent lập trình với bản A và bản B của `AGENTS.md`, trong bản sao của một thư mục mẫu, rồi xem mỗi bản đạt bao nhiêu lần. |
| **Phiên bản và nhật ký** | Đặt tên phiên bản, đánh dấu bản đang dùng, thấy khi dự án tụt lại sau bản core, và biến một lần so sánh thành mục changelog để chấp nhận hoặc từ chối. |
| **File đã cài** | Liên kết đường dẫn nơi công cụ đọc hướng dẫn với một phiên bản và ghi lại nội dung trên đĩa. Trace không bao giờ khẳng định công cụ đã nạp file. |
| **Xuất file** | Ghi file đã lưu tới đúng chỗ từng công cụ đọc: `AGENTS.md`, `CLAUDE.md`, skill, Cursor rule hoặc Copilot instructions. Không bao giờ ghi đè file có sẵn. |
| **Plugin** | Thêm tab, panel, nền tảng xem trước, bộ kiểm tra hoặc định dạng xuất. Mỗi plugin chạy trong frame cô lập, chỉ có quyền bạn bật. Xem [PLUGINS.md](docs/PLUGINS.md). |
| **Bản nháp không mất** | Bản nháp được ghi ra đĩa khi gõ, bản khôi phục mỗi 5 phút giữ 7 ngày. File trên đĩa chỉ đổi khi bạn bấm **Lưu file**. |
| **Hai ngôn ngữ** | Tiếng Việt và tiếng Anh đổi ngay lập tức, có giao diện sáng và tối. |

<details>
<summary>Ảnh chụp</summary>

![Simple: so sánh hai nguồn đầy đủ trong giao diện theo tab.](docs/images/integrated-simple.png)

![Advanced: các nguồn A/B nối với module so sánh trên canvas.](docs/images/integrated-advanced.png)

</details>

## Cài đặt

**Yêu cầu:** Windows x64, [Node.js](https://nodejs.org) từ 22.13 kèm npm, và mạng ở lần chạy đầu để tải dependency và Electron. Chỉ cần Git nếu cài bằng `git clone`.

1. Tải **Source code (zip)** ở [bản phát hành mới nhất](https://github.com/lead21pc/Capability-PromptManager/releases/latest) rồi giải nén, hoặc clone đúng tag phát hành:

   ```powershell
   git clone --branch v0.6.0 --depth 1 https://github.com/lead21pc/Capability-PromptManager.git Capability-PromptManager
   cd Capability-PromptManager
   ```

2. Mở `Capability-PromptManager.bat` (ở v0.6.0 là `PromptManager.bat`). Lần đầu sẽ cài dependency theo lockfile và build ứng dụng, có thể mất vài phút. Các lần sau chỉ build lại phần đã đổi.

Chạy thủ công:

```powershell
npm ci
npm run build
npm run desktop:compile
npm run desktop:start
```

Chưa có bộ cài hoặc file EXE, và app chưa tự cập nhật: tải bản phát hành mới hơn để cập nhật. Chưa kiểm thử desktop trên macOS và Linux.

## Bắt đầu nhanh

1. Bấm **Tạo board mới** và đặt tên, hoặc dùng **Mở workspace…** trong danh sách file để làm trên thư mục bạn đã có.
2. Trong **Simple › Soạn**, mở hoặc tạo file, sửa, rồi bấm **Lưu file** khi muốn file trên đĩa thay đổi.
3. Trong **So sánh**, đánh dấu hai file hoặc chọn một revision, đọc tổng quan và các khác biệt trước khi chấp nhận thay đổi.
4. Chuyển sang **Advanced** để nối nhiều module. Bấm **Space** ở chỗ trống trên canvas để thêm module.
5. Bấm **Lưu canvas** để giữ bố cục, nguồn và form của board qua các lần mở lại.

[Hướng dẫn sử dụng](docs/USAGE.md) mô tả chi tiết từng khu vực.

## Dữ liệu, quyền riêng tư và sao lưu

| | |
| --- | --- |
| **Hồ sơ** | `%APPDATA%\PromptManager`: cơ sở dữ liệu SQLite, snapshot revision, bản nháp, thiết lập và file của các board tạo trong app |
| **Thư mục của bạn** | File trong workspace bạn mở vẫn nằm nguyên chỗ cũ |
| **Cổng cục bộ** | `127.0.0.1:43128`, chỉ truy cập được từ máy này |
| **Khóa API** | Lưu **không mã hóa** trong `db.json` của hồ sơ |

- Không có gì rời khỏi máy trừ khi bạn gọi AI. Khi đó văn bản được gửi tới CLI, provider hoặc endpoint cục bộ bạn chọn.
- Đóng app trước khi sao lưu, và sao chép toàn bộ hồ sơ cùng các thư mục workspace.
- Hồ sơ của dòng 0.5 cũ (`%APPDATA%\Prompt Manager`, cổng 43127) tách riêng và không được nhập tự động. Hai bản có thể chạy song song; xem [phục hồi và tách dữ liệu](docs/REMAKE.md) để chuyển dữ liệu bằng tay.
- Không đính kèm hồ sơ, bản sao lưu, `db.json` hay log chưa kiểm tra vào issue.

## Trạng thái và giới hạn

Mỗi pull request đều chạy kiểm tra kiểu, 140 test backend, 46 test trình duyệt và 18 test Electron trên Windows. Các test dùng hồ sơ tạm và fixture CLI, HTTP cục bộ, nên không chứng minh mọi provider thật hay mọi bộ tài liệu đều chạy y như vậy.

- So sánh câu chữ và gợi ý viết lại không chứng minh hai hướng dẫn cùng nghĩa.
- Thay đổi file từ bên ngoài app được phát hiện khi quét, mở, tìm hoặc so sánh, không phải ngay lúc xảy ra.
- Kết quả thử hành vi chỉ đúng với agent, model và thư mục mẫu đã dùng. Vài lần chạy là mẫu thử, không phải bằng chứng.
- Kết quả chỉ nằm trong bộ nhớ và lệnh gọi model đang chạy không tự tiếp tục sau khi đóng app. Bản nháp và canvas đã lưu thì có.

## Lộ trình

- Chạy phiên thử đã chuẩn bị ngay trên canvas và ghi kết quả kèm mã băm của hai bản.
- Thử hành vi cho custom instruction và system prompt qua API.
- Chạy thử hướng dẫn trong trình duyệt.
- Bộ cài cho người không có Node.js.

Ý tưởng và báo lỗi xin gửi ở [issues](https://github.com/lead21pc/Capability-PromptManager/issues).

## Đóng góp

Đọc [CONTRIBUTING.md](CONTRIBUTING.md) trước khi mở pull request. Stack gồm React, TypeScript, Express, SQLite và Electron; [DEVELOPMENT.md](docs/DEVELOPMENT.md) hướng dẫn chạy và kiểm thử.

## Giấy phép

[MIT](LICENSE) © 2026 Sheeplark. Dependency giữ giấy phép riêng của chúng. Dự án không liên kết hay được bảo trợ bởi nhà cung cấp AI nào được nhắc tới.
