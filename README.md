# Prompt Manager

**Viết, so sánh và quản lý phiên bản prompt, custom instruction và tài liệu hướng dẫn agent ngay trên máy của bạn.**

[![Giấy phép MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Bản tích hợp alpha.2](https://img.shields.io/badge/release-0.1.0--alpha.2-orange.svg)](https://github.com/lead21pc/Prompt-Manager/releases/tag/v0.1.0-alpha.2)
![Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue.svg)

**Prompt Manager v0.5/0.1.0-alpha.2** là bản tích hợp hai giao diện dùng chung tài liệu và bản nháp:

| Giao diện | Cách làm việc | Nền phiên bản |
| --- | --- | --- |
| **Simple** | Điều hướng theo tab: Soạn, So sánh, Kiểm tra, Nhật ký và Phiên bản. | `0.5.0` |
| **Advanced** | Canvas với các module độc lập; nối nguồn, so sánh, kiểm tra và cấu hình theo công việc. | `0.1.0-alpha.1` trước tích hợp |

Phiên bản gói tích hợp và tag phát hành là **`0.1.0-alpha.2` / `v0.1.0-alpha.2`**. Đây là **pre-release từ mã nguồn**, chưa có bộ cài hoặc gói EXE. Simple và Advanced là hai giao diện trong cùng ứng dụng; chuyển giao diện giữ ngữ cảnh riêng và dùng chung bộ lưu tài liệu. **Hiện chi tiết / Show details** là tùy chọn độc lập.

[Tải bản này](https://github.com/lead21pc/Prompt-Manager/releases/tag/v0.1.0-alpha.2) · [Bắt đầu](#bắt-đầu) · [Hướng dẫn](docs/USAGE.md) · [Phát triển](docs/DEVELOPMENT.md) · [Đóng góp](CONTRIBUTING.md) · [Báo lỗi](https://github.com/lead21pc/Prompt-Manager/issues)

## Dùng để làm gì?

Khi hướng dẫn cho AI thay đổi qua nhiều lần sửa, bạn cần đọc được chính xác điều gì đã thêm, mất hoặc đổi nghĩa, và biết kết luận dựa trên nguồn nào. Prompt Manager giữ toàn văn nguồn, revision và bằng chứng đối chiếu để bạn tự quyết định phiên bản cần dùng.

- **Viết trên file của bạn:** Markdown, text và các định dạng hướng dẫn được hỗ trợ; xem trước nội dung, kiểm tra giới hạn và điền `{{variables}}`.
- **So sánh đầy đủ A/B:** dùng file, revision hoặc văn bản dán; đọc tổng quan, từng khác biệt hoặc toàn văn. Gợi ý ghép câu được viết lại vẫn cần người dùng xác nhận.
- **Canvas theo công việc:** thêm module tại con trỏ bằng Space, kéo từ cổng ra nền để tạo module đích tương thích, đọc tóm tắt nguồn trên node và bố trí các node tránh chồng lên nhau.
- **Phiên bản và Nhật ký:** lưu snapshot, quan hệ kế thừa, core và thay đổi có nguồn đối chiếu; tách phép đo, nhận xét của AI và kết quả hành vi đã quan sát.
- **Kiểm tra tùy chọn với AI:** dùng API, CLI đã đăng nhập hoặc endpoint mô hình cục bộ. Soạn, diff, revision và kiểm tra thủ công không cần tài khoản AI.
- **Cấu hình và thử nghiệm:** lưu cấu hình, tình huống và manifest đã chuẩn bị. Manifest chuẩn bị phiên thử, chưa phải kết quả thực thi.
- **Theo dõi file đã cài:** liên kết đường dẫn hướng dẫn/cấu hình với phiên bản và ghi trace về trạng thái file trên đĩa. Trace không chứng minh agent đã nạp file đó.
- **VI/EN:** đổi ngôn ngữ ngay trên thanh đầu, cùng tùy chọn sáng/tối, kích thước hiển thị và bảng Workspace có thể kéo chỉnh chiều rộng.

Ứng dụng phục vụ custom instruction, prompt/megaprompt và tài liệu như `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, Cursor rules hoặc Copilot instructions. Nó quản lý các tài liệu bạn sở hữu, không cung cấp kho prompt hay dịch vụ lưu trữ đám mây.

## Giao diện

![Simple: so sánh hai nguồn đầy đủ trong giao diện theo tab.](docs/images/integrated-simple.png)

![Advanced: các nguồn A/B nối với module so sánh trên canvas.](docs/images/integrated-advanced.png)

*Ảnh chụp bản tích hợp đang chạy với văn bản mẫu; không sử dụng tài liệu cá nhân hoặc gọi model thật.*

## Bắt đầu

### Yêu cầu

- **Windows x64** là nền tảng desktop đã kiểm chứng.
- **Node.js từ 22.13.0**, có npm, và Git nếu cài theo lệnh bên dưới.
- Mạng cho lần đầu tải dependency và Electron. Chức năng AI qua dịch vụ ngoài cần kết nối tương ứng.

### Cài bản tích hợp từ mã nguồn

Chọn đúng tag để tránh lấy nhầm dòng legacy hoặc một nhánh đang phát triển:

```powershell
git clone --branch v0.1.0-alpha.2 --depth 1 https://github.com/lead21pc/Prompt-Manager.git PromptManager
cd PromptManager
.\PromptManager.bat
```

Bạn cũng có thể tải **Source code** tại [trang phát hành](https://github.com/lead21pc/Prompt-Manager/releases/tag/v0.1.0-alpha.2), giải nén rồi mở `PromptManager.bat`. Launcher cài dependency theo lockfile và build khi cần; lần đầu có thể mất vài phút. Đóng ứng dụng trước khi thay mã hoặc build lại.

Muốn chạy thủ công:

```powershell
npm ci
npm run build
npm run desktop:compile
npm run desktop:start
```

Microsoft Edge được dùng cho bộ kiểm thử trình duyệt; cửa sổ ứng dụng chạy bằng Electron. Chưa xác nhận hỗ trợ desktop macOS hoặc Linux.

### Công việc đầu tiên

1. Chọn **Tạo board mới**, nhập tên rồi bấm **Tạo và mở**. Bạn không cần chuẩn bị thư mục có sẵn. Để làm trên dự án đang có, dùng **Mở workspace…** trong danh sách file.
2. Trong **Simple**, tạo hoặc mở tài liệu, soạn bản nháp rồi chọn **Lưu file** khi muốn thay nội dung trên đĩa.
3. Mở **So sánh** để chọn file/revision hoặc dán toàn văn A/B. Đọc khác biệt trước khi ghi nhận xét hay chấp nhận thay đổi.
4. Chuyển sang **Advanced** khi cần nối nhiều module. Dùng **Mở trong Advanced / Simple** để chuyển nguồn cụ thể; nút đổi giao diện chỉ trở lại ngữ cảnh của giao diện đó.
5. Chọn **Lưu canvas** để giữ bố cục, nguồn và form qua restart. Bản nháp tài liệu có cơ chế lưu và khôi phục riêng.

Nếu canvas chưa thuộc board nào, tạo board đầu tiên sẽ giữ và lưu canvas đang soạn. Tạo thêm board khi đã có board sẽ bắt đầu trống. Lỗi mở board đích giữ nguyên board và bản nháp đang làm.

## Dữ liệu, AI và khôi phục

| Thành phần | Bản tích hợp | Dòng legacy |
| --- | --- | --- |
| Hồ sơ desktop mặc định | `%APPDATA%\PromptManager` | `%APPDATA%\Prompt Manager` |
| Cổng loopback | `43128` | `43127` |
| Board tạo trong ứng dụng | `boards/<tên>-<id>` trong hồ sơ tích hợp | Không tự nhập sang bản tích hợp |

- Chuyển Simple/Advanced không chuyển hồ sơ dữ liệu và không tự nhập dữ liệu legacy. Hai giao diện cùng dùng một bộ lưu file và bản nháp.
- File thuộc workspace ngoài hồ sơ vẫn ở vị trí bạn chọn. **File của board do ứng dụng tạo nằm trong thư mục `boards` của hồ sơ**; xóa hồ sơ cũng xóa những file này.
- Hồ sơ chứa SQLite, snapshot, bản nháp, lịch sử và cấu hình. Khóa API được lưu **không mã hóa** trong `db.json`. Không đưa hồ sơ, backup hay log chưa kiểm tra vào issue, PR hoặc repository công khai.
- Đóng ứng dụng rồi sao lưu toàn bộ hồ sơ và các workspace bên ngoài trước khi thử bản alpha hoặc đổi phiên bản. Chưa có luồng tự động nhập hồ sơ legacy.
- Khi bạn gọi AI, nội dung được gửi đến CLI, provider hoặc endpoint đã chọn. Chỉ gọi chức năng tương ứng sau khi kiểm tra nguồn và cấu hình; endpoint cục bộ là tùy chọn của bạn.
- Restart khôi phục bản nháp tài liệu và canvas đã lưu. Kết quả chỉ trong RAM và tác vụ model đang chạy không tự tiếp tục sau khi đóng ứng dụng.
- Kênh tự cập nhật của bản tích hợp **chưa được cấu hình**. Tải tag/release cụ thể để cập nhật thủ công; ứng dụng không nhận bản cập nhật của dòng legacy.

## Trạng thái và giới hạn

Bản alpha này đã qua **138 kiểm thử backend, 46 kiểm thử trình duyệt và 18 kiểm thử Electron** trên Windows, cùng kiểm tra TypeScript và build. Các ca kiểm thử dùng hồ sơ tạm, CLI/HTTP fixture; không đồng nghĩa mọi provider thật, mọi bộ tài liệu hoặc gói EXE đã được kiểm chứng. Xem [báo cáo tích hợp và kiểm toán](docs/REMAKE.md#kiểm-toán-trước-push--tạo-board-và-khôi-phục-alpha2).

- So sánh câu chữ và gợi ý viết lại không tự chứng minh hai hướng dẫn tương đương về nghĩa.
- Thay đổi file bên ngoài được phát hiện khi quét, mở, tìm hoặc so sánh; không theo dõi tức thời mọi thay đổi trên đĩa.
- **Lưu canvas** vẫn là thao tác cần thiết cho thay đổi của board sau lần lưu gần nhất.
- Thử nghiệm hành vi chỉ cho thấy kết quả trong điều kiện của lần thử; trace file và manifest không phải bằng chứng model đã làm theo hướng dẫn.
- Plugin chạy trong iframe cô lập với quyền bật riêng. Xem [hướng dẫn plugin](docs/PLUGINS.md) trước khi cài mã bên ngoài.

## Phát triển và đóng góp

Stack hiện tại: **React, TypeScript, Express, SQLite và Electron**. Không cần file `.env` hoặc khóa API cho luồng làm việc offline. Thư mục `legacy/` và `legacy_demo/` là tư liệu tham khảo, không phải ứng dụng đang chạy.

```powershell
npm ci
npm run dev
```

Bản trình duyệt phục vụ tại `http://127.0.0.1:3000`; dữ liệu mặc định nằm trong `data/` của checkout, tách với hồ sơ Electron.

Các lệnh kiểm chứng:

```powershell
npm run lint
npm test
npm run build
npm run test:ui
npm run desktop:compile
npm run test:desktop
```

Chạy các bộ Electron theo thứ tự vì dùng cổng cố định. `npm run test:cli` là bộ kiểm tra riêng với công cụ/model thật và có thể sử dụng hạn mức tài khoản; nó không thuộc CI mặc định.

Mời đóng góp báo lỗi, cải thiện tài liệu và PR có phạm vi rõ. Đọc [CONTRIBUTING.md](CONTRIBUTING.md) để chuẩn bị thay đổi, dữ liệu tái hiện và kiểm thử. Tham khảo [hướng dẫn phát triển](docs/DEVELOPMENT.md), [hướng dẫn sử dụng](docs/USAGE.md) và [thiết kế/kiểm chứng](docs/REMAKE.md).

## Giấy phép

Mã nguồn được phát hành theo [MIT License](LICENSE), © 2026 Sheeplark. Dependency và phần mềm bên thứ ba giữ giấy phép riêng của chúng. Dự án không liên kết hay được bảo trợ bởi các nhà cung cấp AI được nhắc đến.
