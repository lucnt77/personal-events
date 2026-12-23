# Sổ Sự Kiện v2.0 — Lịch âm dương & sổ đám cưới
Ứng dụng HTML/CSS/JavaScript thuần, Supabase Auth/Postgres/Storage, GitHub Pages.

## Nâng cấp v1.1 (giữ nguyên dữ liệu)
1. Sao lưu JSON thông tin sự kiện và sao lưu cơ sở dữ liệu nếu có.
2. Trong project Supabase hiện tại, mở SQL Editor > New query. Chạy toàn bộ `supabase/migration-v2.sql` (hoặc tải migration-v2.sql từ giao diện). Không xóa bảng, không tạo project mới. Các ngày v1.1 được giữ nguyên là ngày dương lịch. Các trường mới có giá trị mặc định/null.
3. Giải nén ZIP v2.0, chép đè vào repository hiện tại (giữ .git), xóa ZIP tải nguồn v1.1 đã cũ. Giữ cả .github/workflows/pages.yml, scripts và dist.
4. Commit, push main:
   ```bash
   git add .
   git commit -m "feat: v2.0 lunar calendar and wedding journal"
   git push origin main
   ```
5. Settings > Pages > Source chọn GitHub Actions, kiểm tra Actions > Deploy GitHub Pages thành công. Nếu checkout của một run cũ không tìm thấy ref, chạy workflow mới trên main mới nhất, không rerun commit đã mất. Mở website, đăng nhập tài khoản Supabase cũ. Nếu hiện thông báo cần migration, chạy SQL rồi đồng bộ lại.

## Dự án mới
Chạy toàn bộ `dist/schema.sql` (schema gốc + migration) trong SQL Editor. Bật Email/password trong Authentication, đặt Site URL theo website triển khai. Tạo tài khoản hoặc đăng nhập sau khi xác minh email. `supabase/schema.sql` là schema gốc v1; `supabase/migration-v2.sql` là phần nâng cấp.

## Supabase và bảo mật
Project URL và publishable key đã tích hợp trong dist/supabase-config.js. Có thể cấu hình hai Repository Variables SUPABASE_URL và SUPABASE_PUBLISHABLE_KEY nếu muốn đổi project. Không dùng service_role, secret key hoặc thông tin đăng nhập trong source. Dữ liệu cá nhân không lưu trong Git.
RLS personal_events theo user_id; bucket personal-event-invitations là private, chính sách giới hạn thư mục theo UID. Chỉ ảnh JPEG/PNG/WebP tối đa 6 MB. Ảnh được tải bằng phiên đăng nhập; không sử dụng URL public. Kiểm tra hai tài khoản riêng biệt trước khi sử dụng dữ liệu thật.
JSON backup chỉ có nội dung sự kiện, không kèm ảnh. Tải từng ảnh từ chi tiết đám cưới. Xóa/thay ảnh sau khi lưu/xóa record; nếu thao tác mạng thất bại có thể có ảnh thừa, kiểm tra Storage và chỉ xóa ảnh không được tham chiếu. Phiên cũ cùng Supabase giữ như v1.1, token lưu sessionStorage.
Không cần cấu hình lại khi mở máy mới; chỉ đăng nhập. Không chạy SQL bằng publishable key; phải chạy trong Dashboard với quyền chủ project.

## Quy tắc lịch
- Âm lịch Việt Nam (UTC+7) được tính bằng thiên văn; phạm vi chuyển đổi 1900–2100 dương lịch. Ngày sát thời điểm sóc có thể lệch với một số lịch; kiểm tra mốc quan trọng.
- Lặp ngày: hằng ngày từ ngày gốc; không sinh nhiều bản ghi.
- Lặp tháng dương: cùng ngày, tháng ngắn dùng ngày cuối tháng. Lặp tháng âm: cùng ngày âm, bao gồm tháng nhuận; nếu tháng thiếu dùng ngày 29.
- Lặp năm dương: 29/2 dùng 28/2 trong năm không nhuận. Lặp năm âm: cùng ngày/tháng âm; nếu ngày 30 không có dùng 29. Sự kiện đặt tháng nhuận ưu tiên tháng nhuận cùng số nếu có, nếu không dùng tháng thường. Ngày gốc không đổi.
- Ngày âm được quy đổi và lưu cùng ngày dương gốc. Lịch tháng hiển thị cả hai lịch và điểm đánh dấu sự kiện. Hằng ngày dùng ngày lịch, không phải thời gian tính bằng giờ.
- Đám cưới lưu người/tiêu đề, nhóm quan hệ, ngày giờ, tiền mừng VND, địa chỉ, link Google Maps và ảnh thiệp. Các đám cưới cũ không có nhóm quan hệ hiển thị Khác. Link Maps có thể tạo từ địa chỉ text. Tiền mừng để trống khác với 0.
- Không có nhắc đẩy nền. Đếm ngược theo ngày lịch Việt Nam (UTC+7).

## Chạy và kiểm tra
`npm test` chạy test Node, không cần cài dependencies. `python3 -m http.server 8000 --directory dist`, mở http://localhost:8000. Có cấu hình nhúng sẽ yêu cầu đăng nhập; chế độ chưa cấu hình cho phép dữ liệu cục bộ, không lưu ảnh thiệp.
Thử tạo sự kiện lặp âm/dương, thêm một đám cưới có ảnh và địa chỉ, tải lại, đăng nhập cùng email ở máy khác. Không có mật khẩu hoặc quyền SQL của chủ project nên kiểm thử Supabase thật do chủ project thực hiện.
