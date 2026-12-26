import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as tus from 'https://esm.sh/tus-js-client@4';

const cfg = window.LUMEN_CONFIG || {};
const BUCKET = 'cinema-videos';
const MAX_UPLOAD_BYTES = 50 * 1000 * 1000;
const configured = Boolean(
  cfg.supabaseUrl && cfg.supabaseAnonKey &&
  !String(cfg.supabaseUrl).includes('YOUR_PROJECT_REF') &&
  !String(cfg.supabaseAnonKey).includes('YOUR_SUPABASE')
);
const googleEnabled = configured && cfg.googleEnabled === true;
const supabase = configured ? createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
const root = document.getElementById('app');
const inviteParams = new URLSearchParams(window.location.search);
const inviteTokenParam = inviteParams.get('invite') || '';
const inviteTokenIsValid = /^[0-9a-f]{64}$/i.test(inviteTokenParam);
const inviteEmailParam = (inviteParams.get('email') || '').trim().toLowerCase();

const state = {
  user: null, profile: null, videos: [], myVideos: [], profiles: [],
  page: 'home', modal: null, authMode: inviteTokenIsValid ? 'signup' : 'login', playing: null, notice: '', noticeType: 'info',
  filter: 'all', search: '', activeUpload: null, uploadPercent: 0,
  uploadStatus: '', loading: false, otpEmail: '',
  inviteToken: inviteTokenIsValid ? inviteTokenParam : '',
  inviteEmail: inviteTokenIsValid ? inviteEmailParam : '',
  inviteLink: ''
};

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];
  });
}
function bytes(value) {
  const n = Number(value || 0);
  if (!n) return '0 B';
  const units = ['B','KB','MB','GB','TB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  return (n / Math.pow(1024, i)).toFixed(i > 1 ? 2 : 1) + ' ' + units[i];
}
function date(value) {
  try { return new Date(value).toLocaleDateString('vi-VN'); } catch (_) { return ''; }
}
function statusLabel(value) {
  return ({pending:'Chờ duyệt',approved:'Đã duyệt',rejected:'Từ chối',banned:'Đã khóa'})[value] || value;
}
function isAdmin() {
  return Boolean(state.profile && state.profile.role === 'admin' && state.profile.status === 'approved');
}
function isApproved() {
  return Boolean(state.profile && state.profile.status === 'approved');
}
function setNotice(message, type) {
  state.notice = message || '';
  state.noticeType = type || 'info';
  render();
}
function noticeHTML() {
  return state.notice ? '<div class="notice ' + esc(state.noticeType) + '">' + esc(state.notice) + '</div>' : '';
}
function header() {
  const avatar = state.profile ? (state.profile.display_name || 'M').slice(0,1).toUpperCase() : 'G';
  return '<header class="topbar">' +
    '<a class="brand" href="./"><span class="brand-icon">L</span><span>LUMEN CINEMA<small>YOUR PRIVATE VIDEO WORLD</small></span></a>' +
    '<nav class="nav">' +
      '<button data-page="home" class="' + (state.page === 'home' ? 'active' : '') + '">Khám phá</button>' +
      (isApproved() ? '<button data-page="studio" class="' + (state.page === 'studio' ? 'active' : '') + '">My Studio</button>' : '') +
      (isAdmin() ? '<button data-page="admin" class="' + (state.page === 'admin' ? 'active' : '') + '">Admin</button>' : '') +
    '</nav><div class="top-actions">' +
      (state.user
        ? '<div class="user-chip"><span class="avatar">' + esc(avatar) + '</span><span class="user-label">' + esc(state.profile ? state.profile.display_name : state.user.email) + '</span></div><button class="btn small" data-action="logout">Đăng xuất</button>'
        : '<button class="btn small" data-action="auth-login">Đăng nhập</button><button class="btn primary small" data-action="auth-signup">Đăng ký</button>') +
    '</div></header>';
}
function statusPanel() {
  if (!state.user || !state.profile) return '';
  if (state.profile.status === 'pending') return '<div class="notice"><strong>Tài khoản đang chờ duyệt.</strong><br>Admin cần phê duyệt trước khi bạn có thể xem thư viện hoặc đăng video.</div>';
  if (state.profile.status === 'rejected') return '<div class="notice error"><strong>Tài khoản chưa được chấp nhận.</strong><br>Liên hệ Admin nếu bạn cần trao đổi thêm.</div>';
  if (state.profile.status === 'banned') return '<div class="notice error"><strong>Tài khoản đã bị khóa.</strong><br>Bạn hiện không thể truy cập thư viện.</div>';
  return '';
}
function videoCard(v, index) {
  const colors = ['p1','p2','p3','p4','p5','p6'];
  const subtitle = (v.category || 'Video') + ' · ' + bytes(v.size_bytes);
  return '<article class="video-card" data-action="play" data-id="' + esc(v.id) + '">' +
    '<div class="poster ' + colors[index % colors.length] + '"><span class="poster-label">LUMEN CINEMA</span><span class="poster-play"></span></div>' +
    '<div class="card-meta"><div class="card-title">' + esc(v.title) + '</div><div class="card-sub"><span>' + esc(subtitle) + '</span><span>' + date(v.created_at) + '</span></div></div></article>';
}
function homePage() {
  const approved = isApproved();
  const visible = state.videos.filter(function (v) {
    const matchesFilter = state.filter === 'all' || v.category === state.filter;
    const q = state.search.toLowerCase();
    return matchesFilter && (!q || (v.title + ' ' + v.description + ' ' + v.category).toLowerCase().includes(q));
  });
  const categories = Array.from(new Set(state.videos.map(v => v.category || 'Khác')));
  return '<section class="hero"><div class="hero-copy"><div class="eyebrow">A PRIVATE WORLD OF CINEMA</div><h1>Stories worth<br>pressing play for.</h1><p>Một không gian video riêng tư, nơi cộng đồng chia sẻ những nội dung họ có quyền đăng tải. Khám phá, xem và tạo bộ sưu tập của riêng bạn.</p>' +
    (approved ? '<button class="btn primary" data-page="studio">Mở My Studio&nbsp; ↗</button>' : '<button class="btn primary" data-action="auth-signup">Tham gia Lumen Cinema&nbsp; ↗</button>') +
    '</div><div class="hero-orbit"><span class="play-glyph"></span></div></section>' +
    (configured ? '' : '<div class="notice"><strong>Chưa kết nối cơ sở dữ liệu.</strong> Giao diện đã được cài đặt. Hãy cấu hình Supabase theo hướng dẫn trong <code>README.md</code> để bật đăng ký, đăng nhập, thư viện và upload thật.</div>') +
    noticeHTML() + statusPanel() +
    '<div class="section-head"><div><h2>Thư viện video</h2><p>' + (approved ? 'Những video đã được Admin duyệt.' : 'Đăng nhập bằng tài khoản đã được duyệt để xem thư viện.') + '</p></div>' +
    '<input class="search" id="video-search" placeholder="Tìm video…" value="' + esc(state.search) + '" style="max-width:240px"></div>' +
    (approved ? '<div class="filters"><button class="filter ' + (state.filter === 'all' ? 'active' : '') + '" data-filter="all">Tất cả</button>' + categories.map(c => '<button class="filter ' + (state.filter === c ? 'active' : '') + '" data-filter="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>' : '') +
    '<div class="video-grid" style="margin-top:18px">' +
    (approved && visible.length ? visible.map(videoCard).join('') : '<div class="empty"><strong>' + (approved ? 'Thư viện đang chờ những video đầu tiên.' : 'Thư viện được bảo vệ') + '</strong>' + (approved ? 'Video sẽ xuất hiện sau khi Admin phê duyệt.' : 'Chỉ thành viên đã được Admin duyệt mới xem được video.') + '</div>') +
    '</div>';
}
function uploadForm() {
  return '<div class="panel"><h3>Đăng video mới</h3><form id="upload-form" class="form-grid">' +
    '<div class="field"><label for="video-file">Video MP4</label><input id="video-file" name="video" type="file" accept="video/mp4,.mp4" required><span class="help">Hỗ trợ video MP4 tối đa 50 MB theo giới hạn dự án hiện tại. Tải lên theo TUS từng phần, có thể tiếp tục khi mất kết nối.</span></div>' +
    '<div class="field"><label for="video-title">Tiêu đề</label><input id="video-title" name="title" maxlength="120" placeholder="Tên video" required></div>' +
    '<div class="field"><label for="video-description">Mô tả</label><textarea id="video-description" name="description" maxlength="2000" placeholder="Giới thiệu nội dung video…"></textarea></div>' +
    '<div class="field"><label for="video-category">Danh mục</label><select id="video-category" name="category"><option>Giải trí</option><option>Học tập</option><option>Trò chơi</option><option>Hướng dẫn</option><option>Khác</option></select></div>' +
    '<div id="upload-status" class="help">' + esc(state.uploadStatus) + '</div><div class="upload-progress"><span id="upload-bar" style="width:' + state.uploadPercent + '%"></span></div><div class="progress-line"><span id="upload-percent">' + state.uploadPercent + '%</span><span id="upload-detail"></span></div>' +
    '<div class="row-actions"><button class="btn primary" id="upload-submit" type="submit" ' + (state.activeUpload ? 'disabled' : '') + '>Tải video lên</button><button class="btn" type="button" data-action="pause-upload" ' + (state.activeUpload ? '' : 'disabled') + '>Tạm dừng</button></div><p class="help">Tiếp tục tải sau khi tạm dừng: chọn lại đúng file MP4, điền lại thông tin và nhấn Tải video lên. Trình tải sẽ tìm phiên TUS trước đó trên trình duyệt này.</p>' +
    '</form><p class="help">Chỉ đăng video do bạn sở hữu hoặc có quyền chia sẻ. Video mới sẽ ở trạng thái chờ Admin duyệt và mặc định không cho tải xuống.</p></div>';
}
function videoRows(list, adminMode) {
  if (!list.length) return '<div class="empty"><strong>Chưa có video</strong>Video của bạn sẽ xuất hiện ở đây.</div>';
  return list.map(function (v) {
    const actions = adminMode
      ? (v.status === 'pending' ? '<button class="btn teal small" data-action="review-video" data-id="' + esc(v.id) + '" data-status="approved">Duyệt</button><button class="btn danger small" data-action="review-video" data-id="' + esc(v.id) + '" data-status="rejected">Từ chối</button>' : '<button class="btn small" data-action="review-video" data-id="' + esc(v.id) + '" data-status="approved">Đặt đã duyệt</button>') +
        '<button class="btn small" data-action="toggle-download" data-id="' + esc(v.id) + '" data-enabled="' + (!v.allow_download) + '">' + (v.allow_download ? 'Tắt tải' : 'Cho tải') + '</button>'
      : '<button class="btn danger small" data-action="delete-own-video" data-id="' + esc(v.id) + '">Xóa</button>';
    return '<div class="list-row"><div class="row-main"><strong>' + esc(v.title) + ' <span class="pill ' + esc(v.status) + '">' + esc(statusLabel(v.status)) + '</span></strong><small>' + bytes(v.size_bytes) + ' · ' + esc(v.category) + ' · ' + date(v.created_at) + (v.allow_download ? ' · Cho phép tải' : ' · Chỉ xem') + '</small></div><div class="row-actions">' + actions + '</div></div>';
  }).join('');
}
function studioPage() {
  if (!isApproved()) return '<div class="page-title"><h1>My Studio</h1><p>Khu vực dành cho thành viên đã được duyệt.</p></div>' + statusPanel();
  const pending = state.myVideos.filter(v => v.status === 'pending').length;
  const approved = state.myVideos.filter(v => v.status === 'approved').length;
  return '<div class="page-title"><div class="eyebrow">CREATOR SPACE</div><h1>My Studio</h1><p>Quản lý video của bạn và theo dõi trạng thái xét duyệt.</p></div>' +
    noticeHTML() + '<div class="stats"><div class="stat"><span>Tổng video</span><strong>' + state.myVideos.length + '</strong></div><div class="stat"><span>Đã duyệt</span><strong>' + approved + '</strong></div><div class="stat"><span>Chờ duyệt</span><strong>' + pending + '</strong></div></div>' +
    uploadForm() + '<div class="panel"><h3>Video của tôi</h3>' + videoRows(state.myVideos, false) + '</div>';
}
function adminPage() {
  if (!isAdmin()) return '<div class="page-title"><h1>Admin</h1><p>Bạn không có quyền truy cập khu vực này.</p></div>';
  const pendingMembers = state.profiles.filter(p => p.status === 'pending');
  const pendingVideos = state.videos.filter(v => v.status === 'pending');
  const invitePanel = '<div class="panel"><h3>Mời thành viên bằng liên kết riêng</h3>' +
    '<p class="help">Mỗi liên kết gắn với đúng email người được mời, chỉ dùng một lần và hết hạn sau thời gian đã chọn. Người không có lời mời vẫn có thể tạo tài khoản Pending nhưng không xem được thư viện.</p>' +
    '<form id="invite-form" class="form-grid">' +
    '<div class="field"><label for="invite-email">Email người được mời</label><input id="invite-email" name="email" type="email" required autocomplete="off" placeholder="thanhvien@example.com"></div>' +
    '<div class="field"><label for="invite-hours">Thời hạn liên kết</label><select id="invite-hours" name="valid_hours"><option value="24">24 giờ</option><option value="72" selected>3 ngày</option><option value="168">7 ngày</option></select></div>' +
    '<button class="btn primary" type="submit">TẠO LINK MỜI</button></form>' +
    (state.inviteLink ? '<div class="notice success"><strong>Link mời dành cho ' + esc(state.inviteEmail) + '</strong><p class="help">Sao chép và gửi riêng cho đúng người. Link không được đăng công khai.</p><input id="invite-link-output" class="search" value="' + esc(state.inviteLink) + '" readonly><div class="row-actions" style="justify-content:flex-start;margin-top:10px"><button class="btn teal small" type="button" data-action="copy-invite">Sao chép link</button></div></div>' : '') +
    '</div>';
  return '<div class="page-title"><div class="eyebrow">CONTROL ROOM</div><h1>Admin Dashboard</h1><p>Quản lý thành viên, link mời và kiểm duyệt video.</p></div>' + noticeHTML() +
    '<div class="stats"><div class="stat"><span>Thành viên</span><strong>' + state.profiles.length + '</strong></div><div class="stat"><span>Chờ duyệt tài khoản</span><strong>' + pendingMembers.length + '</strong></div><div class="stat"><span>Video chờ duyệt</span><strong>' + pendingVideos.length + '</strong></div></div>' +
    invitePanel +
    '<div class="panel"><h3>Yêu cầu tham gia</h3>' +
    (pendingMembers.length ? pendingMembers.map(p => '<div class="list-row"><div class="row-main"><strong>' + esc(p.display_name) + ' <span class="pill pending">Chờ duyệt</span></strong><small>Tham gia ' + date(p.created_at) + ' · ' + esc(p.id) + '</small></div><div class="row-actions"><button class="btn teal small" data-action="review-member" data-id="' + esc(p.id) + '" data-status="approved">Chấp nhận</button><button class="btn danger small" data-action="review-member" data-id="' + esc(p.id) + '" data-status="rejected">Từ chối</button></div></div>').join('') : '<div class="empty">Không có yêu cầu mới.</div>') +
    '</div><div class="panel"><h3>Kiểm duyệt video</h3>' + videoRows(state.videos, true) + '</div>';
}

function authScreen() {
  const signup = state.authMode === 'signup';
  const title = signup ? 'Tạo tài khoản của bạn' : 'Chào mừng trở lại';
  const description = signup
    ? (state.inviteToken
      ? 'Bạn đang dùng liên kết mời riêng. Hãy đăng ký bằng đúng email được mời; sau khi xác minh email, quyền thành viên sẽ được cấp tự động.'
      : 'Bạn có thể tạo tài khoản bằng email và mật khẩu. Không có link mời thì tài khoản sẽ chờ duyệt và không xem được video.')
    : 'Đăng nhập để tiếp tục đến thư viện video của bạn.';
  const inviteNotice = state.inviteToken
    ? '<div class="notice success"><strong>Liên kết mời riêng đã được mở.</strong><br>Liên kết này chỉ dành cho email được mời, chỉ dùng một lần và có thời hạn.</div>'
    : '<div class="notice"><strong>Thư viện riêng tư.</strong><br>Chỉ tài khoản đã được mời hoặc được Admin duyệt mới xem được video.</div>';
  const configWarning = configured ? '' :
    '<div class="notice error"><strong>Chưa kết nối Supabase.</strong><br>Giao diện đăng nhập đã có, nhưng cần cấu hình dự án trong <code>config.js</code> trước khi sử dụng tài khoản.</div>';
  return '<main class="auth-screen">' +
    '<section class="auth-showcase"><a class="brand auth-brand" href="./"><span class="brand-icon">L</span><span>LUMEN CINEMA<small>YOUR PRIVATE VIDEO WORLD</small></span></a>' +
    '<div class="auth-showcase-copy"><div class="eyebrow">A PRIVATE WORLD OF CINEMA</div><h1>Every story<br>has a place here.</h1><p>Một không gian video riêng tư để khám phá, chia sẻ và lưu giữ những nội dung bạn có quyền đăng tải.</p>' +
    '<div class="auth-feature"><span>01</span><div><strong>Personal library</strong><small>Thư viện video của riêng bạn</small></div></div>' +
    '<div class="auth-feature"><span>02</span><div><strong>Creator Studio</strong><small>Đăng tải và quản lý video</small></div></div>' +
    '<div class="auth-feature"><span>03</span><div><strong>Members-first access</strong><small>Admin duyệt tài khoản trước khi truy cập</small></div></div></div>' +
    '<div class="auth-showcase-footer">© ' + new Date().getFullYear() + ' LUMEN CINEMA · PRIVATE BY DESIGN</div></section>' +
    '<section class="auth-panel"><div class="auth-card"><div class="eyebrow">LUMEN ACCOUNT</div><h2>' + title + '</h2><p class="auth-subtitle">' + description + '</p>' +
    configWarning + inviteNotice + noticeHTML() +
    '<form id="auth-form" class="form-grid">' +
    (signup ? '<div class="field"><label for="auth-name">Tên hiển thị</label><input id="auth-name" name="display_name" required maxlength="60" autocomplete="name" placeholder="Tên của bạn"></div>' : '') +
    '<div class="field"><label for="auth-email">Email</label><input id="auth-email" name="email" type="email" autocomplete="email" required value="' + esc(state.inviteEmail) + '" ' + (state.inviteToken && state.inviteEmail ? 'readonly' : '') + ' placeholder="you@example.com"></div>' +
    '<div class="field"><label for="auth-password">Mật khẩu</label><input id="auth-password" name="password" type="password" minlength="8" autocomplete="' + (signup ? 'new-password' : 'current-password') + '" required placeholder="Ít nhất 8 ký tự"></div>' +
    (signup ? '<div class="field"><label for="auth-password-confirm">Xác nhận mật khẩu</label><input id="auth-password-confirm" name="password_confirm" type="password" minlength="8" autocomplete="new-password" required placeholder="Nhập lại mật khẩu"></div>' : '') +
    (!signup ? '<div class="auth-forgot"><span></span><button type="button" class="text-button" data-action="forgot-password">Quên mật khẩu?</button></div>' : '') +
    '<button class="btn primary auth-submit" type="submit" ' + (configured ? '' : 'disabled') + '>' + (signup ? 'TẠO TÀI KHOẢN' : 'ĐĂNG NHẬP') + '</button></form>' +
    (!signup && cfg.emailOtpEnabled === true
      ? '<div class="auth-divider"><span>HOẶC</span></div>' +
        (state.otpEmail
          ? '<p class="help">Mã đăng nhập đã được yêu cầu cho <strong>' + esc(state.otpEmail) + '</strong>. Kiểm tra hộp thư rồi nhập mã 6 số.</p>' +
            '<form id="otp-verify-form" class="form-grid"><div class="field"><label for="otp-token">Mã xác minh</label><input id="otp-token" name="token" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required placeholder="123456"></div><button class="btn primary" type="submit">XÁC MINH VÀ ĐĂNG NHẬP</button></form>' +
            '<div class="row-actions"><button class="btn small" type="button" data-action="resend-email-otp">Gửi lại mã</button><button class="btn small" type="button" data-action="change-otp-email">Đổi email</button></div>'
          : '<button class="btn google-button" type="button" data-action="send-email-otp">Đăng nhập bằng mã gửi qua email</button>')
      : '') +
    (googleEnabled ? '<div class="auth-divider"><span>HOẶC</span></div>' +
      '<button class="btn google-button" type="button" data-action="google-auth"><span class="google-g">G</span> Tiếp tục với Google</button>' : '') +
    '<p class="auth-switch">' + (signup ? 'Đã có tài khoản?' : 'Chưa có tài khoản?') + ' <button class="text-button" data-action="auth-mode" data-mode="' + (signup ? 'login' : 'signup') + '">' + (signup ? 'Đăng nhập' : 'Đăng ký ngay') + '</button></p>' +
    '<p class="auth-legal">Bằng việc tiếp tục, bạn xác nhận chỉ tải lên hoặc chia sẻ video mà bạn có quyền sử dụng.</p>' +
    '</div></section></main>';
}

function modalHTML() {
  if (state.modal === 'login' || state.modal === 'signup') {
    const signup = state.modal === 'signup';
    return '<div class="overlay" data-action="overlay-close"><div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><div class="eyebrow">LUMEN ACCOUNT</div><h2>' + (signup ? 'Tạo tài khoản' : 'Chào mừng trở lại') + '</h2><p>' + (signup ? 'Đăng ký tự do. Tài khoản cần Admin duyệt trước khi xem video.' : 'Đăng nhập vào không gian video riêng tư.') + '</p></div><button class="close" data-action="close-modal">×</button></div>' +
    '<form id="auth-form" class="form-grid">' + (signup ? '<div class="field"><label>Tên hiển thị</label><input name="display_name" required maxlength="60" placeholder="Tên của bạn"></div>' : '') +
    '<div class="field"><label>Email</label><input name="email" type="email" autocomplete="email" required placeholder="you@example.com"></div><div class="field"><label>Mật khẩu</label><input name="password" type="password" minlength="8" autocomplete="' + (signup ? 'new-password' : 'current-password') + '" required placeholder="Ít nhất 8 ký tự"></div>' +
    '<button class="btn primary" type="submit">' + (signup ? 'Đăng ký' : 'Đăng nhập') + '</button></form><p class="help">' + (signup ? 'Đã có tài khoản? <button class="link-button" data-action="auth-login">Đăng nhập</button>' : 'Chưa có tài khoản? <button class="link-button" data-action="auth-signup">Đăng ký</button>') + '</p></div></div>';
  }
  if (state.playing) {
    const v = state.playing.video;
    return '<div class="overlay" data-action="overlay-close"><div class="modal wide" role="dialog" aria-modal="true"><div class="modal-head"><div><div class="eyebrow">NOW PLAYING</div><h2>' + esc(v.title) + '</h2></div><button class="close" data-action="close-player">×</button></div>' +
    '<video class="video-player" controls autoplay playsinline controlsList="' + (v.allow_download ? '' : 'nodownload') + '" src="' + esc(state.playing.url) + '"></video><div class="player-meta"><div><h3>' + esc(v.title) + '</h3><p>' + esc(v.description || '') + '</p></div>' + (v.allow_download ? '<a class="btn primary" href="' + esc(state.playing.downloadUrl || state.playing.url) + '" download="' + esc(v.original_filename) + '">Tải video</a>' : '<span class="pill">Chỉ xem trực tuyến</span>') + '</div></div></div>';
  }
  return '';
}
function render() {
  if (!state.user) {
    root.innerHTML = authScreen();
    return;
  }
  let page = state.page === 'studio' ? studioPage() : (state.page === 'admin' ? adminPage() : homePage());
  root.innerHTML = '<div class="shell">' + header() + '<main>' + page + '</main><footer class="footer"><span>© ' + new Date().getFullYear() + ' LUMEN CINEMA</span><span>Private by design · Share content you have permission to distribute</span></footer></div>' + modalHTML();
}
async function loadAccount() {
  if (!state.user) { state.profile = null; state.videos = []; state.myVideos = []; state.profiles = []; render(); return; }
  const profileResult = await supabase.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
  if (profileResult.error) throw profileResult.error;
  state.profile = profileResult.data;
  if (isApproved()) {
    const videoResult = await supabase.from('videos').select('*').order('created_at', {ascending:false});
    if (videoResult.error) throw videoResult.error;
    state.videos = videoResult.data || [];
    state.myVideos = state.videos.filter(v => v.user_id === state.user.id);
    if (isAdmin()) {
      const profileList = await supabase.from('profiles').select('*').order('created_at', {ascending:false});
      if (profileList.error) throw profileList.error;
      state.profiles = profileList.data || [];
    }
  } else {
    state.videos = []; state.myVideos = []; state.profiles = [];
  }
  render();
}
async function refresh() {
  if (!configured) { render(); return; }
  try {
    const result = await supabase.auth.getSession();
    state.user = result.data.session ? result.data.session.user : null;
    await redeemPendingInvite();
    await loadAccount();
  } catch (err) {
    state.notice = err.message || 'Không thể kết nối dữ liệu.';
    state.noticeType = 'error';
    render();
  }
}
async function playVideo(id) {
  const v = state.videos.find(x => x.id === id) || state.myVideos.find(x => x.id === id);
  if (!v) return;
  if (v.status !== 'approved' && !isAdmin() && v.user_id !== state.user.id) return;
  const result = await supabase.storage.from(BUCKET).createSignedUrl(v.object_path, 1800);
  if (result.error) { setNotice('Không thể mở video: ' + result.error.message, 'error'); return; }
  let downloadUrl = result.data.signedUrl;
  if (v.allow_download) {
    const dl = await supabase.storage.from(BUCKET).createSignedUrl(v.object_path, 1800, {download: v.original_filename});
    if (!dl.error) downloadUrl = dl.data.signedUrl;
  }
  state.playing = {video:v, url:result.data.signedUrl, downloadUrl:downloadUrl};
  render();
}
async function startUpload(form) {
  if (!isApproved()) { setNotice('Tài khoản cần được Admin duyệt trước khi đăng video.', 'error'); return; }
  if (!configured) { setNotice('Chưa cấu hình dịch vụ lưu trữ.', 'error'); return; }
  const data = new FormData(form);
  const file = data.get('video');
  const title = String(data.get('title') || '').trim();
  if (!(file instanceof File) || !file.size) { setNotice('Hãy chọn một file video MP4.', 'error'); return; }
  if (!/\.mp4$/i.test(file.name) || (file.type && file.type !== 'video/mp4')) { setNotice('Hiện tại LUMEN CINEMA chỉ nhận video MP4.', 'error'); return; }
  if (file.size > MAX_UPLOAD_BYTES) { setNotice('File vượt quá giới hạn hiện tại 50 MB của LUMEN CINEMA.', 'error'); return; }
  if (!title) { setNotice('Hãy nhập tiêu đề video.', 'error'); return; }
  const sessionResult = await supabase.auth.getSession();
  const session = sessionResult.data.session;
  if (!session) { setNotice('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.', 'error'); return; }
  const ext = file.name.toLowerCase().endsWith('.mp4') ? 'mp4' : 'mp4';
  const objectPath = state.user.id + '/' + crypto.randomUUID() + '.' + ext;
  const endpoint = cfg.storageEndpoint || cfg.supabaseUrl.replace('.supabase.co', '.storage.supabase.co') + '/storage/v1/upload/resumable';
  const upload = new tus.Upload(file, {
    endpoint: endpoint,
    retryDelays: [0, 3000, 5000, 10000, 20000],
    chunkSize: 6 * 1024 * 1024,
    headers: {
      authorization: 'Bearer ' + session.access_token,
      apikey: cfg.supabaseAnonKey,
      'x-upsert': 'false'
    },
    metadata: {
      bucketName: BUCKET,
      objectName: objectPath,
      contentType: 'video/mp4',
      cacheControl: '3600'
    },
    removeFingerprintOnSuccess: true,
    onError: function (err) {
      state.uploadStatus = 'Tải lên gặp lỗi: ' + err.message;
      state.activeUpload = null;
      render();
    },
    onProgress: function (uploaded, total) {
      state.uploadPercent = Math.floor((uploaded / total) * 100);
      const bar = document.getElementById('upload-bar');
      const pct = document.getElementById('upload-percent');
      const detail = document.getElementById('upload-detail');
      const status = document.getElementById('upload-status');
      if (bar) bar.style.width = state.uploadPercent + '%';
      if (pct) pct.textContent = state.uploadPercent + '%';
      if (detail) detail.textContent = bytes(uploaded) + ' / ' + bytes(total);
      if (status) status.textContent = 'Đang tải lên video…';
    },
    onSuccess: async function () {
      state.uploadStatus = 'Upload hoàn tất. Đang gửi video chờ Admin duyệt…';
      state.uploadPercent = 100;
      state.activeUpload = null;
      const inserted = await supabase.from('videos').insert({
        user_id: state.user.id,
        title: title,
        description: String(data.get('description') || ''),
        category: String(data.get('category') || 'Khác'),
        object_path: objectPath,
        original_filename: file.name,
        mime_type: 'video/mp4',
        size_bytes: file.size,
        status: 'pending',
        allow_download: false
      });
      if (inserted.error) {
        state.uploadStatus = 'File đã tải lên kho lưu trữ nhưng chưa tạo được bản ghi video: ' + inserted.error.message;
        setNotice(state.uploadStatus, 'error');
      } else {
        state.uploadStatus = 'Đã tải video thành công. Video đang chờ Admin duyệt.';
        state.uploadPercent = 100;
        await loadAccount();
        setNotice('Video đã được tải lên và đang chờ Admin duyệt.', 'success');
      }
    }
  });
  state.activeUpload = upload;
  state.uploadPercent = 0;
  state.uploadStatus = 'Đang chuẩn bị tải lên…';
  render();
  try {
    const previous = await upload.findPreviousUploads();
    if (previous.length) upload.resumeFromPreviousUpload(previous[0]);
    upload.start();
  } catch (err) {
    state.activeUpload = null;
    setNotice('Không thể bắt đầu upload: ' + err.message, 'error');
  }
}
async function redeemPendingInvite() {
  if (!state.user || !state.inviteToken) return false;
  const result = await supabase.rpc('redeem_member_invite', {invite_token:state.inviteToken});
  if (result.error) throw result.error;
  state.inviteToken = '';
  state.inviteEmail = '';
  window.history.replaceState({}, document.title, window.location.pathname);
  return true;
}

async function handleAuth(form) {
  const data = new FormData(form);
  const email = String(data.get('email') || '').trim();
  const password = String(data.get('password') || '');
  if (state.authMode === 'signup') {
    const passwordConfirm = String(data.get('password_confirm') || '');
    if (password.length < 8) throw new Error('Mật khẩu cần có ít nhất 8 ký tự.');
    if (password !== passwordConfirm) throw new Error('Mật khẩu xác nhận không khớp. Hãy kiểm tra lại.');
    if (state.inviteToken) {
      if (state.inviteEmail && email.toLowerCase() !== state.inviteEmail) {
        throw new Error('Hãy sử dụng đúng email ghi trên lời mời.');
      }
      const check = await supabase.rpc('check_member_invite', {
        invite_token:state.inviteToken,
        target_email:email
      });
      if (check.error) throw check.error;
      if (check.data !== true) throw new Error('Link mời không hợp lệ, đã hết hạn hoặc không dành cho email này.');
    }
    const displayName = String(data.get('display_name') || '').trim();
    const emailRedirectUrl = new URL(window.location.origin + window.location.pathname);
    if (state.inviteToken) {
      emailRedirectUrl.searchParams.set('invite', state.inviteToken);
      emailRedirectUrl.searchParams.set('email', email.toLowerCase());
    }
    const result = await supabase.auth.signUp({
      email,
      password,
      options:{data:{display_name:displayName}, emailRedirectTo:emailRedirectUrl.toString()}
    });
    if (result.error) throw result.error;
    state.authMode = 'login';
    state.notice = state.inviteToken
      ? 'Đăng ký thành công. Hãy xác minh email bằng liên kết Supabase gửi đến hộp thư. Sau khi xác minh, link mời sẽ tự cấp quyền xem thư viện.'
      : 'Đăng ký thành công. Hãy xác minh email trước lần đăng nhập đầu tiên. Tài khoản không có link mời sẽ ở trạng thái chờ duyệt và chưa xem được video.';
    state.noticeType = 'success';
    if (result.data.user && result.data.session) {
      state.user = result.data.user;
      await redeemPendingInvite();
      await loadAccount();
      if (isApproved()) setNotice('Đã kích hoạt quyền thành viên từ link mời.', 'success');
    } else render();
  } else {
    const result = await supabase.auth.signInWithPassword({email, password});
    if (result.error) throw result.error;
    state.user = result.data.user;
    await redeemPendingInvite();
    await loadAccount();
  }
}
async function verifyEmailOtp(form) {
  if (!state.otpEmail) throw new Error('Hãy yêu cầu mã đăng nhập trước.');
  const data = new FormData(form);
  const token = String(data.get('token') || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(token)) throw new Error('Mã xác minh phải gồm đúng 6 chữ số.');
  const result = await supabase.auth.verifyOtp({
    email: state.otpEmail,
    token: token,
    type: 'email'
  });
  if (result.error) throw result.error;
  state.user = result.data.user;
  state.otpEmail = '';
  await loadAccount();
  setNotice('Đăng nhập bằng email OTP thành công.', 'success');
}

async function createMemberInvite(form) {
  if (!isAdmin()) throw new Error('Chỉ Admin mới có thể tạo link mời.');
  const data = new FormData(form);
  const email = String(data.get('email') || '').trim().toLowerCase();
  const validHours = Number(data.get('valid_hours') || 72);
  if (!email) throw new Error('Hãy nhập email người được mời.');
  const result = await supabase.rpc('create_member_invite', {
    target_email:email,
    valid_hours:validHours
  });
  if (result.error) throw result.error;
  const token = String(result.data || '');
  if (!/^[0-9a-f]{64}$/i.test(token)) throw new Error('Máy chủ không trả về token lời mời hợp lệ.');
  const link = new URL(window.location.origin + window.location.pathname);
  link.searchParams.set('invite', token);
  link.searchParams.set('email', email);
  state.inviteLink = link.toString();
  state.inviteEmail = email;
  state.notice = 'Đã tạo link mời dùng một lần, gắn với đúng email và có hạn sử dụng ' + validHours + ' giờ.';
  state.noticeType = 'success';
  render();
}

async function adminAction(action, id, status, enabled) {
  let result;
  if (action === 'member') result = await supabase.rpc('admin_set_member_status', {target_user:id, new_status:status});
  if (action === 'video') result = await supabase.rpc('admin_review_video', {target_video:id, new_status:status, download_enabled:Boolean(enabled)});
  if (result && result.error) throw result.error;
  await loadAccount();
  setNotice('Đã cập nhật thành công.', 'success');
}

root.addEventListener('click', async function (event) {
  const target = event.target.closest('[data-action],[data-page],[data-filter]');
  if (!target) return;
  const action = target.getAttribute('data-action');
  try {
    if (target.hasAttribute('data-page')) {
      state.page = target.getAttribute('data-page');
      state.notice = '';
      render();
      return;
    }
    if (target.hasAttribute('data-filter')) {
      state.filter = target.getAttribute('data-filter');
      render();
      return;
    }
    if (action === 'auth-login') { state.authMode = 'login'; state.otpEmail = ''; state.modal = null; state.notice = ''; render(); }
    else if (action === 'auth-signup') { state.authMode = 'signup'; state.otpEmail = ''; state.modal = null; state.notice = ''; render(); }
    else if (action === 'auth-mode') { state.authMode = target.getAttribute('data-mode') === 'signup' ? 'signup' : 'login'; state.otpEmail = ''; state.notice = ''; render(); }
    else if (action === 'google-auth') {
      if (!googleEnabled) throw new Error('Đăng nhập Google chưa được cấu hình. Hãy dùng email và mật khẩu.');
      const redirectTo = window.location.origin + window.location.pathname;
      const oauth = await supabase.auth.signInWithOAuth({provider:'google', options:{redirectTo}});
      if (oauth.error) throw oauth.error;
    }
    else if (action === 'send-email-otp' || action === 'resend-email-otp') {
      if (cfg.emailOtpEnabled !== true) throw new Error('Đăng nhập bằng mã email hiện chưa được bật.');
      const emailInput = document.getElementById('auth-email');
      const email = action === 'resend-email-otp'
        ? state.otpEmail
        : (emailInput ? emailInput.value.trim() : '');
      if (!email) throw new Error('Hãy nhập email trước khi yêu cầu mã đăng nhập.');
      const otp = await supabase.auth.signInWithOtp({
        email: email,
        options: {shouldCreateUser:false}
      });
      if (otp.error) throw otp.error;
      state.otpEmail = email;
      state.notice = 'Đã gửi yêu cầu mã đăng nhập. Kiểm tra hộp thư và thư mục Spam.';
      state.noticeType = 'success';
      render();
    }
    else if (action === 'change-otp-email') {
      state.otpEmail = '';
      state.notice = '';
      render();
    }
    else if (action === 'copy-invite') {
      if (!state.inviteLink) throw new Error('Chưa có link mời để sao chép.');
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(state.inviteLink);
      } else {
        const field = document.getElementById('invite-link-output');
        if (!field) throw new Error('Không tìm thấy ô chứa link mời.');
        field.focus();
        field.select();
        if (!document.execCommand('copy')) throw new Error('Trình duyệt không cho phép tự sao chép. Hãy chọn và copy link thủ công.');
      }
      state.notice = 'Đã sao chép link mời. Chỉ gửi riêng cho đúng người.';
      state.noticeType = 'success';
      render();
    }
    else if (action === 'forgot-password') {
      const emailInput = document.getElementById('auth-email');
      const email = emailInput ? emailInput.value.trim() : '';
      if (!email) throw new Error('Hãy nhập email trước khi yêu cầu đặt lại mật khẩu.');
      const reset = await supabase.auth.resetPasswordForEmail(email, {redirectTo:window.location.origin + window.location.pathname});
      if (reset.error) throw reset.error;
      setNotice('Nếu email này có tài khoản, hướng dẫn đặt lại mật khẩu sẽ được gửi đến hộp thư.', 'success');
    }
    else if (action === 'close-modal' || action === 'close-player') { state.modal = null; state.playing = null; render(); }
    else if (action === 'overlay-close' && event.target === target) { state.modal = null; state.playing = null; render(); }
    else if (action === 'logout') { await supabase.auth.signOut(); state.user = null; state.profile = null; state.page = 'home'; await loadAccount(); }
    else if (action === 'play') await playVideo(target.getAttribute('data-id'));
    else if (action === 'review-member') await adminAction('member', target.getAttribute('data-id'), target.getAttribute('data-status'), false);
    else if (action === 'review-video') {
      const id = target.getAttribute('data-id');
      const status = target.getAttribute('data-status');
      const current = state.videos.find(v => v.id === id);
      await adminAction('video', id, status, current ? current.allow_download : false);
    }
    else if (action === 'toggle-download') {
      const id = target.getAttribute('data-id');
      const current = state.videos.find(v => v.id === id);
      await adminAction('video', id, current.status, target.getAttribute('data-enabled') === 'true');
    }
    else if (action === 'delete-own-video') {
      const id = target.getAttribute('data-id');
      const v = state.myVideos.find(x => x.id === id);
      if (v && confirm('Xóa video này khỏi My Studio?')) {
        const removed = await supabase.storage.from(BUCKET).remove([v.object_path]);
        if (removed.error) throw removed.error;
        const deleted = await supabase.from('videos').delete().eq('id', id);
        if (deleted.error) throw deleted.error;
        await loadAccount();
        setNotice('Đã xóa video.', 'success');
      }
    }
    else if (action === 'pause-upload' && state.activeUpload) { await state.activeUpload.abort(); state.activeUpload = null; state.uploadStatus = 'Đã tạm dừng. Chọn lại đúng file và gửi lại biểu mẫu để tiếp tục phiên TUS.'; render(); }
  } catch (err) {
    setNotice(err.message || 'Đã xảy ra lỗi.', 'error');
  }
});
root.addEventListener('submit', async function (event) {
  const form = event.target;
  if (form.id === 'auth-form') {
    event.preventDefault();
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    try { await handleAuth(form); }
    catch (err) { setNotice(err.message || 'Không thể xử lý tài khoản.', 'error'); }
    finally { if (submit.isConnected) submit.disabled = false; }
  }
  if (form.id === 'upload-form') {
    event.preventDefault();
    try { await startUpload(form); }
    catch (err) { setNotice(err.message || 'Upload thất bại.', 'error'); }
  }
  if (form.id === 'invite-form') {
    event.preventDefault();
    const submit = form.querySelector('button[type=submit]');
    if (submit) submit.disabled = true;
    try { await createMemberInvite(form); }
    catch (err) { setNotice(err.message || 'Không thể tạo link mời.', 'error'); }
    finally { if (submit && submit.isConnected) submit.disabled = false; }
  }
  if (form.id === 'otp-verify-form') {
    event.preventDefault();
    const submit = form.querySelector('button[type=submit]');
    if (submit) submit.disabled = true;
    try { await verifyEmailOtp(form); }
    catch (err) { setNotice(err.message || 'Không thể xác minh mã email.', 'error'); }
    finally { if (submit && submit.isConnected) submit.disabled = false; }
  }
});
root.addEventListener('input', function (event) {
  if (event.target.id === 'video-search') {
    state.search = event.target.value;
    const cursor = event.target.selectionStart;
    render();
    const input = document.getElementById('video-search');
    if (input) { input.focus(); input.setSelectionRange(cursor, cursor); }
  }
});

if (configured) {
  supabase.auth.onAuthStateChange(function (_event, session) {
    state.user = session ? session.user : null;
    Promise.resolve().then(async function () {
      await redeemPendingInvite();
      await loadAccount();
    }).catch(err => setNotice(err.message, 'error'));
  });
}
refresh();