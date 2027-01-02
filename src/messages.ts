export type Lang = 'vi' | 'en';

/**
 * Messages the local server can send, in both languages. The server keeps one wording; the window translates when it shows
 * the message, so a language switch also changes an error that is already on screen. {} stands for a value.
 * tests/messages.test.ts fails when the server gains a message that is missing here.
 */
const TABLE: [vi: string, en: string][] = [
  ['Tên board', 'Board name'],
  ['Tên board không hợp lệ.', 'The board name is invalid.'],
  ['Thư mục board không hợp lệ.', 'The boards folder is invalid.'],
  ['Dữ liệu liên kết cài đặt không hợp lệ; không ghi đè.', 'Installation data is invalid; refusing to overwrite it.'],
  [
    'Dữ liệu liên kết cài đặt hỏng; giữ nguyên dữ liệu, không reset.',
    'Installation data is damaged; nothing was reset.',
  ],
  ['Snapshot phiên bản không khớp hash.', 'The version snapshot does not match its hash.'],
  ['Liên kết không tồn tại trong workspace.', 'The installation does not exist in this workspace.'],
  [
    'Phiên bản còn liên kết cài đặt hoặc trace; hãy chuyển sang trạng thái lưu trữ để giữ lịch sử đối chiếu.',
    'This version has installations or traces; archive it to keep the check history.',
  ],
  ['Cổng không tương thích hoặc tạo vòng nối.', 'The ports are incompatible or would create a cycle.'],
  ['Đang ghi module này; hãy đợi.', 'This module is being saved; please wait.'],
  // Prepared trial manifests and canvas persistence
  ['Dữ liệu phiên thử hỏng; giữ nguyên dữ liệu, không reset.', 'Trial data is damaged; nothing was reset.'],
  [
    'Không tìm thấy cấu hình, tình huống hoặc manifest này trong workspace này.',
    'This configuration, scenario or manifest is not in this workspace.',
  ],
  ['Metadata phiên thử hỏng; không ghi đè.', 'Trial metadata is damaged; refusing to overwrite it.'],
  ['Manifest phiên thử hỏng; không reset.', 'The trial manifest is damaged; nothing was reset.'],
  // Runs of a prepared manifest from the canvas (M5)
  ['Yêu cầu chạy phiên thử không hợp lệ.', 'The trial run request is invalid.'],
  ['Thiếu manifest.', 'No manifest was given.'],
  ['Số lần chạy phải từ 1 đến {}.', 'The number of attempts must be from 1 to {}.'],
  [
    'Chỉ chạy được cấu hình AGENTS.md qua CLI hoặc API; tuyến trình duyệt chưa có.',
    'Only AGENTS.md configurations run, through a CLI or an API; browser routes are not available yet.',
  ],
  [
    'Tuyến CLI chỉ chạy bằng claude-cli, codex-cli hoặc agy-cli. Chọn lại provider trong cấu hình.',
    'The CLI route runs only with claude-cli, codex-cli or agy-cli. Choose another provider in the configuration.',
  ],
  ['Không tìm thấy công cụ {} trên máy này.', 'The tool {} was not found on this computer.'],
  [
    'Provider {} không có trong Cài đặt AI. Chọn lại provider trong cấu hình.',
    'Provider {} is not in AI settings. Choose another provider in the configuration.',
  ],
  ['Provider {} đang tắt trong Cài đặt AI.', 'Provider {} is turned off in AI settings.'],
  ['Provider {} chưa có API key.', 'Provider {} has no API key.'],
  ['Manifest của lần chạy không khớp; không chạy tiếp.', 'The manifest of this run does not match; the run stops.'],
  ['Manifest không tồn tại trong workspace này.', 'The manifest does not exist in this workspace.'],
  [
    'Mục này đã đổi ở phiên khác. Bản đang sửa được giữ nguyên; hãy tải lại trước khi ghi.',
    'This record changed in another session. Your edits are kept; reload before saving.',
  ],
  [
    'Nguồn A/B đã đổi. Phân giải lại rồi xác nhận trước khi lưu manifest.',
    'Sources A/B changed. Compare again and confirm before saving the manifest.',
  ],
  ['Canvas hỏng; không ghi đè.', 'The canvas is damaged; refusing to overwrite it.'],
  [
    'Canvas đã đổi ở phiên khác. Bố cục đang mở được giữ nguyên; tải lại trước khi lưu.',
    'The canvas changed in another session. Your current layout is kept; reload before saving.',
  ],
  ['{} trống hoặc không hợp lệ.', '{} is empty or invalid.'],
  ['Cần xác nhận đầu vào đầy đủ trước khi lưu manifest.', 'Confirm the complete inputs before saving the manifest.'],
  ['Tuyến thử không phù hợp loại tài liệu.', 'The trial route does not match the document kind.'],
  ['Phiên bản canvas không hỗ trợ; không ghi đè.', 'This canvas version is unsupported; refusing to overwrite it.'],
  ['Node canvas bị trùng.', 'Canvas nodes have duplicate IDs.'],
  ['Node đang mở thiếu vị trí.', 'An open node has no saved position.'],
  ['Revision canvas hỏng.', 'The canvas revision is damaged.'],
  ['Metadata manifest hỏng.', 'The manifest metadata is damaged.'],
  ['Hash manifest hỏng.', 'The manifest hash is damaged.'],
  [
    'Cấu hình hoặc tình huống đã đổi. Tải lại trước khi xác nhận.',
    'The configuration or scenario changed. Reload before confirming.',
  ],
  [
    'Một số nguồn đã mất hoặc không đọc được. Giữ tham chiếu đã lưu; không thay bằng nguồn khác.',
    'Some sources are missing or unreadable. Saved references are kept; no other sources were substituted.',
  ],
  ['Đã lưu cấu hình.', 'Configuration saved.'],
  ['Đã lưu tình huống.', 'Scenario saved.'],
  ['Đã lưu canvas và nguồn A/B.', 'Canvas and sources A/B saved.'],
  ['Đã lưu manifest bất biến. Chưa thực thi.', 'Immutable manifest saved. Not executed.'],
  [
    'Lưu cấu hình và tình huống trước khi xác nhận phiên thử.',
    'Save the configuration and scenario before confirming the trial.',
  ],
  ['Chọn cấu hình và tình huống đã lưu.', 'Choose a saved configuration and scenario.'],
  ['Dữ liệu phiên thử', 'Trial data'],
  ['Revision phiên thử', 'Trial revision'],
  ['Lựa chọn phiên thử', 'Trial choice'],
  ['Tọa độ canvas', 'Canvas coordinate'],
  ['Node canvas', 'Canvas node'],
  ['Nền tảng đích', 'Target platform'],
  ['Ý nghĩa bằng chứng trong manifest', 'Manifest evidence meaning'],
  ['Danh sách node', 'Node list'],
  ['Danh sách nguồn', 'Source list'],
  ['Workspace mẫu', 'Sample workspace'],
  ['Vùng đích', 'Target field'],
  ['Tên cấu hình', 'Configuration name'],
  ['Tên tình huống', 'Scenario name'],
  ['Nhiệm vụ / đầu vào', 'Task / input'],
  ['Tiêu chí đánh giá', 'Evaluation criteria'],
  ['Tên phiên thử', 'Trial name'],
  ['Tên manifest', 'Manifest name'],
  ['Nội dung manifest', 'Manifest content'],
  ['Đường dẫn nguồn', 'Source path'],
  ['Nguồn dán', 'Pasted source'],
  ['Cấu hình ID', 'Configuration ID'],
  ['Tình huống ID', 'Scenario ID'],
  ['Không kết nối được với phần xử lý của app. Hãy đóng và mở lại app.', 'Failed to fetch'],
  // Workspace and files
  ['Không cho phép origin này.', 'This origin is not allowed.'],
  [
    'Không mở được SQLite/metadata; không reset dữ liệu. {}',
    'Could not open the SQLite database or metadata; nothing was reset. {}',
  ],
  [
    'Thao tác workspace thất bại; dữ liệu chưa được xác nhận.',
    'The folder operation failed; the data was not confirmed.',
  ],
  [
    'Không hỗ trợ encoding này; chỉ mở/lưu UTF-8. File gốc không bị thay đổi.',
    'This encoding is not supported; only UTF-8 can be opened and saved. The original file was not changed.',
  ],
  [
    'Schema mới hơn phiên bản ứng dụng; từ chối ghi.',
    'The database was written by a newer version of the app; refusing to write.',
  ],
  ['Workspace không tồn tại.', 'This folder is not registered.'],
  ['Cần đường dẫn thư mục tuyệt đối.', 'An absolute folder path is required.'],
  ['Workspace phải là thư mục.', 'The path must be a folder.'],
  ['Không chọn thư mục metadata làm workspace.', 'The app’s own data folder cannot be used here.'],
  ['Đường dẫn không hợp lệ.', 'The path is not valid.'],
  [
    'Đường dẫn nằm ngoài workspace hoặc thuộc metadata.',
    'The path is outside the folder or inside the app’s own data.',
  ],
  ['Workspace root đã bị thay thế.', 'The folder was replaced by another one.'],
  ['Không mở symlink/junction.', 'Symbolic links and junctions are not opened.'],
  ['Đường dẫn không phải file.', 'The path is not a file.'],
  ['Tài liệu không tồn tại.', 'The document does not exist.'],
  ['Snapshot hỏng; từ chối ghi nhận revision.', 'The snapshot is damaged; the revision was not recorded.'],
  ['Thiếu nội dung hoặc hash gốc.', 'The content or the original hash is missing.'],
  ['Không tìm thấy bản khôi phục.', 'The recovery copy was not found.'],
  ['Bản nháp đã thay đổi; hãy mở lại trước khi khôi phục.', 'The draft changed; reopen it before restoring a copy.'],
  [
    'Thư mục mẫu đã thay đổi hoặc lần chạy cũ chưa có dấu vân tay; hãy tạo lần chạy mới.',
    'The sample folder changed or this old run has no fingerprint; start a new run.',
  ],
  [
    'Lần chạy hành vi không khớp nguồn của mục changelog.',
    'The behavior run does not match the sources of the changelog entry.',
  ],
  ['Run ID không hợp lệ.', 'The run ID is not valid.'],
  [
    'Phép soát regex mất quá nhiều thời gian và đã dừng. Hãy viết regex đơn giản hơn.',
    'The regex check took too long and was stopped. Use a simpler expression.',
  ],
  [
    'File đã thay đổi bên ngoài. Draft được giữ; hãy mở lại file để đối chiếu trước khi lưu.',
    'The file was changed outside the app. Your draft is kept; reopen the file and compare before saving.',
  ],
  [
    'File có line ending hỗn hợp; từ chối chuyển đổi âm thầm. Draft được giữ.',
    'The file mixes line endings; it will not be converted silently. Your draft is kept.',
  ],
  ['File thay đổi trong khi lưu; draft được giữ.', 'The file changed while saving; your draft is kept.'],
  [
    'File đã ghi nhưng metadata chưa được xác nhận. Draft được giữ; scan/mở lại để phục hồi revision.',
    'The file was written but its history was not confirmed. Your draft is kept; rescan or reopen to recover the revision.',
  ],
  ['Revision không tồn tại.', 'The revision does not exist.'],
  ['Snapshot reference không hợp lệ.', 'The snapshot reference is not valid.'],
  ['Snapshot hỏng.', 'The snapshot is damaged.'],
  ['Nguồn so sánh không hợp lệ.', 'The comparison source is not valid.'],
  // Model operations
  [
    'Nguồn hoặc vùng chọn đã cũ; hãy chọn và chạy lại.',
    'The source or selection is out of date; select again and rerun.',
  ],
  ['Thao tác hoặc phiên bản hợp đồng không hợp lệ.', 'The operation or contract version is not valid.'],
  ['Cần một hoặc hai vùng chọn, hoặc vùng thay đổi.', 'One or two selections, or a changed region, are required.'],
  ['Thiếu workspace, provider hoặc model.', 'The folder, provider or model is missing.'],
  [
    'Yêu cầu bổ sung vượt giới hạn 4000 ký tự hoặc không hợp lệ.',
    'The extra request is over 4,000 characters or not valid.',
  ],
  ['Tùy chọn toàn tài liệu không hợp lệ.', 'The whole-document option is not valid.'],
  ['Nguồn không thuộc workspace đã chọn.', 'The source does not belong to the selected folder.'],
  [
    'Parity cần vùng A (bản đầy đủ) và vùng B (bản cần đối chiếu).',
    'Parity needs selection A (the full version) and selection B (the version to check).',
  ],
  ['Phạm vi vùng chọn không hợp lệ (UTF-16).', 'The selection range is not valid (UTF-16).'],
  ['Cần chọn vùng thay đổi hợp lệ.', 'Choose a valid changed region.'],
  ['Vùng thay đổi không tồn tại.', 'The changed region does not exist.'],
  ['Ngưỡng ghép câu không hợp lệ.', 'The pairing threshold is not valid.'],
  ['Danh sách câu đã ghép không hợp lệ.', 'The list of joined sentences is not valid.'],
  ['Bộ câu hỏi riêng không hợp lệ.', 'The set of your own checks is not valid.'],
  ['Đang cập nhật; hãy đợi.', 'An update is running; please wait.'],
  ['Improve cần vùng chọn A để xác định văn bản thay thế.', 'Improve needs selection A to know which text to replace.'],
  [
    'Yêu cầu quá lớn (48000 ký tự); dùng Kiểm từng phần, hoặc chọn vùng nhỏ hơn.',
    'The request is too large (48,000 characters); use Check part by part, or select a smaller passage.',
  ],
  ['Kết quả vượt giới hạn 64000 ký tự.', 'The result is over 64,000 characters.'],
  ['Kết quả JSON không hợp lệ.', 'The result is not valid JSON.'],
  ['Cấu trúc kết quả không hợp lệ.', 'The result does not have the expected structure.'],
  [
    'Model dừng vì hết giới hạn token đầu ra; kết quả chưa đủ. Hãy chọn vùng nhỏ hơn.',
    'The model stopped at its output token limit; the result is incomplete. Select less text.',
  ],
  // Changelog
  ['Ngày đề xuất không hợp lệ.', 'The proposed date is not valid.'],
  ['Trạng thái kiểm chứng hành vi không hợp lệ.', 'The behaviour verification status is not valid.'],
  [
    'Ghi chú kiểm chứng hành vi (môi trường, cách thử, kết quả) không hợp lệ.',
    'The behaviour note is not valid: give the environment, the method and the result.',
  ],
  ['Không tìm thấy snapshot của nguồn.', 'The snapshot of the source was not found.'],
  ['Nguồn không thuộc workspace.', 'The source does not belong to this folder.'],
  ['So sánh đã cũ; hãy so sánh lại trước khi ghi.', 'The comparison is out of date; compare again before recording.'],
  ['Không có thay đổi để ghi.', 'There is no change to record.'],
  ['Change không tồn tại trong workspace.', 'The change does not exist in this folder.'],
  ['Snapshot không khớp nguồn đã ghi.', 'The snapshot does not match the recorded source.'],
  [
    'Evidence unavailable · Không đọc được snapshot gốc; không thay thế nguồn.',
    'Evidence unavailable · The original snapshot could not be read; no other source was used instead.',
  ],
  ['Cần 1–50 Change ID khác nhau.', '1–50 different change IDs are required.'],
  ['Evidence unavailable; không thể dùng làm căn cứ mới.', 'Evidence unavailable; it cannot support a new entry.'],
  ['Entry không tồn tại trong workspace.', 'The entry does not exist in this folder.'],
  ['Trường chỉnh sửa không hợp lệ.', 'The edited field is not valid.'],
  [
    'Chỉ mở lại Entry accepted bằng thao tác riêng.',
    'Only an accepted entry can be reopened, and only as a separate step.',
  ],
  ['Entry đã khóa; cần mở lại rõ ràng trước khi sửa.', 'The entry is locked; reopen it before editing.'],
  ['Chuyển trạng thái không hợp lệ.', 'This status change is not allowed.'],
  ['Accepted Entry cần evidence có thể kiểm chứng.', 'An accepted entry needs evidence that can be checked.'],
  ['Chỉ gắn evidence khi Entry còn proposed.', 'Evidence can only be attached while the entry is proposed.'],
  ['Yêu cầu bổ sung quá dài hoặc không hợp lệ.', 'The extra request is too long or not valid.'],
  [
    'Evidence quá lớn (48000 ký tự); chọn ít Change hơn.',
    'The evidence is too large (48,000 characters); select fewer changes.',
  ],
  ['Kết quả quá dài.', 'The result is too long.'],
  ['Cấu trúc đề xuất không hợp lệ.', 'The proposal does not have the expected structure.'],
  ['Nội dung không hợp lệ.', 'The entry text is empty or too long.'],
  ['Nội dung đề xuất không hợp lệ.', 'The proposed entry text is empty or too long.'],
  ['Căn cứ ngày không hợp lệ.', 'The basis for the date is empty or too long.'],
  ['Độ bất định không hợp lệ.', 'The uncertainty about the date is empty or too long.'],
  // Versions
  [
    'Tên dòng phiên bản cần tối đa 60 ký tự, không có dấu #.',
    'The name of a version line can have at most 60 characters and no # sign.',
  ],
  [
    'Prompt cần một tên để các phiên bản của nó đi cùng nhau.',
    'A prompt needs a name that keeps its versions together.',
  ],
  [
    'Core phải lấy từ một dòng phiên bản khác; bản trước trong cùng dòng là bản cha.',
    'A core has to come from another line; the previous version in the same line is its parent.',
  ],
  [
    'Còn phiên bản lấy core từ bản này: {}. Hãy đổi core của chúng trước.',
    'Other versions took their core from this one: {}. Change their core first.',
  ],
  ['Phiên bản này chưa ghi core lấy từ đâu.', 'This version does not say where its core came from.'],
  // Files
  ['Cần prompt, provider và model để chạy thử.', 'A trial run needs a prompt, a provider and a model.'],
  ['Loại file không hợp lệ.', 'The kind of file is not valid.'],
  ['Tên file không hợp lệ.', 'The file name is not valid.'],
  [
    'Tên file cần đuôi .md, .txt, .mdc, .yaml hoặc .yml.',
    'The file name needs to end in .md, .txt, .mdc, .yaml or .yml.',
  ],
  ['Đã có file cùng tên; không ghi đè.', 'A file with this name already exists; it was not replaced.'],
  ['Tên phiên bản cần 1–100 ký tự trên một dòng.', 'A version name needs 1–100 characters on one line.'],
  ['Phiên bản không tồn tại trong workspace.', 'The version does not exist in this folder.'],
  ['Phiên bản {} đã có trong hồ sơ này.', 'Version {} already exists for this target.'],
  ['Cần 1–500 tài liệu.', '1–500 documents are required.'],
  [
    'Mỗi hồ sơ chỉ có một bản hiện hành; hãy đặt riêng sau khi ghi.',
    'Each target has one current version; set it separately after recording.',
  ],
  ['Tài liệu không thuộc workspace.', 'The document does not belong to this folder.'],
  ['{} đã thay đổi; hãy quét lại rồi ghi phiên bản.', '{} has changed; rescan, then record the version.'],
  ['Ghi chú tối đa 4000 ký tự.', 'A note can have at most 4,000 characters.'],
  ['Bản cha tạo thành vòng lặp lineage.', 'This parent would make the version its own ancestor.'],
  [
    'Còn phiên bản nhận bản này làm cha: {}. Hãy đổi bản cha trước.',
    'Other versions have this one as parent: {}. Change their parent first.',
  ],
  ['Trạng thái không hợp lệ.', 'The status is not valid.'],
  ['Loại phiên bản không hợp lệ.', 'The version kind is not valid.'],
  ['Quan hệ không hợp lệ.', 'The relation is not valid.'],
  ['Hồ sơ triển khai không hợp lệ.', 'The deployment target is not valid.'],
  // Providers
  ['Provider thất bại.', 'The provider failed.'],
  ['Provider {} đang tắt.', 'Provider {} is disabled.'],
  ['Chưa có API key cho {}.', 'API key for {} is not configured.'],
  ['Chưa chọn model cho {}.', 'Model for {} is not configured.'],
  ['Chưa có địa chỉ kết nối cho {}.', 'Base URL for {} is not configured.'],
  ['Provider không trả về văn bản.', 'Provider returned no text response.'],
  ['Provider này không được hỗ trợ.', 'Unsupported provider.'],
  ['Provider {} trả về HTTP {}.', 'Provider {} returned HTTP {}.'],
  ['Provider anthropic từ chối yêu cầu này.', 'Provider anthropic declined this request.'],
  ['Yêu cầu tới provider {} thất bại hoặc quá thời gian.', 'Provider {} request failed or timed out.'],
  [
    'Provider {} từ chối API key (HTTP {}). Hãy kiểm tra key và quyền của nó trong Cài đặt.',
    'Provider {} refused the API key (HTTP {}). Check the key and its permissions in Settings.',
  ],
  [
    'Provider {} không có model {} (HTTP 404). Hãy chọn model khác.',
    'Provider {} does not offer model {} (HTTP 404). Choose another model.',
  ],
  [
    'Provider {} đã chạm giới hạn tốc độ hoặc hạn mức (HTTP 429). Hãy thử lại sau, hoặc xem gói của key.',
    'Provider {} reached a rate or quota limit (HTTP 429). Try again later, or check the plan of the key.',
  ],
  [
    'Provider {} từ chối yêu cầu (HTTP {}). Có thể model hoặc một thiết lập của nó, như mức reasoning, không hợp.',
    'Provider {} refused the request (HTTP {}). The model or one of its settings, such as the reasoning level, may not fit.',
  ],
  [
    'Provider {} đang gặp sự cố phía họ (HTTP {}). Hãy thử lại sau.',
    'Provider {} has a problem on its side (HTTP {}). Try again later.',
  ],
  ['Provider {} không trả lời trong {} giây.', 'Provider {} did not answer within {} seconds.'],
  [
    'Không kết nối được tới provider {}. Hãy kiểm tra mạng và địa chỉ kết nối.',
    'Could not reach provider {}. Check the network and the base URL.',
  ],
  [
    'Công cụ {} đã hết hạn mức của tài khoản bạn. Hãy thử lại sau, hoặc hỏi agent khác.',
    'Command-line tool {} reached the usage limit of your account. Try again later, or ask another agent.',
  ],
  [
    'Công cụ {} không có model {} trên tài khoản của bạn. Hãy chọn model khác.',
    'Command-line tool {} does not offer model {} on your account. Choose another model.',
  ],
  [
    'Công cụ {} không còn phục vụ tài khoản của bạn. Hãy hỏi agent khác.',
    'Command-line tool {} no longer serves your account. Ask another agent.',
  ],
  [
    'Công cụ {} chưa đăng nhập. Hãy chạy nó một lần trong terminal và đăng nhập.',
    'Command-line tool {} is not signed in. Run it once in a terminal and sign in.',
  ],
  ['Không thấy công cụ {} trên máy này.', 'Command-line tool {} was not found on this computer.'],
  ['Tên model cho {} có ký tự không được phép.', 'Model name for {} contains characters that are not allowed.'],
  ['Mức reasoning {} không được phép.', 'Reasoning level {} is not allowed.'],
  ['Mức reasoning không hợp lệ.', 'The reasoning level is not valid.'],
  [
    'Đã dừng công cụ {} vì chạy quá lâu hoặc trả về quá nhiều.',
    'Command-line tool {} was stopped because it took too long or wrote too much.',
  ],
  [
    'Công cụ {} không trả về kết quả dùng được. Hãy chạy nó một lần trong terminal để xem đã cập nhật và đăng nhập chưa.',
    'Command-line tool {} gave no usable answer. Run it once in a terminal to check that it is up to date and signed in.',
  ],
  ['Đã dừng công cụ {}.', 'Command-line tool {} was stopped.'],
  // Plugins
  ['Plugin không có định dạng xuất.', 'The plugin has no export format.'],
  ['Không tìm thấy plugin.', 'The plugin was not found.'],
  ['Thư mục plugin thiếu {}.', 'The plugin folder has no {}.'],
  ['{} lớn hơn {} KB.', '{} is larger than {} KB.'],
  ['{} không phải văn bản UTF-8.', '{} is not UTF-8 text.'],
  ['plugin.json không phải JSON hợp lệ.', 'plugin.json is not valid JSON.'],
  ['Plugin không xin quyền này.', 'The plugin does not ask for this permission.'],
  ['Plugin đang tắt.', 'The plugin is off.'],
  ['Plugin chưa được cho quyền này.', 'The plugin has not been given this permission.'],
  ['Plugin đã dùng hết 1 MB dữ liệu riêng.', 'The plugin has used up its 1 MB of data.'],
  ['Chưa chọn AI cho plugin này trong Cài đặt.', 'No AI is chosen for this plugin in Settings.'],
  ['Khóa dữ liệu không hợp lệ.', 'The data key is not valid.'],
  [
    'Windows dành tên này cho thiết bị; hãy chọn tên khác.',
    'Windows keeps this name for a device; choose another name.',
  ],
  ['Giá trị bật/tắt không hợp lệ.', 'The on/off value is not valid.'],
  ['Chọn AI cho plugin không hợp lệ.', 'The AI chosen for the plugin is not valid.'],
  ['Plugin gửi văn bản trống hoặc quá dài.', 'The plugin sent empty or overlong text.'],
  ['Plugin trả về nội dung xuất không hợp lệ.', 'The plugin returned export content that is not valid.'],
  ['Đường dẫn xuất của plugin không hợp lệ.', "The plugin's export path is not valid."],
  ['plugin.json không phải một đối tượng JSON.', 'plugin.json is not a JSON object.'],
  [
    'id chỉ dùng chữ thường, số và dấu gạch ngang, tối đa 40 ký tự.',
    'id may use lowercase letters, digits and hyphens, up to 40 characters.',
  ],
  ['Thiếu name, hoặc dài quá 60 ký tự.', 'name is missing or longer than 60 characters.'],
  ['version cần dạng 1.0.0.', 'version needs the form 1.0.0.'],
  ['description dài quá 400 ký tự.', 'description is longer than 400 characters.'],
  ['author dài quá 80 ký tự.', 'author is longer than 80 characters.'],
  ['entry cần là tên một file .html nằm cạnh plugin.json.', 'entry needs to name an .html file next to plugin.json.'],
  ['permissions có quyền không có trong danh sách.', 'permissions lists a permission that does not exist.'],
  [
    'contributes cần ít nhất một chỗ hiện: tab, panel, preview, check hoặc export.',
    'contributes needs at least one place to show: tab, panel, preview, check or export.',
  ],
  ['contributes có chỗ hiện không có trong danh sách.', 'contributes names a place that does not exist.'],
  ['Mỗi chỗ hiện cần title, tối đa 60 ký tự.', 'Each place needs a title, up to 60 characters.'],
  [
    'preview, check và export nhận file đang mở, nên cần quyền file.read.',
    'preview, check and export receive the open file, so they need file.read.',
  ],
  [
    'export.path cần một đường dẫn tương đối đuôi .md, .mdc hoặc .txt, không có thư mục ẩn.',
    'export.path needs a relative path ending in .md, .mdc or .txt, with no hidden folder.',
  ],
  // Export
  ['Không tìm thấy thư mục để xuất.', 'The folder to export to was not found.'],
  ['Không xuất vào thư mục metadata của app.', "Cannot export into the app's metadata folder."],
  ['Chọn ít nhất một chỗ để xuất.', 'Choose at least one place to export to.'],
  ['Có định dạng xuất không hợp lệ.', 'An export format is not valid.'],
  [
    'Tên chỉ dùng chữ thường không dấu, số và dấu gạch ngang, tối đa 64 ký tự.',
    'The name may use lowercase letters without accents, digits and hyphens, up to 64 characters.',
  ],
  [
    'Tên skill của Claude không được chứa "anthropic" hoặc "claude".',
    'A Claude skill name must not contain "anthropic" or "claude".',
  ],
  [
    'Skill và rule của Cursor cần một mô tả: agent dựa vào đó để biết khi nào dùng.',
    'Skills and Cursor rules need a description: the agent reads it to know when to use them.',
  ],
  ['Mô tả dài quá 1024 ký tự.', 'The description is longer than 1,024 characters.'],
  ['Mô tả không được chứa thẻ XML.', 'The description must not contain XML tags.'],
  // Models on this computer
  ['HTTP {}', 'HTTP {}'],
  [
    'Không kết nối được {} trên máy này. Hãy mở nó và bật server, rồi thử lại.',
    'Could not reach {} on this computer. Open it and start its server, then try again.',
  ],
  [
    'Mô hình {} trên {} giữ được {} token; yêu cầu này cần khoảng {}. Hãy gửi ít chỗ khác biệt hơn mỗi lần gọi, hoặc chọn mô hình có ngữ cảnh dài hơn.',
    'Model {} on {} holds {} tokens; this request needs about {}. Send fewer differences in each call, or choose a model with a longer context.',
  ],
  [
    'Công cụ {} dừng mà không trả lời: nó định chạy một lệnh, mà lần chạy không có người duyệt thì không cho phép.',
    'Command-line tool {} stopped without an answer: it tried to run a command, which a run without approvals does not allow.',
  ],
  ['Công cụ dòng lệnh của {} không chạy được test hành vi.', 'Command-line tool for {} cannot run behaviour tests.'],
  // Behaviour tests of an AGENTS.md
  ['Yêu cầu test hành vi không hợp lệ.', 'The behaviour test request is not valid.'],
  [
    'Test hành vi chỉ chạy bằng Claude Code, Codex CLI hoặc Antigravity.',
    'Behaviour tests run only with Claude Code, Codex CLI or Antigravity.',
  ],
  ['Thiếu model.', 'The model is missing.'],
  ['Số lần chạy mỗi tình huống phải từ 1 đến {}.', 'The number of attempts per case must be from 1 to {}.'],
  ['Bộ test hành vi không hợp lệ.', 'The set of behaviour tests is not valid.'],
  [
    'Test hành vi cần hai bản đã lưu; văn bản dán không làm bằng chứng được.',
    'A behaviour test needs two saved versions; pasted text cannot be evidence.',
  ],
  [
    'Bản A hoặc B đã thay đổi; hãy so sánh lại rồi chạy test.',
    'Version A or B has changed; compare again, then run the test.',
  ],
  [
    'Bản A hoặc B đã thay đổi từ lúc bắt đầu chạy; hãy so sánh lại rồi chạy test mới.',
    'Version A or B changed after the run began; compare again and start a new run.',
  ],
  ['Không tìm thấy lần chạy test.', 'The test run was not found.'],
  ['Lần gọi test không hợp lệ.', 'The test call is not valid.'],
  ['Đã dừng lần gọi test.', 'The test call was stopped.'],
  ['Đang chạy một lần gọi test khác; hãy đợi.', 'Another test call is running; please wait.'],
  [
    'Thư mục mẫu quá lớn: hơn {} file hoặc 50 MB sau khi bỏ qua .git, node_modules và thư mục build. Hãy chọn một thư mục nhỏ hơn.',
    'The sample folder is too large: more than {} files or 50 MB once .git, node_modules and build folders are left out. Choose a smaller folder.',
  ],
  ['Văn bản dán vào đang trống.', 'The pasted text is empty.'],
  [
    'Chỉ ghi được thay đổi giữa hai file hoặc bản đã lưu, không ghi được văn bản dán.',
    'Only a change between two files or saved revisions can be recorded, not pasted text.',
  ],
  ['Đã kết nối được với provider.', 'Provider connection verified.'],
  ['Thao tác thất bại; thay đổi chưa được xác nhận.', 'Request failed; changes were not confirmed.'],
  ['Không đọc được dữ liệu của app; chưa có gì bị reset.', 'Database unreadable; no data was reset.'],
  [
    'Dữ liệu của app bị hỏng hoặc sai định dạng; chưa có gì bị reset.',
    'Database corrupt or invalid; no data was reset.',
  ],
  ['Từ chối ghi vì dữ liệu sai định dạng.', 'Refusing invalid database write.'],
  [
    'Yêu cầu quá lớn (48000 ký tự); hãy hỏi ít chỗ khác biệt hơn mỗi lần.',
    'The request is too large (48,000 characters); ask about fewer differences at a time.',
  ],
  // Labels in the platform data
  ['Phần thân', 'Body'],
  ['<tên-skill>/SKILL.md', '<skill-name>/SKILL.md'],
  ['{} hoặc {}', '{} or {}'],
  // Generic, so it comes last
  ['{} không hợp lệ.', '{} is not valid.'],
];

const pattern = (text: string) =>
  new RegExp(
    '^' +
      text
        .split('{}')
        .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('([\\s\\S]+?)') +
      '$',
  );
const COMPILED = TABLE.map(pair => ({ pair, patterns: pair.map(pattern) }));

function lookup(message: string, lang: Lang): string | undefined {
  for (const { pair, patterns } of COMPILED)
    for (const p of patterns) {
      const match = p.exec(message);
      if (!match) continue;
      let i = 1;
      return pair[lang === 'en' ? 1 : 0].replace(/\{\}/g, () => translate(match[i++], lang));
    }
  // Scan warnings put the file path first: "folder/a.md: message".
  for (let at = message.indexOf(': '); at >= 0; at = message.indexOf(': ', at + 2)) {
    const rest = lookup(message.slice(at + 2), lang);
    if (rest !== undefined) return message.slice(0, at + 2) + rest;
  }
  return undefined;
}
export const isKnown = (message: string) => lookup(message, 'en') !== undefined;
/** Unknown text, such as an operating system or YAML parser detail, is shown unchanged rather than hidden. */
export function translate(message: string, lang: Lang): string {
  if (lang === 'en' && message === 'Failed to fetch')
    return 'Cannot reach the app’s local service. Close the app and open it again.';
  return message
    .split('\n')
    .map(line => lookup(line, lang) ?? line)
    .join('\n');
}
