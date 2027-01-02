# Capability-PromptManager · ghi chú phát triển bản tích hợp Simple/Advanced

Ghi chú này giữ những gì còn đúng với mã hiện tại: phạm vi, tiến độ các mốc, cách chạy song song với dòng 0.5 và cách sao lưu. Nhật ký làm việc đầy đủ của từng checkpoint M0 đến M4 và đợt tích hợp nằm trong lịch sử Git: `git show d5628d3:docs/REMAKE.md`.

## Phạm vi

Bản tích hợp 0.6.0 gồm hai giao diện dùng chung một phiên: Simple (luồng giao diện của 0.5.0) và Advanced (canvas). Giữ TypeScript, React, Electron, SQLite, kho snapshot, cơ chế draft/recovery, diff, phiên bản, changelog và transport hiện có.

Advanced là một xưởng tự do cho văn bản: thanh gọn mở drawer, kéo module vào board, nhiều instance và cổng nối theo chức năng. Soạn, So sánh, Kiểm tra, Phiên bản và Testing là các module riêng. Vùng đọc/sửa lớn có thể tách thành node và gắn lại. Hai panel thêm/bớt chỉ hiển thị delta được phân giải từ A/B đầy đủ; đầu vào Testing vẫn là A/B đầy đủ. Cảm hứng: [system-prompt](https://github.com/codyadam/system-prompt), [ChainForge](https://github.com/ianarawjo/ChainForge).

## Milestone

| Mốc | Nội dung | Trạng thái |
| --- | --- | --- |
| M0 | Tách hai bản chạy, sao lưu và phục hồi hồ sơ | Xong |
| M1 | Trạng thái phiên, buffer và hàng ghi tách khỏi view | Xong |
| M2 | Canvas làm màn hình chính, module nhiều instance, dây nối theo chức năng | Xong |
| M3 | Cấu hình, tình huống và manifest phiên thử lưu bền theo workspace, giữ dữ liệu canvas v1 | Xong (manifest chỉ ở trạng thái `prepared`) |
| M4 | Liên kết nơi cài đặt, đối chiếu phiên bản thực tế và trace file cấu hình | Xong |
| Tích hợp | Simple và Advanced chung một app, tạo board mới | Xong, phát hành 0.6.0 |
| M5 | Chạy thử AGENTS.md qua CLI/API từ canvas | Bản tối thiểu: chạy manifest A/B với một tình huống và một model; chưa kiểm với CLI/provider thật |
| M6 | Trình duyệt ngoài | Chưa bắt đầu |
| M7 | Trình duyệt tích hợp | Chưa bắt đầu |
| M8 | Hồi quy và hoàn thiện | Chưa bắt đầu |

## Chạy hai bản và bảo toàn dữ liệu

- Dòng 0.5: `Prompt Manager.bat`; `%APPDATA%/Prompt Manager`; desktop loopback `43127`.
- Bản tích hợp 0.6: `Capability-PromptManager.bat` (tới v0.6.0 là `PromptManager.bat`); `%APPDATA%/PromptManager`; desktop loopback `43128`.
- Cả hai giữ tên biến môi trường `PROMPT_MANAGER_*` để không phá các script/test hiện có. Chỉ dùng override `PROMPT_MANAGER_USER_DATA` trỏ tới thư mục riêng, không dùng chung một hồ sơ cho hai tiến trình.
- Bản remake khởi động bằng hồ sơ riêng, không tự nhập/di chuyển/xóa dữ liệu cũ. File tài liệu vẫn nằm ở thư mục người dùng đã đăng ký. Sao lưu hồ sơ app không thay cho sao lưu các file gốc đó.
- Local Storage của Electron gắn với origin (bao gồm cổng). Sao chép hồ sơ cũ sang remake không tự chuyển thiết lập/bản nháp chỉ có ở Local Storage sang origin mới. Draft đã ghi vào SQLite vẫn có đường phục hồi hiện có. Trước khi chuyển, phải giữ bản sao hồ sơ cũ và hoàn tất ghi draft ra đĩa; không coi thao tác copy là công cụ migration.
- Cập nhật từ xa tạm ngừng cho sản phẩm `promptmanager` cho tới khi có kênh phát hành remake riêng, tránh nhận nhầm release cũ có số lớn hơn. Không thay remote Git.

## Sao lưu và phục hồi

Đóng cả ứng dụng và server trước khi sao chép. Sao chép toàn bộ hồ sơ, gồm `db.json`, `workspace/workspace.sqlite`, `workspace/snapshots`, `Local Storage`, thiết lập và các thư mục còn lại; giữ cả WAL/journal nếu tồn tại. Bản chạy trình duyệt dùng thư mục `data` của checkout và Local Storage riêng của trình duyệt, cần sao lưu cả hai. Bản sao có thể chứa API key; không commit hay đưa lên remote.

Phục hồi vào một thư mục trống mới, so sánh danh sách file, kích thước và SHA-256 với bản sao; chạy `PRAGMA integrity_check` trên SQLite. Mở bằng `PROMPT_MANAGER_USER_DATA` trỏ tới bản phục hồi với đúng dòng ứng dụng/origin. Giữ hồ sơ nguồn nguyên vẹn. Việc mở hồ sơ schema 4 bằng mã hiện tại nâng schema theo đường migration sẵn có; không hạ schema để chạy lại bản cũ. Bản v0.5 hiện tại cũng hỗ trợ schema 5.

## Giới hạn đã biết

- Chưa có gói EXE hay bộ cài; app chạy từ mã nguồn qua `Capability-PromptManager.bat` và cần Node.js.
- Kiểm thử model dùng fixture HTTP/CLI cục bộ; chưa có kiểm chứng tự động với provider thật (`npm run test:cli` gọi thật, chạy tay trên máy có CLI).
- Canvas đổi sau lần lưu vẫn cần **Lưu canvas**. Kết quả chạy thử ở Simple chỉ nằm trong RAM, và tác vụ model đang chạy không tự tiếp tục sau restart.

## Chạy manifest (M5)

Module Testing chạy một manifest đã chuẩn bị bằng `BehaviorStore` (`backend/behavior.ts`), kết quả nằm trong `behavior_runs`/`behavior_calls`, không đổi schema. Manifest không bị ghi lại; mỗi lượt đọc bản A/B đóng băng trong manifest, nên sửa nguồn sau đó không đổi những gì đã chạy.

- Tuyến `cli`: bản được ghi thành `AGENTS.md` trong bản chép thư mục mẫu, như Thử hành vi. Chỉ `claude-cli`, `codex-cli`, `agy-cli`.
- Tuyến `api`: bản được gửi làm system instruction qua `callProvider`, nhiệm vụ của tình huống là tin nhắn người dùng. Provider phải có trong Cài đặt AI, đang bật và có key.
- Tiêu chí là các dòng `Phải có:` / `Cấm có:` trong ô Tiêu chí đánh giá. Không có dòng nào thì lượt được lưu là chưa chấm, không tính đạt. Câu trả lời bị cắt vì hết token là lỗi.
- Vòng chạy thuộc phiên workspace: đóng, tách view hay đổi board không dừng nó. Sau restart, lượt đã xong đọc lại từ SQLite, lượt đang chạy mất, app không tự gọi lại model; bấm Tiếp tục để chạy nốt.
- Lần chạy manifest không hiện ở Thử hành vi của So sánh và không ghi được vào changelog. Chưa có ma trận nhiều bản, nhiều tình huống, nhiều model.
- Chưa có công cụ chuyển Local Storage giữa origin của hai bản.
