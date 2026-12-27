// ==================== CHECK-IN NGÀY THI ĐẤU ====================
// VĐV quét mã QR ở bàn đón (…?giai=<mã giải>#check-in), chọn tên mình, nhập SĐT đã đăng ký rồi bấm "Tôi đã có mặt".
// BTC / Trọng tài thấy bảng theo dõi từng đội và bấm hộ được.
// Dữ liệu: mlp_giai/<giải>/checkin/{open, list/<mã VĐV>: {at, by}}. Rules chỉ nhận lượt tự bấm khi check-in đang mở
// và SĐT gửi kèm (edit_proofs, chỉ BTC đọc) khớp SĐT đã đăng ký.
(() => {
    'use strict';
    const ROOT = MLP_EVENT_ROOT ? `${MLP_EVENT_ROOT}/checkin` : '';
    const POLL_MS = 5000;
    const MINE_KEY = `mlp_checkin_${MLP_EVENT_ID || ''}`;
    const NOW = { '.sv': 'timestamp' };

    let data = null;          // null: chưa tải xong
    let problem = '';         // 'rules' | 'net'
    let picked = '';          // mã VĐV khách đang chọn
    let onlyMissing = false;
    let busy = false;
    let shell = '';           // khung đang hiện: 'staff' | 'pick' | 'phone' | 'done' | 'note…'
    let painted = '';
    let timer = null;
    let loading = false;

    const $ = (sel) => document.querySelector(`#checkin-body ${sel}`);
    const view = () => document.getElementById('checkin-view');
    const visible = () => Boolean(view() && !view().classList.contains('hidden'));
    const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
    const isOpen = () => Boolean(data && data.open === true);
    const entry = (id) => (data && data.list && data.list[id]) || null;
    const roster = () => (appState.athletes || []).filter(a => a && a.id && !a.pendingApproval);
    const byId = (id) => roster().find(a => a.id === id) || null;
    const clock = (at) => (at ? new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '');
    const teamName = (id) => (window.TDF && TDF.isFormatMode() ? TDF.entryName(id) : (appState.teams[id] || {}).name) || '';
    const checkinUrl = () => `${PUBLIC_MLP_URL}?giai=${encodeURIComponent(MLP_EVENT_ID || '')}#check-in`;

    const readMine = () => { try { return localStorage.getItem(MINE_KEY) || ''; } catch (_) { return ''; } };
    const saveMine = (id) => { try { id ? localStorage.setItem(MINE_KEY, id) : localStorage.removeItem(MINE_KEY); } catch (_) {} };

    // Các nhóm để hiện: từng đội theo thứ tự, cuối cùng là người chưa có đội
    function groups() {
        const people = roster().slice().sort((a, b) => (a.order || 0) - (b.order || 0));
        const list = sortedTeamIds()
            .map(id => ({ name: teamName(id), members: people.filter(a => a.teamId === id) }))
            .filter(g => g.members.length);
        const rest = people.filter(a => !a.teamId || !appState.teams[a.teamId]);
        if (rest.length) list.push({ name: 'Chưa phân đội', members: rest });
        return list;
    }

    // ---------- Tải dữ liệu ----------
    async function load() {
        if (!ROOT || loading) return;
        loading = true;
        try {
            data = (await fbRest('GET', ROOT)) || {};
            problem = '';
        } catch (err) {
            problem = isDeniedErr(err) ? 'rules' : 'net';
        } finally {
            loading = false;
        }
        render();
    }
    function tick() {
        if (!visible()) { clearInterval(timer); timer = null; return; }
        if (!document.hidden) load();
    }
    function show() {
        render();
        load();
        if (!timer) timer = setInterval(tick, POLL_MS);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && visible()) load(); });

    // ---------- Ghi dữ liệu ----------
    async function setPresent(id, present) {
        const before = entry(id);
        data = data || {};
        data.list = data.list || {};
        if (present) data.list[id] = { at: Date.now(), by: 'btc' }; else delete data.list[id];
        render();
        try {
            await fbRest('PATCH', '', { [`${ROOT}/list/${id}`]: present ? { at: NOW, by: 'btc' } : null });
        } catch (err) {
            if (before) data.list[id] = before; else delete data.list[id];
            showToast(isDeniedErr(err) ? '⚠️ Không có quyền ghi check-in. Kiểm tra Rules Firebase.' : '⚠️ Mạng yếu, chưa lưu được. Bấm lại giúp nhé.');
            render();
        }
    }
    async function setOpen(open) {
        if (!isBtcMode()) return;
        try {
            await fbRest('PATCH', '', { [`${ROOT}/open`]: open });
            showToast(open ? '✅ Đã mở check-in. VĐV quét mã là bấm được.' : '🔒 Đã đóng check-in.');
        } catch (err) {
            showToast(isDeniedErr(err) ? '⚠️ Chưa dán Rules check-in vào Firebase.' : '⚠️ Mạng yếu, chưa lưu được. Bấm lại giúp nhé.');
        }
        load();
    }
    async function reset() {
        if (!isBtcMode()) return;
        const ok = await uiConfirm({
            title: 'Xóa hết dấu check-in?',
            message: 'Dùng sau khi chạy thử. Mọi VĐV trở về "chưa đến". Danh sách, đội và lịch giữ nguyên.',
            confirmText: 'Xóa dấu check-in',
            danger: true
        });
        if (!ok) return;
        try {
            await fbRest('PATCH', '', { [`${ROOT}/list`]: null });
            showToast('Đã xóa hết dấu check-in.');
        } catch (_) {
            showToast('⚠️ Chưa xóa được, vui lòng thử lại.');
        }
        load();
    }
    // Gọi khi BTC xóa toàn bộ dữ liệu giải
    function clearAll() {
        data = {};
        saveMine('');
        return ROOT ? fbRest('PATCH', '', { [ROOT]: null }) : Promise.resolve();
    }

    async function submitSelf(event) {
        event.preventDefault();
        if (busy) return;
        const ath = byId(picked);
        const typed = String(($('[data-phone]') || {}).value || '');
        const phones = [...new Set([normalizePhoneV3(typed), phoneKeyV3(typed)])].filter(p => p.length >= 9);
        if (!ath) { picked = ''; render(); return; }
        if (!phones.length) { formError('Nhập đủ số điện thoại đã dùng khi đăng ký.'); return; }
        busy = true;
        formError('');
        const btn = $('[data-submit]');
        btn.disabled = true;
        btn.textContent = 'Đang gửi…';
        let done = false, denied = false;
        for (const phone of phones) {
            try {
                await fbRest('PATCH', '', {
                    [`${EDIT_PROOFS_PATH}/${ath.id}`]: { phone, updatedAt: NOW },
                    [`${ROOT}/list/${ath.id}`]: { at: NOW, by: 'self' }
                });
                done = true;
                break;
            } catch (err) {
                denied = isDeniedErr(err);
                if (!denied) break;
            }
        }
        busy = false;
        await load();
        // Bị từ chối nhưng đã có dấu: BTC vừa bấm hộ, hoặc lần gửi trước đã tới nơi
        if (done || entry(ath.id)) {
            saveMine(ath.id);
            picked = '';
            render();
            return;
        }
        if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Tôi đã có mặt'; }
        formError(denied
            ? 'Số điện thoại chưa khớp với số đã đăng ký. Thử lại, hoặc nhờ BTC ở bàn đón bấm giúp.'
            : 'Mạng yếu, chưa gửi được. Bấm lại, hoặc nhờ BTC ở bàn đón bấm giúp.');
    }
    function formError(text) {
        const el = $('[data-error]');
        if (el) { el.textContent = text; el.classList.toggle('hidden', !text); }
    }

    // ---------- Giao diện ----------
    const CARD = 'bg-td-card rounded-3xl border border-td-border shadow-sm';
    function setShell(name, html) {
        if (shell === name) return false;
        shell = name;
        painted = '';
        document.getElementById('checkin-body').innerHTML = html;
        return true;
    }
    // Chỉ vẽ lại khi nội dung đổi, để không mất chỗ đang cuộn / đang gõ
    function paint(sel, html) {
        if (painted === html) return;
        painted = html;
        const el = $(sel);
        if (el) el.innerHTML = html;
    }

    function render() {
        if (!visible()) return;
        document.getElementById('checkin-event').textContent = MLP_EVENT_TITLE;
        if (canScoreMatches()) return renderStaff();
        const mine = byId(readMine());
        if (mine && entry(mine.id)) return renderDone(mine);
        const waiting = data === null || !lastRemoteMain;
        if (problem === 'net' && waiting) return note('📶', 'Mạng yếu, chưa tải được', 'Trang sẽ tự thử lại. Nếu chờ lâu, mời bạn tới bàn đón để BTC bấm giúp.');
        if (!problem && waiting) return note('⏳', 'Đang tải danh sách…', '');
        if (problem === 'rules' || !isOpen()) return note('🕒', 'Check-in chưa mở', 'BTC sẽ mở check-in khi bắt đầu đón đội. Trang tự cập nhật, bạn không cần tải lại.');
        if (picked && byId(picked)) return renderPhone(byId(picked));
        renderPick();
    }

    function note(icon, title, text) {
        setShell(`note:${title}`, `<div class="${CARD} p-8 text-center space-y-2">
            <div class="text-4xl">${icon}</div>
            <h3 class="font-display font-extrabold text-xl text-td-dark">${title}</h3>
            <p class="text-sm text-td-textMuted">${text}</p></div>`);
    }

    function renderPick() {
        setShell('pick', `<div class="${CARD} p-5 sm:p-6 space-y-4">
            <div><label for="checkin-search" class="block font-display font-extrabold text-lg text-td-dark mb-2">Bạn tên gì?</label>
            <input id="checkin-search" data-search type="search" autocomplete="off" placeholder="Gõ tên của bạn" class="w-full px-4 py-3.5 rounded-2xl border border-td-border bg-white text-base text-td-textMain focus:outline-none focus:ring-2 focus:ring-td-primary"></div>
            <div data-list class="space-y-4"></div></div>`);
        const q = fold($('[data-search]').value);
        const html = groups().map(g => {
            const rows = g.members.filter(a => !q || fold(a.name).includes(q) || fold(g.name).includes(q));
            if (!rows.length) return '';
            return `<div><div class="text-xs font-extrabold uppercase tracking-wider text-td-textMuted mb-1.5">${escapeHTML(g.name)}</div>
                <div class="grid sm:grid-cols-2 gap-2">${rows.map(a => {
                    const e = entry(a.id);
                    return e
                        ? `<div class="px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex justify-between gap-2"><span class="font-bold">${escapeHTML(a.name)}</span><span class="shrink-0">✓ ${clock(e.at)}</span></div>`
                        : `<button type="button" data-pick="${escapeHTML(a.id)}" class="px-4 py-3 rounded-2xl bg-white border border-td-border text-left text-sm font-bold text-td-dark hover:border-td-primary active:bg-td-lightBg">${escapeHTML(a.name)}</button>`;
                }).join('')}</div></div>`;
        }).join('');
        paint('[data-list]', html || '<p class="text-sm text-td-textMuted text-center py-4">Không thấy tên này. Mời bạn tới bàn đón để BTC kiểm tra.</p>');
    }

    function renderPhone(ath) {
        setShell(`phone:${ath.id}`, `<form data-form class="${CARD} p-5 sm:p-6 space-y-4">
            <div><p class="text-sm text-td-textMuted">${escapeHTML(teamName(ath.teamId) || 'Chưa phân đội')}</p>
            <h3 class="font-display font-extrabold text-2xl text-td-dark">${escapeHTML(ath.name)}</h3></div>
            <div><label for="checkin-phone" class="block text-sm font-bold text-td-textMain mb-2">Số điện thoại đã đăng ký</label>
            <input id="checkin-phone" data-phone type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="09…" class="w-full px-4 py-3.5 rounded-2xl border border-td-border bg-white text-lg font-bold text-td-textMain focus:outline-none focus:ring-2 focus:ring-td-primary">
            <p data-error role="alert" class="hidden mt-2 text-sm font-bold text-rose-700"></p></div>
            <button data-submit type="submit" class="w-full py-4 rounded-2xl btn-td-orange font-display font-extrabold text-base shadow-lg disabled:opacity-60">Tôi đã có mặt</button>
            <button type="button" data-back class="w-full py-2 text-sm font-bold text-td-textMuted">Không phải tôi, chọn lại</button></form>`);
        if (entry(ath.id) && !busy) { picked = ''; render(); }
    }

    function firstMatch(teamId) {
        if (!teamId) return null;
        const target = getTargetScore();
        const done = (m) => (window.TDF && TDF.isFormatMode() ? Boolean(m.done) : m.scoreA >= target || m.scoreB >= target);
        return (appState.matches || []).find(m => m && (m.teamA === teamId || m.teamB === teamId) && !done(m)) || null;
    }
    function renderDone(ath) {
        setShell('done', '<div data-list></div>');
        const mates = roster().filter(a => ath.teamId && a.teamId === ath.teamId);
        const m = firstMatch(ath.teamId);
        const court = m ? matchCourtOf(m) : '';
        const rival = m ? teamName(m.teamA === ath.teamId ? m.teamB : m.teamA) : '';
        paint('[data-list]', `<div class="space-y-4">
            <div class="rounded-3xl bg-emerald-600 text-white p-6 sm:p-8 text-center space-y-1 shadow-lg">
                <div class="text-5xl">✓</div>
                <h3 class="font-display font-extrabold text-2xl">${escapeHTML(ath.name)}</h3>
                <p class="font-bold">Đã check-in lúc ${clock(entry(ath.id).at)}</p></div>
            ${ath.teamId ? `<div class="${CARD} p-5 sm:p-6 space-y-3">
                <div class="flex justify-between gap-3"><h4 class="font-display font-extrabold text-lg text-td-dark">${escapeHTML(teamName(ath.teamId))}</h4>
                <span class="font-extrabold text-td-dark shrink-0">${mates.filter(a => entry(a.id)).length}/${mates.length} có mặt</span></div>
                ${m ? `<p class="text-sm text-td-textMain">Trận tới: <strong>${escapeHTML(m.id)}</strong>${court ? ` · Sân ${escapeHTML(court)}` : ''}${rival ? ` · gặp <strong>${escapeHTML(rival)}</strong>` : ''}</p>` : ''}
                <ul class="grid sm:grid-cols-2 gap-1.5 text-sm">${mates.map(a => `<li class="${entry(a.id) ? 'text-emerald-700 font-bold' : 'text-td-textMuted'}">${entry(a.id) ? '✓' : '○'} ${escapeHTML(a.name)}</li>`).join('')}</ul></div>` : ''}
            <button type="button" data-ops class="w-full py-3.5 rounded-2xl btn-td-orange font-display font-bold text-sm shadow-lg">Xem lịch và tỷ số</button>
            <button type="button" data-other class="w-full py-2 text-sm font-bold text-td-textMuted">Check-in cho người khác trên máy này</button></div>`);
    }

    function renderStaff() {
        const btc = isBtcMode();
        setShell(`staff:${btc}`, '<div data-list></div>');
        const people = roster(), here = people.filter(a => entry(a.id)).length;
        const btn = 'px-4 py-2.5 rounded-2xl text-xs font-extrabold shadow-xs';
        const status = problem === 'rules'
            ? '<div class="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-sm text-amber-900"><strong>Chưa dùng được check-in.</strong> Cần dán Rules mới vào Firebase, rồi tải lại trang này.</div>'
            : problem === 'net' ? '<div class="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-sm text-amber-900">Mạng yếu, số liệu có thể chưa mới nhất.</div>' : '';
        const teams = groups().map(g => {
            const count = g.members.filter(a => entry(a.id)).length;
            const rows = g.members.filter(a => !onlyMissing || !entry(a.id));
            if (onlyMissing && !rows.length) return '';
            const full = count === g.members.length;
            return `<div class="${CARD} overflow-hidden">
                <div class="px-4 py-3 flex justify-between items-center gap-3 ${full ? 'bg-emerald-600 text-white' : 'bg-td-dark text-white'}">
                    <h4 class="font-display font-extrabold">${escapeHTML(g.name)}</h4><span class="font-extrabold shrink-0">${full ? '✓ ' : ''}${count}/${g.members.length}</span></div>
                <ul class="divide-y divide-slate-100">${rows.map(a => {
                    const e = entry(a.id), phone = btc && !e ? phoneKeyV3(privateAthletePhones[a.id]) : '';
                    return `<li class="px-4 py-2.5 flex items-center justify-between gap-3">
                        <div class="min-w-0"><div class="text-sm font-bold text-td-textMain">${escapeHTML(a.name)}</div>
                        <div class="text-xs text-td-textMuted">${e ? `${clock(e.at)} · ${e.by === 'self' ? 'tự quét' : 'BTC bấm'}` : 'Chưa đến'}${phone ? ` · <a class="font-bold text-td-dark underline" href="tel:${phone}">Gọi ${phone}</a>` : ''}</div></div>
                        <button type="button" data-${e ? 'absent' : 'present'}="${escapeHTML(a.id)}" class="shrink-0 px-3.5 py-2.5 rounded-xl text-xs font-extrabold ${e ? 'bg-slate-100 text-slate-600' : 'bg-emerald-600 text-white'}">${e ? 'Bỏ dấu' : 'Có mặt'}</button></li>`;
                }).join('')}</ul></div>`;
        }).join('');
        paint('[data-list]', `<div class="space-y-4">${status}
            <div class="${CARD} p-5 flex flex-wrap items-center justify-between gap-4">
                <div><div class="font-display font-extrabold text-3xl text-td-dark">${here}/${people.length} <span class="text-base">VĐV có mặt</span></div>
                <div class="text-sm font-bold ${isOpen() ? 'text-emerald-700' : 'text-td-textMuted'}">${isOpen() ? '● Đang mở cho VĐV tự quét' : '○ Đang đóng, VĐV chưa tự bấm được'}</div></div>
                <div class="flex flex-wrap gap-2">
                    ${btc ? `<button type="button" data-open="${isOpen() ? '' : '1'}" class="${btn} ${isOpen() ? 'bg-slate-700 text-white' : 'bg-emerald-600 text-white'}">${isOpen() ? '🔒 Đóng check-in' : '▶ Mở check-in'}</button>
                    <button type="button" data-qr class="${btn} bg-td-primary text-white">🖨️ Tải mã QR để in</button>` : ''}
                    <button type="button" data-missing aria-pressed="${onlyMissing}" class="${btn} ${onlyMissing ? 'bg-td-orange text-white' : 'bg-td-lightBg text-td-dark'}">${onlyMissing ? 'Hiện tất cả' : 'Chỉ người chưa đến'}</button>
                    ${btc && here ? `<button type="button" data-reset class="${btn} bg-rose-50 text-rose-700 border border-rose-200">Xóa dấu chạy thử</button>` : ''}</div></div>
            <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">${teams || `<p class="text-sm text-td-textMuted">${people.length ? 'Tất cả VĐV đã có mặt.' : 'Chưa có VĐV nào được duyệt.'}</p>`}</div></div>`);
    }

    // ---------- Tờ A4 có mã QR để in ----------
    async function drawQrSheet() {
        await ensureQrLib();
        await Promise.all([600, 700, 800].map(w => document.fonts.load(`${w} 40px "Be Vietnam Pro"`, 'Quét mã để check-in ạ'))).catch(() => {});
        const W = 1654, H = 2339, FONT = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
        const canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d');
        const text = (s, y, size, weight, color, maxW = W - 240, lines = 1) => {
            ctx.fillStyle = color;
            ctx.textAlign = 'center';
            let rows;
            for (let px = size; ; px -= 4) {
                ctx.font = `${weight} ${px}px ${FONT}`;
                rows = [''];
                String(s).split(/\s+/).forEach(word => {
                    const next = `${rows[rows.length - 1]} ${word}`.trim();
                    if (rows[rows.length - 1] && ctx.measureText(next).width > maxW) rows.push(word); else rows[rows.length - 1] = next;
                });
                if (px <= 32 || (rows.length <= lines && rows.every(r => ctx.measureText(r).width <= maxW))) { size = px; break; }
            }
            rows.forEach((r, i) => ctx.fillText(r, W / 2, y + i * size * 1.25));
            return y + (rows.length - 1) * size * 1.25;
        };
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#00686B';
        ctx.fillRect(0, 0, W, 560);
        ctx.fillStyle = '#E5C158';
        ctx.fillRect(0, 560, W, 14);
        text('CHECK-IN VĐV', 220, 150, 800, '#FDE047');
        text(MLP_EVENT_TITLE, 350, 64, 700, '#fff', W - 240, 2);
        const { n, isDark } = buildQrMatrix(checkinUrl());
        const cell = Math.floor(900 / n), size = cell * n, x0 = Math.round((W - size) / 2), y0 = 680;
        ctx.fillStyle = '#000';
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (isDark(r, c)) ctx.fillRect(x0 + c * cell, y0 + r * cell, cell, cell);
        const y = y0 + size + 150;
        text('Mở camera điện thoại, quét mã này', y, 66, 800, '#00686B');
        ['1. Chọn tên của bạn', '2. Nhập số điện thoại đã đăng ký', '3. Bấm "Tôi đã có mặt"'].forEach((s, i) => text(s, y + 120 + i * 88, 54, 600, '#2D3748'));
        text('Không quét được? Tới bàn đón, BTC bấm giúp.', H - 110, 44, 600, '#64748B');
        return canvas;
    }
    async function downloadQr() {
        try {
            const canvas = await drawQrSheet();
            const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'Check-in-ma-QR-A4.png';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
            showToast('Đã tải tờ A4 có mã QR. In ra và dán ở bàn đón.');
        } catch (err) {
            console.error('QR sheet error:', err);
            showToast('⚠️ Chưa tạo được mã QR, vui lòng tải lại trang.');
        }
    }

    // ---------- Sự kiện ----------
    document.addEventListener('click', (ev) => {
        const b = ev.target.closest && ev.target.closest('#checkin-body button');
        if (!b) return;
        const d = b.dataset;
        if ('pick' in d) {
            picked = d.pick;
            render();
            const input = $('[data-phone]');
            if (input) input.focus();
        } else if ('back' in d) { picked = ''; render(); }
        else if ('other' in d) { saveMine(''); picked = ''; render(); }
        else if ('ops' in d) switchPageView('operations');
        else if (!canScoreMatches()) return;
        else if ('present' in d) setPresent(d.present, true);
        else if ('absent' in d) setPresent(d.absent, false);
        else if ('missing' in d) { onlyMissing = !onlyMissing; render(); }
        else if ('open' in d) setOpen(Boolean(d.open));
        else if ('qr' in d) downloadQr();
        else if ('reset' in d) reset();
    });
    document.addEventListener('input', (ev) => { if (ev.target.matches && ev.target.matches('#checkin-body [data-search]')) render(); });
    document.addEventListener('submit', (ev) => { if (ev.target.matches && ev.target.matches('#checkin-body [data-form]')) submitSelf(ev); });

    window.CheckIn = { show, render, clearAll, drawQrSheet };
})();
