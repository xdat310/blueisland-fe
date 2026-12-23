/* =========================================================
   BlueIsland Coffee – Trang Đặt món Khách hàng (customer.js)
   Kết nối trực tiếp Backend FastAPI:
   - GET  /api/menu
   - POST /api/auth/login & /api/auth/register
   - POST /api/orders
   - GET  /api/customer/orders
   ========================================================= */
(function () {
  'use strict';

  const API_BASE = window.BI_API_BASE || (['127.0.0.1', 'localhost'].includes(window.location.hostname) && window.location.port !== '8000' ? 'http://127.0.0.1:8000/api' : '/api');
  const SESSION_KEY = 'bi_pos_session';
  const USER_KEY = 'blueisland_user';
  const MENU = Object.assign({ all: [] }, window.BI_MENU || {});

  const CATEGORIES = [
    { id: 'all', label: 'Tất cả' },
    { id: 'special', label: 'Signature' },
    { id: 'espresso', label: 'Café máy' },
    { id: 'coffee', label: 'Cà phê Việt' },
    { id: 'tea', label: 'Trà trái cây' },
    { id: 'ice', label: 'Đá xay' },
    { id: 'juice', label: 'Nước ép & Sinh tố' },
    { id: 'other', label: 'Khác' }
  ];

  let TOPPINGS = [];

  async function loadToppingsFromApi() {
    try {
      const res = await fetch(`${API_BASE}/toppings`);
      if (!res.ok) return;
      const list = await res.json();
      if (Array.isArray(list)) {
        TOPPINGS = list.map((t) => ({ id: String(t.id), name: t.name, price: Number(t.price) || 0 }));
      }
    } catch {
      /* giữ nguyên nếu lỗi mạng */
    }
  }

  const fmtPrice = (n) => Math.round(Number(n || 0)).toLocaleString('vi-VN') + 'đ';
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const stripVN = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();

  function renderIcons() {
    if (window.lucide) window.lucide.createIcons();
  }

  function showToast(msg, type = 'info') {
    const region = document.getElementById('toastRegion');
    if (!region) return;
    const colors =
      type === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
        : type === 'error'
          ? 'border-red-200 bg-red-50 text-red-900'
          : 'border-shallow bg-white text-deep';
    const icon = type === 'success' ? 'check-circle-2' : type === 'error' ? 'alert-circle' : 'bell';
    const toast = document.createElement('div');
    toast.className = `flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-sea-lg transition-opacity ${colors}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.innerHTML = `<i data-lucide="${icon}" class="h-4 w-4 shrink-0"></i><span>${esc(msg)}</span>`;
    region.appendChild(toast);
    renderIcons();
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  }

  /* ---------- Session & Auth ---------- */
  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveSession(sessionObj) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
    localStorage.setItem(USER_KEY, JSON.stringify(sessionObj));
    renderAuthHeader();
  }

  function clearSession() {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(USER_KEY);
    renderAuthHeader();
  }

  function renderAuthHeader() {
    const area = document.getElementById('custAuthArea');
    const sess = getSession();
    if (!area) return;
    if (sess && sess.token) {
      const initials = String(sess.name || 'KH')
        .trim()
        .split(/\s+/)
        .map((p) => p[0])
        .slice(-2)
        .join('')
        .toUpperCase();
      area.innerHTML = `
        <div class="flex items-center gap-2 rounded-full border border-mist bg-white px-3 py-1 shadow-sm">
          <span class="avatar !h-7 !w-7 !text-xs">${esc(initials)}</span>
          <span class="max-w-[130px] truncate text-xs font-bold text-deep">${esc(sess.name)}</span>
          <button type="button" id="custLogoutBtn" class="ml-1 text-slate-400 hover:text-red-500 cursor-pointer p-0.5" title="Đăng xuất" aria-label="Đăng xuất">
            <i data-lucide="log-out" class="h-3.5 w-3.5"></i>
          </button>
        </div>`;
      document.getElementById('custLogoutBtn')?.addEventListener('click', () => {
        clearSession();
        showToast('Đã đăng xuất tài khoản.', 'info');
        if (!document.getElementById('panelOrders').hidden) loadMyOrders();
      });
    } else {
      area.innerHTML = `
        <button type="button" id="custOpenAuthBtn" class="btn-primary !py-2 !px-4 text-xs">
          <i data-lucide="user" class="h-3.5 w-3.5"></i> Đăng nhập / Đăng ký
        </button>`;
      document.getElementById('custOpenAuthBtn')?.addEventListener('click', () => openAuthModal('login'));
    }
    renderIcons();
  }

  /* ---------- Auth Modal ---------- */
  const authModal = document.getElementById('authModal');
  const formLogin = document.getElementById('formLogin');
  const formRegister = document.getElementById('formRegister');
  const tabLogin = document.getElementById('tabLogin');
  const tabRegister = document.getElementById('tabRegister');
  let pendingOrderAfterAuth = false;

  function switchAuthTab(mode) {
    const isLogin = mode === 'login';
    formLogin.classList.toggle('hidden', !isLogin);
    formRegister.classList.toggle('hidden', isLogin);
    tabLogin.className = isLogin
      ? 'rounded-xl py-2 text-xs font-bold transition-all bg-white text-deep shadow-sm cursor-pointer'
      : 'rounded-xl py-2 text-xs font-semibold text-slate-600 transition-all hover:text-deep cursor-pointer';
    tabRegister.className = !isLogin
      ? 'rounded-xl py-2 text-xs font-bold transition-all bg-white text-deep shadow-sm cursor-pointer'
      : 'rounded-xl py-2 text-xs font-semibold text-slate-600 transition-all hover:text-deep cursor-pointer';
  }

  function openAuthModal(mode = 'login') {
    switchAuthTab(mode);
    document.getElementById('loginErrorMsg').classList.add('hidden');
    document.getElementById('regErrorMsg').classList.add('hidden');
    authModal.showModal();
  }

  tabLogin.addEventListener('click', () => switchAuthTab('login'));
  tabRegister.addEventListener('click', () => switchAuthTab('register'));
  document.getElementById('authCloseBtn').addEventListener('click', () => {
    pendingOrderAfterAuth = false;
    authModal.close();
  });

  formLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('loginErrorMsg');
    errEl.classList.add('hidden');
    const username = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value.trim();

    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || data.message || 'Tài khoản hoặc mật khẩu không chính xác!');

      const token = data.token || data.access_token;
      if (data.role === 'admin') {
        saveSession({ code: data.staffProfile?.code || 'ADMIN', name: data.staffProfile?.name || 'Admin', role: 'admin', token });
        window.location.href = 'admin.html';
        return;
      }
      if (data.role === 'staff' || data.isStaff) {
        saveSession({ code: data.staffProfile?.code || 'STAFF', name: data.staffProfile?.name || 'Nhân viên', role: 'staff', token });
        window.location.href = 'staff.html';
        return;
      }

      saveSession({
        name: data.user?.full_name || data.user?.username || username,
        email: data.user?.email || username,
        role: 'customer',
        userRole: 'Thành viên BlueIsland',
        isStaff: false,
        token
      });
      authModal.close();
      formLogin.reset();
      showToast('Đăng nhập thành công!', 'success');
      if (pendingOrderAfterAuth) {
        pendingOrderAfterAuth = false;
        submitOrder();
      } else {
        loadMyOrders();
      }
    } catch (err) {
      errEl.textContent = err.message === 'Failed to fetch' ? 'Không thể kết nối Backend.' : err.message;
      errEl.classList.remove('hidden');
    }
  });

  formRegister.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('regErrorMsg');
    errEl.classList.add('hidden');
    const full_name = document.getElementById('regName').value.trim();
    const username = document.getElementById('regUsername').value.trim().toLowerCase();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value.trim();

    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
      errEl.textContent = 'Tên đăng nhập dài 3–30 ký tự, viết liền không dấu (chữ, số, _, ., -).';
      errEl.classList.remove('hidden');
      return;
    }

    if (/(NV\d{2,4}|ADMIN)/i.test(`${full_name} ${username} ${email}`.toUpperCase())) {
      errEl.textContent = 'Không thể dùng mã nhân viên/admin để đăng ký tài khoản khách.';
      errEl.classList.remove('hidden');
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name, username, email: email || null, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || data.message || 'Không thể đăng ký tài khoản.');

      saveSession({
        name: data.user?.full_name || full_name,
        email: data.user?.email || email,
        role: 'customer',
        userRole: 'Thành viên BlueIsland',
        isStaff: false,
        token: data.token || data.access_token
      });
      authModal.close();
      formRegister.reset();
      showToast(`Chào mừng ${full_name} đến với BlueIsland!`, 'success');
      if (pendingOrderAfterAuth) {
        pendingOrderAfterAuth = false;
        submitOrder();
      }
    } catch (err) {
      errEl.textContent = err.message === 'Failed to fetch' ? 'Không thể kết nối Backend.' : err.message;
      errEl.classList.remove('hidden');
    }
  });

  /* ---------- Tabs chuyển Đặt món / Đơn của tôi ---------- */
  const custTabs = document.querySelectorAll('#custTabs [data-tab]');
  const VALID_CUST_TABS = new Set(['order', 'orders']);
  function switchTab(tab, updateHash = true) {
    const target = VALID_CUST_TABS.has(tab) ? tab : 'order';
    custTabs.forEach((b) => {
      const active = b.dataset.tab === target;
      b.setAttribute('aria-selected', String(active));
      b.className = active
        ? 'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer bg-[#0623A4] text-white'
        : 'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer text-deep hover:bg-white';
    });
    const panelOrder = document.getElementById('panelOrder');
    const panelOrders = document.getElementById('panelOrders');
    panelOrder.hidden = target !== 'order';
    panelOrder.classList.toggle('hidden', target !== 'order');
    panelOrders.hidden = target !== 'orders';
    panelOrders.classList.toggle('hidden', target !== 'orders');
    if (updateHash && window.location.hash !== `#${target}`) {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${target}`);
    }
    if (target === 'orders') loadMyOrders();
    renderIcons();
  }
  custTabs.forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  window.addEventListener('hashchange', () => {
    const h = window.location.hash.replace(/^#/, '');
    if (VALID_CUST_TABS.has(h)) switchTab(h, false);
  });

  /* ---------- Menu & Đơn của bạn ---------- */
  let activeCat = 'all';
  let searchQuery = '';
  const GUEST_ORDERS_KEY = 'blueisland_guest_orders';
  let storeSettings = {
    bankCode: 'MB',
    bankName: 'MB Bank (Quân Đội)',
    bankAccount: '999988886666',
    bankOwner: 'BLUEISLAND COFFEE',
    isAcceptingOrders: true,
    isStoreOpen: true,
    isPaused: false,
    isNearClose: false,
    remainingSeconds: 0,
    nearCloseMinutes: 30,
    canOrderDineIn: true,
    canOrderTakeaway: true,
    todayHours: '',
    isSunday: false,
    serverTimeMs: null,
    openAtMs: null,
    closeAtMs: null,
    closedReason: '',
    takeawayClosedReason: ''
  };
  let serverClockOffsetMs = 0;
  let lastBannerSig = '';
  let lastSubmitBtnSig = '';

  function formatRemainingTime(remSec) {
    const total = Math.max(0, Math.floor(Number(remSec) || 0));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    if (mins > 0 && secs === 0) return `${mins} phút`;
    return `${mins} phút ${String(secs).padStart(2, '0')} giây`;
  }

  function computeOrderWindowState(orderType) {
    const type = orderType || 'dine-in';
    const todayHours = storeSettings.todayHours || '';
    const dayTag = storeSettings.isSunday ? ' (Chủ nhật)' : '';
    const hoursSub = todayHours ? `Giờ mở cửa hôm nay${dayTag}: ${todayHours}` : '';

    if (storeSettings.isAcceptingOrders === false || storeSettings.isPaused) {
      return {
        state: 'paused',
        blocked: true,
        tone: 'red',
        bannerTitle: 'Hiện quán không nhận đơn online',
        bannerText: storeSettings.closedReason || 'Quán hiện đang tạm ngừng nhận đơn online. Vui lòng quay lại sau!',
        cartText: 'Hiện quán không nhận đơn online. Vui lòng quay lại sau!',
        btnLabel: 'Hiện quán không nhận đơn online',
        toastMsg: storeSettings.closedReason || 'Hiện quán không nhận đơn online.'
      };
    }

    let isOpenNow = storeSettings.isStoreOpen !== false;
    let remSec = Number(storeSettings.remainingSeconds) || 0;
    const nearLimitSec = (Number(storeSettings.nearCloseMinutes) || 30) * 60;

    if (typeof storeSettings.openAtMs === 'number' && typeof storeSettings.closeAtMs === 'number') {
      const nowMs = Date.now() + serverClockOffsetMs;
      if (nowMs < storeSettings.openAtMs || nowMs >= storeSettings.closeAtMs) {
        isOpenNow = false;
        remSec = 0;
      } else {
        isOpenNow = true;
        remSec = Math.max(1, Math.ceil((storeSettings.closeAtMs - nowMs) / 1000));
      }
    }

    if (!isOpenNow) {
      const closedMain = 'Quán hiện đã đóng cửa. Vui lòng quay lại sau!';
      return {
        state: 'closed',
        blocked: true,
        tone: 'red',
        bannerTitle: closedMain,
        bannerText: hoursSub,
        cartText: hoursSub ? `${closedMain} (${hoursSub})` : closedMain,
        btnLabel: 'Quán hiện đã đóng cửa',
        toastMsg: closedMain
      };
    }

    if (remSec > 0 && remSec <= nearLimitSec) {
      if (type === 'takeaway') {
        const msg = 'Hiện quán không nhận đơn online';
        return {
          state: 'takeaway-cutoff',
          blocked: true,
          tone: 'red',
          bannerTitle: msg,
          bannerText: todayHours
            ? `Ngừng nhận đơn mang đi trước giờ đóng cửa ${storeSettings.nearCloseMinutes || 30} phút (${hoursSub}).`
            : `Ngừng nhận đơn mang đi trước giờ đóng cửa ${storeSettings.nearCloseMinutes || 30} phút.`,
          cartText: msg,
          btnLabel: msg,
          toastMsg: msg
        };
      }
      const dineInMsg = `Quán đang sắp đến giờ đóng cửa. Còn lại ${formatRemainingTime(remSec)}`;
      return {
        state: 'dinein-near-close',
        blocked: false,
        tone: 'amber',
        bannerTitle: dineInMsg,
        bannerText: hoursSub,
        cartText: dineInMsg,
        btnLabel: null,
        toastMsg: ''
      };
    }

    return {
      state: 'open',
      blocked: false,
      tone: 'none',
      bannerTitle: '',
      bannerText: '',
      cartText: '',
      btnLabel: null,
      toastMsg: ''
    };
  }

  function applySubmitBtnState(win) {
    const submitBtn = document.getElementById('submitOrder');
    if (!submitBtn) return;
    const isBlocked = !!win.blocked;
    submitBtn.disabled = cart.items.length === 0 || isBlocked;
    const sig = isBlocked ? `blocked:${win.btnLabel}` : 'open';
    if (sig !== lastSubmitBtnSig) {
      lastSubmitBtnSig = sig;
      submitBtn.innerHTML = isBlocked
        ? `<i data-lucide="clock" class="h-4 w-4"></i> ${esc(win.btnLabel)}`
        : '<i data-lucide="send" class="h-4 w-4"></i> Đặt món ngay';
      renderIcons();
    }
  }

  function buildVietQrUrl(orderCode, amount) {
    const code = encodeURIComponent(storeSettings.bankCode || 'MB');
    const acc = encodeURIComponent(storeSettings.bankAccount || '');
    const addInfo = encodeURIComponent(`BLUEISLAND ${orderCode}`);
    const accName = encodeURIComponent(storeSettings.bankOwner || '');
    return `https://img.vietqr.io/image/${code}-${acc}-compact2.png?amount=${Math.max(0, Math.round(Number(amount) || 0))}&addInfo=${addInfo}&accountName=${accName}`;
  }

  function renderTransferHint() {
    const titleEl = document.getElementById('transferBankTitle');
    const infoEl = document.getElementById('transferBankInfo');
    if (titleEl) titleEl.textContent = `Chuyển khoản VietQR · ${storeSettings.bankName || storeSettings.bankCode}`;
    if (infoEl) {
      infoEl.innerHTML = `STK: <strong class="font-mono">${esc(storeSettings.bankAccount || 'Chưa cấu hình')}</strong> · ${esc(storeSettings.bankOwner || '')}`;
    }
  }

  function renderStoreOpenState(tickOnly = false) {
    const win = computeOrderWindowState(cart.type);
    const banner = document.getElementById('storeClosedBanner');
    const bannerIconWrap = document.getElementById('storeClosedIconWrap');
    const bannerTitle = document.getElementById('storeClosedTitle');
    const bannerText = document.getElementById('storeClosedText');
    const cartNote = document.getElementById('cartClosedNote');

    const showNotice = win.tone !== 'none';
    const isAmber = win.tone === 'amber';

    if (banner) {
      banner.classList.toggle('hidden', !showNotice);
      if (showNotice) {
        banner.className = isAmber
          ? 'mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 shadow-sm'
          : 'mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 shadow-sm';
      }
    }
    if (bannerIconWrap && showNotice) {
      bannerIconWrap.className = isAmber ? 'mt-0.5 shrink-0 text-amber-600' : 'mt-0.5 shrink-0 text-red-600';
    }
    if (bannerTitle) bannerTitle.textContent = win.bannerTitle;
    if (bannerText) {
      bannerText.className = isAmber
        ? 'mt-0.5 text-xs font-medium text-amber-800'
        : 'mt-0.5 text-xs font-medium text-red-700';
      bannerText.textContent = win.bannerText;
      bannerText.classList.toggle('hidden', !win.bannerText);
    }
    if (cartNote) {
      cartNote.classList.toggle('hidden', !showNotice);
      if (showNotice) {
        cartNote.className = isAmber
          ? 'mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 tabular-nums'
          : 'mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700';
      }
      cartNote.textContent = win.cartText;
    }

    applySubmitBtnState(win);

    const bannerSig = `${win.state}:${win.tone}`;
    if (!tickOnly) {
      renderCart();
    }
    if (bannerSig !== lastBannerSig) {
      lastBannerSig = bannerSig;
      renderIcons();
    }
  }

  async function loadStoreSettings() {
    try {
      const res = await fetch(`${API_BASE}/settings`);
      if (res.ok) {
        const data = await res.json();
        storeSettings = { ...storeSettings, ...data };
        if (typeof data.serverTimeMs === 'number') {
          serverClockOffsetMs = data.serverTimeMs - Date.now();
        }
      }
    } catch {
      /* giữ cấu hình mặc định nếu mất mạng */
    }
    renderTransferHint();
    renderStoreOpenState();
  }

  let qrPollTimer = null;
  function stopQrPoll() {
    if (qrPollTimer) {
      clearInterval(qrPollTimer);
      qrPollTimer = null;
    }
  }

  function renderQrModalContent(order) {
    const body = document.getElementById('qrModalBody');
    const codeEl = document.getElementById('qrOrderCodeText');
    if (!body) return;
    if (codeEl) codeEl.textContent = `Mã đơn: ${order.order_code}`;

    const isWaiting = order.status === 'waiting';
    if (!isWaiting) {
      stopQrPoll();
      const isCancelled = order.status === 'cancelled';
      body.innerHTML = `
        <div class="rounded-2xl border ${isCancelled ? 'border-red-200 bg-red-50' : 'border-emerald-200 bg-emerald-50'} p-5 text-center">
          <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full ${isCancelled ? 'bg-red-100 text-red-600' : 'bg-emerald-100 text-emerald-700'}">
            <i data-lucide="${isCancelled ? 'x-circle' : 'check-circle-2'}" class="h-7 w-7"></i>
          </div>
          <p class="mt-3 text-sm font-extrabold ${isCancelled ? 'text-red-800' : 'text-emerald-900'}">
            ${isCancelled ? 'Mã QR đã hết hiệu lực' : 'Đã xác nhận đơn — Mã QR đã hết hạn'}
          </p>
          <p class="mt-1 text-xs ${isCancelled ? 'text-red-700' : 'text-emerald-700'}">
            ${isCancelled ? 'Đơn hàng này đã bị huỷ, vui lòng không chuyển khoản theo mã cũ.' : 'Nhân viên đã xác nhận đơn của bạn. Mã QR này đã được khoá tự động.'}
          </p>
          <p class="mt-2 font-mono text-xs font-bold text-slate-600">Tổng tiền: ${fmtPrice(order.total)}</p>
        </div>`;
      renderIcons();
      return;
    }

    const qrUrl = buildVietQrUrl(order.order_code, order.total);
    body.innerHTML = `
      <div class="flex flex-col items-center text-center">
        <div class="overflow-hidden rounded-2xl border border-mist bg-white p-2 shadow-sm">
          <img src="${qrUrl}" alt="Mã VietQR thanh toán đơn ${esc(order.order_code)}" class="h-60 w-60 object-contain" />
        </div>
        <div class="mt-3 w-full rounded-2xl border border-mist bg-foam p-3 text-left text-xs space-y-1">
          <div class="flex justify-between gap-2"><span class="text-slate-500">Ngân hàng</span><strong class="text-deep">${esc(storeSettings.bankName || storeSettings.bankCode)}</strong></div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Số tài khoản</span><strong class="font-mono text-deep">${esc(storeSettings.bankAccount)}</strong></div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Chủ tài khoản</span><strong class="text-deep">${esc(storeSettings.bankOwner)}</strong></div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Số tiền</span><strong class="text-[#E63946] tabular-nums">${fmtPrice(order.total)}</strong></div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Nội dung CK</span><strong class="font-mono text-ocean">BLUEISLAND ${esc(order.order_code)}</strong></div>
        </div>
        <p class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-800 border border-amber-200">
          <i data-lucide="clock" class="h-3.5 w-3.5"></i> Đang chờ nhân viên xác nhận (mã QR tự hết hạn ngay sau khi xác nhận)
        </p>
      </div>`;
    renderIcons();
  }

  function openQrModal(order) {
    const modal = document.getElementById('qrPayModal');
    if (!modal) return;
    stopQrPoll();
    let current = { ...order };
    renderQrModalContent(current);
    if (!modal.open) modal.showModal();

    if (current.status === 'waiting') {
      qrPollTimer = setInterval(async () => {
        if (!modal.open) {
          stopQrPoll();
          return;
        }
        try {
          const res = await fetch(`${API_BASE}/orders/track?codes=${encodeURIComponent(current.order_code)}`);
          if (!res.ok) return;
          const rows = await res.json();
          const latest = rows[0];
          if (latest && latest.status !== current.status) {
            current.status = latest.status;
            renderQrModalContent(current);
            loadMyOrders(true);
            if (current.status !== 'waiting') {
              showToast('Nhân viên đã xác nhận đơn — Mã QR đã hết hạn.', 'success');
            }
          }
        } catch {
          /* bỏ qua lỗi mạng tạm thời */
        }
      }, 4000);
    }
  }

  document.getElementById('closeQrModalBtn')?.addEventListener('click', () => {
    stopQrPoll();
    document.getElementById('qrPayModal')?.close();
  });
  document.getElementById('qrPayModal')?.addEventListener('close', stopQrPoll);
  const cart = {
    type: 'dine-in',
    table: 'B01',
    studentId: '',
    customerName: '',
    address: '',
    phone: '',
    payMethod: 'cash',
    items: []
  };

  function initTableSelect() {
    const sel = document.getElementById('tableSelect');
    sel.innerHTML = Array.from({ length: 15 }, (_, i) => {
      const code = `B${String(i + 1).padStart(2, '0')}`;
      return `<option value="${code}">Bàn ${code}</option>`;
    }).join('');
    sel.addEventListener('change', (e) => {
      cart.table = e.target.value;
    });
  }

  function renderCategoryTabs() {
    const el = document.getElementById('catTabs');
    el.innerHTML = CATEGORIES.map(
      (c) => `
      <button type="button" role="tab" data-cat="${c.id}" aria-selected="${activeCat === c.id}"
        class="menu-tab shrink-0 whitespace-nowrap text-xs !px-3.5 !py-1.5">
        ${esc(c.label)}
      </button>`
    ).join('');
    el.querySelectorAll('[data-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        activeCat = b.dataset.cat;
        renderCategoryTabs();
        renderMenuGrid();
      });
    });
  }

  function renderMenuGrid() {
    const grid = document.getElementById('menuGrid');
    const emptyEl = document.getElementById('menuEmpty');
    const rawList = MENU[activeCat] || MENU.all || [];
    const q = stripVN(searchQuery.trim());
    const filtered = q ? rawList.filter((m) => stripVN(m.name).includes(q) || stripVN(m.desc).includes(q)) : rawList;

    emptyEl.classList.toggle('hidden', filtered.length > 0);
    grid.innerHTML = filtered
      .map(
        (item, idx) => `
      <article class="menu-card group cursor-pointer hover:border-ocean select-none" data-item-idx="${idx}">
        <div class="menu-img aspect-[4/3]">
          <img src="${esc(item.img || 'assets/images/logo.png')}" alt="${esc(item.name)}" loading="lazy" />
          ${item.tag
            ? `<span class="menu-tag !text-[#E63946] !bg-white/95 border border-[#E63946]/20 shadow-sm">${esc(item.tag)}</span>`
            : ''
          }
        </div>
        <div class="flex flex-1 flex-col justify-between p-3">
          <div>
            <h3 class="font-sans text-sm font-bold text-[#0623A4] group-hover:text-ocean line-clamp-1">${esc(item.name)}</h3>
            <p class="mt-1 font-sans text-xs text-slate-500 line-clamp-2">${esc(item.desc)}</p>
          </div>
          <div class="mt-3 flex items-center justify-between gap-1.5 pt-2 border-t border-mist/60">
            <span class="font-sans text-sm font-extrabold text-[#E63946] tabular-nums">${fmtPrice(item.price)}</span>
            <span class="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-shallow px-2.5 text-[11px] font-bold text-ocean group-hover:bg-ocean group-hover:text-white transition-colors">
              <i data-lucide="plus" class="h-3.5 w-3.5"></i> Chọn món
            </span>
          </div>
        </div>
      </article>`
      )
      .join('');

    grid.querySelectorAll('[data-item-idx]').forEach((card) => {
      card.addEventListener('click', () => {
        const item = filtered[Number(card.dataset.itemIdx)];
        if (item) openOptionModal(item);
      });
    });
    renderIcons();
  }

  async function loadMenuFromApi() {
    try {
      const res = await fetch(`${API_BASE}/menu`);
      if (!res.ok) return;
      const list = await res.json();
      if (!Array.isArray(list) || list.length === 0) return;
      const grouped = { all: [] };
      list.forEach((p) => {
        const item = {
          id: p.id,
          name: p.name,
          desc: p.description || '',
          price: Number(p.price) || 0,
          tag: p.tag || '',
          img: p.image_url || 'assets/images/logo.png',
          category: p.category_code || 'other'
        };
        if (!grouped[item.category]) grouped[item.category] = [];
        grouped[item.category].push(item);
        grouped.all.push(item);
      });
      Object.keys(MENU).forEach((k) => delete MENU[k]);
      Object.assign(MENU, grouped);
      renderMenuGrid();
    } catch {
      // fallback menu tĩnh
    }
  }

  /* ---------- Modal Tuỳ chọn Món ---------- */
  function openOptionModal(item) {
    const modal = document.getElementById('optionModal');
    const body = document.getElementById('optionModalBody');
    let size = 'M';
    let sugar = '100%';
    let ice = '100%';
    let qty = 1;
    const selectedToppings = new Set();

    const calcUnit = () => {
      let p = item.price + (size === 'L' ? 5000 : 0);
      TOPPINGS.forEach((t) => {
        if (selectedToppings.has(t.id)) p += t.price;
      });
      return p;
    };

    const updatePrice = () => {
      document.getElementById('optQtyText').textContent = String(qty);
      document.getElementById('optSubmitPrice').textContent = fmtPrice(calcUnit() * qty);
    };

    body.innerHTML = `
      <div class="flex items-start justify-between gap-3">
        <div>
          <h3 id="optionTitle" class="text-lg font-extrabold text-deep">${esc(item.name)}</h3>
          <p class="mt-0.5 text-xs text-slate-600">${esc(item.desc)}</p>
        </div>
        <button type="button" id="optCloseBtn" class="pos-icon-btn" aria-label="Đóng"><i data-lucide="x" class="h-4 w-4"></i></button>
      </div>

      <div class="mt-4 space-y-4">
        <div>
          <p class="pos-label">Kích cỡ (Size)</p>
          <div class="grid grid-cols-2 gap-2" id="optSizeGroup">
            <button type="button" data-size="M" class="rounded-xl border border-ocean bg-shallow/60 py-2 text-xs font-bold text-deep cursor-pointer">Size M (+0đ)</button>
            <button type="button" data-size="L" class="rounded-xl border border-mist bg-foam py-2 text-xs font-semibold text-slate-600 cursor-pointer">Size L (+5.000đ)</button>
          </div>
        </div>

        <div>
          <p class="pos-label">Mức đường</p>
          <div class="grid grid-cols-4 gap-1.5" id="optSugarGroup">
            ${['100%', '70%', '50%', '0%']
        .map(
          (s, i) => `<button type="button" data-sugar="${s}" class="rounded-xl border py-1.5 text-xs font-semibold cursor-pointer ${i === 0 ? 'border-ocean bg-shallow/60 font-bold text-deep' : 'border-mist bg-foam text-slate-600'
            }">${s}</button>`
        )
        .join('')}
          </div>
        </div>

        <div>
          <p class="pos-label">Mức đá</p>
          <div class="grid grid-cols-4 gap-1.5" id="optIceGroup">
            ${['100%', '70%', 'Ít đá', 'Nóng']
        .map(
          (ic, i) => `<button type="button" data-ice="${ic}" class="rounded-xl border py-1.5 text-xs font-semibold cursor-pointer ${i === 0 ? 'border-ocean bg-shallow/60 font-bold text-deep' : 'border-mist bg-foam text-slate-600'
            }">${ic}</button>`
        )
        .join('')}
          </div>
        </div>

        <div>
          <p class="pos-label">Topping thêm</p>
          <div class="grid grid-cols-2 gap-2" id="optToppingGroup">
            ${TOPPINGS.map(
          (t) => `<button type="button" data-tp="${t.id}" class="flex items-center justify-between rounded-xl border border-mist bg-foam px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <span>${esc(t.name)}</span>
                <span class="font-bold text-ocean tabular-nums">+${fmtPrice(t.price)}</span>
              </button>`
        ).join('')}
          </div>
        </div>

        <div class="flex items-center justify-between border-t border-mist pt-3">
          <div class="flex items-center gap-2">
            <button type="button" id="optQtyMinus" class="pos-icon-btn" aria-label="Giảm"><i data-lucide="minus" class="h-4 w-4"></i></button>
            <span id="optQtyText" class="w-6 text-center font-extrabold text-deep tabular-nums">1</span>
            <button type="button" id="optQtyPlus" class="pos-icon-btn" aria-label="Tăng"><i data-lucide="plus" class="h-4 w-4"></i></button>
          </div>
          <button type="button" id="optConfirmBtn" class="btn-primary px-5">
            Thêm vào đơn · <span id="optSubmitPrice" class="tabular-nums">${fmtPrice(item.price)}</span>
          </button>
        </div>
      </div>
    `;

    const bindGroup = (groupId, attr, onSelect) => {
      const grp = document.getElementById(groupId);
      grp.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          grp.querySelectorAll('button').forEach((b) => {
            b.className = 'rounded-xl border border-mist bg-foam py-1.5 text-xs font-semibold text-slate-600 cursor-pointer';
          });
          btn.className = 'rounded-xl border border-ocean bg-shallow/60 py-1.5 text-xs font-bold text-deep cursor-pointer';
          onSelect(btn.dataset[attr]);
          updatePrice();
        });
      });
    };

    bindGroup('optSizeGroup', 'size', (v) => (size = v));
    bindGroup('optSugarGroup', 'sugar', (v) => (sugar = v));
    bindGroup('optIceGroup', 'ice', (v) => (ice = v));

    document.querySelectorAll('#optToppingGroup [data-tp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.tp;
        if (selectedToppings.has(id)) {
          selectedToppings.delete(id);
          btn.classList.remove('border-ocean', 'bg-shallow/60');
        } else {
          selectedToppings.add(id);
          btn.classList.add('border-ocean', 'bg-shallow/60');
        }
        updatePrice();
      });
    });

    document.getElementById('optQtyMinus').addEventListener('click', () => {
      if (qty > 1) {
        qty--;
        updatePrice();
      }
    });
    document.getElementById('optQtyPlus').addEventListener('click', () => {
      qty++;
      updatePrice();
    });
    document.getElementById('optCloseBtn').addEventListener('click', () => modal.close());

    document.getElementById('optConfirmBtn').addEventListener('click', () => {
      const toppings = TOPPINGS.filter((t) => selectedToppings.has(t.id));
      const newItem = {
        id: item.id,
        product_id: Number(item.id) || null,
        name: item.name,
        unitPrice: calcUnit(),
        qty,
        size,
        sugar,
        ice,
        toppings
      };
      const keyOf = (it) => `${it.name}|${it.size}|${it.sugar}|${it.ice}|${it.toppings.map((t) => t.id).join(',')}`;
      const existing = cart.items.find((it) => keyOf(it) === keyOf(newItem));
      if (existing) existing.qty += newItem.qty;
      else cart.items.push(newItem);
      renderCart();
      modal.close();
      showToast(`Đã thêm ${qty}x ${item.name}`, 'success');
    });

    modal.showModal();
    renderIcons();
  }

  /* ---------- Đơn của bạn & Đặt món ---------- */
  function calcTotals() {
    const subtotal = cart.items.reduce((s, it) => s + it.unitPrice * it.qty, 0);
    const count = cart.items.reduce((s, it) => s + it.qty, 0);
    const hasStu = cart.type === 'dine-in' && cart.studentId.trim().length >= 3;
    const discount = hasStu ? Math.round(subtotal * 0.1) : 0;
    return { subtotal, discount, total: subtotal - discount, count };
  }

  function renderCart() {
    const itemsEl = document.getElementById('cartItems');
    const totalsEl = document.getElementById('cartTotals');
    const submitBtn = document.getElementById('submitOrder');
    const clearBtn = document.getElementById('clearCartBtn');
    const { subtotal, discount, total, count } = calcTotals();

    document.getElementById('mobileCartCount').textContent = `${count} món`;
    document.getElementById('mobileCartTotal').textContent = fmtPrice(total);

    if (cart.items.length === 0) {
      itemsEl.innerHTML = `<p class="rounded-xl border border-dashed border-mist bg-foam p-4 text-center text-xs text-slate-500">Chưa có món nào trong đơn. Hãy chọn đồ uống bên cạnh nhé!</p>`;
    } else {
      itemsEl.innerHTML = cart.items
        .map(
          (it, idx) => `
        <div class="rounded-xl border border-mist bg-foam p-2.5 text-xs">
          <div class="flex items-start justify-between gap-2">
            <span class="font-bold text-deep">${esc(it.name)} (Size ${it.size})</span>
            <span class="font-extrabold text-deep tabular-nums">${fmtPrice(it.unitPrice * it.qty)}</span>
          </div>
          <p class="mt-0.5 text-[11px] text-slate-600">Đường ${it.sugar} · Đá ${it.ice}${it.toppings.length ? ' · ' + it.toppings.map((t) => t.name).join(', ') : ''}</p>
          <div class="mt-2 flex items-center justify-between">
            <div class="flex items-center gap-1.5">
              <button type="button" data-cart-dec="${idx}" class="h-6 w-6 rounded-lg border border-mist bg-white font-bold cursor-pointer">-</button>
              <span class="w-5 text-center font-bold tabular-nums">${it.qty}</span>
              <button type="button" data-cart-inc="${idx}" class="h-6 w-6 rounded-lg border border-mist bg-white font-bold cursor-pointer">+</button>
            </div>
            <button type="button" data-cart-del="${idx}" class="text-red-500 hover:underline font-semibold cursor-pointer">Xoá</button>
          </div>
        </div>`
        )
        .join('');

      itemsEl.querySelectorAll('[data-cart-dec]').forEach((b) =>
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.cartDec);
          if (cart.items[idx].qty > 1) cart.items[idx].qty--;
          else cart.items.splice(idx, 1);
          renderCart();
        })
      );
      itemsEl.querySelectorAll('[data-cart-inc]').forEach((b) =>
        b.addEventListener('click', () => {
          cart.items[Number(b.dataset.cartInc)].qty++;
          renderCart();
        })
      );
      itemsEl.querySelectorAll('[data-cart-del]').forEach((b) =>
        b.addEventListener('click', () => {
          cart.items.splice(Number(b.dataset.cartDel), 1);
          renderCart();
        })
      );
    }

    totalsEl.innerHTML = `
      <div class="flex justify-between text-slate-600"><dt>Tạm tính (${count} món)</dt><dd class="font-semibold tabular-nums">${fmtPrice(subtotal)}</dd></div>
      ${discount > 0 ? `<div class="flex justify-between text-emerald-700"><dt>Ưu đãi SV (10%)</dt><dd class="font-semibold tabular-nums">-${fmtPrice(discount)}</dd></div>` : ''}
      <div class="flex justify-between border-t border-mist pt-2 text-base font-extrabold text-deep"><dt>Tổng thanh toán</dt><dd class="text-[#E63946] tabular-nums">${fmtPrice(total)}</dd></div>
    `;

    const win = computeOrderWindowState(cart.type);
    applySubmitBtnState(win);
    clearBtn.disabled = cart.items.length === 0;
  }

  async function submitOrder() {
    console.log('[submitOrder] Called, cart items:', cart.items.length);
    const win = computeOrderWindowState(cart.type);
    if (win.blocked) {
      showToast(win.toastMsg || 'Hiện không thể đặt đơn.', 'error');
      return;
    }
    if (cart.items.length === 0) return;
    const sess = getSession();

    if (cart.type === 'takeaway') {
      if (cart.phone.trim() && cart.phone.length !== 10) {
        showToast('Số điện thoại phải có đúng 10 chữ số', 'error');
        return;
      }
      if (!cart.phone.trim()) {
        showToast('Vui lòng nhập số điện thoại để giao hàng', 'error');
        return;
      }
    }

    const { discount, total } = calcTotals();
    const customerName = cart.type === 'takeaway' && cart.customerName.trim() ? cart.customerName.trim() : (sess?.name || 'Khách hàng').trim();

    const payload = {
      order_type: cart.type,
      table_code: cart.type === 'dine-in' ? cart.table : null,
      customer_name: customerName,
      student_id: cart.type === 'dine-in' ? cart.studentId.trim() || null : null,
      address: cart.type === 'takeaway' ? cart.address.trim() || null : null,
      phone_number: cart.type === 'takeaway' ? cart.phone.trim() || null : null,
      payment_method: cart.payMethod,
      cash_received: total,
      discount,
      items: cart.items.map((it) => {
        const opts = [];
        if (it.size === 'L') opts.push({ name: 'Size L', price: 5000 });
        if (it.sugar) opts.push({ name: `Đường ${it.sugar}`, price: 0 });
        if (it.ice) opts.push({ name: `Đá ${it.ice}`, price: 0 });
        (it.toppings || []).forEach((tp) => opts.push({ name: `Topping: ${tp.name}`, price: tp.price }));
        const matched = (MENU.all || []).find((m) => m.name === it.name && Number.isInteger(Number(m.id)));
        return {
          product_id: Number(it.product_id) || Number(it.id) || (matched ? Number(matched.id) : 0),
          quantity: Number(it.qty) || 1,
          options: opts
        };
      })
    };

    try {
      console.log('[submitOrder] Making API request to:', `${API_BASE}/orders`);
      const headers = { 'Content-Type': 'application/json' };
      if (sess?.token) headers.Authorization = `Bearer ${sess.token}`;

      const res = await fetch(`${API_BASE}/orders`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      console.log('[submitOrder] Response status:', res.status, 'Data:', data);
      if (!res.ok) {
        const msg = Array.isArray(data.detail) ? data.detail.map((d) => d.msg).join('; ') : data.detail;
        console.error('[submitOrder] Error:', msg || 'Không thể gửi đơn hàng.');
        throw new Error(msg || 'Không thể gửi đơn hàng.');
      }

      if (!sess || !sess.token) {
        const guestOrders = JSON.parse(localStorage.getItem(GUEST_ORDERS_KEY) || '[]');
        guestOrders.push({
          order_code: data.order_code,
          order_type: data.order_type,
          table_code: data.table_code,
          customer_name: data.customer_name,
          address: data.address,
          phone_number: data.phone_number,
          payment_method: data.payment_method,
          subtotal: data.subtotal,
          discount: data.discount,
          total: data.total,
          cash_received: data.cash_received,
          status: data.status,
          created_at: data.created_at,
          items: data.items
        });
        localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify(guestOrders));
      }

      cart.items = [];
      cart.studentId = '';
      cart.customerName = '';
      cart.address = '';
      cart.phone = '';
      renderCart();
      document.getElementById('studentId').value = '';
      document.getElementById('customerName').value = '';
      document.getElementById('customerAddress').value = '';
      document.getElementById('customerPhone').value = '';
      setMobileCartOpen(false);
      showToast(`Đặt món thành công! Mã đơn: ${data.order_code}`, 'success');
      if (data.payment_method === 'transfer') {
        openQrModal(data);
      } else if (sess?.token) {
        switchTab('orders');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  /* ---------- Đơn của tôi ---------- */
  function statusBadge(st) {
    const map = {
      waiting: { label: 'Chờ pha chế', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
      preparing: { label: 'Đang pha chế', cls: 'bg-sky-50 text-ocean border-sky-200' },
      ready: { label: 'Sẵn sàng nhận', cls: 'bg-indigo-50 text-[#0623A4] border-indigo-200' },
      completed: { label: 'Hoàn tất', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      cancelled: { label: 'Đã huỷ', cls: 'bg-red-50 text-red-700 border-red-200' }
    };
    const info = map[st] || { label: st, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
    return `<span class="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${info.cls}">${esc(info.label)}</span>`;
  }

  const ORDERS_POLL_MS = 20000; // tab "Đơn của tôi" tự làm mới mỗi 20 giây khi còn đơn đang xử lý
  let ordersSig = '';
  let ordersActive = false;
  /** silent = làm mới ngầm: không hiện "Đang tải", và không vẽ lại nếu trạng thái không đổi (tránh giật khi đang xem). */
  async function loadMyOrders(silent = false) {
    const body = document.getElementById('myOrdersBody');
    const badge = document.getElementById('myOrdersBadge');
    const sess = getSession();

    if (!sess || !sess.token) {
      let guestOrders = JSON.parse(localStorage.getItem(GUEST_ORDERS_KEY) || '[]');
      // Làm mới trạng thái các đơn đã đặt theo server (nhân viên đã pha / giao xong chưa); lỗi mạng thì dùng bản đã lưu.
      if (guestOrders.length > 0) {
        try {
          const codes = guestOrders.map((o) => o.order_code).join(',');
          const res = await fetch(`${API_BASE}/orders/track?codes=${encodeURIComponent(codes)}`);
          if (res.ok) {
            const latest = new Map((await res.json()).map((r) => [r.order_code, r.status]));
            guestOrders = guestOrders.map((o) => (latest.has(o.order_code) ? { ...o, status: latest.get(o.order_code) } : o));
            localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify(guestOrders));
          }
        } catch {
          /* không có mạng: giữ trạng thái đã lưu */
        }
      }
      if (guestOrders.length === 0) {
        ordersActive = false;
        badge.hidden = true;
        body.innerHTML = `
          <div class="rounded-2xl border border-dashed border-mist bg-white p-10 text-center">
            <p class="font-bold text-deep">Bạn chưa đặt món nào</p>
            <p class="mt-1 text-sm text-slate-600">Hãy chọn món yêu thích ở tab Đặt món hoặc <button type="button" id="ordersLoginBtn" class="font-semibold text-ocean hover:underline cursor-pointer">đăng nhập</button> để xem thêm đơn hàng.</p>
          </div>`;
        document.getElementById('ordersLoginBtn')?.addEventListener('click', () => openAuthModal('login'));
        return;
      }

      const activeCount = guestOrders.filter((o) => ['waiting', 'preparing', 'ready'].includes(o.status)).length;
      badge.textContent = String(activeCount);
      badge.hidden = activeCount === 0;
      ordersActive = activeCount > 0;
      const sig = guestOrders.map((o) => `${o.order_code}:${o.status}`).join('|');
      if (silent && sig === ordersSig) return;
      ordersSig = sig;

      body.innerHTML = `
        <div class="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="rounded-2xl border border-mist bg-white p-4 shadow-sea">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Tổng số đơn đã đặt</p>
            <p class="mt-1 text-xl font-extrabold text-deep tabular-nums">${guestOrders.length}</p>
          </div>
          <div class="rounded-2xl border border-mist bg-white p-4 shadow-sea">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Đơn đang xử lý</p>
            <p class="mt-1 text-xl font-extrabold text-ocean tabular-nums">${activeCount}</p>
          </div>
          <div class="rounded-2xl border border-mist bg-white p-4 shadow-sea">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Tổng chi tiêu</p>
            <p class="mt-1 text-xl font-extrabold text-[#E63946] tabular-nums">${fmtPrice(guestOrders.reduce((s, o) => s + (o.status !== 'cancelled' ? Number(o.total) || 0 : 0), 0))}</p>
          </div>
        </div>

        <div class="overflow-hidden rounded-2xl border border-mist bg-white shadow-sea">
          <div class="overflow-x-auto">
            <table class="pos-table">
              <caption class="sr-only">Danh sách đơn hàng của bạn</caption>
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Thời gian</th>
                  <th>Hình thức / Địa chỉ</th>
                  <th>Chi tiết món</th>
                  <th>Thanh toán</th>
                  <th class="text-right">Tổng tiền</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${guestOrders
                  .map((o) => {
                    const itemsText = (o.items || [])
                      .map((it) => {
                        const opts = Array.isArray(it.options)
                          ? it.options.map((x) => x.name).filter(Boolean).join(', ')
                          : '';
                        return `<div class="leading-snug"><span class="font-semibold text-deep">${it.quantity}x ${esc(it.name)}</span>${
                          opts ? `<span class="text-[11px] text-slate-500"> (${esc(opts)})</span>` : ''
                        }</div>`;
                      })
                      .join('');
                    const payHtml =
                      o.payment_method === 'transfer'
                        ? o.status === 'waiting'
                          ? `<div class="flex flex-col items-start gap-1">
                              <span class="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#0623A4]"><i data-lucide="qr-code" class="h-3 w-3"></i>Chuyển khoản</span>
                              <button type="button" data-open-qr="${esc(o.order_code)}" class="inline-flex items-center gap-1 rounded-lg bg-[#0623A4] px-2 py-1 text-[11px] font-bold text-white hover:bg-ocean cursor-pointer"><i data-lucide="qr-code" class="h-3 w-3"></i>Quét VietQR</button>
                            </div>`
                          : `<div class="flex flex-col items-start gap-0.5">
                              <span class="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#0623A4]"><i data-lucide="qr-code" class="h-3 w-3"></i>Chuyển khoản</span>
                              <span class="text-[10px] font-semibold text-slate-400">QR đã hết hạn</span>
                            </div>`
                        : `<span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700"><i data-lucide="banknote" class="h-3 w-3"></i>${o.order_type === 'takeaway' ? 'Thanh toán khi nhận hàng' : 'Tiền mặt'}</span>`;
                    const typeHtml = o.order_type === 'dine-in'
                      ? `Tại quán · Bàn ${esc(o.table_code || '')}`
                      : `Mang đi${o.phone_number ? ` · <span class="text-slate-600">${esc(o.phone_number)}</span>` : ''}${o.address ? `<br><span class="text-xs text-slate-500">${esc(o.address)}</span>` : ''}`;
                    return `
                      <tr class="!cursor-default">
                        <td class="whitespace-nowrap font-mono text-xs font-extrabold text-deep">${esc(o.order_code)}</td>
                        <td class="whitespace-nowrap text-xs text-slate-600 tabular-nums">${new Date(o.created_at).toLocaleString('vi-VN')}</td>
                        <td class="whitespace-nowrap text-xs font-bold text-deep">${typeHtml}</td>
                        <td class="min-w-[220px] space-y-1 text-xs">${itemsText}</td>
                        <td class="whitespace-nowrap">${payHtml}</td>
                        <td class="whitespace-nowrap text-right font-extrabold text-[#E63946] tabular-nums">${fmtPrice(o.total)}</td>
                        <td class="whitespace-nowrap">${statusBadge(o.status)}</td>
                      </tr>`;
          })
          .join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="mt-4 text-center text-xs text-slate-600">
          <button type="button" id="ordersLoginBtn" class="font-semibold text-ocean hover:underline cursor-pointer">Đăng nhập tài khoản</button> để xem thêm đơn hàng và quản lý tài khoản.
        </div>`;
      document.getElementById('ordersLoginBtn')?.addEventListener('click', () => openAuthModal('login'));
      body.querySelectorAll('[data-open-qr]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = guestOrders.find((x) => x.order_code === btn.dataset.openQr);
          if (found) openQrModal(found);
        });
      });
      renderIcons();
      return;
    }

    if (!silent) body.innerHTML = `<div class="rounded-2xl border border-mist bg-white p-8 text-center text-sm text-slate-500">Đang tải đơn hàng của bạn...</div>`;
    try {
      const res = await fetch(`${API_BASE}/customer/orders`, {
        headers: { Authorization: `Bearer ${sess.token}` }
      });
      if (!res.ok) throw new Error('Không tải được danh sách đơn.');
      const list = await res.json();
      const activeCount = list.filter((o) => ['waiting', 'preparing', 'ready'].includes(o.status)).length;
      badge.textContent = String(activeCount);
      badge.hidden = activeCount === 0;
      ordersActive = activeCount > 0;
      const sig = list.map((o) => `${o.order_code ?? o.id}:${o.status}`).join('|');
      if (silent && sig === ordersSig) return;
      ordersSig = sig;

      if (list.length === 0) {
        body.innerHTML = `
          <div class="rounded-2xl border border-dashed border-mist bg-white p-10 text-center">
            <p class="font-bold text-deep">Bạn chưa có đơn hàng nào</p>
            <p class="mt-1 text-sm text-slate-600">Hãy chọn món yêu thích ở tab Đặt món nhé!</p>
          </div>`;
        return;
      }

      const totalSpent = list
        .filter((o) => o.status !== 'cancelled')
        .reduce((s, o) => s + (Number(o.total) || 0), 0);

      body.innerHTML = `
        <div class="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="rounded-2xl border border-mist bg-white p-4 shadow-sea">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Tổng số đơn đã đặt</p>
            <p class="mt-1 text-xl font-extrabold text-deep tabular-nums">${list.length}</p>
          </div>
          <div class="rounded-2xl border border-mist bg-white p-4 shadow-sea">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Đơn đang xử lý</p>
            <p class="mt-1 text-xl font-extrabold text-ocean tabular-nums">${activeCount}</p>
          </div>
          <div class="rounded-2xl border border-mist bg-white p-4 shadow-sea">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Tổng chi tiêu</p>
            <p class="mt-1 text-xl font-extrabold text-[#E63946] tabular-nums">${fmtPrice(totalSpent)}</p>
          </div>
        </div>

        <div class="overflow-hidden rounded-2xl border border-mist bg-white shadow-sea">
          <div class="overflow-x-auto">
            <table class="pos-table">
              <caption class="sr-only">Danh sách đơn hàng của bạn</caption>
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Thời gian</th>
                  <th>Hình thức / Bàn</th>
                  <th>Chi tiết món</th>
                  <th>Thanh toán</th>
                  <th class="text-right">Tổng tiền</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${list
                  .map((o) => {
                    const itemsText = (o.items || [])
                      .map((it) => {
                        const opts = Array.isArray(it.options)
                          ? it.options.map((x) => x.name).filter(Boolean).join(', ')
                          : '';
                        return `<div class="leading-snug"><span class="font-semibold text-deep">${it.quantity}x ${esc(it.name)}</span>${
                          opts ? `<span class="text-[11px] text-slate-500"> (${esc(opts)})</span>` : ''
                        }</div>`;
                      })
                      .join('');
                    const payHtml =
                      o.payment_method === 'transfer'
                        ? o.status === 'waiting'
                          ? `<div class="flex flex-col items-start gap-1">
                              <span class="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#0623A4]"><i data-lucide="qr-code" class="h-3 w-3"></i>Chuyển khoản</span>
                              <button type="button" data-open-qr="${esc(o.order_code)}" class="inline-flex items-center gap-1 rounded-lg bg-[#0623A4] px-2 py-1 text-[11px] font-bold text-white hover:bg-ocean cursor-pointer"><i data-lucide="qr-code" class="h-3 w-3"></i>Quét VietQR</button>
                            </div>`
                          : `<div class="flex flex-col items-start gap-0.5">
                              <span class="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#0623A4]"><i data-lucide="qr-code" class="h-3 w-3"></i>Chuyển khoản</span>
                              <span class="text-[10px] font-semibold text-slate-400">QR đã hết hạn</span>
                            </div>`
                        : `<span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700"><i data-lucide="banknote" class="h-3 w-3"></i>${o.order_type === 'takeaway' ? 'Thanh toán khi nhận hàng' : 'Tiền mặt'}</span>`;
                    return `
                      <tr class="!cursor-default">
                        <td class="whitespace-nowrap font-mono text-xs font-extrabold text-deep">${esc(o.order_code)}</td>
                        <td class="whitespace-nowrap text-xs text-slate-600 tabular-nums">${new Date(o.created_at).toLocaleString('vi-VN')}</td>
                        <td class="whitespace-nowrap text-xs font-bold text-deep">${o.order_type === 'dine-in' ? `Tại quán · Bàn ${esc(o.table_code || '')}` : 'Mang đi'}</td>
                        <td class="min-w-[220px] space-y-1 text-xs">${itemsText}</td>
                        <td class="whitespace-nowrap">${payHtml}</td>
                        <td class="whitespace-nowrap text-right font-extrabold text-[#E63946] tabular-nums">${fmtPrice(o.total)}</td>
                        <td class="whitespace-nowrap">${statusBadge(o.status)}</td>
                      </tr>`;
          })
          .join('')}
              </tbody>
            </table>
          </div>
        </div>`;
      body.querySelectorAll('[data-open-qr]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = list.find((x) => x.order_code === btn.dataset.openQr);
          if (found) openQrModal(found);
        });
      });
      renderIcons();
    } catch (err) {
      body.innerHTML = `<div class="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">${esc(err.message)}</div>`;
    }
  }

  /* ---------- Events & Mobile Cart ---------- */
  document.getElementById('menuSearch').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderMenuGrid();
  });

  document.querySelectorAll('#serviceTypeSeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      cart.type = btn.dataset.type;
      document.querySelectorAll('#serviceTypeSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      document.getElementById('tableSelectWrap').classList.toggle('hidden', cart.type !== 'dine-in');
      document.getElementById('dineInFields').classList.toggle('hidden', cart.type !== 'dine-in');
      document.getElementById('takeawayFields').classList.toggle('hidden', cart.type !== 'takeaway');
      const cashPayLabel = document.getElementById('cashPayLabel');
      if (cashPayLabel) {
        cashPayLabel.textContent = cart.type === 'takeaway' ? 'Thanh toán khi nhận hàng' : 'Tiền mặt tại quầy';
      }
      renderStoreOpenState();
    });
  });

  document.querySelectorAll('#payMethodSeg button').forEach((btn) => {
    btn.addEventListener('click', () => {
      cart.payMethod = btn.dataset.pay;
      document.querySelectorAll('#payMethodSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      document.getElementById('transferHint').classList.toggle('hidden', cart.payMethod !== 'transfer');
    });
  });

  document.getElementById('studentId').addEventListener('input', (e) => {
    cart.studentId = e.target.value;
    renderCart();
  });

  document.getElementById('customerName').addEventListener('input', (e) => {
    cart.customerName = e.target.value;
  });

  document.getElementById('customerAddress').addEventListener('input', (e) => {
    cart.address = e.target.value;
  });

  document.getElementById('customerPhone').addEventListener('input', (e) => {
    cart.phone = e.target.value.replace(/\D/g, '').slice(0, 10);
    document.getElementById('customerPhone').value = cart.phone;
  });

  document.getElementById('submitOrder').addEventListener('click', submitOrder);
  document.getElementById('clearCartBtn').addEventListener('click', () => {
    cart.items = [];
    renderCart();
  });
  document.getElementById('refreshMyOrders').addEventListener('click', () => loadMyOrders());

  const cartPanel = document.getElementById('cartPanel');
  const cartOverlay = document.getElementById('cartOverlay');
  const cartBar = document.getElementById('cartBar');
  function setMobileCartOpen(open) {
    cartPanel.classList.toggle('is-open', open);
    cartOverlay.classList.toggle('is-open', open);
    cartBar.setAttribute('aria-expanded', String(open));
  }
  cartBar.addEventListener('click', () => setMobileCartOpen(true));
  document.getElementById('cartClose').addEventListener('click', () => setMobileCartOpen(false));
  cartOverlay.addEventListener('click', () => setMobileCartOpen(false));

  /* ---------- Init ---------- */
  renderAuthHeader();
  initTableSelect();
  renderCategoryTabs();
  renderMenuGrid();
  renderCart();
  loadStoreSettings();
  loadToppingsFromApi();
  loadMenuFromApi();
  const initialHashTab = window.location.hash.replace(/^#/, '');
  if (VALID_CUST_TABS.has(initialHashTab)) {
    switchTab(initialHashTab, false);
  } else {
    if (getSession()?.token || JSON.parse(localStorage.getItem(GUEST_ORDERS_KEY) || '[]').length > 0) {
      loadMyOrders();
    }
  }
  setInterval(() => {
    if (document.hidden || !ordersActive || document.getElementById('panelOrders').hidden) return;
    loadMyOrders(true);
  }, ORDERS_POLL_MS);
  setInterval(() => {
    if (!document.hidden) loadStoreSettings();
  }, 60000);
  setInterval(() => {
    if (!document.hidden) renderStoreOpenState(true);
  }, 1000);
  renderIcons();
})();
