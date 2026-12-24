// ==================== ẢNH ĐỘI ĐỂ ĐĂNG ZALO / FACEBOOK ====================
// Sau khi có danh sách đội: mỗi đội xuất được 2 ảnh 1080×1350.
//   1. Ảnh cổ động "Mang màu áo ... đến giải"
//   2. Ảnh ra mắt đội: mỗi VĐV là một hình người màu đen có dấu ?, hoặc ảnh thật đã tách nền nếu người dùng bật
// Mọi chữ lấy từ giải đang mở. Ảnh VĐV được tách nền ngay trên máy người dùng, không gửi đi đâu.
(function () {
    const W = 1080, H = 1350;
    const GENERAL = '__giai__';
    const POSTER = '"Barlow Condensed", "Be Vietnam Pro", "Arial Narrow", Arial, sans-serif';
    const TEXT = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
    // Màu chủ đạo của giải, lấy từ backdrop: xanh ngọc đậm, xanh ngọc sáng, xanh navy
    const MAIN = '20,96,126', LIGHT = '23,131,153', NAVY = '17,61,99';
    const LOGO = 'td_hub-removebg-preview.png';
    const CO_DONG_BG = 'poster-co-dong.jpg?v=3';
    const TEAM_BG = 'poster-ra-mat.jpg?v=2';
    // Hình người màu đen (cao 1,3 m tính từ đùi lên đỉnh đầu): nam 0 và 2, nữ 1 và 3
    const FIGURES = [0, 1, 2, 3].map(i => `poster-nguoi-${i}.webp?v=1`);
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
    const MP_MODELS = 'https://storage.googleapis.com/mediapipe-models';
    const MP_TIMEOUT = 40000;

    // ---------- Dữ liệu của giải ----------
    const upper = (s) => String(s || '').normalize('NFC').trim().toUpperCase();
    const teamIds = () => (appState.teamsArranged ? Object.keys(appState.teams || {}) : []);
    const hasTeams = () => teamIds().length >= 2;
    const membersOf = (id) => appState.athletes
        .filter(a => a.teamId === id && !a.pendingApproval)
        .sort((a, b) => a.order - b.order);
    // "Đội 1 · Tam Điệp Xanh" → tên lớn "TAM ĐIỆP XANH"
    function bigTeamName(id) {
        const full = String((appState.teams[id] || {}).name || '').trim();
        const m = full.match(/^đội\s*\d+\s*[·\-–:|]\s*(.+)$/iu);
        return upper(m ? m[1] : full);
    }
    const fmtKey = () => (window.TDF ? TDF.getFormat() : 'mlp_wave');
    const entryWord = () => {
        const f = fmtKey();
        if (f === 'singles') return 'VẬN ĐỘNG VIÊN';
        return f === 'doubles_fixed' || f === 'doubles_balanced' ? 'CẶP ĐẤU' : 'ĐỘI THI ĐẤU';
    };
    const formatName = () => {
        const f = window.TDF && TDF.FORMATS[fmtKey()];
        return f ? upper(f.name) : '';
    };
    const whenWhere = () => [MLP_EVENT_DATE, MLP_EVENT_PLACE].map(s => String(s || '').trim()).filter(Boolean);
    const eventUrl = () => `${PUBLIC_MLP_URL}${MLP_EVENT_ID ? `?giai=${encodeURIComponent(MLP_EVENT_ID)}` : ''}`;

    // ---------- Công cụ vẽ ----------
    async function loadFonts() {
        const sample = 'Tam Điệp ĐƯỢC ỨNG';
        try {
            await Promise.all([
                ...['600', '700'].map(w => document.fonts.load(`${w} 40px "Be Vietnam Pro"`, sample)),
                document.fonts.load('700 40px "Barlow Condensed"', sample)
            ]);
        } catch (_) {}
    }
    function newCanvas(w = W, h = H) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        return [c, ctx];
    }
    function goldFill(ctx, top, bottom) {
        const g = ctx.createLinearGradient(0, top, 0, bottom);
        g.addColorStop(0, '#FFF3BE'); g.addColorStop(0.5, '#F3CE62'); g.addColorStop(1, '#D9A33A');
        return g;
    }
    // Chữ căn giữa tại cx, chân chữ ở y; tự nhỏ lại cho vừa maxW. stretch > 1: kéo cao chữ. Trả về cỡ chữ.
    function centerText(ctx, text, cx, y, { size, maxW, font = POSTER, weight = 700, fill = '#fff', stretch = 1, spacing = 0, shadow = true }) {
        ctx.save();
        if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
        const s = fitCanvasFont(ctx, text, maxW, size, 14, weight, font);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.translate(cx + ('letterSpacing' in ctx ? spacing / 2 : 0), y);
        ctx.scale(1, stretch);
        if (shadow) { ctx.shadowColor = 'rgba(2,20,45,.55)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4; }
        ctx.fillStyle = fill === 'gold' ? goldFill(ctx, -s * 0.75, 0) : fill;
        ctx.fillText(text, 0, 0, maxW);
        ctx.restore();
        return s;
    }
    // Chia chữ thành tối đa 2 dòng cân nhau khi một dòng phải thu nhỏ quá nhiều
    function balanceLines(ctx, text, size, maxW, minSize, family = POSTER) {
        ctx.font = `700 ${size}px ${family}`;
        const words = text.split(/\s+/);
        const wide = (t) => ctx.measureText(t).width;
        if (words.length < 2 || wide(text) * (minSize / size) <= maxW) return [text];
        let best = [text], bestW = Infinity;
        for (let i = 1; i < words.length; i++) {
            const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
            const w = Math.max(wide(pair[0]), wide(pair[1]));
            if (w < bestW) { best = pair; bestW = w; }
        }
        return best;
    }
    function drawLogo(ctx, logo, cx, cy, size) {
        if (!logo) return;
        const r = Math.min(size / logo.width, size / logo.height);
        ctx.drawImage(logo, cx - logo.width * r / 2, cy - logo.height * r / 2, logo.width * r, logo.height * r);
    }

    function drawQuestion(ctx, cx, cy, size) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.font = `700 ${Math.round(size)}px ${POSTER}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.shadowColor = 'rgba(255,214,90,.55)'; ctx.shadowBlur = size * 0.16;
        ctx.fillStyle = goldFill(ctx, -size * 0.36, size * 0.36);
        ctx.fillText('?', 0, size * 0.35);
        ctx.restore();
    }

    // ---------- Ảnh 1: cổ động ----------
    async function renderCoDong(teamId) {
        const [bg, logo] = await Promise.all([loadCanvasImage(CO_DONG_BG), loadCanvasImage(LOGO), loadFonts()]);
        const [canvas, ctx] = newCanvas();
        ctx.fillStyle = `rgb(${MAIN})`; ctx.fillRect(0, 0, W, H);
        if (bg) drawCover(ctx, bg, 0, 0, W, H);

        // Dải giữa làm nền cho chữ, vẫn thấy cảnh phía sau
        const PX = 236, PW = W - PX * 2, CX = W / 2, TW = PW - 44;
        const panel = ctx.createLinearGradient(0, 0, 0, H);
        panel.addColorStop(0, `rgba(${MAIN},.90)`); panel.addColorStop(0.45, `rgba(${MAIN},.66)`); panel.addColorStop(1, `rgba(${MAIN},.94)`);
        ctx.fillStyle = panel; ctx.fillRect(PX, 0, PW, H);
        drawQuestion(ctx, 104, 446, 190);
        drawQuestion(ctx, 984, 392, 190);

        drawLogo(ctx, logo, CX, 104, 150);
        const general = teamId === GENERAL || !appState.teams[teamId];
        centerText(ctx, 'MANG', CX, 474, { size: 250, maxW: TW, stretch: 1.55, spacing: 10 });
        centerText(ctx, 'MÀU ÁO', CX, 648, { size: 158, maxW: TW, spacing: 14 });

        const name = general ? 'ĐỘI CỦA BẠN' : bigTeamName(teamId);
        const nameLines = balanceLines(ctx, name, 118, TW, 74);
        let y = 648;
        nameLines.forEach(line => {
            const size = nameLines.length > 1 ? 88 : 118;
            y += nameLines.length > 1 ? 108 : 150;
            centerText(ctx, line, CX, y, { size, maxW: TW, fill: 'gold' });
        });
        y += nameLines.length > 1 ? 80 : 90;
        centerText(ctx, 'ĐẾN', CX, y, { size: 50, maxW: TW, font: TEXT, weight: 600, spacing: 8 });
        const title = upper(MLP_EVENT_TITLE);
        const titleLines = balanceLines(ctx, title, 92, TW, 66);
        titleLines.forEach(line => {
            y += 98;
            centerText(ctx, line, CX, y, { size: 88, maxW: TW });
        });
        const info = whenWhere();
        if (info.length) {
            ctx.fillStyle = '#E5C158'; ctx.fillRect(CX - 60, H - 158, 120, 4);
            info.forEach((t, i) => centerText(ctx, t, CX, H - 104 + i * 46, { size: 32, maxW: TW, font: TEXT, weight: i ? 600 : 700, fill: i ? '#fff' : '#FFE27A' }));
        }
        return canvas;
    }

    // ---------- Tách nền ảnh VĐV ----------
    let visionPromise = null;
    function loadVision() {
        if (!visionPromise) {
            const load = (async () => {
                const v = await import(`${MP}/vision_bundle.mjs`);
                const files = await v.FilesetResolver.forVisionTasks(`${MP}/wasm`);
                const base = (path) => ({ modelAssetPath: `${MP_MODELS}/${path}`, delegate: 'CPU' });
                const [segmenter, faces] = await Promise.all([
                    v.ImageSegmenter.createFromOptions(files, {
                        baseOptions: base('image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite'),
                        runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false
                    }),
                    v.FaceDetector.createFromOptions(files, {
                        baseOptions: base('face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite'),
                        runningMode: 'IMAGE'
                    })
                ]);
                return { segmenter, faces };
            })();
            const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('vision timeout')), MP_TIMEOUT));
            visionPromise = Promise.race([load, timeout]).catch(err => { visionPromise = null; throw err; });
        }
        return visionPromise;
    }

    async function athletePhoto(ath) {
        const hd = cardHdPhotos[ath.id];
        if (hd) return hd;
        if (typeof ath.avatar === 'string' && SAFE_IMAGE_DATA_URL.test(ath.avatar)) return loadCanvasImage(ath.avatar);
        const hubId = safeHubId(ath);
        if (!hubId) return null;
        let src = hubAvatarCache.get(hubId);
        if (src === undefined || src === null) {
            src = await fetch(`${DEFAULT_DB_URL}/tam_diep_players/${hubId}/avatar.json`, { cache: 'no-store' })
                .then(r => (r.ok ? r.json() : '')).catch(() => '');
            src = typeof src === 'string' && SAFE_IMAGE_DATA_URL.test(src) ? src : '';
            if (src) hubAvatarCache.set(hubId, src);
        }
        return src ? loadCanvasImage(src) : null;
    }

    // Ảnh đã tách nền giữ trong phiên: theo đối tượng ảnh, và theo chuỗi ảnh với ảnh lưu trong dữ liệu giải
    const cutoutCache = new WeakMap(), cutoutBySrc = new Map();
    // Trả về { img, face:{x,y,h} } theo toạ độ của img; null nếu ảnh không có người
    async function cutout(photo) {
        const hit = cutoutCache.get(photo) || cutoutBySrc.get(photo.src);
        if (hit !== undefined) return hit;
        const { segmenter, faces } = await loadVision();
        const k = Math.min(1, 640 / Math.max(photo.width, photo.height));
        const w = Math.round(photo.width * k), h = Math.round(photo.height * k);
        const [src, sctx] = newCanvas(w, h);
        sctx.drawImage(photo, 0, 0, w, h);

        const box = (faces.detect(src).detections || [])
            .map(d => d.boundingBox).filter(Boolean)
            .sort((a, b) => b.width * b.height - a.width * a.height)[0];
        const res = segmenter.segment(src);
        const mask = res.confidenceMasks[res.confidenceMasks.length - 1];
        const data = mask.getAsFloat32Array(), mw = mask.width, mh = mask.height;
        const [mc, mctx] = newCanvas(mw, mh);
        const px = mctx.createImageData(mw, mh);
        let area = 0, top = mh, left = 0, right = 0;
        for (let i = 0; i < data.length; i++) {
            const t = Math.max(0, Math.min(1, (data[i] - 0.55) / 0.35));
            const a = t * t * (3 - 2 * t);
            px.data[i * 4 + 3] = a * 255;
            if (a > 0.5) {
                area++;
                const x = i % mw, yy = (i - x) / mw;
                if (yy < top) top = yy;
                if (x < 2) left++;
                if (x > mw - 3) right++;
            }
        }
        res.close();
        let out = null;
        if (area / data.length > 0.06) {
            mctx.putImageData(px, 0, 0);
            sctx.globalCompositeOperation = 'destination-in';
            sctx.drawImage(mc, 0, 0, w, h);
            // Người bị cắt ở mép ảnh: làm mờ dần để không lộ đường cắt thẳng
            const fade = (x0, y0, x1, y1) => {
                const g = sctx.createLinearGradient(x0, y0, x1, y1);
                g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
                sctx.fillStyle = g; sctx.fillRect(0, 0, w, h);
            };
            fade(0, h, 0, h * 0.86);
            if (left > mh * 0.04) fade(0, 0, w * 0.10, 0);
            if (right > mh * 0.04) fade(w, 0, w * 0.90, 0);
            sctx.globalCompositeOperation = 'source-over';
            const face = box
                ? { x: box.originX + box.width / 2, y: box.originY + box.height / 2, h: box.height }
                : { x: w / 2, y: (top / mh) * h + h * 0.2, h: h * 0.3 };
            out = { img: src, face };
        }
        cutoutCache.set(photo, out);
        if (/^data:/.test(photo.src || '')) cutoutBySrc.set(photo.src, out);
        return out;
    }

    // ---------- Ảnh 2: ra mắt đội ----------
    // Hình người màu đen; M là số điểm ảnh ứng với 1 m, top là đỉnh đầu
    function drawFigure(ctx, figures, x, top, M, ath, i, front = false) {
        const female = ath.gender === 'Nữ';
        // Người hàng trước không giơ vợt cao để khỏi che dấu ? của hàng sau
        const img = figures[front ? (female ? 1 : 2) : (female ? 1 : 0) + ((i >> 1) & 1) * 2];
        const h = M * 1.3, w = h * 5 / 6, y = top - M * 0.165;
        if (img) {
            ctx.save();
            ctx.translate(x, 0);
            if ((i + (i >> 2)) & 1) ctx.scale(-1, 1);
            ctx.shadowColor = 'rgba(130,235,235,.45)'; ctx.shadowBlur = 16;
            ctx.drawImage(img, -w / 2, y, w, h);
            ctx.restore();
        }
    }
    const figureQuestion = (ctx, x, top, M) => drawQuestion(ctx, x, top + M * 0.405, M * 0.30);

    // Phần dưới: nền xanh navy, dải lụa hai bên, núi đá vôi Tam Điệp
    function drawTeamForeground(ctx, y0) {
        const edge = (x, off) => y0 + off - 250 * Math.pow(Math.abs(x - W / 2) / (W / 2), 1.7);
        const curve = (off) => {
            ctx.beginPath();
            for (let x = -20; x <= W + 20; x += 20) ctx[x < 0 ? 'moveTo' : 'lineTo'](x, edge(x, off));
        };
        const mist = ctx.createLinearGradient(0, y0 - 190, 0, y0 + 10);
        mist.addColorStop(0, `rgba(${MAIN},0)`); mist.addColorStop(1, `rgba(${MAIN},.95)`);
        ctx.fillStyle = mist; ctx.fillRect(0, y0 - 190, W, 210);

        curve(0); ctx.lineTo(W + 20, H); ctx.lineTo(-20, H); ctx.closePath();
        const g = ctx.createLinearGradient(0, y0 - 200, 0, H);
        g.addColorStop(0, `rgb(${LIGHT})`); g.addColorStop(0.45, `rgb(${MAIN})`); g.addColorStop(1, '#124F6F');
        ctx.fillStyle = g; ctx.fill();

        ctx.save(); ctx.clip();
        const ridge = (base, seed, amp, step, color) => {
            ctx.beginPath(); ctx.moveTo(-60, H);
            for (let x = -60, i = 0; x < W + 120; i++) {
                const r = Math.abs(Math.sin(seed + i * 12.9898) * 43758.5453) % 1;
                const w = step * (0.7 + r * 0.7), h = amp * (0.45 + 0.55 * ((r * 7.3) % 1));
                ctx.lineTo(x, base);
                ctx.bezierCurveTo(x + w * 0.12, base - h * 1.1, x + w * 0.62, base - h * 1.3, x + w, base);
                x += w * 0.78;
            }
            ctx.lineTo(W + 60, H); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
        };
        ridge(1235, 3, 170, 190, `rgba(${LIGHT},.38)`);
        ridge(1275, 8, 120, 150, `rgba(${NAVY},.42)`);
        ctx.restore();

        // Dải lụa: nhiều nét mảnh sát nhau, đậm ở hai mép, mờ dần vào giữa
        const N = 54;
        for (let i = 0; i < N; i++) {
            const t = i / (N - 1);
            const color = t < 0.24 ? '200,222,58' : t < 0.36 ? '255,152,52' : t < 0.75 ? LIGHT : MAIN;
            const a = t < 0.36 ? 1 : 0.95 * (1 - t) + 0.2;
            const s = ctx.createLinearGradient(0, 0, W, 0);
            s.addColorStop(0, `rgba(${color},${a})`); s.addColorStop(0.30, `rgba(${color},${a * 0.5})`); s.addColorStop(0.5, `rgba(${color},${t < 0.24 ? 0.7 : 0})`);
            s.addColorStop(0.70, `rgba(${color},${a * 0.5})`); s.addColorStop(1, `rgba(${color},${a})`);
            ctx.beginPath();
            for (let x = -20; x <= W + 20; x += 20) {
                const k = Math.pow(Math.abs(x - W / 2) / (W / 2), 1.5);
                ctx[x < 0 ? 'moveTo' : 'lineTo'](x, edge(x, 2 + i * (0.35 + 2.3 * k)));
            }
            ctx.strokeStyle = s; ctx.lineWidth = 2.7; ctx.stroke();
        }
    }

    // Chia VĐV thành các hàng, hàng sau đông hơn để so le
    function groupRows(n) {
        if (n <= 4) return [n];
        if (n <= 9) { const back = Math.floor(n / 2) + 1; return [back, n - back]; }
        const back = Math.ceil(n / 3) + (n % 3 === 1 ? 0 : 1), mid = Math.ceil((n - back) / 2);
        return [back, mid, n - back - mid];
    }

    function drawCirclePhoto(ctx, photo, cx, cy, r) {
        ctx.save();
        ctx.shadowColor = 'rgba(2,20,45,.5)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = goldFill(ctx, cy - r, cy + r); ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.beginPath(); ctx.arc(cx, cy, r - Math.max(4, r * 0.05), 0, 7); ctx.clip();
        ctx.fillStyle = `rgb(${NAVY})`; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        if (photo) drawCover(ctx, photo, cx - r, cy - r, r * 2, r * 2);
        ctx.restore();
        if (!photo) drawQuestion(ctx, cx, cy, r * 1.3);
    }

    // Nhóm hình người màu đen: hàng sau cao hơn, đứng so le để thấy đủ dấu ?
    function drawFigureGroup(ctx, figures, people, bottom) {
        const rows = groupRows(people.length);
        const M = Math.min({ 1: 600, 2: 420, 3: 316 }[rows.length], 1000 / Math.max(...rows) / 0.44);
        let idx = 0;
        rows.forEach((count, r) => {
            const gap = Math.min(M * 0.74, 980 / count);
            const top = bottom - M * 0.98 - (rows.length - 1 - r) * M * 0.58;
            const line = people.slice(idx, idx + count).map((p, i) => {
                const off = i - (count - 1) / 2;
                return { p, off: Math.abs(off), x: W / 2 + off * gap, top: top + (count > 1 ? M * 0.10 * Math.pow(Math.abs(off) / ((count - 1) / 2), 2) : 0) };
            });
            idx += count;
            line.sort((a, b) => b.off - a.off).forEach(({ p, x, top: y }) => drawFigure(ctx, figures, x, y, M, p.ath, p.i, r > 0));
            // Dấu ? vẽ sau cả hàng để vợt người bên cạnh không che mất
            line.forEach(({ x, top: y }) => figureQuestion(ctx, x, y, M));
        });
    }

    function drawGroup(ctx, figures, people, bottom) {
        const rows = groupRows(people.length);
        const caps = { 1: 235, 2: 172, 3: 126 };
        const F = Math.min(caps[rows.length], 1000 / Math.max(...rows) / 1.2);
        const dy = F * 1.5;
        let idx = 0;
        rows.forEach((count, r) => {
            const gap = Math.min(F * 1.75, 960 / count);
            const y = bottom - F * 1.3 - (rows.length - 1 - r) * dy;
            const line = people.slice(idx, idx + count).map((p, i) => {
                const off = i - (count - 1) / 2;
                const edge = count > 1 ? Math.abs(off) / ((count - 1) / 2) : 0;
                return { p, off: Math.abs(off), x: W / 2 + off * gap, y: y + F * 0.42 * edge * edge * (rows.length > 1 && r === 0 ? 1 : 0.35) };
            });
            idx += count;
            // Vẽ từ ngoài vào giữa để người đứng giữa ở trên cùng
            line.sort((a, b) => b.off - a.off).forEach(({ p, x, y: cy }) => {
                if (!p.cut) {
                    if (p.photo) drawCirclePhoto(ctx, p.photo, x, cy + F * 0.1, F * 0.82);
                    else {
                        drawFigure(ctx, figures, x, cy - F * 0.7, F * 4.4, p.ath, p.i);
                        figureQuestion(ctx, x, cy - F * 0.7, F * 4.4);
                    }
                    return;
                }
                const { img, face } = p.cut;
                const k = Math.max(F * 1.7 / img.width, Math.min(F * 6 / img.width, F / face.h));
                ctx.save();
                ctx.shadowColor = 'rgba(3,28,66,.55)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 6;
                ctx.drawImage(img, x - face.x * k, cy - face.y * k, img.width * k, img.height * k);
                ctx.restore();
            });
        });
    }

    function drawFramedGrid(ctx, people, bottom) {
        const top = 190;
        const rows = groupRows(people.length);
        const r = Math.min(rows.length === 1 ? 190 : 200, 1000 / Math.max(...rows) / 2 - 8, (bottom - top) / rows.length / 2 - 34);
        const dy = r * 2 + 62;
        const y0 = (top + bottom) / 2 - ((rows.length - 1) * dy) / 2 - 20;
        let idx = 0;
        rows.forEach((count, row) => {
            const gap = Math.min(1000 / count, r * 2 + 40);
            for (let i = 0; i < count; i++) {
                const p = people[idx++];
                const x = W / 2 + (i - (count - 1) / 2) * gap, y = y0 + row * dy;
                drawCirclePhoto(ctx, p.photo, x, y, r);
                centerText(ctx, upper(p.ath.name), x, y + r + 34, { size: 30, maxW: gap - 12, fill: '#fff' });
            }
        });
    }

    // real: dùng ảnh thật của VĐV. cut: tách nền ảnh thật (tắt thì ảnh nằm trong khung tròn)
    async function renderRaMat(teamId, { real = false, cut = true } = {}) {
        const members = membersOf(teamId);
        const [logo, bg, figures, photos] = await Promise.all([
            loadCanvasImage(LOGO),
            loadCanvasImage(TEAM_BG),
            Promise.all(FIGURES.map(loadCanvasImage)),
            Promise.all(members.map(ath => (real ? athletePhoto(ath) : null))),
            loadFonts(),
            ensureQrLib().catch(() => null)
        ]);
        const people = members.map((ath, i) => ({ ath, i, photo: photos[i], cut: null }));
        let cutFailed = false;
        if (real && cut && people.some(p => p.photo)) {
            try {
                for (const p of people) if (p.photo) p.cut = await cutout(p.photo);
            } catch (err) {
                console.warn('Không tách được nền ảnh:', err);
                cutFailed = true;
            }
        }

        const [canvas, ctx] = newCanvas();
        const BASE = 862; // chân nhóm ảnh, dưới đó là phần chữ
        ctx.fillStyle = `rgb(${MAIN})`; ctx.fillRect(0, 0, W, H);
        if (bg) drawCover(ctx, bg, 0, 0, W, H);
        const framed = real && (!cut || cutFailed);
        if (!real) drawFigureGroup(ctx, figures, people, BASE);
        else if (!framed) drawGroup(ctx, figures, people, BASE);
        drawTeamForeground(ctx, framed ? BASE + 8 : BASE);
        if (framed) drawFramedGrid(ctx, people, BASE - 40);
        drawLogo(ctx, logo, W / 2, 92, 140);

        const CX = W / 2;
        centerText(ctx, `★  ${entryWord()}  ★`, CX, 912, { size: 38, maxW: 700, spacing: 3 });
        const name = bigTeamName(teamId);
        const stripe = ctx.createLinearGradient(0, 0, W, 0);
        stripe.addColorStop(0, 'rgba(255,255,255,0)'); stripe.addColorStop(0.5, 'rgba(255,255,255,.20)'); stripe.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = stripe; ctx.fillRect(0, 932, W, 92);
        centerText(ctx, name, CX, 1010, { size: 92, maxW: 960, fill: 'gold', spacing: 2 });
        centerText(ctx, 'CHÍNH THỨC THAM GIA', CX, 1070, { size: 44, maxW: 900, spacing: 2, fill: '#D3E34A' });
        centerText(ctx, upper(MLP_EVENT_TITLE), CX, 1128, { size: 58, maxW: 960 });

        // Băng thể thức
        const fmt = formatName();
        if (fmt) {
            const label = `THỂ THỨC: ${fmt}`;
            ctx.font = `700 38px ${POSTER}`;
            const bw = Math.min(860, ctx.measureText(label).width + 130), bx = CX - bw / 2, by = 1150, bh = 56;
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.moveTo(bx, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw - 24, by + bh / 2); ctx.lineTo(bx + bw, by + bh);
            ctx.lineTo(bx, by + bh); ctx.lineTo(bx + 24, by + bh / 2); ctx.closePath(); ctx.fill();
            centerText(ctx, label, CX, by + 42, { size: 38, maxW: bw - 80, fill: `rgb(${NAVY})`, shadow: false });
        }

        // Thời gian, địa điểm (trái) và mã QR trang giải (phải)
        const QS = 116, qx = W - 40 - QS, qy = H - 24 - QS;
        const info = whenWhere();
        info.forEach((t, i) => {
            const label = info.length === 2 ? ['THỜI GIAN', 'ĐỊA ĐIỂM'][i] : (MLP_EVENT_DATE ? 'THỜI GIAN' : 'ĐỊA ĐIỂM');
            const ly = info.length === 2 ? 1262 + i * 48 : 1286;
            ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
            ctx.font = `700 22px ${TEXT}`; ctx.fillStyle = '#FFE27A';
            ctx.fillText(label, 44, ly);
            fitCanvasFont(ctx, t, 420, 28, 18, 700, TEXT);
            ctx.fillStyle = '#fff';
            ctx.fillText(t, 188, ly, 420);
        });
        if (window.qrcode) {
            const { n, isDark } = buildQrMatrix(eventUrl());
            canvasRoundRect(ctx, qx - 232, qy + 16, 250, QS - 32, 16);
            ctx.fillStyle = `rgb(${NAVY})`; ctx.fill();
            centerText(ctx, 'QUÉT MÃ QR', qx - 118, qy + 56, { size: 36, maxW: 200, shadow: false });
            centerText(ctx, 'Xem đội, lịch đấu, tỷ số', qx - 118, qy + 82, { size: 18, maxW: 206, font: TEXT, weight: 600, shadow: false });
            canvasRoundRect(ctx, qx, qy, QS, QS, 12);
            ctx.fillStyle = '#fff'; ctx.fill();
            const cell = Math.floor((QS - 14) / n), o = (QS - cell * n) / 2;
            ctx.fillStyle = '#000';
            for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (isDark(r, c)) ctx.fillRect(Math.round(qx + o) + c * cell, Math.round(qy + o) + r * cell, cell, cell);
        }
        return { canvas, cutFailed };
    }

    // ---------- Cửa sổ xem & tải ảnh ----------
    let current = '', turn = 0;
    const files = {}; // coDong | raMat → { file, url }

    function modal() {
        let box = document.getElementById('team-poster-modal');
        if (box) return box;
        const panel = (key, title) => `
            <div data-poster="${key}" class="space-y-2.5">
                <h4 class="font-bold text-sm text-slate-900">${title}</h4>
                <div class="relative rounded-2xl overflow-hidden bg-slate-100 border border-slate-200" style="aspect-ratio:4/5">
                    <img alt="${title}" class="w-full h-full block hidden">
                    <p data-status role="status" class="absolute inset-0 flex items-center justify-center text-center p-6 text-sm font-semibold text-slate-600"></p>
                </div>
                <div class="flex gap-2">
                    <a data-download href="#" download class="flex-1 py-3 rounded-2xl btn-td-orange text-center font-extrabold text-sm shadow pointer-events-none opacity-40">⬇️ Tải ảnh</a>
                    <button type="button" data-share class="hidden flex-1 py-3 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-extrabold text-sm">📤 Chia sẻ</button>
                </div>
            </div>`;
        box = document.createElement('div');
        box.id = 'team-poster-modal';
        box.className = 'hidden fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-labelledby', 'team-poster-title');
        box.innerHTML = `
            <div class="w-full max-w-3xl bg-white rounded-3xl p-4 sm:p-6 space-y-4 max-h-[96vh] overflow-y-auto shadow-2xl">
                <div class="flex items-center justify-between gap-2">
                    <h3 id="team-poster-title" class="font-display font-extrabold text-lg text-slate-900">Ảnh đội để đăng Zalo, Facebook</h3>
                    <button type="button" data-close aria-label="Đóng" class="w-10 h-10 shrink-0 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">✕</button>
                </div>
                <div class="flex flex-col sm:flex-row sm:items-center gap-3">
                    <select data-team aria-label="Chọn đội" class="w-full sm:flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900"></select>
                    <label class="inline-flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" data-real class="w-5 h-5 accent-teal-700"> Dùng ảnh thật của VĐV</label>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    ${panel('coDong', 'Ảnh cổ động')}
                    ${panel('raMat', 'Ảnh ra mắt đội')}
                </div>
                <p class="text-sm text-slate-600">Trên điện thoại, nhấn giữ vào ảnh rồi chọn <strong>Lưu ảnh</strong> cũng được.</p>
            </div>`;
        document.body.appendChild(box);
        box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) close(); });
        box.querySelector('[data-team]').addEventListener('change', (e) => { current = e.target.value; paint(); });
        box.querySelector('[data-real]').addEventListener('change', () => paint(['raMat']));
        box.querySelectorAll('[data-poster]').forEach(el => {
            el.querySelector('[data-share]').addEventListener('click', () => share(el.dataset.poster));
        });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
        return box;
    }

    function setStatus(key, text) {
        const el = modal().querySelector(`[data-poster="${key}"]`);
        el.querySelector('img').classList.add('hidden');
        el.querySelector('[data-status]').textContent = text;
        el.querySelector('[data-share]').classList.add('hidden');
        const dl = el.querySelector('[data-download]');
        dl.removeAttribute('href');
        dl.classList.add('pointer-events-none', 'opacity-40');
        if (files[key]) { URL.revokeObjectURL(files[key].url); delete files[key]; }
    }

    async function show(key, canvas, name, myTurn) {
        const blob = await new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.93));
        const src = await blobToDataUrl(blob); // trình duyệt trong Zalo chỉ nhấn giữ lưu được ảnh dạng data URL
        if (myTurn !== turn) return;
        const el = modal().querySelector(`[data-poster="${key}"]`);
        const file = new File([blob], name, { type: 'image/jpeg' });
        files[key] = { file, url: URL.createObjectURL(blob) };
        const img = el.querySelector('img');
        img.src = src; img.classList.remove('hidden');
        el.querySelector('[data-status]').textContent = '';
        const dl = el.querySelector('[data-download]');
        dl.href = files[key].url; dl.download = name;
        dl.classList.remove('pointer-events-none', 'opacity-40');
        const canShare = Boolean(navigator.canShare && navigator.canShare({ files: [file] }));
        el.querySelector('[data-share]').classList.toggle('hidden', !canShare);
    }

    async function paint(keys = ['coDong', 'raMat']) {
        const box = modal(), myTurn = ++turn, teamId = current;
        const general = teamId === GENERAL;
        const slug = general ? 'Giai' : slugAscii((appState.teams[teamId] || {}).name);
        // Đổi lựa chọn khi ảnh kia chưa xong thì vẽ lại cả ảnh đó
        if (!files.coDong && !keys.includes('coDong')) keys = ['coDong', ...keys];
        keys.forEach(k => setStatus(k, 'Đang tạo ảnh…'));
        const fail = (key) => (err) => {
            console.error('Poster error:', err);
            if (myTurn === turn) setStatus(key, '⚠️ Chưa tạo được ảnh. Hãy đóng và mở lại cửa sổ này.');
        };
        if (keys.includes('coDong')) {
            await renderCoDong(teamId).then(c => show('coDong', c, `Co-dong-${slug}.jpg`, myTurn)).catch(fail('coDong'));
        }
        if (myTurn !== turn || !keys.includes('raMat')) return;
        if (general) { setStatus('raMat', 'Chọn một đội ở trên để tạo ảnh ra mắt đội.'); return; }
        if (!membersOf(teamId).length) { setStatus('raMat', 'Đội này chưa có VĐV.'); return; }
        const real = box.querySelector('[data-real]').checked;
        if (real) setStatus('raMat', 'Đang tách nền ảnh VĐV… Lần đầu có thể mất khoảng nửa phút.');
        await renderRaMat(teamId, { real }).then(async ({ canvas, cutFailed }) => {
            await show('raMat', canvas, `Ra-mat-${slug}.jpg`, myTurn);
            if (cutFailed && myTurn === turn) showToast('Máy này chưa tách được nền ảnh, đã dùng ảnh khung tròn.');
        }).catch(fail('raMat'));
    }

    async function share(key) {
        if (!files[key]) return;
        try { await navigator.share({ files: [files[key].file], title: MLP_EVENT_TITLE }); }
        catch (err) { if (err?.name !== 'AbortError') showToast('Máy chưa hỗ trợ chia sẻ ảnh. Hãy nhấn giữ ảnh để lưu.'); }
    }

    function open(teamId) {
        if (!isBtcMode()) { showToast('🔒 Chỉ BTC mới xuất được ảnh đội.'); return; }
        if (!hasTeams()) { showToast('Chưa có danh sách đội. BTC xếp đội xong mới xuất được ảnh.'); return; }
        const box = modal(), ids = teamIds();
        current = ids.includes(teamId) ? teamId : ids[0];
        const sel = box.querySelector('[data-team]');
        sel.replaceChildren(...ids.map(id => new Option(appState.teams[id].name, id)), new Option('Ảnh cổ động chung cho cả giải', GENERAL));
        sel.value = current;
        box.classList.remove('hidden');
        paint();
    }
    function close() {
        turn++;
        document.getElementById('team-poster-modal')?.classList.add('hidden');
    }

    window.TeamPosters = { open, close, hasTeams, renderCoDong, renderRaMat };
})();
