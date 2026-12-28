// ==================== BTC BỐC THĂM & XẾP ĐỘI VÀO BẢNG (MLP cuộn sóng chia bảng) ====================
// Bốc thăm từng đội (hoặc bốc hết), hoặc tự đưa đội vào bảng / đổi chỗ 2 đội. Mọi thao tác chỉ là bản nháp trên máy BTC,
// bấm "Lưu bảng & tạo lịch" mới ghi lên giải (TDF.waveApplyDraw trong formats.js).
(() => {
    'use strict';
    const SPIN_MS = 1100;
    const POOL = -1;

    let groups = [[], []];   // mã đội của từng bảng
    let pool = [];           // đội chưa vào bảng
    let selected = '';       // đội BTC đang chọn để chuyển
    let last = '';           // đội vừa bốc xong
    let rolling = false;
    let auto = false;        // đang bốc hết
    let run = 0;             // đổi số là hủy lượt bốc đang chạy
    let opened = '';         // bảng lúc mở, để biết BTC có thay đổi gì không
    let confirming = false;

    const $ = (id) => document.getElementById(id);
    const key = (i) => String.fromCharCode(65 + i);
    const nameOf = (id) => (appState.teams[id] || {}).name || id;
    const signature = () => JSON.stringify(groups);
    const placed = () => groups.reduce((s, g) => s + g.length, 0);
    const where = (id) => groups.findIndex(g => g.includes(id)); // POOL (-1) nếu chưa vào bảng
    const listAt = (i) => (i === POOL ? pool : groups[i]);
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const randomInt = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
    const calm = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function ensureModal() {
        if ($('group-draw-modal')) return;
        const box = document.createElement('div');
        box.id = 'group-draw-modal';
        box.className = 'hidden fixed inset-0 z-[65] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-labelledby', 'group-draw-title');
        box.innerHTML = `
            <div class="bg-white rounded-3xl max-w-4xl w-full shadow-2xl flex flex-col max-h-[94vh]">
                <div class="p-4 sm:p-6 pb-3 flex items-start justify-between gap-3">
                    <h3 id="group-draw-title" class="font-display font-extrabold text-xl text-td-dark">Bốc thăm & xếp bảng</h3>
                    <button type="button" data-act="close" aria-label="Đóng" class="w-10 h-10 shrink-0 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">✕</button>
                </div>
                <div id="group-draw-body" class="px-4 sm:px-6 pb-2 space-y-3 overflow-y-auto flex-1 min-h-0"></div>
                <div class="p-4 sm:p-6 pt-3 space-y-2">
                    <p id="group-draw-note" class="text-sm font-semibold"></p>
                    <div class="flex gap-2">
                        <button type="button" data-act="close" class="px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold">Hủy</button>
                        <button type="button" data-act="save" id="group-draw-save" class="flex-1 py-3 rounded-2xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-extrabold">Lưu bảng & tạo lịch</button>
                    </div>
                </div>
            </div>`;
        document.body.appendChild(box);
        box.addEventListener('click', onClick);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !box.classList.contains('hidden') && !confirming) close();
        });
    }

    function open() {
        if (!isBtcMode()) { showToast('Chỉ chế độ BTC mới được bốc thăm và xếp bảng.'); openRoleAuthModal('BTC'); return; }
        if (TDF.getFormat() !== 'mlp_wave') { showToast('Bốc thăm chia bảng chỉ dùng cho thể thức MLP cuộn sóng.'); return; }
        const ids = mlpTeamIds();
        if (ids.length < 4) { showToast(`Cần ít nhất 4 đội để chia bảng (hiện có ${ids.length} đội). Hãy tạo đội trước.`); openTeamSetupModal(); return; }
        ensureModal();
        const count = TDF.waveGroupCount();
        const n = count && ids.length >= count * 2 ? count : 2;
        groups = Array.from({ length: n }, () => []);
        // Lịch đang có là chuẩn; thứ tự trong bảng lấy theo lần bốc thăm / xếp tay đã lưu
        const now = TDF.waveGroupOf();
        const drawn = count === n ? TDF.waveDrawnGroups(ids, n) : null;
        const order = drawn ? drawn.flat() : ids;
        order.forEach(id => {
            const g = now[id] ? groups[now[id].charCodeAt(0) - 65] : (drawn && !appState.matches.length ? groups[drawn.findIndex(x => x.includes(id))] : null);
            if (g) g.push(id);
        });
        pool = ids.filter(id => where(id) === POOL);
        opened = signature();
        selected = last = '';
        rolling = auto = false;
        $('group-draw-modal').classList.remove('hidden');
        render();
    }

    async function close() {
        if (signature() !== opened) {
            confirming = true;
            const leave = await uiConfirm({ title: 'Bỏ kết quả xếp bảng?', message: 'Bảng vừa bốc thăm / xếp chưa được lưu.', confirmText: 'Bỏ, không lưu', cancelText: 'Ở lại', danger: true });
            confirming = false;
            if (!leave) return;
        }
        hide();
    }
    function hide() {
        run++;
        rolling = auto = false;
        $('group-draw-modal').classList.add('hidden');
    }

    // ---------- Thao tác trên bản nháp ----------
    const smallest = () => groups.reduce((best, g, i) => (g.length < groups[best].length ? i : best), 0);

    function setCount(n) {
        pool = mlpTeamIds();
        groups = Array.from({ length: n }, () => []);
        selected = last = '';
    }

    function moveTo(id, target) {
        const from = where(id);
        if (from === target) return;
        listAt(from).splice(listAt(from).indexOf(id), 1);
        listAt(target).push(id);
        selected = last = '';
    }

    function swap(a, b) {
        const la = listAt(where(a)), lb = listAt(where(b));
        const ia = la.indexOf(a), ib = lb.indexOf(b);
        la[ia] = b;
        lb[ib] = a;
        selected = last = '';
    }

    function tapTeam(id) {
        if (selected === id) selected = '';
        else if (selected && where(selected) !== where(id)) swap(selected, id);
        else selected = id;
    }

    // Bốc 1 đội: chọn ngẫu nhiên trong các đội chưa vào bảng, đưa vào bảng đang ít đội nhất (A trước, rồi B...)
    async function drawOne(token) {
        const target = smallest();
        const id = pool[randomInt(pool.length)];
        selected = last = '';
        rolling = true;
        render();
        if (pool.length > 1 && !calm()) {
            const end = Date.now() + SPIN_MS;
            for (let i = 0; Date.now() < end; i++) {
                const stage = $('group-draw-stage');
                if (stage) stage.textContent = nameOf(pool[i % pool.length]);
                await wait(80);
                if (token !== run) return false;
            }
        }
        moveTo(id, target);
        last = id;
        rolling = false;
        render();
        return true;
    }

    async function draw(all) {
        if (rolling || auto || !pool.length) return;
        const token = ++run;
        auto = all;
        do {
            if (!(await drawOne(token))) return;
            if (all && pool.length) await wait(600);
            if (token !== run) return;
        } while (auto && pool.length);
        auto = false;
        render();
    }

    async function save() {
        const teamsNow = mlpTeamIds();
        const stale = () => {
            const ids = mlpTeamIds();
            return ids.length !== placed() || ids.some(id => where(id) === POOL);
        };
        const teamsChanged = '⚠️ Danh sách đội vừa thay đổi ở máy khác. Hãy mở lại bảng bốc thăm.';
        if (stale()) { showToast(teamsChanged); return; }
        if (signature() === opened && appState.matches.length) { hide(); showToast('Bảng đấu giữ nguyên, lịch không đổi.'); return; }
        const had = appState.matches.length > 0;
        const played = hasPlayedMatches();
        if (had) {
            confirming = true;
            const ok = await uiConfirm({
                title: 'Lưu bảng và tạo lại lịch?',
                message: `Lịch mới cho ${teamsNow.length} đội chia ${groups.length} bảng sẽ thay lịch hiện tại.${played ? ' Tỷ số đã chấm sẽ bị xóa.' : ''} Đội và VĐV giữ nguyên.`,
                confirmText: 'Lưu & tạo lại lịch',
                danger: played
            });
            confirming = false;
            if (!ok) return;
            // Máy khác có thể vừa sửa đội hoặc chấm điểm trong lúc hỏi
            if (stale()) { showToast(teamsChanged); return; }
        }
        if ((!had && appState.matches.length) || (!played && hasPlayedMatches())) { showToast('⚠️ Lịch hoặc tỷ số vừa thay đổi. Hãy bấm lại.'); return; }
        if (!TDF.waveApplyDraw(groups)) { showToast('⚠️ Chưa lưu được: thể thức hoặc quyền BTC vừa thay đổi.'); return; }
        hide();
        showToast(`🎲 Đã lưu ${groups.length} bảng · ${appState.matches.length} trận vòng bảng.`);
    }

    function onClick(ev) {
        const b = ev.target.closest('button');
        if (!b || b.disabled) return;
        const act = b.dataset.act;
        if (act === 'close') { close(); return; }
        if (act === 'stop') { auto = false; render(); return; }
        if (rolling || auto) return;
        if (act === 'save') { save(); return; }
        if (act === 'draw') { draw(false); return; }
        if (act === 'draw-all') { draw(true); return; }
        if (act === 'count') setCount(Number(b.dataset.n));
        else if (act === 'reset') setCount(groups.length);
        else if (act === 'rating') { groups = TDF.waveSnakeGroups(mlpTeamIds(), groups.length); pool = []; selected = last = ''; }
        else if (act === 'team') tapTeam(b.dataset.id);
        else if (act === 'put') moveTo(selected, Number(b.dataset.g));
        render();
    }

    // ---------- Giao diện ----------
    function teamButton(id, no) {
        const st = getTeamRatingStats(id);
        const look = id === selected ? 'border-td-orange bg-orange-50 ring-2 ring-td-orange'
            : id === last ? 'border-amber-400 bg-amber-100' : 'border-slate-200 bg-white hover:border-teal-600';
        return `<button type="button" data-act="team" data-id="${escapeHTML(id)}" aria-pressed="${id === selected}" class="${no ? 'w-full' : ''} min-h-[44px] px-3 py-2 rounded-xl border ${look} text-left flex items-center gap-2 transition">
            ${no ? `<span class="shrink-0 text-xs font-extrabold text-slate-500">${no}</span>` : ''}
            <span class="min-w-0"><span class="block text-sm font-bold text-slate-900 leading-snug break-words">${escapeHTML(nameOf(id))}</span>${st.count ? `<span class="block text-xs text-slate-500">Trình TB ${st.avg}</span>` : ''}</span>
        </button>`;
    }

    function putButton(g, label) {
        const usable = selected && where(selected) !== g;
        return usable ? `<button type="button" data-act="put" data-g="${g}" class="w-full min-h-[44px] px-3 py-2 rounded-xl border-2 border-dashed border-td-orange text-orange-700 bg-orange-50 text-sm font-bold">${label}</button>` : '';
    }

    function stageHtml() {
        if (rolling) return `<div class="text-xs font-bold text-teal-100">Đang bốc cho Bảng ${key(smallest())}</div><div id="group-draw-stage" class="text-2xl sm:text-4xl font-extrabold text-white leading-tight">…</div>`;
        if (last) return `<div class="text-xs font-bold text-teal-100">Vào Bảng ${key(where(last))}</div><div class="text-2xl sm:text-4xl font-extrabold text-[#FDE047] leading-tight">${escapeHTML(nameOf(last))}</div>`;
        if (selected) return `<div class="text-sm font-semibold text-white">Đang chọn <strong>${escapeHTML(nameOf(selected))}</strong>. Bấm bảng muốn đưa vào, hoặc bấm một đội ở bảng khác để đổi chỗ.</div>`;
        return `<div class="text-sm font-semibold text-white">${pool.length
            ? 'Bấm Bốc thăm để chọn ngẫu nhiên, hoặc bấm vào tên đội để tự đưa vào bảng. Đội đã xếp tay được giữ nguyên khi bốc tiếp.'
            : 'Các đội đã vào bảng. Bấm vào tên đội để chuyển bảng hoặc đổi chỗ.'}</div>`;
    }

    function noteText() {
        if (pool.length) return [`Còn ${pool.length} đội chưa vào bảng.`, 'text-slate-600'];
        const small = groups.findIndex(g => g.length < 2);
        if (small >= 0) return [`Bảng ${key(small)} cần ít nhất 2 đội.`, 'text-rose-600'];
        const sizes = groups.map(g => g.length);
        if (Math.max(...sizes) - Math.min(...sizes) > 1) return [`Số đội các bảng chênh nhiều (${sizes.map((s, i) => `${key(i)}: ${s}`).join(', ')}), số trận mỗi đội sẽ khác nhau.`, 'text-amber-700'];
        return ['', ''];
    }

    function render() {
        const total = mlpTeamIds().length;
        const busy = rolling || auto;
        const off = busy ? 'disabled' : '';
        const soft = 'min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-sm font-bold';
        const countBtn = (n) => `<button type="button" data-act="count" data-n="${n}" aria-pressed="${groups.length === n}" ${busy || groups.length === n || total < n * 2 ? 'disabled' : ''} class="min-h-[44px] px-4 rounded-xl text-sm font-extrabold ${groups.length === n ? 'bg-td-dark text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-40'}">${n} bảng</button>`;
        // Vẽ lại cả khung: giữ con trỏ bàn phím ở đúng nút vừa bấm
        const f = document.activeElement && document.activeElement.closest('#group-draw-body button');
        const focused = f && ['act', 'id', 'g', 'n'].filter(k => k in f.dataset).map(k => `[data-${k}="${f.dataset[k]}"]`).join('');
        $('group-draw-body').innerHTML = `
            <div class="flex flex-wrap items-center gap-2">
                ${countBtn(2)}${countBtn(4)}
                <div class="w-full sm:w-auto sm:ml-auto flex gap-2">
                    <button type="button" data-act="rating" ${off} class="flex-1 ${soft}">Chia theo trình</button>
                    <button type="button" data-act="reset" ${busy || !placed() ? 'disabled' : ''} class="flex-1 ${soft}">Xếp lại từ đầu</button>
                </div>
            </div>
            <div class="rounded-2xl bg-td-dark px-4 py-3 min-h-[84px] flex flex-col justify-center text-center" aria-live="${rolling ? 'off' : 'polite'}">${stageHtml()}</div>
            ${pool.length ? `
            <div class="flex gap-2">
                <button type="button" data-act="draw" ${off} class="flex-1 min-h-[48px] rounded-2xl btn-td-orange disabled:opacity-50 text-sm sm:text-base font-extrabold">🎲 Bốc thăm 1 đội</button>
                ${auto ? '<button type="button" data-act="stop" class="min-h-[48px] px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-extrabold">Dừng</button>'
                    : `<button type="button" data-act="draw-all" ${off} class="min-h-[48px] px-5 rounded-2xl border-2 border-td-orange text-orange-700 disabled:opacity-50 text-sm font-extrabold">Bốc hết</button>`}
            </div>` : ''}
            ${pool.length || (selected && where(selected) !== POOL) ? `
            <div class="space-y-2">
                <div class="text-sm font-extrabold text-slate-700">Chưa vào bảng (${pool.length})</div>
                <div class="flex flex-wrap gap-2">${pool.map(id => teamButton(id)).join('')}</div>
                ${putButton(POOL, 'Đưa ra khỏi bảng')}
            </div>` : ''}
            <div class="grid grid-cols-2 ${groups.length === 4 ? 'lg:grid-cols-4' : ''} gap-2 sm:gap-3">
                ${groups.map((g, i) => `
                <section aria-label="Bảng ${key(i)}" class="rounded-2xl bg-teal-50/70 border border-td-primary/25 p-2.5 sm:p-3 space-y-2">
                    <div class="flex items-baseline justify-between gap-2"><h4 class="font-display font-extrabold text-base text-td-dark">Bảng ${key(i)}</h4><span class="text-xs font-bold text-slate-500">${g.length} đội</span></div>
                    ${g.map((id, k) => teamButton(id, `${key(i)}${k + 1}`)).join('')}
                    ${putButton(i, `Đưa vào Bảng ${key(i)}`)}
                </section>`).join('')}
            </div>`;
        if (focused) $('group-draw-body').querySelector(focused)?.focus({ preventScroll: true });
        const [note, tone] = noteText();
        $('group-draw-note').textContent = note;
        $('group-draw-note').className = `text-sm font-semibold ${tone}`;
        $('group-draw-save').disabled = busy || pool.length > 0 || groups.some(g => g.length < 2);
    }

    window.GroupDraw = { open };
})();
