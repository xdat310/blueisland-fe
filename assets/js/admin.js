/* =========================================================
   BlueIsland Coffee – Trang quản trị (admin.js)
   Đầy đủ 6 view: Tổng quan, Đơn hàng, Thực đơn, Nhân viên,
   Đánh giá, Cài đặt. Toàn bộ dữ liệu đi qua window.BI_API.
   ========================================================= */
(function () {
  'use strict';

  const API = window.BI_API;
  if (!API) return;
  const SESSION_KEY = 'bi_pos_session';

  /* ---------- Helpers ---------- */
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmtPrice = (n) => Math.round(Number(n || 0)).toLocaleString('vi-VN') + 'đ';

  const stripVN = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();

  function toYMD(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function fmtDateTime(ts) {
    if (!ts) return 'Chưa đăng nhập';
    const d = new Date(ts);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(
      d.getHours()
    ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function fmtDateShort(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  function fmtTimeShort(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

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

  function askConfirm(title, messageHtml, okLabel = 'Xác nhận') {
    return new Promise((resolve) => {
      const modal = document.getElementById('confirmModal');
      document.getElementById('confirmTitle').textContent = title;
      document.getElementById('confirmMessage').innerHTML = messageHtml;
      document.getElementById('confirmOk').textContent = okLabel;
      modal.returnValue = '';
      const onClose = () => {
        modal.removeEventListener('close', onClose);
        resolve(modal.returnValue === 'ok');
      };
      modal.addEventListener('close', onClose);
      modal.showModal();
    });
  }

  function renderSkeleton(rows = 4) {
    return `
      <div class="space-y-3 rounded-2xl border border-mist bg-white p-5 shadow-sea animate-pulse">
        ${Array.from({ length: rows })
          .map(() => `<div class="h-10 rounded-xl bg-shallow/60"></div>`)
          .join('')}
      </div>`;
  }

  function renderError(msg, retryId) {
    return `
      <div class="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <p class="font-bold text-red-800">Không thể tải dữ liệu</p>
        <p class="mt-1 text-sm text-red-700">${esc(msg)}</p>
        <button type="button" id="${esc(retryId)}" class="btn-primary mt-4">
          <i data-lucide="rotate-cw" class="h-4 w-4"></i> Thử lại
        </button>
      </div>`;
  }

  function renderEmpty(title, subtitle, actionHtml = '') {
    return `
      <div class="rounded-2xl border border-dashed border-mist bg-white p-10 text-center">
        <span class="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-shallow text-ocean">
          <i data-lucide="inbox" class="h-6 w-6"></i>
        </span>
        <p class="font-bold text-deep">${esc(title)}</p>
        <p class="mt-1 text-sm text-slate-600">${esc(subtitle)}</p>
        ${actionHtml}
      </div>`;
  }

  function statusBadge(status) {
    const map = {
      completed: { label: 'Hoàn tất', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      preparing: { label: 'Đang pha chế', cls: 'bg-sky-50 text-ocean border-sky-200' },
      waiting: { label: 'Chờ pha chế', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
      cancelled: { label: 'Đã huỷ', cls: 'bg-red-50 text-red-700 border-red-200' }
    };
    const info = map[status] || { label: status, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
    return `<span class="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${info.cls}">${esc(info.label)}</span>`;
  }

  function payBadge(method) {
    if (method === 'transfer') {
      return `<span class="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-[#0623A4]"><i data-lucide="qr-code" class="h-3 w-3"></i>Chuyển khoản</span>`;
    }
    return `<span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700"><i data-lucide="banknote" class="h-3 w-3"></i>Tiền mặt</span>`;
  }

  const CATEGORY_LABELS = {
    special: 'Signature',
    espresso: 'Espresso',
    coffee: 'Cà phê Việt',
    tea: 'Trà trái cây',
    ice: 'Đá xay',
    juice: 'Nước ép & Sinh tố',
    other: 'Khác'
  };

  /* ---------- 1. Kiểm tra quyền truy cập ----------
     LƯU Ý: kiểm tra phía client CHỈ để điều hướng giao diện.
     Bảo mật thật nằm ở backend: mọi API /api/admin/* phải kiểm tra
     token + role === 'admin' trước khi trả dữ liệu. */
  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  const params = new URLSearchParams(window.location.search);
  const isPreview = params.get('preview') === '1';
  const session = getSession();

  let admin;
  if (isPreview) {
    admin = { code: 'PREVIEW', name: 'Xem trước', role: 'admin' };
  } else if (session && session.role === 'admin') {
    admin = session;
  } else {
    window.location.replace('index.html?auth=login');
    return;
  }

  document.getElementById('adminApp').hidden = false;
  if (isPreview) document.getElementById('previewBanner').hidden = false;

  const initials = String(admin.name || 'AD')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .slice(-2)
    .join('')
    .toUpperCase();
  document.getElementById('adminAvatar').textContent = initials || 'AD';
  document.getElementById('adminName').textContent = admin.name || 'Quản trị viên';

  /* ---------- 2. Đồng hồ ---------- */
  const clockEl = document.getElementById('clockText');
  function tick() {
    clockEl.textContent = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  }
  tick();
  setInterval(tick, 1000);

  /* ---------- 3. Sidebar (drawer dưới 1024px) ---------- */
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  const openBtn = document.getElementById('sidebarOpen');
  const closeBtn = document.getElementById('sidebarClose');

  function setDrawer(open) {
    sidebar.classList.toggle('is-open', open);
    overlay.classList.toggle('is-open', open);
    openBtn.setAttribute('aria-expanded', String(open));
    if (open) closeBtn.focus();
  }
  openBtn.addEventListener('click', () => setDrawer(true));
  closeBtn.addEventListener('click', () => {
    setDrawer(false);
    openBtn.focus();
  });
  overlay.addEventListener('click', () => setDrawer(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar.classList.contains('is-open')) {
      setDrawer(false);
      openBtn.focus();
    }
  });

  /* =========================================================
     VIEW 1: TỔNG QUAN (DASHBOARD)
     ========================================================= */
  let dashPreset = '7d';
  let dashFrom = '';
  let dashTo = '';
  let revenueChartInstance = null;
  let paymentChartInstance = null;

  function getPresetRange(preset) {
    const today = new Date();
    const to = toYMD(today);
    if (preset === 'today') return { from: to, to };
    if (preset === '7d') {
      const d = new Date(today);
      d.setDate(d.getDate() - 6);
      return { from: toYMD(d), to };
    }
    if (preset === '30d') {
      const d = new Date(today);
      d.setDate(d.getDate() - 29);
      return { from: toYMD(d), to };
    }
    return { from: dashFrom || to, to: dashTo || to };
  }

  function updateDashPresetButtons() {
    document.querySelectorAll('#dashPresetGroup [data-preset]').forEach((btn) => {
      const active = btn.dataset.preset === dashPreset;
      btn.className = active
        ? 'rounded-lg bg-[#0623A4] px-3 py-1.5 text-xs font-bold text-white cursor-pointer'
        : 'rounded-lg px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-foam cursor-pointer';
      btn.setAttribute('aria-pressed', String(active));
    });
    document.getElementById('dashCustomDates').hidden = dashPreset !== 'custom';
  }

  document.querySelectorAll('#dashPresetGroup [data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dashPreset = btn.dataset.preset;
      if (dashPreset === 'custom') {
        const range = getPresetRange('7d');
        if (!dashFrom) dashFrom = range.from;
        if (!dashTo) dashTo = range.to;
        document.getElementById('dashFrom').value = dashFrom;
        document.getElementById('dashTo').value = dashTo;
      }
      updateDashPresetButtons();
      if (dashPreset !== 'custom') loadDashboard();
    });
  });

  document.getElementById('dashApplyCustom').addEventListener('click', () => {
    const f = document.getElementById('dashFrom').value;
    const t = document.getElementById('dashTo').value;
    if (!f || !t || f > t) {
      showToast('Khoảng ngày không hợp lệ.', 'error');
      return;
    }
    dashFrom = f;
    dashTo = t;
    loadDashboard();
  });

  function kpiDiffHtml(diff, inverse = false) {
    if (diff === 0) {
      return `<span class="inline-flex items-center gap-1 text-xs font-semibold text-slate-500"><i data-lucide="minus" class="h-3.5 w-3.5"></i>0% so với kỳ trước</span>`;
    }
    const isUp = diff > 0;
    const isGood = inverse ? !isUp : isUp;
    const color = isGood ? 'text-emerald-700' : 'text-[#E63946]';
    const icon = isUp ? 'trending-up' : 'trending-down';
    const sign = isUp ? '+' : '';
    return `<span class="inline-flex items-center gap-1 text-xs font-bold ${color} tabular-nums"><i data-lucide="${icon}" class="h-3.5 w-3.5"></i>${sign}${diff}% so với kỳ trước</span>`;
  }

  async function loadDashboard() {
    updateDashPresetButtons();
    const container = document.getElementById('dashboardBody');
    container.innerHTML = renderSkeleton(5);
    const range = getPresetRange(dashPreset);

    try {
      const data = await API.stats.summary(range);
      const { kpi, chartRevenue, chartPayment, topItems, recentOrders } = data;

      container.innerHTML = `
        <!-- 4 KPI Cards -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Doanh thu</span>
              <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-shallow text-ocean"><i data-lucide="wallet" class="h-4 w-4"></i></span>
            </div>
            <p class="mt-2 text-2xl font-extrabold text-deep tabular-nums">${fmtPrice(kpi.revenue.value)}</p>
            <div class="mt-2">${kpiDiffHtml(kpi.revenue.diff)}</div>
          </div>

          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Số đơn (hợp lệ)</span>
              <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-shallow text-ocean"><i data-lucide="shopping-bag" class="h-4 w-4"></i></span>
            </div>
            <p class="mt-2 text-2xl font-extrabold text-deep tabular-nums">${kpi.orderCount.value.toLocaleString('vi-VN')}</p>
            <div class="mt-2">${kpiDiffHtml(kpi.orderCount.diff)}</div>
          </div>

          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Giá trị TB / đơn</span>
              <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-shallow text-ocean"><i data-lucide="receipt" class="h-4 w-4"></i></span>
            </div>
            <p class="mt-2 text-2xl font-extrabold text-deep tabular-nums">${fmtPrice(kpi.avgOrder.value)}</p>
            <div class="mt-2">${kpiDiffHtml(kpi.avgOrder.diff)}</div>
          </div>

          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Tỉ lệ huỷ đơn</span>
              <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-[#E63946]"><i data-lucide="x-circle" class="h-4 w-4"></i></span>
            </div>
            <p class="mt-2 text-2xl font-extrabold text-deep tabular-nums">${kpi.cancelRate.value}%</p>
            <div class="mt-2">${kpiDiffHtml(kpi.cancelRate.diff, true)}</div>
          </div>
        </div>

        <!-- Biểu đồ -->
        <div class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea lg:col-span-2">
            <h2 class="text-base font-extrabold text-deep">Doanh thu ${chartRevenue.isSingleDay ? 'theo giờ (Hôm nay)' : 'theo ngày'}</h2>
            <div class="mt-4 h-72 w-full">
              <canvas id="revenueChart" aria-label="Biểu đồ doanh thu"></canvas>
            </div>
          </div>

          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea">
            <h2 class="text-base font-extrabold text-deep">Phương thức thanh toán</h2>
            <div class="mt-4 flex h-56 items-center justify-center">
              <canvas id="paymentChart" aria-label="Biểu đồ thanh toán"></canvas>
            </div>
            <div class="mt-4 grid grid-cols-2 gap-2 border-t border-mist pt-3 text-xs">
              <div>
                <p class="text-slate-500 font-semibold">Tiền mặt</p>
                <p class="font-extrabold text-deep tabular-nums">${fmtPrice(chartPayment.cash)}</p>
              </div>
              <div class="text-right">
                <p class="text-slate-500 font-semibold">Chuyển khoản</p>
                <p class="font-extrabold text-[#0623A4] tabular-nums">${fmtPrice(chartPayment.transfer)}</p>
              </div>
            </div>
          </div>
        </div>

        <!-- Top 5 món & 5 đơn mới nhất -->
        <div class="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea">
            <h2 class="text-base font-extrabold text-deep">Top 5 món bán chạy</h2>
            ${
              topItems.length === 0
                ? `<p class="mt-4 text-sm text-slate-500">Chưa có dữ liệu món bán trong kỳ này.</p>`
                : `<div class="mt-3 overflow-x-auto">
                    <table class="pos-table">
                      <caption class="sr-only">Top 5 món bán chạy nhất</caption>
                      <thead>
                        <tr>
                          <th>Món</th>
                          <th class="text-right">Số ly</th>
                          <th class="text-right">Doanh thu</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${topItems
                          .map(
                            (it, idx) => `
                          <tr class="!cursor-default">
                            <td class="font-semibold text-deep"><span class="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-shallow text-xs font-bold text-ocean">${
                              idx + 1
                            }</span>${esc(it.name)}</td>
                            <td class="text-right font-bold tabular-nums">${it.qty}</td>
                            <td class="text-right font-extrabold text-deep tabular-nums">${fmtPrice(it.revenue)}</td>
                          </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>`
            }
          </div>

          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea">
            <div class="flex items-center justify-between">
              <h2 class="text-base font-extrabold text-deep">5 đơn mới nhất</h2>
              <a href="#orders" class="text-xs font-bold text-ocean hover:underline">Xem tất cả</a>
            </div>
            ${
              recentOrders.length === 0
                ? `<p class="mt-4 text-sm text-slate-500">Chưa có đơn hàng nào trong kỳ này.</p>`
                : `<div class="mt-3 divide-y divide-mist">
                    ${recentOrders
                      .map(
                        (o) => `
                      <button type="button" data-open-order="${esc(o.id)}" class="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-foam px-2 rounded-xl cursor-pointer">
                        <div class="min-w-0">
                          <div class="flex items-center gap-2">
                            <span class="font-mono text-xs font-bold text-deep">${esc(o.id)}</span>
                            ${statusBadge(o.status)}
                          </div>
                          <p class="mt-0.5 text-xs text-slate-500">${esc(o.table)} · ${fmtDateTime(o.createdAt)}</p>
                        </div>
                        <span class="shrink-0 font-extrabold text-deep tabular-nums">${fmtPrice(o.total)}</span>
                      </button>`
                      )
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      `;

      container.querySelectorAll('[data-open-order]').forEach((btn) => {
        btn.addEventListener('click', () => openOrderDetail(btn.dataset.openOrder));
      });

      // Vẽ biểu đồ bằng Chart.js
      if (window.Chart) {
        if (revenueChartInstance) revenueChartInstance.destroy();
        if (paymentChartInstance) paymentChartInstance.destroy();

        const revCtx = document.getElementById('revenueChart').getContext('2d');
        revenueChartInstance = new window.Chart(revCtx, {
          type: 'line',
          data: {
            labels: chartRevenue.labels,
            datasets: [
              {
                label: 'Doanh thu (VNĐ)',
                data: chartRevenue.values,
                borderColor: '#0044FF',
                backgroundColor: 'rgba(6, 182, 212, 0.14)',
                borderWidth: 2.5,
                fill: true,
                tension: 0.35,
                pointRadius: 3,
                pointBackgroundColor: '#0623A4'
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  label: (ctx) => fmtPrice(ctx.parsed.y)
                }
              }
            },
            scales: {
              y: {
                beginAtZero: true,
                ticks: {
                  callback: (val) => (val >= 1000000 ? `${(val / 1000000).toFixed(1)}tr` : `${Math.round(val / 1000)}k`)
                }
              }
            }
          }
        });

        const payCtx = document.getElementById('paymentChart').getContext('2d');
        paymentChartInstance = new window.Chart(payCtx, {
          type: 'doughnut',
          data: {
            labels: ['Tiền mặt', 'Chuyển khoản'],
            datasets: [
              {
                data: [chartPayment.cash, chartPayment.transfer],
                backgroundColor: ['#0044FF', '#0623A4'],
                borderWidth: 0
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '66%',
            plugins: {
              legend: { position: 'bottom' },
              tooltip: {
                callbacks: {
                  label: (ctx) => `${ctx.label}: ${fmtPrice(ctx.parsed)}`
                }
              }
            }
          }
        });
      }

      renderIcons();
    } catch (err) {
      container.innerHTML = renderError(err.message, 'retryDashBtn');
      document.getElementById('retryDashBtn')?.addEventListener('click', loadDashboard);
      renderIcons();
    }
  }

  /* =========================================================
     VIEW 2: ĐƠN HÀNG (ORDERS)
     ========================================================= */
  let ordersState = {
    from: '',
    to: '',
    status: '',
    payMethod: '',
    staffCode: '',
    q: '',
    page: 1,
    lastFiltered: []
  };

  async function initOrdersStaffSelect() {
    const sel = document.getElementById('ordStaff');
    if (sel.options.length > 1) return;
    try {
      const staff = await API.staff.list();
      staff.forEach((s) => {
        const opt = document.createElement('option');
        opt.value = s.dbId ? String(s.dbId) : s.code;
        opt.textContent = `${s.code} - ${s.name}`;
        sel.appendChild(opt);
      });
    } catch {
      // ignore
    }
  }

  let ordSearchTimer = null;
  ['ordFrom', 'ordTo', 'ordStatus', 'ordPay', 'ordStaff'].forEach((id) => {
    document.getElementById(id).addEventListener('change', () => {
      ordersState.from = document.getElementById('ordFrom').value;
      ordersState.to = document.getElementById('ordTo').value;
      ordersState.status = document.getElementById('ordStatus').value;
      ordersState.payMethod = document.getElementById('ordPay').value;
      ordersState.staffCode = document.getElementById('ordStaff').value;
      ordersState.page = 1;
      loadOrders();
    });
  });

  document.getElementById('ordSearch').addEventListener('input', (e) => {
    clearTimeout(ordSearchTimer);
    ordSearchTimer = setTimeout(() => {
      ordersState.q = e.target.value;
      ordersState.page = 1;
      loadOrders();
    }, 250);
  });

  async function loadOrders() {
    initOrdersStaffSelect();
    const body = document.getElementById('ordersBody');
    body.innerHTML = renderSkeleton(6);
    try {
      const res = await API.orders.list({
        from: ordersState.from,
        to: ordersState.to,
        status: ordersState.status,
        payMethod: ordersState.payMethod,
        staffCode: ordersState.staffCode,
        q: ordersState.q,
        page: ordersState.page,
        pageSize: 20
      });
      ordersState.lastFiltered = res.allFiltered || res.items;

      if (res.items.length === 0) {
        body.innerHTML = renderEmpty(
          'Không có đơn hàng phù hợp',
          'Thử thay đổi bộ lọc ngày, trạng thái hoặc từ khoá tìm kiếm.',
          `<button type="button" id="resetOrdFilterBtn" class="pos-btn-ghost mt-4">Xoá bộ lọc</button>`
        );
        document.getElementById('resetOrdFilterBtn')?.addEventListener('click', () => {
          document.getElementById('ordersFilterForm').reset();
          ordersState = { ...ordersState, from: '', to: '', status: '', payMethod: '', staffCode: '', q: '', page: 1 };
          loadOrders();
        });
        renderIcons();
        return;
      }

      body.innerHTML = `
        <div class="overflow-hidden rounded-2xl border border-mist bg-white shadow-sea">
          <div class="overflow-x-auto">
            <table class="pos-table">
              <caption class="sr-only">Danh sách đơn hàng BlueIsland Coffee</caption>
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Thời gian</th>
                  <th>Bàn / Khách</th>
                  <th>Nhân viên</th>
                  <th class="text-right">Số món</th>
                  <th class="text-right">Tổng tiền</th>
                  <th>Thanh toán</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${res.items
                  .map((o) => {
                    const count = (o.items || []).reduce((s, it) => s + (Number(it.qty) || 1), 0);
                    return `
                      <tr data-order-row="${esc(o.id)}" tabindex="0" aria-label="Xem chi tiết đơn ${esc(o.id)}">
                        <td class="font-mono text-xs font-bold text-deep">${esc(o.id)}</td>
                        <td class="whitespace-nowrap text-xs text-slate-600 tabular-nums">${fmtDateTime(o.createdAt)}</td>
                        <td class="font-semibold text-deep">${esc(o.table)}</td>
                        <td class="text-xs font-semibold text-slate-600">${esc(o.staffCode)}</td>
                        <td class="text-right font-semibold tabular-nums">${count}</td>
                        <td class="text-right font-extrabold text-deep tabular-nums">${fmtPrice(o.total)}</td>
                        <td>${payBadge(o.payMethod)}</td>
                        <td>${statusBadge(o.status)}</td>
                      </tr>`;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
          <div class="flex flex-col items-center justify-between gap-2 border-t border-mist px-4 py-3 text-xs text-slate-600 sm:flex-row">
            <span>Hiển thị <strong>${res.items.length}</strong> / <strong>${res.total}</strong> đơn (Trang ${res.page}/${res.totalPages})</span>
            <div class="flex items-center gap-2">
              <button type="button" id="ordPrevPage" class="pos-btn-ghost !py-1.5 !px-3" ${res.page <= 1 ? 'disabled' : ''}>Trước</button>
              <button type="button" id="ordNextPage" class="pos-btn-ghost !py-1.5 !px-3" ${res.page >= res.totalPages ? 'disabled' : ''}>Sau</button>
            </div>
          </div>
        </div>`;

      body.querySelectorAll('[data-order-row]').forEach((tr) => {
        const open = () => openOrderDetail(tr.dataset.orderRow);
        tr.addEventListener('click', open);
        tr.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
          }
        });
      });

      document.getElementById('ordPrevPage')?.addEventListener('click', () => {
        if (ordersState.page > 1) {
          ordersState.page--;
          loadOrders();
        }
      });
      document.getElementById('ordNextPage')?.addEventListener('click', () => {
        if (ordersState.page < res.totalPages) {
          ordersState.page++;
          loadOrders();
        }
      });

      renderIcons();
    } catch (err) {
      body.innerHTML = renderError(err.message, 'retryOrdersBtn');
      document.getElementById('retryOrdersBtn')?.addEventListener('click', loadOrders);
      renderIcons();
    }
  }

  /* Chi tiết đơn + Huỷ đơn + In hoá đơn */
  let cancellingOrderId = null;

  async function openOrderDetail(orderId) {
    const modal = document.getElementById('orderDetailModal');
    const content = document.getElementById('orderDetailContent');
    content.innerHTML = renderSkeleton(3);
    modal.showModal();

    try {
      const o = await API.orders.get(orderId);
      const change = o.payMethod === 'cash' ? Math.max(0, (o.cashReceived || o.total) - o.total) : 0;

      content.innerHTML = `
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <h2 id="orderDetailTitle" class="font-mono text-lg font-extrabold text-deep">${esc(o.id)}</h2>
              ${statusBadge(o.status)}
            </div>
            <p class="mt-0.5 text-xs text-slate-600">${fmtDateTime(o.createdAt)} · NV: <strong>${esc(o.staffCode)}</strong> · ${esc(o.table)}</p>
          </div>
          <button type="button" id="closeOrderDetail" class="pos-icon-btn" aria-label="Đóng">
            <i data-lucide="x" class="h-4 w-4"></i>
          </button>
        </div>

        ${
          o.status === 'cancelled' && o.cancelReason
            ? `<div class="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                <strong>Lý do huỷ:</strong> ${esc(o.cancelReason)}
              </div>`
            : ''
        }

        <div class="mt-4 max-h-64 divide-y divide-mist overflow-y-auto rounded-2xl border border-mist bg-foam p-3">
          ${(o.items || [])
            .map((it) => {
              const tpText = (it.toppings || []).map((t) => t.name).join(', ');
              return `
                <div class="py-2 first:pt-0 last:pb-0">
                  <div class="flex items-start justify-between gap-2 text-sm">
                    <span class="font-bold text-deep">${it.qty}x ${esc(it.name)} (Size ${esc(it.size || 'M')})</span>
                    <span class="font-bold text-deep tabular-nums">${fmtPrice(it.unitPrice * it.qty)}</span>
                  </div>
                  <p class="mt-0.5 text-xs text-slate-600">
                    Đường ${esc(it.sugar || '100%')} · Đá ${esc(it.ice || '100%')}${tpText ? ` · Topping: ${esc(tpText)}` : ''}
                  </p>
                </div>`;
            })
            .join('')}
        </div>

        <dl class="mt-4 space-y-1.5 text-sm">
          <div class="flex justify-between text-slate-600">
            <dt>Tạm tính</dt>
            <dd class="font-semibold tabular-nums">${fmtPrice(o.subtotal)}</dd>
          </div>
          ${
            o.discount > 0
              ? `<div class="flex justify-between text-emerald-700">
                  <dt>Ưu đãi sinh viên ${o.studentId ? `(${esc(o.studentId)})` : ''}</dt>
                  <dd class="font-semibold tabular-nums">-${fmtPrice(o.discount)}</dd>
                </div>`
              : ''
          }
          <div class="flex justify-between border-t border-mist pt-2 text-base font-extrabold text-deep">
            <dt>Tổng thanh toán</dt>
            <dd class="text-[#E63946] tabular-nums">${fmtPrice(o.total)}</dd>
          </div>
          <div class="flex justify-between text-xs text-slate-500">
            <dt>Phương thức</dt>
            <dd>${o.payMethod === 'transfer' ? 'Chuyển khoản VietQR' : `Tiền mặt (Khách đưa ${fmtPrice(o.cashReceived)} · Thừa ${fmtPrice(change)})`}</dd>
          </div>
        </dl>

        <div class="mt-5 flex flex-wrap gap-2">
          <button type="button" id="reprintOrderBtn" class="pos-btn-ghost flex-1 justify-center">
            <i data-lucide="printer" class="h-4 w-4"></i> In lại hoá đơn
          </button>
          ${
            o.status !== 'cancelled'
              ? `<button type="button" id="triggerCancelOrderBtn" class="pos-btn-danger flex-1 justify-center">
                  <i data-lucide="ban" class="h-4 w-4"></i> Huỷ đơn
                </button>`
              : ''
          }
        </div>
      `;

      document.getElementById('closeOrderDetail').addEventListener('click', () => modal.close());
      document.getElementById('reprintOrderBtn').addEventListener('click', () => printOrderReceipt(o));
      document.getElementById('triggerCancelOrderBtn')?.addEventListener('click', () => {
        cancellingOrderId = o.id;
        document.getElementById('cancelOrderSub').textContent = `Đơn ${o.id} (${fmtPrice(o.total)}) sẽ chuyển sang trạng thái Đã huỷ.`;
        document.getElementById('cancelReasonInput').value = '';
        document.getElementById('cancelReasonErr').hidden = true;
        document.getElementById('cancelOrderModal').showModal();
      });

      renderIcons();
    } catch (err) {
      content.innerHTML = `<p class="text-sm font-semibold text-red-600">${esc(err.message)}</p>`;
    }
  }

  document.getElementById('cancelOrderClose').addEventListener('click', () => {
    document.getElementById('cancelOrderModal').close();
  });

  document.getElementById('cancelOrderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const reasonEl = document.getElementById('cancelReasonInput');
    const errEl = document.getElementById('cancelReasonErr');
    const reason = reasonEl.value.trim();
    if (!reason) {
      errEl.textContent = 'Bắt buộc nhập lý do huỷ đơn.';
      errEl.hidden = false;
      reasonEl.focus();
      return;
    }
    errEl.hidden = true;
    try {
      await API.orders.cancel(cancellingOrderId, reason);
      document.getElementById('cancelOrderModal').close();
      document.getElementById('orderDetailModal').close();
      showToast(`Đã huỷ đơn ${cancellingOrderId}.`, 'success');
      const currView = window.location.hash.replace(/^#/, '') || 'dashboard';
      if (currView === 'orders') loadOrders();
      if (currView === 'dashboard') loadDashboard();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  function printOrderReceipt(o) {
    const area = document.getElementById('printReceiptArea');
    area.innerHTML = `
      <div style="font-family: monospace; width: 280px; margin: 0 auto; font-size: 12px;">
        <h3 style="text-align:center; margin:0;">BLUEISLAND COFFEE</h3>
        <p style="text-align:center; margin:2px 0 8px;">Hoá đơn thanh toán (In lại)</p>
        <p style="margin:2px 0;">Mã đơn: <strong>${esc(o.id)}</strong></p>
        <p style="margin:2px 0;">Thời gian: ${fmtDateTime(o.createdAt)}</p>
        <p style="margin:2px 0 8px;">Bàn/Khách: ${esc(o.table)} | NV: ${esc(o.staffCode)}</p>
        <hr style="border-top:1px dashed #000;" />
        ${(o.items || [])
          .map(
            (it) => `<div style="display:flex; justify-content:space-between; margin:4px 0;">
              <span>${it.qty}x ${esc(it.name)} (${esc(it.size)})</span>
              <span>${fmtPrice(it.unitPrice * it.qty)}</span>
            </div>`
          )
          .join('')}
        <hr style="border-top:1px dashed #000;" />
        <div style="display:flex; justify-content:space-between;"><span>Tạm tính:</span><span>${fmtPrice(o.subtotal)}</span></div>
        ${o.discount > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Giảm giá SV:</span><span>-${fmtPrice(o.discount)}</span></div>` : ''}
        <div style="display:flex; justify-content:space-between; font-weight:bold; font-size:14px; margin-top:4px;">
          <span>TỔNG CỘNG:</span><span>${fmtPrice(o.total)}</span>
        </div>
        <p style="text-align:center; margin-top:12px;">Cảm ơn quý khách!</p>
      </div>`;
    window.print();
  }

  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    const rows = ordersState.lastFiltered || [];
    if (rows.length === 0) {
      showToast('Không có dữ liệu để xuất CSV.', 'error');
      return;
    }
    const headers = ['Ma don', 'Thoi gian', 'Ban/Khach', 'Nhan vien', 'So mon', 'Tam tinh', 'Giam gia', 'Tong tien', 'Thanh toan', 'Trang thai', 'Ly do huy'];
    const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(csvCell).join(',')];
    rows.forEach((o) => {
      const qty = (o.items || []).reduce((s, it) => s + (Number(it.qty) || 1), 0);
      lines.push(
        [
          o.id,
          fmtDateTime(o.createdAt),
          o.table,
          o.staffCode,
          qty,
          o.subtotal,
          o.discount,
          o.total,
          o.payMethod === 'transfer' ? 'Chuyển khoản' : 'Tiền mặt',
          o.status,
          o.cancelReason || ''
        ]
          .map(csvCell)
          .join(',')
      );
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blueisland-orders-${toYMD(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Đã xuất ${rows.length} đơn ra file CSV.`, 'success');
  });

  /* =========================================================
     VIEW 3: THỰC ĐƠN & TOPPING (MENU)
     ========================================================= */
  let menuCat = 'all';
  let menuQuery = '';
  let editingDishId = null;
  let editingToppingId = null;

  function renderMenuTabs() {
    const tabsEl = document.getElementById('menuCatTabs');
    const cats = [{ id: 'all', label: 'Tất cả' }, ...Object.entries(CATEGORY_LABELS).map(([id, label]) => ({ id, label }))];
    tabsEl.innerHTML = cats
      .map(
        (c) => `
      <button type="button" role="tab" data-cat="${c.id}" aria-selected="${menuCat === c.id}"
        class="menu-tab ${menuCat === c.id ? 'is-active' : ''}">${esc(c.label)}</button>`
      )
      .join('');
    tabsEl.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        menuCat = btn.dataset.cat;
        renderMenuTabs();
        loadMenu();
      });
    });

    const catSel = document.getElementById('dishCategory');
    if (catSel.options.length === 0) {
      Object.entries(CATEGORY_LABELS).forEach(([id, label]) => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = label;
        catSel.appendChild(opt);
      });
    }
  }

  document.getElementById('menuSearch').addEventListener('input', (e) => {
    menuQuery = e.target.value;
    loadMenu();
  });

  async function loadMenu() {
    renderMenuTabs();
    const body = document.getElementById('menuBody');
    const tpBody = document.getElementById('toppingsBody');
    body.innerHTML = renderSkeleton(5);

    try {
      const [items, toppings, settings] = await Promise.all([API.menu.list(), API.toppings.list(), API.settings.get()]);
      const qNorm = stripVN(menuQuery.trim());
      const filtered = items.filter((m) => {
        if (menuCat !== 'all' && m.category !== menuCat) return false;
        if (qNorm && !stripVN(m.name).includes(qNorm) && !stripVN(m.desc).includes(qNorm)) return false;
        return true;
      });

      if (filtered.length === 0) {
        body.innerHTML = renderEmpty('Không tìm thấy món nào', 'Thử chọn danh mục khác hoặc xoá từ khoá tìm kiếm.');
      } else {
        body.innerHTML = `
          <div class="overflow-hidden rounded-2xl border border-mist bg-white shadow-sea">
            <div class="overflow-x-auto">
              <table class="pos-table">
                <caption class="sr-only">Danh sách thực đơn đồ uống</caption>
                <thead>
                  <tr>
                    <th>Món</th>
                    <th>Danh mục</th>
                    <th class="text-right">Giá bán</th>
                    <th>Nhãn</th>
                    <th>Trạng thái</th>
                    <th class="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered
                    .map(
                      (m) => `
                    <tr class="!cursor-default">
                      <td>
                        <div class="flex items-center gap-3">
                          <img src="${esc(m.img || 'assets/images/logo.png')}" alt="" class="h-11 w-11 shrink-0 rounded-xl object-cover bg-foam border border-mist" />
                          <div class="min-w-0">
                            <p class="font-bold text-deep">${esc(m.name)}</p>
                            <p class="truncate max-w-xs text-xs text-slate-500">${esc(m.desc)}</p>
                          </div>
                        </div>
                      </td>
                      <td class="text-xs font-semibold text-slate-600">${esc(CATEGORY_LABELS[m.category] || m.category)}</td>
                      <td class="text-right font-extrabold text-deep tabular-nums">${fmtPrice(m.price)}</td>
                      <td>${m.tag ? `<span class="rounded-full bg-shallow px-2.5 py-0.5 text-xs font-bold text-ocean">${esc(m.tag)}</span>` : '<span class="text-xs text-slate-400">—</span>'}</td>
                      <td>
                        <button type="button" data-toggle-dish="${esc(m.id)}" data-avail="${m.available !== false}"
                          class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold cursor-pointer ${
                            m.available !== false ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-600'
                          }">
                          <span class="h-2 w-2 rounded-full ${m.available !== false ? 'bg-emerald-500' : 'bg-slate-400'}"></span>
                          ${m.available !== false ? 'Đang bán' : 'Hết hàng'}
                        </button>
                      </td>
                      <td class="text-right whitespace-nowrap">
                        <button type="button" data-edit-dish="${esc(m.id)}" class="pos-icon-btn mr-1" aria-label="Sửa ${esc(m.name)}">
                          <i data-lucide="pencil" class="h-4 w-4"></i>
                        </button>
                        <button type="button" data-del-dish="${esc(m.id)}" class="pos-icon-btn !text-red-600 hover:!bg-red-50" aria-label="Xoá ${esc(m.name)}">
                          <i data-lucide="trash-2" class="h-4 w-4"></i>
                        </button>
                      </td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>`;

        body.querySelectorAll('[data-toggle-dish]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const curr = btn.dataset.avail === 'true';
            try {
              await API.menu.update(btn.dataset.toggleDish, { available: !curr });
              showToast(!curr ? 'Đã bật bán lại món.' : 'Đã chuyển món sang Hết hàng.', 'success');
              loadMenu();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });

        body.querySelectorAll('[data-edit-dish]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const dish = items.find((x) => x.id === btn.dataset.editDish);
            if (dish) openDishModal(dish);
          });
        });

        body.querySelectorAll('[data-del-dish]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const dish = items.find((x) => x.id === btn.dataset.delDish);
            if (!dish) return;
            const ok = await askConfirm('Xoá món khỏi thực đơn?', `Bạn chắc chắn muốn xoá <strong>${esc(dish.name)}</strong>?`, 'Xoá món');
            if (!ok) return;
            try {
              await API.menu.remove(dish.id);
              showToast(`Đã xoá món ${dish.name}.`, 'success');
              loadMenu();
            } catch (err) {
              if (err.code === 'IN_USE') {
                const switchOff = await askConfirm(
                  'Không thể xoá món đã bán',
                  `${esc(err.message)} Bạn có muốn chuyển sang <strong>Ngừng bán (Hết hàng)</strong> không?`,
                  'Chuyển Ngừng bán'
                );
                if (switchOff) {
                  await API.menu.update(dish.id, { available: false });
                  showToast(`Đã chuyển ${dish.name} sang Hết hàng.`, 'success');
                  loadMenu();
                }
              } else {
                showToast(err.message, 'error');
              }
            }
          });
        });
      }

      // Mục phụ: Topping & Phụ thu size L
      tpBody.innerHTML = `
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea lg:col-span-2">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-base font-extrabold text-deep">Topping đi kèm</h2>
              <button type="button" id="addToppingBtn" class="pos-btn-ghost !py-1.5 !px-3 text-xs">
                <i data-lucide="plus" class="h-3.5 w-3.5"></i> Thêm topping
              </button>
            </div>
            <div class="mt-3 overflow-x-auto">
              <table class="pos-table">
                <caption class="sr-only">Danh sách topping</caption>
                <thead>
                  <tr>
                    <th>Tên topping</th>
                    <th class="text-right">Giá thêm</th>
                    <th class="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${toppings
                    .map(
                      (t) => `
                    <tr class="!cursor-default">
                      <td class="font-semibold text-deep">${esc(t.name)}</td>
                      <td class="text-right font-bold text-deep tabular-nums">+${fmtPrice(t.price)}</td>
                      <td class="text-right whitespace-nowrap">
                        <button type="button" data-edit-tp="${esc(t.id)}" class="pos-icon-btn mr-1" aria-label="Sửa ${esc(t.name)}"><i data-lucide="pencil" class="h-4 w-4"></i></button>
                        <button type="button" data-del-tp="${esc(t.id)}" class="pos-icon-btn !text-red-600 hover:!bg-red-50" aria-label="Xoá ${esc(t.name)}"><i data-lucide="trash-2" class="h-4 w-4"></i></button>
                      </td>
                    </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea">
            <h2 class="text-base font-extrabold text-deep">Phụ thu Size L</h2>
            <p class="mt-1 text-xs text-slate-600">Mức giá cộng thêm khi khách chọn ly cỡ L.</p>
            <form id="sizeLForm" class="mt-4 space-y-3">
              <div>
                <label for="sizeLInput" class="pos-label">Phụ thu (VNĐ)</label>
                <input type="number" min="0" step="1000" id="sizeLInput" class="pos-input tabular-nums" value="${Number(settings.sizeLSurcharge ?? 5000)}" />
              </div>
              <button type="submit" class="btn-primary w-full justify-center">Cập nhật phụ thu</button>
            </form>
          </div>
        </div>`;

      document.getElementById('addToppingBtn').addEventListener('click', () => openToppingModal(null));
      tpBody.querySelectorAll('[data-edit-tp]').forEach((b) => {
        b.addEventListener('click', () => {
          const found = toppings.find((x) => x.id === b.dataset.editTp);
          if (found) openToppingModal(found);
        });
      });
      tpBody.querySelectorAll('[data-del-tp]').forEach((b) => {
        b.addEventListener('click', async () => {
          const found = toppings.find((x) => x.id === b.dataset.delTp);
          if (!found) return;
          const ok = await askConfirm('Xoá topping?', `Bạn muốn xoá topping <strong>${esc(found.name)}</strong>?`, 'Xoá');
          if (!ok) return;
          await API.toppings.remove(found.id);
          showToast('Đã xoá topping.', 'success');
          loadMenu();
        });
      });

      document.getElementById('sizeLForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const val = Math.max(0, Math.round(Number(document.getElementById('sizeLInput').value) || 0));
        await API.settings.update({ sizeLSurcharge: val });
        showToast(`Đã cập nhật phụ thu size L: ${fmtPrice(val)}.`, 'success');
      });

      renderIcons();
    } catch (err) {
      body.innerHTML = renderError(err.message, 'retryMenuBtn');
      document.getElementById('retryMenuBtn')?.addEventListener('click', loadMenu);
      renderIcons();
    }
  }

  /* Modal Thêm / Sửa Món */
  function parsePriceInput(raw) {
    const digits = String(raw || '').replace(/[^\d-]/g, '');
    if (!digits) return NaN;
    return Number(digits);
  }

  function openDishModal(dish) {
    editingDishId = dish ? dish.id : null;
    document.getElementById('dishModalTitle').textContent = dish ? 'Sửa thông tin món' : 'Thêm món mới';
    document.getElementById('dishName').value = dish ? dish.name : '';
    document.getElementById('dishCategory').value = dish ? dish.category : 'special';
    document.getElementById('dishPrice').value = dish ? Number(dish.price).toLocaleString('vi-VN') : '';
    document.getElementById('dishTag').value = dish ? dish.tag || '' : '';
    document.getElementById('dishImg').value = dish ? dish.img || '' : '';
    document.getElementById('dishDesc').value = dish ? dish.desc || '' : '';
    ['dishNameErr', 'dishCategoryErr', 'dishPriceErr'].forEach((id) => (document.getElementById(id).hidden = true));
    updateDishImgPreview();
    document.getElementById('dishModal').showModal();
  }

  function updateDishImgPreview() {
    const url = document.getElementById('dishImg').value.trim();
    const wrap = document.getElementById('dishImgPreviewWrap');
    const img = document.getElementById('dishImgPreview');
    if (url) {
      img.src = url;
      wrap.hidden = false;
    } else {
      wrap.hidden = true;
    }
  }

  document.getElementById('dishImg').addEventListener('input', updateDishImgPreview);
  document.getElementById('dishPrice').addEventListener('blur', (e) => {
    const num = parsePriceInput(e.target.value);
    if (!Number.isNaN(num) && num > 0) e.target.value = num.toLocaleString('vi-VN');
  });

  document.getElementById('addDishBtn').addEventListener('click', () => openDishModal(null));
  document.getElementById('dishModalClose').addEventListener('click', () => document.getElementById('dishModal').close());
  document.getElementById('dishModalCancel').addEventListener('click', () => document.getElementById('dishModal').close());

  document.getElementById('dishForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('dishName').value.trim();
    const category = document.getElementById('dishCategory').value;
    const rawPrice = document.getElementById('dishPrice').value.trim();
    const price = parsePriceInput(rawPrice);

    let valid = true;
    const setErr = (id, msg) => {
      const el = document.getElementById(id);
      el.textContent = msg;
      el.hidden = !msg;
      if (msg) valid = false;
    };

    setErr('dishNameErr', name ? '' : 'Vui lòng nhập tên món.');
    setErr('dishCategoryErr', category ? '' : 'Vui lòng chọn danh mục.');
    setErr(
      'dishPriceErr',
      !rawPrice || Number.isNaN(price) || price <= 0 || /[a-zA-Z]/.test(rawPrice.replace(/đ/gi, ''))
        ? 'Giá phải là số nguyên dương lớn hơn 0.'
        : ''
    );
    if (!valid) return;

    const payload = {
      name,
      category,
      price,
      tag: document.getElementById('dishTag').value.trim(),
      img: document.getElementById('dishImg').value.trim(),
      desc: document.getElementById('dishDesc').value.trim()
    };

    try {
      if (editingDishId) {
        await API.menu.update(editingDishId, payload);
        showToast(`Đã cập nhật món ${name}.`, 'success');
      } else {
        await API.menu.create(payload);
        showToast(`Đã thêm món ${name}.`, 'success');
      }
      document.getElementById('dishModal').close();
      loadMenu();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  /* Modal Topping */
  function openToppingModal(tp) {
    editingToppingId = tp ? tp.id : null;
    document.getElementById('toppingModalTitle').textContent = tp ? 'Sửa topping' : 'Thêm topping';
    document.getElementById('tpName').value = tp ? tp.name : '';
    document.getElementById('tpPrice').value = tp ? Number(tp.price) : '';
    document.getElementById('tpNameErr').hidden = true;
    document.getElementById('tpPriceErr').hidden = true;
    document.getElementById('toppingModal').showModal();
  }

  document.getElementById('tpModalCancel').addEventListener('click', () => document.getElementById('toppingModal').close());
  document.getElementById('toppingForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('tpName').value.trim();
    const price = parsePriceInput(document.getElementById('tpPrice').value);
    const nameErr = document.getElementById('tpNameErr');
    const priceErr = document.getElementById('tpPriceErr');
    nameErr.hidden = Boolean(name);
    if (!name) nameErr.textContent = 'Nhập tên topping.';
    priceErr.hidden = !Number.isNaN(price) && price >= 0;
    if (Number.isNaN(price) || price < 0) priceErr.textContent = 'Giá không hợp lệ.';
    if (!name || Number.isNaN(price) || price < 0) return;

    try {
      if (editingToppingId) await API.toppings.update(editingToppingId, { name, price });
      else await API.toppings.create({ name, price });
      document.getElementById('toppingModal').close();
      showToast('Đã lưu topping.', 'success');
      loadMenu();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  /* =========================================================
     VIEW 4: NHÂN VIÊN & LỊCH SỬ CA (STAFF)
     ========================================================= */
  let editingStaffId = null;
  let shiftFilter = { from: '', to: '', month: '', staffId: '' };

  async function loadStaff() {
    const body = document.getElementById('staffBody');
    const shiftsBody = document.getElementById('shiftsBody');
    body.innerHTML = renderSkeleton(4);

    try {
      const [staff, shifts] = await Promise.all([
        API.staff.list(),
        API.shifts.list({ from: shiftFilter.from, to: shiftFilter.to, staffId: shiftFilter.staffId })
      ]);
      body.innerHTML = `
        <div class="overflow-hidden rounded-2xl border border-mist bg-white shadow-sea">
          <div class="overflow-x-auto">
            <table class="pos-table">
              <caption class="sr-only">Danh sách tài khoản nhân viên</caption>
              <thead>
                <tr>
                  <th>Mã NV</th>
                  <th>Họ tên</th>
                  <th>SĐT</th>
                  <th>Vai trò</th>
                  <th>Lương / giờ</th>
                  <th>Trạng thái</th>
                  <th>Đăng nhập cuối</th>
                  <th class="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${staff
                  .map(
                    (s) => `
                  <tr class="!cursor-default">
                    <td class="font-mono text-xs font-extrabold text-deep">${esc(s.code)}</td>
                    <td class="font-bold text-deep">${esc(s.name)}</td>
                    <td class="text-xs font-semibold text-slate-600 tabular-nums">${esc(s.phone)}</td>
                    <td class="text-xs text-slate-600">${esc(s.defaultShift)}</td>
                    <td class="whitespace-nowrap">
                      ${
                        s.role === 'admin'
                          ? `<span class="text-xs font-semibold text-slate-400">—</span>`
                          : `<div class="inline-flex items-center gap-1.5">
                              <button type="button" data-sal-step="-5000" data-sal-id="${esc(s.id)}" class="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-mist bg-foam text-xs font-extrabold text-deep hover:border-ocean hover:text-ocean cursor-pointer" title="Giảm 5.000đ/giờ" aria-label="Giảm lương ${esc(s.name)}">−</button>
                              <span class="min-w-[88px] text-right text-xs font-extrabold text-[#0623A4] tabular-nums">${s.salary > 0 ? `${fmtPrice(s.salary)}/giờ` : 'Chưa đặt'}</span>
                              <button type="button" data-sal-step="5000" data-sal-id="${esc(s.id)}" class="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-mist bg-foam text-xs font-extrabold text-deep hover:border-ocean hover:text-ocean cursor-pointer" title="Tăng 5.000đ/giờ" aria-label="Tăng lương ${esc(s.name)}">+</button>
                            </div>`
                      }
                    </td>
                    <td>
                      <span class="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                        s.active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'
                      }">${s.active ? 'Hoạt động' : 'Đã khoá'}</span>
                    </td>
                    <td class="text-xs text-slate-500 tabular-nums">${fmtDateTime(s.lastLogin)}</td>
                    <td class="text-right whitespace-nowrap">
                      <button type="button" data-edit-st="${esc(s.id)}" class="pos-icon-btn mr-1" title="Sửa" aria-label="Sửa ${esc(s.name)}"><i data-lucide="pencil" class="h-4 w-4"></i></button>
                      <button type="button" data-reset-st="${esc(s.id)}" class="pos-icon-btn ${s.role === 'admin' ? '' : 'mr-1'}" title="Đặt lại mật khẩu" aria-label="Đặt lại mật khẩu ${esc(s.name)}"><i data-lucide="key-round" class="h-4 w-4"></i></button>
                      ${
                        s.role === 'admin'
                          ? ''
                          : `<button type="button" data-lock-st="${esc(s.id)}" data-active="${s.active}" class="pos-icon-btn ${
                              s.active ? '!text-amber-700 hover:!bg-amber-50' : '!text-emerald-700 hover:!bg-emerald-50'
                            }" title="${s.active ? 'Khoá tài khoản' : 'Mở khoá'}" aria-label="${s.active ? 'Khoá' : 'Mở khoá'} ${esc(s.name)}">
                              <i data-lucide="${s.active ? 'lock' : 'unlock'}" class="h-4 w-4"></i>
                            </button>`
                      }
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`;

      body.querySelectorAll('[data-sal-id]').forEach((b) => {
        b.addEventListener('click', async () => {
          const found = staff.find((x) => x.id === b.dataset.salId);
          if (!found) return;
          const delta = Number(b.dataset.salStep) || 0;
          const nextSalary = Math.max(0, (Number(found.salary) || 0) + delta);
          try {
            await API.staff.update(found.id, { salary: nextSalary });
            showToast(`Đã cập nhật lương ${found.name}: ${fmtPrice(nextSalary)}/giờ`, 'success');
            loadStaff();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      body.querySelectorAll('[data-edit-st]').forEach((b) => {
        b.addEventListener('click', () => {
          const found = staff.find((x) => x.id === b.dataset.editSt);
          if (found) openStaffModal(found);
        });
      });

      body.querySelectorAll('[data-reset-st]').forEach((b) => {
        b.addEventListener('click', () => {
          const found = staff.find((x) => x.id === b.dataset.resetSt);
          if (!found) return;
          openResetPassModal(found);
        });
      });

      body.querySelectorAll('[data-lock-st]').forEach((b) => {
        b.addEventListener('click', async () => {
          const isActive = b.dataset.active === 'true';
          const found = staff.find((x) => x.id === b.dataset.lockSt);
          if (!found) return;
          const ok = await askConfirm(
            isActive ? 'Khoá tài khoản nhân viên?' : 'Mở khoá tài khoản?',
            `${isActive ? 'Khoá' : 'Mở khoá'} tài khoản của <strong>${esc(found.name)}</strong>?`,
            isActive ? 'Khoá ngay' : 'Mở khoá'
          );
          if (!ok) return;
          await API.staff.setActive(found.id, !isActive);
          showToast(isActive ? `Đã khoá tài khoản ${found.code}.` : `Đã mở khoá ${found.code}.`, 'success');
          loadStaff();
        });
      });

      const fmtShiftMins = (totalMins) => {
        const mAll = Math.max(0, Math.floor(totalMins || 0));
        const h = Math.floor(mAll / 60);
        const m = mAll % 60;
        if (h === 0) return `${m} phút`;
        if (m === 0) return `${h} giờ`;
        return `${h} giờ ${m} phút`;
      };
      const fmtShiftDuration = (startMs, endMs) => {
        const diffMs = Math.max(0, (Number(endMs) || 0) - (Number(startMs) || 0));
        return fmtShiftMins(Math.floor(diffMs / 60000));
      };

      const totalShiftMins = shifts.reduce(
        (sum, sh) => sum + Math.floor(Math.max(0, (Number(sh.endTime) || 0) - (Number(sh.startTime) || 0)) / 60000),
        0
      );
      const totalShiftOrders = shifts.reduce((s, sh) => s + (Number(sh.orderCount) || 0), 0);
      const totalShiftCash = shifts.reduce((s, sh) => s + (Number(sh.cashTotal) || 0), 0);
      const totalShiftTransfer = shifts.reduce((s, sh) => s + (Number(sh.transferTotal) || 0), 0);

      // Bảng lịch sử ca (lọc theo tháng / khoảng ngày / nhân viên)
      shiftsBody.innerHTML = `
        <div class="overflow-hidden rounded-2xl border border-mist bg-white shadow-sea">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-mist px-5 py-3.5">
            <h2 class="text-base font-extrabold text-deep">Lịch sử ca làm việc</h2>
            <div class="flex flex-wrap items-center gap-2">
              <select id="shiftStaffFilter" class="rounded-full border border-mist bg-white px-3 py-1.5 text-xs font-semibold text-deep">
                <option value="">Tất cả nhân viên</option>
                ${staff
                  .filter((s) => s.role !== 'admin')
                  .map((s) => `<option value="${esc(s.id)}" ${shiftFilter.staffId === s.id ? 'selected' : ''}>${esc(s.code)} · ${esc(s.name)}</option>`)
                  .join('')}
              </select>
              <input type="month" id="shiftMonthPicker" value="${esc(shiftFilter.month)}" title="Chọn nhanh theo tháng"
                class="rounded-full border border-mist bg-white px-3 py-1.5 text-xs font-semibold text-deep tabular-nums" />
              <div class="flex items-center gap-1.5">
                <input type="date" id="shiftFrom" value="${esc(shiftFilter.from)}" aria-label="Từ ngày"
                  class="rounded-full border border-mist bg-white px-3 py-1.5 text-xs font-semibold text-deep tabular-nums" />
                <span class="text-xs font-semibold text-slate-400">đến</span>
                <input type="date" id="shiftTo" value="${esc(shiftFilter.to)}" aria-label="Đến ngày"
                  class="rounded-full border border-mist bg-white px-3 py-1.5 text-xs font-semibold text-deep tabular-nums" />
              </div>
              <button type="button" id="shiftApplyBtn" class="btn-primary !px-4 !py-1.5 text-xs">Áp dụng</button>
              ${
                shiftFilter.from || shiftFilter.to || shiftFilter.month || shiftFilter.staffId
                  ? `<button type="button" id="shiftResetBtn" class="pos-btn-ghost !px-3 !py-1.5 text-xs">Tất cả</button>`
                  : ''
              }
            </div>
          </div>
          <div class="overflow-x-auto">
            <table class="pos-table">
              <caption class="sr-only">Lịch sử ca làm việc của nhân viên</caption>
              <thead>
                <tr>
                  <th>Nhân viên</th>
                  <th>Ngày</th>
                  <th>Giờ vào – ra</th>
                  <th class="text-right">Số đơn</th>
                  <th class="text-right">Tiền mặt</th>
                  <th class="text-right">Chuyển khoản</th>
                  <th class="text-right">Tổng giờ làm</th>
                </tr>
              </thead>
              <tbody>
                ${
                  shifts.length === 0
                    ? `<tr><td colspan="7" class="py-8 text-center text-sm text-slate-400">Không có ca làm việc nào trong khoảng thời gian đã chọn.</td></tr>`
                    : shifts
                        .map(
                          (sh) => `
                  <tr class="!cursor-default">
                    <td class="font-bold text-deep">${esc(sh.staffCode)} · ${esc(sh.staffName)}</td>
                    <td class="text-xs text-slate-600 tabular-nums">${fmtDateShort(sh.startTime)}</td>
                    <td class="text-xs font-semibold text-slate-600 tabular-nums">${fmtTimeShort(sh.startTime)} – ${fmtTimeShort(sh.endTime)}</td>
                    <td class="text-right font-bold tabular-nums">${sh.orderCount}</td>
                    <td class="text-right font-semibold text-deep tabular-nums">${fmtPrice(sh.cashTotal)}</td>
                    <td class="text-right font-semibold text-[#0623A4] tabular-nums">${fmtPrice(sh.transferTotal)}</td>
                    <td class="text-right font-bold text-ocean tabular-nums whitespace-nowrap">${fmtShiftDuration(sh.startTime, sh.endTime)}</td>
                  </tr>`
                        )
                        .join('')
                }
              </tbody>
              ${
                shifts.length > 0
                  ? `<tfoot>
                      <tr class="border-t-2 border-mist bg-foam/70 font-extrabold">
                        <td colspan="3" class="text-xs uppercase tracking-wide text-deep">Tổng cộng (${shifts.length} ca)</td>
                        <td class="text-right text-xs text-deep tabular-nums">${totalShiftOrders}</td>
                        <td class="text-right text-xs text-deep tabular-nums">${fmtPrice(totalShiftCash)}</td>
                        <td class="text-right text-xs text-[#0623A4] tabular-nums">${fmtPrice(totalShiftTransfer)}</td>
                        <td class="text-right text-xs text-ocean tabular-nums whitespace-nowrap">${fmtShiftMins(totalShiftMins)}</td>
                      </tr>
                    </tfoot>`
                  : ''
              }
            </table>
          </div>
        </div>`;

      document.getElementById('shiftMonthPicker')?.addEventListener('change', (e) => {
        const val = e.target.value; // YYYY-MM
        shiftFilter.month = val;
        if (val) {
          const [y, m] = val.split('-').map(Number);
          const lastDay = new Date(y, m, 0).getDate();
          shiftFilter.from = `${val}-01`;
          shiftFilter.to = `${val}-${String(lastDay).padStart(2, '0')}`;
        } else {
          shiftFilter.from = '';
          shiftFilter.to = '';
        }
        shiftFilter.staffId = document.getElementById('shiftStaffFilter')?.value || '';
        loadStaff();
      });

      document.getElementById('shiftApplyBtn')?.addEventListener('click', () => {
        shiftFilter.from = document.getElementById('shiftFrom')?.value || '';
        shiftFilter.to = document.getElementById('shiftTo')?.value || '';
        shiftFilter.staffId = document.getElementById('shiftStaffFilter')?.value || '';
        shiftFilter.month = '';
        loadStaff();
      });

      document.getElementById('shiftResetBtn')?.addEventListener('click', () => {
        shiftFilter = { from: '', to: '', month: '', staffId: '' };
        loadStaff();
      });

      renderIcons();
    } catch (err) {
      body.innerHTML = renderError(err.message, 'retryStaffBtn');
      document.getElementById('retryStaffBtn')?.addEventListener('click', loadStaff);
      renderIcons();
    }
  }

  let resetPassStaff = null;
  let editingStaffObj = null;

  function openStaffModal(st) {
    editingStaffId = st ? st.id : null;
    editingStaffObj = st || null;
    const isAdminRow = Boolean(st && st.role === 'admin');
    document.getElementById('staffModalTitle').textContent = isAdminRow
      ? 'Cập nhật quản trị viên'
      : st
      ? 'Cập nhật nhân viên'
      : 'Thêm nhân viên mới';
    const codeEl = document.getElementById('stCode');
    codeEl.value = st ? st.code : '';
    codeEl.disabled = Boolean(st);
    document.getElementById('stName').value = st ? st.name : '';
    document.getElementById('stPhone').value = st && st.phone !== '—' ? st.phone : '';
    const salaryWrap = document.getElementById('stSalaryWrap');
    if (salaryWrap) salaryWrap.hidden = isAdminRow;
    const salEl = document.getElementById('stSalary');
    if (salEl) {
      const salVal = st && !isAdminRow ? Number(st.salary) || 0 : 0;
      salEl.value = salVal > 0 ? salVal.toLocaleString('vi-VN') : '';
    }
    const pwEl = document.getElementById('stPassword');
    pwEl.value = '';
    pwEl.placeholder = st ? 'Để trống nếu giữ nguyên mật khẩu cũ' : 'Nhập mật khẩu (tối thiểu 4 ký tự)';
    document.getElementById('stPasswordLabel').innerHTML = st
      ? 'Mật khẩu mới (tuỳ chọn)'
      : 'Mật khẩu đăng nhập <span class="text-[#E63946]">*</span>';
    ['stCodeErr', 'stNameErr', 'stPhoneErr', 'stSalaryErr', 'stPasswordErr'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    const delWrap = document.getElementById('staffDeleteWrap');
    if (delWrap) delWrap.hidden = !(st && st.role !== 'admin');
    document.getElementById('staffModal').showModal();
    renderIcons();
  }

  function parseSalaryInput(raw) {
    const digits = String(raw || '').replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
  }

  document.getElementById('stSalary')?.addEventListener('blur', (e) => {
    const v = parseSalaryInput(e.target.value);
    if (e.target.value.trim() !== '') e.target.value = v.toLocaleString('vi-VN');
  });

  function openResetPassModal(staff) {
    resetPassStaff = staff;
    document.getElementById('resetPassSub').textContent = `Đặt mật khẩu mới cho ${staff.name} (${staff.code})`;
    document.getElementById('rpNewPassword').value = '';
    document.getElementById('rpNewPasswordErr').hidden = true;
    document.getElementById('resetPassModal').showModal();
    document.getElementById('rpNewPassword').focus();
  }

  document.getElementById('addStaffBtn').addEventListener('click', () => openStaffModal(null));
  document.getElementById('staffModalCancel').addEventListener('click', () => document.getElementById('staffModal').close());
  document.getElementById('staffDeleteBtn')?.addEventListener('click', async () => {
    if (!editingStaffId || !editingStaffObj) return;
    const target = editingStaffObj;
    document.getElementById('staffModal').close();
    const ok = await askConfirm(
      'Xoá tài khoản nhân viên?',
      `Xoá vĩnh viễn tài khoản <strong>${esc(target.name)} (${esc(target.code)})</strong>? Lịch sử đơn hàng vẫn được giữ nguyên.`,
      'Xoá vĩnh viễn'
    );
    if (!ok) return;
    try {
      await API.staff.remove(target.id);
      showToast(`Đã xoá nhân viên ${target.code}.`, 'success');
      loadStaff();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
  document.getElementById('resetPassCancel').addEventListener('click', () => document.getElementById('resetPassModal').close());

  document.getElementById('resetPassForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!resetPassStaff) return;
    const newPass = document.getElementById('rpNewPassword').value.trim();
    const errEl = document.getElementById('rpNewPasswordErr');
    if (newPass.length < 4) {
      errEl.textContent = 'Mật khẩu phải có ít nhất 4 ký tự.';
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    try {
      await API.staff.resetPassword(resetPassStaff.id, newPass);
      document.getElementById('resetPassModal').close();
      showToast(`Đã cập nhật mật khẩu mới cho ${resetPassStaff.code}.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('staffForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('stCode').value.trim().toUpperCase();
    const name = document.getElementById('stName').value.trim();
    const phone = document.getElementById('stPhone').value.trim();
    const salary = parseSalaryInput(document.getElementById('stSalary')?.value);
    const password = document.getElementById('stPassword').value.trim();

    let valid = true;
    const setErr = (id, msg) => {
      const el = document.getElementById(id);
      el.textContent = msg;
      el.hidden = !msg;
      if (msg) valid = false;
    };
    setErr('stCodeErr', code ? '' : 'Vui lòng nhập mã nhân viên.');
    setErr('stNameErr', name ? '' : 'Vui lòng nhập họ tên.');
    setErr('stPhoneErr', phone ? '' : 'Vui lòng nhập số điện thoại hoặc email.');
    if (!editingStaffId && password.length < 4) {
      setErr('stPasswordErr', 'Mật khẩu phải có ít nhất 4 ký tự.');
    } else if (editingStaffId && password && password.length < 4) {
      setErr('stPasswordErr', 'Nếu đổi mật khẩu, cần ít nhất 4 ký tự.');
    } else {
      setErr('stPasswordErr', '');
    }
    if (!valid) return;

    try {
      if (editingStaffId) {
        const patch = editingStaffObj?.role === 'admin'
          ? { name, phone, password }
          : { name, phone, salary, password };
        await API.staff.update(editingStaffId, patch);
        document.getElementById('staffModal').close();
        showToast(`Đã cập nhật thông tin ${code}.`, 'success');
        loadStaff();
      } else {
        const res = await API.staff.create({ code, name, phone, salary, password });
        document.getElementById('staffModal').close();
        showToast(`Đã tạo tài khoản ${res.staff.code} với mức lương ${fmtPrice(salary)}/giờ.`, 'success');
        loadStaff();
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  /* =========================================================
     VIEW 4B: KHÁCH HÀNG (CUSTOMERS)
     ========================================================= */
  let custQuery = '';
  document.getElementById('custSearch')?.addEventListener('input', (e) => {
    custQuery = e.target.value;
    loadCustomers();
  });

  async function loadCustomers() {
    const body = document.getElementById('customersBody');
    body.innerHTML = renderSkeleton(4);

    try {
      const customers = await API.customers.list();
      const q = stripVN(custQuery.trim());
      const filtered = q
        ? customers.filter(
            (c) =>
              stripVN(c.name).includes(q) ||
              stripVN(c.username).includes(q) ||
              stripVN(c.email).includes(q)
          )
        : customers;

      if (filtered.length === 0) {
        body.innerHTML = renderEmpty('Chưa có tài khoản khách hàng nào', 'Khách hàng đăng ký trên trang chủ hoặc trang Đặt món sẽ hiển thị tại đây.');
        renderIcons();
        return;
      }

      body.innerHTML = `
        <div class="overflow-hidden rounded-2xl border border-mist bg-white shadow-sea">
          <div class="overflow-x-auto">
            <table class="pos-table">
              <caption class="sr-only">Danh sách tài khoản khách hàng</caption>
              <thead>
                <tr>
                  <th>Tên đăng nhập</th>
                  <th>Họ tên</th>
                  <th>Email</th>
                  <th class="text-right">Số đơn</th>
                  <th class="text-right">Tổng chi tiêu</th>
                  <th>Trạng thái</th>
                  <th class="text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (c) => `
                  <tr class="!cursor-default">
                    <td class="font-mono text-xs font-extrabold text-deep">${esc(c.username)}</td>
                    <td class="font-bold text-deep">${esc(c.name)}</td>
                    <td class="text-xs text-slate-600">${esc(c.email)}</td>
                    <td class="text-right font-bold tabular-nums">${c.orderCount}</td>
                    <td class="text-right font-extrabold text-[#E63946] tabular-nums">${fmtPrice(c.totalSpent)}</td>
                    <td>
                      <span class="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                        c.active ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'
                      }">${c.active ? 'Hoạt động' : 'Đã khoá'}</span>
                    </td>
                    <td class="text-right whitespace-nowrap">
                      <button type="button" data-reset-cust="${esc(c.id)}" class="pos-icon-btn mr-1" title="Đặt lại mật khẩu" aria-label="Đặt lại mật khẩu ${esc(c.name)}"><i data-lucide="key-round" class="h-4 w-4"></i></button>
                      <button type="button" data-lock-cust="${esc(c.id)}" data-active="${c.active}" class="pos-icon-btn ${
                        c.active ? '!text-amber-700 hover:!bg-amber-50' : '!text-emerald-700 hover:!bg-emerald-50'
                      }" title="${c.active ? 'Khoá tài khoản' : 'Mở khoá'}" aria-label="${c.active ? 'Khoá' : 'Mở khoá'} ${esc(c.name)}">
                        <i data-lucide="${c.active ? 'lock' : 'unlock'}" class="h-4 w-4"></i>
                      </button>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>`;

      body.querySelectorAll('[data-reset-cust]').forEach((b) => {
        b.addEventListener('click', () => {
          const found = customers.find((x) => x.id === b.dataset.resetCust);
          if (found) openResetPassModal({ id: found.id, code: found.username, name: found.name });
        });
      });

      body.querySelectorAll('[data-lock-cust]').forEach((b) => {
        b.addEventListener('click', async () => {
          const isActive = b.dataset.active === 'true';
          const found = customers.find((x) => x.id === b.dataset.lockCust);
          if (!found) return;
          const ok = await askConfirm(
            isActive ? 'Khoá tài khoản khách hàng?' : 'Mở khoá tài khoản?',
            `${isActive ? 'Khoá' : 'Mở khoá'} tài khoản của <strong>${esc(found.name)} (${esc(found.username)})</strong>?`,
            isActive ? 'Khoá ngay' : 'Mở khoá'
          );
          if (!ok) return;
          await API.customers.setActive(found.id, !isActive);
          showToast(isActive ? `Đã khoá tài khoản ${found.username}.` : `Đã mở khoá ${found.username}.`, 'success');
          loadCustomers();
        });
      });

      renderIcons();
    } catch (err) {
      body.innerHTML = renderError(err.message, 'retryCustBtn');
      document.getElementById('retryCustBtn')?.addEventListener('click', loadCustomers);
      renderIcons();
    }
  }

  /* =========================================================
     VIEW 5: ĐÁNH GIÁ (REVIEWS)
     ========================================================= */
  document.getElementById('reviewStarFilter').addEventListener('change', loadReviews);

  async function loadReviews() {
    const body = document.getElementById('reviewsBody');
    body.innerHTML = renderSkeleton(4);
    const starFilter = document.getElementById('reviewStarFilter').value;

    try {
      const reviews = await API.reviews.list();
      const filtered = starFilter ? reviews.filter((r) => String(r.rating) === starFilter) : reviews;
      if (filtered.length === 0) {
        body.innerHTML = renderEmpty('Chưa có đánh giá phù hợp', 'Thử chọn mức sao khác để xem đánh giá của khách.');
        renderIcons();
        return;
      }

      body.innerHTML = `
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          ${filtered
            .map(
              (r) => `
            <article class="flex flex-col justify-between rounded-2xl border border-mist bg-white p-5 shadow-sea">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h3 class="font-bold text-deep">${esc(r.name)}</h3>
                    <p class="text-xs text-slate-500">${esc(r.role)} · ${fmtDateShort(r.createdAt)}</p>
                  </div>
                  <div class="flex items-center gap-0.5 text-amber-400" aria-label="${r.rating} sao">
                    ${Array.from({ length: 5 })
                      .map((_, idx) => `<i data-lucide="star" class="h-4 w-4 ${idx < r.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}"></i>`)
                      .join('')}
                  </div>
                </div>
                <p class="mt-3 text-sm leading-relaxed text-slate-700">${esc(r.content)}</p>
              </div>

              <div class="mt-4 flex items-center justify-between border-t border-mist pt-3">
                <span class="text-xs font-bold ${r.visible ? 'text-emerald-700' : 'text-slate-500'}">
                  ${r.visible ? 'Đang hiển thị trên trang chủ' : 'Đang ẩn khỏi trang chủ'}
                </span>
                <div class="flex items-center gap-1.5">
                  <button type="button" data-toggle-rv="${esc(r.id)}" data-vis="${r.visible}" class="pos-btn-ghost !py-1.5 !px-3 text-xs">
                    <i data-lucide="${r.visible ? 'eye-off' : 'eye'}" class="h-3.5 w-3.5"></i>
                    ${r.visible ? 'Ẩn đánh giá' : 'Hiện đánh giá'}
                  </button>
                  <button type="button" data-del-rv="${esc(r.id)}" class="pos-icon-btn !text-red-600 hover:!bg-red-50" aria-label="Xoá đánh giá">
                    <i data-lucide="trash-2" class="h-4 w-4"></i>
                  </button>
                </div>
              </div>
            </article>`
            )
            .join('')}
        </div>`;

      body.querySelectorAll('[data-toggle-rv]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const curr = btn.dataset.vis === 'true';
          try {
            await API.reviews.setVisible(btn.dataset.toggleRv, !curr);
            showToast(!curr ? 'Đã hiện đánh giá trên trang chủ.' : 'Đã ẩn đánh giá.', 'success');
            loadReviews();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      body.querySelectorAll('[data-del-rv]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await askConfirm('Xoá đánh giá?', 'Bạn chắc chắn muốn xoá vĩnh viễn đánh giá này?', 'Xoá đánh giá');
          if (!ok) return;
          try {
            await API.reviews.remove(btn.dataset.delRv);
            showToast('Đã xoá đánh giá.', 'success');
            loadReviews();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      renderIcons();
    } catch (err) {
      body.innerHTML = renderError(err.message, 'retryReviewsBtn');
      document.getElementById('retryReviewsBtn')?.addEventListener('click', loadReviews);
      renderIcons();
    }
  }

  /* =========================================================
     VIEW 6: CÀI ĐẶT (SETTINGS)
     ========================================================= */
  async function loadSettings() {
    const body = document.getElementById('settingsBody');
    body.innerHTML = renderSkeleton(4);

    try {
      const s = await API.settings.get();
      body.innerHTML = `
        <form id="settingsForm" class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea space-y-4">
            <h2 class="text-base font-extrabold text-deep">Thông tin quán</h2>
            <div>
              <label for="setStoreName" class="pos-label">Tên thương hiệu</label>
              <input type="text" id="setStoreName" class="pos-input" value="${esc(s.storeName)}" required />
            </div>
            <div>
              <label for="setAddress" class="pos-label">Địa chỉ</label>
              <input type="text" id="setAddress" class="pos-input" value="${esc(s.address)}" required />
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label for="setPhone" class="pos-label">Hotline</label>
                <input type="tel" id="setPhone" class="pos-input tabular-nums" value="${esc(s.phone)}" required />
              </div>
              <div>
                <label for="setEmail" class="pos-label">Email liên hệ</label>
                <input type="email" id="setEmail" class="pos-input" value="${esc(s.email || 'tlu@blueisland.vn')}" required />
              </div>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label for="setHours" class="pos-label">Giờ mở cửa (Thứ 2 – Thứ 7)</label>
                <input type="text" id="setHours" class="pos-input tabular-nums" value="${esc(s.openHours)}" placeholder="07:00 - 21:30" required />
              </div>
              <div>
                <label for="setSundayHours" class="pos-label">Giờ mở cửa (Chủ nhật)</label>
                <input type="text" id="setSundayHours" class="pos-input tabular-nums" value="${esc(s.sundayHours || '08:00 - 21:00')}" placeholder="08:00 - 21:00" required />
              </div>
            </div>
            <div>
              <label for="setTables" class="pos-label">Số bàn phục vụ</label>
              <input type="number" id="setTables" class="pos-input tabular-nums bg-slate-50" value="${Number(s.tableCount || 15)}" readonly />
            </div>
            <div class="rounded-2xl border border-mist bg-foam p-3.5">
              <label class="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p class="text-sm font-bold text-deep">Mở nhận đơn online</p>
                  <p class="text-[11px] text-slate-500">Ngoài giờ mở cửa hệ thống tự khoá đặt món; tắt nút này để tạm ngưng nhận đơn ngay lập tức.</p>
                </div>
                <input type="checkbox" id="setAcceptOrders" class="h-5 w-5 shrink-0 accent-ocean rounded" ${s.isAcceptingOrders !== false ? 'checked' : ''} />
              </label>
            </div>
          </div>

          <div class="space-y-6">
            <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea space-y-4">
              <h2 class="text-base font-extrabold text-deep">Ưu đãi sinh viên</h2>
              <label class="flex items-center justify-between gap-3 cursor-pointer">
                <span class="text-sm font-semibold text-deep">Áp dụng giảm giá theo mã sinh viên</span>
                <input type="checkbox" id="setStuEnable" class="h-5 w-5 accent-ocean rounded" ${s.studentDiscountEnabled ? 'checked' : ''} />
              </label>
              <div>
                <label for="setStuPercent" class="pos-label">Mức giảm (%)</label>
                <input type="number" min="0" max="50" id="setStuPercent" class="pos-input tabular-nums" value="${Number(s.studentDiscountPercent ?? 10)}" />
              </div>
            </div>

            <div class="rounded-2xl border border-mist bg-white p-5 shadow-sea space-y-4">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-base font-extrabold text-deep">Tài khoản nhận chuyển khoản (VietQR)</h2>
                <span class="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-[#0623A4]">Chỉ Admin được chỉnh sửa</span>
              </div>
              <div>
                <label for="setBankCode" class="pos-label">Ngân hàng (chuẩn VietQR / NAPAS)</label>
                <select id="setBankCode" class="pos-input" required>
                  ${[
                    ['MB', 'MB Bank (Quân Đội)'],
                    ['VCB', 'Vietcombank'],
                    ['TCB', 'Techcombank'],
                    ['BIDV', 'BIDV'],
                    ['ICB', 'VietinBank'],
                    ['ACB', 'ACB (Á Châu)'],
                    ['VPB', 'VPBank'],
                    ['TPB', 'TPBank'],
                    ['VBA', 'Agribank'],
                    ['STB', 'Sacombank'],
                    ['VIB', 'VIB'],
                    ['HDB', 'HDBank'],
                    ['MSB', 'MSB (Hàng Hải)'],
                    ['OCB', 'OCB (Phương Đông)'],
                    ['SHB', 'SHB'],
                    ['EIB', 'Eximbank'],
                    ['LPB', 'LPBank'],
                    ['SEAB', 'SeABank'],
                    ['NAB', 'Nam A Bank'],
                    ['CAKE', 'CAKE by VPBank'],
                    ['TIMO', 'Timo by BVBank']
                  ]
                    .map(([code, label]) => `<option value="${code}" ${(s.bankCode || 'MB') === code ? 'selected' : ''}>${esc(label)} (${code})</option>`)
                    .join('')}
                </select>
              </div>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label for="setBankAcc" class="pos-label">Số tài khoản</label>
                  <input type="text" id="setBankAcc" class="pos-input font-mono tabular-nums" value="${esc(s.bankAccount)}" placeholder="VD: 0123456789" required />
                </div>
                <div>
                  <label for="setBankOwner" class="pos-label">Chủ tài khoản (không dấu)</label>
                  <input type="text" id="setBankOwner" class="pos-input uppercase" value="${esc(s.bankOwner)}" placeholder="VD: NGUYEN VAN A" required />
                </div>
              </div>
              <div class="flex flex-col items-center gap-3 rounded-2xl border border-shallow bg-foam p-3 sm:flex-row">
                <img id="adminQrPreview" src="" alt="Xem trước VietQR" class="h-32 w-32 shrink-0 rounded-xl border border-mist bg-white object-contain p-1" />
                <div class="text-xs text-slate-600 space-y-1">
                  <p class="font-bold text-deep">Xem trước mã VietQR thật</p>
                  <p>Bạn có thể mở app ngân hàng quét thử ngay mã này để kiểm tra đúng tài khoản nhận tiền.</p>
                  <p class="text-[11px] text-slate-500">Khi khách đặt đơn chuyển khoản, hệ thống tự tạo mã riêng theo <strong>mã đơn</strong> và <strong>tổng tiền đơn</strong>, và tự hết hạn ngay khi nhân viên xác nhận.</p>
                </div>
              </div>
            </div>

            <div class="flex justify-end">
              <button type="submit" class="btn-primary px-6">
                <i data-lucide="save" class="h-4 w-4"></i> Lưu cài đặt
              </button>
            </div>
          </div>
        </form>`;

      const updateQrPreview = () => {
        const code = document.getElementById('setBankCode').value.trim();
        const acc = document.getElementById('setBankAcc').value.replace(/[^0-9A-Za-z]/g, '');
        const owner = document.getElementById('setBankOwner').value.trim().toUpperCase();
        const img = document.getElementById('adminQrPreview');
        if (img && code && acc) {
          img.src = `https://img.vietqr.io/image/${encodeURIComponent(code)}-${encodeURIComponent(acc)}-compact2.png?amount=30000&addInfo=${encodeURIComponent('BLUEISLAND TEST')}&accountName=${encodeURIComponent(owner)}`;
        }
      };
      updateQrPreview();
      ['setBankCode', 'setBankAcc', 'setBankOwner'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', updateQrPreview);
        document.getElementById(id)?.addEventListener('change', updateQrPreview);
      });

      document.getElementById('settingsForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const bankSelect = document.getElementById('setBankCode');
          const bankCode = bankSelect.value.trim();
          const bankLabel = bankSelect.options[bankSelect.selectedIndex]?.textContent?.replace(/\s*\([^)]+\)\s*$/, '') || bankCode;
          await API.settings.update({
            storeName: document.getElementById('setStoreName').value.trim(),
            address: document.getElementById('setAddress').value.trim(),
            phone: document.getElementById('setPhone').value.trim(),
            email: document.getElementById('setEmail').value.trim(),
            openHours: document.getElementById('setHours').value.trim(),
            sundayHours: document.getElementById('setSundayHours').value.trim(),
            isAcceptingOrders: document.getElementById('setAcceptOrders')?.checked !== false,
            studentDiscountEnabled: document.getElementById('setStuEnable').checked,
            studentDiscountPercent: Math.min(50, Math.max(0, Number(document.getElementById('setStuPercent').value) || 0)),
            bankCode,
            bankName: bankLabel,
            bankAccount: document.getElementById('setBankAcc').value.trim(),
            bankOwner: document.getElementById('setBankOwner').value.trim().toUpperCase()
          });
          showToast('Đã lưu cài đặt hệ thống vào MySQL.', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      renderIcons();
    } catch (err) {
      body.innerHTML = renderError(err.message, 'retrySettingsBtn');
      document.getElementById('retrySettingsBtn')?.addEventListener('click', loadSettings);
      renderIcons();
    }
  }

  /* ---------- 4. Hash router ---------- */
  const VIEWS = {
    dashboard: { title: 'Tổng quan', loader: loadDashboard },
    orders: { title: 'Đơn hàng', loader: loadOrders },
    menu: { title: 'Thực đơn', loader: loadMenu },
    staff: { title: 'Nhân viên', loader: loadStaff },
    customers: { title: 'Khách hàng', loader: loadCustomers },
    reviews: { title: 'Đánh giá', loader: loadReviews },
    settings: { title: 'Cài đặt', loader: loadSettings }
  };
  const DEFAULT_VIEW = 'dashboard';

  function route() {
    const key = window.location.hash.replace(/^#/, '');
    if (!VIEWS[key]) {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${DEFAULT_VIEW}`);
      showView(DEFAULT_VIEW);
      return;
    }
    showView(key);
  }

  function showView(key) {
    document.querySelectorAll('[data-view-panel]').forEach((p) => {
      p.hidden = p.dataset.viewPanel !== key;
    });
    document.querySelectorAll('#sideNav [data-view]').forEach((a) => {
      if (a.dataset.view === key) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.getElementById('pageTitle').textContent = VIEWS[key].title;
    document.title = `${VIEWS[key].title} | Quản trị BlueIsland`;
    setDrawer(false);
    VIEWS[key].loader();
  }

  window.addEventListener('hashchange', () => {
    route();
    document.getElementById('main').focus({ preventScroll: false });
  });
  route();

  /* ---------- 5. Đăng xuất ---------- */
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    const ok = await askConfirm('Đăng xuất?', 'Bạn sẽ thoát khỏi trang quản trị và quay về trang chủ.', 'Đăng xuất');
    if (!ok) return;
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('blueisland_user');
    window.location.href = 'index.html';
  });

  renderIcons();
})();
