# Ảnh Tầm AI

Ứng dụng web phân tích nhiều ảnh cùng lúc. Giao diện được lưu trong GitHub Pages; API phân tích chạy ở Cloudflare Workers để không đưa khóa AI vào JavaScript công khai.

## Website

Sau khi GitHub Pages cập nhật, mở:

https://anhkhoa367-lab.github.io/LumenStudio/anh-tam-ai/

Thư mục này là ứng dụng độc lập. Trang LumenStudio ở thư mục gốc và thư mục Rubik CFOP không bị thay đổi.

## Tính năng giao diện

- Chọn hoặc kéo thả tối đa 10 ảnh trong một lượt.
- Định dạng hỗ trợ: JPG/JPEG, PNG và WEBP.
- Giới hạn 10 MB mỗi ảnh, tổng tối đa 25 MB.
- Xem ảnh lớn, xóa từng ảnh hoặc xóa toàn bộ.
- Bốn chế độ: tổng quan, OCR, vật thể/chi tiết và so sánh.
- Chọn mức chi tiết cao hoặc tối đa.
- Gửi yêu cầu bổ sung bằng tiếng Việt.
- Hủy yêu cầu đang chạy.
- Sao chép kết quả hoặc tải Markdown/JSON.
- Không dùng ảnh mẫu giả để tạo kết quả giả. Khi chưa kết nối backend, trang sẽ báo rõ trạng thái.

## Cấu trúc

- **index.html**: giao diện.
- **styles.css**: giao diện responsive.
- **app.js**: tải ảnh, kiểm tra tệp, gọi API và xuất kết quả.
- **config.js**: chỉ chứa URL công khai của Worker, không chứa khóa API.
- **backend/worker.js**: Cloudflare Worker nhận ảnh và gọi OpenAI Responses API.
- **backend/wrangler.toml**: cấu hình mẫu cho Wrangler.

## Vì sao cần backend riêng?

GitHub Pages là dịch vụ lưu trữ website tĩnh. Nó phục vụ HTML, CSS và JavaScript nhưng không chạy tiến trình Node.js hoặc file Worker ở thư mục backend. Vì vậy, GitHub Pages không thể tự chạy phân tích AI bằng cách gọi máy chủ Node.js.

Worker giữ khóa API ở phía máy chủ. Mã nguồn công khai không chứa khóa. Worker không ghi ảnh thành tệp và yêu cầu OpenAI Responses API với store=false. Dù vậy, ảnh vẫn được truyền tới dịch vụ AI để phân tích; không tải ảnh nhạy cảm hoặc riêng tư lên nếu chưa được phép.

## Triển khai máy chủ AI bằng Cloudflare Workers

Việc này cần một tài khoản Cloudflare và khóa API hợp lệ. Khóa API và thanh toán nên được quản lý bởi chủ tài khoản/người lớn có trách nhiệm. Đừng đăng khóa lên GitHub, gửi trong tin nhắn hoặc dán vào config.js.

### 1. Tạo KV namespace cho giới hạn lượt gọi

Trong thư mục anh-tam-ai/backend, cài Wrangler nếu máy chưa có:

~~~bash
npm install -g wrangler
wrangler login
wrangler kv namespace create RATE_LIMIT_KV
~~~

Lệnh cuối trả về một ID. Mở wrangler.toml và thay REPLACE_WITH_YOUR_KV_NAMESPACE_ID bằng ID vừa nhận.

KV được dùng để giới hạn mặc định 8 lượt phân tích trong mỗi khoảng 30 phút cho một địa chỉ IP. Đây là lớp bảo vệ cơ bản, không thay thế việc theo dõi hạn mức API ở tài khoản nhà cung cấp.

### 2. Đặt khóa API dưới dạng Secret

Trong thư mục backend, chạy:

~~~bash
wrangler secret put OPENAI_API_KEY
~~~

Nhập khóa trong dấu nhắc riêng của Wrangler. Không ghi khóa vào mã nguồn hoặc file cấu hình.

### 3. Kiểm tra biến môi trường

Trong wrangler.toml, xác nhận:

- OPENAI_MODEL là tên mô hình có khả năng nhận ảnh, mặc định hiện tại trong mã là gpt-6.3-astra.
- ALLOWED_ORIGINS chứa origin của website: https://anhkhoa367-lab.github.io.
- RATE_LIMIT_KV có ID namespace thật.

Nếu chạy thử trên localhost, giữ origin localhost trong danh sách. Không đặt ALLOWED_ORIGINS = "*" cho dịch vụ có tính phí.

### 4. Triển khai Worker

Trong thư mục backend, chạy:

~~~bash
wrangler deploy
~~~

Sau khi triển khai, Cloudflare hiển thị địa chỉ dạng https://ten-worker.ten-tai-khoan.workers.dev.

Kiểm tra endpoint:

https://TEN-WORKER.workers.dev/api/health

Kết quả phải có ok: true, configured: true và rateLimitConfigured: true.

### 5. Kết nối website GitHub Pages

Mở anh-tam-ai/config.js và thay chuỗi rỗng của apiBaseUrl thành URL Worker, ví dụ:

~~~js
window.ANH_TAM_CONFIG = Object.freeze({
  apiBaseUrl: "https://ten-worker.ten-tai-khoan.workers.dev"
});
~~~

Commit file config.js lên nhánh main. Tải lại trang sau khi GitHub Pages cập nhật. Đèn trạng thái phải chuyển sang AI ONLINE.

## Triển khai Worker ngay từ GitHub Actions

Đã có workflow thủ công tại **.github/workflows/deploy-anh-tam-ai-api.yml**. Workflow sẽ triển khai Worker và tải khóa OpenAI lên Worker dưới dạng Secret; khóa không nằm trong file của repository.

Cần một tài khoản Cloudflare và một khóa OpenAI API do người lớn/chủ tài khoản quản lý. Việc gọi API có thể tính phí. Trước khi bật website công khai, hãy đặt hạn mức chi tiêu và theo dõi sử dụng trong tài khoản API.

### A. Tạo Cloudflare KV namespace một lần

Trong Cloudflare Dashboard, mở **Workers & Pages → Storage & databases → KV → Create namespace**. Tạo namespace tên **anh-tam-ai-rate-limit**, rồi sao chép Namespace ID. Không cần chia sẻ ID này trong cuộc trò chuyện.

### B. Tạo Cloudflare API token

Trong Cloudflare Dashboard, mở **Manage Account → Account API tokens → Create Token**. Tạo token tùy chỉnh với quyền **Edit Cloudflare Workers**, giới hạn đúng tài khoản Cloudflare cần triển khai. Không dùng Global API Key và không gửi token cho người khác.

### C. Thêm GitHub Actions secrets và variable

Trong repository LumenStudio, mở **Settings → Secrets and variables → Actions**.

Tạo ba **Repository secrets**:

- **CLOUDFLARE_API_TOKEN**: token vừa tạo.
- **CLOUDFLARE_ACCOUNT_ID**: Account ID trong Cloudflare Dashboard.
- **OPENAI_API_KEY**: khóa OpenAI API do chủ tài khoản/người lớn quản lý.

Tạo một **Repository variable**:

- **RATE_LIMIT_KV_ID**: Namespace ID đã sao chép ở bước A.

Giữ các giá trị này trong trang Secrets/Variables. Không dán chúng vào issue, commit, file config.js hoặc cuộc trò chuyện.

### D. Chạy workflow triển khai

Trong GitHub, mở tab **Actions → Deploy Anh Tam AI API → Run workflow**. Workflow kiểm tra đủ cấu hình, chèn Namespace ID vào cấu hình trong môi trường chạy và triển khai Worker. Khóa OPENAI_API_KEY được chuyển cho Cloudflare dưới dạng Worker Secret bằng tính năng secrets của action chính thức.

Khi workflow thành công, mở log bước deploy để xem địa chỉ Worker workers.dev. Địa chỉ có dạng:

~~~text
https://anh-tam-ai-api.<workers-subdomain>.workers.dev
~~~

Kiểm tra endpoint /api/health. Health phải báo ok: true, configured: true, rateLimitConfigured: true.

### E. Kết nối URL Worker với giao diện

Mở file anh-tam-ai/config.js trên GitHub và sửa apiBaseUrl thành địa chỉ Worker thật:

~~~js
window.ANH_TAM_CONFIG = Object.freeze({
  apiBaseUrl: "https://TEN-WORKER.workers.dev"
});
~~~

Lưu thay đổi bằng commit. Đợi GitHub Pages deploy xong rồi tải lại website. Trạng thái phía trên phải hiện **AI ONLINE**.

### Nếu workflow báo lỗi

- Thiếu secret/variable: kiểm tra đúng tên ở bước C.
- KV ID không hợp lệ: sao chép lại Namespace ID, không dùng tên namespace.
- Token bị từ chối: kiểm tra quyền Edit Cloudflare Workers và đúng Cloudflare account.
- Không triển khai được Worker: mở log bước Deploy để xem thông báo Cloudflare.
- Health báo configured: false: kiểm tra Worker secret OPENAI_API_KEY.
- Health báo rateLimitConfigured: false: kiểm tra KV binding trong wrangler.toml và Namespace ID.

CORS chỉ giới hạn trình duyệt từ origin đã cho phép, không phải hệ thống xác thực. Giới hạn lượt gọi theo IP trong Worker là lớp bảo vệ cơ bản; website công khai vẫn có nguy cơ bị người khác gọi API và phát sinh chi phí. Hãy đặt hạn mức API, theo dõi chi tiêu và chỉ bật dịch vụ khi có người lớn/chủ tài khoản giám sát.

## Phát triển và kiểm thử

Có thể mở index.html qua một static server để kiểm tra giao diện. Tránh mở trực tiếp bằng file:// vì trình duyệt có thể chặn một số tính năng.

Ví dụ với Python trên Windows:

~~~bash
py -m http.server 5500
~~~

Sau đó mở http://localhost:5500/anh-tam-ai/ từ thư mục gốc repository. Origin localhost đã có trong danh sách mẫu của Worker.

## Giới hạn và lưu ý chính xác

- AI có thể nhận diện nhầm, đặc biệt với ảnh mờ, chữ nhỏ, góc chụp khó hoặc vật thể bị che. Không có mô hình nào đảm bảo đúng tuyệt đối.
- Mức original có thể tốn nhiều token hơn mức high.
- Ảnh được gửi tới dịch vụ AI khi người dùng chủ động bấm phân tích. Worker không lưu ảnh vào kho dữ liệu.
- store=false được gửi trong yêu cầu Responses API; điều này không đồng nghĩa mọi hệ thống trung gian hoặc nhật ký vận hành đều không có chính sách lưu trữ riêng.
- Không dùng ứng dụng này để thay thế xác minh chuyên môn trong các quyết định quan trọng.
- Không đặt khóa API trong repository công khai, file JavaScript phía trình duyệt, URL, ảnh chụp màn hình hoặc nhật ký.

## Kiểm tra nhanh sau triển khai

1. Khi chưa cấu hình apiBaseUrl, giao diện phải hiện “chưa kết nối AI” và không cho bấm phân tích.
2. Khi URL Worker hợp lệ nhưng thiếu Secret, endpoint health phải báo configured: false.
3. Khi đã cấu hình đúng, health phải báo cả configured: true và rateLimitConfigured: true.
4. Thử một ảnh JPG, một ảnh PNG, rồi thử nhiều ảnh.
5. Thử ảnh quá 10 MB, tệp sai định dạng và quá 10 ảnh để xác nhận trang chặn dữ liệu vượt giới hạn.
6. Đối chiếu kết quả với ảnh gốc. Đặc biệt kiểm tra văn bản OCR và các chi tiết nhỏ.

---
Ảnh Tầm AI · Image Intelligence