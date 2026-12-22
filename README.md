# Sổ Sự Kiện v1.0
Ứng dụng web tĩnh tiếng Việt, tương thích điện thoại và máy tính. HTML/CSS/JavaScript thuần + Supabase REST/Auth, quản lý mã nguồn bằng Git.

## Chạy thử
Tại thư mục repo chạy: `python3 -m http.server 8000 --directory dist`.
Mở http://localhost:8000. Không cần npm install. Dữ liệu mẫu lưu riêng trên trình duyệt.

## Supabase
1. Tạo project tại https://supabase.com/dashboard.
2. SQL Editor > New query > chạy toàn bộ `supabase/schema.sql`.
3. Authentication > URL Configuration: đặt Site URL theo URL ứng dụng sau khi triển khai. Thêm redirect URL nếu cần.
4. Authentication > Providers > Email: bật đăng nhập bằng email/password. Giữ xác minh email nếu dùng thực tế; đăng nhập sau khi xác minh.
5. Lấy Project URL và Publishable key (hoặc anon key cũ). Trong ứng dụng > Cài đặt > Kết nối Supabase, điền 2 giá trị rồi Lưu cấu hình.
6. Đăng ký và đăng nhập. Kiểm tra tạo, sửa, xóa, tải lại trang và đăng nhập trên trình duyệt/thiết bị khác.

Không dùng service_role, secret key, mật khẩu DB trong frontend. Không commit thông tin cá nhân, token, mật khẩu, file sao lưu JSON vào Git. SQL bật RLS với bốn chính sách select/insert/update/delete theo auth.uid(). Trước khi dùng dữ liệu thật, thử hai tài khoản khác nhau và xác nhận không đọc/sửa/xóa được bản ghi của tài khoản kia.

Cấu hình Project URL và key công khai lưu localStorage; token phiên lưu sessionStorage, đóng tab thì cần đăng nhập lại. Không có backend trung gian. Dữ liệu Supabase không được ghi vào localStorage. Chế độ trên thiết bị sử dụng localStorage riêng; không được tự động đồng bộ. Có thể xuất JSON/nhập JSON hoặc nhập sự kiện cục bộ có xác nhận.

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
`npm test` chạy test thuần Node (không cài package), kiểm tra logic ngày tháng, lịch lặp, validation, key Supabase và escape HTML. Kết nối thực tế cần project do chủ tài khoản cấu hình; chưa có credentials test live.

## Quy ước v1
Ngày sự kiện là ngày dương lịch trên múi giờ thiết bị. Lặp hằng năm theo ngày dương; ngày 29/2 dùng 28/2 vào năm không nhuận. Đếm ngược theo ngày lịch, không theo giờ. Chưa có thông báo đẩy nền hoặc tích hợp âm lịch. Sự kiện lặp không tạo nhiều row; ngày gốc được giữ để chỉnh sửa. Sao lưu JSON chỉ chứa nội dung sự kiện, không chứa token hoặc user_id.
