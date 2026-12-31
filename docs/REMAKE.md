# PromptManager · remake v0.1.0

## Phạm vi đã chốt

Bản cũ v0.5.0 giữ nguyên ở `../Prompt-Manager`, baseline `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Remake ở thư mục `PromptManager`, branch `remake/promptmanager`; hai checkout dùng chung lịch sử Git nhưng thư viện, build và dữ liệu chạy riêng. Không ghi đè tag v0.1.0–v0.4.0 của dòng cũ. Chưa tạo release hay push.

Giữ TypeScript, React, Electron, SQLite, kho snapshot, cơ chế draft/recovery, diff, phiên bản, changelog và transport hiện có. M0/M1 không đổi schema hay thêm dependency. Giao diện kế thừa còn hoạt động trong lúc chuẩn bị thay bố cục.

Đích giao diện là Xưởng tự do kiểu ComfyUI, Editor kiểu KSampler. Vùng đọc/sửa lớn có thể tách thành node và gắn lại. Hai ô thêm/bớt chỉ hiển thị delta được phân giải từ A/B đầy đủ, căn hàng theo cụm. Đầu vào chạy thử vẫn là A/B đầy đủ. Node cấu hình và tình huống riêng; phiên thử xác định loại tài liệu, nguồn, cấu hình và kết quả. AGENTS.md chạy CLI hoặc so phản hồi qua API với ý nghĩa bằng chứng tách biệt; custom instructions và prompt dùng đúng vùng chỉ dẫn/tin nhắn trên trình duyệt. Cảm hứng: [system-prompt](https://github.com/codyadam/system-prompt), [ChainForge](https://github.com/ianarawjo/ChainForge).

## Milestone và điều kiện đạt

| Mốc | Kết quả và kiểm chứng |
| --- | --- |
| M0 | Giữ hai bản chạy riêng; nhận diện remake 0.1.0; sao lưu/đối chiếu hash và phục hồi thử; kiểm chứng workspace, revision, draft, recovery, changelog, version và dữ liệu thử. |
| M1 | Tách chủ sở hữu phiên/buffer/hàng ghi khỏi view; các view chung một buffer và một hàng ghi; chọn nguồn và thao tác sống độc lập với việc tháo/gắn view; giữ hành vi cũ và kiểm thử unmount/remount, chuyển tài liệu, restart, xung đột. |
| M2 | Canvas, Editor và các vùng tách/gắn; hai vùng delta căn hàng. |
| M3 | Node cấu hình, tình huống, manifest phiên thử lưu trữ. |
| M4 | Liên kết nơi cài đặt, đối chiếu phiên bản thực tế và trace file cấu hình. |
| M5 | Test drive AGENTS.md qua CLI/API. |
| M6 | Trình duyệt ngoài. |
| M7 | Trình duyệt tích hợp. |
| M8 | Hồi quy và hoàn thiện. |

Chỉ M0 rồi M1 được phép triển khai hiện tại. Commit local riêng khi từng mốc đạt, chưa push. M2 trở đi chưa bắt đầu. Thiết kế demo không phải bằng chứng triển khai.

## Chạy hai bản và bảo toàn dữ liệu

- Bản cũ: `../Prompt-Manager/Prompt Manager.bat`; `%APPDATA%/Prompt Manager`; desktop loopback `43127`.
- Remake: `PromptManager.bat`; `%APPDATA%/PromptManager`; desktop loopback `43128`.
- Cả hai giữ tên biến môi trường `PROMPT_MANAGER_*` để không phá các script/test hiện có. Chỉ dùng override `PROMPT_MANAGER_USER_DATA` trỏ tới thư mục riêng, không dùng chung một hồ sơ cho hai tiến trình.
- Bản remake khởi động bằng hồ sơ riêng, không tự nhập/di chuyển/xóa dữ liệu cũ. File tài liệu vẫn nằm ở thư mục người dùng đã đăng ký. Sao lưu hồ sơ app không thay cho sao lưu các file gốc đó.
- Local Storage của Electron gắn với origin (bao gồm cổng). Sao chép hồ sơ cũ sang remake không tự chuyển thiết lập/bản nháp chỉ có ở Local Storage sang origin mới. Draft đã ghi vào SQLite vẫn có đường phục hồi hiện có. Trước khi chuyển, phải giữ bản sao hồ sơ cũ và hoàn tất ghi draft ra đĩa; không coi thao tác copy là công cụ migration.
- Cập nhật từ xa tạm ngừng cho sản phẩm `promptmanager` cho tới khi có kênh phát hành remake riêng, tránh nhận nhầm release cũ có số lớn hơn. Không thay remote Git.

## Sao lưu và phục hồi

Đóng cả ứng dụng và server trước khi sao chép. Sao chép toàn bộ hồ sơ, gồm `db.json`, `workspace/workspace.sqlite`, `workspace/snapshots`, `Local Storage`, thiết lập và các thư mục còn lại; giữ cả WAL/journal nếu tồn tại. Bản chạy trình duyệt dùng thư mục `data` của checkout và Local Storage riêng của trình duyệt, cần sao lưu cả hai. Bản sao có thể chứa API key; không commit hay đưa lên remote.

Phục hồi vào một thư mục trống mới, so sánh danh sách file, kích thước và SHA-256 với bản sao; chạy `PRAGMA integrity_check` trên SQLite. Mở bằng `PROMPT_MANAGER_USER_DATA` trỏ tới bản phục hồi với đúng dòng ứng dụng/origin. Giữ hồ sơ nguồn nguyên vẹn. Việc mở hồ sơ schema 4 bằng mã hiện tại nâng schema theo đường migration sẵn có; không hạ schema để chạy lại bản cũ. Bản v0.5 hiện tại cũng hỗ trợ schema 5.

## Tiến độ

M0 đã đạt kiểm chứng ngày 2026-12-31, trước commit local của mốc này. M1 chưa bắt đầu.

- Backup thật: `../Prompt-Manager/.cache/recovery/m0-20261231-165531`; 430 file, 24.268.306 byte; manifest SHA-256 khớp nguồn, bản sao và bản phục hồi trước khi mở; SQLite integrity `ok`.
- Hồ sơ nguồn schema 4 được giữ nguyên. Mở bản phục hồi qua migration sẵn có lên 5 giữ 4 workspace và đọc đủ 325 snapshot revision.
- Fixture phục hồi giữ ID, draft, recovery, changelog đã accepted và evidence, version cùng hai lời gọi CLI giả lập; không gọi model thật.
- Hai bản Electron chạy đồng thời, đúng tên/version/profile/cổng; sao chép hồ sơ remake và mở lại giữ ID cùng draft; file gốc không đổi.
- TypeScript, build web/backend và desktop compile đạt; 110 test backend, 12 test desktop, 3 test browser (editor, Shell và export) đạt. Các tên test M1/M2/M3 có sẵn thuộc dòng cũ, không có nghĩa các milestone remake tương ứng đã triển khai.
- Giới hạn: chưa có gói EXE/release, chưa thử provider thật, chưa có công cụ migration Local Storage giữa hai origin. Những phần đó không nằm trong M0/M1.
