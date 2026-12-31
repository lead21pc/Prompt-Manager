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

M0 đã đạt kiểm chứng ngày 2026-12-31 và commit local `d998ebff75b9451c8a4ed75f301f7238d06778e0`. M1 đã đạt các điều kiện dưới đây; commit milestone chứa cập nhật này. M2 chưa bắt đầu.

- Backup thật: `../Prompt-Manager/.cache/recovery/m0-20261231-165531`; 430 file, 24.268.306 byte; manifest SHA-256 khớp nguồn, bản sao và bản phục hồi trước khi mở; SQLite integrity `ok`.
- Hồ sơ nguồn schema 4 được giữ nguyên. Mở bản phục hồi qua migration sẵn có lên 5 giữ 4 workspace và đọc đủ 325 snapshot revision.
- Fixture phục hồi giữ ID, draft, recovery, changelog đã accepted và evidence, version cùng hai lời gọi CLI giả lập; không gọi model thật.
- Hai bản Electron chạy đồng thời, đúng tên/version/profile/cổng; sao chép hồ sơ remake và mở lại giữ ID cùng draft; file gốc không đổi.
- TypeScript, build web/backend và desktop compile đạt; 110 test backend, 12 test desktop, 3 test browser (editor, Shell và export) đạt. Các tên test M1/M2/M3 có sẵn thuộc dòng cũ, không có nghĩa các milestone remake tương ứng đã triển khai.
- Giới hạn: chưa có gói EXE/release, chưa thử provider thật, chưa có công cụ migration Local Storage giữa hai origin. Những phần đó không nằm trong M0/M1.


## M1 · trạng thái phiên độc lập với view

Nguyên nhân cần thay đổi: `DocumentWorkspace` giữ buffer và hàng ghi; các bảng kiểm tra/so sánh cùng bảng con giữ cấu hình, kết quả và vòng chạy. Tháo component làm mất trạng thái hoặc dừng vòng chạy. M1 đặt `WorkspaceSessionProvider` phía trên shell; các view chỉ đọc controller hiện có, không tạo một controller mới cho mỗi bản trình bày.

- `src/sessions/WorkspaceSession.tsx`: chủ sở hữu tài liệu, draft dùng chung theo ID, chọn nguồn, ngữ cảnh plugin và điều hướng. DOM đo dòng/scroll vẫn ở view. Vùng chọn và vị trí editor được nhớ trong phiên theo tài liệu.
- `src/sessions/draft-writer.ts`: một hàng ghi tuần tự cho draft, xóa draft, lưu file và phục hồi; từng tài liệu có mục chờ riêng. Lỗi cũ không được ghi đè draft mới hoặc khôi phục draft đã xóa.
- Các controller `comparison-session`, `compare-review-session`, `operation-session`, `prompt-session`, `behavior-session`, `section-audit-session`, `manual-check-session` giữ trạng thái vốn nằm trong panel. Cặp nguồn thay đổi sẽ vô hiệu hóa kết quả/callback cũ theo ngữ nghĩa sẵn có; chỉ thay bố cục không hủy phiên.
- Giá trị, model, trạng thái gọi và câu trả lời prompt thuộc từng tài liệu. AgentBox nhận lựa chọn của owner hiện tại; lựa chọn mặc định dùng chung không ghi đè cấu hình phiên khi view gắn lại. Phản hồi đến muộn chỉ cập nhật đúng tài liệu/cặp nguồn.
- Không thay dependency, framework, API backend, schema SQLite hay định dạng Local Storage. M1 vẫn dùng UI kế thừa. Các phiên đang chạy và cấu hình trong RAM không trở thành manifest bền vững sau restart; phần đó thuộc M3. Draft/recovery và các dữ liệu đã lưu tiếp tục theo cơ chế hiện có.

Kiểm chứng trên bản M1 hoàn chỉnh:

- TypeScript đạt; build web/backend, desktop compile và `node desktop/launch.mjs --check` đạt. Build còn cảnh báo kích thước bundle như trước.
- 114 kiểm thử backend đạt (gồm 4 kiểm thử hàng ghi M1); 21 kiểm thử trình duyệt và 12 kiểm thử Electron đạt, không skip.
- Harness dùng controller, component và backend thật dưới React StrictMode phát triển: tháo toàn bộ view, remount bố cục; hai editor cùng một buffer, không tăng số writer; ghi draft khi view không còn; chuyển tài liệu và giữ vùng chọn bằng bàn phím; lưu có kiểm tra xung đột.
- Phản hồi operation/đánh giá/prompt đến khi view đã tháo vẫn được giữ đúng chủ; đổi yêu cầu vô hiệu hóa phản hồi cũ. Prompt trả về A trong lúc đang sửa B không đổi model hay câu trả lời của B.
- Kiểm từng phần của prompt dài và vòng behavior CLI tiếp tục khi không có view. Câu trả lời tự kiểm tra trong RAM giữ qua remount ngay cả khi Local Storage không ghi được. Provider HTTP và CLI trong các bài thử là fixture cục bộ, không gọi model thật.
- Hồi quy: BOM/CRLF, snapshot/revision, draft qua restart thật, recovery, changelog/evidence, phiên bản, export, plugin, ngôn ngữ, màn hình lớn, lỗi SQLite/snapshot và giới hạn regex.
- Đã đối chiếu lại toàn bộ 430 file hồ sơ thật và bản backup với manifest M0: vẫn khớp. Checkout v0.5.0 sạch, HEAD vẫn `9702aa89178ea84123abb4a2238970b6dff9b7a7`.

Điểm tiếp tục: M2 canvas/Editor/delta theo demo đã chốt. Chưa thêm React Flow, canvas, hai ô thêm/bớt, node cấu hình mới, trace nơi cài hoặc tuyến test drive mới. Chưa push, tạo tag/release hay gói EXE.
