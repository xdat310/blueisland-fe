/* =========================================================
   BlueIsland Coffee – interactions
   ========================================================= */
(function () {
  'use strict';

  const U = (id, w = 700) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=75`;

  /* ---------- Menu data: tải từ Backend API (fallback sang menu-data.js) ---------- */
  const API_BASE = window.BI_API_BASE || (['127.0.0.1', 'localhost'].includes(window.location.hostname) && window.location.port !== '8000' ? 'http://127.0.0.1:8000/api' : '/api');
  const MENU = Object.assign({ all: [] }, window.BI_MENU || {});

  const fmtPrice = (n) => n.toLocaleString('vi-VN') + 'đ';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- Image fallback: hide broken images, gradient bg shows ---------- */
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG') t.style.visibility = 'hidden';
  }, true);

  /* ---------- Mobile menu ---------- */
  const toggle = document.getElementById('menuToggle');
  const mobileMenu = document.getElementById('mobileMenu');
  const setMobile = (open) => {
    mobileMenu.classList.toggle('hidden', !open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu');
    toggle.innerHTML = `<i data-lucide="${open ? 'x' : 'menu'}" class="h-6 w-6"></i>`;
    renderIcons();
  };
  toggle.addEventListener('click', () => setMobile(mobileMenu.classList.contains('hidden')));
  mobileMenu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMobile(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !mobileMenu.classList.contains('hidden')) setMobile(false); });

  /* ---------- Navbar shadow + active link ---------- */
  const navbar = document.getElementById('navbar');
  const onScroll = () => navbar.classList.toggle('is-scrolled', window.scrollY > 24);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const navLinks = document.querySelectorAll('.nav-link');
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      navLinks.forEach((l) => l.classList.toggle('is-active', l.getAttribute('href') === '#' + en.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('main section[id]').forEach((s) => spy.observe(s));

  /* ---------- Menu tabs & Render từng ô món (Card View + Phân trang 2 hàng x 4 món) ---------- */
  const grid = document.getElementById('menuGrid');
  const pagination = document.getElementById('menuPagination');
  const tabs = document.querySelectorAll('.menu-tab');
  const PAGE_SIZE = 8; // 2 hàng x 4 món
  let currentCat = 'all';
  let currentPage = 1;

  if (grid && tabs.length > 0) {
    function renderMenu(cat, page = 1) {
      currentCat = cat;
      const list = MENU[cat] || MENU.all || [];
      const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
      currentPage = Math.min(Math.max(1, page), totalPages);

      const startIdx = (currentPage - 1) * PAGE_SIZE;
      const pageItems = list.slice(startIdx, startIdx + PAGE_SIZE);

      grid.innerHTML = pageItems.map((item, i) => `
        <article class="menu-card group hover:border-[#0623A4]/30" style="animation-delay:${i * 45}ms">
          <div class="menu-img">
            <img src="${item.img}" alt="${esc(item.name)}" loading="lazy" />
            ${item.tag ? `<span class="menu-tag !text-[#E63946] !bg-white/95 border border-[#E63946]/20 shadow-sm">${esc(item.tag)}</span>` : ''}
          </div>
          <div class="flex flex-1 flex-col p-5">
            <div class="flex items-start justify-between gap-3">
              <h3 class="text-base font-bold text-[#0623A4] group-hover:text-ocean transition-colors">${esc(item.name)}</h3>
              <span class="menu-price text-[#E63946] font-extrabold text-base">${fmtPrice(item.price)}</span>
            </div>
            <p class="mt-2 text-xs leading-relaxed text-slate-600 line-clamp-2">${esc(item.desc)}</p>
          </div>
        </article>`).join('');

      if (pagination) {
        if (totalPages <= 1) {
          pagination.innerHTML = '';
          pagination.classList.add('hidden');
        } else {
          pagination.classList.remove('hidden');
          const pageButtons = Array.from({ length: totalPages }, (_, idx) => {
            const p = idx + 1;
            const active = p === currentPage;
            return `<button type="button" data-page="${p}" aria-label="Trang ${p}" aria-current="${active ? 'page' : 'false'}"
              class="h-10 w-10 rounded-full text-sm font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-[#0623A4] text-white shadow-sm'
                  : 'border border-mist bg-white text-slate-600 hover:border-[#0623A4] hover:text-[#0623A4]'
              }">${p}</button>`;
          }).join('');

          pagination.innerHTML = `
            <button type="button" id="menuPrevBtn" ${currentPage === 1 ? 'disabled' : ''}
              class="inline-flex items-center gap-1.5 rounded-full border border-mist bg-white px-4 py-2 text-sm font-semibold text-[#0623A4] transition-all cursor-pointer hover:border-[#0623A4] hover:bg-foam disabled:opacity-40 disabled:pointer-events-none">
              <i data-lucide="chevron-left" class="h-4 w-4"></i> Trước
            </button>
            <div class="flex items-center gap-1.5">${pageButtons}</div>
            <button type="button" id="menuNextBtn" ${currentPage === totalPages ? 'disabled' : ''}
              class="inline-flex items-center gap-1.5 rounded-full bg-[#0623A4] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all cursor-pointer hover:bg-[#0623A4]/90 disabled:opacity-40 disabled:pointer-events-none">
              Xem tiếp <i data-lucide="chevron-right" class="h-4 w-4"></i>
            </button>
          `;

          const prevBtn = document.getElementById('menuPrevBtn');
          const nextBtn = document.getElementById('menuNextBtn');
          if (prevBtn) prevBtn.addEventListener('click', () => renderMenu(currentCat, currentPage - 1));
          if (nextBtn) nextBtn.addEventListener('click', () => renderMenu(currentCat, currentPage + 1));
          pagination.querySelectorAll('[data-page]').forEach((btn) => {
            btn.addEventListener('click', () => renderMenu(currentCat, Number(btn.dataset.page)));
          });
          renderIcons();
        }
      }
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => {
        tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
        renderMenu(tab.dataset.cat, 1);
      });
      tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const next = tabs[(idx + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        next.focus();
        next.click();
      });
    });
    renderMenu('all', 1);

    // Đồng bộ thực đơn mới nhất từ Backend MySQL (thêm/sửa/ẩn món từ Admin)
    (async () => {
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
            img: p.image_url || 'assets/images/logo.png'
          };
          const cat = p.category_code || 'other';
          if (!grouped[cat]) grouped[cat] = [];
          grouped[cat].push(item);
          grouped.all.push(item);
        });
        Object.keys(MENU).forEach((k) => delete MENU[k]);
        Object.assign(MENU, grouped);
        renderMenu(currentCat, currentPage);
      } catch {
        // Giữ menu tĩnh nếu backend chưa chạy
      }
    })();
  }

  /* ---------- Gallery lightbox ---------- */
  const items = Array.from(document.querySelectorAll('.gallery-item'));
  const lb = document.getElementById('lightbox');
  const lbImg = document.getElementById('lightboxImg');
  const lbCap = document.getElementById('lightboxCaption');
  let current = 0;

  function showItem(i) {
    current = (i + items.length) % items.length;
    const img = items[current].querySelector('img');
    lbImg.src = img.src.replace(/w=\d+/, 'w=1600');
    lbImg.alt = img.alt;
    lbCap.textContent = items[current].dataset.caption || img.alt;
  }
  items.forEach((btn, i) => btn.addEventListener('click', () => {
    showItem(i);
    if (typeof lb.showModal === 'function') lb.showModal();
  }));
  document.getElementById('lightboxPrev').addEventListener('click', () => showItem(current - 1));
  document.getElementById('lightboxNext').addEventListener('click', () => showItem(current + 1));
  document.getElementById('lightboxClose').addEventListener('click', () => lb.close());
  lb.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });
  lb.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') showItem(current - 1);
    if (e.key === 'ArrowRight') showItem(current + 1);
  });

  /* ---------- Opening hours & live status ---------- */
  const HOURS = { 0: ['08:00', '21:00'], 1: ['07:00', '21:30'], 2: ['07:00', '21:30'], 3: ['07:00', '21:30'], 4: ['07:00', '21:30'], 5: ['07:00', '21:30'], 6: ['07:00', '21:30'] };
  let storeAcceptingOrders = true;
  const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };

  function updateStatus() {
    const now = new Date();
    const day = now.getDay();
    const mins = now.getHours() * 60 + now.getMinutes();
    const [open, close] = HOURS[day];
    const inHours = mins >= toMin(open) && mins < toMin(close);
    const isOpen = storeAcceptingOrders && inHours;

    const pill = document.getElementById('openStatus');
    const text = document.getElementById('openStatusText');
    pill.classList.toggle('is-open', isOpen);
    pill.classList.toggle('is-closed', !isOpen);
    if (!storeAcceptingOrders) {
      text.textContent = 'Tạm ngừng nhận đơn';
    } else if (isOpen) {
      text.textContent = `Đang mở · đến ${close}`;
    } else {
      const next = mins < toMin(open) ? open : HOURS[(day + 1) % 7][0];
      text.textContent = `Đã đóng · mở lúc ${next}`;
    }

    document.querySelectorAll('#hoursTable tr').forEach((tr) => {
      tr.classList.toggle('is-today', tr.dataset.days.split(',').map(Number).includes(day));
    });
  }
  updateStatus();
  setInterval(updateStatus, 60 * 1000);

  /* ---------- Đồng bộ thông tin quán từ Admin Settings (/api/settings) ---------- */
  function parseHourRange(str) {
    const m = String(str || '').match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
    return m ? [m[1].padStart(5, '0'), m[2].padStart(5, '0')] : null;
  }

  async function loadStoreSettings() {
    try {
      const res = await fetch(`${API_BASE}/settings`);
      if (!res.ok) return;
      const s = await res.json();

      const brandEl = document.getElementById('storeBrandName');
      const addrEl = document.getElementById('storeAddressText');
      const phoneEl = document.getElementById('storePhoneLink');
      const emailEl = document.getElementById('storeEmailLink');
      const wkEl = document.getElementById('storeWeekdayHours');
      const sunEl = document.getElementById('storeSundayHours');
      const mapEl = document.getElementById('storeMapIframe');
      const dirEl = document.getElementById('storeDirectionLink');

      if (brandEl && s.storeName) brandEl.textContent = s.storeName;
      if (addrEl && s.address) addrEl.textContent = s.address;
      if (phoneEl && s.phone) {
        phoneEl.textContent = s.phone;
        phoneEl.href = `tel:${s.phone.replace(/\s+/g, '')}`;
      }
      if (emailEl && s.email) {
        emailEl.textContent = s.email;
        emailEl.href = `mailto:${s.email}`;
      }
      if (wkEl && s.openHours) wkEl.textContent = s.openHours.replace(/\s*-\s*/, ' – ');
      if (sunEl && s.sundayHours) sunEl.textContent = s.sundayHours.replace(/\s*-\s*/, ' – ');
      if (s.address) {
        const q = encodeURIComponent(s.address);
        if (mapEl) mapEl.src = `https://www.google.com/maps?q=${q}&output=embed`;
        if (dirEl) dirEl.href = `https://www.google.com/maps/dir/?api=1&destination=${q}`;
      }

      const wkRange = parseHourRange(s.openHours);
      if (wkRange) {
        for (let d = 1; d <= 6; d++) HOURS[d] = wkRange;
      }
      const sunRange = parseHourRange(s.sundayHours);
      if (sunRange) HOURS[0] = sunRange;
      storeAcceptingOrders = s.isAcceptingOrders !== false;
      updateStatus();
    } catch {
      /* giữ thông tin mặc định trên HTML nếu không kết nối được API */
    }
  }
  loadStoreSettings();

  /* ---------- Scroll reveal ---------- */
  const reveal = new IntersectionObserver((entries, obs) => {
    entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('is-visible'); obs.unobserve(en.target); }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal').forEach((el) => reveal.observe(el));

  /* ---------- Auth & User Management (Ready for Backend) ---------- */
  const authModal = document.getElementById('authModal');
  const authBtnDesktop = document.getElementById('authBtnDesktop');
  const authBtnMobile = document.getElementById('authBtnMobile');
  const authModalClose = document.getElementById('authModalClose');
  const tabLogin = document.getElementById('tabLogin');
  const tabRegister = document.getElementById('tabRegister');
  const formLogin = document.getElementById('formLogin');
  const formRegister = document.getElementById('formRegister');
  const switchToRegister = document.getElementById('switchToRegister');
  const switchToLogin = document.getElementById('switchToLogin');

  function getInitials(name) {
    if (!name) return 'SV';
    const parts = name.trim().split(/\s+/);
    return parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
  }

  function getCurrentUser() {
    try {
      const data = localStorage.getItem('blueisland_user');
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  function setCurrentUser(user) {
    if (user) {
      localStorage.setItem('blueisland_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('blueisland_user');
    }
    updateAuthUI();
  }

  function setAuthTab(isRegister) {
    tabLogin.classList.toggle('is-active', !isRegister);
    tabLogin.classList.toggle('text-slate-600', isRegister);
    tabLogin.setAttribute('aria-selected', String(!isRegister));

    tabRegister.classList.toggle('is-active', isRegister);
    tabRegister.classList.toggle('text-slate-600', !isRegister);
    tabRegister.setAttribute('aria-selected', String(isRegister));

    formLogin.classList.toggle('hidden', isRegister);
    formRegister.classList.toggle('hidden', !isRegister);
  }

  if (tabLogin && tabRegister) {
    tabLogin.addEventListener('click', () => setAuthTab(false));
    tabRegister.addEventListener('click', () => setAuthTab(true));
  }
  if (switchToRegister) switchToRegister.addEventListener('click', () => setAuthTab(true));
  if (switchToLogin) switchToLogin.addEventListener('click', () => setAuthTab(false));

  function openAuthModal(isRegister = false) {
    setAuthTab(isRegister);
    if (typeof authModal.showModal === 'function') authModal.showModal();
    renderIcons();
  }
  if (authBtnDesktop) authBtnDesktop.addEventListener('click', () => openAuthModal(false));
  if (authBtnMobile) authBtnMobile.addEventListener('click', () => openAuthModal(false));
  if (authModalClose) authModalClose.addEventListener('click', () => authModal.close());
  if (authModal) {
    authModal.addEventListener('click', (e) => { if (e.target === authModal) authModal.close(); });
  }

  const reviewPromptLoginBtn = document.getElementById('reviewPromptLoginBtn');
  if (reviewPromptLoginBtn) reviewPromptLoginBtn.addEventListener('click', () => openAuthModal(false));

  // Tự động mở modal đăng nhập nếu có tham số ?auth=login hoặc ?login=1
  try {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('auth') === 'login' || urlParams.get('login') === '1') {
      setTimeout(() => openAuthModal(false), 150);
    }
  } catch {
    // ignore
  }

  /* ---------- Danh mục tài khoản nhân viên (Đã xóa dữ liệu mẫu - Sẵn sàng kết nối Backend API) ---------- */
  // Form submit: Đăng nhập (Dùng chung cho Khách hàng, Nhân viên & Admin qua Backend FastAPI)
  if (formLogin) {
    formLogin.addEventListener('submit', async (e) => {
      e.preventDefault();
      const loginErrorMsg = document.getElementById('loginErrorMsg');
      if (loginErrorMsg) loginErrorMsg.classList.add('hidden');

      const loginId = document.getElementById('loginEmail').value.trim();
      const loginPin = document.getElementById('loginPassword').value.trim();

      try {
        const response = await fetch(`${API_BASE}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: loginId, password: loginPin })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.detail || data.message || 'Tài khoản hoặc mật khẩu không chính xác!');
        }

        const token = data.token || data.access_token;

        if (data.role === 'admin') {
          const adminSession = {
            code: data.staffProfile?.code || data.user?.employee_code || 'ADMIN',
            name: data.staffProfile?.name || data.user?.full_name || 'Quản trị viên',
            role: 'admin',
            token
          };
          localStorage.setItem('bi_pos_session', JSON.stringify(adminSession));
          authModal.close();
          formLogin.reset();
          window.location.href = 'admin.html';
          return;
        }

        if (data.isStaff || data.role === 'staff') {
          const staffSession = {
            code: data.staffProfile?.code || data.user?.employee_code || loginId.toUpperCase(),
            name: data.staffProfile?.name || data.user?.full_name || loginId,
            role: 'staff',
            shift: data.staffProfile?.shift || 'Toàn thời gian',
            token,
            startedAt: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
            startedAtTs: Date.now()
          };
          localStorage.setItem('bi_pos_session', JSON.stringify(staffSession));
          setCurrentUser({
            name: staffSession.name,
            code: staffSession.code,
            userRole: `Nhân viên (${staffSession.code})`,
            email: data.staffProfile?.email || `${staffSession.code.toLowerCase()}@blueisland.vn`,
            isStaff: true
          });
          authModal.close();
          formLogin.reset();
          window.location.href = 'staff.html';
          return;
        }

        const userName = data.user?.full_name || data.user?.name || data.user?.username || loginId;
        const customerSession = {
          name: userName,
          email: data.user?.email || loginId,
          role: data.role || 'customer',
          userRole: 'Thành viên BlueIsland',
          isStaff: false,
          token
        };
        localStorage.setItem('bi_pos_session', JSON.stringify(customerSession));
        setCurrentUser(customerSession);
        authModal.close();
        formLogin.reset();
        window.location.href = 'customer.html';
      } catch (err) {
        const msg = err.message === 'Failed to fetch'
          ? 'Không thể kết nối tới Backend (http://127.0.0.1:8000). Vui lòng kiểm tra server đã chạy chưa.'
          : err.message;
        if (loginErrorMsg) {
          loginErrorMsg.textContent = msg;
          loginErrorMsg.classList.remove('hidden');
        } else {
          alert(msg);
        }
      }
    });
  }

  // Kết thúc xử lý đăng nhập

  // Form submit: Đăng ký (CHỈ dành cho khách hàng - gọi Backend API)
  if (formRegister) {
    formRegister.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('regName')?.value.trim() || '';
      const username = document.getElementById('regUsername')?.value.trim().toLowerCase() || '';
      const email = document.getElementById('regEmail')?.value.trim() || '';
      const password = document.getElementById('regPassword')?.value.trim() || '';

      if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
        alert('Tên đăng nhập phải dài 3–30 ký tự, viết liền không dấu (chỉ gồm chữ, số, _, ., -).');
        return;
      }

      // Ngăn chặn giả mạo tài khoản nhân viên qua biểu mẫu đăng ký
      const checkStr = `${name} ${username} ${email}`.toUpperCase();
      if (/(NV\d{2,4}|ADMIN)/i.test(checkStr)) {
        alert('Tài khoản nhân viên do Admin cấp riêng và không thể tự đăng ký qua biểu mẫu khách hàng!');
        return;
      }

      try {
        const response = await fetch(`${API_BASE}/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ full_name: name, username, email: email || null, password })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.detail || data.message || 'Không thể đăng ký tài khoản.');
        }

        const token = data.token || data.access_token;
        const customerSession = {
          name: data.user?.full_name || name,
          email: data.user?.email || email,
          role: 'customer',
          userRole: 'Thành viên BlueIsland',
          isStaff: false,
          token
        };
        localStorage.setItem('bi_pos_session', JSON.stringify(customerSession));
        setCurrentUser(customerSession);
        authModal.close();
        formRegister.reset();
        window.location.href = 'customer.html';
      } catch (err) {
        const msg = err.message === 'Failed to fetch'
          ? 'Không thể kết nối tới Backend (http://127.0.0.1:8000). Vui lòng kiểm tra server đã chạy chưa.'
          : err.message;
        alert(msg);
      }
    });
  }

  function updateAuthUI() {
    const user = getCurrentUser();
    const userNavDesktop = document.getElementById('userNavDesktop');
    const userNavMobile = document.getElementById('userNavMobile');
    const reviewLoginPrompt = document.getElementById('reviewLoginPrompt');
    const reviewForm = document.getElementById('reviewForm');

    if (user) {
      const initials = getInitials(user.name);
      // Desktop Nav
      if (userNavDesktop) {
        userNavDesktop.innerHTML = `
          <div class="flex items-center gap-2">
            ${user.isStaff ? `
              <a href="staff.html" class="inline-flex items-center gap-1.5 rounded-full bg-ocean px-3 py-1 text-xs font-bold text-white hover:bg-deep transition-colors shadow-sm">
                <i data-lucide="layout-dashboard" class="h-3.5 w-3.5"></i> Màn hình POS
              </a>` : `
              <a href="customer.html" class="inline-flex items-center gap-1.5 rounded-full bg-ocean px-3 py-1 text-xs font-bold text-white hover:bg-deep transition-colors shadow-sm">
                <i data-lucide="shopping-bag" class="h-3.5 w-3.5"></i> Đặt món
              </a>`}
            <div class="flex items-center gap-2 rounded-full border border-mist bg-white px-3 py-1 shadow-sm">
              <span class="avatar !w-7 !h-7 !text-xs">${esc(initials)}</span>
              <span class="text-xs font-bold text-deep max-w-[120px] truncate">${esc(user.name)}</span>
              <button type="button" id="logoutBtnDesktop" class="ml-1 text-slate-400 hover:text-red-500 cursor-pointer p-0.5" title="Đăng xuất">
                <i data-lucide="log-out" class="h-3.5 w-3.5"></i>
              </button>
            </div>
          </div>`;
        document.getElementById('logoutBtnDesktop')?.addEventListener('click', () => {
          localStorage.removeItem('bi_pos_session');
          setCurrentUser(null);
        });
      }
      // Mobile Nav
      if (userNavMobile) {
        userNavMobile.innerHTML = `
          <div class="flex flex-col gap-2 p-2 rounded-2xl bg-foam">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2.5">
                <span class="avatar !w-8 !h-8 !text-xs">${esc(initials)}</span>
                <div>
                  <p class="text-xs font-bold text-deep">${esc(user.name)}</p>
                  <p class="text-[10px] text-slate-500">${esc(user.userRole || user.email)}</p>
                </div>
              </div>
              <button type="button" id="logoutBtnMobile" class="text-xs text-red-500 font-semibold px-2 py-1 hover:bg-white rounded-lg cursor-pointer">
                Đăng xuất
              </button>
            </div>
            ${user.isStaff ? `<a href="staff.html" class="flex items-center justify-center gap-1.5 w-full py-1.5 rounded-xl bg-ocean text-xs font-bold text-white hover:bg-deep"><i data-lucide="layout-dashboard" class="h-3.5 w-3.5"></i> Mở giao diện POS nhân viên</a>` : `<a href="customer.html" class="flex items-center justify-center gap-1.5 w-full py-1.5 rounded-xl bg-ocean text-xs font-bold text-white hover:bg-deep"><i data-lucide="shopping-bag" class="h-3.5 w-3.5"></i> Đặt món online</a>`}
          </div>`;
        document.getElementById('logoutBtnMobile')?.addEventListener('click', () => {
          localStorage.removeItem('bi_pos_session');
          setCurrentUser(null);
        });
      }
      // Review Area
      if (reviewLoginPrompt) reviewLoginPrompt.classList.add('hidden');
      if (reviewForm) {
        reviewForm.classList.remove('hidden');
        document.getElementById('reviewUserAvatar').textContent = initials;
        document.getElementById('reviewUserName').textContent = user.name;
        document.getElementById('reviewUserSub').textContent = user.userRole || user.studentId || 'Thành viên BlueIsland';
      }
    } else {
      // Desktop Nav
      if (userNavDesktop) {
        userNavDesktop.innerHTML = `
          <button type="button" id="authBtnDesktop" class="btn-primary text-sm !px-4 !py-1.5 flex items-center gap-1.5 cursor-pointer">
            <i data-lucide="user" class="h-4 w-4"></i> Đăng nhập
          </button>`;
        document.getElementById('authBtnDesktop')?.addEventListener('click', () => openAuthModal(false));
      }
      // Mobile Nav
      if (userNavMobile) {
        userNavMobile.innerHTML = `
          <button type="button" id="authBtnMobile" class="btn-primary w-full justify-center text-sm py-2">
            <i data-lucide="user" class="h-4 w-4"></i> Đăng nhập / Đăng ký
          </button>`;
        document.getElementById('authBtnMobile')?.addEventListener('click', () => openAuthModal(false));
      }
      // Review Area
      if (reviewLoginPrompt) reviewLoginPrompt.classList.remove('hidden');
      if (reviewForm) reviewForm.classList.add('hidden');
    }
    renderIcons();
  }

  /* ---------- Real Reviews Management (Synced with Backend MySQL /api/reviews) ---------- */
  let cachedReviews = [];

  function getAuthToken() {
    const u = getCurrentUser();
    if (u?.token) return u.token;
    try {
      const sess = JSON.parse(localStorage.getItem('bi_pos_session') || 'null');
      return sess?.token || '';
    } catch {
      return '';
    }
  }

  function fmtReviewDate(raw) {
    if (!raw) return '';
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? String(raw) : d.toLocaleDateString('vi-VN');
  }

  async function loadReviewsFromApi() {
    try {
      const res = await fetch(`${API_BASE}/reviews`);
      if (res.ok) {
        const list = await res.json();
        cachedReviews = Array.isArray(list) ? list : [];
      }
    } catch {
      /* giữ danh sách hiện có nếu lỗi mạng */
    }
    renderReviews();
  }

  // Star Rating Interaction
  const starBtns = document.querySelectorAll('#starRating .star-btn');
  const ratingValueInput = document.getElementById('ratingValue');

  function setRating(val) {
    if (!ratingValueInput) return;
    ratingValueInput.value = val;
    starBtns.forEach((btn) => {
      const bVal = Number(btn.dataset.value);
      btn.classList.toggle('text-ocean', bVal <= val);
      btn.classList.toggle('text-slate-300', bVal > val);
    });
  }
  setRating(5); // Default 5 stars
  starBtns.forEach((btn) => {
    btn.addEventListener('click', () => setRating(Number(btn.dataset.value)));
  });

  // Submit Review -> POST /api/reviews (MySQL)
  const reviewFormEl = document.getElementById('reviewForm');
  if (reviewFormEl) {
    reviewFormEl.addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = getCurrentUser();
      const token = getAuthToken();
      if (!user || !token) {
        openAuthModal(false);
        return;
      }
      const commentEl = document.getElementById('reviewComment');
      const comment = commentEl.value.trim();
      const rating = Number(document.getElementById('ratingValue').value) || 5;
      if (!comment) {
        alert('Vui lòng nhập nội dung đánh giá!');
        commentEl.focus();
        return;
      }

      const submitBtn = reviewFormEl.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await fetch(`${API_BASE}/reviews`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            rating,
            content: comment,
            userRole: user.userRole || user.studentId || 'Thành viên BlueIsland'
          })
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          localStorage.removeItem('bi_pos_session');
          setCurrentUser(null);
          openAuthModal(false);
          alert('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại để gửi đánh giá.');
          return;
        }
        if (!res.ok) {
          throw new Error(data.detail || 'Không thể gửi đánh giá lúc này.');
        }

        commentEl.value = '';
        setRating(5);
        await loadReviewsFromApi();
        alert('Cảm ơn bạn đã gửi đánh giá cho BlueIsland Coffee!');
      } catch (err) {
        alert(err.message === 'Failed to fetch' ? 'Không thể kết nối tới máy chủ để lưu đánh giá.' : err.message);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  // Render Reviews List (Trống dữ liệu -> Empty State; Có dữ liệu -> Cards)
  function renderReviews() {
    const container = document.getElementById('reviewsContainer');
    if (!container) return;
    const reviews = cachedReviews;

    if (reviews.length === 0) {
      container.innerHTML = `
        <div class="rounded-3xl border border-dashed border-mist bg-foam/60 p-10 text-center reveal is-visible">
          <span class="inline-flex h-14 w-14 items-center justify-center rounded-full bg-shallow text-ocean mb-3">
            <i data-lucide="message-square-dashed" class="h-7 w-7"></i>
          </span>
          <h4 class="text-lg font-bold text-deep">Chưa có đánh giá nào</h4>
          <p class="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            Chưa có sinh viên nào để lại nhận xét. Hãy là người đầu tiên đăng nhập và chia sẻ cảm nhận về BlueIsland Coffee nhé!
          </p>
        </div>`;
    } else {
      container.innerHTML = `
        <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          ${reviews.map((r) => {
            const name = r.userName || r.name || 'Khách hàng';
            const role = r.userRole || r.role || 'Thành viên BlueIsland';
            const text = r.comment || r.content || '';
            const starsHtml = Array.from({ length: 5 }, (_, idx) => `
              <i data-lucide="star" class="h-4 w-4 ${idx < r.rating ? 'text-ocean fill-current' : 'text-slate-200'}"></i>
            `).join('');
            const initials = getInitials(name);
            return `
              <article class="review-card bg-white p-6 rounded-3xl border border-mist shadow-sea">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex gap-0.5">${starsHtml}</div>
                  <span class="text-[11px] text-slate-600">${esc(fmtReviewDate(r.createdAt))}</span>
                </div>
                <blockquote class="mt-4 text-sm leading-relaxed text-ink italic font-accent">
                  “${esc(text)}”
                </blockquote>
                <div class="mt-6 flex items-center gap-3 pt-4 border-t border-mist/60">
                  <span class="avatar !w-9 !h-9 !text-xs">${esc(initials)}</span>
                  <div class="overflow-hidden">
                    <p class="text-sm font-bold text-deep truncate">${esc(name)}</p>
                    <p class="text-xs text-slate-600 truncate">${esc(role)}</p>
                  </div>
                </div>
              </article>`;
          }).join('')}
        </div>`;
    }
    renderIcons();
  }

  // Initialize Auth & Reviews
  updateAuthUI();
  renderReviews();
  loadReviewsFromApi();

  /* ---------- Misc ---------- */
  document.getElementById('year').textContent = new Date().getFullYear();

  function renderIcons() {
    if (window.lucide) window.lucide.createIcons();
  }
  renderIcons();
})();

