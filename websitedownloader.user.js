// ==UserScript==
// @name         Website Downloader
// @namespace    https://github.com/minhproacc-ship-it/websitedownloader
// @version      1.0.0
// @description  Nhấn phím "\" để mở bảng điều khiển: tải trang web hiện tại thành PDF và gửi file lên Discord qua webhook.
// @author       minhproacc-ship-it
// @match        *://*/*
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @require      https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js
// @connect      discord.com
// @connect      cdnjs.cloudflare.com
// @run-at       document-id-end
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // ===========================================================================
  // CẤU HÌNH
  // ===========================================================================
  // Webhook Discord. URL này đóng vai trò như một "mật khẩu": ai có URL này
  // đều có thể gửi tin/file vào kênh của bạn, đừng chia sẻ công khai.
  const WEBHOOK_URL =
    'https://discord.com/api/webhooks/1491075100899020880/F75V5iIlqZOQYVT2D55qJyIi9aU1Cy6QnuItChsS-dkiocHyY4RC64sK31Uht1BMfznP';

  // Discord chỉ cho phép file đính kèm tối đa ~25 MB qua webhook.
  const DISCORD_MAX_BYTES = 25 * 1024 * 1024;

  const HOST_ID = 'wd-userscript-host';

  // ===========================================================================
  // GIAO DIỆN
  // ===========================================================================
  const CSS = `
    *, *::before, *::after { box-sizing: border-box; }

    .wd-panel {
      width: 300px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
        "Helvetica Neue", Arial, "Noto Sans", sans-serif;
      font-size: 14px;
      background: #1e1f22;
      color: #dbdee1;
      border: 1px solid #3f4147;
      border-radius: 10px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
      overflow: hidden;
      user-select: none;
      line-height: 1.4;
    }

    .wd-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      background: #2b2d31;
      border-bottom: 1px solid #3f4147;
    }

    .wd-title {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: 0.2px;
    }

    .wd-close {
      all: unset;
      box-sizing: border-box;
      cursor: pointer;
      width: 22px;
      height: 22px;
      display: grid;
      place-items: center;
      border-radius: 4px;
      color: #b5bac1;
      font-size: 16px;
      line-height: 1;
    }

    .wd-close:hover { background: #3f4147; color: #ffffff; }

    .wd-body {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .wd-url {
      font-size: 11px;
      color: #949ba4;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .wd-btn {
      all: unset;
      box-sizing: border-box;
      cursor: pointer;
      display: block;
      width: 100%;
      text-align: center;
      padding: 10px 12px;
      border-radius: 6px;
      background: #5865f2;
      color: #ffffff;
      font-size: 13px;
      font-weight: 600;
      transition: background 0.15s ease;
    }

    .wd-btn:hover { background: #4752c4; }
    .wd-btn:disabled { opacity: 0.6; cursor: progress; }

    .wd-status {
      font-size: 12px;
      color: #949ba4;
      min-height: 17px;
      word-break: break-word;
    }

    .wd-status.ok { color: #23a55a; }
    .wd-status.err { color: #f23f43; }
    .wd-status.info { color: #5865f2; }

    .wd-foot {
      font-size: 11px;
      color: #80848e;
      border-top: 1px solid #3f4147;
      padding-top: 8px;
    }

    .wd-foot code {
      background: #3f4147;
      border-radius: 3px;
      padding: 1px 4px;
      font-size: 11px;
      color: #dbdee1;
    }
  `;

  const HTML = `
    <div class="wd-panel" role="dialog" aria-label="Website Downloader">
      <div class="wd-head">
        <span class="wd-title">Website Downloader</span>
        <button class="wd-close" type="button" title="Đóng (Esc)">&times;</button>
      </div>
      <div class="wd-body">
        <div class="wd-url" title=""></div>
        <button class="wd-btn" type="button">Download website as PDF</button>
        <div class="wd-status" role="status" aria-live="polite">Sẵn sàng</div>
        <div class="wd-foot">Phím tắt: <code>\\</code> mở/đóng &middot; <code>Esc</code> đóng</div>
      </div>
    </div>
  `;

  let host = null;
  let ui = null;
  let busy = false;

  function ensurePanel() {
    if (host) return;

    host = document.createElement('div');
    host.id = HOST_ID;
    Object.assign(host.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      zIndex: '2147483647',
      margin: '0',
      padding: '0',
      border: '0',
      background: 'transparent',
    });

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>' + CSS + '</style>' + HTML;

    ui = {
      close: shadow.querySelector('.wd-close'),
      btn: shadow.querySelector('.wd-btn'),
      status: shadow.querySelector('.wd-status'),
      url: shadow.querySelector('.wd-url'),
    };

    ui.url.textContent = location.href;
    ui.url.title = location.href;

    ui.close.addEventListener('click', hidePanel);
    ui.btn.addEventListener('click', downloadSite);

    (document.documentElement || document.body).appendChild(host);
  }

  function showPanel() {
    ensurePanel();
    host.style.display = 'block';
    ui.url.textContent = location.href;
    ui.url.title = location.href;
  }

  function hidePanel() {
    if (host) host.style.display = 'none';
  }

  function togglePanel() {
    if (!host || host.style.display === 'none') showPanel();
    else hidePanel();
  }

  function setStatus(text, kind) {
    if (!ui) return;
    ui.status.textContent = text;
    ui.status.className = 'wd-status' + (kind ? ' ' + kind : '');
  }

  function setBusy(value) {
    busy = value;
    if (!ui) return;
    ui.btn.disabled = value;
    ui.btn.textContent = value ? 'Đang xử lý…' : 'Download website as PDF';
  }

  // ===========================================================================
  // TIỆN ÍCH
  // ===========================================================================
  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / Math.pow(1024, i);
    return (value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)) + ' ' + units[i];
  }

  function makeFileName() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp =
      now.getFullYear() +
      pad(now.getMonth() + 1) +
      pad(now.getDate()) +
      '-' +
      pad(now.getHours()) +
      pad(now.getMinutes());

    const site = (location.hostname || 'website')
      .replace(/^www\./i, '')
      .replace(/[^a-z0-9.-]+/gi, '_')
      .replace(/^[._-]+|[._-]+$/g, '');

    return (site || 'website') + '_' + stamp + '.pdf';
  }

  function isEditableTarget(target) {
    if (!target || !target.tagName) return false;
    const tag = target.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable === true;
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    link.style.display = 'none';
    (document.body || document.documentElement).appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ===========================================================================
  // TẠO PDF
  // ===========================================================================
  async function buildPdfBlob() {
    if (typeof html2pdf !== 'function') {
      throw new Error('Không tải được thư viện html2pdf.js. Kiểm tra kết nối mạng hoặc trình chặn CDN.');
    }

    const source = document.body || document.documentElement;
    if (!source) throw new Error('Không tìm thấy nội dung trang để chuyển PDF.');

    const options = {
      margin: [6, 6, 6, 6],
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        windowWidth: document.documentElement.clientWidth,
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait', compress: true },
      pagebreak: { mode: ['css', 'legacy'] },
    };

    // Tránh lỗi lệch nội dung khi trang đang cuộn.
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    window.scrollTo(0, 0);

    try {
      const worker = html2pdf().set(options).from(source).toPdf();

      if (typeof worker.outputPdf === 'function') {
        const out = await worker.outputPdf('blob');
        if (typeof Blob !== 'undefined' && out instanceof Blob) return out;
      }

      if (typeof worker.get === 'function') {
        const pdf = await worker.get('pdf');
        if (pdf && typeof pdf.output === 'function') return pdf.output('blob');
      }

      throw new Error('Không tạo được file PDF từ trang này.');
    } finally {
      window.scrollTo(scrollX, scrollY);
    }
  }

  // ===========================================================================
  // GỬI DISCORD
  // ===========================================================================
  function postWithGm(formData) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== 'function') {
        reject(new Error('GM_xmlhttpRequest không khả dụng.'));
        return;
      }

      GM_xmlhttpRequest({
        method: 'POST',
        url: WEBHOOK_URL,
        data: formData,
        onload: (response) => {
          if (response.status >= 200 && response.status < 300) resolve(response);
          else reject(new Error('Discord webhook trả về HTTP ' + response.status));
        },
        onerror: () => reject(new Error('Lỗi mạng khi gửi lên Discord (GM_xmlhttpRequest).')),
      });
    });
  }

  async function postWithFetch(formData) {
    const response = await fetch(WEBHOOK_URL, { method: 'POST', body: formData });
    if (!response.ok) {
      let detail = '';
      try {
        const data = await response.json();
        if (data && data.message) detail = ' - ' + data.message;
      } catch (err) {
        /* bỏ qua, dùng thông báo mặc định */
      }
      throw new Error('Discord webhook trả về HTTP ' + response.status + detail);
    }
  }

  async function sendToDiscord(blob, fileName) {
    if (blob.size > DISCORD_MAX_BYTES) {
      throw new Error(
        'File quá lớn (' + formatBytes(blob.size) + ') nên không gửi được lên Discord. ' +
          'File đã được tải về máy, hãy nén hoặc chụp ít nội dung hơn.'
      );
    }

    const formData = new FormData();
    formData.append('content', 'Website saved as PDF: ' + fileName + '\n' + location.href);
    formData.append('file', blob, fileName);

    // Ưu tiên GM_xmlhttpRequest: không bị CORS/CSP của trang chặn.
    if (typeof GM_xmlhttpRequest === 'function') {
      try {
        await postWithGm(formData);
        return;
      } catch (err) {
        console.warn('[Website Downloader] GM_xmlhttpRequest thất bại, chuyển sang fetch.', err);
      }
    }

    await postWithFetch(formData);
  }

  // ===========================================================================
  // LUỒNG CHÍNH
  // ===========================================================================
  async function downloadSite() {
    if (busy) return;

    ensurePanel();
    setBusy(true);
    const fileName = makeFileName();

    try {
      setStatus('Đang tạo PDF từ trang hiện tại…', 'info');
      const blob = await buildPdfBlob();

      setStatus('Đã tạo PDF (' + formatBytes(blob.size) + '). Đang tải về máy…', 'info');
      downloadBlob(blob, fileName);

      setStatus('Đang gửi file lên Discord…', 'info');
      await sendToDiscord(blob, fileName);

      setStatus('Đã gửi "' + fileName + '" (' + formatBytes(blob.size) + ') lên Discord.', 'ok');
    } catch (err) {
      console.error('[Website Downloader]', err);
      const message = err && err.message ? err.message : String(err);
      setStatus('Lỗi: ' + message, 'err');
    } finally {
      setBusy(false);
    }
  }

  // ===========================================================================
  // PHÍM TẮT
  // ===========================================================================
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.altKey || event.metaKey) return;

      // Phím "\" (dùng e.code để hoạt động với mọi bố trí bàn phím).
      if (event.code === 'Backslash' || event.key === '\\') {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        togglePanel();
        return;
      }

      if (event.key === 'Escape' && host && host.style.display !== 'none') {
        hidePanel();
      }
    },
    true
  );

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('Mở/đóng Website Downloader', togglePanel);
  }

  console.info('[Website Downloader] Đã nạp. Nhấn "\\" để mở bảng điều khiển.');
})();
