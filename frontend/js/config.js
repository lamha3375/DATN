// Cấu hình tập trung cho toàn bộ frontend.
// Có thể đổi API bằng meta tag mà không phải sửa từng trang:
// <meta name="api-base-url" content="https://<backend-tunnel>">
(function () {
  const existing = window.APP_CONFIG || {};
  const metaValue = document.querySelector('meta[name="api-base-url"]')?.content;
  const apiBaseUrl = (
    existing.API_BASE_URL ||
    window.API_BASE_URL_OVERRIDE ||
    metaValue ||
    "http://127.0.0.1:8000"
  ).trim().replace(/\\/+$/, "");

  window.APP_CONFIG = {
    ...existing,
    API_BASE_URL: apiBaseUrl
  };
})();
