## v4.6.0 – Travel Lite

Sổ du lịch ưu tiên thao tác và hiệu năng: chỉ Google Maps trực tiếp, bỏ tab bản đồ/tính tuyến trong ứng dụng và toàn bộ mã OpenStreetMap/ORS. Lịch trình theo ngày mặc định, điều hướng ngày, tùy chọn Tất cả ngày, nút Google Maps, mở rộng chi tiết theo nhu cầu, menu Nhập / AI tải động. Chỉ tải module du lịch khi vào trang, lập chỉ mục hoạt động/chi phí một lần theo dữ liệu. Giữ schema, tọa độ/link, chi phí, AI nhập/chỉnh lịch và OTA. Không cần migration hoặc cấu hình mới. Xem [hướng dẫn](dist/HUONG-DAN-DU-LICH-v4.6.txt).

## v4.5.0 – Google Maps trực tiếp

Chọn địa điểm theo ngày hoặc toàn chuyến, mở Google Maps bằng URL chính thức (không cần AI, API key hay Edge Function). Giữ thứ tự lịch trình, có chế độ xe máy, chia chặng tối đa 5 điểm cho mobile web. Nếu có đủ Place ID thì có thể mở danh sách ghim. Giữ tính tuyến v4.4 như lựa chọn phụ, không đổi dữ liệu Supabase. Xem [hướng dẫn Google Maps](dist/HUONG-DAN-GOOGLE-MAPS-v4.5.txt) và [Android/OTA](dist/HUONG-DAN-ANDROID-v4.5.txt).

## v4.4.0 – Smart Route

Lịch trình gọn, tuyến đường thực tế (HeiGIT), km/phút và giờ xuất phát đề xuất, cảnh báo đi vòng, so sánh thứ tự có xác nhận. Xem [hướng dẫn bản đồ](dist/HUONG-DAN-BAN-DO-v4.4.txt) và [Android/OTA](dist/HUONG-DAN-ANDROID-v4.4.txt). Cần một Edge Function mới và ORS API key; không đổi schema Supabase.

## v4.3.0 – Smart Import
Google Sheets link import (publicly downloadable tab, new Supabase Edge Function `import-travel-sheet` with Auth + allowlist), local XLSX multi-sheet, CSV/TSV, DOCX, PDF text, OCR, TXT/MD, manual mapping and AI fallback. Validates dates, duplicate rows, maps and estimated expenses, archives prior trip on save. No database change. See `dist/HUONG-DAN-NHAP-v4.3.txt`. Bundles PDF.js 5.6.205 (Apache 2.0 license included), for text extraction; scanned PDFs require page images.

## v4.2.0 – AI Travel Planner
- New authenticated Groq Edge Function `supabase/functions/plan-travel/index.ts`; existing Groq key and authorized User IDs can be reused.
- AI outline, detailed plan, paste itinerary, natural-language edits; validate and individually confirm before atomic saving with archive. No AI access to expenses, members or other modules.
- External JSON import works without a configured AI endpoint. Use `dist/HUONG-DAN-AI-v4.2.txt` for deployment. No v4.2 SQL migration; v4.1 required.

# Sổ Sự Kiện v4.1.0 — Travel Edition

**Nâng cấp v4.0 → v4.1:** Chạy [migration-v4.1.sql](supabase/migration-v4.1.sql) một lần sau khi đã chạy migration v4.0. Không tạo tài khoản/project mới. Mở **Sổ du lịch** trong menu. [Hướng dẫn v4.1](dist/HUONG-DAN-ANDROID-v4.1.txt).

Module chuyến đi: timeline theo ngày, địa điểm/check-in, Google Maps và ghim OpenStreetMap khi có tọa độ, chi phí riêng theo người trả và người chịu, ghi hoàn trả, quyết toán, ngân sách, checklist, CSV. Dữ liệu nằm trong personal_hub_records (kind=trip), cùng RLS, optimistic revision, hàng đợi offline, backup và thùng rác v4.0.

**Nâng cấp v3.11 → v4.0:** Chạy [migration-v4.0.sql](supabase/migration-v4.0.sql) một lần trên project đang dùng. Giữ GitHub Secrets, khóa ký, package và feed OTA hiện tại. [Hướng dẫn v4.0](dist/HUONG-DAN-ANDROID-v4.0.txt).

15 hạng mục: dự đoán bảo dưỡng, batch phụ tùng, thống kê chi phí, notification nền Android, thùng rác, backup ZIP, offline queue, dashboard kéo thả + sync, cửa hàng, multi-reminder, sinh trắc học, tài sản/bảo hành, công nợ và chi phí định kỳ. Hạn chế và các bước nghiệm thu trong hướng dẫn.

Các mục bên dưới là lịch sử/hướng dẫn phiên bản trước; ưu tiên hướng dẫn v4.1 khi nâng cấp.
Ứng dụng HTML/CSS/JavaScript thuần, Supabase Auth/Postgres/Storage, GitHub Pages.

## Nâng cấp v1.1/v2.0/v3.0 (giữ nguyên dữ liệu)
1. Sao lưu JSON thông tin sự kiện và sao lưu cơ sở dữ liệu nếu có.
2. Trong project Supabase hiện tại, mở SQL Editor > New query. Chạy toàn bộ `supabase/migration-v3.1.sql` (hoặc tải migration-v3.1.sql từ giao diện). Không xóa bảng, không tạo project mới. Ngày, lịch lặp, ảnh thiệp và tiền mừng hiện có được giữ nguyên (migration v2 được chạy lại an toàn, rồi thêm v3). Các trường mới có giá trị mặc định/null.
3. Giải nén ZIP v4.1, chép đè vào repository hiện tại (giữ .git), xóa ZIP tải nguồn bản cũ. Giữ cả .github/workflows/pages.yml, scripts và dist.
4. Commit, push main:
   ```bash
   git add .
   git commit -m "feat: v3.9 Android widget edition"
   git push origin main
   ```
5. Settings > Pages > Source chọn GitHub Actions, kiểm tra Actions > Deploy GitHub Pages thành công. Nếu checkout của một run cũ không tìm thấy ref, chạy workflow mới trên main mới nhất, không rerun commit đã mất. Mở website, đăng nhập tài khoản Supabase cũ. Nếu hiện thông báo cần migration, chạy SQL rồi đồng bộ lại.

## Dự án mới
Chạy toàn bộ `dist/schema.sql` (schema gốc + migration) trong SQL Editor. Bật Email/password trong Authentication, đặt Site URL theo website triển khai. Tạo tài khoản hoặc đăng nhập sau khi xác minh email. `supabase/schema.sql` là schema gốc v1; `supabase/migration-v3.1.sql` là phần nâng cấp.

## Nhắc sự kiện
Trong chi tiết sự kiện đặt số ngày nhắc trước 0–365; để trống tắt nhắc. Lịch âm dương gộp tất cả/sắp tới/đã qua, ngày gần nhất trước. Lặp lại hiển thị lần kế tiếp (không tạo bản ghi cho mỗi lần). Hiển thị số ngày còn lại. Bảng nhắc luôn hoạt động khi mở web. Nếu trình duyệt cho phép, bật thông báo bằng nút trong trang; kiểm tra mỗi phút và khi đồng bộ/trở lại tab. Thông báo chung không chứa tiêu đề sự kiện, hạn chế để lộ thông tin trên màn hình khóa. Không có push/email khi đóng website; hỗ trợ tùy trình duyệt. Mỗi phiên tab hạn chế nhắc trùng theo ngày/sự kiện.

## Kho mật khẩu cá nhân
Đăng nhập Supabase, tạo Master Password riêng (ít nhất 12 ký tự, ưu tiên cụm mật khẩu dài duy nhất). Không có khôi phục Master Password: quên thì không thể giải mã. Mọi trường của mục được mã hóa AES-256-GCM trên trình duyệt, IV 96-bit ngẫu nhiên mỗi lần ghi, dữ liệu bổ sung gắn với UID/id; PBKDF2-HMAC-SHA-256 600.000 vòng và salt 128-bit; verifier mã hóa, khóa không export và giữ trong bộ nhớ. Supabase nhận bản mã và metadata kỹ thuật, RLS giới hạn từng tài khoản. Không gửi mật khẩu/Master Password vào REST. Tự khóa khi rời mục, ẩn tab hoặc 5 phút không hoạt động. Không sao lưu kho ở JSON sự kiện. Không lưu master hay khóa trong localStorage/sessionStorage. Clipboard do hệ điều hành quản lý: xóa sau khi sao chép. Không chuyển giao mật khẩu sang tool khác. Không dùng trang HTTP; không nhập dữ liệu thật cho đến khi đã kiểm tra RLS hai tài khoản. Chưa có kiểm toán an ninh độc lập; bảo vệ thiết bị, repo GitHub, tài khoản Supabase, hạn chế lưu tài khoản nhạy cảm/quan trọng trong bản thử nghiệm. Mã hóa phía máy khách không chống được mã JavaScript độc hại hoặc thiết bị bị xâm nhập; không khẳng định mức bảo mật như trình quản lý mật khẩu chuyên dụng.

## Bảo dưỡng xe
Thêm xe với loại, biển số, công-tơ-mét hiện tại. Lập kế hoạch từng phụ tùng, ngày/km lần thay gần nhất, chu kỳ theo ngày hoặc tháng và/hoặc chu kỳ km. Khi một mốc đến hạn, kế hoạch được đánh dấu. Hạn sắp tới mặc định trong 30 ngày hoặc 500 km (ngưỡng hiển thị, không phải khuyến cáo bảo dưỡng); chọn chu kỳ theo hướng dẫn nhà sản xuất. Cập nhật số km xe thủ công, ghi đã thay để lưu lịch sử trước và tính hạn kế tiếp. Dữ liệu từng xe và kế hoạch được đồng bộ riêng, dùng revision để không ghi đè thay đổi từ thiết bị khác. JSON sự kiện không chứa kho mật khẩu hoặc dữ liệu xe.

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
- Chỉ nhắc khi mở website, không có thông báo đẩy nền. Đếm ngược theo ngày lịch Việt Nam (UTC+7).

## Chạy và kiểm tra
`npm test` chạy test Node, không cần cài dependencies. `python3 -m http.server 8000 --directory dist`, mở http://localhost:8000. Có cấu hình nhúng sẽ yêu cầu đăng nhập; chế độ chưa cấu hình cho phép dữ liệu cục bộ, không lưu ảnh thiệp.
Thử tạo sự kiện lặp âm/dương, thêm một đám cưới có ảnh và địa chỉ, tải lại, đăng nhập cùng email ở máy khác. Không có mật khẩu hoặc quyền SQL của chủ project nên kiểm thử Supabase thật do chủ project thực hiện.

## Sổ đám cưới v3.1
Biểu mẫu gọn: tên (tự thêm “Đám cưới”), ngày giờ, quan hệ, tiền mừng, Google Maps (link hoặc địa chỉ), ảnh thiệp và ghi chú. Không bắt buộc nhập tiền mừng; để trống khác với 0. Ngày cưới đã đến/đã qua: bấm “✓ Đã đi” trên thẻ để xác nhận, hoặc bỏ xác nhận. Sự kiện cũ chưa được đánh dấu đã đi; dữ liệu cũ không bị xóa. Thống kê theo ngày cưới dương lịch, tổng số đã đi và tiền mừng đã ghi theo tháng/năm; có chi tiết 12 tháng và cảnh báo nếu thiếu tiền mừng. Trình duyệt/màn hình rất nhỏ hoặc khi bật bàn phím có thể cần cuộn.

## v3.2 – Quét thiệp cưới
Mở Sổ đám cưới > Quét thiệp cưới (camera sau trên điện thoại; trình duyệt khác mở bộ chọn ảnh), hoặc chọn Nhập tay > Chọn ảnh. Ảnh tự gắn và nhận diện chữ tiếng Việt/Anh bằng Tesseract.js 6.0.1 chạy tại trình duyệt với model và worker lưu trong dist/ocr. Không cần API key AI, không tải ảnh lên dịch vụ OCR; ảnh được chuẩn hóa JPEG để lưu trong Supabase khi bấm Lưu (trong chế độ cục bộ chỉ xem tạm ảnh). Kiểm tra tên, ngày dương lịch, giờ và địa chỉ; nếu có nhiều ngày khác nhau, ưu tiên phần tiệc hoặc để trống; nếu không đọc được năm, không đoán. Chữ cách điệu, ảnh mờ, nhiều cột, ảnh chỉ có mã QR hoặc ngày âm có thể không nhận diện chính xác; luôn đối chiếu. Tiền mừng/quan hệ vẫn nhập tay. Lần đầu cần tải khoảng 9 MB tài nguyên OCR từ chính website; thiết bị yếu có thể mất thời gian. Không thay đổi schema so với v3.1: nếu đã chạy migration-v3.1.sql thì không cần chạy SQL lần nữa.

## v3.3 — AI Wedding Scanner
Chọn AI Vision (Groq) hoặc OCR cục bộ tại biểu mẫu đám cưới. Mặc định AI khi đăng nhập; người dùng phải chấp thuận gửi ảnh trước lần đầu, có thể xóa chấp thuận hoặc chọn OCR cục bộ. Khi Edge Function chưa sẵn sàng, quota hết hoặc mạng lỗi, tự chuyển OCR. Chỉ lưu ảnh vào Supabase Storage khi bấm Lưu. Không có thay đổi schema; nếu đã chạy migration-v3.1.sql không cần chạy thêm.
Cần tạo Groq API key (Free), bật chính sách dữ liệu phù hợp, triển khai supabase/functions/scan-wedding/index.ts và cấu hình hai Edge Function Secrets GROQ_API_KEY + OCR_ALLOWED_USER_IDS. User ID lấy tại Cài đặt > AI Vision. Xem hướng dẫn chi tiết tại dist/HUONG-DAN-AI-v3.3.txt. Không nhúng secret trong Git. AI trả dữ liệu gợi ý; kiểm thử thật bằng ảnh thiệp sau khi cấu hình. Unit tests sử dụng phản hồi giả lập, không gửi ảnh thật ra ngoài.

## v3.4 — Chu kỳ phụ tùng và giá lần gần nhất
- Trong Bảo dưỡng xe chọn Ghi thay phụ tùng. Tên đã có trên cùng xe (không phân biệt hoa/thường, khoảng trắng thừa, chuẩn Unicode NFC) tự dùng chu kỳ cũ, điền giá lần thay gần nhất nếu đã ghi; hệ thống cập nhật bản ghi mới nhất, không tạo lịch trùng. Phụ tùng mới mới cần nhập chu kỳ. Giá là VNĐ, để trống nếu chưa biết, 0 nếu miễn phí.
- Ngày/km thay mới + chu kỳ cũ xác định hạn kế tiếp. Nếu km lúc thay cao hơn công-tơ-mét, cập nhật km xe rồi lưu lần thay; nếu bước lưu thất bại, kiểm tra thông báo và lưu lại. Giữ lịch sử ngày/km/giá. Chi tiết / sửa cho phép chỉnh chu kỳ có chủ đích.
- Chu kỳ và giá tách riêng từng xe để tránh áp dụng nhầm. Nếu dữ liệu trước đây có nhiều lịch trùng tên, dùng lịch gần nhất để tính hạn, giữ các bản ghi cũ và mở từ Chi tiết / sửa. Không xóa hoặc hợp nhất dữ liệu cũ.
- Giá lưu trong lịch sử JSONB hiện có (bản ghi hiện tại được đánh dấu current); ứng dụng đọc được bản ghi v3.3, không cần migration mới, giữ giới hạn 500 mục và không tự xóa lịch sử. Nâng cấp tất cả thiết bị lên v3.4 để ghi giá đồng nhất. Groq không cần thiết lập lại; v3.3 vẫn là phiên bản của Edge Function.

## v3.5 — Excel lịch sử phụ tùng
1. Nếu dùng Supabase: chạy một lần dist/migration-v3.5.sql trong SQL Editor để cho phép lưu phụ tùng chưa có chu kỳ (không xóa dữ liệu, không đổi RLS). Nếu mọi phụ tùng đã có chu kỳ, vẫn có thể nhập/xuất mà không chạy thêm SQL. Dự án mới chạy dist/schema.sql.
2. Bảo dưỡng xe > Nhập Excel > chọn file .xlsx (tối đa 12 MB, 5.000 dòng), chọn sheet, chọn đơn vị giá đồng hoặc nghìn đồng. Ví dụ 280 trong file có thể là 280 ₫ hoặc 280.000 ₫; không tự đoán.
3. Cột tương thích: Title (tên phụ tùng), Type (tên xe), Price (giá), Date_Repaired (ngày), Detail (ghi chú, tùy chọn), Km_Repaired. Có thể nhập thêm Interval_Days, Interval_Months, Interval_Km. Tải file mẫu từ hộp nhập. Ngày số Excel, DD/MM/YYYY, YYYY-MM-DD, tháng tiếng Anh; ngày tương lai và dữ liệu lỗi được báo. Ô công thức không được chạy; dán Values trước khi nhập. Không hỗ trợ .xls hoặc file mã hóa.
4. Bấm Đọc & xem trước, gán mỗi Type cho xe có sẵn hoặc chọn tạo xe máy/ô tô, kiểm tra giá và cảnh báo, bấm Nhập dữ liệu. Không nhập dòng lỗi. Dòng trùng ngày/km/giá/ghi chú được bỏ qua; bổ sung giá/ghi chú còn trống nếu không xung đột. Nếu cùng ngày/km mà giá hoặc ghi chú khác, giữ dữ liệu hiện có và báo dòng xung đột. Nhập lịch sử cũ hơn không làm lùi lần thay gần nhất; chu kỳ đang dùng không đổi.
5. Phụ tùng mới không có chu kỳ chỉ lưu lịch sử và hiển thị Chưa đặt chu kỳ, không đưa ra nhắc hạn sai. Sau này mở Chi tiết / sửa để đặt chu kỳ. Ghi chú từng lần thay mới được giữ lại. Bản v3.4 chưa lưu ghi chú của các lần cũ nên không thể phục hồi ghi chú đã mất.
6. Xuất Excel xuất từng lần sửa (cũ và mới nhất), giá bằng VNĐ, ngày ISO YYYY-MM-DD, ghi chú và chu kỳ. Xuất theo xe đang lọc hoặc tất cả xe, không phụ thuộc lọc trạng thái. File .xlsx được tạo trên thiết bị, không cần API hay dịch vụ xử lý Excel.
7. Nhập nhiều nhóm vào Supabase dùng nhiều thao tác ghi; nếu lỗi giữa chừng, ứng dụng thông báo số nhóm đã lưu, đồng bộ và cho nhập lại, bỏ qua dữ liệu đã trùng. Nên xuất backup Excel trước khi nhập hàng loạt.

## v3.6 — Tổng quan phụ tùng gọn
Lịch trình thay thế hiển thị tên phụ tùng, ngày thay gần nhất (DD/MM/YYYY), km và giá trên dòng bên dưới. Bên phải có trạng thái và km quá hạn/còn lại; với hạn theo ngày, hiển thị số ngày nếu chưa đặt km hoặc mốc ngày đang sắp đến/đã đến. Phần tên xe chỉ hiện khi xem nhiều xe cùng lúc. Bấm vào mỗi dòng để mở chi tiết, xem mốc thay tiếp theo, sửa chu kỳ hoặc ghi đã thay. Trên màn hình rất hẹp, dòng thông tin có thể xuống hàng để không cắt chữ. Không đổi dữ liệu hoặc SQL so với v3.5.

## v3.7 — Lịch sử sửa chữa có thể chỉnh sửa
- Nút Ghi thay phụ tùng là thao tác chính; Thêm xe ở dưới danh sách xe. Nhập/Xuất Excel và Đồng bộ gọn ở góc trên bên phải.
- Bấm tên phụ tùng để xem mọi lần thay (kể cả các bản ghi trùng tên cũ trên cùng xe), mới nhất trước. Mỗi dòng sửa được ngày, km, giá, ghi chú; cấu hình chu kỳ tách riêng. Có thể sửa từ lịch sử chung cuối trang, tìm theo tên/ghi chú, lọc xe và xem thêm 20 dòng mỗi lần.
- Khi sửa ngày/km, lần mới nhất được xác định theo ngày rồi km, tính lại hạn dựa trên chu kỳ của lịch đang dùng; các dòng khác được giữ. Công-tơ-mét có thể tăng nếu km đã sửa lớn hơn hiện tại, không tự giảm. Dữ liệu cũ trùng tên không tự hợp nhất. Lưu bằng revision hiện có, không thêm SQL. Bản ghi cũ vượt giới hạn 500 lần không bị tự cắt bớt; ứng dụng báo lỗi nếu không thể lưu an toàn.

## v3.8 — Sự kiện nhiều ngày và mini app (PWA)
- Chạy một lần dist/migration-v3.8.sql trong Supabase SQL Editor rồi Đồng bộ. Trường event_end_date có thể NULL; sự kiện cũ không đổi, vẫn đọc/ghi sự kiện một ngày nếu chưa chạy SQL. Dự án mới dùng dist/schema.sql.
- Tạo sự kiện > chọn Một ngày hoặc Nhiều ngày > chọn ngày bắt đầu và kết thúc (ngày kết thúc nhập dương lịch). Cả hai ngày đều được tính; người dùng xem Đang diễn ra trong suốt khoảng này. Nếu lặp âm/dương, lần tiếp theo giữ số ngày của khoảng gốc; ngày bắt đầu lặp theo quy tắc lịch đã có. Nhắc trước chỉ đếm ngày bắt đầu của mỗi lần lặp, không nhắc theo ngày kết thúc. Đám cưới giữ biểu mẫu một ngày.
- Cài mini app: mở website HTTPS bằng Chrome Android > menu > Cài đặt ứng dụng (hoặc Thêm vào màn hình chính). iPhone mở Safari > Chia sẻ > Thêm vào MH chính > Mở dưới dạng ứng dụng web nếu có > Thêm. Có hướng dẫn ngay trong Cài đặt / Cài ứng dụng và màn hình đăng nhập. Không cần APK, App Store. PWA dùng mạng để đăng nhập/đồng bộ, không lưu dữ liệu cá nhân vào CacheStorage; nhắc thông báo khi app đang mở, chưa có push nền. Các trình duyệt hỗ trợ khác nhau, có thể cần đăng nhập lại khi mở mini app.

## v3.9 — Android Smart Widget Edition

Website/PWA hiện có vẫn hoạt động và dùng cùng Supabase (không cần SQL v3.9).
Project Android native WebView nằm tại `android/` và đóng gói source `dist/`.
Trong GitHub Actions chạy workflow **Build Android APK**, tải artifact
`SoSuKien-v3.9.1-Android` chứa `app-debug.apk`. Cài, đăng nhập, Cài đặt → Widget
Android → bật và lưu rồi chọn Thêm widget. Bốn mẫu: đếm ngược, sự kiện sắp tới,
lịch âm dương, bảo dưỡng xe. Có chế độ ẩn tên, hai màu và nhắc nền tùy chọn.

Bản tóm tắt 31 ngày được mã hóa AES-GCM sử dụng Android Keystore; không chuyển
token hoặc kho mật khẩu sang widget. Khi đóng app, widget cập nhật theo ngày
từ dữ liệu đã tải, không đồng bộ cloud mới. Android kiểm soát giờ chạy nền.
Đăng xuất/tắt widget xóa bản tóm tắt. iPhone vẫn sử dụng PWA.
Xem đầy đủ [hướng dẫn Android](dist/HUONG-DAN-ANDROID-v3.9.txt).

## v3.9.1 — Android Safe Area Hotfix

Khung WebView được đặt trong FrameLayout có xử lý WindowInsetsCompat: thanh
trạng thái, thanh điều hướng, phần khoét màn hình và bàn phím. Android 15+
edge-to-edge không đè lên các nút. Giữ nguyên app ID, Supabase, widget và dữ
liệu. GitHub Actions được bổ sung bước Setup Android SDK. Build lại APK,
cập nhật đè khi chữ ký tương thích; nếu chữ ký debug khác, đồng bộ/sao lưu
trước khi gỡ bản cũ. Cần kiểm tra tap menu/thêm sự kiện, xoay màn hình,
bàn phím, điều hướng cử chỉ và ba nút trên điện thoại thật.

## v3.10.0 — Secure login & online Android update

**Hướng dẫn ký lần đầu:** [HUONG-DAN-ANDROID-v3.10.txt](dist/HUONG-DAN-ANDROID-v3.10.txt).
Android lưu session Supabase trong AES-GCM/Android Keystore, tự phục hồi và
đổi refresh token, không lưu mật khẩu. Không cần migration SQL. Web/PWA
giữ cơ chế phiên cũ. Khóa mật khẩu cá nhân vẫn riêng biệt.

Tạo khóa PKCS12 alias `ssk-release` một lần bằng `scripts/setup-signing.ps1`
và đặt repository secrets `SSK_KEYSTORE_B64`, `SSK_KEYSTORE_PASSWORD`.
Deploy GitHub Pages tự build release đã ký, kiểm tra chữ ký và phát hành
`updates/latest.json` + `updates/SoSuKien.apk` trên Pages HTTPS công khai.
Giữ khóa mãi và tăng versionCode cho các bản sau; app hỏi trước khi tải,
kiểm tra hash/package/version/cert rồi mở trình cài Android để xác nhận.
Không có secrets thì chỉ deploy website (workflow Build Android APK thủ
công có thể tạo debug APK, không dùng cho cập nhật trực tuyến).
Chuyển debug APK cũ sang khóa khác có thể cần gỡ cài đặt đúng một lần:
đồng bộ và sao lưu trước; các bản ký cùng khóa sau đó cập nhật đè.


## v3.11.0 — Tổng quan cá nhân và lịch sử bảo dưỡng

- Sắp xếp theo ngày mới/cũ, km tăng/giảm trong toàn bộ lịch sử và trong chi tiết phụ tùng. Nhấn một lần thay để sửa hoặc xóa riêng. Tính lại mốc theo lần còn lại gần nhất; không giảm công-tơ-mét.
- Nếu xóa lần thay duy nhất của một bản ghi, cần xác nhận vì lịch/chu kỳ của bản ghi đó cũng sẽ bị xóa (database yêu cầu ngày/km thay gần nhất). Không có migration mới.
- Tổng quan → Tùy chỉnh tổng quan: bật/tắt từng ô thống kê và từng khối; lựa chọn theo tài khoản trên thiết bị, không đồng bộ giữa các thiết bị. Mặc định là tất cả.
- Đám cưới đã qua hiển thị số năm/tháng/ngày theo lịch thực tế, ngày cưới tương lai vẫn đếm ngược.
- Chạm nền ngoài popup để hủy/đóng, giữ nguyên các chặn khi đang lưu. Back Android đóng popup/menu trước, từ tab con về Tổng quan rồi hỏi xác nhận đóng ứng dụng.
- versionCode 3110, cùng applicationId và khóa ký. Đã có v3.10.0 ký cố định: giữ nguyên GitHub Secrets; giải nén ZIP v3.11 vào repo, giữ .git, xóa ZIP cũ trong dist, push main. Deploy GitHub Pages sẽ tạo APK và feed; bản đã cài tự phát hiện cập nhật. Xem HUONG-DAN-ANDROID-v3.10.txt cho thiết lập ký lần đầu.

**Hướng dẫn cập nhật v3.11:** [HUONG-DAN-ANDROID-v3.11.txt](dist/HUONG-DAN-ANDROID-v3.11.txt).
