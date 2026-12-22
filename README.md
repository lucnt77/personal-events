# Sổ Sự Kiện v1.1
Ứng dụng web tĩnh tiếng Việt, tương thích điện thoại và máy tính. HTML/CSS/JavaScript thuần + Supabase REST/Auth, quản lý mã nguồn bằng Git.

## Chạy thử
Tại thư mục repo chạy: `python3 -m http.server 8000 --directory dist`.
Mở http://localhost:8000. Không cần npm install. Dữ liệu mẫu lưu riêng trên trình duyệt.

## Supabase
1. Tạo project tại https://supabase.com/dashboard.
2. SQL Editor > New query > chạy toàn bộ `supabase/schema.sql`.
3. Authentication > URL Configuration: đặt Site URL theo URL ứng dụng sau khi triển khai. Thêm redirect URL nếu cần.
4. Authentication > Providers > Email: bật đăng nhập bằng email/password. Giữ xác minh email nếu dùng thực tế; đăng nhập sau khi xác minh.
5. Lấy Project URL và Publishable key (hoặc anon key cũ). Cấu hình một lần theo mục Kết nối mặc định bên dưới.
6. Đăng ký và đăng nhập. Kiểm tra tạo, sửa, xóa, tải lại trang và đăng nhập trên trình duyệt/thiết bị khác.

Không dùng service_role, secret key, mật khẩu DB trong frontend. Không commit thông tin cá nhân, token, mật khẩu, file sao lưu JSON vào Git. SQL bật RLS với bốn chính sách select/insert/update/delete theo auth.uid(). Trước khi dùng dữ liệu thật, thử hai tài khoản khác nhau và xác nhận không đọc/sửa/xóa được bản ghi của tài khoản kia.

Khi cấu hình mặc định được tích hợp, mọi thiết bị mới sẽ mở màn hình đăng nhập trực tiếp và không có quyền đổi project. Các thiết lập cũ trên thiết bị không ghi đè cấu hình mặc định; phiên đăng nhập của project khác được xóa. Nếu chưa cấu hình mặc định, chế độ thiết bị cũ vẫn hoạt động. Token phiên lưu sessionStorage, đóng tab thì cần đăng nhập lại. Không có backend trung gian. Dữ liệu Supabase không được ghi vào localStorage. Chế độ trên thiết bị sử dụng localStorage riêng; không được tự động đồng bộ. Có thể xuất JSON/nhập JSON hoặc nhập sự kiện cục bộ có xác nhận.

## Kết nối mặc định v1.1
- Nếu dist/supabase-config.js đã có Project URL và Publishable key: không cần nhập lại trên GitHub hoặc các thiết bị.
- Để cấu hình hoặc đổi project trên GitHub: Settings > Secrets and variables > Actions > Variables > New repository variable. Tạo hai biến SUPABASE_URL và SUPABASE_PUBLISHABLE_KEY (cả hai hoặc không biến nào nếu cấu hình đã nhúng).
- Chạy Actions > Deploy GitHub Pages > Run workflow trên main. Workflow tạo cấu hình công khai trước khi upload dist. Nếu chưa có cấu hình nhúng và chưa tạo biến, workflow dừng với hướng dẫn cụ thể.
- Để cấu hình tại máy local, sửa dist/supabase-config.js: thay null bằng object JS {url: "https://YOUR-REF.supabase.co", key: "sb_publishable_..."}; hoặc chạy npm run configure:supabase với hai biến môi trường. Sau đó chạy lại web server.
- Bật RLS và các policy trong schema.sql trước khi sử dụng thông tin thật. Không đưa Secret key, service_role, token phiên hoặc mật khẩu lên GitHub. Publishable key được phép hiển thị cho trình duyệt.

## Nâng cấp từ v1.0
Giải nén ZIP v1.1 và chép đè các tệp/thư mục vào repository hiện tại (không xóa .git). Giữ database Supabase và schema hiện tại, không cần tạo lại hoặc xóa bảng. Cập nhật cả .github/workflows/pages.yml và scripts/. Đặt cấu hình mặc định, commit/push bản mới, rồi mở website từ trình duyệt mới để kiểm tra. Các sự kiện cục bộ hiện có giữ nguyên; sau đăng nhập có thể nhập vào đám mây từ Cài đặt với xác nhận.

## Đưa lên GitHub
Nếu đã có mã nguồn từ Git của Site, clone hoặc xuất source theo công cụ nơi lưu repo, sau đó tạo repo mới của riêng bạn trên GitHub.
```bash
git init -b main
git add .
git commit -m "Initial release"
git remote add github https://github.com/YOUR-USERNAME/so-su-kien.git
git push -u github main
```
Nếu dự án đã là repo Git, bỏ qua git init và chỉ cần thêm remote/push. Không đưa bất kỳ key bí mật nào lên Git. GitHub Pages chỉ phục vụ tệp tĩnh: sau khi push, dùng workflow `.github/workflows/pages.yml` và bật Settings > Pages > Source > GitHub Actions. Nếu không dùng Pages, triển khai thư mục `dist` lên bất kỳ host tĩnh nào. Đặt lại Site URL trong Supabase theo URL công khai chính thức.

## Kiểm thử
`npm test` chạy test thuần Node (không cài package), kiểm tra logic ngày tháng, lịch lặp, validation, key Supabase, escape HTML và kết nối mặc định/phiên đăng nhập với API giả lập. Kết nối thực tế cần project do chủ tài khoản cấu hình; chưa có credentials test live.

## Quy ước v1
Ngày sự kiện là ngày dương lịch trên múi giờ thiết bị. Lặp hằng năm theo ngày dương; ngày 29/2 dùng 28/2 vào năm không nhuận. Đếm ngược theo ngày lịch, không theo giờ. Chưa có thông báo đẩy nền hoặc tích hợp âm lịch. Sự kiện lặp không tạo nhiều row; ngày gốc được giữ để chỉnh sửa. Sao lưu JSON chỉ chứa nội dung sự kiện, không chứa token hoặc user_id.
