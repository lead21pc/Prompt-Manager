# PromptManager · tích hợp Simple/Advanced v0.1.0-alpha.2

## Phạm vi đã chốt

Bản cũ v0.5.0 giữ nguyên ở `../Prompt-Manager`, baseline `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Remake ở thư mục `PromptManager`, branch `remake/promptmanager`; hai checkout dùng chung lịch sử Git nhưng thư viện, build và dữ liệu chạy riêng. Không ghi đè tag v0.1.0–v0.4.0 của dòng cũ. Chưa tạo release hay push.

Giữ TypeScript, React, Electron, SQLite, kho snapshot, cơ chế draft/recovery, diff, phiên bản, changelog và transport hiện có. M0/M1 không đổi schema hay thêm dependency. Giao diện kế thừa còn hoạt động trong lúc chuẩn bị thay bố cục.

Đích giao diện là Xưởng tự do kiểu ComfyUI dành cho văn bản: thanh gọn mở drawer, kéo các template module cần dùng vào board, nhiều instance và cổng nối theo chức năng. Soạn, So sánh, Kiểm tra, Phiên bản và Testing là các module riêng. Vùng đọc/sửa lớn có thể tách thành node và gắn lại. Hai panel thêm/bớt chỉ hiển thị delta được phân giải từ A/B đầy đủ; có thể tách từng panel, hoặc dùng template 2×2 với hai bản nguyên văn và hai bản diff tương ứng. Đầu vào Testing vẫn là A/B đầy đủ. Node cấu hình và tình huống riêng; M3 chỉ lưu manifest phiên thử đã chuẩn bị. Những bước chạy/trace mới thuộc các mốc sau. Cảm hứng: [system-prompt](https://github.com/codyadam/system-prompt), [ChainForge](https://github.com/ianarawjo/ChainForge).

## Milestone và điều kiện đạt

| Mốc | Kết quả và kiểm chứng |
| --- | --- |
| M0 | Giữ hai bản chạy riêng; nhận diện remake 0.1.0; sao lưu/đối chiếu hash và phục hồi thử; kiểm chứng workspace, revision, draft, recovery, changelog, version và dữ liệu thử. |
| M1 | Tách chủ sở hữu phiên/buffer/hàng ghi khỏi view; các view chung một buffer và một hàng ghi; chọn nguồn và thao tác sống độc lập với việc tháo/gắn view; giữ hành vi cũ và kiểm thử unmount/remount, chuyển tài liệu, restart, xung đột. |
| M2 | Canvas là màn hình chính, thanh gọn mở drawer; template module nhiều instance; nối/ngắt/đổi dây theo chức năng; vùng đọc/sửa và diff độc lập, tách/gắn, template 2×2. |
| M3 | Mỗi instance cấu hình/tình huống/Testing có đầu vào riêng; lưu graph, draft form và manifest đã chuẩn bị; phục hồi đúng workspace, chặn ghi đè và giữ dữ liệu v1. |
| M4 | Liên kết nơi cài đặt, đối chiếu phiên bản thực tế và trace file cấu hình. |
| M5 | Test drive AGENTS.md qua CLI/API. |
| M6 | Trình duyệt ngoài. |
| M7 | Trình duyệt tích hợp. |
| M8 | Hồi quy và hoàn thiện. |

M0–M4 đã được cho phép triển khai; commit local riêng khi từng mốc đạt, chưa push. M5 trở đi chưa được triển khai. Thiết kế demo được đối chiếu với mã và kiểm thử hành vi cho từng mốc.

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

M0 đã đạt kiểm chứng ngày 2026-12-31 và commit local `d998ebff75b9451c8a4ed75f301f7238d06778e0`. M1 ở commit local `f24a6a00aca17cbcf4e982ffecd38e249c5a88a6`. M2 được mô tả và kiểm chứng ở phần cuối; commit milestone chứa cập nhật này.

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

M1 là nền cho M2 bên dưới. Node cấu hình mới, trace nơi cài và tuyến test drive mới thuộc các mốc tiếp theo. Chưa push, tạo tag/release hay gói EXE.

## M2 cơ sở tại f272e73 · chưa đạt phạm vi toàn bộ UI

Commit `f272e7386ef5ac8402b195d86cd8b15e4bfbf7aa` đặt canvas trong tab Soạn của shell cũ. Người dùng đã đính chính rằng cách triển khai đó **chưa đạt M2 về UI**: yêu cầu là toàn bộ ứng dụng theo demo và có khay kéo các mục vào canvas. Các bảo đảm về phiên/dữ liệu và bộ delta dưới đây vẫn dùng làm nền; không coi kết quả kiểm thử của commit này là bằng chứng đã đạt yêu cầu toàn bộ giao diện. Dependency `@xyflow/react` giữ ghim `12.12.1`; không đổi backend, API, schema SQLite, snapshot, định dạng draft hay các khóa Local Storage.

- Hai node **Bản A · nền** và **Bản B · đề xuất** dùng cùng lựa chọn nguồn với tab So sánh. Chọn file CURRENT, revision hoặc văn bản dán đầy đủ; có thể thả file từ danh sách vào node. File/revision chỉ đọc tại đây, còn văn bản dán sửa trực tiếp. Mở bản đầy đủ đưa nguồn vào vùng đọc; không thay bản nháp tài liệu đang sửa.
- **Editor chính** có các hàng điều khiển kiểu KSampler, gồm loại tài liệu đang sửa, thông tin nguồn A/B, chiều đối chiếu và nút Phân giải/Đổi A/B. Phân loại tài liệu dùng thao tác đã có; không tạo cấu hình thực thi giả. Tab So sánh vẫn cung cấp dashboard, nhận xét, diff đầy đủ, changelog và hành vi kế thừa.
- **Phần bớt / Phần thêm** là hai cột chỉ đọc, lấy từ các `facts` và `rows` do bộ so sánh hiện có trả về. Mỗi cụm là một hàng grid chung chiều cao, có dòng nguồn A/B; phần không đổi được lược khỏi vùng delta. Dòng trống thật được phân biệt với phía không có đối ứng. Thay nguồn loại bỏ kết quả cũ. Yêu cầu so sánh và các controller chạy thử tiếp tục dùng nguồn A/B đầy đủ.
- Vùng **Nội dung thay đổi** và **Đọc / sửa** chuyển độc lập giữa **Gắn vào Editor**, **Tách node** và **Gắn cạnh**. Host portal giữ cùng cây component/DOM khi đổi vị trí; giữ textarea, vùng chọn, cuộn, buffer và các phiên con. Chụp/phục hồi cuộn quanh thao tác chuyển host xử lý việc trình duyệt đặt lại scroll khi reparent DOM.
- `src/sessions/studio-session.ts` thuộc `WorkspaceSessionProvider`: giữ node, vị trí, kích thước, pan/zoom, cách gắn và bản đang đọc trong phiên. Tách/gắn hoặc chuyển tab không tạo writer, controller hay nguồn dữ liệu khác. Canvas tự căn khung khi đổi cách gắn, và có nút Sắp xếp lại. Bố cục canvas và nguồn dán trong RAM chưa được hứa phục hồi sau restart; manifest/cấu hình bền vững thuộc M3. Draft và dữ liệu đã lưu vẫn phục hồi theo đường hiện có.

Các file triển khai chính: `src/components/StudioCanvas.tsx`, `StudioDelta.tsx`, `src/sessions/studio-session.ts`, `src/studio.css`; tích hợp qua `DocumentWorkspace.tsx` và `WorkspaceSession.tsx`.

Kiểm chứng M2:

- `npm run lint`, build web/backend và desktop compile đạt. Build tiếp tục cảnh báo bundle lớn; chưa chia bundle trong phạm vi này.
- Bộ backend gồm 114 bài đạt, giữ kiểm chứng backup/restore fixture, ID, revision/snapshot, draft/recovery, changelog/evidence, phiên bản và hàng ghi M1.
- Bộ trình duyệt đầy đủ đạt 22/22, Electron đạt 13/13, không skip. Log local: `.cache/m2-backend-tests.log`, `.cache/m2-final-ui.log`, `.cache/m2-final-desktop.log`. Sau rà soát, sửa `comparison-session.ts` để file chọn trên canvas cũng có trong danh sách ứng viên của tab So sánh; bài thử chuyển tab kiểm đúng ID A/B.
- Sau sửa tích hợp, bốn bài liên quan đạt lại trong `.cache/m2-final-integration.log`, canvas Electron đạt lại. Launcher `node desktop/launch.mjs --check` cài theo lockfile, build web/backend/desktop và fingerprint đúng source, báo sẵn sàng. Kiểm tra ảnh phát hiện hai node nguồn cần thêm khoảng cách khi có ô revision; đã tăng vị trí mặc định B và thêm kiểm tra không chồng node.
- `tests/remake-m2-ui.test.ts`: thao tác kéo và zoom thật; chuyển ba cách gắn cho cả hai vùng; cùng textarea, nội dung, vùng chọn, cuộn và đúng một lần ghi draft; giữ viewport qua chuyển tab; A/B đầy đủ trong payload; nhiều cụm, chỉ xóa, thêm dòng trống, không đổi; đổi nguồn bỏ delta cũ; BOM/CRLF, xung đột, reload và ba kích thước cửa sổ.
- `tests/remake-m2-desktop.test.ts`: canvas trong Electron production, tách node, kéo đổi kích thước, phân giải A/B, đóng/mở lại ứng dụng thật giữ draft; file gốc chỉ đổi khi bấm Lưu. Chỉ hộp thoại xác nhận đóng được harness trả lời bằng fixture như bộ kiểm thử restart hiện có.
- Hồi quy M1 giữ phản hồi đến muộn, prompt từng tài liệu, kiểm từng phần và vòng behavior khi tháo/gắn toàn bộ view. Hai bài UI kế thừa đổi selector từ textarea đầu trang sang `textarea[data-document]`; giữ nguyên các kiểm tra nội dung, lưu, tìm kiếm, cuộn và vùng chọn.
- Bản v0.5.0 tại `../Prompt-Manager` vẫn sạch ở `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Không mở/migrate hồ sơ thật để kiểm thử M2; các bài chạy bằng thư mục/profile fixture riêng.

## M2 checkpoint 4fe59af · shell canvas trước lần sửa module

Theo yêu cầu sửa đã được duyệt, `App.tsx` bỏ shell chuyển trang và đưa canvas lên màn hình chính. Thanh đầu, khay bên ngoài, thanh công cụ, nền chấm, node và vùng gắn cạnh được bố trí lại theo demo. Giá trị `tab` đã lưu vẫn được đọc để tập trung công cụ tương ứng; không còn dùng nó để thay toàn bộ màn hình.

- Khay **Khối làm việc** chứa Workspace, Soạn/Editor, So sánh, Kiểm tra, Nhật ký, Phiên bản, Thư viện, Cài đặt và các plugin được bật. Kéo một mục vào nền để mở node ở điểm thả; bấm để mở/tìm node. Mỗi công cụ dùng một vùng trình bày của chủ phiên hiện có; kéo lại mục đang mở chuyển vị trí vùng đó, không nhân đôi controller hay writer.
- Khay **Tài liệu** giữ đăng ký thư mục, tạo file, lọc, tìm nội dung và chọn nguồn. File có thể kéo vào nền để tạo node nguồn CURRENT chỉ đọc, rồi dùng làm A/B hoặc mở để sửa. Node file được nhận diện theo ID tài liệu, không sao chép nội dung sang một kho khác. Danh sách file ngoài canvas vẫn truy cập được khi thu gọn bộ chọn nguồn bên trong node So sánh.
- Mở một công cụ giữ các node khác trên canvas. Node/vùng có nút đóng; đóng chỉ bỏ phần trình bày. Host portal được cất ngoài DOM đang hiển thị và gắn lại, giữ cùng component/textarea, buffer, vùng chọn và cuộn. Vùng delta, đọc/sửa và các công cụ có thể tách node, gắn cạnh hoặc gắn trong Editor.
- Các controller tiếp tục ở `WorkspaceSessionProvider`. Trở lại node Audit làm mới kết nối AI như đường điều hướng cũ; đóng node không hủy phản hồi đang chờ. Khôi phục draft, kiểm xung đột, ghi snapshot/revision, export, changelog và các tuyến provider/CLI dùng logic cũ.
- Canvas có hệ pan/zoom riêng. Tỉ lệ giao diện đã lưu áp dụng cho thanh đầu, khay, thanh công cụ và vùng gắn cạnh; không phóng CSS toàn cây React Flow vì làm sai tọa độ cổng/đường nối. Phép thả chuyển tọa độ màn hình sang tọa độ canvas. Vùng resize được loại padding từ lớp `.line` cũ; kết quả so sánh và preview có kích thước thực trong node để các nút không bị vùng cuộn che.

Các file chính: `src/App.tsx`, `src/components/DocumentWorkspace.tsx`, `StudioCanvas.tsx`, `FileTree.tsx`, `src/sessions/studio-session.ts`, `WorkspaceSession.tsx`, `src/canvas-app.css`. Không thêm dependency hay đổi schema trong bản sửa này.

Kiểm chứng đặc trưng nằm trong `tests/remake-canvas-shell-ui.test.ts`: canvas là màn hình chính, khay ở ngoài canvas, kéo công cụ/file bằng thao tác thật, đúng vị trí thả trước/sau pan/zoom, nhiều node cùng mở, đóng/mở lại giữ textarea và một lần ghi draft, file chỉ đổi sau Lưu, cùng ba chiều rộng cửa sổ. Bài Electron thêm kéo mục từ khay; M1 thêm đóng riêng node Audit khi đang chờ phản hồi và nhận lại kết quả khi mở node. Các test cũ giữ kiểm tra dữ liệu/hành vi và cập nhật giả định hình học/selector theo từng node.

Kết quả kiểm chứng bản sửa hoàn chỉnh:

- TypeScript, build web/backend, desktop compile và `node desktop/launch.mjs --check` đạt; launcher fingerprint đúng source. Build còn cảnh báo bundle lớn.
- 114/114 backend, 23/23 trình duyệt và 13/13 Electron đạt, không skip. Log: `.cache/canvas-shell-backend.log`, `.cache/canvas-shell-verified-ui.log`, `.cache/canvas-shell-verified-desktop.log`, `.cache/canvas-shell-launcher.log`.
- Đã tái hiện rồi sửa ca đóng vùng đọc và mở lại cùng ID tài liệu: hành động mở file luôn mở lại vùng đọc qua chủ phiên, giữ buffer/hàng ghi cũ. Bài thử giữ draft, cùng textarea và số lần ghi đúng sau khi mở lại file từ khay.
- Hồi quy gồm ba khu tài liệu, draft/recovery qua restart, BOM/CRLF, xung đột ngoài app, revision/snapshot, prompt/megaprompt, phản hồi đến muộn, vòng behavior, changelog/evidence, phiên bản, plugin, export, VI/EN, cài đặt và các kích thước màn hình đến 4K. Provider/CLI đều là fixture cục bộ.
- Checkout v0.5.0 vẫn sạch tại `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Không thay backend/API/schema hay chạm hồ sơ thật trong vòng kiểm thử này. Ảnh ứng dụng thật với dữ liệu fixture: `.cache/canvas-shell-initial.png`, `.cache/canvas-shell.png`.

Giới hạn giữ nguyên: vị trí node, cách gắn, nguồn dán và phiên RAM chưa được hứa phục hồi sau restart; draft/recovery và dữ liệu đã lưu dùng cơ chế cũ. Không mở/migrate hồ sơ thật để thử UI. Node cấu hình/tình huống và manifest phiên thử bền vững thuộc M3; chưa triển khai trong lần sửa UI này. Chưa thử provider/model thật, đóng gói EXE, migration Local Storage, push, tag hoặc release.

## M3 checkpoint e2fa4ac · dữ liệu bền vững, UI hub đã được yêu cầu sửa

M3 tiếp tục trên nền toàn bộ UI canvas ở `4fe59afe3481433b256a52e5510228ab25ea8195`. Khay **Chuẩn bị phiên thử** có ba mục kéo vào canvas: **Cấu hình chạy**, **Tình huống thử**, **Phiên thử đã lưu**. Mỗi mục vẫn là một vùng tách/gắn của chủ phiên, không tạo controller hoặc engine chạy mới. Editor hiện tên cấu hình/tình huống đã chọn và mở node chuẩn bị manifest; các đường nối thể hiện đầu vào khi các node nổi cùng mở.

Đây là mô tả lịch sử của checkpoint `e2fa4acef352709272446765731f80f45c4de0f9`. Người dùng đã bác bỏ thanh bên lớn, module đơn instance và dây mang tính minh họa quanh Editor. Các bảo đảm dữ liệu tiếp tục được giữ; thiết kế UI hiện tại được mô tả ở phần sửa M2/M3 dưới đây.

- Cấu hình lưu tên, loại tài liệu, tuyến thử, tham chiếu provider/model, effort, nền tảng đích và workspace mẫu. AGENTS.md dùng CLI hoặc API; CI/prompt dùng trình duyệt ngoài/tích hợp. CLI test drive và API so phản hồi có ý nghĩa bằng chứng riêng; API không chứng minh agent đã đọc file từ đĩa. Chỉ lưu các trường được cho phép, không sao chép cấu hình AI hay API key vào record/manifest.
- Tình huống lưu tên, nhiệm vụ/đầu vào và tiêu chí đánh giá. Có nhiều cấu hình/tình huống theo từng workspace; **Lưu cấu hình** và **Lưu tình huống** là thao tác ghi rõ ràng. Đóng node, tách/gắn hoặc chuyển workspace giữ buffer đang sửa trong RAM. Lỗi ghi giữ nguyên form. Khi có yêu cầu ghi đang chờ, quay lại workspace không được mở khóa form trước phản hồi. Khi thoát với form chưa lưu, ứng dụng cảnh báo phần đó sẽ mất.
- Manifest yêu cầu cấu hình/tình huống đã lưu, A/B đã phân giải và xác nhận rõ ràng. Backend đọc lại nguồn CURRENT/revision/văn bản dán bằng `comparisonSource`, đối chiếu hash với lần phân giải, rồi đóng băng **toàn bộ A/B** cùng nguồn, workspace, hash, revision nếu có và bản sao cấu hình/tình huống đúng revision. Nguồn hoặc record đổi sẽ trả xung đột, không tạo manifest. Đổi A/B/kết quả phân giải/cấu hình/tình huống bỏ xác nhận cũ. Sửa file hoặc cấu hình sau này không thay bản đã lưu.
- Manifest có trạng thái `prepared`, `execution: null`, chưa có kết quả; phân biệt `instruction-file`, `api-instructions`, `instruction-field`, `user-message`. M3 không gọi provider/CLI/trình duyệt mới và không biến manifest thành bằng chứng hành vi hoặc mục changelog. Engine behavior cũ giữ nguyên; M4–M7 chưa triển khai.
- **Lưu canvas** ghi vị trí/kích thước/thứ tự node, các node đang mở/đóng, cách gắn, viewport, bản đang đọc, tham chiếu nguồn A/B và toàn bộ văn bản dán, cùng ID cấu hình/tình huống/manifest đã chọn. Đây là thao tác lưu rõ ràng; thay bố cục hoặc A/B sau đó cần bấm lưu lại. Các form cấu hình/tình huống có nút lưu riêng. Canvas tự khôi phục khi vào workspace hoặc restart, kể cả khi Local Storage đã xóa. Không tự chạy lại phân giải hay thực thi phiên cũ. File nguồn mất/không đọc được giữ tham chiếu và báo lỗi, không thế bằng nguồn khác.
- Khôi phục canvas đợi luồng nạp workspace/tài liệu/draft ban đầu hoàn tất. Đã tái hiện lỗi tài liệu gần đây trả về muộn mở lại vùng đọc vốn được lưu đóng, rồi sửa thứ tự này và giữ kiểm thử với phản hồi draft bị làm chậm. Khôi phục bố cục không thay chủ buffer hay hàng ghi draft M1.
- Điều hướng nội bộ để mở file vừa tạo giữ canvas và cặp A/B đang làm việc. Đã tái hiện lỗi “Tạo bộ test mẫu” của behavior đổi sang thư mục B rồi khôi phục nhầm canvas cũ, làm mất cặp đang thử. `created` chuyển workspace với ý định giữ canvas; chọn workspace từ danh sách vẫn khôi phục bố cục đã lưu. Kiểm thử behavior cũ nay còn phủ trường hợp B có canvas trống đã lưu từ trước, tiếp tục chạy đủ tám lời gọi fixture và ghi đúng changelog.

Dữ liệu M3 nằm trong các khóa `studio:m3:<workspaceId>:` của bảng `state` SQLite hiện có. Không đổi schema (vẫn 5), dependency, định dạng file/draft/recovery/revision/snapshot hay dữ liệu legacy. Cấu hình, tình huống và canvas có revision để chặn ghi đè từ phiên khác; ghi trong transaction và rollback khi lỗi. Manifest chỉ có đường tạo/đọc. JSON/metadata/version hỏng được báo lỗi và giữ nguyên, không coi là dữ liệu trống rồi ghi đè.

Các file chính: `src/trial-types.ts`, `src/sessions/trial-session.ts`, `studio-session.ts`, `WorkspaceSession.tsx`, `src/components/TrialNodes.tsx`, `StudioCanvas.tsx`, `src/trial.css`, `src/messages.ts`, `backend/trial.ts`, `workspace-api.ts`. Hộp thoại thoát Electron bổ sung cảnh báo form M3 chưa lưu. Các kiểm thử M3 remake nằm trong `tests/remake-m3.test.ts`, `remake-m3-ui.test.ts`, `remake-m3-desktop.test.ts`, dùng helper `remake-m3-helpers.ts`; đã đưa vào script test hiện có.

Kiểm chứng M3 dùng SQLite, HTTP, React Flow, Edge và Electron thật trên file/profile fixture riêng. Bao phủ restart SQLite, manifest bất biến với CURRENT/revision/văn bản dán đầy đủ, BOM/CRLF không đổi, draft/recovery cũ, nguồn đổi/xung đột revision, tách biệt workspace, ghi lỗi/rollback, dữ liệu hỏng không reset, kéo node/resize/tách/gắn/đóng/mở, buffer và yêu cầu ghi thuộc đúng workspace, xóa Local Storage rồi khôi phục, cùng đổi VI/EN giữ dữ liệu. Không mở hay migrate hồ sơ thật để thử M3; chưa thử model thật, gói EXE hoặc migration origin.

Kết quả bản M3 hoàn chỉnh ngày 2026-12-31 (commit chứa cập nhật này là checkpoint M3):

- TypeScript, build web/backend, desktop compile và `node desktop/launch.mjs --check` đạt. Cảnh báo bundle lớn vẫn còn như trước.
- **122/122 backend, 24/24 trình duyệt, 14/14 Electron đạt; không skip.** Log: `.cache/m3-verified-backend.log`, `.cache/m3-verified-ui.log`, `.cache/m3-verified-desktop.log`, `.cache/m3-verified-launcher.log`. Các bài provider/CLI dùng fixture cục bộ; không gọi model thật.
- Checkout legacy vẫn sạch tại `9702aa89178ea84123abb4a2238970b6dff9b7a7`; không dùng hồ sơ thật để kiểm thử M3. Không đổi dependency/schema/định dạng dữ liệu cũ. Chưa push, tag, release hoặc đóng gói EXE. M4 trở đi chưa triển khai.

## Sửa M2/M3 · module nhiều instance và dây nối theo chức năng

Triển khai theo đính chính của người dùng: canvas là bàn làm việc chính cho văn bản, thanh trái 48 px chỉ mở một drawer khi cần. Drawer Module tạo instance, Template kéo cả nhóm, Tài liệu quản lý workspace/file; Cài đặt, Thư viện, Nhật ký và Plugin mở riêng. Drawer đóng sẽ trả không gian cho board, có thể kéo rộng khi đọc đường dẫn hoặc cấu hình dài.

- Soạn, Đọc/sửa, So sánh, Kiểm tra, Phiên bản, Cấu hình chạy, Tình huống và Testing là các module riêng, có thể tạo nhiều instance. Mỗi Compare có cặp A/B, ứng viên, phân tích, lựa chọn agent và chiều cao khung chọn riêng; mỗi Editor có vùng chọn, preview và phiên prompt riêng. Các editor cùng tài liệu vẫn dùng chung buffer và một `DraftWriter` theo document ID.
- Cổng có chức năng cụ thể: văn bản đầy đủ, file đã lưu, vùng chọn, kết quả so sánh, cấu hình và tình huống. Có thể kéo dây, đổi đầu dây, chọn đầu vào bằng danh sách hoặc ngắt dây; sai kiểu, vòng nối và đầu vào trùng bị chặn. Đổi tab/focus không tự suy dây. Các lệnh Đưa sang Kiểm tra tạo đúng dây mà người dùng vừa yêu cầu.
- Template Soạn, So sánh hai phía, So sánh 2×2 và Chuẩn bị phiên thử tạo các nhóm độc lập. Template 2×2 đặt A/B nguyên văn phía trên, phần bớt/thêm tách thành hai node phía dưới; module So sánh đứng riêng. Testing nhận trực tiếp A/B đầy đủ cùng cấu hình/tình huống, không cần Editor hoặc Compare. Không dùng delta làm chỉ dẫn đầy đủ của manifest.
- Đóng panel giữ controller, buffer, DOM và yêu cầu đang chờ. Tách/gắn giữ textarea, vùng chọn và cuộn; tháo/gắn toàn bộ view board cũng giữ phiên. Xóa instance là thao tác riêng, có xác nhận khi có form chưa lưu và bị chặn khi đang ghi record của instance đó. Audit kiểm draft dùng chung trước khi áp dụng đề xuất; chỉ nút Lưu file mới đổi file gốc.
- Lưu canvas ghi snapshot v2 gồm instance, cổng nối, vị trí, kích thước, cách gắn, node mở/đóng, viewport, nguồn đầy đủ và draft form. Lưu cấu hình/tình huống là thao tác riêng; form đang sửa không trở thành record đầu vào hợp lệ của Testing. Manifest vẫn bất biến, `prepared`, `execution: null`.
- Đọc được canvas v1; ID Editor hub cũ được chuyển thành module So sánh để giữ nguồn cũ. Lần ghi v2 đầu tiên giữ nguyên giá trị SQLite cũ tại `studio:m3:<workspaceId>:canvas:legacy:v1` trong cùng transaction. Schema SQLite vẫn là 5; không thay dependency, API provider, định dạng draft/recovery/revision/snapshot hay record manifest cũ. Metadata hỏng, ghi lỗi hoặc xung đột revision không reset dữ liệu.
- Board và form thuộc đúng workspace. Chuyển workspace không để phản hồi ghi đến muộn sửa nhầm node cùng ID của workspace khác. Mở Nhật ký hoặc file do behavior tạo không đổi workspace của board. Khôi phục nguồn trên board không tự mở lại thư mục người dùng đã đóng trong danh sách.

Kiểm chứng dùng Edge, Electron, SQLite và HTTP thật với thư mục/profile fixture riêng. `tests/remake-graph.test.ts` kiểm graph/port/migration/transaction; `remake-graph-ui.test.ts` kiểm kéo template, di chuyển/resize, dây thật và Testing độc lập; `remake-graph-editor-ui.test.ts` kiểm một writer, nhiều file, phản hồi lưu muộn, BOM/CRLF và xung đột; `remake-graph-owner-ui.test.ts` kiểm tháo/gắn cả view trong StrictMode; `remake-graph-storage-ui.test.ts` kiểm form nhiều instance, lỗi ghi, revision và workspace; `remake-graph-desktop.test.ts` kiểm hồ sơ v1, bản sao nguyên byte, form trên board, hộp thoại native và restart tiến trình thật.

Các bài UI cố định quanh hub (`remake-m2-ui`, `remake-canvas-shell-ui`, `remake-m3-ui`) và hai bài Electron bố cục cũ được thay bằng nhóm graph trên. Bộ hồi quy engine, editor, tìm kiếm/cuộn/vùng chọn, version, changelog, behavior, prompt, regex, export, plugin, VI/EN và kích thước cửa sổ tiếp tục chạy. Harness M1 kiểm trực tiếp controller gốc; bài graph-owner kiểm vòng đời của controller instance trong shell mới. Các thao tác phục hồi bố cục trong test dùng Lưu canvas rõ ràng.

Kết quả ngày 2027-01-01: **127/127 backend, 25/25 trình duyệt, 13/13 Electron đạt; không skip.** TypeScript, build web/backend, desktop compile và launcher fingerprint đạt. Log local: `.cache/graph-verified-backend.log`, `.cache/graph-verified-ui.log`, `.cache/graph-verified-desktop.log`, `.cache/graph-final-lint.log`, `.cache/graph-launcher.log`. Checkout legacy được kiểm lại, vẫn sạch tại `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Các lần gọi provider/CLI đều dùng fixture cục bộ.

Chưa làm M4, chưa thử model/provider thật hoặc hồ sơ người dùng thật, chưa đóng gói EXE, push, tag hay release. UI chạy được qua launcher hiện có; ảnh fixture 1920×1080 tại `.cache/graph-quad.png` minh họa template 2×2.

### M2/M3 · giữ đúng nguồn tại từng cổng

Người dùng yêu cầu tiếp tục chỉnh M2/M3 và nhắc lại chưa làm M4. Rà hành vi sau checkpoint `37867b2` tái hiện hai lỗi: sửa draft làm mất kết quả So sánh/xác nhận Testing dùng cổng File trên đĩa; sao chép revision rỗng lấy lại văn bản dán cũ và nguồn lỗi vẫn cho tạo bản soạn riêng.

- Cổng File trên đĩa được phân giải trực tiếp theo tham chiếu file; khóa phụ thuộc của cổng này theo workspace, document ID, hash file và trạng thái mất file. Thay đổi buffer không làm cổng này tạm biến mất. Các node nhận tính phụ thuộc theo đúng đầu ra đã nối; Testing dùng cùng quy tắc. Cổng văn bản đang soạn vẫn cập nhật theo buffer. Lưu file thật làm kết quả và xác nhận dùng file đó hết hiệu lực như trước.
- Tạo bản soạn riêng chỉ lấy nội dung đã đọc thành công, giữ nguyên chuỗi rỗng. Trong lúc đọc hoặc khi đọc lỗi, nút tạo bị khóa; không dùng văn bản dán cũ thay cho revision. Bản soạn từ văn bản riêng không có đầu ra File trên đĩa.

`tests/remake-graph-source-ui.test.ts` tái hiện lỗi trên Edge thật trước sửa, sau đó kiểm cả cổng file đi qua nhiều reader, cổng live, xác nhận M3, lưu file BOM/CRLF, clone revision rỗng và lỗi đọc. Không đổi schema, snapshot v2, định dạng record/draft/recovery, dependency hoặc tuyến provider; vẫn chỉ commit local, chưa push và chưa làm M4.

Kiểm chứng bổ sung đạt **127/127 backend, 26/26 trình duyệt, 13/13 Electron; không skip**, cùng TypeScript, build và launcher. Log: `.cache/m2m3-source-before.log` ghi bằng chứng trước sửa; `.cache/m2m3-refinement-backend.log`, `.cache/m2m3-refinement-ui.log`, `.cache/m2m3-refinement-desktop.log`, `.cache/m2m3-source-lint.log`, `.cache/m2m3-refinement-launcher.log` ghi kết quả cuối. Chỉ dùng dữ liệu/profile và provider/CLI fixture.

### M2/M3 · ghép module và ngữ cảnh Phiên bản

Rà tiếp từ checkpoint `932d083` tái hiện lỗi ở các graph ghép nhiều module: thay B làm mất kết quả của nhánh chỉ lấy A, luồng live có thể kẹt sau khi sửa draft, revision đã ghim bị vô hiệu hóa theo CURRENT, và module Phiên bản còn phát nguồn cũ sau khi đổi workspace/khu. Phản hồi đọc phiên bản đến muộn cũng có thể hiển thị danh sách của workspace trước đó trong panel mới.

- Các cổng văn bản được phân giải từ giá trị đầu ra thật: text đang soạn lấy buffer dùng chung; file đã lưu lấy tham chiếu CURRENT; revision lấy tham chiếu snapshot; A/B chuyển tiếp đúng nhánh. Khóa của cổng chỉ theo dữ liệu có nghĩa với nguồn đó. Nhánh không sử dụng không làm mất kết quả; lưu file mà text live không đổi không làm mất kết quả text; revision đã ghim độc lập với draft/CURRENT. Kết quả So sánh và vùng chọn vẫn thuộc owner hiện có, không tạo engine hoặc writer khác.
- Đổi workspace/khu trong Phiên bản bỏ lựa chọn đầu ra của ngữ cảnh cũ trong cùng thao tác; chọn lại đúng giá trị hiện tại giữ nguyên pin. View cây phiên bản có vòng đời riêng theo workspace/khu, nên phản hồi của context đã rời không cập nhật panel mới. Các thao tác đọc snapshot/so sánh lịch sử cũng kiểm ngữ cảnh và lựa chọn revision trước khi cập nhật; đóng/tách panel trong cùng ngữ cảnh vẫn giữ yêu cầu đang chờ. Một instance khác vẫn giữ phiên của nó. Với board cũ có pin thuộc workspace khác đã xác định, tham chiếu vẫn được giữ nhưng đầu ra bị chặn và có cảnh báo, không tự thay bằng phiên bản khác.

`tests/remake-graph-routing-ui.test.ts` kiểm A/B độc lập, chạy lại live không cần nối lại dây, revision qua reader, Save BOM/CRLF, hai instance Phiên bản, phản hồi HTTP bị giữ rồi trả muộn cho cây phiên bản/snapshot/diff lịch sử, đổi workspace/khu, đóng/mở trong cùng ngữ cảnh, lưu canvas/xóa Local Storage/restart và phục hồi pin cũ lệch workspace. Không đổi dependency, backend, schema, snapshot v2 hoặc định dạng dữ liệu; chưa làm M4 và chưa push.

Kết quả ngày 2027-01-01: **127/127 backend, 27/27 trình duyệt, 13/13 Electron đạt; không skip**, cùng TypeScript, build web/backend/desktop và launcher. Log trước sửa: `.cache/m2m3-routing-before.log`, `.cache/m2m3-routing-snapshot-before.log`, `.cache/m2m3-routing-same-context-before.log`. Log đạt: `.cache/m2m3-routing-backend.log`, `.cache/m2m3-routing-final-ui.log`, `.cache/m2m3-routing-final-desktop.log`, `.cache/m2m3-routing-lint.log`, `.cache/m2m3-routing-final-launcher.log`. Checkout legacy vẫn sạch tại `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Chỉ dùng dữ liệu/profile và provider/CLI fixture, chưa xác nhận trên hồ sơ hoặc model thật.

### M2/M3 · độc lập phiên Kiểm tra và đúng chức năng đầu vào

Rà checkpoint `955af72` tái hiện ba khoảng thiếu dù nhóm kiểm thử graph hiện có đạt: mở/lưu file ngoài luồng xóa kết quả Kiểm tra; lệnh Đưa sang Kiểm tra tự thay dây của instance đầu tiên; Phiên bản nhận văn bản live nhưng không có định danh tài liệu để đọc lịch sử. Người dùng yêu cầu sửa cả ba, vẫn chỉ M2/M3, commit local và cập nhật memory; chưa làm M4 hoặc push.

- Phiên Kiểm tra theo dõi metadata/buffer của chính các nguồn đã giữ và nguồn CURRENT của diff đang dùng. Thay danh sách tài liệu do mở/lưu file khác không xóa kết quả hoặc hủy phản hồi đang chờ. Sửa buffer của nguồn CURRENT đang kiểm vẫn làm kết quả hết hiệu lực và chặn phản hồi cũ; revision đã ghim không phụ thuộc draft/CURRENT.
- Lệnh chuyển tiếp dùng lại đúng dây nguồn/cổng/đích đã có, kể cả đích đang đóng; không tạo lại ID dây. Nếu chưa có, dùng instance đang mở với đầu vào tương ứng còn trống hoặc tạo instance mới. Không thay dây đã chiếm đầu vào. Thao tác nối/đổi/ngắt dây trực tiếp của người dùng tiếp tục hoạt động như trước.
- Đầu vào Phiên bản ghi rõ File hoặc revision. Module kiểm tra giá trị thực tại runtime: nguồn text không có định danh file hoặc cổng chưa sẵn sàng có cảnh báo VI/EN, không hiện lịch sử/cây phiên bản như một nguồn hợp lệ và không phát đầu ra. Dây cùng pin đã lưu được giữ để sửa nguồn hoặc ngắt dây; không đổi text live thành CURRENT. Nối nguồn file/revision hợp lệ hoạt động lại. Hàm xóa giá trị đầu vào không còn xóa nhầm pin đầu ra của Phiên bản.

`tests/remake-graph-independence-ui.test.ts` tái hiện trước sửa và kiểm sau sửa: kết quả/phản hồi muộn qua lưu file ngoài luồng, vô hiệu hóa CURRENT đúng lúc, revision bất biến, hai luồng Kiểm tra riêng, đích đóng/cổng bận/cổng trống, gửi lại không đổi dây, đầu vào sai chức năng qua lưu canvas/xóa Local Storage/reload, nguồn đổi kiểu sau khi nối, cổng chưa sẵn sàng, phục hồi đầu vào hợp lệ, VI/EN và BOM/CRLF. Không đổi dependency, backend, schema, snapshot v2 hoặc định dạng draft/recovery/manifest; vẫn dùng buffer/writer hiện có.

Kết quả ngày 2027-01-01: **127/127 backend, 28/28 trình duyệt, 13/13 Electron đạt; không skip**, cùng TypeScript, build web/backend/desktop và launcher. `.cache/m2m3-independence-before.log` ghi các điều kiện sai trước sửa tại `955af72`; `.cache/m2m3-independence-extended.log` ghi bài mới sau sửa. Log toàn bộ: `.cache/m2m3-independence-backend.log`, `.cache/m2m3-independence-ui.log`, `.cache/m2m3-independence-desktop.log`, `.cache/m2m3-independence-lint.log`, `.cache/m2m3-independence-launcher.log`. Checkout legacy vẫn sạch tại `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Chỉ dùng dữ liệu/profile và provider/CLI fixture, chưa thử hồ sơ người dùng hoặc model thật; chưa M4, push, tag, release hoặc EXE.

## M4 · nơi cài đặt, đối chiếu phiên bản thực tế và trace cấu hình

Triển khai trên baseline `055265bcbd1c36e88a03d686b12cc0692717da05` theo yêu cầu làm M4. Trước mốc này, Phiên bản có snapshot bất biến và xác nhận dán do người dùng khai báo, nhưng chưa liên kết file tại nơi cài đặt hay lưu lịch sử đọc cấu hình.

Trong module **Phiên bản**, chọn phiên bản rồi dùng phần **Nơi cài đặt và trace**:

1. Nhập tên nơi cài đặt và đường dẫn tuyệt đối tới file hướng dẫn đã cài. Có thể khai báo tối đa 20 file cấu hình đi kèm, mỗi dòng một đường dẫn tuyệt đối.
2. Bấm **Liên kết nơi cài đặt**. Liên kết giữ workspace, phiên bản dự kiến, revision và hash snapshot. Một phiên bản có thể có nhiều nơi cài đặt. Thao tác liên kết chưa đọc/đối chiếu file.
3. Bấm **Đối chiếu và ghi trace** để đọc lại file trên đĩa. Trạng thái file hướng dẫn là khớp byte, lệch phiên bản dự kiến, không tìm thấy, không đọc được hoặc bị chặn. Những phiên bản cùng dòng trong workspace có hash khớp cũng được ghi nhận. BOM và CRLF là một phần của định danh byte; không dùng draft làm nội dung đã cài.
4. Xem **Lịch sử đối chiếu** để đọc thời điểm kiểm tra, đường dẫn, hash dự kiến/thực tế, số byte, trạng thái từng file cấu hình và các phiên bản khớp ở thời điểm đó. Trace chỉ thêm mới, không sửa theo file hoặc metadata phiên bản về sau. **Gỡ liên kết · giữ trace** bỏ liên kết nhưng giữ lịch sử. Phiên bản còn liên kết/trace không được xóa tên; có thể chuyển trạng thái sang lưu trữ để giữ đường truy cập lịch sử.

Các file cấu hình chỉ giữ đường dẫn, SHA-256 và số byte, không sao chép nội dung có thể chứa khóa truy cập. Đường dẫn do người dùng chỉ định; M4 không tự dò hồ sơ công cụ, phân giải include, xác định thứ tự ưu tiên hay suy ra cấu hình hiệu lực. Mỗi file được đọc riêng; trace không phải snapshot nguyên tử của toàn bộ tập file. Trace phản ánh việc app đọc file trên đĩa ở thời điểm kiểm tra, không chứng minh CLI/agent đã nạp file hoặc làm theo luật. Xác nhận dán CI/prompt lên nền tảng vẫn dùng thao tác tự khai hiện có. Chạy thử CLI/API và trình duyệt thuộc M5–M7.

Đường đọc không ghi file nguồn/cài đặt/cấu hình. Từ chối symlink/junction, thư mục metadata, đường dẫn không phải file và file lớn hơn 8 MiB; file hướng dẫn dùng quy tắc UTF-8 hiện có. Thay đổi kích thước/thời gian sửa hoặc định danh file phát hiện trong lúc đọc trả trạng thái không đọc được. Không coi đây là cơ chế chống mọi thay đổi đồng thời có chủ đích.

Dữ liệu liên kết và trace nằm ở `studio:m4:<workspaceId>:` trong bảng `state` hiện có, tách khỏi dữ liệu M3. Không nâng schema SQLite (vẫn 5), thêm dependency hay thay snapshot, graph v2, draft/recovery, manifest, provider hoặc engine behavior. Metadata hỏng chặn đọc/ghi mới và giữ nguyên dữ liệu; lỗi SQLite không được báo thành đã lưu. Form lỗi ghi giữ nội dung đang nhập; các form liên kết chưa lưu chỉ thuộc phiên UI. Đổi phiên bản/workspace bỏ qua phản hồi UI cũ; thao tác đã ghi thành công vẫn thuộc workspace ban đầu.

Các file chính: `backend/installations.ts`, `src/installation-types.ts`, `src/components/InstallationPanel.tsx`; tích hợp qua `workspace-api.ts`, `VersionPanel.tsx`, `versions.ts` và bản dịch `messages.ts`. Kiểm thử mới: `tests/remake-m4.test.ts`, `remake-m4-ui.test.ts`, `remake-m4-desktop.test.ts`, đã đưa vào các script kiểm thử hiện có.

Kiểm chứng ngày 2027-01-01:

- **130/130 backend, 29/29 trình duyệt, 14/14 Electron đạt; không skip.** TypeScript, build web/backend, desktop compile và `node desktop/launch.mjs --check` đạt. Build vẫn có cảnh báo kích thước bundle như trước.
- M4 kiểm đường dẫn có dấu/khoảng trắng, nhiều nơi cài, BOM/CRLF, draft không đổi nội dung đã cài, phiên bản khác cùng dòng, file/config mất, encoding lỗi, symlink/junction, metadata, kích thước lớn, dữ liệu hỏng, lỗi ghi SQLite, gỡ liên kết giữ trace và chặn xóa phiên bản làm mất đường xem lịch sử. Edge kiểm form lỗi ghi, hai instance/workspace, phản hồi trace đến muộn, VI/EN, Lưu canvas/xóa Local Storage/reload; Electron kiểm restart tiến trình thật rồi đọc lại file đã sửa bên ngoài.
- Hồi quy giữ nguồn/cổng độc lập, writer và draft/recovery, graph v1/v2, manifest M3, version/core, changelog/evidence, prompt, behavior, export, plugin và regex. Log: `.cache/m4-backend-verified.log`, `.cache/m4-all-ui.log`, `.cache/m4-all-desktop.log`, `.cache/m4-lint.log`, `.cache/m4-build.log`, `.cache/m4-desktop-compile.log`, `.cache/m4-launcher.log`. Lượt backend đầu trong sandbox bị kẹt ở CLI fixture đã dừng riêng cây tiến trình kiểm thử; kết quả 130/130 là lượt chạy lại ngoài sandbox.
- Chỉ dùng file/profile và provider/CLI fixture, chưa kiểm trên hồ sơ người dùng hoặc model thật. Checkout legacy vẫn sạch ở `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Chưa làm M5, push, tag, release hoặc EXE.

## Sửa bảng Workspace · icon và đổi chiều rộng thủ công

Người dùng xác định lỗi nằm ở bảng Workspace mở từ thanh trái. Tái hiện trên Edge ở 1366×768 tại baseline `c5e318d`: bảng rộng 340 px nhưng nội dung rộng 385 px, icon 132 px nằm trong ô khoảng 85 px. Nguyên nhân là Home vẫn dùng ba cột và icon cỡ trang đầy đủ từ `shell.css` khi được đặt vào drawer hẹp. Bảng chỉ có tay nắm native nhỏ ở góc dưới để đổi chiều rộng; phép kéo tại góc vẫn chạy, nhưng không có mép kéo rõ và chiều rộng mất khi đóng/mở bảng.

- `src/graph.css` áp bố cục riêng cho drawer Workspace: ba lựa chọn xếp thành hàng dọc, khung icon 36 px và SVG 20 px, tên/mô tả xuống dòng trong phần còn lại. Tên file dài ở mục Làm tiếp cũng xuống dòng. Các drawer khác và node trên canvas giữ bố cục hiện có.
- `src/components/StudioCanvas.tsx` thêm mép kéo suốt cạnh phải. Tọa độ chuột được chia theo CSS zoom trước khi đổi chiều rộng; pointer capture giữ thao tác khi kéo ra ngoài bảng. Chiều rộng giới hạn 270–880 px theo tọa độ giao diện và được chặn theo không gian cửa sổ thực tế. Mép kéo có vùng riêng, không che thanh cuộn nội dung.
- Có thể chọn mép kéo bằng Tab rồi dùng ←/→, giữ Shift để đổi nhanh hơn, Home để thu hẹp và End để mở rộng. Chiều rộng giữ khi đóng/mở hoặc chuyển drawer trong cùng phiên; chưa lưu qua khởi động lại. Chiều cao bảng tiếp tục theo vùng làm việc của cửa sổ.
- `tests/workspace-ui.test.ts` kiểm kéo cạnh thật, bàn phím, giới hạn cửa sổ, khoảng riêng cho thanh cuộn, giữ cùng DOM khi đóng/mở, đổi khu và bảo toàn draft/file gốc. Bao phủ 960×640 tới 3840×2160, thu phóng 90%/100%/150%/tự động, VI/EN, cỡ chữ 16/21 và tên file dài. `tests/workspace-desktop.test.ts` kiểm kéo/thu hẹp và mở lại bảng trong Electron thật. Cả hai đã được thêm vào script kiểm thử hiện có.

Không đổi backend, dependency, schema, định dạng graph/manifest hay dữ liệu người dùng. Kiểm thử bằng file/profile fixture riêng; chưa kiểm thao tác cảm ứng hoặc thiết lập DPI Windows bên ngoài CSS zoom của app. Phạm vi dừng ở sửa Workspace, chưa làm M5 hoặc push.

Kiểm chứng cuối ngày 2027-01-01: **30/30 trình duyệt và 15/15 Electron đạt, không skip**, cùng TypeScript, build web/backend, desktop compile và launcher. Bộ hồi quy giữ editor/draft/recovery, graph/nguồn A/B, prompt, behavior, version/core, export, plugin, cập nhật và trace M4. Log: `.cache/workspace-before.log`, `.cache/workspace-verified-ui.log`, `.cache/workspace-verified-desktop.log`, `.cache/workspace-lint.log`, `.cache/workspace-final-launcher.log`; ảnh fixture `.cache/workspace-after.png` và `.cache/workspace-electron.png`. Lượt UI đầu bị gián đoạn vì build chạy đồng thời làm `dist/index.html` tạm mất; kết quả cuối dùng bản build cố định. Bài Electron chờ kích thước mới sau khi thả chuột, thay vì đo ngay trước khi React vẽ lại; thao tác kéo cũng đã đạt 5 lượt kiểm riêng liên tiếp.

## Gói giảm ma sát đầu tiên và vùng đệm node

Triển khai theo yêu cầu trên baseline `556504f`: thêm module tại con trỏ, kéo cổng để tạo module đích và hiển thị tóm tắt nguồn trên node. Trong lúc triển khai, người dùng bổ sung vùng đệm giữa node để tránh chồng khi chọn. Chỉ commit local, chưa push và chưa bắt đầu M5.

- Đặt chuột trên nền trống của canvas rồi nhấn **Space** để tìm module hoặc template. ↑/↓ chọn, Enter thêm, Escape hoặc bấm ngoài hủy. Không bắt Space khi đang nhập văn bản, ở nút điều khiển, node hoặc drawer. Menu nằm trong màn hình; điểm đặt node được tính từ vị trí chuột qua pan/zoom hiện tại. Nếu khung node mới đụng vùng đệm của node khác, nó được dịch sang vị trí trống gần nhất. Khay module/template tiếp tục hoạt động như trước.
- Kéo từ **cổng đầu ra** và thả trên nền trống để mở danh sách đích tương thích. Các đầu vào A/B được liệt kê riêng, giữ tên A/B ở cả VI/EN. Chỉ khi chọn mới thêm instance và dây trong cùng thao tác, kiểm lại bằng `validConnection` hiện có. Nguồn text không có định danh file không gợi ý Phiên bản. Nguồn chưa sẵn sàng vẫn có thể nối theo kiểu cổng để cấu hình tiếp, nhưng tóm tắt cảnh báo và runtime giữ quy tắc chặn cũ. Hủy menu, kéo từ đầu vào, thả lên cổng sai kiểu hoặc hủy đổi đầu dây cũ không tạo node mới. Đổi workspace/khôi phục board/pan đóng menu đang chờ.
- Tóm tắt nằm ngay dưới cổng của node: file đã lưu và thư mục, bản đang soạn, revision đã ghim, vùng chọn, kết quả so sánh hoặc record cấu hình/tình huống đã lưu. Có cảnh báo nguồn chưa sẵn sàng, file mất hoặc metadata chưa nạp; form cấu hình đang sửa không được trình bày như bản đã lưu. Bấm nguồn đang nối để đi tới/mở lại đúng instance cung cấp nó. Phần này chỉ đọc metadata và đầu ra runtime hiện có, không tạo nguồn hay gọi API/provider riêng. Nó mô tả tham chiếu, không thay thao tác đọc/đối chiếu file thực tế hoặc trace M4.
- Vùng đệm **24 px theo tọa độ canvas** dùng kích thước thực của node, bỏ qua node đã đóng hoặc đang gắn cạnh. Khi chọn từ khung/tiêu đề, mở/tập trung node, thả kéo hoặc kết thúc resize, node đang thao tác tìm vị trí trống gần nhất; các node khác giữ nguyên vị trí. Kích thước thay đổi do mở rộng panel cũng được xét lại. Không dịch khung trong lúc bấm nút/nhập liệu hoặc đang giữ tay nắm resize; node sau khi né được đưa vào vùng nhìn. Vị trí mới nằm trong graph v2 và được giữ bằng **Lưu canvas**. Khôi phục board không tự sắp xếp lại bố trí đã lưu.

Các thay đổi chính: `StudioCanvas.tsx`, `NodeSources.tsx`, `studio-session.ts`, `graph.ts`, `graph.css`. Không thêm dependency, nâng schema SQLite, đổi định dạng graph/manifest/draft/recovery, thay controller/writer hay tuyến provider. Kiểm thử mới nằm trong `tests/first-package.test.ts`, `first-package-ui.test.ts`, `first-package-desktop.test.ts`, đã thêm vào script test hiện có. Chưa kiểm thao tác cảm ứng hoặc hồ sơ/model thật.

Tạo Soạn/So sánh/Kiểm tra/Phiên bản từ menu nhanh kích hoạt cùng ngữ cảnh công cụ như khi thêm từ khay. Bài kéo/resize tự do trong `tests/remake-graph-ui.test.ts` được chỉnh sang hướng có khoảng trống và đợi focus hoàn tất: hướng kéo cũ đi vào node B và panel delta nên bị vùng đệm mới chặn. Bài impact riêng vẫn cố tình kéo node vào nhau, kiểm chỉ node đang thao tác dịch chuyển và giữ bố trí qua reload.

Kiểm chứng cuối ngày 2027-01-01: **133/133 backend, 33/33 trình duyệt và 16/16 Electron đạt, không skip**, cùng TypeScript, build web/backend, desktop compile và launcher. Bao phủ vị trí theo con trỏ sau pan/zoom ở thu phóng 90%/150%, menu sát mép màn hình, tìm kiếm/bàn phím/hủy, Space trong editor, phân biệt A/B tiếng Anh, template hiện có, sai kiểu cổng, hủy đổi dây giữ ID, nguồn live/file/revision, record đang sửa, mở lại node nguồn đã đóng, đổi workspace khi có menu, graph/nguồn/draft qua Local Storage clear và restart Electron thật. Bộ hồi quy tiếp tục giữ M1–M4, writer/draft/recovery, version/core, changelog/evidence, prompt/behavior, export/plugin, regex, cập nhật và Workspace. Log cuối: `.cache/first-package-backend.log`, `.cache/first-package-final-ui.log`, `.cache/first-package-final-desktop.log`, `.cache/first-package-lint.log`, `.cache/first-package-launcher.log`. Ảnh fixture: `.cache/first-package-board.png`, `.cache/first-package-impact.png`. Không dùng hồ sơ thật hoặc gọi model thật.


## Simple/Advanced · kế hoạch tích hợp đã chốt

Người dùng duyệt ba checkpoint triển khai tuần tự, kiểm thử và commit local từng mốc; chưa push/tag/release. Simple lấy luồng giao diện gốc tại `9702aa8` làm nền `0.5.0`; canvas tại `3ef5f4c` là nền Advanced `0.1.0-alpha.1`. Gói tích hợp sau checkpoint 3 là `0.1.0-alpha.2`. Checkout `../Prompt-Manager` và hồ sơ legacy không được sửa hay tự động nhập.

1. Khôi phục Simple trên workspace/session/writer hiện tại; đối chiếu các luồng gốc.
2. Chuyển giao diện, nhớ ngữ cảnh riêng, giữ trạng thái khi chuyển và chuyển nguồn rõ ràng giữa hai bên.
3. Kiểm chứng tác vụ đang chạy, bản nháp/form chưa lưu, phản hồi muộn, xung đột, khởi động lại, VI/EN và nhận diện version/kênh cập nhật.

### Checkpoint 1 · khôi phục Simple

- `SimpleShell` phục hồi điều hướng, các khu tài liệu và bố cục của bản gốc; `DocumentWorkspace` dùng lại các panel hiện hành với bố cục Soạn/So sánh/Phiên bản/Nhật ký/Kiểm tra/Thư viện/Cài đặt. Không sao chép controller hay backend cũ.
- Trường cài đặt `workbench` chọn `simple` hoặc `advanced`, độc lập với cờ `adv` hiện có. Checkpoint 1 giữ mặc định Advanced để chưa thay cách khởi động trước checkpoint 2; Simple được kiểm thử bằng cài đặt khởi tạo.
- Mở/tạo file trong Simple không tự tạo reader/module; dùng một writer và cùng kho buffer với các module. Bộ lưu, recovery, revision và kiểm tra xung đột giữ nguyên.
- Package/lock ghi nhận nền Advanced `0.1.0-alpha.1`; chưa tạo tag hoặc phát hành.

Kiểm chứng checkpoint 1: TypeScript và build đạt; 133/133 backend đạt; 10 ca trình duyệt liên quan đến Simple, phiên/controller, writer, canvas và VI/EN đã đạt. Ca controller phát hiện điều kiện tải provider bị thu hẹp đã được sửa và chạy lại cùng Simple, 2/2 đạt. Đã xem ảnh Simple thực tế. Chưa kiểm chứng chuyển giao diện hoặc restart Electron cho Simple; thuộc checkpoint 2/3.


### Checkpoint 2 · chuyển giao diện và chuyển nguồn

- Bộ chọn Simple/Advanced và VI/EN luôn ở thanh đầu. `adv` giữ ý nghĩa hiển thị thông số, đổi nhãn thành **Hiện chi tiết**; không quyết định giao diện. Cài đặt khởi động gồm Dùng lần trước / Simple / Advanced. Hồ sơ mới vào Simple; hồ sơ canvas cũ giữ Advanced, và hồ sơ chưa có lựa chọn nhưng có board đã lưu được nhận diện là Advanced.
- Hai bố cục dùng host/portal hiện có để cất và gắn lại DOM; không tạo lại controller, editor hay form khi đổi giao diện. Tab và danh sách file được nhớ riêng qua các trường bổ sung trong `pm-settings`. Hai khóa `pm-simple-document`/`pm-canvas-document` giữ tài liệu gần nhất theo workspace, vẫn đọc danh sách `pm-recent` cũ để tương thích. Không đổi schema SQLite, graph, revision hoặc draft.
- Switch chỉ quay lại ngữ cảnh của bên đó. **Mở trong Advanced** chuyển tài liệu/cặp A/B đầy đủ, tái sử dụng module tương ứng nếu phù hợp; không nối lại dây hoặc thay nguồn của module khác. **Mở trong Simple** nhận đúng nguồn/cặp của node, giữ revision ghim; nguồn dán/revision mở ở khung So sánh. Nếu thay một cặp đã có nội dung, hỏi xác nhận trước. Nguồn file hiện hành dùng cùng buffer/writer. Không sao chép kết quả hay tạo bằng chứng thực thi.
- Duyệt file bình thường trong Advanced tiếp tục dùng reader duyệt file, đọc lại từ đĩa và giữ draft. Đường chuyển nguồn tường minh mới có thể tạo thêm module. Tác vụ tải file đã bắt đầu không tự đổi giao diện nếu người dùng đã rời Advanced. Canvas không tự fit hoặc chạy impact zone trong khi được cất khỏi DOM.
- Bộ trợ giúp kiểm thử cũ chuyển sang Advanced trước khi thao tác drawer; fixture canvas đặt lựa chọn tường minh. Kiểm tra checkbox bộ lọc chỉ đếm ô chọn nguồn, tách khỏi checkbox Hiện chi tiết mới. Các kiểm tra dữ liệu/lưu/so sánh cũ được giữ.

Kiểm chứng checkpoint 2: TypeScript/build đạt; 134/134 backend, 36/36 trình duyệt và 2/2 Electron liên quan đạt. Log cuối: `.cache/workbench-cp2-backend-final.log`, `.cache/workbench-cp2-verified-ui.log`, `.cache/workbench-cp2-verified-desktop.log`. Lượt kiểm thử đã phát hiện và sửa hồi quy tái sử dụng reader/nhớ tài liệu qua restart; các fixture canvas được điều chỉnh tường minh khi mặc định mới là Simple. Chưa đổi gói tích hợp lên alpha.2, chưa push/tag/release.


### Checkpoint 3 · vòng đời phiên, restart và nhận diện alpha.2

- Gói tích hợp và lockfile là `0.1.0-alpha.2`. Simple giữ nền `0.5.0`; Advanced trước tích hợp là nền `0.1.0-alpha.1`. Mục Cập nhật hiển thị cả gói đang chạy và hai nền; số nền không phải hai kênh cập nhật độc lập.
- Giữ guard `name === promptmanager` trong bộ cập nhật: không dò, so sánh hay áp dụng release/upstream legacy. Kênh tích hợp chưa cấu hình; không mở bộ so sánh version số cũ cho prerelease. Test kiểm metadata thật khớp lockfile và không gọi fetch khi kiểm/áp dụng cập nhật của bản tích hợp.
- Kiểm thử giữ POST so sánh/gọi model/lưu file ở trạng thái chờ rồi đổi giao diện. Kết quả về đúng owner; nguồn đổi làm kết quả cũ vô hiệu; lỗi lưu không ghi đè file và bản nháp còn nguyên. HTTP provider là fixture cục bộ, không gọi model thật.
- Một lỗi được tái hiện và sửa: Simple save đang chờ trả lỗi sau khi chuyển Advanced thì ô lỗi dùng chung xuất hiện nhầm ở Advanced. Lỗi/thông báo nay được giữ theo giao diện khởi phát; cảnh báo writer chung vẫn hiện ở cả hai vì buffer dùng chung. Không đổi kho dữ liệu.
- Kiểm cả vị trí cuộn/vùng chọn, revision ghim khi chuyển nguồn, lựa chọn khởi động, profile mới có board nhưng chưa có Local Storage, VI/EN và giới hạn thanh điều khiển ở cửa sổ nhỏ.
- Restart Electron thật dùng profile fixture: Simple giữ tài liệu A/bản nháp A, Advanced giữ tài liệu B/bản nháp B và form từ canvas đã lưu, ngôn ngữ và version; file gốc không đổi. Các kết quả chỉ trong RAM không được mô tả là kết quả thực thi bền vững; không tự chạy lại tác vụ sau restart.

Rà soát owner Cài đặt phát hiện hai bản form giữ state AI khác nhau khi đổi giao diện. Đã dùng một host Cài đặt chung; ca hồi quy kiểm cùng phần tử model/key khi chuyển, lưu ở Advanced rồi đọc lại ở Simple và xác nhận API không trả key. Thuật ngữ hướng dẫn và cảnh báo giới hạn agent được đổi từ chế độ Nâng cao cũ sang Hiện chi tiết để không nhầm với workbench Advanced.

Kiểm chứng checkpoint 3 cuối: **135/135 backend, 41/41 trình duyệt, 17/17 Electron đạt, không skip**; TypeScript, build web/backend/desktop và `node desktop/launch.mjs --check` đạt. Sau khi đồng bộ thuật ngữ hướng dẫn/cảnh báo, launcher build lại và 7 ca trình duyệt liên quan cùng ca restart Electron tích hợp đạt lại. Log: `.cache/workbench-alpha2-backend.log`, `.cache/workbench-alpha2-final-ui.log`, `.cache/workbench-alpha2-final-desktop.log`, `.cache/workbench-alpha2-lint.log`, `.cache/workbench-alpha2-launcher.log`, `.cache/workbench-alpha2-post-launch-ui.log`, `.cache/workbench-alpha2-post-launch-desktop.log`. Ảnh fixture: `.cache/workbench-alpha2-electron.png`.

Đã xác nhận checkout legacy vẫn sạch tại `9702aa89178ea84123abb4a2238970b6dff9b7a7`, package `0.5.0`. Không mở hồ sơ thật để kiểm thử, không tự nhập dữ liệu legacy, không đổi schema SQLite/dependency và không push/tag/release. Kiểm thử model dùng fixture HTTP/CLI cục bộ; chưa kiểm chứng provider thật hoặc gói EXE. Trạng thái RAM chỉ được giữ qua chuyển giao diện trong cùng tiến trình; khả năng khôi phục restart đã kiểm cho draft tài liệu, lựa chọn giao diện/ngôn ngữ và dữ liệu Advanced trong canvas đã lưu, không phải tự tiếp tục một lệnh model đang chạy.


### Kiểm toán trước push · tạo board và khôi phục alpha.2

Phạm vi được yêu cầu: kiểm toán bản tích hợp `0.1.0-alpha.2`, tập trung Simple/Advanced, dữ liệu và restart; bổ sung **Tạo board mới** để không buộc chọn thư mục đã có. Giữ version vì đây vẫn là bản alpha.2 local chưa phát hành; không đổi nền Simple `0.5.0` hoặc Advanced `0.1.0-alpha.1`.

Các lỗi đã tái hiện bằng fixture trước khi sửa:

- Phản hồi canvas A về khi đang ở B được đánh dấu đã tải nhưng chưa khôi phục. Quay lại A chỉ đọc `liveCanvas`, bỏ qua snapshot đã tải và tiếp tục hiện graph B; lưu tiếp có thể ghi nhầm B vào A. Việc khôi phục giờ đọc cả snapshot đã tải, còn cất graph chỉ khi owner trùng board đang rời. Ca bổ sung chuyển Simple/Advanced trong lúc hydrate tham chiếu tài liệu kiểm tra cả đường khôi phục chậm của cache.
- Chọn board đích lỗi đọc drafts làm đóng khung Soạn cũ; backend đã đổi active từ bước scan nên lệch với frontend. Nay scan không kích hoạt, đọc drafts thành công rồi mới gọi bước activate; chỉ sau đó đóng khung cũ và đổi active. Đăng ký thư mục dùng cùng đường chuyển an toàn. Chuyển nguồn về Simple dừng khi đổi board thất bại.
- Trên profile mới, tạo board đầu tiên từ Simple kích hoạt nhận diện canvas cũ và tự nhảy Advanced. Thao tác tạo mới giờ xác nhận giao diện đang dùng, kết thúc nhận diện ban đầu và mở Soạn ở đúng giao diện.

Luồng tạo mới dùng một hộp thoại chung trên thanh đầu của cả hai giao diện, có tên, hủy và lỗi VI/EN. API tạo thư mục riêng `boards/<tên>-<uuid>` cạnh thư mục metadata workspace, đăng ký workspace và lưu canvas ban đầu trong một transaction SQLite hiện có; lỗi transaction rollback bản ghi và dọn đúng thư mục rỗng vừa tạo. Không đổi schema SQLite 5, định dạng graph 2, dependency hay cấu trúc profile legacy. Folder board từ chối junction/symlink. Board đang làm và bản nháp được giữ khi hủy/lỗi; board đầu tiên nhận và lưu canvas chưa gắn workspace, các board sau bắt đầu trống. Tiếp tục dùng **Lưu canvas** cho thay đổi sau đó; không bổ sung autosave kết quả hoặc tự chạy lại model.

Kiểm chứng cuối đợt kiểm toán: **138/138 backend, 46/46 trình duyệt, 18/18 Electron đạt, không skip**. TypeScript (`npm run lint`), build web/backend và compile desktop đạt. Lượt Electron mới tạo board ngay từ profile trống, xác nhận giữ Simple, tạo thêm board từ Advanced, đóng toàn bộ ứng dụng rồi mở lại; từng board khôi phục đúng nguồn đã lưu và draft riêng, file gốc giữ nguyên byte. Ca backend kiểm mở lại SQLite, tên trùng, tên không hợp lệ, rollback lỗi ghi và junction. Các ca trình duyệt giữ phản hồi studio/tài liệu để kiểm thứ tự khôi phục, cùng hủy/lỗi tạo mới, chuyển giao diện, VI/EN và canvas chưa gắn board. Log local: `.cache/board-audit-backend.log`, `.cache/board-audit-final-ui.log`, `.cache/board-audit-final-desktop.log`, `.cache/board-audit-lint.log`, `.cache/board-audit-build.log`, `.cache/board-audit-desktop-build.log`; ảnh fixture `.cache/board-audit-electron.png`.

Giới hạn kiểm chứng: dùng hồ sơ/thư mục tạm và provider fixture; chưa kiểm model thật, gói EXE hoặc hồ sơ cá nhân của người dùng. Canvas thay đổi sau lần lưu vẫn cần **Lưu canvas**; kết quả chỉ trong RAM và tác vụ model đang chạy không tự tiếp tục sau restart. Checkout legacy được kiểm lại sạch tại `9702aa89178ea84123abb4a2238970b6dff9b7a7`. Chỉ commit local; chưa push/tag/release.

### Chuẩn bị phát hành OSS · Prompt Manager v0.5/0.1.0-alpha.2

Đã làm mới remote và kiểm tra 17 commit local từ nền `9702aa89178ea84123abb4a2238970b6dff9b7a7` đến `adc8efb197c5004bdee8f46f751ea588d34ed70c`: author/committer đúng `lead21pc`, chữ ký SSH đều hợp lệ. Remote `main` ở `1364af61e703725fa91e2ea9c1a70a5089661f53` có cùng tree với nền này; không tự merge hoặc viết lại lịch sử. Phạm vi tích hợp giữ các checkpoint đã kiểm chứng cùng sửa lỗi board, chuyển giao diện và khôi phục; không thêm tính năng runtime trong bước chuẩn bị phát hành.

README được viết lại cho bản OSS: phân biệt tên phát hành và số gói, cài từ tag cụ thể, Simple/Advanced, tạo board, lưu canvas, dữ liệu và khóa API, giới hạn và MIT License. Có hướng dẫn đóng góp riêng và hai ảnh chụp UI thật bằng văn bản mẫu, không dùng hồ sơ cá nhân hoặc gọi model. Hướng dẫn phát triển được sửa để clone đúng tag tích hợp. Kiểm tra liên kết file cục bộ đạt; quét các mẫu token phổ biến trên diff bổ sung không phát hiện kết quả khớp, nhưng không thay thế kiểm toán bảo mật chuyên biệt.

Chạy lại local: TypeScript, 138/138 backend, build web/backend và compile desktop đạt. Các lượt 46/46 trình duyệt và 18/18 Electron trong đợt kiểm toán trước áp dụng cho cùng mã runtime; ảnh README được chụp lại qua thao tác Simple/Advanced thực tế. PR vào `main` sẽ chạy toàn bộ CI Windows trước khi phát hành. Tên PR/release là **Prompt Manager v0.5/0.1.0-alpha.2**; tag dự kiến `v0.1.0-alpha.2` trỏ đúng commit đầu nhánh đã qua kiểm chứng; phát hành dạng pre-release từ mã nguồn, không đánh dấu bản ổn định mới nhất, không tự merge PR. Tham chiếu GitHub sau xuất bản là nguồn xác nhận trạng thái PR, CI, tag và release; đoạn này ghi nhận công việc chuẩn bị.

CI trước phát hành phát hiện trace trả `unreadable` cho file hợp lệ trên runner Windows/Node 22.13.0. Chẩn đoán đo trực tiếp thấy `stat(path).dev = 0` trong khi `fstat(handle).dev = 1888613853`, còn inode, kích thước và thời gian khớp nhau. So sánh danh tính giữa hai API này gây báo lỗi giả. Đã sửa bằng cách mở lại đường dẫn và so sánh hai handle cùng dùng `fstat`, giữ kiểm tra inode/device, kích thước, thời gian và đóng cả handle trên mọi nhánh. Hai ca hồi quy tái hiện path-stat thiếu device ID và thay đường dẫn trong lúc đọc; ca thiếu device ID thất bại trước sửa và đạt sau sửa. Thông tin chẩn đoán tạm trong test đã gỡ, không đổi dependency, schema hoặc yêu cầu Node.

Kiểm chứng bản sửa: TypeScript/build đạt; **140/140 backend** đạt cả Node **22.13.0** chính thức và Node **26.7.0** local. Runtime Node 22 được tải riêng vào `.cache`, đối chiếu checksum từ Node.js, không thay cài đặt toàn máy hoặc lockfile. CI của PR phải chạy lại trên commit sửa này trước khi gắn tag/release. Tên/version phát hành giữ nguyên vì tag alpha.2 chưa được tạo.
