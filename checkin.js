// ==================== CHECK-IN NGÀY THI ĐẤU ====================
// VĐV quét mã QR ở bàn đón (…?giai=<mã giải>#check-in), gõ tên, nhập SĐT đã đăng ký (trang tự nhận ra đội) rồi bấm "Tôi đã có mặt".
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
    let shell = '';           // khung đang hiện: 'staff' | 'form' | 'done' | 'note…'
    let painted = {};
    let timer = null;
    let loading = false;

    // Máy đang đăng nhập BTC / Trọng tài có 2 thẻ: 'form' (màn hình VĐV thấy khi quét mã) và 'board' (bảng theo dõi).
    // Mở trang từ mã QR hoặc link thì vào 'form'; bấm Check-in trong menu thì vào 'board'.
    const TAB_KEY = `${MINE_KEY}_tab`;
    const readTab = () => { try { return sessionStorage.getItem(TAB_KEY); } catch (_) { return null; } };
    let tab = readTab() || (location.hash.toLowerCase() === '#check-in' ? 'form' : 'board');
    function setTab(next) {
        tab = next;
        try { sessionStorage.setItem(TAB_KEY, next); } catch (_) {}
        render();
    }

    const $ = (sel) => document.querySelector(`#checkin-body ${sel}`);
    const view = () => document.getElementById('checkin-view');
    const visible = () => Boolean(view() && !view().classList.contains('hidden'));
    const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
    const isOpen = () => Boolean(data && data.open === true);
    const entry = (id) => (data && data.list && data.list[id]) || null;
    const roster = () => (appState.athletes || []).filter(a => a && a.id && !a.pendingApproval);
    const byId = (id) => roster().find(a => a.id === id) || null;
    const clock = (at) => (at ? new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '');
    const teamName = (id) => (window.TDF && TDF.isFormatMode() ? TDF.entryName(id) : (appState.teams[id] || {}).name) || '';
    // Mã QR riêng của đội thêm &doi=<mã đội>: quét vào có sẵn tên VĐV đội đó để chạm
    const checkinUrl = (teamId) => `${PUBLIC_MLP_URL}?giai=${encodeURIComponent(MLP_EVENT_ID || '')}${teamId ? `&doi=${encodeURIComponent(teamId)}` : ''}#check-in`;
    const teamFilter = new URLSearchParams(window.location.search || '').get('doi') || '';

    const readMine = () => { try { return localStorage.getItem(MINE_KEY) || ''; } catch (_) { return ''; } };
    const saveMine = (id) => { try { id ? localStorage.setItem(MINE_KEY, id) : localStorage.removeItem(MINE_KEY); } catch (_) {} };

    // Các nhóm để hiện: từng đội theo thứ tự, cuối cùng là người chưa có đội
    function groups() {
        const people = roster().slice().sort((a, b) => (a.order || 0) - (b.order || 0));
        const list = sortedTeamIds()
            .map(id => ({ id, name: teamName(id), members: people.filter(a => a.teamId === id) }))
            .filter(g => g.members.length);
        const rest = people.filter(a => !a.teamId || !appState.teams[a.teamId]);
        if (rest.length) list.push({ id: '', name: 'Chưa phân đội', members: rest });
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
        const people = whoIs(($('[data-name]') || {}).value);
        const typed = String(($('[data-phone]') || {}).value || '');
        const phones = [...new Set([normalizePhoneV3(typed), phoneKeyV3(typed)])].filter(p => p.length >= 9);
        if (!people.length) { formError('Không thấy tên này trong danh sách. Kiểm tra lại, hoặc nhờ BTC ở bàn đón.'); return; }
        if (people.length > MAX_TRY) { formError('Có nhiều người trùng phần tên này. Gõ đủ họ tên, hoặc chạm vào tên của bạn bên dưới ô tên.'); return; }
        if (!phones.length) { formError('Nhập đủ số điện thoại đã dùng khi đăng ký.'); return; }
        busy = true;
        formError('');
        const btn = $('[data-submit]');
        btn.disabled = true;
        btn.textContent = 'Đang gửi…';
        // Trùng tên thì SĐT quyết định là ai: Rules chỉ nhận đúng người có số này
        let me = null, denied = false;
        for (const [ath, phone] of people.flatMap(a => phones.map(p => [a, p]))) {
            try {
                await fbRest('PATCH', '', {
                    [`${EDIT_PROOFS_PATH}/${ath.id}`]: { phone, updatedAt: NOW },
                    [`${ROOT}/list/${ath.id}`]: { at: NOW, by: 'self' }
                }, true); // gửi như khách: máy đang đăng nhập BTC vẫn phải đúng SĐT
                me = ath;
                break;
            } catch (err) {
                denied = isDeniedErr(err);
                if (!denied) break;
            }
        }
        busy = false;
        await load();
        // Bị từ chối nhưng đã có dấu: BTC vừa bấm hộ, hoặc lần gửi trước đã tới nơi
        if (!me && people.length === 1 && entry(people[0].id)) me = people[0];
        if (me) {
            saveMine(me.id);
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
        painted = {};
        document.getElementById('checkin-body').innerHTML = html;
        return true;
    }
    // Chỉ vẽ lại khi nội dung đổi, để không mất chỗ đang cuộn / đang gõ
    function paint(sel, html) {
        if (painted[sel] === html) return;
        painted[sel] = html;
        const el = $(sel);
        if (el) el.innerHTML = html;
    }

    function render() {
        if (!visible()) return;
        document.getElementById('checkin-event').textContent = MLP_EVENT_TITLE;
        renderTabs();
        if (canScoreMatches() && tab === 'board') return renderStaff();
        const mine = byId(readMine());
        if (mine && entry(mine.id)) return renderDone(mine);
        const waiting = data === null || !lastRemoteMain;
        if (problem === 'net' && waiting) return note('📶', 'Mạng yếu, chưa tải được', 'Trang sẽ tự thử lại. Nếu chờ lâu, mời bạn tới bàn đón để BTC bấm giúp.');
        if (!problem && waiting) return note('⏳', 'Đang tải danh sách…', '');
        if (problem === 'rules' || !isOpen()) return renderClosed();
        renderForm();
    }

    function note(icon, title, text) {
        setShell(`note:${title}`, `<div class="${CARD} p-8 text-center space-y-2">
            <div class="text-4xl">${icon}</div>
            <h3 class="font-display font-extrabold text-xl text-td-dark">${title}</h3>
            <p class="text-sm text-td-textMuted">${text}</p></div>`);
    }

    // Máy của BTC / Trọng tài: chọn xem màn hình VĐV hay bảng theo dõi
    function renderTabs() {
        const body = document.getElementById('checkin-body');
        let bar = document.getElementById('checkin-tabs');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'checkin-tabs';
            body.parentNode.insertBefore(bar, body);
        }
        const staff = canScoreMatches();
        bar.classList.toggle('hidden', !staff);
        const key = staff ? `${tab}:${currentRole}` : '';
        if (bar.dataset.key === key) return;
        bar.dataset.key = key;
        const btn = (id, text) => `<button type="button" data-tab="${id}" aria-pressed="${tab === id}" class="flex-1 px-3 py-3 rounded-xl text-sm font-extrabold ${tab === id ? 'bg-td-dark text-white' : 'text-td-dark'}">${text}</button>`;
        bar.innerHTML = !staff ? '' : `<div class="max-w-lg mx-auto space-y-2">
            <div class="flex gap-1 p-1 rounded-2xl bg-white border border-td-border">${btn('form', 'VĐV tự check-in')}${btn('board', 'Bảng theo dõi')}</div>
            ${tab === 'form' ? `<p class="text-center text-sm text-td-textMuted">Máy này đang đăng nhập ${isBtcMode() ? 'BTC' : 'Trọng tài'}. VĐV quét mã chỉ thấy phần bên dưới.</p>` : ''}</div>`;
    }

    function renderClosed() {
        const btc = isBtcMode();
        const step = (n, text) => `<li class="flex items-center gap-3"><span class="w-8 h-8 shrink-0 rounded-full bg-td-dark text-white font-extrabold grid place-items-center">${n}</span><span>${text}</span></li>`;
        setShell(`closed:${btc}:${problem}`, `<div class="${CARD} max-w-lg mx-auto p-6 sm:p-8 space-y-5">
            <div class="text-center space-y-1"><div class="text-4xl">🕒</div>
            <h3 class="font-display font-extrabold text-xl text-td-dark">Check-in chưa mở</h3>
            <p class="text-sm text-td-textMuted">${btc && problem === 'rules' ? 'Cần dán Rules check-in vào Firebase, rồi tải lại trang này.'
                : 'Ô nhập tên và số điện thoại sẽ tự hiện ở đây khi BTC mở check-in. Bạn không cần tải lại trang.'}</p></div>
            <ol class="space-y-3 text-sm font-bold text-td-textMain">${step(1, 'Gõ họ tên của bạn')}${step(2, 'Nhập số điện thoại đã đăng ký')}${step(3, 'Bấm "Tôi đã có mặt"')}</ol>
            ${btc && problem !== 'rules' ? '<button type="button" data-open="1" class="w-full py-4 rounded-2xl bg-emerald-600 text-white font-display font-extrabold text-base shadow-lg">▶ Mở check-in ngay</button>' : ''}</div>`);
    }

    // Tên đang gõ là ai: đã chạm chọn, đúng cả họ tên, hoặc khớp một phần tên
    const MAX_TRY = 3;
    function whoIs(typed) {
        const chosen = byId(picked);
        if (chosen) return [chosen];
        const q = fold(typed);
        if (q.length < 2) return [];
        const exact = roster().filter(a => fold(a.name) === q);
        return exact.length ? exact : roster().filter(a => fold(a.name).includes(q));
    }

    function renderForm() {
        const INPUT = 'w-full px-4 py-3.5 rounded-2xl border border-td-border bg-white text-lg font-bold text-td-textMain placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-td-primary';
        setShell('form', `<form data-form class="${CARD} max-w-lg mx-auto p-5 sm:p-6 space-y-4">
            <div><label for="checkin-name" class="block text-sm font-bold text-td-textMain mb-2">Họ và tên</label>
            <input id="checkin-name" data-name type="text" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="100" placeholder="Gõ tên của bạn" class="${INPUT}">
            <div data-who class="mt-2 space-y-2"></div></div>
            <div><label for="checkin-phone" class="block text-sm font-bold text-td-textMain mb-2">Số điện thoại đã đăng ký</label>
            <input id="checkin-phone" data-phone type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="09…" class="${INPUT}"></div>
            <p data-error role="alert" class="hidden text-sm font-bold text-rose-700"></p>
            <button data-submit type="submit" class="w-full py-4 rounded-2xl btn-td-orange font-display font-extrabold text-base shadow-lg disabled:opacity-60">Tôi đã có mặt</button></form>`);
        const typed = $('[data-name]').value;
        const found = whoIs(typed);
        const club = (a) => teamName(a.teamId) || 'Chưa phân đội';
        const pick = (a) => `<button type="button" data-pick="${escapeHTML(a.id)}" class="w-full px-4 py-2.5 rounded-xl bg-td-body border border-td-border text-left active:bg-td-lightBg"><span class="block text-sm font-bold text-td-dark">${escapeHTML(a.name)}</span><span class="block text-xs text-td-textMuted">${escapeHTML(club(a))}${entry(a.id) ? ` · ✓ ${clock(entry(a.id).at)}` : ''}</span></button>`;
        let html = '';
        if (found.length === 1) {
            const a = found[0], e = entry(a.id);
            html = `<div class="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900"><span class="block text-sm font-bold">✓ ${escapeHTML(a.name)}</span><span class="block text-sm">${escapeHTML(club(a))}${e ? ` · đã check-in lúc ${clock(e.at)}` : ''}</span></div>`;
        } else if (found.length) {
            html = `<p class="text-xs text-td-textMuted">Chạm vào tên của bạn:</p>${found.slice(0, 6).map(pick).join('')}`;
        } else if (fold(typed).length >= 2) {
            html = '<p class="text-sm text-td-textMuted">Chưa thấy tên này. Thử gõ tên khác, hoặc nhờ BTC ở bàn đón.</p>';
        } else if (teamFilter) {
            // Quét mã riêng của đội: có sẵn tên đồng đội để chạm
            html = roster().filter(a => a.teamId === teamFilter).map(pick).join('');
        }
        paint('[data-who]', html);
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
                    <button type="button" data-qr class="${btn} bg-td-primary text-white">🖨️ Tải mã QR để in (PDF)</button>` : ''}
                    <button type="button" data-missing aria-pressed="${onlyMissing}" class="${btn} ${onlyMissing ? 'bg-td-orange text-white' : 'bg-td-lightBg text-td-dark'}">${onlyMissing ? 'Hiện tất cả' : 'Chỉ người chưa đến'}</button>
                    ${btc && here ? `<button type="button" data-reset class="${btn} bg-rose-50 text-rose-700 border border-rose-200">Xóa dấu chạy thử</button>` : ''}</div></div>
            <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">${teams || `<p class="text-sm text-td-textMuted">${people.length ? 'Tất cả VĐV đã có mặt.' : 'Chưa có VĐV nào được duyệt.'}</p>`}</div></div>`);
    }

    // ---------- File PDF để in: tờ đầu là mã chung của giải, sau đó mỗi đội một tờ A4 có mã riêng ----------
    const PAGE_W = 1654, PAGE_H = 2339; // A4 ở 200 dpi
    const SHEET_FONT = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';

    // Vẽ chữ, tự thu nhỏ để vừa chiều rộng và số dòng; trả về y của dòng cuối
    function drawText(ctx, str, x, y, { size, weight = 600, color, maxW = PAGE_W - 240, lines = 1, align = 'center' }) {
        ctx.fillStyle = color;
        ctx.textAlign = align;
        let rows, px = size;
        for (; ; px -= 4) {
            ctx.font = `${weight} ${px}px ${SHEET_FONT}`;
            rows = [''];
            String(str).split(/\s+/).forEach(word => {
                const next = `${rows[rows.length - 1]} ${word}`.trim();
                if (rows[rows.length - 1] && ctx.measureText(next).width > maxW) rows.push(word); else rows[rows.length - 1] = next;
            });
            if (px <= 28 || (rows.length <= lines && rows.every(r => ctx.measureText(r).width <= maxW))) break;
        }
        rows.forEach((r, i) => ctx.fillText(r, x, y + i * px * 1.25));
        return y + (rows.length - 1) * px * 1.25;
    }

    async function drawQrSheet(group) {
        await ensureQrLib();
        await Promise.all([600, 700, 800].map(w => document.fonts.load(`${w} 40px "Be Vietnam Pro"`, 'Quét mã để check-in ạ'))).catch(() => {});
        const canvas = document.createElement('canvas');
        canvas.width = PAGE_W; canvas.height = PAGE_H;
        const ctx = canvas.getContext('2d');
        const mid = PAGE_W / 2;
        const members = group ? group.members : [];
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, PAGE_W, PAGE_H);
        ctx.fillStyle = '#00686B';
        ctx.fillRect(0, 0, PAGE_W, 440);
        ctx.fillStyle = '#E5C158';
        ctx.fillRect(0, 440, PAGE_W, 14);
        drawText(ctx, group ? group.name : 'CHECK-IN VĐV', mid, 210, { size: 140, weight: 800, color: '#FDE047' });
        drawText(ctx, `${group ? 'Check-in · ' : ''}${MLP_EVENT_TITLE}`, mid, 325, { size: 52, weight: 700, color: '#fff', lines: 2 });
        const { n, isDark } = buildQrMatrix(checkinUrl(group && group.id));
        const cell = Math.floor((group ? 760 : 900) / n), size = cell * n, x0 = Math.round((PAGE_W - size) / 2), y0 = 540;
        ctx.fillStyle = '#000';
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (isDark(r, c)) ctx.fillRect(x0 + c * cell, y0 + r * cell, cell, cell);
        let y = y0 + size + 130;
        drawText(ctx, 'Mở camera hoặc Zalo, quét mã này', mid, y, { size: 62, weight: 800, color: '#00686B' });
        if (group) {
            drawText(ctx, 'Nhập tên → nhập số điện thoại đã đăng ký → bấm "Tôi đã có mặt"', mid, y + 85, { size: 42, color: '#2D3748' });
            // Danh sách có ô trống: đánh dấu tay khi mất mạng
            y += 190;
            const perCol = Math.ceil(members.length / 2), rowH = Math.min(92, (PAGE_H - 170 - y) / Math.max(1, perCol)), box = Math.min(46, rowH * .6);
            members.forEach((a, i) => {
                const x = 140 + (i >= perCol ? 720 : 0), top = y + (i % perCol) * rowH;
                ctx.strokeStyle = '#00686B';
                ctx.lineWidth = 4;
                ctx.strokeRect(x, top, box, box);
                drawText(ctx, a.name, x + box + 24, top + box * .82, { size: Math.min(46, rowH * .58), weight: 700, color: '#2D3748', maxW: 580, align: 'left' });
            });
        } else {
            ['1. Nhập tên của bạn', '2. Nhập số điện thoại đã đăng ký', '3. Bấm "Tôi đã có mặt"'].forEach((t, i) => drawText(ctx, t, mid, y + 120 + i * 88, { size: 54, color: '#2D3748' }));
        }
        drawText(ctx, 'Không quét được? Tới bàn đón, BTC bấm giúp.', mid, PAGE_H - 80, { size: 42, color: '#64748B' });
        return canvas;
    }

    // Ghép các tờ (ảnh JPEG) thành một file PDF khổ A4
    async function buildPdf(canvases) {
        const enc = new TextEncoder(), parts = [], offsets = [];
        let length = 0;
        const push = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); length += b.length; };
        const obj = (id, body) => { offsets[id] = length; push(`${id} 0 obj\n`); body(); push('\nendobj\n'); };
        const count = canvases.length, pageId = (i) => 3 + i * 3;
        push('%PDF-1.4\n');
        obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
        obj(2, () => push(`<< /Type /Pages /Count ${count} /Kids [${canvases.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`));
        for (let i = 0; i < count; i++) {
            const blob = await new Promise(ok => canvases[i].toBlob(ok, 'image/jpeg', 0.9));
            const jpg = new Uint8Array(await blob.arrayBuffer()), id = pageId(i), draw = 'q 595 0 0 842 0 0 cm /I Do Q';
            obj(id, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /I ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`));
            obj(id + 1, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
            obj(id + 2, () => {
                push(`<< /Type /XObject /Subtype /Image /Width ${canvases[i].width} /Height ${canvases[i].height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
                push(jpg);
                push('\nendstream');
            });
        }
        const xref = length, total = 3 + count * 3;
        push(`xref\n0 ${total}\n0000000000 65535 f \n`);
        for (let id = 1; id < total; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
        push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
        return new Blob(parts, { type: 'application/pdf' });
    }

    async function downloadQr() {
        if (busy) return;
        busy = true;
        showToast('Đang tạo file PDF…');
        try {
            const sheets = [await drawQrSheet(null)];
            for (const g of groups().filter(x => x.id)) sheets.push(await drawQrSheet(g));
            const a = document.createElement('a');
            a.href = URL.createObjectURL(await buildPdf(sheets));
            a.download = 'Check-in-ma-QR.pdf';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);
            showToast(`Đã tải file PDF ${sheets.length} tờ A4. Gửi file này để in.`);
        } catch (err) {
            console.error('QR sheet error:', err);
            showToast('⚠️ Chưa tạo được mã QR, vui lòng tải lại trang.');
        } finally {
            busy = false;
        }
    }

    // ---------- Sự kiện ----------
    document.addEventListener('click', (ev) => {
        const b = ev.target.closest && ev.target.closest('#checkin-body button');
        if (!b) return;
        const d = b.dataset;
        if ('pick' in d) {
            const ath = byId(d.pick);
            if (!ath) return;
            picked = ath.id;
            $('[data-name]').value = ath.name;
            formError('');
            render();
            $('[data-phone]').focus();
        }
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
    document.addEventListener('input', (ev) => {
        if (!ev.target.matches || !ev.target.matches('#checkin-body [data-name], #checkin-body [data-phone]')) return;
        formError('');
        if ('name' in ev.target.dataset) { picked = ''; render(); }
    });
    document.addEventListener('submit', (ev) => { if (ev.target.matches && ev.target.matches('#checkin-body [data-form]')) submitSelf(ev); });

    document.addEventListener('click', (ev) => {
        const btn = ev.target.closest && ev.target.closest('#checkin-tabs [data-tab]');
        if (btn) setTab(btn.dataset.tab);
        else if (ev.target.closest && ev.target.closest('a[data-staff-only][href="#check-in"]')) setTab('board');
    });

    window.CheckIn = { show, render, clearAll };
})();
