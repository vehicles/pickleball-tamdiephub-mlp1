// =====================================================================
// THỂ THỨC THI ĐẤU BỔ SUNG · trang giải Tam Điệp (MLP ?giai=)
// Thể thức do BTC chọn trên Tam Điệp PickleHub (sự kiện → "Thể thức thi đấu").
// mlp_wave (MLP cuộn sóng) giữ nguyên code cũ của trang; các thể thức còn lại do file này xử lý.
// Dùng chung các biến / hàm của trang: appState, saveState, pushMatchScores, isBtcMode, canScoreMatches,
// escapeHTML, showToast, uiConfirm, renderTeamsView, renderOperationsView, populateTeamSelects,
// syncDynamicSummaries, syncRoleUI, formatRating.
// =====================================================================
(function () {
    'use strict';

    const FORMATS = {
        mlp_wave: { name: 'MLP cuộn sóng', short: 'Đồng đội MLP, đổi cặp mỗi N điểm' },
        mlp_standard: { name: 'MLP chuẩn', short: 'Đồng đội: Đôi nam, Đôi nữ, 2 trận Đôi nam nữ, hòa 2-2 đánh Dreambreaker' },
        doubles_fixed: { name: 'Đôi cố định', short: 'Các cặp cố định thi đấu vòng bảng / vòng tròn / loại trực tiếp' },
        doubles_balanced: { name: 'Chia cặp theo trình', short: 'BTC ghép cặp cân điểm trình rồi thi đấu vòng bảng / loại trực tiếp' },
        singles: { name: 'Đơn', short: 'Thi đấu đơn 1-1, vòng bảng / vòng tròn / loại trực tiếp' },
        rotating: { name: 'Xoay cặp cá nhân', short: 'Mỗi lượt đổi partner, xếp hạng cá nhân' },
        king_court: { name: 'Vua sân', short: 'Thắng lên sân trên, thua xuống sân dưới' },
        swiss: { name: 'Hệ Thụy Sĩ', short: 'Mỗi vòng ghép các đội có thành tích ngang nhau, không bị loại' },
        double_elim: { name: 'Loại kép', short: 'Nhánh thắng + nhánh thua, thua 2 trận mới bị loại' }
    };

    const PLAYOFF_FORMATS = ['mlp_standard', 'swiss', 'king_court', 'rotating'];
    const PLAYOFF_OPTS = { 0: 'Không có', 2: 'Top 2 · Chung kết', 4: 'Top 4 · Bán kết', 8: 'Top 8 · Tứ kết', 16: 'Top 16 · Vòng 1/8' };
    const PLAYOFF_OPTS_ROT = { 0: 'Không có', 2: '2 cặp từ top 4 VĐV · Chung kết', 4: '4 cặp từ top 8 VĐV · Bán kết', 8: '8 cặp từ top 16 VĐV · Tứ kết' };
    // MLP cuộn sóng chia bảng: mục riêng trong ô chọn thể thức (bản chất vẫn là mlp_wave + cfg.groups)
    const WAVE_GROUPS_KEY = 'mlp_wave_groups';
    const WAVE_GROUPS_INFO = { name: 'MLP cuộn sóng chia bảng', short: 'Chia các đội vào bảng, đánh vòng tròn MLP cuộn sóng trong từng bảng, chọn đội đứng đầu mỗi bảng vào vòng trong' };
    const WAVE_GROUP_OPTS = { 0: 'Không chia bảng · Vòng tròn chung', 2: '2 bảng (A, B)', 4: '4 bảng (A, B, C, D)' };
    const WAVE_PLAYOFF_OPTS = { 0: 'Không có · Chỉ vòng tròn tính điểm', 2: 'Top 2 · Chung kết', 4: 'Top 4 · Bán kết', 8: 'Top 8 · Tứ kết' };
    const isKo = (m) => Boolean(m && (m.stage === 'ko' || m.ko));
    const STRUCTURES = { group_ko: 'Vòng bảng + loại trực tiếp', rr: 'Vòng tròn 1 lượt', ko: 'Loại trực tiếp' };
    const PAIRINGS = {
        ORDER: 'Theo thứ tự đăng ký (2 VĐV liền nhau là 1 cặp)',
        BALANCED: 'Ghép mạnh + yếu cho cân điểm trình',
        MIXED: 'Ghép Nam + Nữ cân điểm trình',
        KEEP: 'Giữ nguyên các cặp BTC đã xếp tay'
    };
    const MLP_GAMES = [
        { key: 'g1', name: 'Đôi nam' },
        { key: 'g2', name: 'Đôi nữ' },
        { key: 'g3', name: 'Đôi nam nữ 1' },
        { key: 'g4', name: 'Đôi nam nữ 2' }
    ];

    let currentFormat = 'mlp_wave';
    let hubFormat = '';        // thể thức BTC chọn trên hub ('' = sự kiện chưa chọn)
    let eventMode = false;     // trang có ?giai= (giải theo sự kiện)

    // ---------------------------------------------------------------- tiện ích
    const num = (v) => Number(v) || 0;
    const esc = (s) => (typeof escapeHTML === 'function' ? escapeHTML(s) : String(s ?? ''));
    const rating = (a) => parseFloat(a && a.rating) || 0;
    const toArr = (v) => (Array.isArray(v) ? v.filter(Boolean) : (v && typeof v === 'object' ? Object.values(v).filter(Boolean) : []));
    const approved = () => (appState.athletes || []).filter(a => a && !a.pendingApproval);
    const athById = () => Object.fromEntries((appState.athletes || []).filter(Boolean).map(a => [a.id, a]));

    function setFormat(fmt) {
        currentFormat = FORMATS[fmt] ? fmt : 'mlp_wave';
        return currentFormat;
    }

    // Thể thức hiệu lực: BTC chọn ngay trên trang giải (ghim) > thể thức trên hub > MLP cuộn sóng
    function setHubFormat(fmt, isEventPage) {
        hubFormat = FORMATS[fmt] ? fmt : '';
        eventMode = Boolean(isEventPage);
        return refreshFormat();
    }

    function refreshFormat() {
        if (!eventMode) return setFormat('mlp_wave');
        const f = appState && appState.fmt;
        if (f && f.pinned && FORMATS[f.type]) return setFormat(f.type);
        return setFormat(hubFormat || 'mlp_wave');
    }

    function formatSource() {
        const f = appState && appState.fmt;
        if (f && f.pinned && FORMATS[f.type]) return 'page';
        return hubFormat ? 'hub' : 'default';
    }

    async function chooseFormat(fmt) {
        if (!isBtcMode()) return;
        const wantGroups = fmt === WAVE_GROUPS_KEY ? 2 : 0;
        if (fmt === WAVE_GROUPS_KEY) fmt = 'mlp_wave';
        if (!FORMATS[fmt]) return;
        if (fmt === 'mlp_wave' && currentFormat === 'mlp_wave') {
            if (Boolean(wantGroups) !== (waveGroupCount() >= 2)) return waveSetGroups(wantGroups);
            return;
        }
        if (fmt === currentFormat) return;
        if ((appState.matches || []).length && !(await uiConfirm({
            title: 'Đổi thể thức của giải?',
            message: `Đổi sang "${FORMATS[fmt].name}" sẽ xóa lịch thi đấu và tỷ số hiện tại. Danh sách VĐV vẫn giữ nguyên.`,
            confirmText: 'Đổi thể thức',
            danger: true
        }))) { renderBtcPanel(true); return; }
        appState.matches = [];
        appState.fmt = { type: fmt, cfg: { ...defaultCfg(fmt), ...(wantGroups ? { groups: wantGroups } : {}) }, round: 0, koBuilt: false, queue: [], pinned: true };
        setFormat(fmt);
        document.activeElement && document.activeElement.blur && document.activeElement.blur();
        afterChange([], true);
        showToast(`Đã chọn thể thức: ${wantGroups ? WAVE_GROUPS_INFO.name : FORMATS[fmt].name}`);
    }
    const getFormat = () => refreshFormat();
    const isFormatMode = () => refreshFormat() !== 'mlp_wave';
    const isTeamFormat = () => currentFormat === 'mlp_wave' || currentFormat === 'mlp_standard';

    function defaultCfg(fmt) {
        const base = { points: 11, winBy2: true, courts: 2 };
        switch (fmt) {
            case 'mlp_wave': return { ...base, playoff: 4, thirdPlace: false, groups: 0, advance: 2 };
            case 'mlp_standard': return { ...base, points: 11, dbPoints: 21, playoff: 0, thirdPlace: false };
            case 'doubles_fixed': return { ...base, structure: 'group_ko', groups: 2, advance: 2, thirdPlace: false, pairing: 'ORDER' };
            case 'doubles_balanced': return { ...base, structure: 'group_ko', groups: 2, advance: 2, thirdPlace: false, pairing: 'BALANCED' };
            case 'singles': return { ...base, structure: 'group_ko', groups: 2, advance: 2, thirdPlace: false };
            case 'rotating': return { ...base, rounds: 5, playoff: 0, thirdPlace: false };
            case 'king_court': return { ...base, unit: 'pair', pairing: 'BALANCED', rounds: 6, playoff: 0, thirdPlace: false };
            case 'swiss': return { ...base, unit: 'pair', pairing: 'ORDER', rounds: 4, playoff: 0, thirdPlace: false };
            case 'double_elim': return { ...base, unit: 'pair', pairing: 'ORDER' };
            default: return base;
        }
    }

    function getFmt() {
        const f = appState.fmt && typeof appState.fmt === 'object' ? appState.fmt : {};
        const cfg = { ...defaultCfg(currentFormat), ...(f.type === currentFormat ? (f.cfg || {}) : {}) };
        return { type: currentFormat, cfg, round: num(f.round), koBuilt: Boolean(f.koBuilt), queue: toArr(f.queue), pinned: Boolean(f.pinned && f.type === currentFormat) };
    }

    function saveFmt(patch) {
        const f = getFmt();
        appState.fmt = { ...f, ...patch, type: currentFormat };
    }

    // ---------------------------------------------------------------- tên đội / cặp
    function membersOf(teamId) {
        return approved().filter(a => a.teamId === teamId).sort((a, b) => num(a.order) - num(b.order));
    }

    function entryName(teamId) {
        if (!teamId) return '';
        const t = (appState.teams || {})[teamId];
        if (isTeamFormat()) return t ? t.name : teamId;
        const mem = membersOf(teamId);
        if (mem.length) return mem.map(a => a.name).join(' & ');
        return t ? t.name : teamId;
    }

    function entryRating(teamId) {
        if (!teamId) return 0;
        if (isTeamFormat()) {
            const mem = membersOf(teamId);
            return mem.length ? mem.reduce((s, a) => s + rating(a), 0) : 0;
        }
        return membersOf(teamId).reduce((s, a) => s + rating(a), 0);
    }

    function entryIds() {
        return Object.keys(appState.teams || {}).filter(id => isTeamFormat() || membersOf(id).length);
    }

    // ---------------------------------------------------------------- tạo đội / cặp
    function makePairs(list, mode) {
        const sorted = [...list].sort((a, b) => rating(b) - rating(a));
        const pairs = [];
        if (mode === 'ORDER') {
            const byOrder = [...list].sort((a, b) => String(a.id).localeCompare(String(b.id)));
            for (let i = 0; i + 1 < byOrder.length; i += 2) pairs.push([byOrder[i], byOrder[i + 1]]);
            return { pairs, rest: byOrder.length % 2 ? [byOrder[byOrder.length - 1]] : [] };
        }
        if (mode === 'MIXED') {
            const men = sorted.filter(a => a.gender !== 'Nữ');
            const women = sorted.filter(a => a.gender === 'Nữ');
            const n = Math.min(men.length, women.length);
            // Nam mạnh nhất ghép Nữ yếu nhất trong số được ghép
            for (let i = 0; i < n; i++) pairs.push([men[i], women[n - 1 - i]]);
            const rest = [...men.slice(n), ...women.slice(n)];
            const extra = makePairs(rest, 'BALANCED');
            return { pairs: [...pairs, ...extra.pairs], rest: extra.rest };
        }
        // BALANCED: mạnh nhất + yếu nhất
        let i = 0;
        let j = sorted.length - 1;
        while (i < j) { pairs.push([sorted[i], sorted[j]]); i++; j--; }
        return { pairs, rest: i === j ? [sorted[i]] : [] };
    }

    function buildEntries(cfg) {
        const list = approved();
        const unit = currentFormat === 'singles' || (cfg.unit === 'single' && ['king_court', 'swiss', 'double_elim'].includes(currentFormat)) ? 'single'
            : (currentFormat === 'rotating' ? 'single' : 'pair');
        const teams = {};
        const assign = {};
        let rest = [];
        if (unit === 'single') {
            list.sort((a, b) => rating(b) - rating(a)).forEach((a, i) => {
                const id = `E${i + 1}`;
                teams[id] = { id, name: a.name, badge: `VĐV ${i + 1}` };
                assign[a.id] = { teamId: id, order: 1 };
            });
        } else {
            let pairs = [];
            if (cfg.pairing === 'KEEP') {
                const groups = {};
                list.forEach(a => { if (a.teamId) (groups[a.teamId] = groups[a.teamId] || []).push(a); else rest.push(a); });
                Object.values(groups).forEach(g => {
                    g.sort((a, b) => num(a.order) - num(b.order));
                    if (g.length >= 2) { pairs.push([g[0], g[1]]); rest.push(...g.slice(2)); } else rest.push(...g);
                });
            } else {
                const r = makePairs(list, currentFormat === 'doubles_balanced' && cfg.pairing === 'ORDER' ? 'BALANCED' : cfg.pairing);
                pairs = r.pairs;
                rest = r.rest;
            }
            pairs.sort((x, y) => (rating(y[0]) + rating(y[1])) - (rating(x[0]) + rating(x[1])));
            pairs.forEach((p, i) => {
                const id = `P${i + 1}`;
                teams[id] = { id, name: `Cặp ${i + 1}`, badge: `CẶP ĐẤU ${String(i + 1).padStart(2, '0')}` };
                p.forEach((a, k) => { assign[a.id] = { teamId: id, order: k + 1 }; });
            });
        }
        let reserve = 1;
        (appState.athletes || []).forEach(a => {
            if (!a || a.pendingApproval) return;
            if (assign[a.id]) { a.teamId = assign[a.id].teamId; a.order = assign[a.id].order; } else { a.teamId = ''; a.order = reserve++; }
        });
        appState.teams = teams;
        return { ids: Object.keys(teams), rest };
    }

    // ---------------------------------------------------------------- lịch thi đấu
    function roundRobinRounds(ids) {
        const list = [...ids];
        if (list.length < 2) return [];
        if (list.length % 2) list.push(null);
        const n = list.length;
        const rounds = [];
        let arr = list;
        for (let r = 0; r < n - 1; r++) {
            const pairs = [];
            for (let i = 0; i < n / 2; i++) {
                const a = arr[i];
                const b = arr[n - 1 - i];
                if (a && b) pairs.push(r % 2 ? [b, a] : [a, b]);
            }
            rounds.push(pairs);
            arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
        }
        return rounds;
    }

    function newMatch(o) {
        return { scoreA: 0, scoreB: 0, isLive: false, done: false, teamA: '', teamB: '', court: '', ...o };
    }

    function seedGroups(ids, count) {
        const n = Math.max(1, Math.min(count, ids.length));
        const groups = Array.from({ length: n }, (_, i) => ({ key: String.fromCharCode(65 + i), ids: [] }));
        const sorted = [...ids].sort((a, b) => entryRating(b) - entryRating(a));
        sorted.forEach((id, i) => {
            const row = Math.floor(i / n);
            const col = i % n;
            groups[row % 2 ? n - 1 - col : col].ids.push(id);
        });
        return groups;
    }

    function groupMatches(groups) {
        const per = groups.map(g => roundRobinRounds(g.ids));
        const max = Math.max(0, ...per.map(r => r.length));
        const out = [];
        for (let r = 0; r < max; r++) {
            groups.forEach((g, gi) => (per[gi][r] || []).forEach(([a, b], k) => {
                out.push(newMatch({
                    id: `G${g.key}${r + 1}${String.fromCharCode(97 + k)}`,
                    stage: 'group', group: g.key, rnd: r + 1,
                    round: groups.length > 1 ? `Bảng ${g.key} · Lượt ${r + 1}` : `Vòng tròn · Lượt ${r + 1}`,
                    teamA: a, teamB: b
                }));
            }));
        }
        return out;
    }

    function assignCourts(list, courts) {
        let i = 0;
        list.forEach(m => {
            if (m.bye) return;
            if (!m.court) m.court = String((i % Math.max(1, courts)) + 1);
            i++;
        });
        return list;
    }

    function seedOrder(size) {
        let order = [1];
        while (order.length < size) {
            const n = order.length * 2;
            order = order.flatMap(s => [s, n + 1 - s]);
        }
        return order;
    }

    const pow2 = (n) => { let p = 1; while (p < n) p *= 2; return p; };

    function koLabel(teams) {
        if (teams === 2) return 'Chung kết';
        if (teams === 4) return 'Bán kết';
        if (teams === 8) return 'Tứ kết';
        return `Vòng 1/${teams / 2}`;
    }

    // Nhánh loại trực tiếp. Ô của vòng 1 lấy từ hạt giống (feed "S:<id>", "S:" = ô trống/bye).
    function buildKnockout(seedIds, opts = {}) {
        const ids = seedIds.filter(Boolean);
        if (ids.length < 2) return [];
        const size = pow2(ids.length);
        const slots = seedOrder(size).map(s => ids[s - 1] || '');
        if (opts.groupOf) separateSameGroup(slots, opts.groupOf);
        const rounds = Math.log2(size);
        const out = [];
        for (let r = 1; r <= rounds; r++) {
            const count = size / 2 ** r;
            for (let i = 0; i < count; i++) {
                const m = newMatch({ id: `K${r}_${i + 1}`, stage: 'ko', rnd: r, slot: i + 1, round: koLabel(count * 2) });
                if (r === 1) { m.feedA = `S:${slots[i * 2]}`; m.feedB = `S:${slots[i * 2 + 1]}`; } else {
                    m.feedA = `W:K${r - 1}_${i * 2 + 1}`;
                    m.feedB = `W:K${r - 1}_${i * 2 + 2}`;
                }
                out.push(m);
            }
        }
        if (opts.thirdPlace && rounds >= 2) {
            out.push(newMatch({ id: 'K3RD', stage: 'ko', rnd: rounds, slot: 9, round: 'Tranh hạng 3', feedA: `L:K${rounds - 1}_1`, feedB: `L:K${rounds - 1}_2` }));
        }
        return out;
    }

    function separateSameGroup(slots, groupOf) {
        for (let i = 0; i < slots.length; i += 2) {
            const a = slots[i];
            const b = slots[i + 1];
            if (!a || !b || groupOf[a] !== groupOf[b]) continue;
            for (let j = 0; j < slots.length; j += 2) {
                if (j === i) continue;
                const c = slots[j];
                const d = slots[j + 1];
                if (d && groupOf[d] !== groupOf[a] && groupOf[b] !== groupOf[c]) { slots[i + 1] = d; slots[j + 1] = b; break; }
            }
        }
    }

    // Loại kép: nhánh thắng (WB), nhánh thua (LB), chung kết tổng (GF).
    function buildDoubleElim(seedIds) {
        const ids = seedIds.filter(Boolean);
        if (ids.length < 4) return buildKnockout(ids);
        const size = pow2(ids.length);
        const k = Math.log2(size);
        const slots = seedOrder(size).map(s => ids[s - 1] || '');
        const out = [];
        for (let r = 1; r <= k; r++) {
            const count = size / 2 ** r;
            for (let i = 0; i < count; i++) {
                const m = newMatch({ id: `W${r}_${i + 1}`, stage: 'wb', rnd: r, slot: i + 1, round: r === k ? 'Chung kết nhánh thắng' : `Nhánh thắng · Vòng ${r}` });
                if (r === 1) { m.feedA = `S:${slots[i * 2]}`; m.feedB = `S:${slots[i * 2 + 1]}`; } else { m.feedA = `W:W${r - 1}_${i * 2 + 1}`; m.feedB = `W:W${r - 1}_${i * 2 + 2}`; }
                out.push(m);
            }
        }
        const lbRounds = 2 * (k - 1);
        for (let r = 1; r <= lbRounds; r++) {
            let count;
            if (r === 1) count = size / 4;
            else if (r % 2 === 0) count = size / 2 ** (r / 2 + 1);
            else count = size / 2 ** ((r + 1) / 2 + 1);
            for (let i = 0; i < count; i++) {
                const m = newMatch({ id: `L${r}_${i + 1}`, stage: 'lb', rnd: r, slot: i + 1, round: r === lbRounds ? 'Chung kết nhánh thua' : `Nhánh thua · Vòng ${r}` });
                if (r === 1) { m.feedA = `L:W1_${i * 2 + 1}`; m.feedB = `L:W1_${i * 2 + 2}`; } else if (r % 2 === 0) {
                    const wbRound = r / 2 + 1;
                    const wbCount = size / 2 ** wbRound;
                    m.feedA = `W:L${r - 1}_${i + 1}`;
                    m.feedB = `L:W${wbRound}_${wbCount - i}`; // đảo thứ tự để hạn chế gặp lại sớm
                } else { m.feedA = `W:L${r - 1}_${i * 2 + 1}`; m.feedB = `W:L${r - 1}_${i * 2 + 2}`; }
                out.push(m);
            }
        }
        out.push(newMatch({ id: 'GF', stage: 'gf', rnd: 1, slot: 1, round: 'Chung kết tổng', feedA: `W:W${k}_1`, feedB: `W:L${lbRounds}_1` }));
        return out;
    }

    // ---------------------------------------------------------------- kết quả & cập nhật nhánh
    function winnerOf(m) {
        if (!m || !m.done) return null;
        if (m.bye) return m.teamA || m.teamB || null;
        if (num(m.scoreA) === num(m.scoreB)) return null;
        return num(m.scoreA) > num(m.scoreB) ? m.teamA : m.teamB;
    }

    function loserOf(m) {
        if (!m || !m.done || m.bye) return null;
        const w = winnerOf(m);
        if (!w) return null;
        return w === m.teamA ? m.teamB : m.teamA;
    }

    // Tính lại các ô của nhánh từ kết quả trận trước; tự cho đi tiếp khi gặp ô trống (bye).
    function resolveBracket(matches) {
        const byId = Object.fromEntries(matches.map(m => [m.id, m]));
        matches.forEach(m => { if (m.bye) { m.done = false; m.bye = false; } });
        let changed = true;
        let guard = 0;
        while (changed && guard++ < 200) {
            changed = false;
            matches.forEach(m => {
                if (!m.feedA && !m.feedB) return;
                const slot = (feed) => {
                    if (!feed) return { final: false, id: '' };
                    const [kind, ref] = [feed.slice(0, 1), feed.slice(2)];
                    if (kind === 'S') return { final: true, id: ref || '' };
                    const src = byId[ref];
                    if (!src || !src.done) return { final: false, id: '' };
                    return { final: true, id: (kind === 'W' ? winnerOf(src) : loserOf(src)) || '' };
                };
                const a = slot(m.feedA);
                const b = slot(m.feedB);
                if (!m.done || m.bye) {
                    if (m.teamA !== a.id) { m.teamA = a.id; changed = true; }
                    if (m.teamB !== b.id) { m.teamB = b.id; changed = true; }
                }
                if (!m.done && a.final && b.final && (!a.id || !b.id)) {
                    m.done = true; m.bye = true; m.isLive = false; changed = true;
                }
            });
        }
        return matches;
    }

    function isFinishedScore(sa, sb, points, winBy2) {
        const hi = Math.max(sa, sb);
        if (hi < points) return false;
        return winBy2 ? Math.abs(sa - sb) >= 2 : sa !== sb;
    }

    // ---------------------------------------------------------------- bảng xếp hạng
    function standings(ids, matches, filter = () => true) {
        const rows = {};
        ids.forEach(id => { rows[id] = { id, name: entryName(id), rating: entryRating(id), played: 0, won: 0, lost: 0, pf: 0, pa: 0, gw: 0, gl: 0 }; });
        const used = matches.filter(m => m.done && !m.bye && filter(m));
        used.forEach(m => {
            const a = rows[m.teamA];
            const b = rows[m.teamB];
            if (!a || !b) return;
            const w = winnerOf(m);
            a.played++; b.played++;
            if (currentFormat === 'mlp_standard') {
                const pts = tiePoints(m);
                a.pf += pts.a; a.pa += pts.b; b.pf += pts.b; b.pa += pts.a;
                a.gw += num(m.scoreA); a.gl += num(m.scoreB); b.gw += num(m.scoreB); b.gl += num(m.scoreA);
            } else {
                a.pf += num(m.scoreA); a.pa += num(m.scoreB); b.pf += num(m.scoreB); b.pa += num(m.scoreA);
            }
            if (w === m.teamA) { a.won++; b.lost++; } else if (w === m.teamB) { b.won++; a.lost++; }
        });
        // Swiss: trận miễn đấu (bye) tính 1 trận thắng
        matches.filter(m => m.done && m.bye && m.stage === 'swiss' && filter(m)).forEach(m => {
            const id = m.teamA || m.teamB;
            if (rows[id]) { rows[id].won++; rows[id].played++; }
        });
        const list = Object.values(rows).map(r => ({ ...r, diff: r.pf - r.pa, gdiff: r.gw - r.gl }));
        const h2h = (x, y) => {
            const m = used.find(mm => (mm.teamA === x.id && mm.teamB === y.id) || (mm.teamA === y.id && mm.teamB === x.id));
            const w = m ? winnerOf(m) : null;
            return w === x.id ? -1 : (w === y.id ? 1 : 0);
        };
        list.sort((x, y) => (y.won - x.won)
            || (list.filter(r => r.won === x.won).length === 2 ? h2h(x, y) : 0)
            || (y.gdiff - x.gdiff)
            || (y.diff - x.diff)
            || (y.pf - x.pf)
            || (y.rating - x.rating));
        list.forEach((r, i) => { r.rank = i + 1; });
        return list;
    }

    // Xếp hạng cá nhân cho Xoay cặp
    function individualStandings(matches) {
        const rows = {};
        approved().forEach(a => { rows[a.id] = { id: a.id, name: a.name, rating: rating(a), played: 0, won: 0, lost: 0, pf: 0, pa: 0 }; });
        matches.filter(m => m.done && !m.bye).forEach(m => {
            const aWin = num(m.scoreA) > num(m.scoreB);
            [[m.pa1, m.pa2, num(m.scoreA), num(m.scoreB), aWin], [m.pb1, m.pb2, num(m.scoreB), num(m.scoreA), !aWin]].forEach(([p1, p2, f, ag, win]) => {
                [p1, p2].forEach(pid => {
                    const r = rows[pid];
                    if (!r) return;
                    r.played++; r.pf += f; r.pa += ag;
                    if (win) r.won++; else r.lost++;
                });
            });
        });
        const list = Object.values(rows).map(r => ({ ...r, diff: r.pf - r.pa }));
        list.sort((x, y) => (y.won - x.won) || (y.diff - x.diff) || (y.pf - x.pf) || (y.rating - x.rating));
        list.forEach((r, i) => { r.rank = i + 1; });
        return list;
    }

    // ---------------------------------------------------------------- MLP chuẩn
    function tiePoints(m) {
        let a = 0;
        let b = 0;
        MLP_GAMES.forEach(g => { a += num(m[`${g.key}a`]); b += num(m[`${g.key}b`]); });
        a += num(m.dba); b += num(m.dbb);
        return { a, b };
    }

    function tieGameWinner(m, key, points, winBy2) {
        const sa = num(m[`${key}a`]);
        const sb = num(m[`${key}b`]);
        if (!isFinishedScore(sa, sb, points, winBy2)) return '';
        return sa > sb ? 'A' : 'B';
    }

    function recomputeTie(m, cfg) {
        let wa = 0;
        let wb = 0;
        MLP_GAMES.forEach(g => {
            const w = tieGameWinner(m, g.key, cfg.points, cfg.winBy2);
            if (w === 'A') wa++; else if (w === 'B') wb++;
        });
        const dbW = (wa === 2 && wb === 2) ? tieGameWinner(m, 'db', cfg.dbPoints || 21, cfg.winBy2) : '';
        m.scoreA = wa + (dbW === 'A' ? 1 : 0);
        m.scoreB = wb + (dbW === 'B' ? 1 : 0);
        m.done = wa >= 3 || wb >= 3 || Boolean(dbW);
        const anyPts = tiePoints(m);
        m.isLive = !m.done && (anyPts.a + anyPts.b) > 0;
        return m;
    }

    function toTies(matches) {
        return matches.map(m => {
            const t = newMatch({ ...m, id: m.id, stage: 'tie', round: m.round, teamA: m.teamA, teamB: m.teamB });
            MLP_GAMES.forEach(g => { t[`${g.key}a`] = 0; t[`${g.key}b`] = 0; });
            t.dba = 0; t.dbb = 0;
            return t;
        });
    }

    function suggestedLineup(teamId) {
        const mem = membersOf(teamId);
        const men = mem.filter(a => a.gender !== 'Nữ').sort((a, b) => rating(b) - rating(a));
        const women = mem.filter(a => a.gender === 'Nữ').sort((a, b) => rating(b) - rating(a));
        const nm = (a) => (a ? a.name : '?');
        return {
            g1: `${nm(men[0])} + ${nm(men[1])}`,
            g2: `${nm(women[0])} + ${nm(women[1])}`,
            g3: `${nm(men[0])} + ${nm(women[0])}`,
            g4: `${nm(men[1])} + ${nm(women[1])}`,
            db: 'Cả đội, xoay vòng mỗi 4 điểm'
        };
    }

    // ---------------------------------------------------------------- Xoay cặp cá nhân
    function buildRotatingRounds(players, rounds, courts) {
        const partner = {};
        const opp = {};
        const byes = {};
        const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
        const rmap = Object.fromEntries(players.map(p => [p.id, rating(p)]));
        const out = [];
        for (let r = 1; r <= rounds; r++) {
            const sitCount = players.length % 4;
            // Người nghỉ: ưu tiên người nghỉ ít lượt nhất
            const ordered = [...players].sort(() => Math.random() - 0.5).sort((a, b) => num(byes[a.id]) - num(byes[b.id]));
            const sitting = sitCount ? ordered.slice(0, sitCount) : [];
            sitting.forEach(p => { byes[p.id] = num(byes[p.id]) + 1; });
            const active = players.filter(p => !sitting.includes(p)).map(p => p.id);
            let best = null;
            for (let attempt = 0; attempt < 250; attempt++) {
                const shuffled = [...active].sort(() => Math.random() - 0.5);
                let cost = 0;
                const games = [];
                for (let i = 0; i + 3 < shuffled.length; i += 4) {
                    const q = shuffled.slice(i, i + 4);
                    const options = [[[q[0], q[1]], [q[2], q[3]]], [[q[0], q[2]], [q[1], q[3]]], [[q[0], q[3]], [q[1], q[2]]]];
                    let bo = null;
                    options.forEach(([A, B]) => {
                        const c = num(partner[key(A[0], A[1])]) * 10 + num(partner[key(B[0], B[1])]) * 10
                            + A.reduce((s, x) => s + B.reduce((t, y) => t + num(opp[key(x, y)]), 0), 0)
                            + Math.abs((rmap[A[0]] + rmap[A[1]]) - (rmap[B[0]] + rmap[B[1]]));
                        if (!bo || c < bo.c) bo = { A, B, c };
                    });
                    cost += bo.c;
                    games.push(bo);
                }
                if (!best || cost < best.cost) best = { cost, games };
            }
            (best ? best.games : []).forEach((g, k) => {
                partner[key(g.A[0], g.A[1])] = num(partner[key(g.A[0], g.A[1])]) + 1;
                partner[key(g.B[0], g.B[1])] = num(partner[key(g.B[0], g.B[1])]) + 1;
                g.A.forEach(x => g.B.forEach(y => { opp[key(x, y)] = num(opp[key(x, y)]) + 1; }));
                out.push(newMatch({
                    id: `R${r}_${k + 1}`, stage: 'rot', rnd: r, round: `Lượt ${r}`,
                    pa1: g.A[0], pa2: g.A[1], pb1: g.B[0], pb2: g.B[1],
                    court: String((k % Math.max(1, courts)) + 1),
                    sitOut: k === 0 ? sitting.map(p => p.id).join(',') : ''
                }));
            });
        }
        return out;
    }

    // ---------------------------------------------------------------- Swiss
    function swissNextRound(ids, matches, round, cfg) {
        const table = standings(ids, matches);
        const order = table.map(r => r.id);
        const played = new Set(matches.filter(m => m.stage === 'swiss' && m.teamA && m.teamB).map(m => [m.teamA, m.teamB].sort().join('|')));
        const hadBye = new Set(matches.filter(m => m.stage === 'swiss' && m.bye).map(m => m.teamA || m.teamB));
        let pool = round === 1 ? [...ids].sort((a, b) => entryRating(b) - entryRating(a)) : order;
        const out = [];
        let byeId = '';
        if (pool.length % 2) {
            const cand = [...pool].reverse().find(id => !hadBye.has(id)) || pool[pool.length - 1];
            byeId = cand;
            pool = pool.filter(id => id !== cand);
        }
        if (round === 1) {
            const half = pool.length / 2;
            for (let i = 0; i < half; i++) out.push([pool[i], pool[i + half]]);
        } else {
            const left = [...pool];
            while (left.length) {
                const a = left.shift();
                let idx = left.findIndex(b => !played.has([a, b].sort().join('|')));
                if (idx < 0) idx = 0;
                const b = left.splice(idx, 1)[0];
                out.push([a, b]);
            }
        }
        const list = out.map(([a, b], k) => newMatch({ id: `S${round}_${k + 1}`, stage: 'swiss', rnd: round, round: `Vòng ${round}`, teamA: a, teamB: b, court: String((k % Math.max(1, cfg.courts)) + 1) }));
        if (byeId) list.push(newMatch({ id: `S${round}_BYE`, stage: 'swiss', rnd: round, round: `Vòng ${round} · Miễn đấu`, teamA: byeId, teamB: '', done: true, bye: true }));
        return list;
    }

    // ---------------------------------------------------------------- Vua sân
    function kotcRound(order, round, courts) {
        const list = [];
        for (let c = 0; c < courts; c++) {
            list.push(newMatch({ id: `C${round}_${c + 1}`, stage: 'kotc', rnd: round, round: `Lượt ${round} · Sân ${c + 1}${c === 0 ? ' (Sân Vua)' : ''}`, court: String(c + 1), courtRank: c + 1, teamA: order[c * 2], teamB: order[c * 2 + 1] }));
        }
        return list;
    }

    function kotcNextOrder(prev, courts, queue) {
        const W = (c) => winnerOf(prev[c]);
        const L = (c) => loserOf(prev[c]);
        const next = [];
        const q = [...queue];
        for (let c = 0; c < courts; c++) {
            if (courts === 1) { next.push(W(0), L(0)); break; }
            if (c === 0) next.push(W(0), W(1));
            else if (c === courts - 1) {
                // Sân cuối: người thua sân trên rơi xuống; người thua sân cuối nhường chỗ cho người đang chờ (nếu có)
                let stay = L(c);
                if (q.length) { q.push(stay); stay = q.shift(); }
                next.push(L(c - 1), stay);
            } else next.push(L(c - 1), W(c + 1));
        }
        return { order: next, queue: q };
    }

    // ---------------------------------------------------------------- xếp & tạo lịch (BTC)
    function readCfgFromPanel() {
        const cfg = getFmt().cfg;
        document.querySelectorAll('[data-fmt-cfg]').forEach(el => {
            const k = el.dataset.fmtCfg;
            if (el.type === 'checkbox') cfg[k] = el.checked;
            else if (el.type === 'number') cfg[k] = Math.max(0, parseInt(el.value, 10) || 0);
            else cfg[k] = el.value;
        });
        cfg.points = Math.max(1, Math.min(99, cfg.points || 11));
        cfg.courts = Math.max(1, Math.min(30, cfg.courts || 2));
        return cfg;
    }

    async function arrange() {
        if (!isBtcMode()) { showToast('Chỉ chế độ BTC mới được xếp và tạo lịch thi đấu.'); return; }
        const cfg = readCfgFromPanel();
        const list = approved();
        if (list.length < 2) { showToast('⚠️ Cần ít nhất 2 VĐV đã duyệt.'); return; }
        if ((appState.matches || []).length && !(await uiConfirm({
            title: 'Tạo lại lịch thi đấu?',
            message: 'Lịch, tỷ số và cách xếp cặp hiện tại sẽ được thay mới.',
            confirmText: 'Tạo lại',
            danger: true
        }))) return;

        let matches = [];
        const fmtPatch = { cfg, round: 0, koBuilt: false, queue: [] };
        if (currentFormat === 'rotating') {
            if (list.length < 4) { showToast('⚠️ Xoay cặp cần ít nhất 4 VĐV đã duyệt.'); return; }
            appState.teams = {};
            list.forEach(a => { a.teamId = ''; });
            matches = buildRotatingRounds(list, Math.max(1, cfg.rounds || 5), cfg.courts);
        } else {
            const { ids, rest } = buildEntries(cfg);
            if (ids.length < 2) { showToast('⚠️ Chưa đủ cặp / VĐV để tạo lịch.'); return; }
            if (rest.length) showToast(`ℹ️ ${rest.length} VĐV chưa có cặp, đang ở danh sách dự bị.`);
            if (['doubles_fixed', 'doubles_balanced', 'singles'].includes(currentFormat)) {
                if (cfg.structure === 'ko') {
                    matches = buildKnockout([...ids].sort((a, b) => entryRating(b) - entryRating(a)), { thirdPlace: cfg.thirdPlace });
                    fmtPatch.koBuilt = true;
                } else {
                    const groups = seedGroups(ids, cfg.structure === 'rr' ? 1 : Math.max(1, cfg.groups || 2));
                    matches = groupMatches(groups);
                }
            } else if (currentFormat === 'double_elim') {
                matches = buildDoubleElim([...ids].sort((a, b) => entryRating(b) - entryRating(a)));
                fmtPatch.koBuilt = true;
            } else if (currentFormat === 'swiss') {
                matches = swissNextRound(ids, [], 1, cfg);
                fmtPatch.round = 1;
            } else if (currentFormat === 'king_court') {
                const sorted = [...ids].sort((a, b) => entryRating(b) - entryRating(a));
                const courts = Math.floor(sorted.length / 2);
                const usedCourts = Math.min(courts, Math.max(1, cfg.courts || courts));
                matches = kotcRound(sorted, 1, usedCourts);
                fmtPatch.queue = sorted.slice(usedCourts * 2);
                fmtPatch.round = 1;
                cfg.courts = usedCourts;
            }
            resolveBracket(matches);
            assignCourts(matches, cfg.courts);
        }
        appState.matches = matches;
        appState.teamsArranged = Object.keys(appState.teams || {}).length >= 2;
        appState.fmt = { ...fmtPatch, type: currentFormat, pinned: getFmt().pinned };
        afterChange(matches, true);
        showToast(`⚡ Đã tạo ${matches.filter(m => !m.bye).length} trận theo thể thức ${FORMATS[currentFormat].name}!`);
    }

    async function buildKoFromGroups() {
        if (!isBtcMode()) return;
        const f = getFmt();
        const groupMs = appState.matches.filter(m => m.stage === 'group');
        if (!groupMs.length || groupMs.some(m => !m.done)) { showToast('Vòng bảng chưa kết thúc.'); return; }
        if (f.koBuilt && !(await uiConfirm({ title: 'Tạo lại vòng loại trực tiếp?', message: 'Kết quả nhánh hiện tại sẽ bị xóa.', confirmText: 'Tạo lại', danger: true }))) return;
        const groups = [...new Set(groupMs.map(m => m.group))].sort();
        const tables = groups.map(g => standings(idsOfGroup(g), groupMs, m => m.group === g));
        const seeds = [];
        const groupOf = {};
        for (let pos = 0; pos < f.cfg.advance; pos++) {
            const tier = tables.map((t, gi) => (t[pos] ? { ...t[pos], group: groups[gi] } : null)).filter(Boolean);
            tier.sort((x, y) => (y.won - x.won) || (y.diff - x.diff) || (y.pf - x.pf));
            tier.forEach(r => { seeds.push(r.id); groupOf[r.id] = r.group; });
        }
        const ko = buildKnockout(seeds, { groupOf, thirdPlace: f.cfg.thirdPlace });
        resolveBracket(ko);
        assignCourts(ko, f.cfg.courts);
        appState.matches = [...groupMs, ...ko];
        saveFmt({ koBuilt: true });
        afterChange(appState.matches, true);
        showToast(`🏆 Đã tạo vòng loại trực tiếp cho ${seeds.length} đội / cặp.`);
    }

    // ---------------------------------------------------------------- vòng loại trực tiếp sau vòng đấu chính
    function mainStageDone() {
        const main = (appState.matches || []).filter(m => !isKo(m));
        if (!main.length || main.some(m => !m.done)) return false;
        const f = getFmt();
        if (['swiss', 'king_court'].includes(currentFormat) && f.round < (f.cfg.rounds || 1)) return false;
        return true;
    }

    function mainStandings() {
        const main = (appState.matches || []).filter(m => !isKo(m));
        return currentFormat === 'rotating' ? individualStandings(main.filter(m => m.stage === 'rot')) : standings(entryIds(), main);
    }

    // Xoay cặp: ghép cặp từ top VĐV (hạng 1 + hạng cuối nhóm, hạng 2 + áp cuối...). Trả về id các cặp, hoặc null nếu không đủ.
    function makeRotatingPlayoffTeams(rows, size) {
        let seeds = [];
        // Ghép cặp từ top VĐV: hạng 1 + hạng cuối nhóm, hạng 2 + áp cuối...
        const top = rows.slice(0, size * 2);
        const n = Math.floor(top.length / 2);
        if (n < 2) return null;
        const teams = {};
        (appState.athletes || []).forEach(a => { if (a && String(a.teamId || '').startsWith('Q')) a.teamId = ''; });
        for (let i = 0; i < n; i++) {
            const id = `Q${i + 1}`;
            teams[id] = { id, name: `Cặp ${i + 1}`, badge: `CẶP ${i + 1}` };
            [top[i], top[2 * n - 1 - i]].forEach((r, k) => {
                const a = (appState.athletes || []).find(x => x && x.id === r.id);
                if (a) { a.teamId = id; a.order = k + 1; }
            });
            seeds.push(id);
        }
        appState.teams = teams;
        return seeds;
    }

    async function buildPlayoff() {
        if (!isBtcMode() || !PLAYOFF_FORMATS.includes(currentFormat)) return;
        const f = getFmt();
        const size = num(f.cfg.playoff);
        if (!size) { showToast('Chọn số đội vào vòng loại trực tiếp trước.'); return; }
        if (!mainStageDone()) { showToast('Vòng đấu chính chưa kết thúc.'); return; }
        if (f.koBuilt && !(await uiConfirm({ title: 'Tạo lại vòng loại trực tiếp?', message: 'Kết quả nhánh hiện tại sẽ bị xóa.', confirmText: 'Tạo lại', danger: true }))) return;
        const rows = mainStandings();
        let seeds = [];
        if (currentFormat === 'rotating') {
            seeds = makeRotatingPlayoffTeams(rows, size);
            if (!seeds) { showToast('⚠️ Cần ít nhất 4 VĐV để tạo vòng loại trực tiếp.'); return; }
        } else {
            seeds = rows.slice(0, size).map(r => r.id);
        }
        if (seeds.length < 2) { showToast('⚠️ Chưa đủ đội / cặp để tạo vòng loại trực tiếp.'); return; }
        let ko = buildKnockout(seeds, { thirdPlace: Boolean(f.cfg.thirdPlace) });
        if (currentFormat === 'mlp_standard') ko = toTies(ko).map(m => ({ ...m, ko: true }));
        resolveBracket(ko);
        assignCourts(ko, f.cfg.courts);
        appState.matches = [...appState.matches.filter(m => !isKo(m)), ...ko];
        saveFmt({ koBuilt: true });
        afterChange(appState.matches, true);
        showToast(`🏆 Đã tạo vòng loại trực tiếp cho ${seeds.length} đội / cặp.`);
    }

    // ---------------------------------------------------------------- MLP cuộn sóng: vòng loại trực tiếp từng vòng
    const waveTarget = () => (typeof getTargetScore === 'function' ? getTargetScore() : 45);
    const waveDone = (m) => num(m.scoreA) >= waveTarget() || num(m.scoreB) >= waveTarget();
    const waveWinner = (m) => (waveDone(m) ? (num(m.scoreA) > num(m.scoreB) ? m.teamA : m.teamB) : null);
    const waveLoser = (m) => (waveDone(m) ? (num(m.scoreA) > num(m.scoreB) ? m.teamB : m.teamA) : null);

    // Chia nhánh Serie A / Serie B (MLP cuộn sóng chia bảng): trận vòng trong mang m.serie ('B' = Serie B)
    const serieOf = (m) => (m && m.serie === 'B' ? 'B' : 'A');
    const is3rd = (m) => Boolean(m && /3RD$/.test(String(m.id || '')));

    function waveKoState(serie = 'A') {
        const ms = appState.matches || [];
        const main = ms.filter(m => !isKo(m));
        const ko = ms.filter(m => isKo(m) && serieOf(m) === serie);
        const lastR = ko.length ? Math.max(...ko.map(m => num(m.rnd))) : 0;
        const lastAll = ko.filter(m => num(m.rnd) === lastR);
        const last = lastAll.filter(m => !is3rd(m)).sort((a, b) => num(a.slot) - num(b.slot));
        const finished = lastR > 0 && last.length === 1 && waveDone(last[0]);
        return {
            main, ko, lastR, last,
            mainDone: main.length > 0 && main.every(waveDone),
            lastDone: lastAll.length > 0 && lastAll.every(waveDone),
            finished,
            champion: finished ? waveWinner(last[0]) : null
        };
    }

    // ---------------------------------------------------------------- MLP cuộn sóng: SỐ SÂN từng giai đoạn
    // cfg.groupCourts = số sân vòng bảng / vòng tròn (mặc định 4), cfg.koCourts = số sân vòng chung kết (mặc định 2)
    const WAVE_COURT_DEFAULT = { groupCourts: 4, koCourts: 2 };
    const waveCourts = (key) => Math.max(1, Math.min(8, num(getFmt().cfg[key]) || WAVE_COURT_DEFAULT[key]));
    const courtNo = (m) => num((String((m && m.round) || '').match(/Sân\s*(\d+)/) || [])[1]);
    const slotNo = (m) => num((String((m && m.round) || '').match(/Lượt\s*(\d+)/) || [])[1]);

    // Rải các trận vào từng lượt, mỗi lượt tối đa `courts` trận, không đội nào đánh 2 sân cùng lúc.
    // Trong một lượt, trận cùng bảng nằm ở các sân liền nhau. Trả về [{ item, slot, court }].
    function waveSpread(items, courts, teamsOf, keyOf, firstSlot = 1) {
        const queue = [...items];
        const out = [];
        for (let slot = firstSlot; queue.length; slot++) {
            const busy = new Set();
            const now = [];
            for (let i = 0; i < queue.length && now.length < courts;) {
                const [a, b] = teamsOf(queue[i]);
                if (busy.has(a) || busy.has(b)) { i++; continue; }
                busy.add(a); busy.add(b);
                now.push(queue.splice(i, 1)[0]);
            }
            now.sort((x, y) => String(keyOf(x)).localeCompare(String(keyOf(y))));
            now.forEach((item, i) => out.push({ item, slot, court: i + 1 }));
        }
        return out;
    }
    const waveMainRound = (group, slot, court) => `${group ? `Bảng ${group} · ` : ''}Lượt ${slot} · Sân ${court}`;

    // Lượt và sân của một trận vòng trong. Vòng có nhiều trận hơn số sân thì chia lượt;
    // có 2 nhánh thì Serie B đánh trước, Serie A đánh sau.
    function waveKoPlace(r, idx, serie) {
        const courts = waveCourts('koCourts');
        const listOf = (s) => {
            const seeds = waveSeeds(wavePlayoff(), s).length;
            const n = seeds < 2 ? 0 : (2 ** Math.floor(Math.log2(seeds))) / (2 ** r);
            if (n < 1) return [];
            const list = Array.from({ length: n }, (_, i) => `${s}${i}`);
            if (n === 1 && r > 1 && getFmt().cfg.thirdPlace) list[courts === 1 ? 'unshift' : 'push'](`${s}3RD`);
            return list;
        };
        const a = listOf('A');
        const b = waveSeries() ? listOf('B') : [];
        const all = a.length + b.length <= courts ? [...a, ...b] : [...b, ...a];
        const pos = Math.max(0, all.indexOf(`${serie}${idx}`));
        const slot = all.length > courts ? `Lượt ${Math.floor(pos / courts) + 1} · ` : '';
        return `${slot}Sân ${(pos % courts) + 1}`;
    }
    const waveKoRound = (m) => {
        const third = is3rd(m);
        const label = third ? 'Tranh hạng 3' : koLabel(2 * (appState.matches || []).filter(x => isKo(x) && serieOf(x) === serieOf(m) && num(x.rnd) === num(m.rnd) && !is3rd(x)).length);
        return `${label}${serieTag(serieOf(m))} · ${waveKoPlace(num(m.rnd), third ? '3RD' : num(m.slot) - 1, serieOf(m))}`;
    };

    // Lịch vòng bảng đang có chưa đúng số sân BTC chọn (VD lịch tạo từ trước khi đổi số sân)
    function waveCourtsOutdated() {
        const main = (appState.matches || []).filter(m => !isKo(m));
        const left = main.filter(waveUntouched);
        if (!left.length) return false;
        const courts = waveCourts('groupCourts');
        if (left.some(m => courtNo(m) > courts)) return true;
        const byGroup = {};
        main.forEach(m => { const s = byGroup[m.group || ''] = byGroup[m.group || ''] || new Set(); s.add(m.teamA); s.add(m.teamB); });
        const parallel = Object.values(byGroup).reduce((sum, s) => sum + Math.floor(s.size / 2), 0);
        return Math.max(...main.map(courtNo)) < Math.min(courts, parallel, left.length);
    }

    // Xếp lại lượt và sân theo số sân đang chọn, giữ nguyên bảng, cặp đấu và mọi tỷ số.
    // Trận đã đánh / đang đánh giữ nguyên lượt và sân; các trận còn lại xếp vào những lượt sau đó.
    function waveRecourt() {
        const ms = appState.matches || [];
        const main = ms.filter(m => !isKo(m));
        const left = main.filter(waveUntouched);
        const played = main.filter(m => !waveUntouched(m));
        const plan = waveSpread(left, waveCourts('groupCourts'), m => [m.teamA, m.teamB], m => m.group || '', Math.max(0, ...played.map(slotNo)) + 1);
        if (played.length) {
            plan.forEach(({ item, slot, court }) => { item.round = waveMainRound(item.group, slot, court); });
        } else {
            // Chưa đánh trận nào: đánh số trận lại theo thứ tự lượt
            const fresh = plan.map(({ item, slot, court }, i) => ({ ...item, id: `M${i + 1}`, round: waveMainRound(item.group, slot, court) }));
            appState.matches = [...fresh, ...ms.filter(isKo)];
        }
        appState.matches.filter(m => isKo(m) && waveUntouched(m)).forEach(m => { m.round = waveKoRound(m); });
    }

    async function waveSetCourts(key, value) {
        if (!isBtcMode() || !WAVE_COURT_DEFAULT[key]) return;
        const main = (appState.matches || []).filter(m => !isKo(m));
        if ((appState.matches || []).some(m => !waveUntouched(m)) && !(await uiConfirm({
            title: 'Xếp lại sân cho các trận chưa đánh?',
            message: 'Trận đã đánh và đang đánh giữ nguyên sân, tỷ số. Các trận còn lại được xếp lại lượt và sân.',
            confirmText: 'Xếp lại sân'
        }))) { renderBtcPanel(true); return; }
        saveFmt({ cfg: { ...getFmt().cfg, [key]: num(value) } });
        waveRecourt();
        afterChange(appState.matches || [], true);
        renderBtcPanel(true);
        showToast(`🏟️ ${waveGroupCount() ? 'Vòng bảng' : 'Vòng tròn'} ${waveCourts('groupCourts')} sân · Vòng chung kết ${waveCourts('koCourts')} sân.${main.length ? ' Đã xếp lại lịch.' : ''}`);
    }

    const serieTag = (serie) => (waveSeries() ? ` Serie ${serie}` : '');
    function waveKoMatches(r, pairs, serie = 'A') {
        const label = koLabel(pairs.length * 2) + serieTag(serie);
        const pre = serie === 'B' ? 'SB' : 'KO';
        return pairs.map(([a, b], i) => ({ id: `${pre}${r}_${i + 1}`, stage: 'ko', rnd: r, slot: i + 1, round: `${label} · ${waveKoPlace(r, i, serie)}`, teamA: a, teamB: b, scoreA: 0, scoreB: 0, isLive: false, ...(waveSeries() ? { serie } : {}) }));
    }
    function waveThirdMatch(r, last, serie = 'A') {
        return { id: serie === 'B' ? 'SB3RD' : 'WK3RD', stage: 'ko', rnd: r, slot: 9, round: `Tranh hạng 3${serieTag(serie)} · ${waveKoPlace(r, '3RD', serie)}`, teamA: waveLoser(last[0]), teamB: waveLoser(last[1]), scoreA: 0, scoreB: 0, isLive: false, ...(waveSeries() ? { serie } : {}) };
    }

    // MLP cuộn sóng: số đội vào vòng trong (0 = chỉ vòng tròn tính điểm; chưa cài = 4 như trước)
    function wavePlayoff() {
        if (waveGroupCount() >= 2) return waveGroupCount() * waveAdvance();
        const v = getFmt().cfg.playoff;
        return (v === undefined || v === null || v === '') ? 4 : num(v);
    }

    // ---------------------------------------------------------------- MLP cuộn sóng CHIA BẢNG
    // Lịch đã tạo: số bảng lấy từ các trận (m.group); chưa có lịch: theo cài đặt BTC.
    function waveGroupKeys() {
        const main = (appState.matches || []).filter(m => !isKo(m));
        return [...new Set(main.map(m => m.group).filter(Boolean))].sort();
    }
    function waveGroupCount() {
        if (currentFormat !== 'mlp_wave') return 0;
        const main = (appState.matches || []).filter(m => !isKo(m));
        if (main.length) { const k = waveGroupKeys().length; return k >= 2 ? k : 0; }
        const g = num(getFmt().cfg.groups);
        return g >= 2 ? g : 0;
    }
    function waveAdvance() {
        const a = num(getFmt().cfg.advance);
        return [1, 2, 4].includes(a) ? a : 2;
    }
    // 2 nhánh: Serie A = các hạng đi tiếp (VD Nhất, Nhì), Serie B = các hạng kế tiếp (VD Ba, Tư)
    function waveSeries() {
        return waveGroupCount() >= 2 && num(getFmt().cfg.series) === 1;
    }
    // VD từ hạng 3, 2 đội/bảng → "Ba, Tư mỗi bảng"
    function waveRankText(from) {
        const names = ['Nhất', 'Nhì', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'Tám'];
        const list = Array.from({ length: waveAdvance() }, (_, i) => names[from + i] || `hạng ${from + i + 1}`);
        return `${list.join(', ')} mỗi bảng`;
    }
    function waveGroupOf() {
        const out = {};
        (appState.matches || []).filter(m => !isKo(m) && m.group).forEach(m => { out[m.teamA] = m.group; out[m.teamB] = m.group; });
        return out;
    }
    // Bảng xếp hạng từng bảng (thứ tự trong bảng giữ nguyên tiêu chí của bảng chung: điểm → hiệu số → điểm ghi)
    function waveGroupTables() {
        refreshFormat();
        if (waveGroupCount() < 2 || !(appState.matches || []).length) return null;
        const groupOf = waveGroupOf();
        const rows = typeof computeStandings === 'function' ? computeStandings() : [];
        const tables = waveGroupKeys().map(key => ({ key, rows: rows.filter(r => groupOf[r.teamId] === key) }));
        return { tables, advance: waveAdvance() };
    }
    // Hạt giống vòng trong: các đội Nhất bảng trước, rồi Nhì bảng... (cùng hạng: xét điểm → hiệu số)
    function waveSeeds(size, serie = 'A') {
        const g = waveGroupTables();
        if (!g) return (typeof computeStandings === 'function' ? computeStandings() : []).slice(0, size).map(r => r.teamId);
        const seeds = [];
        const from = serie === 'B' ? g.advance : 0;
        for (let pos = from; pos < from + g.advance; pos++) {
            const tier = g.tables.map(t => t.rows[pos]).filter(Boolean);
            tier.sort((x, y) => (y.points - x.points) || ((y.pf - y.pa) - (x.pf - x.pa)) || (y.pf - x.pf));
            tier.forEach(r => seeds.push(r.teamId));
        }
        return seeds.slice(0, size);
    }
    // Ô vòng 1 theo hạt giống chuẩn; chia bảng thì tránh 2 đội cùng bảng gặp nhau ngay vòng đầu
    function waveSlots(size, serie = 'A') {
        const seeds = waveSeeds(size, serie);
        if (seeds.length < 2) return [];
        const n = 2 ** Math.floor(Math.log2(seeds.length));
        const slots = seedOrder(n).map(sd => seeds[sd - 1]);
        if (waveGroupCount() >= 2) separateSameGroup(slots, waveGroupOf());
        return slots;
    }
    function waveSlotPairs(size, serie = 'A') {
        const slots = waveSlots(size, serie);
        const pairs = [];
        for (let i = 0; i + 1 < slots.length; i += 2) pairs.push([slots[i], slots[i + 1]]);
        return pairs;
    }

    const groupKey = (i) => String.fromCharCode(65 + i);
    // Chia đội vào g bảng theo tổng trình (rắn)
    function waveSnakeGroups(teamIds, g) {
        const tr = (id) => (typeof getTeamRatingStats === 'function' ? parseFloat(getTeamRatingStats(id).total) || 0 : 0);
        const groups = Array.from({ length: g }, () => []);
        [...teamIds].sort((a, b) => tr(b) - tr(a)).forEach((id, i) => {
            const row = Math.floor(i / g);
            const col = i % g;
            groups[row % 2 ? g - 1 - col : col].push(id);
        });
        return groups;
    }
    // Kết quả bốc thăm / xếp tay của BTC: cfg.draw = { TEAM_1: 'A1', TEAM_5: 'A2', TEAM_3: 'B1'... }
    const drawOf = (groups) => Object.fromEntries(groups.flatMap((ids, gi) => ids.map((id, i) => [id, `${groupKey(gi)}${i + 1}`])));
    // Trả về [[mã đội bảng A], [bảng B]...] hoặc null nếu BTC chưa bốc thăm / xếp tay.
    // Đội mới thêm vào bảng ít đội nhất; bảng còn dưới 2 đội (vừa xóa đội) thì lấy bớt từ bảng đông nhất.
    function waveDrawnGroups(teamIds, g) {
        const draw = getFmt().cfg.draw;
        if (!draw || typeof draw !== 'object') return null;
        const groups = Array.from({ length: g }, () => []);
        const drawNo = (id) => num(String(draw[id]).slice(1));
        const rest = [];
        teamIds.forEach(id => { (groups[String(draw[id] || '').charCodeAt(0) - 65] || rest).push(id); });
        if (rest.length === teamIds.length) return null;
        groups.forEach(ids => ids.sort((a, b) => drawNo(a) - drawNo(b)));
        const bySize = () => [...groups].sort((a, b) => a.length - b.length);
        rest.forEach(id => bySize()[0].push(id));
        while (bySize()[0].length < 2 && bySize()[g - 1].length > 2) bySize()[0].push(bySize()[g - 1].pop());
        return groups;
    }

    // Lịch vòng bảng: chia đội theo kết quả BTC đã bốc thăm / xếp tay, chưa có thì theo tổng trình (rắn).
    // Mỗi bảng đánh vòng tròn, các bảng đánh xen kẽ trên các sân, không đội nào đánh 2 sân cùng lúc.
    // Trả về null nếu giải không chia bảng (trang dùng lịch vòng tròn chung như cũ).
    function waveGroupSchedule(teamIds) {
        refreshFormat();
        if (currentFormat !== 'mlp_wave') return null;
        const g = num(getFmt().cfg.groups);
        if (g < 2 || !Array.isArray(teamIds) || teamIds.length < g * 2) return null;
        const drawn = waveDrawnGroups(teamIds, g);
        if (drawn) saveFmt({ cfg: { ...getFmt().cfg, draw: drawOf(drawn) } });
        const groups = (drawn || waveSnakeGroups(teamIds, g)).map((ids, i) => ({ key: groupKey(i), ids }));
        const per = groups.map(gr => roundRobinRounds(gr.ids));
        const max = Math.max(0, ...per.map(r => r.length));
        const queue = [];
        for (let r = 0; r < max; r++) {
            const width = Math.max(0, ...per.map(p => (p[r] || []).length));
            for (let k = 0; k < width; k++) groups.forEach((gr, gi) => { const p = (per[gi][r] || [])[k]; if (p) queue.push({ key: gr.key, rnd: r + 1, p }); });
        }
        return waveSpread(queue, waveCourts('groupCourts'), q => q.p, q => q.key).map(({ item: { key, rnd, p: [a, b] }, slot, court }, i) => ({
            id: `M${i + 1}`, group: key, rnd,
            round: waveMainRound(key, slot, court),
            teamA: a, teamB: b, scoreA: 0, scoreB: 0, isLive: false
        }));
    }

    // Lưu bảng BTC đã bốc thăm / xếp tay ([[mã đội bảng A], [bảng B]...]) và tạo lịch vòng bảng theo đúng bảng đó
    function waveApplyDraw(groups) {
        if (!isBtcMode()) return false;
        refreshFormat();
        const n = groups.length;
        if (currentFormat !== 'mlp_wave' || ![2, 4].includes(n) || groups.some(ids => ids.length < 2)) return false;
        const cfg = { ...getFmt().cfg, groups: n, draw: drawOf(groups) };
        if (n === 4 && num(cfg.advance) === 4) cfg.advance = 2;
        saveFmt({ cfg, pinned: true });
        const teamIds = mlpTeamIds();
        appState.teams = Object.fromEntries(teamIds.map(id => [id, appState.teams[id]]));
        appState.teamsArranged = true;
        appState.matches = waveGroupSchedule(teamIds);
        scheduleRewritePending = true; // xóa cả tỷ số cũ trên Firebase
        opsTab = null;
        afterChange(appState.matches, true);
        renderBtcPanel(true);
        return true;
    }

    // BTC đổi số bảng: đã có lịch thì tạo lại lịch vòng bảng (xóa tỷ số), giữ nguyên đội hình
    async function waveSetGroups(n) {
        if (!isBtcMode()) return;
        n = [2, 4].includes(num(n)) ? num(n) : 0;
        const cfg = getFmt().cfg;
        const teamIds = Object.keys(appState.teams || {});
        const has = (appState.matches || []).length > 0 && appState.teamsArranged;
        if (n && has && teamIds.length < n * 2) { showToast(`⚠️ Cần ít nhất ${n * 2} đội để chia ${n} bảng (hiện có ${teamIds.length} đội).`); renderBtcPanel(true); return; }
        if (has && !(await uiConfirm({
            title: n ? `Chia ${n} bảng và tạo lại lịch?` : 'Bỏ chia bảng và tạo lại lịch?',
            message: `Lịch thi đấu sẽ được tạo lại cho ${teamIds.length} đội ${n ? `chia ${n} bảng` : 'đánh vòng tròn chung'}. Tỷ số hiện tại bị xóa, đội hình giữ nguyên.`,
            confirmText: 'Tạo lại lịch',
            danger: true
        }))) { renderBtcPanel(true); return; }
        cfg.groups = n;
        delete cfg.draw; // số bảng khác: kết quả bốc thăm cũ không còn dùng được
        if (n && n === 4 && waveAdvance() === 4) cfg.advance = 2;
        saveFmt({ cfg, pinned: true });
        if (has) {
            appState.matches = waveGroupSchedule(teamIds) || (typeof generateRoundRobinMatches === 'function' ? generateRoundRobinMatches(teamIds) : []);
            if (typeof scheduleRewritePending !== 'undefined') scheduleRewritePending = true; // xóa cả tỷ số cũ trên Firebase
        }
        opsTab = null;
        afterChange(appState.matches || [], true);
        renderBtcPanel(true);
        showToast(n ? `🗂️ Đã chia ${n} bảng${has ? ` · ${appState.matches.length} trận vòng bảng` : ''}.` : 'Đã bỏ chia bảng: vòng tròn chung.');
    }

    async function waveBuildKo() {
        if (!isBtcMode()) return;
        if (wavePlayoff() < 2) { showToast('Giải đang cài "Chỉ vòng tròn tính điểm": không có vòng trong.'); return; }
        const st = waveKoState();
        if (!st.mainDone) { showToast('Vòng tròn chưa kết thúc: còn trận chưa chạm điểm kết thúc.'); return; }
        if ((appState.matches || []).some(isKo) && !(await uiConfirm({ title: 'Tạo lại vòng loại trực tiếp?', message: 'Các trận loại trực tiếp hiện tại sẽ bị xóa.', confirmText: 'Tạo lại', danger: true }))) return;
        const pairs = waveSlotPairs(wavePlayoff());
        if (!pairs.length) { showToast('⚠️ Cần ít nhất 2 đội.'); return; }
        const n = pairs.length * 2;
        const pairsB = waveSeries() ? waveSlotPairs(wavePlayoff(), 'B') : [];
        appState.matches = [...st.main, ...waveKoMatches(1, pairs), ...(pairsB.length ? waveKoMatches(1, pairsB, 'B') : [])];
        afterChange(appState.matches, true);
        showToast(`🏆 Đã tạo ${koLabel(n)} cho ${n} đội.`);
    }

    function waveNextKo() {
        if (!isBtcMode()) return;
        const st = waveKoState();
        if (!st.lastDone || st.finished || st.last.length < 2) { showToast('Vòng hiện tại chưa đánh xong.'); return; }
        const winners = st.last.map(waveWinner);
        const pairs = [];
        for (let i = 0; i + 1 < winners.length; i += 2) pairs.push([winners[i], winners[i + 1]]);
        const add = waveKoMatches(st.lastR + 1, pairs);
        if (st.last.length === 2 && getFmt().cfg.thirdPlace) {
            add.push(waveThirdMatch(st.lastR + 1, st.last));
        }
        appState.matches = [...appState.matches, ...add];
        afterChange(add, true);
        showToast(`▶ Đã tạo ${koLabel(pairs.length * 2)}.`);
    }

    // ---------------------------------------------------------------- TỰ ĐỘNG tạo nhánh vòng trong
    // Khi vòng trước kết thúc (trọng tài / BTC nhập xong tỷ số), tự tạo vòng loại trực tiếp / vòng kế tiếp.
    // Nếu sửa tỷ số vòng trước làm đổi người đi tiếp mà vòng sau CHƯA đánh (0-0), tự xếp lại vòng sau.
    // Vòng sau đã có tỷ số thì giữ nguyên (BTC dùng nút "Tạo lại" nếu cần).
    function koUntouched(m) {
        if (!m || m.bye) return true;
        if (m.done || m.isLive || num(m.scoreA) || num(m.scoreB)) return false;
        if (m.stage === 'tie') { const p = tiePoints(m); if (p.a || p.b) return false; }
        return true;
    }

    const bracketSig = (list) => list
        .filter(m => String(m.feedA || '').startsWith('S:') || String(m.feedB || '').startsWith('S:'))
        .map(m => `${m.id}:${m.feedA}:${m.feedB}`).sort().join('|') + `#${list.length}`;

    // Nhánh loại trực tiếp mong muốn: undefined = thể thức không tự tạo, null = vòng trước chưa xong.
    function desiredKo() {
        const f = getFmt();
        const ms = appState.matches || [];
        if (['doubles_fixed', 'doubles_balanced', 'singles'].includes(currentFormat) && f.cfg.structure === 'group_ko') {
            const groupMs = ms.filter(m => m.stage === 'group');
            if (!groupMs.length) return undefined;
            if (groupMs.some(m => !m.done)) return null;
            const groups = [...new Set(groupMs.map(m => m.group))].sort();
            const tables = groups.map(g => standings(idsOfGroup(g), groupMs, m => m.group === g));
            const seeds = [];
            const groupOf = {};
            for (let pos = 0; pos < f.cfg.advance; pos++) {
                const tier = tables.map((t, gi) => (t[pos] ? { ...t[pos], group: groups[gi] } : null)).filter(Boolean);
                tier.sort((x, y) => (y.won - x.won) || (y.diff - x.diff) || (y.pf - x.pf));
                tier.forEach(r => { seeds.push(r.id); groupOf[r.id] = r.group; });
            }
            if (seeds.length < 2) return undefined;
            const ko = buildKnockout(seeds, { groupOf, thirdPlace: f.cfg.thirdPlace });
            resolveBracket(ko);
            assignCourts(ko, f.cfg.courts);
            return ko;
        }
        if (PLAYOFF_FORMATS.includes(currentFormat) && currentFormat !== 'rotating' && num(f.cfg.playoff)) {
            if (!(appState.matches || []).some(m => !isKo(m))) return undefined;
            if (!mainStageDone()) return null;
            const seeds = mainStandings().slice(0, num(f.cfg.playoff)).map(r => r.id);
            if (seeds.length < 2) return undefined;
            let ko = buildKnockout(seeds, { thirdPlace: Boolean(f.cfg.thirdPlace) });
            if (currentFormat === 'mlp_standard') ko = toTies(ko).map(m => ({ ...m, ko: true }));
            resolveBracket(ko);
            assignCourts(ko, f.cfg.courts);
            return ko;
        }
        return undefined;
    }

    const waveUntouched = (m) => !m.isLive && !num(m.scoreA) && !num(m.scoreB);
    const wavePairSig = (list) => list.map(m => `${m.id}:${m.teamA}:${m.teamB}`).sort().join('|');

    function waveFirstRound(main, serie = 'A') {
        if (!main.length || !main.every(waveDone)) return null;
        const size = wavePlayoff();
        if (size < 2) return null;
        const pairs = waveSlotPairs(size, serie);
        if (!pairs.length) return null;
        return waveKoMatches(1, pairs, serie);
    }

    function waveNextFrom(roundMs, r, serie = 'A') {
        const last = roundMs.filter(m => !is3rd(m)).sort((a, b) => num(a.slot) - num(b.slot));
        if (last.length < 2 || !roundMs.every(waveDone)) return null;
        const winners = last.map(waveWinner);
        const pairs = [];
        for (let i = 0; i + 1 < winners.length; i += 2) pairs.push([winners[i], winners[i + 1]]);
        const add = waveKoMatches(r + 1, pairs, serie);
        if (last.length === 2 && getFmt().cfg.thirdPlace) {
            add.push(waveThirdMatch(r + 1, last, serie));
        }
        return add;
    }

    function waveAutoKo() {
        // Bỏ chia nhánh: gỡ các trận Serie B chưa đánh
        const ms = appState.matches || [];
        if (!waveSeries()) {
            const b = ms.filter(m => isKo(m) && m.serie === 'B');
            if (b.length && b.every(waveUntouched)) { appState.matches = ms.filter(m => !b.includes(m)); return '↩ Đã gỡ nhánh Serie B.'; }
        }
        const msgs = ['A', ...(waveSeries() ? ['B'] : [])].map(waveAutoKoSerie).filter(Boolean);
        return msgs.join(' ');
    }

    function waveAutoKoSerie(serie) {
        const ms = appState.matches || [];
        const ko = ms.filter(m => isKo(m) && serieOf(m) === serie);
        let desired = waveFirstRound(ms.filter(m => !isKo(m)), serie);
        for (let r = 1; r < 10; r++) {
            const cur = ko.filter(m => num(m.rnd) === r);
            const later = ko.filter(m => num(m.rnd) >= r);
            const replace = (list) => { appState.matches = [...ms.filter(m => !later.includes(m)), ...(list || [])]; return list && list.length ? `🏆 Đã tự tạo ${koLabel(list.filter(m => !is3rd(m)).length * 2)}${serieTag(serie)}.` : '↩ Vòng trước có thay đổi: đã gỡ vòng sau chưa đánh.'; };
            if (!desired) return later.length && later.every(waveUntouched) ? replace(null) : '';
            if (!cur.length) return replace(desired);
            if (wavePairSig(cur) !== wavePairSig(desired)) return later.every(waveUntouched) ? replace(desired) : '';
            if (cur.filter(m => !is3rd(m)).length < 2) return ''; // đã tới chung kết
            desired = waveNextFrom(cur, r, serie);
        }
        return '';
    }

    // Trả về thông báo (chuỗi khác rỗng) nếu đã thay đổi lịch thi đấu.
    function autoAdvanceCore() {
        refreshFormat();
        if (currentFormat === 'mlp_wave') return waveAutoKo();
        const f = getFmt();
        const ms = appState.matches || [];
        const ko = ms.filter(isKo);
        const rest = ms.filter(m => !isKo(m));
        if (currentFormat === 'rotating') {
            if (!num(f.cfg.playoff) || ko.length || !rest.length || !mainStageDone()) return '';
            const seeds = makeRotatingPlayoffTeams(mainStandings(), num(f.cfg.playoff));
            if (!seeds) return '';
            const list = buildKnockout(seeds, { thirdPlace: Boolean(f.cfg.thirdPlace) });
            resolveBracket(list);
            assignCourts(list, f.cfg.courts);
            appState.matches = [...rest, ...list];
            saveFmt({ koBuilt: true });
            return `🏆 Đã tự tạo vòng loại trực tiếp cho ${seeds.length} cặp.`;
        }
        const desired = desiredKo();
        if (desired === undefined) return '';
        if (desired === null) {
            if (ko.length && ko.every(koUntouched)) {
                appState.matches = rest;
                saveFmt({ koBuilt: false });
                return '↩ Vòng trước có thay đổi: đã gỡ nhánh loại trực tiếp chưa đánh.';
            }
            return '';
        }
        if (!ko.length || (ko.every(koUntouched) && bracketSig(ko) !== bracketSig(desired))) {
            appState.matches = [...rest, ...desired];
            saveFmt({ koBuilt: true });
            return ko.length ? '🔄 Đã tự xếp lại nhánh loại trực tiếp theo kết quả mới.' : '🏆 Đã tự tạo vòng loại trực tiếp.';
        }
        return '';
    }

    // Có vòng sau cần tạo / xếp lại không? (thử trên bản sao rồi trả lại nguyên trạng)
    function pendingAdvance() {
        if (autoBusy || typeof canScoreMatches !== 'function' || !canScoreMatches()) return false;
        const snap = JSON.stringify({ matches: appState.matches || [], teams: appState.teams || {}, athletes: appState.athletes || [], fmt: appState.fmt || null });
        autoBusy = true;
        let msg = '';
        try { msg = autoAdvanceCore(); } catch (_) { msg = ''; } finally {
            const back = JSON.parse(snap);
            appState.matches = back.matches; appState.teams = back.teams; appState.athletes = back.athletes; appState.fmt = back.fmt;
            autoBusy = false;
        }
        return Boolean(msg);
    }

    // Nút dự phòng cho Trọng tài / BTC khi trang chưa tự tạo được (VD mất mạng lúc nhập điểm trận cuối)
    function manualAdvance() {
        if (!guard()) return;
        if (autoAdvance()) afterChange(appState.matches, true);
        else showToast('Chưa có vòng nào cần tạo: vòng hiện tại chưa đánh xong hoặc vòng sau đã có.');
    }

    function advanceButtonHtml() {
        return pendingAdvance()
            ? (ensureKoStyles(), `<button type="button" onclick="TDF.manualAdvance()" class="tdk-btn">⚡ Tạo nhánh vòng trong</button>`)
            : '';
    }

    let autoBusy = false;
    function autoAdvance() {
        if (autoBusy || typeof canScoreMatches !== 'function' || !canScoreMatches()) return false;
        autoBusy = true;
        try {
            const msg = autoAdvanceCore();
            if (msg) showToast(msg);
            return Boolean(msg);
        } catch (err) {
            console.error('autoAdvance error:', err);
            return false;
        } finally {
            autoBusy = false;
        }
    }

    function waveKoHtml() {
        const st = waveKoState();
        const cfg = getFmt().cfg;
        const tname = (id) => esc(((appState.teams || {})[id] || {}).name || id);
        const btns = [];
        if (st.ko.length) btns.push(`<button type="button" onclick="TDF.waveBuildKo()" ${st.mainDone ? '' : 'disabled'} class="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs sm:text-sm font-extrabold">🔄 Tạo lại vòng loại trực tiếp</button>`);
        const rrOnly = wavePlayoff() < 2;
        const gCount = waveGroupCount();
        const gTeams = Object.keys(appState.teams || {}).length;
        const advOpts = gCount === 4 ? { 1: 'Nhất bảng', 2: 'Nhất & Nhì bảng' } : { 1: 'Nhất bảng', 2: 'Nhất & Nhì bảng', 4: 'Top 4 mỗi bảng' };
        const gSizes = waveGroupKeys().map(k => Object.values(waveGroupOf()).filter(x => x === k).length);
        const needPer = waveAdvance() * (waveSeries() ? 2 : 1);
        const gWarn = gCount && gSizes.length && Math.min(...gSizes) < needPer ? `<div class="text-xs font-bold text-rose-600">⚠️ Có bảng ít hơn ${needPer} đội: ${waveSeries() ? 'Serie B sẽ thiếu đội, nên chọn Một nhánh hoặc giảm số đội đi tiếp' : 'giảm số đội đi tiếp mỗi bảng'}.</div>` : '';
        const seriesOpts = { 0: 'Một nhánh · chỉ đội đi tiếp', 1: `2 nhánh · Serie A (${waveRankText(0)}) + Serie B (${waveRankText(waveAdvance())})` };
        const seriesRow = gCount ? `<div class="grid sm:grid-cols-12 gap-3 items-end">${field('Chia nhánh vòng trong', selectInput('series', waveSeries() ? '1' : '0', seriesOpts), 'sm:col-span-9')}</div>
            ${waveSeries() ? `<div class="text-xs text-td-textMuted">🅰️🅱️ Hai nhánh đánh song song, mỗi nhánh có ${koLabel(gCount * waveAdvance()).toLowerCase()} và chung kết riêng. Vô địch giải = vô địch Serie A; đội Serie B xếp hạng sau toàn bộ Serie A.</div>` : ''}` : '';
        const groupRow = `<div class="grid sm:grid-cols-12 gap-3 items-end">${field('Chia bảng', `<select data-wave-groups class="${inputCls}">${Object.entries(WAVE_GROUP_OPTS).map(([k, v]) => `<option value="${k}" ${String(gCount) === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`, 'sm:col-span-5')}
                ${gCount ? `${field('Mỗi bảng chọn vào vòng trong', selectInput('advance', String(waveAdvance()), advOpts), 'sm:col-span-4')}<div class="sm:col-span-3 pb-2.5 text-xs font-extrabold text-td-dark">→ ${gCount * waveAdvance()} đội · ${koLabel(gCount * waveAdvance())}</div>` : ''}</div>
            <div class="flex flex-wrap items-center gap-2.5">
                <button type="button" onclick="GroupDraw.open()" class="px-4 py-2.5 rounded-2xl btn-td-primary text-xs sm:text-sm font-extrabold">🎲 Bốc thăm & xếp bảng</button>
                <span class="flex-1 min-w-[200px] text-xs text-td-textMuted">Bốc thăm từng đội hoặc tự đưa đội vào bảng theo ý BTC.</span>
            </div>
            ${seriesRow}
            ${gCount ? `<div class="text-xs text-td-textMuted">🗂️ ${gCount} bảng: ${cfg.draw ? 'theo bảng BTC đã bốc thăm / xếp tay, tạo lại lịch vẫn giữ nguyên bảng' : 'đội chia theo tổng trình (rắn) khi bấm <strong>Xếp đội & Tạo lịch</strong>'}${gTeams ? ` · hiện ${gTeams} đội` : ''}. Mỗi bảng đánh vòng tròn MLP cuộn sóng; vòng trong xếp chéo (Nhất bảng này gặp Nhì bảng kia), 2 đội cùng bảng không gặp nhau ở vòng đầu.</div>` : ''}${gWarn}`;
        const mainMs = (appState.matches || []).filter(m => !isKo(m));
        const mainText = gCount ? 'vòng bảng' : 'vòng tròn';
        const courtSelect = (key) => `<select data-wave-courts="${key}" class="${inputCls}">${Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${waveCourts(key) === i + 1 ? 'selected' : ''}>${i + 1} sân</option>`).join('')}</select>`;
        const courtRow = `<div class="grid sm:grid-cols-12 gap-3 items-end">${field(`Số sân ${mainText}`, courtSelect('groupCourts'), 'sm:col-span-4')}
                ${rrOnly ? '' : field('Số sân vòng chung kết', courtSelect('koCourts'), 'sm:col-span-4')}
                ${mainMs.length ? `<div class="sm:col-span-4 pb-2.5 text-xs font-extrabold text-td-dark">→ ${mainMs.length} trận ${mainText} · ${Math.max(...mainMs.map(slotNo))} lượt</div>` : ''}</div>
            ${waveCourtsOutdated() ? `<div class="flex flex-wrap items-center gap-2.5 p-3 rounded-2xl bg-amber-50 border border-amber-200">
                <span class="flex-1 min-w-[200px] text-xs font-bold text-amber-900">⚠️ Lịch ${mainText} hiện chưa xếp theo ${waveCourts('groupCourts')} sân.</span>
                <button type="button" onclick="TDF.waveSetCourts('groupCourts', ${waveCourts('groupCourts')})" class="px-4 py-2.5 rounded-2xl btn-td-orange text-xs sm:text-sm font-extrabold">🏟️ Xếp lại theo ${waveCourts('groupCourts')} sân</button></div>` : ''}`;
        const note = rrOnly ? `<div class="text-xs text-td-textMuted">📊 Chỉ vòng tròn tính điểm: không có vòng trong, xếp hạng chung cuộc theo bảng xếp hạng (điểm → hiệu số). Đánh xong mọi trận, trang hiện bục trao giải.</div>`
            : st.champion ? `<div class="text-sm font-extrabold text-td-dark">🏆 Vô địch: ${tname(st.champion)}</div>`
            : `<div class="text-xs text-td-textMuted">⚡ Tự động: khi mọi trận vòng tròn chạm điểm kết thúc, trang tự tạo vòng loại trực tiếp; mỗi vòng đánh xong tự tạo vòng tiếp theo.${st.ko.length ? ` Đang ở: ${esc((st.last[0] || {}).round || '').split(' · ')[0]}.` : ''}</div>`;
        return `<div class="pt-3 mt-1 border-t border-td-primary/20 space-y-2">
            <div class="text-xs font-black uppercase tracking-wider text-td-dark">${waveGroupCount() ? 'Vòng bảng & vòng loại trực tiếp' : 'Vòng loại trực tiếp'}</div>
            ${groupRow}
            ${courtRow}
            <div class="grid sm:grid-cols-12 gap-3 items-end">${gCount ? '' : field('Vòng trong (loại trực tiếp)', selectInput('playoff', String(wavePlayoff()), WAVE_PLAYOFF_OPTS), 'sm:col-span-5')}
                ${rrOnly ? '' : `<div class="sm:col-span-4 pb-2">${checkInput('thirdPlace', cfg.thirdPlace, 'Có trận tranh hạng 3')}</div>`}</div>
            <div class="flex flex-wrap items-center gap-2">${btns.join('')}</div>${note}</div>`;
    }

    function renderWaveKoBar() {
        const grid = document.getElementById('matches-grid-container');
        if (!grid) return;
        let bar = document.getElementById('wave-ko-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'wave-ko-bar';
            grid.parentNode.insertBefore(bar, grid);
        }
        // Nút & banner vô địch giờ nằm trong khung "Nhánh đấu vòng trong"
        bar.className = 'hidden';
        bar.innerHTML = '';
        const standingsCard = document.getElementById('mlp-standings-card');
        if (!standingsCard) return;
        let board = document.getElementById('wave-ko-board');
        if (!board) {
            board = document.createElement('div');
            board.id = 'wave-ko-board';
        }
        renderOpsTabs();
        // Tab "Vòng trong" mới hiện khung nhánh; tab "Vòng tròn" hiện bảng xếp hạng
        const html = currentOpsTab() === 'ko' ? waveKoBoardHtml() : (wavePlayoff() < 2 ? wavePodiumHtml() : '');
        if (board.nextElementSibling !== standingsCard) standingsCard.parentNode.insertBefore(board, standingsCard);
        board.className = html ? '' : 'hidden';
        keepKoScroll(board, () => { board.innerHTML = html; });
    }

    function idsOfGroup(g) {
        const set = new Set();
        appState.matches.filter(m => m.stage === 'group' && m.group === g).forEach(m => { set.add(m.teamA); set.add(m.teamB); });
        return [...set].filter(Boolean);
    }

    async function nextRound() {
        if (!isBtcMode()) return;
        const f = getFmt();
        const cur = appState.matches.filter(m => m.rnd === f.round && (m.stage === 'swiss' || m.stage === 'kotc'));
        if (cur.some(m => !m.done)) { showToast('Lượt hiện tại chưa đánh xong.'); return; }
        const next = f.round + 1;
        if (next > (f.cfg.rounds || 1)) { showToast('Đã đủ số vòng BTC cài đặt.'); return; }
        let add = [];
        let queue = f.queue;
        if (currentFormat === 'swiss') add = swissNextRound(entryIds(), appState.matches, next, f.cfg);
        if (currentFormat === 'king_court') {
            const prev = cur.sort((a, b) => num(a.courtRank) - num(b.courtRank));
            const r = kotcNextOrder(prev, prev.length, f.queue);
            add = kotcRound(r.order, next, prev.length);
            queue = r.queue;
        }
        appState.matches = [...appState.matches, ...add];
        saveFmt({ round: next, queue });
        afterChange(add, true);
        showToast(`▶ Đã tạo lượt ${next}.`);
    }

    function afterChange(changedMatches, structural) {
        if (structural) {
            saveState();
        } else {
            // Chỉ đổi tỷ số: gửi riêng các trận vừa bấm (gộp khi bấm liên tục), không vẽ lại cả trang
            pushMatchScores(changedMatches);
        }
        if (structural && typeof populateTeamSelects === 'function') populateTeamSelects();
        if (typeof syncDynamicSummaries === 'function') syncDynamicSummaries();
        if (structural && typeof syncRoleUI === 'function') syncRoleUI();
        if (structural && typeof renderTeamsView === 'function') renderTeamsView();
        renderOperationsView();
    }

    // ---------------------------------------------------------------- tỷ số (Trọng tài / BTC)
    function findMatch(id) {
        return (appState.matches || []).find(m => m.id === id);
    }

    function guard() {
        if (!canScoreMatches()) {
            showToast('Chế độ Khách chỉ xem tỷ số. Nhấn biểu tượng 🛡️ trên header để mở Trọng tài / BTC.');
            return false;
        }
        return true;
    }

    function applyScore(m, side, value) {
        const cfg = getFmt().cfg;
        if (side === 'A') m.scoreA = Math.max(0, value); else m.scoreB = Math.max(0, value);
        if (isFinishedScore(num(m.scoreA), num(m.scoreB), cfg.points, cfg.winBy2)) {
            m.done = true;
            m.isLive = false;
            if (m.feedA || m.feedB || isBracketFormat()) resolveBracket(appState.matches);
        } else {
            m.isLive = num(m.scoreA) + num(m.scoreB) > 0;
        }
        afterChange([m], Boolean(m.done)); // kết thúc trận: lưu cả nhánh (đội đi tiếp)
    }

    const isBracketFormat = () => appState.matches.some(m => m.feedA || m.feedB);

    function score(id, side, delta) {
        if (!guard()) return;
        const m = findMatch(id);
        if (!m || m.done || !m.teamA && !m.pa1) return;
        if (m.stage !== 'rot' && (!m.teamA || !m.teamB)) { showToast('Trận chưa xác định đủ 2 bên.'); return; }
        applyScore(m, side, (side === 'A' ? num(m.scoreA) : num(m.scoreB)) + delta);
    }

    function setScore(id, side, raw) {
        if (!guard()) return;
        const m = findMatch(id);
        if (!m || m.done) { renderOperationsView(); return; }
        applyScore(m, side, parseInt(raw, 10) || 0);
    }

    function finish(id) {
        if (!guard()) return;
        const m = findMatch(id);
        if (!m) return;
        if (m.stage === 'tie') { showToast('Trận đồng đội tự kết thúc khi đủ số trận thắng.'); return; }
        if (num(m.scoreA) === num(m.scoreB)) { showToast('Tỷ số đang hòa, chưa thể chốt.'); return; }
        m.done = true;
        m.isLive = false;
        resolveBracket(appState.matches);
        afterChange([m], true);
    }

    function reopen(id) {
        if (!guard()) return;
        const m = findMatch(id);
        if (!m) return;
        const dependents = appState.matches.filter(x => (x.feedA || '').slice(2) === m.id || (x.feedB || '').slice(2) === m.id);
        const started = dependents.find(x => !x.bye && (x.done || num(x.scoreA) + num(x.scoreB) > 0));
        if (started) { showToast(`Trận sau (${started.round}) đã bắt đầu, không thể sửa trận này.`); return; }
        const f = getFmt();
        if ((m.stage === 'swiss' || m.stage === 'kotc') && m.rnd < f.round) { showToast('Đã sang lượt sau, không thể sửa trận này.'); return; }
        if (m.stage === 'group' && f.koBuilt) { showToast('Đã tạo vòng loại trực tiếp, không thể sửa trận vòng bảng.'); return; }
        if (PLAYOFF_FORMATS.includes(currentFormat) && f.koBuilt && !isKo(m)) { showToast('Đã tạo vòng loại trực tiếp, không thể sửa trận vòng đấu chính.'); return; }
        m.done = false;
        if (m.stage === 'tie') { m.isLive = true; } else {
            // Lùi 1 điểm của bên thắng để trận không tự kết thúc lại
            if (num(m.scoreA) > num(m.scoreB)) m.scoreA = num(m.scoreA) - 1; else m.scoreB = num(m.scoreB) - 1;
            m.isLive = true;
        }
        resolveBracket(appState.matches);
        afterChange([m], true);
    }

    function subScore(id, key, side, delta) {
        if (!guard()) return;
        const m = findMatch(id);
        if (!m || m.done) return;
        const cfg = getFmt().cfg;
        const pts = key === 'db' ? (cfg.dbPoints || 21) : cfg.points;
        const fa = `${key}a`;
        const fb = `${key}b`;
        if (isFinishedScore(num(m[fa]), num(m[fb]), pts, cfg.winBy2) && delta > 0) { showToast('Trận nhỏ này đã kết thúc.'); return; }
        const f = side === 'A' ? fa : fb;
        m[f] = Math.max(0, num(m[f]) + delta);
        recomputeTie(m, cfg);
        if (m.done && (m.feedA || m.feedB || isBracketFormat())) resolveBracket(appState.matches);
        afterChange([m], true);
    }

    // ---------------------------------------------------------------- live
    function liveCount() {
        return (appState.matches || []).filter(m => m.isLive && !m.done).length;
    }

    function isMatchFinished(m) {
        return Boolean(m && m.done);
    }

    // ---------------------------------------------------------------- giao diện: bảng BTC
    function field(label, inner, cls = '') {
        return `<div class="${cls}"><label class="block text-xs font-bold text-td-textMain uppercase mb-1">${label}</label>${inner}</div>`;
    }

    const inputCls = 'w-full px-3.5 py-2.5 rounded-2xl border border-td-border bg-white text-sm font-bold text-td-dark outline-none focus:border-td-primary';

    function numInput(key, val, min, max) {
        return `<input type="number" data-fmt-cfg="${key}" min="${min}" max="${max}" value="${val}" class="${inputCls}">`;
    }

    function selectInput(key, val, options) {
        return `<select data-fmt-cfg="${key}" class="${inputCls}">${Object.entries(options).map(([k, v]) => `<option value="${k}" ${String(val) === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
    }

    function checkInput(key, val, label) {
        return `<label class="inline-flex items-center gap-2 text-sm font-bold text-td-dark"><input type="checkbox" data-fmt-cfg="${key}" ${val ? 'checked' : ''} class="w-4 h-4"> ${label}</label>`;
    }

    // ---------------------------------------------------------------- DỮ LIỆU MẪU (chỉ BTC, chỉ trên máy này)
    // Bật chế độ xem thử: không ghi Firebase / bộ nhớ máy, không nhận dữ liệu từ giải thật. Thoát = tải lại trang.
    const DEMO_MEN = ['Nguyễn Văn An', 'Trần Minh Đức', 'Lê Quang Huy', 'Phạm Tuấn Anh', 'Hoàng Gia Bảo', 'Vũ Đình Khoa', 'Đặng Hữu Phúc', 'Bùi Thành Long', 'Đỗ Mạnh Hùng', 'Ngô Quốc Việt', 'Dương Văn Nam', 'Lý Hoàng Sơn', 'Trịnh Công Tâm', 'Mai Xuân Trường', 'Phan Đức Thịnh', 'Tạ Minh Khôi'];
    const DEMO_WOMEN = ['Nguyễn Thu Hà', 'Trần Thị Mai', 'Lê Ngọc Ánh', 'Phạm Thanh Hương', 'Hoàng Bích Ngọc', 'Vũ Thảo Linh', 'Đặng Minh Thư', 'Bùi Khánh Vy', 'Đỗ Hồng Nhung', 'Ngô Phương Anh', 'Dương Mỹ Linh', 'Lý Thu Trang'];
    const isDemo = () => Boolean(window.MLP_DEMO);

    // Tên mẫu thêm khi danh sách có sẵn không đủ (VD 8 đội × 7 VĐV)
    const DEMO_SUR = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý'];
    const DEMO_GIVEN_M = ['Văn Hải', 'Quốc Bảo', 'Minh Tuấn', 'Đức Anh', 'Hữu Thắng', 'Thanh Tùng', 'Công Danh', 'Gia Huy', 'Xuân Lộc', 'Trung Kiên', 'Hoàng Long', 'Việt Hà', 'Đình Trọng', 'Mạnh Cường', 'Quang Vinh', 'Tiến Dũng', 'Anh Khoa', 'Bá Phước'];
    const DEMO_GIVEN_F = ['Thu Trang', 'Thị Hoa', 'Ngọc Lan', 'Phương Thảo', 'Minh Châu', 'Hải Yến', 'Kim Oanh', 'Thanh Tâm', 'Bảo Ngọc', 'Thùy Dung', 'Mỹ Linh', 'Hồng Nhung', 'Diệu Linh', 'Quỳnh Anh'];
    const demoName = (female, k) => {
        const base = female ? DEMO_WOMEN : DEMO_MEN;
        if (k < base.length) return base[k];
        const j = k - base.length;
        const given = female ? DEMO_GIVEN_F : DEMO_GIVEN_M;
        let name = '';
        for (let step = 0; step < 40; step++) {
            name = `${DEMO_SUR[(j + step * 5) % DEMO_SUR.length]} ${given[j % given.length]}`;
            if (!DEMO_MEN.includes(name) && !DEMO_WOMEN.includes(name)) break;
        }
        return name;
    };

    // count VĐV; women = số VĐV nữ (mặc định 1/3 như trước)
    function demoAthletes(count, women = null) {
        const clubs = (typeof CLUB_LIST !== 'undefined' && CLUB_LIST.length) ? CLUB_LIST : ['CLB Tam Điệp'];
        const out = [];
        let men = 0;
        let fem = 0;
        const wantF = women === null ? null : Math.max(0, Math.min(count, women));
        for (let i = 0; i < count; i++) {
            const female = wantF === null ? (i % 3 === 2 && fem < DEMO_WOMEN.length)
                : (fem < wantF && (men >= count - wantF || (i * wantF) % count < wantF));
            const name = female ? demoName(true, fem++) : demoName(false, men++);
            out.push({
                id: `DEMO_${i + 1}`, name, gender: female ? 'Nữ' : 'Nam',
                rating: Math.round((2.8 + ((i * 37) % 15) / 10) * 100) / 100,
                club: clubs[i % clubs.length], order: i + 1, teamId: '', pendingApproval: false, demo: true
            });
        }
        return out;
    }

    // Đánh xong một trận với kết quả ngẫu nhiên (đội trình cao hơn thắng nhiều hơn)
    function demoPlay(m, wave) {
        const cfg = getFmt().cfg;
        const pickA = Math.random() < 0.6;
        if (wave) {
            const t = waveTarget();
            const lose = Math.max(0, t - 3 - Math.floor(Math.random() * Math.min(20, t)));
            m.scoreA = pickA ? t : lose; m.scoreB = pickA ? lose : t; m.isLive = false;
            return;
        }
        if (m.stage === 'tie') {
            const p = num(cfg.points) || 11;
            const lo = () => Math.max(0, p - 2 - Math.floor(Math.random() * 6));
            MLP_GAMES.forEach((g, i) => {
                const aWins = i === 3 ? !pickA : pickA;
                m[`${g.key}a`] = aWins ? p : lo(); m[`${g.key}b`] = aWins ? lo() : p;
            });
            recomputeTie(m, cfg);
            return;
        }
        const p = num(cfg.points) || 11;
        const lose = Math.max(0, p - 2 - Math.floor(Math.random() * 7));
        m.scoreA = pickA ? p : lose; m.scoreB = pickA ? lose : p; m.done = true; m.isLive = false;
    }

    const demoPlayable = (m, wave) => !m.bye && (wave ? !waveDone(m) : !m.done) && (m.stage === 'rot' || (m.teamA && m.teamB));

    function demoLive(m, wave) {
        if (!m) return;
        const cfg = getFmt().cfg;
        const t = wave ? waveTarget() : (num(cfg.points) || 11);
        if (m.stage === 'tie') { m.g1a = Math.floor(t * 0.6); m.g1b = Math.floor(t * 0.45); recomputeTie(m, cfg); return; }
        m.scoreA = Math.floor(t * 0.6); m.scoreB = Math.floor(t * 0.45); m.isLive = true;
    }

    // Đánh tiếp cho đến hết (scenario 'final') hoặc tới khi có vòng loại trực tiếp ('ko')
    function demoRun(scenario) {
        const wave = currentFormat === 'mlp_wave';
        for (let step = 0; step < 60; step++) {
            const hasKo = (appState.matches || []).some(m => isKo(m) || ['wb', 'lb', 'gf'].includes(m.stage));
            const mainLeft = (appState.matches || []).filter(m => !isKo(m) && demoPlayable(m, wave));
            if (scenario === 'ko' && hasKo && !mainLeft.length) {
                const koOpen = appState.matches.filter(m => (isKo(m) || ['wb', 'lb', 'gf'].includes(m.stage)) && demoPlayable(m, wave));
                const firstR = Math.min(...koOpen.map(m => num(m.rnd)));
                const cur = koOpen.filter(m => num(m.rnd) === firstR);
                cur.slice(0, Math.floor(cur.length / 2)).forEach(m => demoPlay(m, wave));
                if (!wave) resolveBracket(appState.matches);
                demoLive(cur[Math.floor(cur.length / 2)], wave);
                return;
            }
            const open = (appState.matches || []).filter(m => demoPlayable(m, wave));
            open.forEach(m => demoPlay(m, wave));
            if (!wave && open.length) resolveBracket(appState.matches);
            const f = getFmt();
            if (['swiss', 'king_court'].includes(currentFormat) && f.round < (f.cfg.rounds || 1)) { nextRound(); continue; }
            const changed = autoAdvanceCore();
            if (!open.length && !changed) return;
        }
    }

    // preset 'mlp8x7': MLP cuộn sóng chia bảng · 8 đội × 7 VĐV (4 nam, 3 nữ) · 2 bảng A, B · Nhất, Nhì vào vòng trong
    async function demoStart(preset) {
        if (!isBtcMode()) { showToast('Chỉ BTC mới tạo được dữ liệu mẫu.'); return; }
        const sel = document.getElementById('tdk-demo-scenario');
        const scenario = sel ? sel.value : 'ko';
        const teamsSel = document.getElementById('tdk-demo-size');
        const mlp8x7 = preset === 'mlp8x7';
        const size = mlp8x7 ? 8 : Math.max(4, Math.min(8, parseInt(teamsSel ? teamsSel.value : '6', 10) || 6));
        // Dữ liệu mẫu LƯU LÊN GIẢI như dữ liệu thật (BTC xóa bằng nút "Xóa toàn bộ dữ liệu" để làm lại)
        const hasData = (appState.athletes || []).length > 0 || (appState.matches || []).length > 0;
        if (!(await uiConfirm({
            title: 'Tạo dữ liệu mẫu cho giải này?',
            message: `Trang tạo VĐV, đội, lịch và tỷ số mẫu rồi LƯU LÊN GIẢI: mọi người mở trang đều thấy.${hasData ? `\nDanh sách ${(appState.athletes || []).length} VĐV, đội hình, lịch và tỷ số hiện tại sẽ bị THAY THẾ.` : ''}\nMuốn làm lại từ đầu: bấm "Xóa toàn bộ dữ liệu".`,
            confirmText: 'Tạo & lưu dữ liệu mẫu',
            danger: hasData
        }))) return;
        if (mlp8x7) {
            // Mẫu MLP chia bảng: đặt luôn thể thức của giải
            appState.fmt = { type: 'mlp_wave', cfg: { ...defaultCfg('mlp_wave'), ...((appState.fmt && appState.fmt.type === 'mlp_wave' && appState.fmt.cfg) || {}), groups: 2, advance: 2 }, round: 0, koBuilt: false, queue: [], pinned: true };
            setFormat('mlp_wave');
        }
        const wave = currentFormat === 'mlp_wave' || currentFormat === 'mlp_standard';
        const perTeam = mlp8x7 ? 7 : (currentFormat === 'mlp_standard' ? 6 : 4);
        const count = wave ? size * perTeam : (currentFormat === 'singles' ? size : size * 2);
        appState.athletes = demoAthletes(count, mlp8x7 ? size * 3 : null);
        appState.teams = {};
        appState.matches = [];
        appState.teamsArranged = false;
        appState.rosterLocked = false;
        if (appState.fmt) { appState.fmt.koBuilt = false; appState.fmt.round = 0; appState.fmt.queue = []; delete appState.fmt.ratingSync; if (appState.fmt.cfg) delete appState.fmt.cfg.draw; }
        const tc = document.getElementById('btc-team-count-select');
        if (tc) {
            if (![...tc.options].some(o => o.value === String(size))) tc.add(new Option(`${size} đội`, String(size)));
            tc.value = String(size);
        }
        const ts = document.getElementById('btc-team-size-select');
        if (ts) ts.value = String([...ts.options].some(o => o.value === String(perTeam)) ? perTeam : (ts.options[0] || {}).value || '0');
        if (typeof arrangeTeamsAndScheduleFromRegistered === 'function') await arrangeTeamsAndScheduleFromRegistered();
        refreshFormat();
        if (!(appState.matches || []).length) { showToast('⚠️ Không tạo được lịch mẫu cho thể thức này.'); return; }
        const w = currentFormat === 'mlp_wave';
        if (scenario === 'mid') {
            const main = appState.matches.filter(m => demoPlayable(m, w));
            main.slice(0, Math.ceil(main.length / 2)).forEach(m => demoPlay(m, w));
            if (!w) resolveBracket(appState.matches);
            demoLive(main[Math.ceil(main.length / 2)], w);
        } else {
            demoRun(scenario);
        }
        if (typeof saveState === 'function') saveState();
        if (typeof populateTeamSelects === 'function') populateTeamSelects();
        if (typeof syncDynamicSummaries === 'function') syncDynamicSummaries();
        if (typeof renderTeamsView === 'function') renderTeamsView();
        if (typeof switchPageView === 'function') switchPageView('operations', false);
        if (typeof renderOperationsView === 'function') renderOperationsView();
        renderBtcPanel(true);
        showToast('🧪 Đã tạo và lưu dữ liệu mẫu lên giải.');
    }

    function demoBanner() {
        let bar = document.getElementById('tdk-demo-banner');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'tdk-demo-banner';
            bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:12px;z-index:9999;max-width:calc(100% - 20px);display:flex;align-items:center;gap:10px;padding:10px 12px 10px 16px;border-radius:18px;background:#7C2D12;color:#fff;font-weight:800;font-size:13px;box-shadow:0 10px 30px -8px rgba(0,0,0,.5)';
            bar.innerHTML = '<span>🧪 DỮ LIỆU MẪU · không lưu lên giải</span><button type="button" onclick="location.reload()" style="flex:none;padding:7px 12px;border-radius:12px;background:#FDE047;color:#00282A;font-weight:900">Thoát</button>';
            document.body.appendChild(bar);
        }
    }

    function demoPanelHtml() {
        if (!isBtcMode()) return '';
        const opt = (v, t, s) => `<option value="${v}" ${s ? 'selected' : ''}>${t}</option>`;
        const sel = 'px-3 py-2 rounded-xl border border-td-border bg-white text-xs sm:text-sm font-bold text-td-dark';
        return `<div class="pt-3 mt-1 border-t border-dashed border-td-primary/30 flex flex-wrap items-center gap-2">
            <span class="text-xs font-black uppercase tracking-wider text-[#7C2D12]">🧪 Dữ liệu mẫu</span>
            <select id="tdk-demo-size" class="${sel}">${[4, 6, 8].map(n => opt(n, `${n} đội / cặp`, n === 8)).join('')}</select>
            <select id="tdk-demo-scenario" class="${sel}">${opt('mid', 'Đang giữa vòng tròn')}${opt('ko', 'Đang đấu vòng trong', true)}${opt('final', 'Đã có nhà vô địch')}</select>
            <button type="button" onclick="TDF.demoStart()" class="px-4 py-2 rounded-xl bg-[#7C2D12] hover:bg-[#9A3412] text-white text-xs sm:text-sm font-extrabold">Tạo dữ liệu mẫu</button>
            <button type="button" onclick="TDF.demoStart('mlp8x7')" title="MLP cuộn sóng chia bảng: 8 đội × 7 VĐV (4 nam, 3 nữ), 2 bảng A, B, Nhất & Nhì vào vòng trong" class="px-4 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-[#7C2D12] text-xs sm:text-sm font-extrabold">🗂️ Mẫu 8 đội × 7 VĐV · 2 bảng</button>
            <span class="text-xs text-td-textMuted">Lưu lên giải như dữ liệu thật · làm lại: bấm "Xóa toàn bộ dữ liệu".</span></div>`;
    }

    const pickerValue = () => (currentFormat === 'mlp_wave' && waveGroupCount() >= 2 ? WAVE_GROUPS_KEY : currentFormat);
    const pickerOptions = () => Object.entries(FORMATS).flatMap(([k, v]) => (k === 'mlp_wave' ? [[k, v], [WAVE_GROUPS_KEY, WAVE_GROUPS_INFO]] : [[k, v]]));

    function renderBtcPanel(force) {
        const panel = document.getElementById('btc-format-panel');
        const rulesRow = document.getElementById('btc-mlp-rules-row');
        const arrangeRow = document.getElementById('btc-mlp-arrange-box') || document.getElementById('btc-mlp-arrange-row');
        const title = document.getElementById('btc-panel-title');
        if (!panel) return;
        refreshFormat();
        // BTC đang gõ trong bảng cấu hình: không vẽ lại kẻo mất số đang nhập
        if (!force && panel.dataset.fmt === currentFormat && panel.contains(document.activeElement)
            && document.activeElement.matches('input, select')) return;
        const srcText = { page: 'BTC đã chọn cho giải này', hub: 'theo sự kiện trên Tam Điệp PickleHub', default: 'mặc định, BTC đổi được ở ô bên cạnh' }[formatSource()];
        const picker = eventMode ? `
            <div class="flex flex-wrap items-end gap-3">
                <div class="min-w-[260px] flex-1">
                    <label class="block text-xs font-bold text-td-textMain uppercase mb-1">Thể thức thi đấu của giải</label>
                    <select onchange="TDF.chooseFormat(this.value)" class="${inputCls}">${pickerOptions().map(([k, v]) => `<option value="${k}" ${k === pickerValue() ? 'selected' : ''}>${v.name}</option>`).join('')}</select>
                </div>
                <div class="text-xs text-td-textMuted pb-2">Nguồn: <strong>${srcText}</strong></div>
            </div>
            <div class="text-xs text-td-textMuted">${esc((pickerValue() === WAVE_GROUPS_KEY ? WAVE_GROUPS_INFO : FORMATS[currentFormat]).short)}</div>` : `
            <div class="text-xs text-td-textMuted">Trang này là giải <strong>MLP Tam Điệp Tour 2026</strong> (MLP cuộn sóng). Giải khác: tạo sự kiện trên Tam Điệp PickleHub, chọn thể thức rồi bấm <strong>Điều hành</strong> để mở trang riêng của giải.</div>`;
        if (!isFormatMode()) {
            panel.classList.remove('hidden');
            panel.innerHTML = `<div class="p-4 rounded-2xl bg-teal-50/60 border border-td-primary/25 space-y-2">${picker}${eventMode ? waveKoHtml() : ''}${demoPanelHtml()}</div>`;
            panel.dataset.fmt = currentFormat;
            panel.querySelector('[data-wave-groups]')?.addEventListener('change', (e) => waveSetGroups(e.target.value));
            panel.querySelectorAll('[data-wave-courts]').forEach(el => el.addEventListener('change', () => waveSetCourts(el.dataset.waveCourts, el.value)));
            panel.querySelectorAll('[data-fmt-cfg]').forEach(el => el.addEventListener('change', () => {
                const cfg = getFmt().cfg;
                panel.querySelectorAll('[data-fmt-cfg]').forEach(x => { cfg[x.dataset.fmtCfg] = x.type === 'checkbox' ? x.checked : x.value; });
                saveFmt({ cfg });
                if (typeof saveState === 'function') saveState();
                if (['advance', 'series'].includes(el.dataset.fmtCfg)) { renderBtcPanel(true); if (typeof renderOperationsView === 'function') renderOperationsView(); }
            }));
            rulesRow?.classList.remove('hidden');
            arrangeRow?.classList.remove('hidden');
            if (title) title.textContent = 'Thể Thức MLP Cuộn Sóng · Luật, Xếp Đội & Tạo Lịch';
            return;
        }
        rulesRow?.classList.add('hidden');
        arrangeRow?.classList.toggle('hidden', currentFormat !== 'mlp_standard');
        if (title) title.textContent = `Thể Thức ${FORMATS[currentFormat].name} · Cài Đặt & Tạo Lịch`;
        const { cfg, round, koBuilt } = getFmt();
        const fields = [];
        const isGroupFamily = ['doubles_fixed', 'doubles_balanced', 'singles'].includes(currentFormat);
        if (isGroupFamily) {
            fields.push(field('Cấu trúc giải', selectInput('structure', cfg.structure, STRUCTURES), 'sm:col-span-4'));
            fields.push(field('Số bảng', numInput('groups', cfg.groups, 1, 16), 'sm:col-span-2'));
            fields.push(field('Số đội đi tiếp / bảng', numInput('advance', cfg.advance, 1, 8), 'sm:col-span-2'));
        }
        if (['doubles_fixed', 'doubles_balanced'].includes(currentFormat) || (['king_court', 'swiss', 'double_elim'].includes(currentFormat) && cfg.unit !== 'single')) {
            fields.push(field('Cách ghép cặp', selectInput('pairing', cfg.pairing, PAIRINGS), 'sm:col-span-4'));
        }
        if (['king_court', 'swiss', 'double_elim'].includes(currentFormat)) {
            fields.push(field('Đơn vị thi đấu', selectInput('unit', cfg.unit, { pair: 'Cặp đôi', single: 'Cá nhân (đánh đơn)' }), 'sm:col-span-3'));
        }
        if (['rotating', 'king_court', 'swiss'].includes(currentFormat)) {
            fields.push(field(currentFormat === 'swiss' ? 'Số vòng' : 'Số lượt', numInput('rounds', cfg.rounds, 1, 30), 'sm:col-span-2'));
        }
        fields.push(field(currentFormat === 'mlp_standard' ? 'Điểm mỗi trận nhỏ' : 'Điểm kết thúc trận', numInput('points', cfg.points, 1, 99), 'sm:col-span-2'));
        if (currentFormat === 'mlp_standard') fields.push(field('Điểm Dreambreaker', numInput('dbPoints', cfg.dbPoints || 21, 1, 99), 'sm:col-span-2'));
        fields.push(field('Số sân', numInput('courts', cfg.courts, 1, 30), 'sm:col-span-2'));
        const hasPlayoff = PLAYOFF_FORMATS.includes(currentFormat);
        if (hasPlayoff) fields.push(field('Vòng loại trực tiếp sau vòng đấu chính', selectInput('playoff', String(num(cfg.playoff)), currentFormat === 'rotating' ? PLAYOFF_OPTS_ROT : PLAYOFF_OPTS), 'sm:col-span-4'));
        const checks = [checkInput('winBy2', cfg.winBy2, 'Thắng cách 2 điểm')];
        if (isGroupFamily || (hasPlayoff && num(cfg.playoff) >= 4)) checks.push(checkInput('thirdPlace', cfg.thirdPlace, 'Có trận tranh hạng 3'));

        const groupMs = (appState.matches || []).filter(m => m.stage === 'group');
        const groupDone = groupMs.length > 0 && groupMs.every(m => m.done);
        const extra = [];
        if (isGroupFamily && cfg.structure === 'group_ko' && groupMs.length) {
            extra.push(koBuilt
                ? `<button type="button" onclick="TDF.buildKoFromGroups()" ${groupDone ? '' : 'disabled'} class="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs sm:text-sm font-extrabold">🔄 Tạo lại vòng loại trực tiếp</button>`
                : `<span class="text-xs text-td-textMuted">⚡ Vòng loại trực tiếp tự tạo khi vòng bảng đánh xong.</span>`);
        }
        if (hasPlayoff && num(cfg.playoff) && (appState.matches || []).length) {
            const ready = mainStageDone();
            extra.push(koBuilt
                ? `<button type="button" onclick="TDF.buildPlayoff()" ${ready ? '' : 'disabled'} class="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 text-xs sm:text-sm font-extrabold">🔄 Tạo lại vòng loại trực tiếp</button>`
                : `<span class="text-xs text-td-textMuted">⚡ Vòng loại trực tiếp tự tạo khi vòng đấu chính đánh xong.</span>`);
        }
        if (['swiss', 'king_court'].includes(currentFormat) && round > 0 && round < (cfg.rounds || 1)) {
            extra.push(`<button type="button" onclick="TDF.nextRound()" class="px-4 py-2.5 rounded-2xl bg-amber-500 text-white text-xs sm:text-sm font-extrabold">▶ Tạo lượt ${round + 1} / ${cfg.rounds}</button>`);
        }
        const arrangeBtn = currentFormat === 'mlp_standard'
            ? `<p class="text-xs text-td-textMuted">Chọn số đội, số VĐV / đội ở hàng bên dưới rồi bấm <strong>⚡ Xếp đội & Tạo lịch thi đấu</strong>. Mỗi lượt gặp nhau gồm 4 trận nhỏ, hòa 2-2 đánh Dreambreaker.</p>`
            : `<button type="button" onclick="TDF.arrange()" class="px-5 py-2.5 rounded-2xl btn-td-primary text-xs sm:text-sm font-extrabold shadow-md">⚡ ${currentFormat === 'rotating' ? 'Tạo lịch xoay cặp' : 'Xếp cặp & Tạo lịch thi đấu'}</button>`;

        panel.classList.remove('hidden');
        panel.innerHTML = `
            <div class="p-4 rounded-2xl bg-teal-50/60 border border-td-primary/25 space-y-3">
                ${picker}
                <div class="grid sm:grid-cols-12 gap-3 items-end">${fields.join('')}</div>
                <div class="flex flex-wrap items-center gap-4">${checks.join('')}</div>
                <div class="flex flex-wrap items-center gap-2 pt-1">${arrangeBtn}${extra.join('')}</div>
                ${demoPanelHtml()}
            </div>`;
        panel.dataset.fmt = currentFormat;
        // Mọi ô cấu hình: đổi là lưu ngay (và đồng bộ), để lần vẽ lại sau không trả về mặc định
        panel.querySelectorAll('[data-fmt-cfg]').forEach(el => el.addEventListener('change', () => {
            saveFmt({ cfg: readCfgFromPanel() });
            if (typeof saveState === 'function') saveState();
            if (['unit', 'structure', 'playoff'].includes(el.dataset.fmtCfg)) renderBtcPanel(true);
        }));
    }

    // ---------------------------------------------------------------- giao diện: điều hành
    function stdTable(rows, opts = {}) {
        const adv = opts.advance || 0;
        const showGames = currentFormat === 'mlp_standard';
        return `<div class="overflow-x-auto"><table class="w-full text-left border-collapse text-xs sm:text-sm">
            <thead><tr class="bg-slate-50 text-slate-500 text-xs font-bold uppercase tracking-wider border-b border-td-border">
                <th class="py-3 pl-4 pr-2">Hạng</th><th class="py-3 px-2">${opts.who || 'Đội / cặp'}</th>
                <th class="py-3 px-2 text-center">Trình</th><th class="py-3 px-2 text-center">Trận</th>
                ${showGames ? '<th class="py-3 px-2 text-center">Trận nhỏ</th>' : ''}
                <th class="py-3 px-2 text-center">Hiệu số</th>
                <th class="py-3 pl-2 pr-4 text-right">Điểm</th>
            </tr></thead>
            <tbody>${rows.map(r => `<tr class="border-b border-slate-100 last:border-none ${adv && r.rank <= adv ? 'bg-emerald-50/70' : ''}">
                <td class="py-3 pl-4 pr-2 font-mono font-black ${r.rank === 1 ? 'text-[#B45309]' : 'text-slate-600'}">${r.rank === 1 ? '🥇' : '#'}${r.rank}</td>
                <td class="py-3 px-2 font-extrabold text-td-dark">${esc(r.name)}${opts.courtOf && opts.courtOf[r.id] ? ` <span class="text-xs text-td-orange font-bold">· Sân ${opts.courtOf[r.id]}</span>` : ''}</td>
                <td class="py-3 px-2 text-center font-mono text-slate-600">${Number(r.rating || 0).toFixed(2)}</td>
                <td class="py-3 px-2 text-center font-mono">${r.played}</td>
                ${showGames ? `<td class="py-3 px-2 text-center font-mono">${r.gw}-${r.gl}</td>` : ''}
                <td class="py-3 px-2 text-center font-mono font-bold ${r.diff > 0 ? 'text-emerald-700' : (r.diff < 0 ? 'text-rose-600' : 'text-slate-600')}">${r.diff > 0 ? '+' : ''}${r.diff}</td>
                <td class="py-3 pl-2 pr-4 text-right font-mono font-black text-td-dark text-sm sm:text-base">${r.won}</td>
            </tr>`).join('') || `<tr><td colspan="7" class="py-6 text-center text-td-textMuted">Chưa có dữ liệu.</td></tr>`}</tbody>
        </table></div>`;
    }

    function card(title, inner, note = '') {
        return `<div class="bg-td-card rounded-3xl border border-td-border shadow-sm overflow-hidden">
            <div class="px-4 sm:px-6 py-3.5 bg-gradient-to-r from-[#004A4D] to-[#00686B] text-white flex flex-wrap items-center justify-between gap-2">
                <h3 class="font-display font-extrabold text-sm sm:text-base">${title}</h3>
                ${note ? `<span class="text-xs text-amber-200 font-semibold">${note}</span>` : ''}
            </div>${inner}</div>`;
    }

    function bracketHtml(list, title) {
        if (!list.length) return '';
        const rounds = [...new Set(list.map(m => m.rnd))].sort((a, b) => a - b);
        const box = (m) => {
            const w = winnerOf(m);
            const row = (side) => {
                const id = side === 'A' ? m.teamA : m.teamB;
                const sc = side === 'A' ? m.scoreA : m.scoreB;
                return `<div class="flex justify-between gap-2 px-2.5 py-1.5 ${w && w === id ? 'bg-emerald-50 font-extrabold text-emerald-900' : ''}">
                    <span class="truncate">${id ? esc(entryName(id)) : (m.bye ? '<span class="text-slate-300">—</span>' : '<span class="text-slate-400 italic">Chờ</span>')}</span>
                    <span class="font-mono">${m.bye || (!m.done && !m.isLive) ? '' : num(sc)}</span></div>`;
            };
            return `<div class="bg-white rounded-xl border ${m.isLive && !m.done ? 'border-rose-400' : 'border-slate-200'} text-xs sm:text-sm overflow-hidden ${m.bye ? 'opacity-60' : ''}">
                <div class="px-2.5 pt-1 text-[10px] font-bold text-slate-400">${esc(m.id)}</div>${row('A')}<div class="border-t border-slate-100"></div>${row('B')}</div>`;
        };
        return card(title, `<div class="overflow-x-auto p-4"><div class="flex gap-4">${rounds.map(r => {
            const ms = list.filter(m => m.rnd === r).sort((a, b) => num(a.slot) - num(b.slot));
            return `<div class="min-w-[210px] flex flex-col"><div class="text-xs font-black uppercase tracking-wider text-td-dark mb-2">${esc(ms[0].round)}</div>
                <div class="flex flex-col justify-around flex-1 gap-3">${ms.map(box).join('')}</div></div>`;
        }).join('')}</div></div>`);
    }

    // ---------------------------------------------------------------- giao diện: NHÁNH ĐẤU VÒNG TRONG (khung nổi bật)
    // Một khung chung cho mọi thể thức có loại trực tiếp (kể cả MLP cuộn sóng):
    // thanh tiến trình các vòng, nút tạo nhánh, sơ đồ nhánh có đường nối, ô Vô địch, trận tranh hạng 3.
    function ensureKoStyles() {
        if (document.getElementById('tdk-style')) return;
        const s = document.createElement('style');
        s.id = 'tdk-style';
        s.textContent = `
.tdk-wrap{position:relative;border-radius:1.75rem;overflow:hidden;color:#fff;background:radial-gradient(120% 140% at 100% 0%,rgba(253,224,71,.18) 0%,rgba(253,224,71,0) 45%),linear-gradient(140deg,#00282A 0%,#004A4D 55%,#00686B 100%);box-shadow:0 18px 40px -18px rgba(0,40,42,.65);border:2px solid rgba(253,224,71,.55)}
.tdk-head{padding:1.1rem 1.25rem .9rem;display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;justify-content:space-between}
.tdk-kicker{font-size:.68rem;letter-spacing:.18em;font-weight:900;text-transform:uppercase;color:#FDE047}
.tdk-title{font-family:inherit;font-weight:900;font-size:1.25rem;line-height:1.2}
@media(min-width:640px){.tdk-title{font-size:1.5rem}.tdk-head{padding:1.35rem 1.75rem 1rem}}
.tdk-pill{display:inline-flex;align-items:center;gap:.4rem;padding:.4rem .8rem;border-radius:999px;font-size:.75rem;font-weight:800;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);white-space:nowrap}
.tdk-pill.gold{background:#FDE047;color:#00282A;border-color:#FDE047}
.tdk-pill.live{background:#E11D48;border-color:#FB7185}
.tdk-dot{width:.5rem;height:.5rem;border-radius:999px;background:currentColor;animation:tdkPulse 1.2s infinite}
@keyframes tdkPulse{0%,100%{opacity:1}50%{opacity:.25}}
.tdk-steps{display:flex;gap:.4rem;overflow-x:auto;padding:0 1.25rem .9rem;scrollbar-width:none}
@media(min-width:640px){.tdk-steps{padding:0 1.75rem 1rem}}
.tdk-step{flex:1 0 auto;min-width:96px;padding:.5rem .7rem;border-radius:1rem;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14)}
.tdk-step b{display:block;font-size:.78rem;font-weight:900}
.tdk-step span{display:block;font-size:.68rem;opacity:.75;font-weight:600}
.tdk-step.done{background:rgba(16,185,129,.18);border-color:rgba(52,211,153,.5)}
.tdk-step.cur{background:#FDE047;color:#00282A;border-color:#FDE047;box-shadow:0 0 0 3px rgba(253,224,71,.25)}
.tdk-step.cur span{opacity:.85}
.tdk-bar{height:.45rem;border-radius:999px;background:rgba(255,255,255,.15);overflow:hidden}
.tdk-bar>i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#34D399,#FDE047)}
.tdk-cta{display:flex;flex-wrap:wrap;align-items:center;gap:.75rem;margin:0 1.25rem 1rem;padding:.85rem 1rem;border-radius:1.25rem;background:rgba(253,224,71,.14);border:1px dashed rgba(253,224,71,.7)}
@media(min-width:640px){.tdk-cta{margin:0 1.75rem 1rem}}
.tdk-btn{display:inline-flex;align-items:center;gap:.5rem;padding:.8rem 1.3rem;border-radius:1rem;background:#FDE047;color:#00282A;font-weight:900;font-size:.9rem;box-shadow:0 8px 20px -8px rgba(253,224,71,.9);animation:tdkGlow 1.6s infinite}
.tdk-btn:hover{background:#FACC15}
@keyframes tdkGlow{0%,100%{box-shadow:0 0 0 0 rgba(253,224,71,.7)}50%{box-shadow:0 0 0 8px rgba(253,224,71,0)}}
.tdk-board{background:rgba(255,255,255,.96);color:#0f172a;border-radius:1.4rem 1.4rem 0 0;padding:1rem .75rem 1.1rem;overflow-x:auto}
@media(min-width:640px){.tdk-board{padding:1.25rem 1.5rem 1.4rem}}
.tdk-tree{display:flex;gap:36px;width:max-content;margin:0 auto;align-items:stretch}
.tdk-col{display:flex;flex-direction:column;width:200px}
@media(min-width:640px){.tdk-col{width:224px}}
.tdk-col.champ{width:170px}
.tdk-colhead{font-size:.7rem;font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:#00686B;text-align:center;padding:.3rem .5rem;margin-bottom:.4rem;border-radius:.7rem;background:#E6F4F4}
.tdk-colhead.cur{background:#FDE047;color:#00282A}
.tdk-colhead.done{background:#D1FAE5;color:#065F46}
.tdk-cells{flex:1;display:flex;flex-direction:column;justify-content:space-around}
.tdk-cell{position:relative;flex:1;display:flex;align-items:center;padding:7px 0}
.tdk-cell.out::after{content:'';position:absolute;left:100%;top:50%;width:18px;border-top:2px solid #99C9CA}
.tdk-cell.top::before,.tdk-cell.bot::before{content:'';position:absolute;left:calc(100% + 18px);border-left:2px solid #99C9CA}
.tdk-cell.top::before{top:50%;height:50%}
.tdk-cell.bot::before{top:0;height:50%}
.tdk-cell.won::after,.tdk-cell.won::before{border-color:#F59E0B}
.tdk-cell .tdk-in{position:absolute;right:100%;top:50%;width:18px;border-top:2px solid #99C9CA}
.tdk-cell.fed .tdk-in{border-color:#F59E0B}
.tdk-m{width:100%;background:#fff;border:1.5px solid #CFE3E3;border-radius:.9rem;overflow:hidden;box-shadow:0 4px 12px -8px rgba(0,40,42,.45)}
.tdk-m.live{border-color:#F43F5E;box-shadow:0 0 0 3px rgba(244,63,94,.18)}
.tdk-m.done{border-color:#A7D3D4}
.tdk-m.proj{border-style:dashed;background:#F8FAFC}
.tdk-m.bye{opacity:.55}
.tdk-m.tap{cursor:pointer;transition:transform .12s,box-shadow .12s}
.tdk-m.tap:hover{transform:translateY(-1px);box-shadow:0 8px 18px -8px rgba(0,104,107,.55);border-color:#00979C}
.tdk-m.tap:active{transform:scale(.98)}
.tdk-tap{padding:.35rem .6rem;font-size:.7rem;font-weight:800;color:#00686B;background:#E6F4F4;border-top:1px solid #D5EAEA;text-align:center}
.tdk-flash{animation:tdkFlash 1.6s ease-out 1}
@keyframes tdkFlash{0%,40%{box-shadow:0 0 0 6px rgba(253,224,71,.95)}100%{box-shadow:0 0 0 0 rgba(253,224,71,0)}}
.tdk-mh{display:flex;justify-content:space-between;align-items:center;gap:.4rem;padding:.3rem .6rem;font-size:.64rem;font-weight:800;color:#64748B;background:#F1F7F7;border-bottom:1px solid #E2EEEE}
.tdk-mh .lv{color:#E11D48;display:inline-flex;align-items:center;gap:.25rem}
.tdk-mh .ok{color:#047857}
.tdk-r{display:flex;align-items:center;gap:.45rem;padding:.42rem .6rem;font-size:.8rem;font-weight:700}
.tdk-r+.tdk-r{border-top:1px solid #EEF4F4}
.tdk-r .sd{flex:none;min-width:1.35rem;height:1.35rem;padding:0 .25rem;border-radius:.45rem;background:#E6F4F4;color:#00686B;font-size:.66rem;font-weight:900;display:inline-flex;align-items:center;justify-content:center}
.tdk-r .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tdk-r .sc{flex:none;min-width:1.9rem;text-align:center;font-family:ui-monospace,monospace;font-weight:900;padding:.1rem .35rem;border-radius:.45rem;background:#F1F5F9;color:#334155}
.tdk-r.w{background:linear-gradient(90deg,#FEF9C3,#fff);color:#00282A;font-weight:900;box-shadow:inset 3px 0 0 #F59E0B}
.tdk-r.w .sc{background:#00686B;color:#fff}
.tdk-r.w .sd{background:#FDE047;color:#00282A}
.tdk-r.l{color:#94A3B8}
.tdk-r.l .nm{text-decoration:line-through;text-decoration-color:rgba(148,163,184,.6)}
.tdk-r .wait{color:#94A3B8;font-style:italic;font-weight:600}
.tdk-avs{display:flex;flex:none}
.tdk-av{width:28px;height:28px;border-radius:999px;object-fit:cover;border:2px solid #fff;background:#E6F4F4;box-shadow:0 1px 3px rgba(0,0,0,.15);flex:none}
.tdk-avs .tdk-av+.tdk-av{margin-left:-10px}
.tdk-names{display:flex;flex-direction:column;line-height:1.25;gap:1px}
.tdk-names>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tdk-stack{display:flex;align-items:center;margin-top:3px}
.tdk-av.sm{width:20px;height:20px;border-width:1.5px}
.tdk-stack .tdk-av+.tdk-av{margin-left:-6px}
.tdk-stack .more{margin-left:4px;font-size:.66rem;font-weight:800;color:#64748B}
.tdk-names>.tdk-chips{display:flex;flex-wrap:wrap;gap:3px 7px;margin-top:4px;white-space:normal;overflow:visible}
.tdk-chip{display:inline-flex;align-items:center;gap:3px;font-size:.7rem;font-weight:700;color:#475569;white-space:nowrap}
.tdk-chip .tdk-av.sm{width:18px;height:18px}
.tdk-r.w .tdk-chip{color:#00282A}
.tdk-r.l .tdk-chip{text-decoration:line-through;text-decoration-color:rgba(148,163,184,.6)}
.tdk-pod{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem;align-items:end;padding:0 1rem 1.1rem}
@media(min-width:640px){.tdk-pod{padding:0 1.75rem 1.4rem;gap:1rem}}
.tdk-step-p{border-radius:1.1rem 1.1rem .6rem .6rem;padding:.8rem .5rem;text-align:center;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2)}
.tdk-step-p.p1{background:linear-gradient(160deg,#FDE047,#FBBF24);color:#00282A;border-color:#FDE047;padding-top:1.3rem;padding-bottom:1.3rem}
.tdk-step-p .md{font-size:1.8rem;line-height:1}
.tdk-step-p .tn{font-weight:900;font-size:.9rem;margin-top:.3rem;word-break:break-word}
.tdk-step-p .pt{font-size:.7rem;font-weight:700;opacity:.8}
.tdk-step-p .avs{display:flex;justify-content:center;flex-wrap:wrap;margin-top:.4rem}
.tdk-step-p .avs .tdk-av{width:22px;height:22px;margin:0 -3px}
.tdk-r.l .tdk-av{filter:grayscale(1);opacity:.6}
.tdk-r.l .tdk-names>span{text-decoration:line-through;text-decoration-color:rgba(148,163,184,.6)}
.tdk-trophy{width:100%;text-align:center;padding:1rem .6rem;border-radius:1.1rem;border:2px dashed #E2C84B;background:#FFFBEB;color:#92400E}
.tdk-trophy .ic{font-size:2rem;line-height:1}
.tdk-trophy .lb{font-size:.66rem;font-weight:900;letter-spacing:.16em;text-transform:uppercase;margin-top:.25rem}
.tdk-trophy .nm{font-weight:900;font-size:.95rem;margin-top:.2rem;color:#00282A;word-break:break-word}
.tdk-trophy.win{border-style:solid;border-color:#F59E0B;background:linear-gradient(160deg,#FDE047,#FBBF24);color:#00282A;box-shadow:0 10px 24px -10px rgba(245,158,11,.9)}
.tdk-foot{display:flex;flex-wrap:wrap;gap:.75rem 1.5rem;align-items:flex-start;justify-content:space-between;background:rgba(255,255,255,.96);color:#475569;padding:0 1rem 1.1rem;font-size:.74rem;font-weight:600}
@media(min-width:640px){.tdk-foot{padding:0 1.5rem 1.3rem}}
.tdk-third{width:224px;max-width:100%}
.tdk-third .cap{font-size:.7rem;font-weight:900;letter-spacing:.12em;text-transform:uppercase;color:#B45309;margin-bottom:.35rem}
.tdk-champ-banner{margin:0 1.25rem 1rem;padding:.9rem 1rem;border-radius:1.25rem;background:linear-gradient(120deg,#FDE047,#FBBF24);color:#00282A;display:flex;align-items:center;gap:.8rem;font-weight:900}
@media(min-width:640px){.tdk-champ-banner{margin:0 1.75rem 1rem}}
.tdk-champ-banner .ic{font-size:2rem}
.tdk-champ-banner small{display:block;font-size:.68rem;letter-spacing:.16em;text-transform:uppercase;opacity:.75}
.tdk-champ-banner strong{display:block;font-size:1.15rem}
@media(max-width:639px){
.tdk-steps{flex-wrap:wrap;overflow:visible}
.tdk-step{flex:1 1 calc(33.33% - .4rem);min-width:0}
.tdk-board{overflow:visible;padding:.9rem .75rem 1rem}
.tdk-tree{flex-direction:column;gap:16px;width:100%}
.tdk-col,.tdk-col.champ{width:100%}
.tdk-colhead{text-align:left;padding:.45rem .75rem;font-size:.72rem}
.tdk-cells{gap:8px}
.tdk-cell{padding:0}
.tdk-cell::after,.tdk-cell::before,.tdk-cell .tdk-in{display:none}
.tdk-r{font-size:.86rem;padding:.55rem .7rem}
.tdk-trophy{display:grid;grid-template-columns:auto 1fr;column-gap:.8rem;align-items:center;text-align:left;padding:.8rem 1rem}
.tdk-trophy .ic{font-size:1.7rem;grid-row:span 2}
.tdk-trophy .lb{margin-top:0}
.tdk-third{width:100%}
}
`;
        document.head.appendChild(s);
    }

    // Ảnh VĐV (dùng hàm của trang: ảnh tải lên, ảnh từ Hub, hoặc chữ cái đầu)
    function avatarImg(a, cls) {
        const src = typeof getAthleteAvatarSrc === 'function' ? getAthleteAvatarSrc(a) : '';
        const hub = typeof hubAvatarAttr === 'function' ? hubAvatarAttr(a) : '';
        return src ? `<img src="${esc(src)}" ${hub} alt="" loading="lazy" class="${cls}">` : '';
    }

    // VĐV của một đội / cặp (sắp theo thứ tự trong đội)
    function sideMembers(id) {
        if (!id) return [];
        return (appState.athletes || []).filter(a => a && a.teamId === id && !a.pendingApproval).sort((a, b) => num(a.order) - num(b.order));
    }

    // Tên gọn cho chip VĐV: 2 chữ cuối (VD "Nguyễn Văn An" → "Văn An")
    const shortName = (n) => { const w = String(n || '').trim().split(/\s+/); return w.length > 2 ? w.slice(-2).join(' ') : w.join(' '); };

    // MLP cuộn sóng chỉ vòng tròn tính điểm: đánh xong mọi trận → bục trao giải theo bảng xếp hạng
    function wavePodiumHtml() {
        ensureKoStyles();
        const st = waveKoState();
        if (!st.main.length || !st.mainDone) return '';
        const rows = typeof computeStandings === 'function' ? computeStandings() : [];
        if (rows.length < 2) return '';
        const top = rows.slice(0, 3);
        const card = (r, i) => {
            if (!r) return '<div></div>';
            const mem = sideMembers(r.teamId);
            return `<div class="tdk-step-p p${i + 1}"><div class="md">${['🥇', '🥈', '🥉'][i]}</div><div class="tn">${esc(r.name)}</div><div class="pt">${num(r.points)} điểm · HS ${num(r.pf) - num(r.pa) > 0 ? '+' : ''}${num(r.pf) - num(r.pa)}</div>${mem.length ? `<div class="avs">${mem.slice(0, 6).map(a => avatarImg(a, 'tdk-av')).join('')}</div>` : ''}</div>`;
        };
        return `<section class="tdk-wrap" aria-label="Kết quả chung cuộc">
            <div class="tdk-head"><div><div class="tdk-kicker">📊 Vòng tròn tính điểm · Chung cuộc</div><div class="tdk-title">🏆 Vô địch: ${esc(top[0].name)}</div></div><span class="tdk-pill gold">Đã đánh xong ${st.main.length} trận</span></div>
            <div class="tdk-pod">${card(top[1], 1)}${card(top[0], 0)}${card(top[2], 2)}</div>
        </section>`;
    }

    const koRoundName = (m) => String((m && m.round) || '').split(' · ')[0];

    // opts: { list (trận nhánh chính, không gồm tranh hạng 3), third, isDone(m), winOf(m), name(id),
    //         mainLabel, mainTotal, mainDone, playoff (số đội vào vòng trong), projected (id dự kiến, theo thứ hạng),
    //         seeded (vòng 1 xếp theo hạt giống chuẩn), floorSize (MLP cuộn sóng: lấy 2^k đội, không có miễn đấu),
    //         cta (html nút), auto (true nếu tự tạo), champion }
    function koBoardHtml(opts) {
        ensureKoStyles();
        const isDone = opts.isDone;
        const winOf = opts.winOf;
        const nm = (id) => esc(opts.name(id) || id);
        let list = (opts.list || []).slice();
        const built = list.length > 0;
        // Vòng trong chưa tạo: vẽ nhánh dự kiến từ bảng xếp hạng hiện tại
        if (!built) {
            const want = Math.max(2, num(opts.playoff) || 0);
            const ids = (opts.projected || []).slice(0, want);
            const cnt = Math.max(ids.length, want);
            const size = opts.floorSize ? 2 ** Math.floor(Math.log2(cnt)) : pow2(cnt);
            const order = seedOrder(size);
            for (let i = 0; i < size / 2; i++) {
                list.push({ id: '', rnd: 1, slot: i + 1, round: koLabel(size), _proj: true, teamA: ids[order[i * 2] - 1] || '', teamB: ids[order[i * 2 + 1] - 1] || '', _sa: order[i * 2], _sb: order[i * 2 + 1] });
            }
        }
        // Vẽ đủ các vòng sau (ô "Chờ") để thấy cả đường tới chung kết
        const rnds = [...new Set(list.map(m => num(m.rnd)))].sort((a, b) => a - b);
        let lastR = rnds[rnds.length - 1];
        let lastCount = list.filter(m => num(m.rnd) === lastR).length;
        while (lastCount > 1) {
            lastR += 1;
            lastCount = Math.ceil(lastCount / 2);
            for (let i = 0; i < lastCount; i++) list.push({ id: '', rnd: lastR, slot: i + 1, round: koLabel(lastCount * 2), _ghost: true, teamA: '', teamB: '' });
            rnds.push(lastR);
        }
        const cols = rnds.map(r => list.filter(m => num(m.rnd) === r).sort((a, b) => num(a.slot) - num(b.slot)));
        const firstCol = cols[0] || [];
        const seedOf = {};
        if (opts.seeded || !built) {
            const order = seedOrder(firstCol.length * 2);
            firstCol.forEach((m, i) => {
                if (m.teamA) seedOf[m.teamA] = m._sa || order[i * 2];
                if (m.teamB) seedOf[m.teamB] = m._sb || order[i * 2 + 1];
            });
        }
        const real = (m) => !m._proj && !m._ghost;
        const colState = cols.map(c => {
            const rs = c.filter(real).filter(m => !m.bye);
            if (!rs.length) return 'todo';
            return rs.every(isDone) ? 'done' : 'cur';
        });
        // Vòng đang đấu = vòng đầu tiên chưa xong
        let curIdx = colState.findIndex(s => s !== 'done');
        if (!built) curIdx = -1;
        const champion = opts.champion || null;
        const live = list.some(m => real(m) && m.isLive && !isDone(m));

        const box = (m, col, waitText) => {
            const proj = m._proj || m._ghost;
            const done = real(m) && (m.bye || isDone(m));
            const w = real(m) && !m.bye ? winOf(m) : (m.bye ? (m.teamA || m.teamB) : null);
            const isLive = real(m) && m.isLive && !done;
            const showScore = real(m) && !m.bye && (done || isLive || num(m.scoreA) || num(m.scoreB));
            const row = (side) => {
                const id = side === 'A' ? m.teamA : m.teamB;
                const sc = side === 'A' ? m.scoreA : m.scoreB;
                const cls = w ? (w === id ? 'w' : (id ? 'l' : '')) : '';
                const sd = id && seedOf[id] && col === 0 ? `<span class="sd">${seedOf[id]}</span>` : (col === 0 && side === 'A' && m._sa && !id ? `<span class="sd">${m._sa}</span>` : (col === 0 && side === 'B' && m._sb && !id ? `<span class="sd">${m._sb}</span>` : ''));
                let label;
                const mem = id && !opts.teamMode ? sideMembers(id) : [];
                if (id && mem.length && mem.length <= 2) {
                    // Cặp đôi / đơn: ảnh + tên từng VĐV
                    return `<div class="tdk-r ${cls}">${sd}<span class="tdk-avs">${mem.map(a => avatarImg(a, 'tdk-av')).join('')}</span><span class="nm tdk-names" title="${nm(id)}">${mem.map(a => `<span>${esc(a.name)}</span>`).join('')}</span>${showScore ? `<span class="sc">${num(sc)}</span>` : ''}</div>`;
                }
                if (id && opts.teamMode) {
                    // Đồng đội MLP: tên đội + dãy ảnh nhỏ các VĐV (tên đầy đủ xem ở thẻ trận)
                    const tm = sideMembers(id);
                    const stack = tm.length ? `<span class="tdk-chips">${tm.map(a => `<span class="tdk-chip">${avatarImg(a, 'tdk-av sm')}<span>${esc(shortName(a.name))}</span></span>`).join('')}</span>` : '';
                    return `<div class="tdk-r ${cls}">${sd}<span class="nm tdk-names" title="${esc(tm.map(a => a.name).join(', '))}"><span>${nm(id)}</span>${stack}</span>${showScore ? `<span class="sc">${num(sc)}</span>` : ''}</div>`;
                }
                if (id) label = nm(id);
                else if (m.bye) label = '<span class="wait">Miễn đấu</span>';
                else if (m._proj) label = `<span class="wait">Hạt giống #${side === 'A' ? m._sa : m._sb}</span>`;
                else label = `<span class="wait">${waitText || 'Chờ đội thắng'}</span>`;
                return `<div class="tdk-r ${cls}">${sd}<span class="nm" title="${id ? nm(id) : ''}">${label}</span>${showScore ? `<span class="sc">${num(sc)}</span>` : ''}</div>`;
            };
            const court = m.court ? `Sân ${esc(m.court)}` : esc(String(m.round || '').split(' · ').slice(1).join(' · '));
            const status = isLive ? '<span class="lv"><span class="tdk-dot"></span>LIVE</span>'
                : (done ? '<span class="ok">✓ Xong</span>' : (proj ? (m._proj ? 'Dự kiến' : 'Chờ') : ((m.teamA && m.teamB) ? 'Sẵn sàng' : 'Chờ')));
            const head = `<div class="tdk-mh"><span>${m.id ? esc(m.id) : ''}${m.id && court ? ' · ' : ''}${court}</span>${status}</div>`;
            // Trọng tài / BTC bấm vào trận trên nhánh → nhảy tới thẻ nhập điểm của trận đó
            const tap = real(m) && !m.bye && m.teamA && m.teamB && typeof canScoreMatches === 'function' && canScoreMatches();
            const hint = tap ? `<div class="tdk-tap">${done ? '✎ Sửa tỷ số' : '✎ Bấm để nhập điểm'}</div>` : '';
            return `<div class="tdk-m ${isLive ? 'live' : ''} ${done ? 'done' : ''} ${proj ? 'proj' : ''} ${m.bye ? 'bye' : ''} ${tap ? 'tap' : ''}" ${tap ? `role="button" tabindex="0" onclick="TDF.focusMatch('${esc(m.id)}')"` : ''}>${head}${row('A')}${row('B')}${hint}</div>`;
        };

        const colsHtml = cols.map((c, ci) => {
            const head = koRoundName(c.find(real) || c[0]) || koLabel(c.length * 2);
            const hcls = ci === curIdx ? 'cur' : (colState[ci] === 'done' && built ? 'done' : '');
            const cells = c.map((m, i) => {
                const pair = c.length > 1 ? (i % 2 === 0 ? 'top' : 'bot') : '';
                const won = real(m) && (m.bye || isDone(m)) ? 'won' : '';
                const prev = ci > 0 ? cols[ci - 1] : null;
                const fed = prev && [prev[i * 2], prev[i * 2 + 1]].some(p => p && real(p) && (p.bye || isDone(p))) ? 'fed' : '';
                return `<div class="tdk-cell out ${pair} ${won} ${fed}">${ci > 0 ? '<span class="tdk-in"></span>' : ''}${box(m, ci)}</div>`;
            }).join('');
            return `<div class="tdk-col"><div class="tdk-colhead ${hcls}">${esc(head)}</div><div class="tdk-cells">${cells}</div></div>`;
        }).join('');
        const finalCol = cols[cols.length - 1] || [];
        const finalDone = finalCol.length === 1 && real(finalCol[0]) && isDone(finalCol[0]);
        const trophy = `<div class="tdk-col champ"><div class="tdk-colhead ${champion ? 'cur' : ''}">Vô địch</div><div class="tdk-cells"><div class="tdk-cell ${finalDone ? 'fed' : ''}"><span class="tdk-in"></span>
            <div class="tdk-trophy ${champion ? 'win' : ''}"><div class="ic">🏆</div><div class="lb">Nhà vô địch</div><div class="nm">${champion ? nm(champion) : '<span style="opacity:.6">Chờ chung kết</span>'}</div></div></div></div></div>`;

        // Thanh tiến trình
        const steps = [];
        const mainAll = num(opts.mainTotal);
        const mainOk = num(opts.mainDone);
        const mainFinished = mainAll > 0 && mainOk >= mainAll;
        steps.push(`<div class="tdk-step ${mainFinished ? 'done' : 'cur'}"><b>${mainFinished ? '✓ ' : ''}${esc(opts.mainLabel || 'Vòng đấu chính')}</b><span>${mainOk}/${mainAll} trận</span></div>`);
        cols.forEach((c, ci) => {
            const rs = c.filter(real).filter(m => !m.bye);
            const st = !built ? 'todo' : (colState[ci] === 'done' ? 'done' : (ci === curIdx ? 'cur' : 'todo'));
            const head = koRoundName(c.find(real) || c[0]) || koLabel(c.length * 2);
            steps.push(`<div class="tdk-step ${st === 'todo' ? '' : st}"><b>${st === 'done' ? '✓ ' : ''}${esc(head)}</b><span>${rs.length ? `${rs.filter(isDone).length}/${rs.length} trận` : `${c.length} trận`}</span></div>`);
        });
        steps.push(`<div class="tdk-step ${champion ? 'cur' : ''}"><b>🏆 Vô địch</b><span>${champion ? nm(champion) : 'Chưa có'}</span></div>`);

        let pill;
        if (champion) pill = `<span class="tdk-pill gold">🏆 Đã có nhà vô địch</span>`;
        else if (live) pill = `<span class="tdk-pill live"><span class="tdk-dot"></span>Đang đấu: ${esc(koRoundName((cols[curIdx] || []).find(real)) || '')}</span>`;
        else if (built) pill = `<span class="tdk-pill gold">▶ ${esc(koRoundName((cols[curIdx] || []).find(real)) || 'Vòng trong')}</span>`;
        else if (mainFinished) pill = `<span class="tdk-pill gold">✅ Sẵn sàng tạo nhánh</span>`;
        else pill = `<span class="tdk-pill">⏳ Còn ${Math.max(0, mainAll - mainOk)} trận ${esc((opts.mainLabel || 'vòng đấu chính').toLowerCase())}</span>`;

        const teamsIn = built ? (firstCol.filter(m => !m._ghost).reduce((s, m) => s + (m.teamA ? 1 : 0) + (m.teamB ? 1 : 0), 0) || firstCol.length * 2) : (num(opts.playoff) || firstCol.length * 2);
        const progress = !built ? `<div style="padding:0 1.25rem .9rem"><div class="tdk-bar"><i style="width:${mainAll ? Math.round(100 * mainOk / mainAll) : 0}%"></i></div></div>` : '';
        const cta = opts.cta ? `<div class="tdk-cta"><div style="flex:1;min-width:200px;font-size:.8rem;font-weight:700">Vòng trước đã đánh xong nhưng nhánh vòng trong chưa được tạo.<br><span style="opacity:.75;font-weight:600">Bấm để tạo ngay theo bảng xếp hạng.</span></div>${opts.cta}</div>` : '';
        const banner = champion ? `<div class="tdk-champ-banner"><span class="ic">🏆</span><div><small>Nhà vô địch</small><strong>${nm(champion)}</strong></div></div>` : '';
        const notes = [];
        if (!built) notes.push(`📋 Nhánh <strong>dự kiến</strong> theo bảng xếp hạng hiện tại, sẽ thay đổi tới khi ${esc((opts.mainLabel || 'vòng đấu chính').toLowerCase())} kết thúc.`);
        if (opts.auto && !champion) notes.push('⚡ Tự động: mỗi vòng đánh xong, trang tự tạo vòng tiếp theo.');
        if (opts.seeded || !built) notes.push('Số nhỏ cạnh tên = hạt giống (thứ hạng sau vòng trước).');
        const third = opts.third ? `<div class="tdk-third"><div class="cap">🥉 Tranh hạng 3</div>${box(opts.third, 1, 'Chờ đội thua bán kết')}</div>` : '';
        return `<section class="tdk-wrap" aria-label="Nhánh đấu vòng trong">
            <div class="tdk-head"><div><div class="tdk-kicker">🏆 Vòng trong · Loại trực tiếp</div><div class="tdk-title">Nhánh đấu ${teamsIn} đội${opts.title ? ` · ${esc(opts.title)}` : ''}</div></div>${pill}</div>
            ${progress}${banner}${cta}
            <div class="tdk-board"><div class="tdk-tree">${colsHtml}${trophy}</div></div>
            <div class="tdk-foot">${third}<div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:.3rem;align-self:flex-end">${notes.map(n => `<div>${n}</div>`).join('')}</div></div>
        </section>`;
    }

    // Thể thức trong formats.js có nhánh loại trực tiếp đơn (vòng bảng → KO, hoặc vòng chính → playoff)
    function koSectionFormats() {
        const ms = appState.matches || [];
        const f = getFmt();
        const isGroupKo = ['doubles_fixed', 'doubles_balanced', 'singles'].includes(currentFormat) && f.cfg.structure === 'group_ko';
        const isPlayoff = PLAYOFF_FORMATS.includes(currentFormat) && num(f.cfg.playoff) > 0;
        if (!isGroupKo && !isPlayoff) return '';
        const main = ms.filter(m => !isKo(m) && !m.bye);
        if (!main.length) return '';
        const ko = ms.filter(m => isKo(m) && m.id !== 'K3RD');
        const groups = [...new Set(ms.filter(m => m.stage === 'group').map(m => m.group))];
        let playoff = isGroupKo ? groups.length * num(f.cfg.advance) : num(f.cfg.playoff);
        let projected = [];
        if (!ko.length && isPlayoff && currentFormat !== 'rotating') projected = mainStandings().slice(0, playoff).map(r => r.id);
        const mainLabel = isGroupKo ? 'Vòng bảng' : ({ mlp_standard: 'Vòng tròn', swiss: 'Hệ Thụy Sĩ', king_court: 'Vua sân', rotating: 'Xoay cặp' }[currentFormat] || 'Vòng đấu chính');
        let mainTotal = main.length;
        let mainDone = main.filter(m => m.done).length;
        if (['swiss', 'king_court'].includes(currentFormat)) {
            // Lượt chưa tạo vẫn tính vào tổng để thanh tiến trình không báo "xong" sớm
            const perRound = Math.max(1, main.filter(m => m.rnd === 1).length);
            mainTotal = Math.max(mainTotal, perRound * (f.cfg.rounds || 1));
        }
        if (ko.length && !mainStageDone()) mainDone = Math.min(mainDone, mainTotal);
        const champ = ko.length ? championId() : null;
        return koBoardHtml({
            list: ko,
            third: ms.find(m => m.id === 'K3RD') || null,
            isDone: (m) => Boolean(m.done),
            winOf: winnerOf,
            name: entryName,
            teamMode: isTeamFormat(),
            mainLabel, mainTotal, mainDone,
            playoff, projected,
            seeded: !isGroupKo,
            cta: advanceButtonHtml(),
            auto: true,
            champion: champ
        });
    }

    // MLP cuộn sóng: khung vòng trong đặt cạnh bảng xếp hạng MLP (trên bảng khi nhánh đã bắt đầu)
    function waveKoBoardHtml() {
        if (waveSeries()) return waveKoBoardSerie('A') + `<div style="height:16px"></div>` + waveKoBoardSerie('B');
        return waveKoBoardSerie('A');
    }

    function waveKoBoardSerie(serie) {
        const st = waveKoState(serie);
        if (!st.main.length) return '';
        const cfg = getFmt().cfg;
        const rows = typeof computeStandings === 'function' ? computeStandings() : [];
        const playoff = Math.min(wavePlayoff(), rows.length || 0);
        if (playoff < 2) return '';
        const grouped = waveGroupCount() >= 2;
        let projected = rows.map(r => r.teamId);
        if (grouped) {
            // Nhánh dự kiến theo thứ hạng từng bảng: đặt đúng ô sẽ tạo (đã xếp chéo bảng)
            const slots = waveSlots(playoff, serie);
            const order = seedOrder(slots.length);
            projected = [];
            order.forEach((sd, j) => { projected[sd - 1] = slots[j]; });
        }
        return koBoardHtml({
            list: st.ko.filter(m => !is3rd(m)),
            third: st.ko.find(is3rd) || null,
            title: waveSeries() ? `Serie ${serie} · ${serie === 'A' ? waveRankText(0) : waveRankText(waveAdvance())}` : '',
            isDone: waveDone,
            winOf: waveWinner,
            teamMode: true,
            name: (id) => ((appState.teams || {})[id] || {}).name || id,
            mainLabel: grouped ? 'Vòng bảng' : 'Vòng tròn',
            mainTotal: st.main.length,
            mainDone: st.main.filter(waveDone).length,
            playoff,
            projected: st.ko.length ? [] : projected,
            seeded: true,
            floorSize: true,
            cta: serie === 'A' ? advanceButtonHtml() : '',
            auto: true,
            champion: st.champion
        });
    }

    // ---------------------------------------------------------------- TAB Điều hành: Vòng tròn / Vòng trong
    // Khi giải có vòng loại trực tiếp: tách bảng xếp hạng + trận vòng tròn khỏi nhánh + trận vòng trong.
    let opsTab = null; // null = tự chọn (nhánh đã có → Vòng trong)
    const isKoMatch = (m) => isKo(m) || ['wb', 'lb', 'gf'].includes(m && m.stage);

    function hasKoStage() {
        refreshFormat();
        const ms = appState.matches || [];
        if (!ms.some(m => !isKoMatch(m))) return false;
        const f = getFmt();
        if (currentFormat === 'mlp_wave') return wavePlayoff() >= 2;
        if (['doubles_fixed', 'doubles_balanced', 'singles'].includes(currentFormat)) return f.cfg.structure === 'group_ko';
        return PLAYOFF_FORMATS.includes(currentFormat) && num(f.cfg.playoff) > 0;
    }

    function currentOpsTab() {
        if (!hasKoStage()) return 'all';
        if (opsTab) return opsTab;
        return (appState.matches || []).some(isKoMatch) ? 'ko' : 'main';
    }

    function focusMatch(id) {
        const m = (appState.matches || []).find(x => x && x.id === id);
        if (m && currentOpsTab() !== 'all' && !opsMatchFilter(m)) setOpsTab(isKoMatch(m) ? 'ko' : 'main');
        const card = document.getElementById(`match-card-${id}`);
        if (!card) { showToast('Không tìm thấy thẻ nhập điểm của trận này.'); return; }
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.remove('tdk-flash');
        void card.offsetWidth;
        card.classList.add('tdk-flash');
    }

    function setOpsTab(t) {
        opsTab = t === 'ko' ? 'ko' : 'main';
        if (typeof renderOperationsView === 'function') renderOperationsView();
        const bar = document.getElementById('ops-stage-tabs');
        if (bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // Lọc trận cho lưới "Lượt trận" theo tab đang mở
    function opsMatchFilter(m) {
        const t = currentOpsTab();
        if (t === 'all') return true;
        return t === 'ko' ? isKoMatch(m) : !isKoMatch(m);
    }

    function opsEmptyHtml() {
        const pending = pendingAdvance();
        return `<div class="lg:col-span-2 bg-td-card rounded-3xl p-8 border border-dashed border-td-primary/40 text-center space-y-2">
            <div class="text-3xl">🏆</div>
            <h4 class="font-display font-extrabold text-lg text-td-dark">Chưa có trận vòng trong</h4>
            <p class="text-sm text-td-textMuted max-w-md mx-auto">${pending ? 'Vòng tròn đã xong: bấm <strong>⚡ Tạo nhánh vòng trong</strong> ở khung phía trên.' : 'Nhánh tự tạo khi mọi trận vòng tròn đánh xong. Xem nhánh dự kiến ở khung phía trên.'}</p>
            <button type="button" onclick="TDF.setOpsTab('main')" class="mt-2 px-4 py-2 rounded-xl bg-td-lightBg text-td-dark text-xs font-extrabold">← Về tab Vòng tròn</button></div>`;
    }

    function renderOpsTabs() {
        const anchor = document.getElementById('format-standings');
        if (!anchor) return;
        let bar = document.getElementById('ops-stage-tabs');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'ops-stage-tabs';
            anchor.parentNode.insertBefore(bar, anchor);
        }
        const t = currentOpsTab();
        const title = document.querySelector('#matches-section-title span');
        if (title) title.textContent = t === 'ko' ? 'Lượt trận vòng trong' : (t === 'main' ? 'Lượt trận vòng tròn' : 'Lượt trận');
        if (t === 'all') { bar.className = 'hidden'; bar.innerHTML = ''; return; }
        const wave = currentFormat === 'mlp_wave';
        const done = (m) => Boolean(m.bye) || (wave ? waveDone(m) : Boolean(m.done));
        const ms = appState.matches || [];
        const main = ms.filter(m => !isKoMatch(m) && !m.bye);
        const ko = ms.filter(m => isKoMatch(m) && !m.bye && !is3rd(m));
        const mainLive = main.some(m => m.isLive && !done(m));
        const koLive = ko.some(m => m.isLive && !done(m));
        const champ = wave ? waveKoState().champion : (ko.length ? championId() : null);
        let koSub;
        if (champ) koSub = '🏆 Đã có vô địch';
        else if (ko.length) {
            const open = ko.filter(m => !done(m));
            const r = open.length ? Math.min(...open.map(m => num(m.rnd))) : 0;
            koSub = esc(koRoundName(open.find(m => num(m.rnd) === r)) || 'Đang đấu');
        } else koSub = pendingAdvance() ? '⚡ Sẵn sàng tạo nhánh' : 'Chưa tạo · xem nhánh dự kiến';
        const mainName = ({ mlp_wave: waveGroupCount() >= 2 ? 'Vòng bảng' : 'Vòng tròn', mlp_standard: 'Vòng tròn', swiss: 'Hệ Thụy Sĩ', king_court: 'Vua sân', rotating: 'Xoay cặp' }[currentFormat]) || 'Vòng bảng';
        const tab = (key, icon, label, sub, live, alert) => {
            const on = t === key;
            return `<button type="button" onclick="TDF.setOpsTab('${key}')" role="tab" aria-selected="${on}"
                class="relative flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3 px-3 sm:px-5 py-3 sm:py-3.5 rounded-2xl text-left transition-all ${on ? 'bg-gradient-to-br from-[#00282A] to-[#00686B] text-white shadow-lg ring-2 ring-[#FDE047]/70' : 'bg-white text-td-dark border border-td-border hover:border-td-primary/50'}">
                <span class="text-xl sm:text-2xl leading-none">${icon}</span>
                <span class="min-w-0"><span class="block font-display font-extrabold text-sm sm:text-base leading-tight">${label}</span>
                <span class="block text-[11px] sm:text-xs font-semibold truncate ${on ? 'text-amber-200' : 'text-td-textMuted'}">${sub}</span></span>
                ${live ? `<span class="absolute top-2 right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black"><span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>LIVE</span>` : ''}
                ${!live && alert ? '<span class="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-white animate-pulse"></span>' : ''}
            </button>`;
        };
        bar.className = '';
        bar.setAttribute('role', 'tablist');
        bar.innerHTML = `<div class="flex gap-2 sm:gap-3">
            ${tab('main', '📊', mainName, `${main.filter(done).length}/${main.length} trận · Bảng xếp hạng`, mainLive, false)}
            ${tab('ko', '🏆', 'Vòng trong', koSub, koLive, !ko.length && pendingAdvance())}
        </div>`;
    }

    function renderStandingsArea() {
        const box = document.getElementById('format-standings');
        if (!box) return;
        const ms = appState.matches || [];
        const f = getFmt();
        const parts = [];
        if (!ms.length) {
            box.innerHTML = card(`Bảng xếp hạng · ${esc(FORMATS[currentFormat].name)}`, `<div class="p-6 text-center text-sm text-td-textMuted">Ban Tổ Chức chưa tạo lịch thi đấu.</div>`);
            return;
        }
        if (currentFormat === 'rotating') {
            parts.push(card('Bảng xếp hạng cá nhân', stdTable(individualStandings(ms.filter(m => m.stage === 'rot')), { who: 'VĐV', advance: f.cfg.playoff ? num(f.cfg.playoff) * 2 : 0 }), 'Xếp theo số trận thắng → hiệu số'));
        } else if (currentFormat === 'mlp_standard') {
            parts.push(card('Bảng xếp hạng đồng đội', stdTable(standings(entryIds(), ms.filter(m => !isKo(m))), { advance: num(f.cfg.playoff) }), 'Thắng lượt → trận nhỏ → hiệu số điểm'));
        } else if (['doubles_fixed', 'doubles_balanced', 'singles'].includes(currentFormat)) {
            const groupMs = ms.filter(m => m.stage === 'group');
            const groups = [...new Set(groupMs.map(m => m.group))].sort();
            if (groups.length) {
                const adv = f.cfg.structure === 'group_ko' ? f.cfg.advance : 0;
                parts.push(`<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">${groups.map(g => card(groups.length > 1 ? `Bảng ${g}` : 'Bảng xếp hạng', stdTable(standings(idsOfGroup(g), groupMs, m => m.group === g), { advance: adv }), adv ? `Tô xanh: ${adv} đội đi tiếp` : '')).join('')}</div>`);
            }
            if (f.cfg.structure !== 'group_ko') {
                parts.push(bracketHtml(ms.filter(m => m.stage === 'ko' && m.id !== 'K3RD'), 'Nhánh loại trực tiếp'));
                const third = ms.find(m => m.id === 'K3RD');
                if (third) parts.push(bracketHtml([third], 'Tranh hạng 3'));
            }
        } else if (currentFormat === 'double_elim') {
            parts.push(bracketHtml(ms.filter(m => m.stage === 'wb' || m.stage === 'ko'), 'Nhánh thắng'));
            parts.push(bracketHtml(ms.filter(m => m.stage === 'lb'), 'Nhánh thua'));
            parts.push(bracketHtml(ms.filter(m => m.stage === 'gf'), 'Chung kết tổng'));
        } else if (currentFormat === 'swiss') {
            parts.push(card(`Bảng xếp hạng · Vòng ${f.round}/${f.cfg.rounds}`, stdTable(standings(entryIds(), ms.filter(m => !isKo(m))), { advance: num(f.cfg.playoff) }), 'Thắng → hiệu số; miễn đấu tính 1 trận thắng'));
        } else if (currentFormat === 'king_court') {
            const cur = ms.filter(m => m.stage === 'kotc' && m.rnd === f.round);
            const courtOf = {};
            cur.forEach(m => { [m.teamA, m.teamB].forEach(id => { if (id) courtOf[id] = m.courtRank; }); });
            const king = cur.find(m => m.courtRank === 1);
            const kingNote = king && king.done ? `👑 Vua sân lượt ${f.round}: ${entryName(winnerOf(king))}` : `Lượt ${f.round}/${f.cfg.rounds}`;
            parts.push(card('Bảng xếp hạng Vua sân', stdTable(standings(entryIds(), ms.filter(m => !isKo(m))), { courtOf, advance: num(f.cfg.playoff) }), kingNote));
            if (f.queue.length) parts.push(`<div class="text-xs text-td-textMuted px-1">Đang chờ vào sân: ${f.queue.map(id => esc(entryName(id))).join(', ')}</div>`);
        }
        renderOpsTabs();
        const tabNow = currentOpsTab();
        const koBoard = tabNow === 'main' ? '' : koSectionFormats();
        if (tabNow === 'ko' && koBoard) { keepKoScroll(box, () => { box.innerHTML = koBoard; }); return; }
        if (koBoard) {
            // Nhánh đã bắt đầu → lên đầu trang cho nổi bật; chưa bắt đầu → dưới bảng xếp hạng (nhánh dự kiến)
            if (ms.some(m => isKo(m))) parts.unshift(koBoard); else parts.push(koBoard);
        } else if (PLAYOFF_FORMATS.includes(currentFormat)) {
            parts.push(bracketHtml(ms.filter(m => isKo(m) && m.id !== 'K3RD'), 'Vòng loại trực tiếp'));
            const third3 = ms.find(m => m.id === 'K3RD');
            if (third3) parts.push(bracketHtml([third3], 'Tranh hạng 3'));
        }
        const champ = (koBoard || tabNow === 'main') ? null : championId();
        if (champ) parts.unshift(`<div class="p-4 rounded-2xl bg-[#FDE047] text-[#00282A] font-display font-extrabold text-center text-base sm:text-lg">🏆 Vô địch: ${esc(entryName(champ))}</div>`);
        const toolbar = [];
        const adv = (koBoard || tabNow === 'main') ? '' : advanceButtonHtml();
        if (adv) toolbar.push(adv);
        if (isBtcMode()) {
            const groupMs = ms.filter(m => m.stage === 'group');
            if (['swiss', 'king_court'].includes(currentFormat) && f.round < f.cfg.rounds && ms.filter(m => m.rnd === f.round && (m.stage === 'swiss' || m.stage === 'kotc')).every(m => m.done)) toolbar.push(`<button type="button" onclick="TDF.nextRound()" class="px-4 py-2.5 rounded-2xl bg-amber-500 text-white text-xs font-extrabold">▶ Tạo lượt ${f.round + 1}</button>`);
        }
        if (toolbar.length) parts.unshift(`<div class="flex flex-wrap gap-2">${toolbar.join('')}</div>`);
        keepKoScroll(box, () => { box.innerHTML = parts.filter(Boolean).join(''); });
    }

    // Giữ vị trí cuộn ngang của sơ đồ nhánh khi trang vẽ lại (tỷ số cập nhật liên tục)
    function keepKoScroll(el, draw) {
        const old = el.querySelector('.tdk-board');
        const x = old ? old.scrollLeft : 0;
        draw();
        const now = el.querySelector('.tdk-board');
        if (now && x) now.scrollLeft = x;
    }

    function championId() {
        const ms = appState.matches || [];
        const gf = ms.find(m => m.id === 'GF');
        if (gf) return winnerOf(gf);
        const ko = ms.filter(m => isKo(m) && m.id !== 'K3RD');
        if (ko.length) {
            const max = Math.max(...ko.map(m => m.rnd));
            return winnerOf(ko.find(m => m.rnd === max));
        }
        const f = getFmt();
        if (PLAYOFF_FORMATS.includes(currentFormat) && num(f.cfg.playoff)) return null;
        const allDone = ms.length && ms.every(m => m.done);
        if (!allDone) return null;
        if (currentFormat === 'swiss' && f.round < f.cfg.rounds) return null;
        if (currentFormat === 'king_court') {
            if (f.round < f.cfg.rounds) return null;
            const king = ms.find(m => m.stage === 'kotc' && m.rnd === f.round && m.courtRank === 1);
            return king ? winnerOf(king) : null;
        }
        if (currentFormat === 'rotating') return null;
        if (['doubles_fixed', 'doubles_balanced', 'singles'].includes(currentFormat) && f.cfg.structure === 'group_ko') return null;
        const rows = standings(entryIds(), ms);
        return rows[0] ? rows[0].id : null;
    }

    function playersLine(m, side) {
        const map = athById();
        const nm = (id) => (map[id] ? `${map[id].name} (${formatRating(map[id].rating)})` : '?');
        if (m.stage === 'rot') return side === 'A' ? `${nm(m.pa1)} + ${nm(m.pa2)}` : `${nm(m.pb1)} + ${nm(m.pb2)}`;
        const id = side === 'A' ? m.teamA : m.teamB;
        if (!id || isTeamFormat()) return '';
        const mem = membersOf(id);
        if (mem.length < 2) return mem.length ? `Trình ${formatRating(mem[0].rating)}` : '';
        return mem.map(a => `${a.name} (${formatRating(a.rating)})`).join(' + ');
    }

    function sideName(m, side) {
        if (m.stage === 'rot') {
            const map = athById();
            const ids = side === 'A' ? [m.pa1, m.pa2] : [m.pb1, m.pb2];
            return ids.map(id => (map[id] ? map[id].name : '?')).join(' & ');
        }
        const id = side === 'A' ? m.teamA : m.teamB;
        return id ? entryName(id) : (m.bye ? 'Miễn đấu' : 'Chờ xác định');
    }

    // VĐV đang ra sân của một bên: Xoay cặp lấy theo trận, còn lại theo cặp / VĐV đơn
    function sidePlayers(m, S) {
        if (m.stage === 'rot') {
            const map = athById();
            return (S === 'A' ? [m.pa1, m.pa2] : [m.pb1, m.pb2]).map(id => map[id]).filter(Boolean);
        }
        if (isTeamFormat()) return [];
        return sideMembers(S === 'A' ? m.teamA : m.teamB);
    }

    // Danh sách VĐV dạng chip (ảnh nhỏ + tên) cho đội nhiều người; on = id VĐV đang ra sân (tô đậm)
    function rosterChipsHtml(teamId, on = []) {
        const mem = sideMembers(teamId);
        if (!mem.length) return '';
        return `<div class="flex flex-wrap gap-1.5">${mem.map(a => {
            const active = on.includes(a.id);
            return `<span class="inline-flex items-center gap-1.5 pl-0.5 pr-2 py-0.5 rounded-full border text-[11px] font-bold ${active ? 'bg-td-primary/10 border-td-primary/40 text-td-dark' : 'bg-white border-slate-200 text-slate-600'}">${avatarImg(a, 'w-6 h-6 rounded-full object-cover bg-teal-50')}${esc(a.name)}</span>`;
        }).join('')}</div>`;
    }

    // Hàng VĐV ra sân: ảnh to + tên + trình (dùng cho thẻ trận MLP cuộn sóng)
    function courtPlayersHtml(list) {
        const ps = (list || []).filter(Boolean);
        if (!ps.length) return '';
        return `<div class="flex flex-col gap-1.5">${ps.map(a => `<div class="flex items-center gap-2 min-w-0">${avatarImg(a, 'w-9 h-9 rounded-full object-cover border-2 border-white shadow bg-teal-50 shrink-0')}<span class="min-w-0 text-left"><span class="block text-sm font-extrabold text-td-dark truncate">${esc(a.name)}</span><span class="block text-[11px] text-slate-500 font-semibold">Trình ${Number(a.rating || 0).toFixed(2)}</span></span></div>`).join('')}</div>`;
    }

    // Ảnh VĐV trong thẻ trận cho cặp đôi / đơn / xoay cặp (đội MLP dùng dãy chip bên dưới)
    function sideAvatars(m, S) {
        const mem = sidePlayers(m, S);
        if (!mem.length || mem.length > 2) return '';
        return `<span class="flex shrink-0">${mem.map((a, i) => avatarImg(a, `w-10 h-10 rounded-full object-cover border-2 border-white shadow bg-teal-50 ${i ? '-ml-3' : ''}`)).join('')}</span>`;
    }

    // Cặp đôi: mỗi VĐV một dòng cho dễ đọc trên điện thoại
    function sideNameHtml(m, S) {
        const mem = sidePlayers(m, S);
        if (mem.length === 2) return mem.map(a => `<span class="block truncate">${esc(a.name)}</span>`).join('');
        return `<span class="break-words">${esc(sideName(m, S))}</span>`;
    }

    function matchCard(m, editable, cfg) {
        const w = winnerOf(m);
        const live = m.isLive && !m.done;
        const badge = m.done
            ? `<span class="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-xs shrink-0">✓ KẾT THÚC</span>`
            : (live ? `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-600 text-white font-black text-xs shrink-0"><span class="w-2 h-2 rounded-full bg-white live-dot"></span>LIVE</span>`
                : `<span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 font-bold text-xs shrink-0">CHƯA ĐẤU</span>`);
        const ready = m.stage === 'rot' || (m.teamA && m.teamB);
        const side = (S) => {
            const isW = w && ((S === 'A' && w === m.teamA && m.teamA) || (S === 'B' && w === m.teamB && m.teamB) || (m.stage === 'rot' && m.done && ((S === 'A') === (num(m.scoreA) > num(m.scoreB)))));
            const sc = S === 'A' ? m.scoreA : m.scoreB;
            const color = S === 'A' ? 'td-primary' : 'td-orange';
            let scoreEl = editable && ready && !m.done && m.stage !== 'tie'
                ? `<input type="number" min="0" value="${num(sc)}" onchange="TDF.setScore('${m.id}','${S}',this.value)" onfocus="this.select()" class="direct-score-input w-20 h-12 rounded-2xl bg-white border-2 border-${color}/35 text-center font-mono text-3xl font-black text-${color} outline-none shrink-0">`
                : `<div class="font-mono text-3xl font-black text-${color} px-2 shrink-0">${m.bye ? '' : num(sc)}</div>`;
            let ctrls = editable && ready && !m.done && m.stage !== 'tie' ? `<div class="flex items-center gap-2 w-full">
                    <button type="button" onclick="TDF.score('${m.id}','${S}',-1)" class="w-11 h-11 rounded-2xl bg-slate-200 hover:bg-slate-300 font-black text-slate-700 shrink-0">-1</button>
                    <button type="button" onclick="TDF.score('${m.id}','${S}',1)" class="flex-1 h-11 rounded-2xl ${S === 'A' ? 'btn-td-primary' : 'btn-td-orange'} font-display font-black text-sm shadow-md">+1 ĐIỂM</button></div>` : '';
            const pl = playersLine(m, S);
            // Cặp đôi có ảnh + 2 dòng tên: đưa ô tỷ số xuống hàng nút bấm để tên không bị cắt
            const pairRow = sidePlayers(m, S).length === 2;
            if (pairRow && ctrls) {
                ctrls = ctrls.replace('<div class="flex items-center gap-2 w-full">', `<div class="flex items-center gap-2 w-full">${scoreEl.replace('w-20 h-12', 'w-16 h-11').replace('text-3xl', 'text-2xl')}`);
                scoreEl = '';
            }
            return `<div class="sm:col-span-5 p-3.5 rounded-2xl ${isW ? 'bg-emerald-50 border-emerald-300' : 'bg-td-body border-td-border'} border flex flex-col justify-between space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                    <div class="min-w-0 flex items-center gap-2.5">${sideAvatars(m, S)}<div class="min-w-0 font-display font-extrabold text-sm sm:text-base text-td-dark leading-snug">${isW ? '🏅 ' : ''}${sideNameHtml(m, S)}</div></div>${scoreEl}
                </div>${ctrls}${pl ? `<div class="pt-2 border-t border-slate-200/80 text-xs text-slate-600">${esc(pl)}</div>` : ''}${isTeamFormat() && (S === 'A' ? m.teamA : m.teamB) ? `<div class="pt-2 border-t border-slate-200/80">${rosterChipsHtml(S === 'A' ? m.teamA : m.teamB)}</div>` : ''}</div>`;
        };
        let tieHtml = '';
        if (m.stage === 'tie') {
            const la = suggestedLineup(m.teamA);
            const lb = suggestedLineup(m.teamB);
            const games = [...MLP_GAMES];
            const needDb = (() => { let a = 0; let b = 0; MLP_GAMES.forEach(g => { const x = tieGameWinner(m, g.key, cfg.points, cfg.winBy2); if (x === 'A') a++; if (x === 'B') b++; }); return a === 2 && b === 2; })();
            if (needDb || num(m.dba) + num(m.dbb) > 0) games.push({ key: 'db', name: 'Dreambreaker' });
            tieHtml = `<div class="rounded-2xl border border-td-border overflow-hidden">${games.map(g => {
                const pts = g.key === 'db' ? (cfg.dbPoints || 21) : cfg.points;
                const gw = tieGameWinner(m, g.key, pts, cfg.winBy2);
                const btn = (S, d, label) => `<button type="button" onclick="TDF.subScore('${m.id}','${g.key}','${S}',${d})" class="w-9 h-9 rounded-xl ${d > 0 ? (S === 'A' ? 'btn-td-primary' : 'btn-td-orange') : 'bg-slate-200 text-slate-700'} font-black text-sm">${label}</button>`;
                const can = editable && !m.done && !gw;
                return `<div class="grid grid-cols-12 items-center gap-2 px-3 py-2 border-b border-slate-100 last:border-none ${gw ? 'bg-emerald-50/60' : ''}">
                    <div class="col-span-12 sm:col-span-3 text-xs font-extrabold text-td-dark">${g.name}<div class="font-medium text-[11px] text-slate-500">${esc(la[g.key])} · vs · ${esc(lb[g.key])}</div></div>
                    <div class="col-span-5 sm:col-span-4 flex items-center justify-end gap-1.5">${can ? btn('A', -1, '-') + btn('A', 1, '+') : ''}<span class="w-10 text-center font-mono text-xl font-black text-td-primary">${num(m[`${g.key}a`])}</span></div>
                    <div class="col-span-2 sm:col-span-1 text-center text-xs font-black text-slate-400">${gw ? (gw === 'A' ? '◀' : '▶') : 'vs'}</div>
                    <div class="col-span-5 sm:col-span-4 flex items-center gap-1.5"><span class="w-10 text-center font-mono text-xl font-black text-td-orange">${num(m[`${g.key}b`])}</span>${can ? btn('B', -1, '-') + btn('B', 1, '+') : ''}</div>
                </div>`;
            }).join('')}</div>`;
        }
        const actions = [];
        if (editable && ready && m.stage !== 'tie' && !m.done && num(m.scoreA) !== num(m.scoreB)) actions.push(`<button type="button" onclick="TDF.finish('${m.id}')" class="px-3 py-1.5 rounded-full bg-td-dark text-white text-xs font-extrabold">✔ Chốt kết quả</button>`);
        if (editable && m.done && !m.bye) actions.push(`<button type="button" onclick="TDF.reopen('${m.id}')" class="px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold">Sửa kết quả</button>`);
        const sit = m.sitOut ? `<div class="text-xs text-slate-500">Nghỉ lượt này: ${esc(m.sitOut.split(',').map(id => (athById()[id] || {}).name || '?').join(', '))}</div>` : '';
        const streamBar = typeof renderMatchStreamBar === 'function' ? renderMatchStreamBar(m, live, m.done) : '';
        return `<div id="match-card-${esc(m.id)}" class="scroll-mt-28 bg-td-card rounded-3xl p-4 sm:p-5 border ${live ? 'border-2 border-rose-500 ring-4 ring-rose-500/10' : (m.done ? 'border-emerald-300' : 'border-td-border')} shadow-sm space-y-3 ${m.bye ? 'opacity-70' : ''}">
            <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <span class="px-3 py-1 rounded-xl bg-td-dark text-white font-mono text-xs font-extrabold truncate">${esc(m.id)} · ${esc(m.round || '')}${m.court && !m.bye ? ` · Sân ${esc(m.court)}` : ''}</span>${badge}
            </div>
            ${m.stage === 'tie' ? `<div class="text-xs font-bold text-td-dark text-center">Thắng ${m.scoreA} - ${m.scoreB} trận nhỏ${m.done ? ` · 🏆 ${esc(entryName(w))}` : ''}</div>` : (cfg && !m.done && ready && !m.bye ? `<div class="px-3 py-1.5 rounded-2xl bg-td-primary/10 text-td-dark text-xs font-bold text-center">Chạm ${cfg.points} điểm${cfg.winBy2 ? ', cách 2 điểm' : ''} là thắng</div>` : '')}
            ${streamBar}
            <div class="grid grid-cols-1 sm:grid-cols-11 gap-3 sm:gap-2 items-stretch">${side('A')}<div class="sm:col-span-1 flex items-center justify-center"><span class="px-2.5 py-0.5 rounded-full bg-slate-100 sm:bg-transparent font-display font-black text-xs text-slate-400">VS</span></div>${side('B')}</div>
            ${tieHtml}${sit}
            ${actions.length ? `<div class="flex justify-end gap-2">${actions.join('')}</div>` : ''}
        </div>`;
    }

    function renderOps() {
        const mlpCard = document.getElementById('mlp-standings-card');
        const fmtBox = document.getElementById('format-standings');
        mlpCard?.classList.add('hidden');
        fmtBox?.classList.remove('hidden');
        const f = getFmt();
        const sub = document.getElementById('ops-rule-subtitle');
        if (sub) sub.innerHTML = `Thể thức: <strong>${esc(FORMATS[currentFormat].name)}</strong> · ${currentFormat === 'mlp_standard' ? `Mỗi trận nhỏ chạm <strong>${f.cfg.points}</strong>, Dreambreaker chạm <strong>${f.cfg.dbPoints || 21}</strong>` : `Chạm <strong>${f.cfg.points} điểm</strong>${f.cfg.winBy2 ? ' (cách 2 điểm)' : ''}`}.`;
        renderStandingsArea();
        const box = document.getElementById('matches-grid-container');
        if (!box) return;
        const all = (appState.matches || []).filter(m => !m.bye || m.stage === 'swiss');
        const ms = all.filter(opsMatchFilter);
        if (all.length && !ms.length) { box.innerHTML = opsEmptyHtml(); return; }
        if (!ms.length) {
            box.innerHTML = `<div class="lg:col-span-2 bg-td-card rounded-3xl p-8 border border-td-border text-center space-y-2">
                <h4 class="font-display font-extrabold text-lg text-td-dark">Chưa có lịch thi đấu</h4>
                <p class="text-sm text-td-textMuted">BTC duyệt VĐV ở tab Danh sách, rồi chọn thể thức và tạo lịch ở bảng BTC phía trên.</p></div>`;
            return;
        }
        const editable = canScoreMatches();
        const order = { live: 0, ready: 1, wait: 2, done: 3 };
        const state = (m) => (m.done ? 'done' : (m.isLive ? 'live' : ((m.stage === 'rot' || (m.teamA && m.teamB)) ? 'ready' : 'wait')));
        const sorted = [...ms].sort((a, b) => (order[state(a)] - order[state(b)]) || (num(a.rnd) - num(b.rnd)) || String(a.id).localeCompare(String(b.id)));
        box.innerHTML = sorted.map(m => matchCard(m, editable, f.cfg)).join('');
    }

    // MLP cuộn sóng: mô tả các giai đoạn theo cài đặt (vòng tròn chung / vòng bảng, vòng trong, Serie A/B)
    function waveStageInfo() {
        refreshFormat();
        if (currentFormat !== 'mlp_wave') return null;
        const g = waveGroupCount();
        const adv = waveAdvance();
        const playoff = wavePlayoff();
        const series = waveSeries();
        const ms = appState.matches || [];
        const main = ms.filter(m => !isKo(m));
        const ko = ms.filter(isKo);
        const groupOf = waveGroupOf();
        const keys = g ? (waveGroupKeys().length ? waveGroupKeys() : Array.from({ length: g }, (_, i) => String.fromCharCode(65 + i))) : [];
        const sizes = keys.map(k => Object.values(groupOf).filter(x => x === k).length);
        const posName = (i) => ['Nhất', 'Nhì', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'Tám'][i] || `hạng ${i + 1}`;
        const advText = Array.from({ length: adv }, (_, i) => posName(i)).join(', ');
        const advTextB = Array.from({ length: adv }, (_, i) => posName(adv + i)).join(', ');
        const koName = playoff >= 2 ? koLabel(2 ** Math.floor(Math.log2(playoff))) : '';
        const mainName = g ? 'Vòng bảng' : 'Vòng tròn 1 lượt';
        let mainDesc = g
            ? `Chia ${g} bảng ${keys.join(', ')}${sizes.some(Boolean) ? ` (${sizes.map((n, i) => `${keys[i]}: ${n} đội`).join(' · ')})` : ''}, các đội trong bảng đánh vòng tròn 1 lượt`
            : 'Các đội đánh vòng tròn 1 lượt';
        mainDesc += `, thi đấu trên ${main.length ? Math.max(1, ...main.map(courtNo)) : waveCourts('groupCourts')} sân`;
        let koDesc = '';
        if (playoff >= 2) {
            if (g) {
                const cross = g === 2 && adv === 2 ? ' xếp chéo: Nhất A gặp Nhì B, Nhất B gặp Nhì A' : ' xếp chéo bảng';
                koDesc = series
                    ? `Serie A: ${advText} mỗi bảng → ${koName}${cross} → Chung kết. Serie B: ${advTextB} mỗi bảng → ${koName} → Chung kết`
                    : `${advText} mỗi bảng vào vòng trong → ${koName}${cross} → Chung kết`;
            } else {
                koDesc = `Top ${playoff} bảng xếp hạng vào vòng trong → ${koName} → Chung kết`;
            }
            if (getFmt().cfg.thirdPlace) koDesc += ' · có trận tranh hạng 3';
            koDesc += ` · thi đấu trên ${waveCourts('koCourts')} sân`;
        }
        const short = g ? `${g} bảng${playoff >= 2 ? ` · ${koName}` : ''}${series ? ' · Serie A/B' : ''}` : (playoff >= 2 ? `Vòng tròn · ${koName}` : 'Vòng tròn 1 lượt');
        return { grouped: Boolean(g), groups: g, keys, mainName, mainDesc, hasKo: playoff >= 2, koDesc, short, main, ko, groupOf };
    }

    function summaryText() {
        const f = getFmt();
        const ms = (appState.matches || []).filter(m => !m.bye);
        return `${FORMATS[currentFormat].name}${ms.length ? ` · ${ms.length} trận` : ''} · chạm ${f.cfg.points} điểm`;
    }

    // ---------------------------------------------------------------- thứ hạng chung cuộc (để cập nhật điểm trình về Hub)
    // Mức cộng / trừ giống hệt bảng "Thành tích" trên Tam Điệp PickleHub (mỗi VĐV).
    const RATING_TIERS = {
        champion: { label: 'Vô địch', delta: 0.05 },
        runner: { label: 'Á quân', delta: 0.03 },
        third: { label: 'Đồng hạng ba (thua bán kết)', delta: 0.02 },
        qf: { label: 'Thua tứ kết', delta: 0.01 },
        r16: { label: 'Loại vòng 1/8, 1/16', delta: 0 },
        group: { label: 'Loại từ vòng bảng', delta: -0.02 },
        rest: { label: 'Hạng 9 trở xuống', delta: 0 },
        none: { label: 'Không tính điểm', delta: 0 }
    };

    function tierOfPlace(place, hasKo) {
        if (place === 1) return 'champion';
        if (place === 2) return 'runner';
        if (place <= 4) return 'third';
        if (place <= 8) return 'qf';
        return hasKo ? 'r16' : 'rest';
    }

    // Trả về { ready, reason, hasKo, rows: [{ athId, entryId, entryName, place, tier }] }.
    // place: hạng chung cuộc của đội / cặp / VĐV (đồng hạng thì cùng số).
    // Thứ tự hạng trong 1 nhánh MLP cuộn sóng: [[vô địch], [á quân], [hạng 3]..., [thua vòng trước]...]
    function waveBracketOrder(list) {
        const third = list.find(is3rd);
        const main = list.filter(m => m !== third);
        if (!main.length) return [];
        const maxR = Math.max(...main.map(m => num(m.rnd)));
        const final = main.find(m => num(m.rnd) === maxR);
        const out = [[waveWinner(final)], [waveLoser(final)]];
        for (let r = maxR - 1; r >= 1; r--) {
            if (r === maxR - 1 && third && waveWinner(third)) { out.push([waveWinner(third)]); out.push([waveLoser(third)]); }
            else out.push(main.filter(m => num(m.rnd) === r).map(waveLoser).filter(Boolean));
        }
        return out;
    }

    function finalPlacements() {
        refreshFormat();
        const ms = (appState.matches || []).filter(Boolean);
        if (!ms.length) return { ready: false, reason: 'Giải chưa có lịch thi đấu.' };
        const wave = currentFormat === 'mlp_wave';
        const f = getFmt();
        const done = (m) => Boolean(m.bye) || (wave ? waveDone(m) : Boolean(m.done));
        const win = (m) => (wave ? waveWinner(m) : winnerOf(m));
        const lose = (m) => (wave ? waveLoser(m) : loserOf(m));
        const koMs = ms.filter(m => isKo(m) || ['wb', 'lb', 'gf'].includes(m.stage));
        const mainMs = ms.filter(m => !koMs.includes(m));
        if (mainMs.some(m => !done(m))) return { ready: false, reason: 'Còn trận vòng đấu chính chưa kết thúc.' };
        if (['swiss', 'king_court'].includes(currentFormat) && !koMs.length && f.round < (f.cfg.rounds || 1)) {
            return { ready: false, reason: `Mới đánh ${f.round}/${f.cfg.rounds} lượt.` };
        }

        const placeOf = {}; // entryId (hoặc athId với Xoay cặp không có vòng loại) -> hạng
        const hasKo = koMs.length > 0;
        if (hasKo) {
            if (koMs.some(m => !done(m))) return { ready: false, reason: 'Còn trận loại trực tiếp chưa kết thúc.' };
            if (wave && !waveKoState().finished) return { ready: false, reason: 'Vòng loại trực tiếp chưa tới trận chung kết.' };
            if (wave && waveSeries()) {
                // 2 nhánh: hạng 1.. theo Serie A, rồi tiếp tục với Serie B
                if (!waveKoState('B').finished) return { ready: false, reason: 'Serie B chưa tới trận chung kết.' };
                let next = 1;
                ['A', 'B'].forEach(sv => waveBracketOrder(koMs.filter(m => serieOf(m) === sv)).forEach(g => {
                    const fresh = g.filter(id => id && !placeOf[id]);
                    fresh.forEach(id => { placeOf[id] = next; });
                    next += fresh.length;
                }));
            } else {
                const groups = []; // các nhóm bị loại, xếp từ tốt nhất tới kém nhất (sau Vô địch, Á quân)
                let final;
                const gf = koMs.find(m => m.id === 'GF');
                if (gf) {
                    final = gf;
                    const lb = koMs.filter(m => m.stage === 'lb');
                    const rounds = [...new Set(lb.map(m => num(m.rnd)))].sort((a, b) => b - a);
                    rounds.forEach(r => groups.push(lb.filter(m => num(m.rnd) === r).map(lose).filter(Boolean)));
                } else {
                    const third = koMs.find(m => m.id === 'K3RD' || m.id === 'WK3RD');
                    const main = koMs.filter(m => m !== third);
                    const maxR = Math.max(...main.map(m => num(m.rnd)));
                    final = main.find(m => num(m.rnd) === maxR);
                    for (let r = maxR - 1; r >= 1; r--) {
                        if (r === maxR - 1 && third && win(third)) {
                            groups.push([win(third)]);
                            groups.push([lose(third)].filter(Boolean));
                        } else {
                            groups.push(main.filter(m => num(m.rnd) === r).map(lose).filter(Boolean));
                        }
                    }
                }
                const champ = final ? win(final) : null;
                if (!champ) return { ready: false, reason: 'Chưa xác định được nhà vô địch.' };
                placeOf[champ] = 1;
                const runner = lose(final);
                if (runner) placeOf[runner] = 2;
                let next = 3;
                groups.forEach(g => {
                    const fresh = g.filter(id => id && !placeOf[id]);
                    fresh.forEach(id => { placeOf[id] = next; });
                    next += fresh.length;
                });
            }
        } else {
            if (PLAYOFF_FORMATS.includes(currentFormat) && num(f.cfg.playoff)) return { ready: false, reason: 'Chưa tạo / đánh vòng loại trực tiếp.' };
            if (['doubles_fixed', 'doubles_balanced', 'singles'].includes(currentFormat) && f.cfg.structure === 'group_ko') {
                return { ready: false, reason: 'Chưa tạo / đánh vòng loại trực tiếp.' };
            }
            let order;
            if (currentFormat === 'rotating') order = individualStandings(mainMs.filter(m => m.stage === 'rot')).map(r => r.id);
            else if (wave) order = (typeof computeStandings === 'function' ? computeStandings() : []).map(r => r.teamId);
            else order = standings(entryIds(), mainMs).map(r => r.id);
            if (currentFormat === 'king_court') {
                const king = championId();
                if (king) order = [king, ...order.filter(id => id !== king)];
            }
            order.forEach((id, i) => { placeOf[id] = i + 1; });
        }

        const byAthlete = currentFormat === 'rotating' && !hasKo;
        const nameOf = (id) => (byAthlete ? ((athById()[id] || {}).name || id) : entryName(id));
        const rows = approved().map(a => {
            const entryId = byAthlete ? a.id : String(a.teamId || '');
            const place = entryId ? placeOf[entryId] : 0;
            let tier = 'none';
            if (place) tier = tierOfPlace(place, hasKo);
            else if (hasKo && (currentFormat === 'rotating' || entryId)) tier = 'group';
            return { athId: a.id, entryId, entryName: entryId ? nameOf(entryId) : '', place: place || 0, tier };
        });
        return { ready: true, hasKo, rows };
    }

    window.TDF = {
        FORMATS, setFormat, setHubFormat, refreshFormat, chooseFormat, getFormat, isFormatMode, isTeamFormat, getFmt,
        waveCourts, waveSetCourts, waveGroupSchedule, waveGroupTables, waveGroupCount, waveGroupOf, waveSnakeGroups, waveDrawnGroups, waveApplyDraw, waveSetGroups, waveStageInfo,
        autoAdvance, manualAdvance, demoStart, rosterChipsHtml, courtPlayersHtml, focusMatch, setOpsTab, currentOpsTab, opsMatchFilter, opsEmptyHtml, pendingAdvance, arrange, buildKoFromGroups, buildPlayoff, waveBuildKo, waveNextKo, renderWaveKoBar, nextRound, score, setScore, finish, reopen, subScore,
        renderBtcPanel, renderOps, sideName, sidePlayers, liveCount, isMatchFinished, entryName, toTies, summaryText,
        RATING_TIERS, finalPlacements,
        // để kiểm thử
        _engine: { roundRobinRounds, buildKnockout, buildDoubleElim, resolveBracket, winnerOf, standings, swissNextRound, kotcNextOrder, buildRotatingRounds, recomputeTie, makePairs }
    };
})();
