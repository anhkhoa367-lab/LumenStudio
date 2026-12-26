# LUMEN CINEMA - Checklist cấu hình và kiểm thử (0 đồng)

Tài liệu này ghi lại các bước cần làm bằng giao diện Supabase/GitHub. Không chứa mật khẩu, khóa bí mật hay dữ liệu riêng tư.

## 1. Trạng thái đã kiểm tra

Kiểm tra ngày 24/12/2026:

- Website nằm tại: `https://anhkhoa367-lab.github.io/LumenStudio/lumen-cinema/`
- Supabase project: `ndjdqanjqhvaptmvmjwv`, vùng `ap-northeast-2` (Seoul), trạng thái `ACTIVE_HEALTHY`.
- Bảng `public.profiles` và `public.videos` đã tồn tại, RLS đang bật.
- Bucket `cinema-videos` là PRIVATE, giới hạn hiện tại 52,428,800 bytes (50 MiB) mỗi tệp.
- Lúc kiểm tra chưa có tài khoản, hồ sơ hay video nào trong cơ sở dữ liệu.
- Trình duyệt dùng publishable key; tuyệt đối không đưa service_role key, database password hay Google Client Secret vào GitHub.
- Email + mật khẩu đã có trong ứng dụng, gồm xác nhận mật khẩu khi đăng ký.
- Link mời riêng: không hết hạn, gắn với email cụ thể, chỉ dùng một lần; người không có link không được cấp quyền xem video.
- Google OAuth vẫn tắt vì chưa có Client ID/Client Secret.
- Email OTP đã được chuẩn bị trong mã nguồn nhưng mặc định tắt bằng `emailOtpEnabled: false`.

## 2. Những thứ KHÔNG cần làm

- Không mua tên miền.
- Không nâng cấp Supabase.
- Không thêm thẻ thanh toán.
- Không dán mật khẩu hoặc secret vào chat/GitHub.
- Không bật Google OAuth khi chưa có thông tin OAuth hợp lệ.
- Không mở đăng ký công khai cho người lạ. Chủ dự án còn nhỏ tuổi; phụ huynh/người giám hộ nên quản lý tài khoản Admin, việc thu thập email và việc mời thành viên.

## 3. Kiểm tra URL Supabase

Mở Supabase Dashboard → chọn dự án → **Authentication → URL Configuration**.

Điền/kiểm tra:

- **Site URL**:
  `https://anhkhoa367-lab.github.io/LumenStudio/lumen-cinema/`
- **Redirect URLs**: thêm đúng URL trên:
  `https://anhkhoa367-lab.github.io/LumenStudio/lumen-cinema/`

Bấm **Save changes** nếu có thay đổi. Không thêm wildcard rộng nếu chưa cần.

## 4. Email + mật khẩu

Trong **Authentication → Sign In / Providers → Email**:

- Email provider: bật.
- **Confirm email: giữ ON** khi cho người khác đăng ký công khai.
- Form đăng ký trong ứng dụng yêu cầu tên hiển thị, email, mật khẩu và xác nhận mật khẩu; mật khẩu cần ít nhất 8 ký tự và hai ô mật khẩu phải khớp.
- Người đăng ký phải bấm liên kết xác nhận email trước lần đăng nhập đầu tiên. Đây là xác nhận quyền sở hữu địa chỉ email, khác với OTP đăng nhập mỗi lần.
- Không tắt xác minh email chỉ để làm cho đăng nhập dễ hơn: nếu tắt, người khác có thể đăng ký bằng địa chỉ email không thuộc quyền sở hữu của họ.

Supabase Free dùng SMTP mặc định có giới hạn và không phù hợp gửi xác nhận cho cộng đồng công khai rộng. Nếu chưa có dịch vụ gửi thư phù hợp, chỉ thử nghiệm với tài khoản được phép; chưa mở đăng ký rộng. Không thiết lập SMTP trả phí hoặc nhập thẻ thanh toán vì mục tiêu hiện tại là 0 đồng.

## 5. Email OTP (mã 6 số)

Mã giao diện đã được chuẩn bị trong `app.js`, nhưng đang bị khóa bằng cờ cấu hình:

```js
emailOtpEnabled: false
```

Chỉ bật thành `true` sau khi mẫu thư và việc gửi thư đã được kiểm tra.

### 5A. Chuẩn bị mẫu email OTP

Supabase Dashboard → **Authentication → Emails → Templates** → **Magic Link or OTP**.

Thay nội dung mẫu bằng HTML ngắn sau, rồi bấm Save:

```html
<h2>Mã đăng nhập LUMEN CINEMA</h2>
<p>Mã xác minh của bạn là: <strong>{{ .Token }}</strong></p>
<p>Mã chỉ dùng một lần. Không chia sẻ mã này với người khác.</p>
```

Lưu ý: luồng OTP trong ứng dụng đặt `shouldCreateUser: false`, nên chỉ yêu cầu mã cho tài khoản đã tồn tại. Vì vậy, để thử luồng đăng nhập này, tài khoản phải được tạo trước và email đã xác nhận. Mẫu **Confirm sign up** không quyết định mã OTP đăng nhập cho tài khoản đã xác nhận; không cần sửa mẫu đó cho bước thử này. Nếu sau này muốn dùng OTP để xác nhận tài khoản mới, cần cấu hình riêng mẫu Confirm sign up.

### 5B. Kiểm tra khả năng gửi thư miễn phí

Theo tài liệu Supabase hiện tại, SMTP mặc định chỉ gửi tới địa chỉ email thuộc nhóm (team) của tổ chức chứa dự án; giới hạn gửi có thể thay đổi và dịch vụ không có cam kết gửi thư. Thử bằng địa chỉ email đã được người quản lý dự án xác nhận là thành viên của team. Nếu hiện lỗi **Email address not authorized** hoặc không nhận thư, dừng tại đây; không mua SMTP, không nhập thẻ thanh toán. Khi chưa có SMTP phù hợp, tiếp tục dùng email + mật khẩu.

### 5C. Bật giao diện OTP

Sau khi mẫu thư đúng và email thử nghiệm nhận được mã:

1. Mở GitHub → `LumenStudio/lumen-cinema/config.js`.
2. Đổi `emailOtpEnabled: false` thành `emailOtpEnabled: true`.
3. Commit thay đổi.
4. Mở lại trang LUMEN CINEMA và thử mã OTP với một tài khoản đã đăng ký và xác nhận email.

Luồng OTP trong ứng dụng dùng `shouldCreateUser: false`: nó chỉ đăng nhập tài khoản đã có, không tự tạo tài khoản mới. Nếu một email chưa đăng ký hoặc chưa xác nhận, dùng quy trình tạo tài khoản email/mật khẩu trước.

## 6. Tạo tài khoản Admin đầu tiên

Chỉ người lớn/giám hộ đang quản lý dự án thực hiện bước này.

1. Dùng quy trình email + mật khẩu để tạo tài khoản quản trị.
2. Mở hộp thư và xác minh email trước khi đăng nhập lần đầu.
3. Trong Supabase Dashboard → **Authentication → Users**, tìm đúng tài khoản vừa tạo.
4. Mở **SQL Editor** và chạy câu lệnh bên dưới sau khi thay email mẫu bằng email của tài khoản quản trị. Không đưa email/mật khẩu vào mã nguồn.

```sql
update public.profiles
set role = 'admin',
    status = 'approved'
where id = (
  select id
  from auth.users
  where lower(email) = lower('EMAIL_QUAN_TRI_CUA_BAN')
)
returning id, role, status;
```

Kết quả cần trả về đúng 1 dòng có `role = admin` và `status = approved`. Nếu không có dòng nào, dừng lại và kiểm tra tài khoản/email; không chạy lặp nhiều lần bằng email phỏng đoán.

## 7. Link mời riêng để xem video

Cơ chế đã được triển khai trong Supabase và giao diện Admin:

1. Admin đăng nhập LUMEN CINEMA, mở **Admin Dashboard**.
2. Trong mục **Mời thành viên bằng liên kết riêng**, nhập đúng email của người được mời và chọn **Tạo link mời**.
3. Sao chép link và gửi riêng cho đúng người. Không đăng công khai hoặc dùng chung link cho nhiều email.
4. Người được mời mở link, đăng ký bằng đúng email đó, xác minh email theo luồng Supabase rồi đăng nhập bằng email + mật khẩu.
5. Sau khi phiên đăng nhập đã xác thực trở lại ứng dụng, hệ thống đổi trạng thái hồ sơ sang **approved** và đánh dấu link đã sử dụng.
6. Link không có hạn sử dụng, nhưng chỉ đổi quyền cho một tài khoản có email khớp. Cùng tài khoản có thể tải lại trang sau khi đổi hướng; tài khoản khác không thể dùng lại link.
7. Nếu cần thay link đã thất lạc, Admin tạo link mới cho cùng email; link cũ chưa dùng sẽ tự bị thu hồi.

Người tự tìm thấy website vẫn có thể tạo tài khoản Pending nếu form đăng ký mở, nhưng **không thể xem thư viện video**. Quyền xem còn được bảo vệ bởi RLS và bucket Storage PRIVATE; link mời không phải URL video và không làm video thành công khai.

## 8. Kiểm thử sau cấu hình

- [ ] Trang đăng nhập tải được và không hiện lỗi kết nối Supabase.
- [ ] Email + mật khẩu đăng nhập được với tài khoản đã xác nhận email.
- [ ] Tài khoản thành viên không có link mời ở trạng thái Pending.
- [ ] Tài khoản Pending không xem được thư viện và không tải video.
- [ ] Link mời dùng đúng email có thể kích hoạt tài khoản.
- [ ] Link mời dùng email khác bị từ chối.
- [ ] Link đã dùng không thể kích hoạt tài khoản thứ hai.
- [ ] Admin có thể duyệt thành viên.
- [ ] Chỉ thành viên đã duyệt mới được tải video.
- [ ] Video mới nằm ở trạng thái chờ duyệt.
- [ ] Bucket vẫn là PRIVATE.
- [ ] URL phát video là signed URL, không phải URL public.
- [ ] Tệp vượt quá 50 MB bị chặn ngay trên giao diện; Storage cũng áp dụng giới hạn toàn cục của dự án.
- [ ] OTP chỉ bật sau khi email thử nghiệm thực sự nhận được mã.

## 9. Kết quả rà soát bảo mật

Kiểm tra Supabase Security Issues ngày 26/12/2026 không ghi nhận cảnh báo mức Critical. Có 3 cảnh báo Warning về các hàm `SECURITY DEFINER` được role `authenticated` phép gọi:

- `public.is_admin()`
- `public.admin_set_member_status(...)`
- `public.admin_review_video(...)`

Đây là các hàm có chủ đích trong cấu trúc hiện tại: hai RPC quản trị kiểm tra `public.is_admin()` trước khi thay đổi trạng thái; hàm `is_admin()` chỉ kiểm tra vai trò của người đang đăng nhập và được RLS dùng trong policy. Không xóa quyền thực thi hoặc đổi sang `SECURITY INVOKER` một cách máy móc, vì có thể làm hỏng các policy hiện tại. Trước khi mở công khai, cần kiểm thử bằng tài khoản thành viên thường rằng gọi hai RPC quản trị bị từ chối, đồng thời kiểm tra thành viên chỉ đọc được hồ sơ của chính họ và video theo đúng trạng thái được phép.

## 10. Cảnh báo Supabase cần hiểu đúng

Advisor đang cảnh báo 3 hàm `SECURITY DEFINER` có thể được gọi bởi role `authenticated`:

- `public.is_admin()`
- `public.admin_set_member_status(...)`
- `public.admin_review_video(...)`

Hai hàm Admin kiểm tra `public.is_admin()` trước khi thay đổi dữ liệu. Hàm `is_admin()` chỉ kiểm tra vai trò của tài khoản đang đăng nhập. Không xóa quyền thực thi một cách tùy tiện vì các policy RLS hiện tại cũng gọi hàm này; thay đổi thiếu kiểm thử có thể làm hỏng quyền truy cập. Cần rà soát lại riêng trước khi công khai hệ thống.

## 11. Các bước còn phụ thuộc người quản lý

- Xác nhận URL trong Supabase Dashboard.
- Kiểm tra email SMTP miễn phí có gửi được không.
- Tạo và duyệt tài khoản Admin đầu tiên.
- Quyết định thời điểm cho phép thành viên khác đăng ký.
- Kiểm tra website trực tiếp trên trình duyệt sau mỗi lần deploy.

Tài liệu Supabase:
- https://supabase.com/docs/guides/auth/passwords
- https://supabase.com/docs/guides/auth/auth-email-templates
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/storage/uploads/file-limits
