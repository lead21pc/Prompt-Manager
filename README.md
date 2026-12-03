# Prompt Manager — CI & Control Inspector

Ứng dụng desktop (Tauri v2 + Rust + React + TypeScript + Tailwind CSS) để quét, phân loại, diff và soi quan hệ giữa các tài liệu CI/control trên nhiều thư mục/repo cục bộ. Ứng dụng chỉ đọc các thư mục đích; cấu hình và cache lưu ngoài repo.

Bản demo cũ (tạo bằng Google AI Studio) được giữ tại `legacy_demo/` để tham khảo và không nằm trong Git.

## Chạy và kiểm thử

```powershell
pnpm install
pnpm test                          # Vitest
cargo test --manifest-path src-tauri/Cargo.toml
pnpm build                         # Kiểm tra TypeScript + build frontend
pnpm tauri dev                     # Chạy ứng dụng desktop ở chế độ phát triển
```
