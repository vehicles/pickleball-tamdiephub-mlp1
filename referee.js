// ==================== MÀN HÌNH TRỌNG TÀI (điện thoại) ====================
// Nạp SAU index.html (script chính) và formats.js. Dùng lại đúng hàm ghi điểm sẵn có của trang:
//  - MLP cuộn sóng: updateMatchScore / setDirectMatchScore
//  - Thể thức khác: TDF.score / TDF.setScore / TDF.finish
// nên phân quyền và cách lưu dữ liệu giữ nguyên (chỉ Trọng tài / BTC bấm được).
//  - Bấm vào nửa màn hình của đội để +1, nút −1 riêng, Hoàn tác, Đổi bên sân
//  - Hiện ảnh + tên VĐV đang ra sân (cặp cuộn sóng / cặp đôi / VĐV đơn)
//  - Rung khi bấm, giữ màn hình luôn sáng (Wake Lock), báo trạng thái mạng
//  - Link gửi trọng tài: thêm &trongtai=1 (hoặc ?trongtai=1) vào link trang giải

const refConsole = { open: false, matchId: null, swapped: {}, undo: [], wakeLock: null, lastFinished: {} };

const refIsFmt = () => Boolean(window.TDF && TDF.isFormatMode && TDF.isFormatMode());

function refMatches() {
    return (appState.matches || []).filter(m => m && !m.bye && m.stage !== 'tie' && (m.stage === 'rot' || (m.teamA && m.teamB)));
}

function refIsDone(m) {
    if (refIsFmt()) return TDF.isMatchFinished(m);
    const t = getTargetScore();
    return (Number(m.scoreA) || 0) >= t || (Number(m.scoreB) || 0) >= t;
}

function refSideName(m, side) {
    if (refIsFmt() && TDF.sideName) return TDF.sideName(m, side);
    const id = side === 'A' ? m.teamA : m.teamB;
    return (appState.teams || {})[id]?.name || id || '';
}

function refSidePlayers(m, side) {
    if (refIsFmt()) return TDF.sidePlayers ? TDF.sidePlayers(m, side) : [];
    const id = side === 'A' ? m.teamA : m.teamB;
    const total = (Number(m.scoreA) || 0) + (Number(m.scoreB) || 0);
    const p = getRollingPairForTeam(id, Math.floor(total / Math.max(1, getWaveInterval())));
    return p.players || [];
}

function refCurrentMatch() {
    return refMatches().find(m => m.id === refConsole.matchId) || null;
}

function refPickDefaultMatch() {
    const list = refMatches();
    const live = list.find(m => m.isLive && !refIsDone(m));
    const pending = list.find(m => !refIsDone(m));
    refConsole.matchId = (live || pending || list[0] || {}).id || null;
}

function ensureRefereeConsole() {
    let el = document.getElementById('referee-console');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'referee-console';
    el.className = 'fixed inset-0 z-[90] hidden flex flex-col bg-[#001415] text-white select-none';
    el.style.touchAction = 'manipulation';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Màn hình trọng tài');
    el.innerHTML = `
        <div class="shrink-0 px-3 pt-3 pb-2 space-y-2 bg-[#00282A] border-b border-[#FDE047]/30">
            <div class="flex items-center gap-2">
                <div class="flex-1 min-w-0 font-display font-extrabold text-sm sm:text-base text-[#FDE047] truncate">⚖️ Màn hình trọng tài</div>
                <span id="ref-net" class="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold"></span>
                <button type="button" onclick="closeRefereeConsole()" class="shrink-0 w-10 h-10 rounded-xl bg-white/15 hover:bg-[#FF6B35] text-2xl leading-none" aria-label="Thoát màn hình trọng tài">×</button>
            </div>
            <select id="ref-match-select" onchange="refSelectMatch(this.value)" class="w-full px-3 py-2.5 rounded-xl bg-white/10 border border-white/20 text-sm font-bold text-white [color-scheme:dark]"></select>
            <div id="ref-info" class="text-center text-xs sm:text-sm font-bold"></div>
        </div>

        <div id="ref-board" class="flex-1 min-h-0 grid grid-rows-2 landscape:grid-rows-1 landscape:grid-cols-2"></div>

        <div class="shrink-0 px-3 py-2.5 bg-[#00282A] border-t border-[#FDE047]/30 grid grid-cols-3 gap-2">
            <button type="button" id="ref-undo-btn" onclick="refUndo()" class="py-3 rounded-2xl bg-white/15 hover:bg-white/25 font-extrabold text-sm disabled:opacity-35">↶ Hoàn tác</button>
            <button type="button" onclick="refSwapSides()" class="py-3 rounded-2xl bg-white/15 hover:bg-white/25 font-extrabold text-sm">⇄ Đổi bên</button>
            <button type="button" id="ref-extra-btn" onclick="refExtraAction()" class="py-3 rounded-2xl bg-[#FDE047] text-[#00282A] font-extrabold text-sm"></button>
        </div>`;
    document.body.appendChild(el);
    return el;
}

// Ảnh + tên VĐV đang ra sân của một bên
function refPlayersHtml(list) {
    const ps = (list || []).filter(Boolean);
    if (!ps.length) return '';
    const img = (a) => {
        const src = typeof getAthleteAvatarSrc === 'function' ? getAthleteAvatarSrc(a) : '';
        const hub = typeof hubAvatarAttr === 'function' ? hubAvatarAttr(a) : '';
        return src ? `<img src="${escapeHTML(src)}" ${hub} alt="" class="w-11 h-11 sm:w-16 sm:h-16 landscape:w-10 landscape:h-10 rounded-full object-cover border-2 border-white/80 shadow-lg bg-white/20 shrink-0">` : '';
    };
    return `<div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 px-3 max-w-full">${ps.map(a => `
        <div class="flex items-center gap-2 min-w-0">${img(a)}<span class="font-display font-extrabold text-sm sm:text-xl landscape:text-sm text-white truncate max-w-[9.5rem] sm:max-w-[14rem]">${escapeHTML(a.name)}</span></div>`).join('')}</div>`;
}

function buildRefTeamHalf(m, side) {
    const score = Number(side === 'A' ? m.scoreA : m.scoreB) || 0;
    const isA = side === 'A';
    const name = refSideName(m, side);
    const bg = isA ? 'from-[#00686B] to-[#003E41]' : 'from-[#C2410C] to-[#7C2D12]';
    const players = refSidePlayers(m, side);
    // Cặp đôi / đơn: tên đội chính là tên VĐV → chỉ hiện ảnh + tên VĐV
    const showTeam = !(players.length && players.length <= 2 && refIsFmt() && !(TDF.isTeamFormat && TDF.isTeamFormat()));
    const label = !refIsFmt() && players.length ? '<div class="landscape:hidden text-[10px] sm:text-xs font-bold uppercase tracking-widest text-white/60">Cặp sân</div>' : '';
    return `
        <div class="relative min-h-0 flex flex-col bg-gradient-to-br ${bg}">
            <button type="button" onclick="refScore('${side}', 1)" class="flex-1 min-h-0 w-full flex flex-col items-center justify-center gap-1.5 active:brightness-125 active:scale-[0.99] transition" aria-label="Cộng 1 điểm cho ${escapeHTML(name)}">
                ${showTeam ? `<div class="font-display font-extrabold text-base sm:text-2xl truncate max-w-full px-3">${escapeHTML(name)}</div>` : ''}
                ${label}${refPlayersHtml(players)}
                <div id="ref-score-${side}" class="font-display font-black leading-none tabular-nums text-[24vw] landscape:text-[17vh] sm:text-[11rem]">${score}</div>
                <div class="landscape:hidden text-[11px] sm:text-xs font-bold uppercase tracking-widest text-white/60">Chạm để +1</div>
            </button>
            <button type="button" onclick="refScore('${side}', -1)" class="absolute ${isA ? 'left-3' : 'right-3'} bottom-3 landscape:bottom-auto landscape:top-3 w-16 h-12 rounded-2xl bg-black/35 hover:bg-black/50 border border-white/25 font-black text-xl" aria-label="Trừ 1 điểm">−1</button>
        </div>`;
}

function refTarget(m) {
    if (refIsFmt()) { const f = TDF.getFmt(); return { points: f.cfg.points, winBy2: f.cfg.winBy2 }; }
    return { points: getTargetScore(), winBy2: false };
}

function renderRefereeConsole() {
    if (!refConsole.open) return;
    if (!refMatches().some(m => m.id === refConsole.matchId)) refPickDefaultMatch();
    const m = refCurrentMatch();

    const sel = document.getElementById('ref-match-select');
    if (document.activeElement !== sel) {
        sel.innerHTML = refMatches().map(x => {
            const state = refIsDone(x) ? '✓' : (x.isLive ? '● LIVE' : '');
            return `<option value="${escapeHTML(x.id)}" ${x.id === refConsole.matchId ? 'selected' : ''}>${escapeHTML(x.id)} · ${escapeHTML(refSideName(x, 'A'))} ${Number(x.scoreA) || 0}–${Number(x.scoreB) || 0} ${escapeHTML(refSideName(x, 'B'))} ${state}</option>`;
        }).join('');
    }

    const board = document.getElementById('ref-board');
    const info = document.getElementById('ref-info');
    const extraBtn = document.getElementById('ref-extra-btn');
    if (!m) {
        board.innerHTML = '<div class="row-span-2 landscape:col-span-2 flex items-center justify-center text-amber-200 font-bold px-6 text-center">Chưa có trận nào để chấm điểm.</div>';
        info.textContent = '';
        extraBtn.textContent = 'Trận tiếp ›';
        return;
    }

    const finished = refIsDone(m);
    const sA = Number(m.scoreA) || 0;
    const sB = Number(m.scoreB) || 0;
    const total = sA + sB;
    const tg = refTarget(m);
    if (finished) {
        info.innerHTML = `<span class="inline-block px-3 py-1 rounded-full bg-emerald-600 text-white">🏆 KẾT THÚC · ${escapeHTML(refSideName(m, sA > sB ? 'A' : 'B'))} THẮNG</span>`;
    } else if (!refIsFmt()) {
        const step = Math.max(1, getWaveInterval());
        const toNext = step - (total % step);
        info.innerHTML = `<span class="text-amber-200">${escapeHTML(m.round || '')} · 🌊 Sóng #${Math.floor(total / step) + 1} · còn ${toNext} điểm đổi cặp · chạm ${tg.points}</span>`;
    } else {
        info.innerHTML = `<span class="text-amber-200">${escapeHTML(m.round || '')} · Chạm ${tg.points} điểm${tg.winBy2 ? ' (cách 2)' : ''}</span>`;
    }

    // Chỉ vẽ lại 2 nửa màn hình khi đổi trận / đổi cặp / đổi bên; bấm điểm thì chỉ đổi con số (không nháy ảnh)
    const sig = [m.id, Boolean(refConsole.swapped[m.id]), finished, ...['A', 'B'].map(S => refSideName(m, S) + ':' + refSidePlayers(m, S).map(a => a.id).join(','))].join('|');
    const elA = document.getElementById('ref-score-A');
    if (sig === refConsole.sig && elA && board.contains(elA)) {
        elA.textContent = sA;
        document.getElementById('ref-score-B').textContent = sB;
    } else {
        const halves = [buildRefTeamHalf(m, 'A'), buildRefTeamHalf(m, 'B')];
        board.innerHTML = refConsole.swapped[m.id] ? halves.reverse().join('') : halves.join('');
        refConsole.sig = sig;
    }

    document.getElementById('ref-undo-btn').disabled = !refConsole.undo.some(u => u.matchId === m.id);
    // Thể thức khác: trọng tài bấm Chốt kết quả khi đã có đội thắng
    extraBtn.textContent = refIsFmt() && !finished && sA !== sB && total > 0 ? '✓ Chốt kết quả' : 'Trận tiếp ›';

    const key = m.id;
    if (finished && refConsole.lastFinished[key] === false) navigator.vibrate?.([60, 40, 60]);
    refConsole.lastFinished[key] = finished;
    refUpdateNet();
}

function refScore(side, delta) {
    const m = refCurrentMatch();
    if (!m) return;
    if (!canScoreMatches()) { showToast('Hãy đăng nhập Trọng tài / BTC để chấm điểm.'); return; }
    if (refIsDone(m) && delta > 0) { showToast('Trận đã kết thúc. Dùng Hoàn tác hoặc chọn trận tiếp.'); return; }
    const before = Number(side === 'A' ? m.scoreA : m.scoreB) || 0;
    if (refIsFmt()) TDF.score(m.id, side, delta);
    else updateMatchScore(m.id, side, delta);
    const cur = refCurrentMatch() || m;
    const after = Number(side === 'A' ? cur.scoreA : cur.scoreB) || 0;
    if (after !== before) {
        refConsole.undo.push({ matchId: m.id, side, delta: after - before });
        if (refConsole.undo.length > 50) refConsole.undo.shift();
        navigator.vibrate?.(delta > 0 ? 25 : [15, 40, 15]);
    }
    renderRefereeConsole();
}

function refUndo() {
    const idx = refConsole.undo.map(u => u.matchId === refConsole.matchId).lastIndexOf(true);
    if (idx < 0) return;
    const m = refCurrentMatch();
    if (!m) return;
    if (refIsFmt() && m.done) { showToast('Trận đã chốt kết quả. BTC bấm "Sửa kết quả" trên thẻ trận để mở lại.'); return; }
    const u = refConsole.undo.splice(idx, 1)[0];
    const cur = Number(u.side === 'A' ? m.scoreA : m.scoreB) || 0;
    if (refIsFmt()) TDF.setScore(m.id, u.side, cur - u.delta);
    else setDirectMatchScore(m.id, u.side, cur - u.delta);
    navigator.vibrate?.([10, 30, 10]);
    renderRefereeConsole();
}

function refSwapSides() {
    const m = refCurrentMatch();
    if (!m) return;
    refConsole.swapped[m.id] = !refConsole.swapped[m.id];
    renderRefereeConsole();
}

function refExtraAction() {
    const m = refCurrentMatch();
    if (m && refIsFmt() && !refIsDone(m) && Number(m.scoreA) !== Number(m.scoreB) && (Number(m.scoreA) + Number(m.scoreB)) > 0) {
        TDF.finish(m.id);
        renderRefereeConsole();
        return;
    }
    const list = refMatches();
    const i = m ? list.findIndex(x => x.id === m.id) : -1;
    const next = list.slice(i + 1).find(x => !refIsDone(x)) || list.find(x => !refIsDone(x));
    if (!next || (m && next.id === m.id)) { showToast('Không còn trận nào chưa đấu.'); return; }
    refConsole.matchId = next.id;
    renderRefereeConsole();
}

function refSelectMatch(id) {
    refConsole.matchId = id;
    renderRefereeConsole();
}

function refUpdateNet() {
    const el = document.getElementById('ref-net');
    if (!el) return;
    const on = navigator.onLine !== false;
    el.className = 'shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold ' + (on ? 'bg-emerald-600/80 text-white' : 'bg-rose-600 text-white animate-pulse');
    el.textContent = on ? '● Trực tuyến' : '⚠ Mất mạng';
}

async function refRequestWakeLock() {
    try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
            refConsole.wakeLock = await navigator.wakeLock.request('screen');
        }
    } catch (_) { /* không hỗ trợ: bỏ qua */ }
}

function openRefereeConsole() {
    if (!canScoreMatches()) {
        showToast('Đăng nhập Trọng tài / BTC để mở màn hình trọng tài.');
        if (typeof openRoleAuthModal === 'function') openRoleAuthModal('REFEREE');
        return;
    }
    ensureRefereeConsole().classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    refConsole.open = true;
    if (!refConsole.matchId) refPickDefaultMatch();
    renderRefereeConsole();
    refRequestWakeLock();
}

function closeRefereeConsole() {
    refConsole.open = false;
    document.getElementById('referee-console')?.classList.add('hidden');
    document.body.style.overflow = '';
    try { refConsole.wakeLock?.release(); } catch (_) {}
    refConsole.wakeLock = null;
    if (typeof renderOperationsView === 'function') renderOperationsView();
}

// Gọi sau mỗi lần trang Điều hành vẽ lại (tỷ số mới từ Firebase, đổi vai trò...)
function refAfterRender() {
    document.getElementById('ops-referee-console-btn')?.classList.toggle('hidden', !canScoreMatches());
    if (!refConsole.open) return;
    if (!canScoreMatches()) { closeRefereeConsole(); return; }
    renderRefereeConsole();
}

window.addEventListener('online', refUpdateNet);
window.addEventListener('offline', refUpdateNet);
document.addEventListener('visibilitychange', () => {
    if (refConsole.open && document.visibilityState === 'visible') refRequestWakeLock();
});
document.addEventListener('keydown', (e) => {
    if (!refConsole.open || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '')) return;
    if (e.key === 'Escape') closeRefereeConsole();
    else if (e.key === 'ArrowLeft' || e.key === 'a') refScore(refConsole.swapped[refConsole.matchId] ? 'B' : 'A', 1);
    else if (e.key === 'ArrowRight' || e.key === 'l') refScore(refConsole.swapped[refConsole.matchId] ? 'A' : 'B', 1);
    else if ((e.ctrlKey || e.metaKey) && e.key === 'z') refUndo();
    else return;
    e.preventDefault();
});

// Link gửi trọng tài: ...&trongtai=1 → mở màn hình trọng tài (chờ đăng nhập xong)
(function openRefereeFromUrl() {
    if (!new URLSearchParams(location.search).has('trongtai')) return;
    const startedAt = Date.now();
    let prompted = false;
    const timer = setInterval(() => {
        if (canScoreMatches() && (appState.matches || []).length) {
            clearInterval(timer);
            if (typeof switchPageView === 'function') { try { switchPageView('operations', false); } catch (_) {} }
            openRefereeConsole();
        } else if (!prompted && !canScoreMatches() && Date.now() - startedAt > 2500) {
            prompted = true;
            showToast('Đăng nhập Trọng tài để mở màn hình chấm điểm.');
            if (typeof openRoleAuthModal === 'function') openRoleAuthModal('REFEREE');
        } else if (Date.now() - startedAt > 10 * 60 * 1000) {
            clearInterval(timer);
        }
    }, 500);
})();
