/* =========================================================
   BlueIsland Coffee – Lớp dữ liệu cho trang Admin (api.js)
   ---------------------------------------------------------
   Kết nối trực tiếp với Backend FastAPI (http://127.0.0.1:8000/api).
   Mọi request cần quyền đều gửi header Authorization: Bearer <token>.
   ========================================================= */
(function () {
  'use strict';

  const USE_MOCK = false;
  const SESSION_KEY = 'bi_pos_session';
  const API_BASE = window.BI_API_BASE || (['127.0.0.1', 'localhost'].includes(window.location.hostname) && window.location.port !== '8000' ? 'http://127.0.0.1:8000/api' : '/api');

  // Dọn sạch dữ liệu giả cũ nếu từng lưu trong localStorage
  try {
    [
      'bi_admin_mock_orders_v1',
      'bi_admin_mock_menu_v1',
      'bi_admin_mock_toppings_v1',
      'bi_admin_mock_staff_v1',
      'bi_admin_mock_shifts_v1',
      'bi_admin_mock_reviews_v1',
      'bi_admin_mock_settings_v1'
    ].forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }

  function getToken() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw).token || '' : '';
    } catch {
      return '';
    }
  }

  async function apiFetch(path, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    let res;
    try {
      res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    } catch {
      throw new Error(`Không thể kết nối tới Backend (${API_BASE}). Hãy chắc chắn server FastAPI đang chạy.`);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detailMsg = Array.isArray(data.detail)
        ? data.detail.map((d) => d.msg || JSON.stringify(d)).join('; ')
        : data.detail;
      throw new Error(detailMsg || data.message || `Lỗi máy chủ (${res.status})`);
    }
    return data;
  }

  function mapProduct(p) {
    return {
      id: String(p.id),
      dbId: p.id,
      name: p.name,
      category: p.category_code,
      price: Number(p.price) || 0,
      desc: p.description || '',
      tag: p.tag || '',
      img: p.image_url || '',
      available: Boolean(p.is_available)
    };
  }

  function mapOrder(o) {
    return {
      id: o.order_code || String(o.id),
      dbId: o.id,
      createdAt: o.created_at ? new Date(o.created_at).getTime() : Date.now(),
      type: o.order_type || 'dine-in',
      table: o.order_type === 'dine-in' ? (o.table_code || 'B01') : 'Mang đi',
      customerName: o.customer_name || 'Khách lẻ',
      studentId: o.student_id || '',
      payMethod: o.payment_method || 'cash',
      subtotal: Number(o.subtotal) || 0,
      discount: Number(o.discount) || 0,
      total: Number(o.total) || 0,
      cashReceived: Number(o.cash_received) || 0,
      status: o.status || 'waiting',
      cancelReason: '',
      staffId: o.staff_id ? String(o.staff_id) : '',
      staffCode: o.staff_name || `NV#${o.staff_id || ''}`,
      items: (o.items || []).map((it) => {
        const opts = Array.isArray(it.options) ? it.options : [];
        const sizeOpt = opts.find((x) => String(x.name || '').startsWith('Size '));
        const sugarOpt = opts.find((x) => String(x.name || '').startsWith('Đường '));
        const iceOpt = opts.find((x) => String(x.name || '').startsWith('Đá '));
        const toppings = opts
          .filter((x) => String(x.name || '').startsWith('Topping: '))
          .map((x) => ({ name: String(x.name).replace(/^Topping:\s*/, ''), price: Number(x.price) || 0 }));
        return {
          id: String(it.product_id),
          name: it.name,
          qty: Number(it.quantity) || 1,
          unitPrice: Number(it.unit_price) || 0,
          size: sizeOpt ? sizeOpt.name.replace('Size ', '') : 'M',
          sugar: sugarOpt ? sugarOpt.name.replace('Đường ', '') : '100%',
          ice: iceOpt ? iceOpt.name.replace('Đá ', '') : '100%',
          toppings
        };
      })
    };
  }

  const ordersApi = {
    async list({ from = '', to = '', status = '', payMethod = '', staffCode = '', q = '', page = 1, pageSize = 20 } = {}) {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (from) params.set('from_date', from);
      if (to) params.set('to_date', to);
      const queryStr = params.toString() ? `?${params.toString()}` : '';
      const raw = await apiFetch(`/orders${queryStr}`);
      let list = (Array.isArray(raw) ? raw : []).map(mapOrder);

      if (payMethod) list = list.filter((o) => o.payMethod === payMethod);
      if (staffCode) {
        const needle = String(staffCode).toLowerCase();
        list = list.filter((o) => o.staffId === String(staffCode) || o.staffCode.toLowerCase().includes(needle));
      }
      if (q && q.trim()) {
        const needle = q.trim().toLowerCase();
        list = list.filter(
          (o) =>
            o.id.toLowerCase().includes(needle) ||
            (o.table || '').toLowerCase().includes(needle) ||
            (o.customerName || '').toLowerCase().includes(needle)
        );
      }

      const total = list.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
      const start = (safePage - 1) * pageSize;
      return {
        items: list.slice(start, start + pageSize),
        allFiltered: list,
        total,
        page: safePage,
        pageSize,
        totalPages
      };
    },

    async get(id) {
      const raw = await apiFetch('/orders');
      const found = (Array.isArray(raw) ? raw : []).find((o) => o.order_code === id || String(o.id) === String(id));
      if (!found) throw new Error('Không tìm thấy đơn hàng.');
      return mapOrder(found);
    },

    async cancel(id, reason) {
      if (!reason || !String(reason).trim()) {
        throw new Error('Vui lòng nhập lý do huỷ đơn.');
      }
      const order = await this.get(id);
      return apiFetch(`/admin/orders/${order.dbId}`, { method: 'DELETE' });
    }
  };

  const menuApi = {
    async list() {
      const raw = await apiFetch('/menu?available=false');
      return (Array.isArray(raw) ? raw : []).map(mapProduct);
    },

    async create(item) {
      const created = await apiFetch('/admin/menu', {
        method: 'POST',
        body: JSON.stringify({
          name: item.name,
          description: item.desc || '',
          price: Math.max(1, Math.round(Number(item.price) || 0)),
          image_url: item.img || '',
          tag: item.tag || null,
          category_code: item.category,
          is_available: item.available !== false
        })
      });
      return mapProduct(created);
    },

    async update(id, patch) {
      const current = await apiFetch(`/menu/${encodeURIComponent(id)}`);
      const payload = {
        name: patch.name !== undefined ? patch.name : current.name,
        description: patch.desc !== undefined ? patch.desc : current.description || '',
        price: patch.price !== undefined ? Math.max(1, Math.round(Number(patch.price) || 0)) : current.price,
        image_url: patch.img !== undefined ? patch.img : current.image_url || '',
        tag: patch.tag !== undefined ? patch.tag || null : current.tag,
        category_code: patch.category !== undefined ? patch.category : current.category_code,
        is_available: patch.available !== undefined ? Boolean(patch.available) : Boolean(current.is_available)
      };
      const updated = await apiFetch(`/admin/menu/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      return mapProduct(updated);
    },

    async remove(id) {
      return apiFetch(`/admin/menu/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
  };

  /* Các cấu hình phụ chưa có endpoint riêng ở backend -> lưu localStorage cấu hình trình duyệt */
  function loadLocal(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveLocal(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      // ignore
    }
  }

  const LOCAL_KEYS = {
    TOPPINGS: 'bi_cfg_toppings_v1',
    SETTINGS: 'bi_cfg_settings_v1',
    REVIEWS: 'bi_cfg_reviews_v1'
  };

  const toppingsApi = {
    async list() {
      return apiFetch('/toppings?available=false');
    },
    async create(tp) {
      return apiFetch('/admin/toppings', {
        method: 'POST',
        body: JSON.stringify({
          name: tp.name,
          price: Math.max(0, Math.round(Number(tp.price) || 0)),
          available: tp.available !== false
        })
      });
    },
    async update(id, patch) {
      return apiFetch(`/admin/toppings/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(patch)
      });
    },
    async remove(id) {
      return apiFetch(`/admin/toppings/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    }
  };

  const staffApi = {
    async list() {
      const raw = await apiFetch('/admin/staff');
      return (Array.isArray(raw) ? raw : [])
        .filter((u) => u.role !== 'customer')
        .map((u) => ({
          id: String(u.id),
          dbId: u.id,
          code: u.employee_code || String(u.username || '').toUpperCase(),
          username: u.username,
          role: u.role,
          name: u.full_name,
          phone: u.email || '—',
          defaultShift: u.role === 'admin' ? 'Quản trị viên' : 'Nhân viên POS',
          salary: u.role === 'admin' ? null : Number(u.salary) || 0,
          active: Boolean(u.is_active),
          lastLogin: null
        }));
    },

    async create(data) {
      const username = (data.code || `nv${Date.now()}`).toLowerCase();
      const created = await apiFetch('/admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          username,
          full_name: data.name,
          password: data.password,
          email: data.phone || null,
          employee_code: data.code,
          salary: Math.max(0, Math.round(Number(data.salary) || 0)),
          role: 'staff'
        })
      });
      return {
        staff: {
          id: String(created.id),
          code: created.employee_code || created.username.toUpperCase(),
          name: created.full_name,
          salary: Number(created.salary) || 0
        }
      };
    },

    async update(id, patch) {
      const body = {};
      if (patch.name !== undefined) body.full_name = patch.name;
      if (patch.phone !== undefined) body.email = patch.phone;
      if (patch.salary !== undefined) body.salary = Math.max(0, Math.round(Number(patch.salary) || 0));
      if (patch.password) body.password = patch.password;
      return apiFetch(`/admin/staff/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(body)
      });
    },

    async resetPassword(id, password) {
      return apiFetch(`/admin/staff/${encodeURIComponent(id)}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password })
      });
    },

    async setActive(id, bool) {
      return apiFetch(`/admin/staff/${encodeURIComponent(id)}/active?active=${Boolean(bool)}`, {
        method: 'PATCH'
      });
    },

    async remove(id) {
      return apiFetch(`/admin/staff/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    }
  };

  const shiftsApi = {
    async list({ from = '', to = '', staffId = '' } = {}) {
      const params = new URLSearchParams();
      if (from) params.set('from_date', from);
      if (to) params.set('to_date', to);
      if (staffId) params.set('staff_id', staffId);
      const q = params.toString() ? `?${params.toString()}` : '';
      const raw = await apiFetch(`/admin/shifts${q}`);
      return (Array.isArray(raw) ? raw : []).map((sh) => ({
        id: String(sh.id),
        staffId: sh.staff_id ? String(sh.staff_id) : '',
        staffCode: sh.staff_code || '',
        staffName: sh.staff_name || '',
        startTime: sh.started_at ? new Date(sh.started_at).getTime() : Date.now(),
        endTime: sh.ended_at ? new Date(sh.ended_at).getTime() : Date.now(),
        orderCount: Number(sh.order_count) || 0,
        cashTotal: Number(sh.cash_total) || 0,
        transferTotal: Number(sh.transfer_total) || 0
      }));
    }
  };

  const reviewsApi = {
    async list() {
      return apiFetch('/admin/reviews');
    },
    async setVisible(id, bool) {
      return apiFetch(`/admin/reviews/${encodeURIComponent(id)}/visibility`, {
        method: 'PATCH',
        body: JSON.stringify({ visible: Boolean(bool) })
      });
    },
    async remove(id) {
      return apiFetch(`/admin/reviews/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    }
  };

  const settingsApi = {
    async get() {
      return apiFetch('/settings');
    },
    async update(patch) {
      return apiFetch('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(patch)
      });
    }
  };

  const statsApi = {
    async summary({ from = '', to = '' } = {}) {
      const now = new Date(); // ngày theo giờ máy (toISOString là giờ UTC nên 0–7h sáng VN sẽ ra hôm qua)
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const fromDate = from || todayStr;
      const toDate = to || todayStr;
      const dayDiff = Math.max(
        1,
        Math.min(90, Math.round((new Date(toDate) - new Date(fromDate)) / 86400000) + 1)
      );

      const [sumRes, dailyRes, topRes, ordersRes] = await Promise.all([
        apiFetch(`/admin/stats/summary?from_date=${encodeURIComponent(fromDate)}&to_date=${encodeURIComponent(toDate)}`),
        apiFetch(`/admin/stats/daily?days=${dayDiff}`),
        apiFetch('/admin/stats/top-products?limit=5'),
        apiFetch(`/orders?from_date=${encodeURIComponent(fromDate)}&to_date=${encodeURIComponent(toDate)}`)
      ]);

      const orderCount = Number(sumRes.order_count) || 0;
      const cancelledCount = Number(sumRes.cancelled_count) || 0;
      const totalAll = orderCount + cancelledCount;
      const revenue = Number(sumRes.revenue) || 0;
      const avgOrder = orderCount > 0 ? Math.round(revenue / orderCount) : 0;
      const cancelRate = totalAll > 0 ? Number(((cancelledCount / totalAll) * 100).toFixed(1)) : 0;

      const dailyList = Array.isArray(dailyRes) ? dailyRes : [];
      return {
        kpi: {
          revenue: { value: revenue, diff: 0 },
          orderCount: { value: orderCount, diff: 0 },
          avgOrder: { value: avgOrder, diff: 0 },
          cancelRate: { value: cancelRate, diff: 0 }
        },
        chartRevenue: {
          labels: dailyList.map((d) => String(d.date).slice(5).split('-').reverse().join('/')),
          values: dailyList.map((d) => Number(d.revenue) || 0),
          isSingleDay: false
        },
        chartPayment: {
          cash: Number(sumRes.cash_revenue) || 0,
          transfer: Number(sumRes.transfer_revenue) || 0
        },
        topItems: (Array.isArray(topRes) ? topRes : []).map((it) => ({
          name: it.name,
          qty: Number(it.quantity) || 0,
          revenue: Number(it.revenue) || 0
        })),
        recentOrders: (Array.isArray(ordersRes) ? ordersRes : []).slice(0, 5).map(mapOrder)
      };
    }
  };

  const customersApi = {
    async list() {
      const [usersRaw, ordersRaw] = await Promise.all([apiFetch('/admin/staff'), apiFetch('/orders')]);
      const statsMap = new Map();
      (Array.isArray(ordersRaw) ? ordersRaw : []).forEach((o) => {
        if (o.status === 'cancelled') return;
        const prev = statsMap.get(o.staff_id) || { orderCount: 0, totalSpent: 0 };
        prev.orderCount += 1;
        prev.totalSpent += Number(o.total) || 0;
        statsMap.set(o.staff_id, prev);
      });

      return (Array.isArray(usersRaw) ? usersRaw : [])
        .filter((u) => u.role === 'customer')
        .map((u) => {
          const st = statsMap.get(u.id) || { orderCount: 0, totalSpent: 0 };
          return {
            id: String(u.id),
            dbId: u.id,
            username: u.username,
            name: u.full_name,
            email: u.email || '—',
            active: Boolean(u.is_active),
            orderCount: st.orderCount,
            totalSpent: st.totalSpent
          };
        });
    },

    async setActive(id, bool) {
      return apiFetch(`/admin/staff/${encodeURIComponent(id)}/active?active=${Boolean(bool)}`, {
        method: 'PATCH'
      });
    },

    async resetPassword(id, password) {
      return apiFetch(`/admin/staff/${encodeURIComponent(id)}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password })
      });
    }
  };

  window.BI_API = {
    USE_MOCK,
    API_BASE,
    orders: ordersApi,
    menu: menuApi,
    toppings: toppingsApi,
    staff: staffApi,
    customers: customersApi,
    shifts: shiftsApi,
    reviews: reviewsApi,
    settings: settingsApi,
    stats: statsApi
  };
})();
