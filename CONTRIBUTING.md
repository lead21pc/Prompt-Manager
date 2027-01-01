# Đóng góp cho Prompt Manager

Cảm ơn bạn đã dành thời gian cải thiện dự án. [README](README.md) mô tả bản tích hợp; [hướng dẫn phát triển](docs/DEVELOPMENT.md) ghi cách chạy và cấu trúc hiện tại.

## Báo lỗi và đề xuất

Mở [issue](https://github.com/lead21pc/Prompt-Manager/issues) với phiên bản gói, Windows/Node.js, giao diện Simple hoặc Advanced, các bước tái hiện, kết quả mong đợi và kết quả thực tế. Với lỗi dữ liệu hoặc restart, ghi rõ thao tác lưu file, lưu canvas và lần khởi động lại.

Dùng văn bản mẫu tối thiểu. Không đính kèm khóa API, `db.json`, hồ sơ thật, backup, tài liệu riêng hoặc log chưa kiểm tra. Với lỗi liên quan dữ liệu nhạy cảm, mô tả hành vi bằng dữ liệu thay thế; không công khai nội dung gây lộ thông tin.

Với thay đổi lớn, mở issue để thống nhất vấn đề và phạm vi trước khi triển khai. PR sửa lỗi hoặc tài liệu có thể đi thẳng vào thay đổi cụ thể.

## Chuẩn bị mã nguồn

```powershell
git clone https://github.com/lead21pc/Prompt-Manager.git
cd Prompt-Manager
git switch remake/promptmanager
npm ci
npm run dev
```

Nhánh phát triển bản tích hợp là `remake/promptmanager` trong thời gian PR tích hợp còn mở; dùng tag `v0.1.0-alpha.2` nếu chỉ muốn chạy đúng bản phát hành. Nếu nhánh đã được hợp nhất, kiểm tra trạng thái PR rồi dùng nhánh đích hiện tại.

## Chuẩn bị pull request

- Giữ một mục đích rõ; mô tả lỗi hoặc nhu cầu và hành vi sau thay đổi.
- Bảo toàn dữ liệu, bản nháp và hành vi ngoài phạm vi sửa. Không sửa dependency, định dạng lưu hay schema chỉ để làm sạch code.
- Với lỗi chức năng, thêm ca tái hiện có ý nghĩa và kiểm tra cả đường thất bại. Dùng hồ sơ/thư mục tạm cho kiểm thử dữ liệu.
- Giữ thông báo giao diện có VI/EN. Không đưa bí mật, dữ liệu runtime hoặc dependency đã build vào Git.
- Ghi các lệnh đã chạy, kết quả và phần chưa kiểm chứng trong PR. Không coi build thành công là bằng chứng đủ cho lỗi trạng thái hoặc restart.

Kiểm chứng phù hợp trước khi gửi:

```powershell
npm run lint
npm test
npm run build
npm run test:ui
npm run desktop:compile
npm run test:desktop
```

Kiểm thử trình duyệt dùng Microsoft Edge; Electron cần môi trường Windows có giao diện. Không chạy hai bộ Electron cùng lúc vì dùng cổng cố định. Bộ `npm run test:cli` gọi model thật và có thể dùng hạn mức tài khoản; không cần chạy cho thay đổi tài liệu.

Commit dùng Conventional Commits bằng tiếng Anh: `type: description`, mô tả chữ thường, dạng mệnh lệnh và không có dấu chấm cuối. Thêm một đoạn ngắn sau dòng trống để giải thích thay đổi và lý do. Dùng loại phù hợp như `feat`, `fix`, `test`, `docs`, `refactor` hoặc `chore`; không thêm attribution tự động vào commit.

## Giấy phép

Dự án dùng [MIT License](LICENSE). Khi gửi thay đổi, hãy bảo đảm bạn có quyền đóng góp nội dung đó và nêu rõ nguồn/giấy phép của tài liệu bên thứ ba nếu có.
