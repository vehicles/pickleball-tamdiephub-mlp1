// ==================== ẢNH ĐỘI ĐỂ ĐĂNG ZALO / FACEBOOK ====================
// Sau khi có danh sách đội: mỗi đội xuất được 2 ảnh 1620×2025 (vẽ theo khung 1080×1350 rồi nhân SCALE).
//   1. Ảnh cổ động "Mang màu áo ... đến giải"
//      Đội từ WIDE_FROM người: ảnh 2 mặc định khổ ngang (BTC đổi được Dọc / Ngang) 2430×1620 để mặt không bị nhỏ và che nhau.
//   2. Ảnh ra mắt đội: ảnh VĐV ghép liền không khung (mặc định), ảnh VĐV trong khung, tách nền, hoặc hình người màu đen có dấu ?
// Mọi chữ lấy từ giải đang mở. Ảnh VĐV được tách nền ngay trên máy người dùng, không gửi đi đâu.
(function () {
    const W = 1080, H = 1350, SCALE = 1.5;
    // Ảnh VĐV lưu tối đa 400 px: chỉ phóng to thêm tới mức này so với ảnh gốc để không bị nhòe
    // (người đứng xa, mặt quá nhỏ thì cho tới FAR_ZOOM và nhắc BTC đổi ảnh)
    const MAX_ZOOM = 1.25, FAR_ZOOM = 1.8, CUT_ZOOM = 2.4, CUT_MAX = 5.5;
    const WIDE_FROM = 8;
    const GENERAL = '__giai__';
    const POSTER = '"Barlow Condensed", "Be Vietnam Pro", "Arial Narrow", Arial, sans-serif';
    const TEXT = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
    // Bảng màu của thẻ VĐV: teal chính, teal sáng, teal đậm; chữ vàng, nhãn cam
    const MAIN = '0,113,116', LIGHT = '0,151,156', DEEP = '0,74,77';
    const LOGO = 'td_hub-removebg-preview.png';
    const CO_DONG_BG = 'poster-co-dong.jpg?v=4';
    const TEAM_BG = 'poster-ra-mat.jpg?v=3';
    // Hình người màu đen (cao 1,3 m tính từ đùi lên đỉnh đầu): nam 0 và 2, nữ 1 và 3
    const FIGURES = [0, 1, 2, 3].map(i => `poster-nguoi-${i}.webp?v=1`);
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
    const MP_MODELS = 'https://storage.googleapis.com/mediapipe-models';
    const MP_TIMEOUT = 40000;
    const TFJS = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';
    const AI_WEIGHTS = 'ai-lam-net.bin?v=1';

    // ---------- Dữ liệu của giải ----------
    const upper = (s) => String(s || '').normalize('NFC').trim().toUpperCase();
    const teamIds = () => (appState.teamsArranged ? Object.keys(appState.teams || {}) : []);
    const hasTeams = () => teamIds().length >= 2;
    const membersOf = (id) => appState.athletes
        .filter(a => a.teamId === id && !a.pendingApproval)
        .sort((a, b) => a.order - b.order);
    const orients = {}; // đội → 'ngang' | 'doc' do BTC chọn; chưa chọn thì theo số VĐV
    const isWide = (id) => (orients[id] ? orients[id] === 'ngang' : membersOf(id).length >= WIDE_FROM);
    // "Đội 1 · Tam Điệp Xanh" → tên lớn "TAM ĐIỆP XANH"
    function bigTeamName(id) {
        const full = String((appState.teams[id] || {}).name || '').trim();
        const m = full.match(/^đội\s*\d+\s*[·\-–:|]\s*(.+)$/iu);
        return upper(m ? m[1] : full);
    }
    const fmtKey = () => (window.TDF ? TDF.getFormat() : 'mlp_wave');
    const formatName = () => {
        const f = window.TDF && TDF.FORMATS[fmtKey()];
        return f ? upper(f.name) : '';
    };
    // Mã QR mở thẳng trang điều hành: khách xem lịch và tỷ số, BTC và trọng tài đăng nhập thì chấm được
    const eventUrl = () => `${PUBLIC_MLP_URL}${MLP_EVENT_ID ? `?giai=${encodeURIComponent(MLP_EVENT_ID)}` : ''}#dieu-hanh`;

    // ---------- Công cụ vẽ ----------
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
        g.addColorStop(0, '#FFF27A'); g.addColorStop(0.45, '#FFE53B'); g.addColorStop(1, '#FFC21A');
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
        if (shadow) { ctx.shadowColor = 'rgba(0,30,32,.55)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4; }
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
        const [bg, logo] = await Promise.all([loadCanvasImage(CO_DONG_BG), loadCanvasImage(LOGO), loadPosterFonts()]);
        const [canvas, ctx] = posterFrame(SCALE);
        ctx.fillStyle = `rgb(${MAIN})`; ctx.fillRect(0, 0, W, POSTER_KIT.H);
        if (bg) drawCover(ctx, bg, 0, 0, W, POSTER_KIT.H);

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
        drawPosterFooter(ctx);
        return canvas;
    }

    // ---------- Tách nền ảnh VĐV ----------
    // Tải một lần rồi dùng lại; lỗi hoặc quá giờ thì lần sau tải lại
    function once(load, timeout) {
        let promise = null;
        return () => {
            if (!promise) {
                const late = new Promise((_, reject) => setTimeout(() => reject(new Error('vision timeout')), timeout));
                promise = Promise.race([load(), late]).catch(err => { promise = null; throw err; });
            }
            return promise;
        };
    }
    const loadMp = once(async () => {
        const v = await import(`${MP}/vision_bundle.mjs`);
        return { v, files: await v.FilesetResolver.forVisionTasks(`${MP}/wasm`) };
    }, MP_TIMEOUT);
    const mpBase = (path) => ({ modelAssetPath: `${MP_MODELS}/${path}`, delegate: 'CPU' });
    const loadFaces = once(async () => {
        const { v, files } = await loadMp();
        return v.FaceDetector.createFromOptions(files, {
            baseOptions: mpBase('face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite'),
            runningMode: 'IMAGE'
        });
    }, MP_TIMEOUT);
    // Bản nhiều lớp (16 MB) phân biệt tóc, mặt, da, quần áo nên giữ đủ người; không tải được thì dùng bản nhẹ
    const loadSegmenter = once(async () => {
        const { v, files } = await loadMp();
        const create = (path) => v.ImageSegmenter.createFromOptions(files, {
            baseOptions: mpBase(path), runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false
        });
        const light = () => create('image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite');
        const full = create('image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite');
        full.catch(() => {});
        return Promise.race([full, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 45000))]).catch(light);
    }, MP_TIMEOUT + 30000);
    // Độ chắc chắn "là người" của từng điểm ảnh, 0..1, cỡ w × h
    function personMask(segmenter, src, w, h) {
        const res = segmenter.segment(src), masks = res.confidenceMasks;
        const many = masks.length > 2, mask = many ? masks[0] : masks[masks.length - 1];
        const out = resizeMask(mask.getAsFloat32Array(), mask.width, mask.height, w, h);
        if (many) for (let i = 0; i < out.length; i++) out[i] = 1 - out[i]; // lớp 0 là nền
        res.close();
        return out;
    }

    const biggestFace = (detector, img) => (detector.detect(img).detections || [])
        .map(d => d.boundingBox).filter(Boolean)
        .sort((a, b) => b.width * b.height - a.width * a.height)[0] || null;

    // Vị trí khuôn mặt { x, y, h } theo toạ độ ảnh gốc; null nếu không thấy mặt
    const faceCache = new WeakMap();
    async function findFace(photo) {
        if (faceCache.has(photo)) return faceCache.get(photo);
        const detector = await loadFaces();
        const k = Math.min(1, 640 / Math.max(photo.width, photo.height));
        const [small, sctx] = newCanvas(Math.round(photo.width * k), Math.round(photo.height * k));
        sctx.drawImage(photo, 0, 0, small.width, small.height);
        const box = biggestFace(detector, small);
        const face = box ? { x: (box.originX + box.width / 2) / k, y: (box.originY + box.height / 2) / k, h: box.height / k } : null;
        faceCache.set(photo, face);
        return face;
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

    function resizeMask(data, mw, mh, w, h) {
        const out = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
            const fy = Math.max(0, Math.min(mh - 1, (y + 0.5) * mh / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(mh - 1, y0 + 1), ty = fy - y0;
            for (let x = 0; x < w; x++) {
                const fx = Math.max(0, Math.min(mw - 1, (x + 0.5) * mw / w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(mw - 1, x0 + 1), tx = fx - x0;
                out[y * w + x] = (data[y0 * mw + x0] * (1 - tx) + data[y0 * mw + x1] * tx) * (1 - ty)
                    + (data[y1 * mw + x0] * (1 - tx) + data[y1 * mw + x1] * tx) * ty;
            }
        }
        return out;
    }
    // Trung bình ô vuông bán kính r (cộng dồn theo hàng rồi theo cột)
    function boxMean(src, w, h, r) {
        const pass = (a, n, lines, step, jump) => {
            const out = new Float32Array(a.length);
            for (let l = 0; l < lines; l++) {
                const o = l * jump;
                let sum = 0, cnt = 0;
                for (let i = 0; i < Math.min(r, n); i++) { sum += a[o + i * step]; cnt++; }
                for (let i = 0; i < n; i++) {
                    if (i + r < n) { sum += a[o + (i + r) * step]; cnt++; }
                    if (i - r - 1 >= 0) { sum -= a[o + (i - r - 1) * step]; cnt--; }
                    out[o + i * step] = sum / cnt;
                }
            }
            return out;
        };
        return pass(pass(src, w, h, 1, w), h, w, w, 1);
    }
    const step = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
    // Bám mép mặt nạ theo đường nét thật của ảnh (guided filter), để tóc và vai không bị răng cưa
    function refineMask(rgba, mask, w, h) {
        const n = w * h, r = Math.max(3, Math.round(Math.max(w, h) / 90)), eps = 0.002;
        const I = new Float32Array(n), II = new Float32Array(n), IP = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            I[i] = (rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114) / 255;
            II[i] = I[i] * I[i]; IP[i] = I[i] * mask[i];
        }
        const mI = boxMean(I, w, h, r), mP = boxMean(mask, w, h, r), mII = boxMean(II, w, h, r), mIP = boxMean(IP, w, h, r);
        const A = new Float32Array(n), B = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            A[i] = (mIP[i] - mI[i] * mP[i]) / (mII[i] - mI[i] * mI[i] + eps);
            B[i] = mP[i] - A[i] * mI[i];
        }
        const mA = boxMean(A, w, h, r), mB = boxMean(B, w, h, r), out = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            // Chỉ dò mép ở vùng chưa chắc chắn; bên trong người luôn đặc, ngoài hẳn thì bỏ
            const sure = step((mask[i] - 0.62) / 0.26), maybe = step((mask[i] - 0.22) / 0.2);
            const edge = step((mA[i] * I[i] + mB[i] - 0.35) / 0.4);
            out[i] = Math.max(sure, edge * maybe);
        }
        return out;
    }
    // Bỏ người và vật đứng rời phía sau: chỉ giữ mảng liền với khuôn mặt (không thấy mặt thì giữ mảng lớn nhất)
    function keepMainPerson(mask, w, h, box) {
        const label = new Int32Array(w * h), stack = new Int32Array(w * h), sizes = [0];
        for (let s = 0; s < mask.length; s++) {
            if (label[s] || mask[s] < 0.4) continue;
            const id = sizes.length;
            let n = 0, count = 0;
            stack[n++] = s; label[s] = id;
            while (n) {
                const i = stack[--n], x = i % w;
                count++;
                for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
                    if (j >= 0 && j < mask.length && !label[j] && mask[j] >= 0.4) { label[j] = id; stack[n++] = j; }
                }
            }
            sizes.push(count);
        }
        const face = box ? label[Math.round(box.originY + box.height / 2) * w + Math.round(box.originX + box.width / 2)] : 0;
        const keep = face || sizes.indexOf(Math.max(...sizes));
        for (let i = 0; i < mask.length; i++) if (label[i] && label[i] !== keep) mask[i] = 0;
    }
    // Viền bán trong suốt còn ám màu nền cũ: lấy màu của phần người ở ngay cạnh
    function cleanEdges(px, alpha, w, h) {
        const n = w * h, r = Math.max(2, Math.round(Math.max(w, h) / 130));
        const solid = Float32Array.from(alpha, a => (a > 0.97 ? 1 : 0)), weight = boxMean(solid, w, h, r);
        for (let c = 0; c < 3; c++) {
            const v = new Float32Array(n);
            for (let i = 0; i < n; i++) v[i] = solid[i] * px[i * 4 + c];
            const m = boxMean(v, w, h, r);
            for (let i = 0; i < n; i++) if (!solid[i] && alpha[i] > 0 && weight[i] > 0.02) {
                const k = 1 - alpha[i] * 0.5;
                px[i * 4 + c] = px[i * 4 + c] * (1 - k) + (m[i] / weight[i]) * k;
            }
        }
        for (let i = 0; i < n; i++) px[i * 4 + 3] = alpha[i] * 255;
    }

    // ---------- AI làm nét ảnh VĐV ----------
    // Mạng Real-ESRGAN (realesr-general-x4v3, giấy phép BSD-3) chạy bằng WebGL ngay trên máy người dùng, ảnh không gửi đi đâu.
    // Chỉ làm rõ các điểm ảnh đã có, không vẽ lại người. Ảnh nét để riêng trong `sharper`: khuôn cắt và cách xếp người
    // vẫn tính theo ảnh gốc, nên bật hay tắt AI thì bố cục vẫn y nguyên.
    const AI_MAX = 800, AI_TILE = 224, AI_PAD = 12, AI_MIX = 0.8, AI_SLOW = 20000;
    const sharper = new WeakMap(), sharpBySrc = new Map(); // ảnh gốc hoặc ảnh đã tách nền → canvas nét, to gấp 2-3 lần
    let aiTooSlow = false; // máy quá yếu: lần vẽ sau bỏ qua ngay, khỏi chờ lại
    const loadSharpener = once(async () => {
        if (!window.tf) await new Promise((resolve, reject) => {
            const el = document.createElement('script');
            el.src = TFJS; el.crossOrigin = 'anonymous';
            el.onload = resolve; el.onerror = () => { el.remove(); reject(new Error('tfjs')); };
            document.head.append(el);
        });
        const tf = window.tf;
        if (!await tf.setBackend('webgl').catch(() => false)) throw new Error('no webgl'); // chạy bằng CPU quá chậm
        await tf.ready();
        tf.env().set('WEBGL_DELETE_TEXTURE_THRESHOLD', 0); // trả bộ nhớ ngay, iPhone rất ít bộ nhớ đồ hoạ
        const res = await fetch(AI_WEIGHTS);
        if (!res.ok) throw new Error('weights');
        const half = new Uint16Array(await res.arrayBuffer());
        const all = Float32Array.from(half, (v) => {
            const e = (v >> 10) & 31, m = v & 1023;
            return (v & 32768 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24);
        });
        let at = 0;
        const take = (...shape) => { const n = shape.reduce((a, b) => a * b, 1), t = tf.tensor(all.subarray(at, at + n), shape); at += n; return t; };
        // 33 lớp tích chập kèm PReLU rồi một lớp cuối cho ra 4 × 4 điểm ảnh × 3 màu
        const layers = Array.from({ length: 34 }, (_, i) => {
            const last = i === 33;
            return { w: take(3, 3, i ? 64 : 3, last ? 48 : 64), b: take(last ? 48 : 64), a: last ? null : take(1, 1, 64) };
        });
        if (at !== all.length) throw new Error('weights');
        // Trả bộ nhớ sau từng lớp: giữ hết các lớp cùng lúc tốn hơn 600 MB
        return (input, size) => layers.reduce((x, { w, b, a }) => {
            const y = tf.tidy(() => {
                const z = tf.add(tf.conv2d(x, w, 1, 'same'), b);
                return a ? tf.prelu(z, a) : z;
            });
            x.dispose();
            return y;
        }, tf.tensor4d(input, [1, size, size, 3]));
    }, 60000);

    async function sharpenWithAi(photo) {
        if (sharper.has(photo)) return;
        const key = /^data:/.test(photo.src || '') ? photo.src : '';
        const hit = key && sharpBySrc.get(key);
        if (hit) { sharper.set(photo, hit); return; }
        const w = photo.width, h = photo.height;
        if (!w || !h || Math.max(w, h) > AI_MAX) return; // ảnh lớn đã đủ nét
        if (aiTooSlow) throw new Error('too slow');
        const run = await loadSharpener();
        const [src, sctx] = newCanvas(w, h);
        sctx.drawImage(photo, 0, 0);
        const px = sctx.getImageData(0, 0, w, h).data;
        const up = Math.max(w, h) > 500 ? 2 : 3, inner = AI_TILE - AI_PAD * 2;
        const [out, octx] = newCanvas(w * up, h * up);
        const clamp = (v, max) => Math.max(0, Math.min(max, v));
        const input = new Float32Array(AI_TILE * AI_TILE * 3);
        for (let ty = 0; ty < h; ty += inner) for (let tx = 0; tx < w; tx += inner) {
            for (let y = 0, i = 0; y < AI_TILE; y++) for (let x = 0; x < AI_TILE; x++) {
                const o = (clamp(ty + y - AI_PAD, h - 1) * w + clamp(tx + x - AI_PAD, w - 1)) * 4;
                input[i++] = px[o] / 255; input[i++] = px[o + 1] / 255; input[i++] = px[o + 2] / 255;
            }
            const started = Date.now(), res = run(input, AI_TILE);
            const v = await res.data();
            res.dispose();
            if (Date.now() - started > AI_SLOW) { aiTooSlow = true; throw new Error('too slow'); }
            const tw = Math.min(inner, w - tx), th = Math.min(inner, h - ty);
            const part = new ImageData(tw * 4, th * 4);
            for (let y = 0; y < th * 4; y++) for (let x = 0; x < tw * 4; x++) {
                const at = (((y >> 2) + AI_PAD) * AI_TILE + (x >> 2) + AI_PAD), sub = (y & 3) * 4 + (x & 3), o = (y * tw * 4 + x) * 4;
                for (let c = 0; c < 3; c++) part.data[o + c] = (v[at * 48 + c * 16 + sub] + input[at * 3 + c]) * 255;
                part.data[o + 3] = 255;
            }
            if (!Number.isFinite(v[0])) throw new Error('webgl output');
            const [tile, tctx] = newCanvas(tw * 4, th * 4);
            tctx.putImageData(part, 0, 0);
            octx.drawImage(tile, tx * up, ty * up, tw * up, th * up);
            tile.width = tile.height = 0;
        }
        octx.globalAlpha = 1 - AI_MIX; // giữ lại chút chất da thật
        octx.drawImage(src, 0, 0, out.width, out.height);
        sharper.set(photo, out);
        if (key) {
            sharpBySrc.set(key, out);
            if (sharpBySrc.size > 16) sharpBySrc.delete(sharpBySrc.keys().next().value);
        }
    }
    // Ảnh đã tách nền: lấy điểm ảnh từ bản nét, giữ nguyên đường viền đã tách
    function sharpenCutout(photo, img) {
        const hd = sharper.get(photo);
        if (!hd || sharper.has(img)) return;
        const [body, bctx] = newCanvas(hd.width, hd.height), [out, octx] = newCanvas(hd.width, hd.height);
        bctx.drawImage(hd, 0, 0);
        bctx.globalCompositeOperation = 'destination-in';
        bctx.drawImage(img, 0, 0, hd.width, hd.height);
        octx.drawImage(img, 0, 0, hd.width, hd.height);
        octx.globalCompositeOperation = 'source-atop';
        octx.drawImage(body, 0, 0);
        body.width = body.height = 0;
        sharper.set(img, out);
    }

    // Ảnh đã tách nền giữ trong phiên: theo đối tượng ảnh, và theo chuỗi ảnh với ảnh lưu trong dữ liệu giải
    const cutoutCache = new WeakMap(), cutoutBySrc = new Map();
    // Trả về { img, face:{x,y,h} } theo toạ độ của img; null nếu ảnh không có người
    // Người đứng xa, mặt quá nhỏ để nhận ra: cắt riêng phần đầu, phóng lên rồi tìm lại
    function farFace(faces, src, alpha, top) {
        const w = src.width, h = src.height;
        let sum = 0, n = 0;
        for (let y = top; y < Math.min(h, top + h * 0.12); y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 0.5) { sum += x; n++; }
        const cx = n ? sum / n : w / 2;
        for (const part of [0.3, 0.45, 0.6]) {
            const size = Math.min(w, h) * part;
            const x = Math.max(0, Math.min(w - size, cx - size / 2)), y = Math.max(0, Math.min(h - size, top - size * 0.15));
            const [crop, cctx] = newCanvas(512, 512);
            cctx.drawImage(src, x, y, size, size, 0, 0, 512, 512);
            const b = biggestFace(faces, crop), k = size / 512;
            if (b) return { originX: x + b.originX * k, originY: y + b.originY * k, width: b.width * k, height: b.height * k };
        }
        return null;
    }
    async function cutout(photo) {
        const hit = cutoutCache.get(photo) || cutoutBySrc.get(photo.src);
        if (hit !== undefined) return hit;
        const [segmenter, faces] = await Promise.all([loadSegmenter(), loadFaces()]);
        const k = Math.min(1, 900 / Math.max(photo.width, photo.height));
        const w = Math.round(photo.width * k), h = Math.round(photo.height * k);
        const [src, sctx] = newCanvas(w, h);
        sctx.drawImage(photo, 0, 0, w, h);

        let box = biggestFace(faces, src);
        const raw = personMask(segmenter, src, w, h);
        keepMainPerson(raw, w, h, box);
        const alpha = refineMask(sctx.getImageData(0, 0, w, h).data, raw, w, h);
        let area = 0, top = h, left = 0, right = 0, topRun = 0;
        for (let i = 0; i < alpha.length; i++) {
            if (alpha[i] <= 0.5) continue;
            area++;
            const x = i % w, yy = (i - x) / w;
            if (yy < top) top = yy;
            if (yy < 2) topRun++;
            if (x < 2) left++;
            if (x > w - 3) right++;
        }
        // Mặt nhỏ thì khung nhận diện hay bị rộng: tìm lại trên phần đầu đã phóng lên
        if (area && (!box || box.height < h * 0.18)) box = farFace(faces, src, alpha, top) || box;
        let out = null;
        if (area / alpha.length > 0.06) {
            const image = sctx.getImageData(0, 0, w, h);
            cleanEdges(image.data, alpha, w, h);
            sctx.putImageData(image, 0, 0);
            sctx.globalCompositeOperation = 'destination-in';
            // Người bị cắt ở mép trên, trái, phải của ảnh: chỉ làm mềm vài điểm ảnh cho đỡ gắt, không làm mờ người.
            // Đáy ảnh để nguyên, hàng dưới hoặc dải tên đội che đi
            const soften = (x0, y0, x1, y1) => {
                const g = sctx.createLinearGradient(x0, y0, x1, y1);
                g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
                sctx.fillStyle = g; sctx.fillRect(0, 0, w, h);
            };
            if (topRun > w * 0.06) soften(0, 0, 0, h * 0.015);
            if (left > h * 0.08) soften(0, 0, w * 0.015, 0);
            if (right > h * 0.08) soften(w, 0, w * 0.985, 0);
            sctx.globalCompositeOperation = 'source-over';
            const face = box
                ? { x: box.originX + box.width / 2, y: box.originY + box.height / 2, h: box.height }
                : { x: w / 2, y: top + h * 0.2, h: h * 0.3 };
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

    // Chia VĐV thành các hàng, hàng sau đông hơn để so le
    function groupRows(n) {
        if (n <= 3) return [n];
        const rows = n <= 9
            ? [Math.floor(n / 2) + 1, n - Math.floor(n / 2) - 1]
            : (() => { const back = Math.ceil(n / 3) + (n % 3 === 1 ? 0 : 1), mid = Math.ceil((n - back) / 2); return [back, mid, n - back - mid]; })();
        // Hàng trước luôn lẻ người để có đúng một người đứng giữa
        if (rows[rows.length - 1] % 2 === 0) {
            const less = rows[rows.length - 1] > 2;
            rows[rows.length - 1] += less ? -1 : 1; rows[0] += less ? 1 : -1;
        }
        return rows;
    }
    // Hình tam giác: 1 người ở đỉnh, mỗi hàng dưới đông hơn hàng trên. VD 6 người: 1-2-3, 7 người: 1-2-4
    function triangleRows(n) {
        const count = n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : n < 15 ? 4 : 5;
        if (count === 1) return [n];
        const rows = Array.from({ length: count }, (_, i) => i + 1);
        for (let left = n - count * (count + 1) / 2, r = count - 1; left > 0; left--, r = r > 1 ? r - 1 : count - 1) rows[r]++;
        return rows;
    }
    // Tam giác ngược: hàng trên đông nhất, 1 người đứng trước ở dưới cùng. VD 7 người: 4-2-1, 8 người: 5-2-1
    const flipRows = (n) => ({ 4: [3, 1], 5: [4, 1], 8: [5, 2, 1], 9: [6, 2, 1] })[n] || triangleRows(n).reverse();
    // Đưa người được chọn lên đỉnh. Không chọn thì lấy người có khuôn mặt nét nhất
    function placeTop(people, topId, flip) {
        const sharpness = (p) => (p.cut ? p.cut.face.h * p.photo.width / p.cut.img.width : 0);
        const star = people.find(p => p.ath.id === topId)
            || people.reduce((best, p) => (sharpness(p) > sharpness(best) ? p : best), people[0]);
        if (!star) return people;
        const rest = people.filter(p => p !== star);
        return flip ? [...rest, star] : [star, ...rest];
    }

    function drawCirclePhoto(ctx, photo, cx, cy, r) {
        ctx.save();
        ctx.shadowColor = 'rgba(0,30,32,.5)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 8;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = goldFill(ctx, cy - r, cy + r); ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.beginPath(); ctx.arc(cx, cy, r - Math.max(4, r * 0.05), 0, 7); ctx.clip();
        ctx.fillStyle = `rgb(${DEEP})`; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        if (photo) drawCover(ctx, photo, cx - r, cy - r, r * 2, r * 2);
        ctx.restore();
        if (!photo) drawQuestion(ctx, cx, cy, r * 1.3);
    }

    // Nhóm hình người màu đen: hàng sau cao hơn, đứng so le để thấy đủ dấu ?
    function drawFigureGroup(ctx, figures, people, bottom, rows, wide) {
        const width = wide ? POSTER_KIT_WIDE.W : W;
        const M = Math.min((wide ? [420, 330, 250] : [600, 420, 316])[rows.length - 1], (width - 80) / Math.max(...rows) / 0.44);
        let idx = 0;
        rows.forEach((count, r) => {
            const gap = Math.min(M * 0.74, (width - 100) / count);
            const top = bottom - M * 0.98 - (rows.length - 1 - r) * M * 0.58;
            const line = people.slice(idx, idx + count).map((p, i) => {
                const off = i - (count - 1) / 2;
                return { p, off: Math.abs(off), x: width / 2 + off * gap, top: top + (count > 1 ? M * 0.10 * Math.pow(Math.abs(off) / ((count - 1) / 2), 2) : 0) };
            });
            idx += count;
            line.sort((a, b) => b.off - a.off).forEach(({ p, x, top: y }) => drawFigure(ctx, figures, x, y, M, p.ath, p.i, r > 0));
            // Dấu ? vẽ sau cả hàng để vợt người bên cạnh không che mất
            line.forEach(({ x, top: y }) => figureQuestion(ctx, x, y, M));
        });
    }

    // Nhóm tách nền xếp hình tam giác, từ y = top tới dải tên đội ở y = bottom. F là chiều cao khuôn mặt
    // Tam giác ngược: hàng trên đông, một người đứng trước ở dưới cùng
    function drawTriangleFlip(ctx, figures, people, top, bottom, soft, wide) {
        const width = wide ? POSTER_KIT_WIDE.W : W, rows = flipRows(people.length), cx = width / 2;
        const FRONT = rows.length > 1 ? 1.18 : 1, BASE = 1.4;
        // Khoảng cách người trong hàng: hàng cùng chẵn lẻ với hàng trên thì giãn ra để đứng vào khe
        const spread = rows.map((count, r) => (r && count > 1 && count % 2 === rows[r - 1] % 2 ? count / (count - 1) : 1));
        const steps = rows.slice(1).map((count, r) => (count === 1 && rows[r] % 2 ? 1.8 : 1.05));
        const sum = steps.reduce((a, b) => a + b, 0);
        const F = Math.min(wide ? 150 : 175, (bottom - top) / (1 + sum + BASE), (width - 30) / ((rows[0] - 1) * 1.9 + 2.7));
        // Còn chỗ bề ngang thì đứng thưa ra, chữ V thoải hơn
        const GAP = rows[0] > 1 ? Math.min(2.5, ((width - 30) / F - 2.7) / (rows[0] - 1)) : 0;
        const y0 = bottom - F * (BASE + sum);
        // Có người đứng thẳng phía trước thì chân ảnh khuất sau người đó, không cần hạ xuống tới dải tên
        const behind = (x, r) => {
            let yy = y0;
            for (let q = 1; q < rows.length; q++) {
                yy += F * steps[q - 1];
                for (let i = 0; q > r && i < rows[q]; i++) if (Math.abs(cx + (i - (rows[q] - 1) / 2) * F * GAP * spread[q] - x) < F * 0.5) return yy + F * 0.9;
            }
            return Infinity;
        };
        let idx = 0, y = y0;
        rows.forEach((count, r) => {
            const size = r === rows.length - 1 ? F * FRONT : F;
            const line = people.slice(idx, idx + count).map((p, i) => ({ p, off: i - (count - 1) / 2 }));
            idx += count;
            line.sort((a, b) => Math.abs(b.off) - Math.abs(a.off)).forEach(({ p, off }) => {
                const x = cx + off * F * GAP * spread[r];
                drawPerson(ctx, figures, p, x, y, size, F * 0.9, r === rows.length - 1 ? bottom : Math.min(behind(x, r), y + F * 2.4), soft, r < rows.length - 1);
            });
            y += F * (steps[r] || 0);
        });
    }
    // Hai hàng so le: hàng sau đông hơn và nhấp nhô, hàng trước to hơn, che một phần thân hàng sau. VD 7 người: 4-3, 8 người: 5-3
    function drawStagger(ctx, figures, people, top, bottom, soft, wide, topId) {
        const width = wide ? POSTER_KIT_WIDE.W : W, n = people.length, cx = width / 2;
        const back = n < 3 ? 0 : Math.floor(n / 2) + 1, front = n - back;
        const FRONT = 1.14, STEP = wide ? 1.5 : 2, BASE = wide ? 1.75 : 2.05, HAIR = 0.9;
        const LIFT = back % 2 && front % 2 ? 0.6 : 0.3; // hai hàng cùng lẻ: người giữa hàng sau đứng thẳng sau người giữa hàng trước
        const F = Math.min(wide ? 165 : 190, (bottom - top) / (HAIR + (back ? LIFT + STEP : 0) + BASE),
            (width - 20) / ((Math.max(back, 1) - 1) * 1.5 + 2.5), (width - 20) / ((front - 1) * 2 + 2.9));
        const roomy = (count, min, max, side) => (count > 1 ? Math.max(min, Math.min(max, ((width - 40) / F - side) / (count - 1))) : 0);
        const backGap = roomy(back, 1.5, 2.1, 2.7), frontGap = roomy(front, 2, back % 2 === front % 2 ? 2.5 : backGap * 1.25, 3);
        // Người được chọn đứng giữa hàng trước. Không chọn thì lấy người có khuôn mặt nét nhất
        const [star, ...rest] = placeTop(people, topId);
        if (star) rest.splice(back + Math.floor((front - 1) / 2), 0, star);
        const yFront = bottom - F * BASE, yBack = yFront - F * STEP;
        const row = (list, gap, y, size, wave, cover, melt) => list
            .map((p, i) => ({ p, off: i - (list.length - 1) / 2 }))
            .sort((a, b) => Math.abs(b.off) - Math.abs(a.off))
            .forEach(({ p, off }) => {
                // Xen kẽ cao thấp cho tự nhiên, người giữa hàng sau cao nhất để không bị che
                const lift = wave && Math.round(Math.abs(off) * 2) % 4 < 2 ? F * (off ? 0.3 : LIFT) : 0;
                drawPerson(ctx, figures, p, cx + off * gap * F, y - lift, size, F * 0.7, cover, soft, melt);
            });
        row(rest.slice(0, back), backGap, yBack, F, true, yFront + F * 1.1, true);
        row(rest.slice(back), frontGap, yFront, F * (back ? FRONT : 1), false, bottom, false);
    }
    // Mép dưới của ảnh tan nhanh vào nền, dùng khi không có ai đứng trước che chân ảnh
    function meltFoot(img) {
        const c = document.createElement('canvas'), h = img.height;
        c.width = img.width; c.height = h;
        const m = c.getContext('2d'), g = m.createLinearGradient(0, h * 0.9, 0, h);
        m.drawImage(img, 0, 0);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
        m.globalCompositeOperation = 'destination-out'; m.fillStyle = g; m.fillRect(0, h * 0.9, c.width, h * 0.1 + 1);
        return c;
    }
    // Một người trong nhóm, y là đỉnh khuôn mặt. Thân ngắn thì hạ xuống tối đa maxDrop để chân ảnh khuất sau mốc cover
    function drawPerson(ctx, figures, p, x, y, size, maxDrop, cover, soft, melt) {
        if (!p.cut) {
            if (p.photo) drawCirclePhoto(ctx, p.photo, x, y + size * 0.1, size * 0.82);
            else {
                drawFigure(ctx, figures, x, y - size * 0.7, size * 4.4, p.ath, p.i);
                figureQuestion(ctx, x, y - size * 0.7, size * 4.4);
            }
            return;
        }
        const { img, face } = p.cut;
        // Mọi khuôn mặt cao bằng nhau, trừ khi phải phóng quá CUT_MAX lần
        const k = Math.min(size / face.h, CUT_MAX * p.photo.width / img.width / SCALE);
        if (k * SCALE * img.width / p.photo.width > CUT_ZOOM) soft.push(p.ath.id);
        // Ảnh chụp sát, thân ngắn: hạ người xuống để mép dưới của ảnh nằm sau hàng dưới hoặc dải tên đội
        const drop = Math.max(0, Math.min(maxDrop, cover - y - (img.height - face.y) * k));
        ctx.save();
        ctx.shadowColor = 'rgba(0,30,32,.5)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
        const pic = sharpen(img, k * SCALE, p.ai);
        ctx.drawImage(melt ? meltFoot(pic) : pic, x - face.x * k, y + drop - face.y * k, img.width * k, img.height * k);
        ctx.restore();
    }
    function drawTriangle(ctx, figures, people, top, bottom, soft, wide) {
        const width = wide ? POSTER_KIT_WIDE.W : W, rows = triangleRows(people.length);
        const TOP_SCALE = rows.length > 1 ? 1.18 : 1, GAP = wide ? 2.3 : 1.9, BASE = wide ? 1.2 : 1.35;
        // Hàng thẳng cột với hàng dưới thì đứng cao hơn, so le thì đứng sát hơn
        const steps = rows.slice(1).map((count, r) => (count % 2 === rows[r] % 2 ? (wide ? 1.45 : 1.5) : (wide ? 1.14 : 1.32)));
        const F = Math.min(wide ? 150 : 175,
            (bottom - top) / (TOP_SCALE + steps.reduce((a, b) => a + b, 0) + BASE),
            (width - 30) / ((Math.max(...rows) - 1) * GAP + 2.7));
        let idx = 0, y = bottom - F * (BASE + steps.reduce((a, b) => a + b, 0));
        rows.forEach((count, r) => {
            const last = r === rows.length - 1;
            const spread = !last && count > 1 && count % 2 === rows[r + 1] % 2 ? 1.2 : 1;
            const cover = last ? bottom : y + F * (steps[r] + 1.05); // từ đây trở xuống đã có hàng dưới hoặc dải tên che
            const size = r === 0 ? F * TOP_SCALE : F;
            const line = people.slice(idx, idx + count).map((p, i) => ({ p, off: i - (count - 1) / 2 }));
            idx += count;
            // Vẽ từ ngoài vào giữa để người giữa ở trên cùng
            line.sort((a, b) => Math.abs(b.off) - Math.abs(a.off)).forEach(({ p, off }) => {
                const x = width / 2 + off * F * GAP * spread;
                drawPerson(ctx, figures, p, x, y, size, F, cover, soft);
            });
            y += F * (steps[r] || 0);
        });
    }

    // ---------- Khung ảnh VĐV: mọi khuôn mặt cỡ bằng nhau, cùng độ cao ----------
    // Thử 1 đến 3 hàng, lấy cách cho khung lớn nhất. Khung gần vuông như ảnh gốc nên ít phải cắt và phóng to;
    // cao tối đa CARD_MAX để ảnh 400 px không bị mờ. Hàng trên đông hơn hoặc bằng hàng dưới
    const CARD_MAX = 400;
    function cardLayout(n, top, bottom, wide) {
        const width = wide ? POSTER_KIT_WIDE.W : W, gap = 18;
        const options = [1, 2, 3].filter(rows => rows <= n).map(rows => {
            const cols = Math.ceil(n / rows);
            const maxW = (width - 80 - gap * (cols - 1)) / cols;
            const h = Math.min(CARD_MAX, (bottom - top - gap * (rows - 1)) / rows, maxW / 0.66);
            return { rows, h, w: Math.min(maxW, h) };
        });
        const { rows, w, h } = options.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
        const counts = Array.from({ length: rows }, (_, i) => Math.floor(n / rows) + (i < n % rows ? 1 : 0));
        const y0 = (top + bottom - rows * h - (rows - 1) * gap) / 2;
        return { w, h, spots: counts.flatMap((count, r) => Array.from({ length: count }, (_, i) => ({
            x: width / 2 + (i - (count - 1) / 2) * (w + gap) - w / 2, y: y0 + r * (h + gap)
        }))) };
    }
    const isFar = (face, h) => Boolean(face) && face.h * MAX_ZOOM < h * SCALE * 0.22;
    // Vùng ảnh gốc { x, y, w, h } đưa vào khung w × h
    function cropFor(photo, face, w, h) {
        const ratio = w / h;
        const maxH = Math.min(photo.height, photo.width / ratio);
        // Mặt cao khoảng 40% khung, nhưng không cắt sát tới mức phải phóng to quá MAX_ZOOM
        const wantH = face ? face.h / 0.40 : maxH;
        const zoom = isFar(face, h) ? FAR_ZOOM : MAX_ZOOM;
        const ch = Math.min(maxH, Math.max(wantH, h * SCALE / zoom)), cw = ch * ratio;
        const cx = face ? face.x : photo.width / 2, cy = face ? face.y + ch * 0.06 : photo.height / 2;
        return {
            x: Math.max(0, Math.min(photo.width - cw, cx - cw / 2)),
            y: Math.max(0, Math.min(photo.height - ch, cy - ch / 2)), w: cw, h: ch
        };
    }
    // Thu ảnh lớn từng nửa một cho mịn, rồi làm nét nhẹ
    function sharpPhoto(photo, crop, pw, ph, ai) {
        let src = photo, { x, y, w, h } = crop;
        const hd = ai && pw > w ? sharper.get(photo) : null;
        if (hd) { const k = hd.width / photo.width; src = hd; x *= k; y *= k; w *= k; h *= k; }
        while (w > pw * 2) {
            const [half, hctx] = newCanvas(Math.round(w / 2), Math.round(h / 2));
            hctx.drawImage(src, x, y, w, h, 0, 0, half.width, half.height);
            src = half; x = 0; y = 0; w = half.width; h = half.height;
        }
        const [out, octx] = newCanvas(pw, ph);
        const zoom = pw / w;
        if (hd) octx.drawImage(src, x, y, w, h, 0, 0, pw, ph); // AI đã làm nét
        else if (zoom > 1.15) {
            const [part, pctx] = newCanvas(Math.round(w), Math.round(h));
            pctx.drawImage(src, x, y, w, h, 0, 0, part.width, part.height);
            octx.putImageData(lanczos(pctx.getImageData(0, 0, part.width, part.height), pw, ph), 0, 0);
            unsharp(octx, pw, ph, Math.min(0.9, 0.35 * zoom), Math.max(1, Math.round(zoom * 0.7)));
        } else {
            octx.drawImage(src, x, y, w, h, 0, 0, pw, ph);
            unsharp(octx, pw, ph, 0.5, 1);
        }
        return out;
    }
    // Đưa ảnh về đúng cỡ xuất ra rồi mới làm nét
    function sharpen(img, k, ai) {
        return sharpPhoto(img, { x: 0, y: 0, w: img.width, h: img.height }, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)), ai);
    }
    // Phóng ảnh bằng bộ lọc Lanczos: giữ nét hơn cách phóng có sẵn của trình duyệt. Màu nhân sẵn độ đục để mép không bị viền
    function lanczos(image, pw, ph) {
        const { width: w, height: h, data } = image;
        const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
        const weights = (from, to) => Array.from({ length: to }, (_, i) => {
            const c = (i + 0.5) * from / to - 0.5, first = Math.floor(c) - 2, ws = [];
            let sum = 0;
            for (let k = 0; k < 6; k++) { const d = c - first - k, v = Math.abs(d) < 3 ? sinc(d) * sinc(d / 3) : 0; ws.push(v); sum += v; }
            return ws.map((v, k) => [Math.max(0, Math.min(from - 1, first + k)), v / sum]);
        });
        const src = new Float32Array(data.length), mid = new Float32Array(pw * h * 4), out = new ImageData(pw, ph);
        for (let i = 0; i < data.length; i += 4) {
            const a = data[i + 3] / 255;
            src[i] = data[i] * a; src[i + 1] = data[i + 1] * a; src[i + 2] = data[i + 2] * a; src[i + 3] = data[i + 3];
        }
        weights(w, pw).forEach((ws, x) => {
            for (let y = 0; y < h; y++) for (let c = 0; c < 4; c++) {
                let v = 0;
                for (const [sx, k] of ws) v += src[(y * w + sx) * 4 + c] * k;
                mid[(y * pw + x) * 4 + c] = v;
            }
        });
        weights(h, ph).forEach((ws, y) => {
            for (let x = 0; x < pw; x++) {
                let r = 0, g = 0, b = 0, a = 0;
                for (const [sy, k] of ws) { const i = (sy * pw + x) * 4; r += mid[i] * k; g += mid[i + 1] * k; b += mid[i + 2] * k; a += mid[i + 3] * k; }
                const o = (y * pw + x) * 4, u = a > 1 ? 255 / a : 0;
                out.data[o] = r * u; out.data[o + 1] = g * u; out.data[o + 2] = b * u; out.data[o + 3] = a;
            }
        });
        return out;
    }
    // Làm nét độ sáng theo bán kính r (ảnh phóng càng to thì nét càng rộng); giới hạn để không viền trắng, bỏ qua nhiễu nhỏ
    function unsharp(octx, pw, ph, amount, r) {
        const image = octx.getImageData(0, 0, pw, ph), d = image.data, n = pw * ph, L = new Float32Array(n);
        for (let i = 0; i < n; i++) L[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
        const soft = boxMean(boxMean(L, pw, ph, r), pw, ph, r);
        for (let i = 0; i < n; i++) {
            if (d[i * 4 + 3] < 250) continue;
            const diff = L[i] - soft[i], add = Math.max(-26, Math.min(26, amount * diff * Math.min(1, Math.abs(diff) / 3)));
            d[i * 4] += add; d[i * 4 + 1] += add; d[i * 4 + 2] += add;
        }
        octx.putImageData(image, 0, 0);
    }
    function drawPhotoCard(ctx, figures, p, x, y, w, h) {
        const R = 20, B = 5;
        ctx.save();
        ctx.shadowColor = 'rgba(0,30,32,.55)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
        canvasRoundRect(ctx, x, y, w, h, R);
        ctx.fillStyle = goldFill(ctx, y, y + h); ctx.fill();
        ctx.restore();
        ctx.save();
        const ix = x + B, iy = y + B, iw = w - B * 2, ih = h - B * 2;
        canvasRoundRect(ctx, ix, iy, iw, ih, R - B); ctx.clip();
        const g = ctx.createLinearGradient(0, iy, 0, iy + ih);
        g.addColorStop(0, `rgb(${LIGHT})`); g.addColorStop(1, `rgb(${DEEP})`);
        ctx.fillStyle = g; ctx.fillRect(ix, iy, iw, ih);
        if (p.photo) {
            const pic = sharpPhoto(p.photo, cropFor(p.photo, p.face, iw, ih), Math.round(iw * SCALE), Math.round(ih * SCALE), p.ai);
            ctx.drawImage(pic, ix, iy, iw, ih);
        } else {
            const M = h * 1.02;
            drawFigure(ctx, figures, x + w / 2, y + h * 0.13, M, p.ath, p.i, true);
            figureQuestion(ctx, x + w / 2, y + h * 0.10, M);
        }
        // Tên VĐV trên dải tối ở chân khung
        const strip = ctx.createLinearGradient(0, iy + ih - h * 0.32, 0, iy + ih);
        strip.addColorStop(0, 'rgba(0,40,42,0)'); strip.addColorStop(0.62, 'rgba(0,40,42,.86)'); strip.addColorStop(1, 'rgba(0,40,42,.96)');
        ctx.fillStyle = strip; ctx.fillRect(ix, iy + ih - h * 0.32, iw, h * 0.32);
        const size = Math.max(22, Math.min(38, w * 0.145)), maxW = iw - 18;
        const lines = balanceLines(ctx, upper(p.ath.name), size, maxW, size * 0.82);
        lines.forEach((t, i) => centerText(ctx, t, x + w / 2, iy + ih - 14 - (lines.length - 1 - i) * size * 0.98, { size, maxW, shadow: false }));
        ctx.restore();
    }

    // ---------- Ảnh gốc ghép sát nhau, không khung: mép ảnh hoà vào nhau và vào nền như thẻ VĐV ----------
    const WALL_ZOOM = 2.5; // phóng tối đa để mặt người đứng xa không quá nhỏ; thẻ VĐV phóng 2,7 lần
    const wallNameSize = (w) => Math.max(26, Math.min(40, w * 0.14));
    // Đặt ảnh vào ô w × h (điểm ảnh thật): mặt ai cũng ở độ cao fy và cao khoảng faceH. minBottom: đáy ảnh ít nhất phải tới đây
    // Trả về vùng cắt của ảnh gốc, chiều cao vẽ ra và mức phóng
    function placeFace(photo, face, w, h, fy, faceH, minBottom, nameTop) {
        if (!face) face = { x: photo.width / 2, y: photo.height * 0.42, h: photo.height * 0.3 };
        let z = Math.min(faceH / face.h, WALL_ZOOM);
        z = Math.max(z, w / photo.width, minBottom / photo.height); // luôn kín bề ngang
        // Mặt nằm thấp trong ảnh gốc: phóng thêm một chút rồi kéo ảnh lên, miễn là tên không che cằm
        if (face.y * z > fy) z = Math.max(z, Math.min((minBottom - fy) / Math.max(1, photo.height - face.y), faceH * 1.1 / face.h));
        const chin = face.y + face.h * 0.58 - nameTop / z;
        const sy = Math.max(0, chin, Math.min(face.y - fy / z, photo.height - minBottom / z));
        const sw = w / z, sh = Math.min(photo.height - sy, h / z);
        return { crop: { x: Math.max(0, Math.min(photo.width - sw, face.x - sw / 2)), y: sy, w: sw, h: sh }, dh: Math.round(sh * z), z, chinY: (face.y + face.h * 0.55 - sy) * z };
    }
    // Chọn số hàng cho khuôn mặt to nhất; hàng ít người thì ảnh rộng ra cho kín chiều ngang
    function wallSpots(n, top, bottom, width) {
        const face = (rows) => Math.min((bottom - top) / rows * 0.45, width / Math.ceil(n / rows) * 0.6);
        const rows = [1, 2, 3].filter(r => r <= n).reduce((a, b) => (face(b) * 0.85 > face(a) ? b : a)); // thêm hàng chỉ khi mặt to lên rõ
        const h = (bottom - top) / rows;
        return Array.from({ length: rows }, (_, r) => {
            const count = Math.floor(n / rows) + (r < n % rows ? 1 : 0), w = Math.min(width / count, h * 1.6);
            return Array.from({ length: count }, (_, i) => ({ x: width / 2 + (i - count / 2) * w, y: top + r * h, w, h, last: r === rows - 1, full: w * count > width - 1 }));
        }).flat();
    }
    function drawPhotoWall(ctx, figures, people, spots, soft, nameY) {
        const E = 22; // bề rộng dải hoà mép
        // Nền trơn phía sau, để chỗ ảnh ngắn không lộ hoạ tiết
        spots.filter(t => t.full && !t.last).forEach(t => { ctx.fillStyle = `rgb(${MAIN})`; ctx.fillRect(t.x - 1, t.y, t.w + 2, t.h + 1); });
        people.forEach((p, i) => {
            const { x, y, w, h, last, full } = spots[i];
            const pw = Math.round((w + E * 2) * SCALE), ph = Math.round((h + E) * SCALE);
            const [tile, tctx] = newCanvas(pw, ph);
            let photoBottom = ph, fadeLen = 170 * SCALE;
            if (p.photo) {
                // Mặt nằm giữa khoảng từ đầu ảnh tới dòng tên
                const first = y === spots[0].y, off = first ? 0 : E, nameTop = (last ? nameY - y : h - 26) + off - wallNameSize(w) * 1.15;
                const clear = first ? 40 : off, fy = (clear + (nameTop - clear) * 0.47) * SCALE;
                const faceH = Math.min((nameTop - clear) * 0.46, w * 0.6) * SCALE;
                const minBottom = last ? Math.min(ph, (nameTop + 70) * SCALE) : ph;
                const { crop, dh, z, chinY } = placeFace(p.photo, p.face, pw, ph, fy, faceH, minBottom, nameTop * SCALE);
                tctx.drawImage(sharpPhoto(p.photo, crop, pw, dh, p.ai), 0, 0);
                photoBottom = dh;
                fadeLen = Math.max(30 * SCALE, Math.min(fadeLen, dh * 0.28, dh - chinY)); // không làm mờ tới cằm
                if (z > 2.9 || (p.face && p.face.h * z < faceH * 0.5)) soft.push(p.ath.id);
            } else {
                const g = tctx.createLinearGradient(0, 0, 0, ph);
                g.addColorStop(0, `rgb(${LIGHT})`); g.addColorStop(1, `rgb(${DEEP})`);
                tctx.fillStyle = g; tctx.fillRect(0, 0, pw, ph);
                tctx.scale(SCALE, SCALE);
                const M = Math.min(h * 1.05, w * 1.9);
                drawFigure(tctx, figures, w / 2 + E, h * 0.2, M, p.ath, p.i, true);
                figureQuestion(tctx, w / 2 + E, h * 0.17, M);
                tctx.setTransform(1, 0, 0, 1, 0, 0);
            }
            tctx.globalCompositeOperation = 'destination-in';
            const fade = (x0, y0, x1, y1) => {
                const g = tctx.createLinearGradient(x0, y0, x1, y1);
                g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
                tctx.fillStyle = g; tctx.fillRect(0, 0, pw, ph);
            };
            const edge = E * 2 * SCALE;
            if (x > 1) fade(0, 0, edge, 0);
            const rowEnd = !spots[i + 1] || spots[i + 1].y !== y;
            if (rowEnd && !full) fade(pw, 0, pw - edge, 0); // hàng không kín bề ngang: hoà vào nền
            if (y > spots[0].y) fade(0, 0, 0, edge / 2);
            if (last || photoBottom < ph - 2) fade(0, photoBottom, 0, photoBottom - Math.min(fadeLen, photoBottom * 0.28));
            ctx.drawImage(tile, x - E, y - (y > spots[0].y ? E : 0), pw / SCALE, ph / SCALE);
        });
    }
    function drawWallNames(ctx, people, spots, nameY) {
        people.forEach((p, i) => {
            const { x, y, w, h, last } = spots[i], base = last ? nameY : y + h - 26;
            const size = wallNameSize(w), maxW = w - 16;
            const shade = ctx.createLinearGradient(0, base - size * 2.4, 0, base + 22);
            shade.addColorStop(0, 'rgba(0,58,60,0)'); shade.addColorStop(0.7, 'rgba(0,58,60,.6)'); shade.addColorStop(1, last ? 'rgba(0,58,60,.5)' : 'rgba(0,58,60,0)');
            if (!last) { ctx.fillStyle = shade; ctx.fillRect(x, base - size * 2.4, w, size * 2.4 + 22); }
            const lines = balanceLines(ctx, upper(p.ath.name), size, maxW, size * 0.76);
            lines.forEach((t, k) => centerText(ctx, t, x + w / 2, base - (lines.length - 1 - k) * size * 0.98, { size, maxW }));
        });
    }

    // style: 'wall' ảnh VĐV ghép liền, không khung · 'card' ảnh VĐV trong khung · 'cut' ảnh VĐV tách nền · 'figure' hình người màu đen
    async function renderRaMat(teamId, { style = 'wall', center = '', flip = false, stagger = false, ai = true, onStep = () => {} } = {}) {
        const members = membersOf(teamId);
        const [logo, bg, figures, photos] = await Promise.all([
            loadCanvasImage(LOGO),
            loadCanvasImage(TEAM_BG),
            Promise.all(FIGURES.map(loadCanvasImage)),
            Promise.all(members.map(ath => (style === 'figure' ? null : athletePhoto(ath)))),
            loadPosterFonts(),
            ensureQrLib().catch(() => null)
        ]);
        const people = members.map((ath, i) => ({ ath, i, photo: photos[i], cut: null, face: null, ai }));
        let cutFailed = false;
        if (style === 'cut' && people.some(p => p.photo)) {
            try {
                for (const p of people) if (p.photo) p.cut = await cutout(p.photo);
            } catch (err) {
                console.warn('Không tách được nền ảnh:', err);
                cutFailed = true;
            }
        }
        let aiFailed = false;
        const todo = ai ? people.filter(p => p.photo) : [];
        try {
            for (const [i, p] of todo.entries()) {
                onStep(`AI đang làm nét ảnh VĐV ${i + 1}/${todo.length}…${i ? '' : ' Lần đầu có thể mất khoảng nửa phút.'}`);
                await sharpenWithAi(p.photo);
                if (p.cut) sharpenCutout(p.photo, p.cut.img);
            }
        } catch (err) {
            console.warn('AI không làm nét được ảnh:', err);
            aiFailed = true;
            people.forEach(p => { p.ai = false; }); // cả đội cùng một kiểu, không người nét người mờ
        }
        const framed = style === 'card' || cutFailed;
        const wall = style === 'wall';
        if (wall || (framed && !cutFailed)) {
            try {
                for (const p of people) if (p.photo) p.face = await findFace(p.photo);
            } catch (err) {
                console.warn('Không tìm được khuôn mặt, căn giữa ảnh:', err);
            }
        }

        // Cùng khuôn với thẻ VĐV: đầu ảnh, tên lớn bên trái, con dấu, hàng thông số, chân ảnh
        const wide = isWide(teamId), kit = wide ? POSTER_KIT_WIDE : POSTER_KIT;
        const { W, H, GOLD, TEAL, FOOT_Y } = kit;
        // Vùng chuyển từ ảnh sang nền trơn [đầu, cuối], đáy nhóm người, khoảng đặt khung ảnh, con dấu [x, y, bán kính]
        const at = wide
            ? { fade: [478, 652], figures: 625, cards: [178, 572], stamp: [1420, 762, 104], wall: [136, 668], names: 556, group: [150, 640] }
            : { fade: [690, 985], figures: 880, cards: [184, 700], stamp: [898, 922, 122], wall: [150, 900], names: 724, group: [160, 790] };
        const count = people.length;
        // Dấu ? khổ ngang: một hàng so le như trước, đông mới chia hàng
        const rows = !wide || count > 13 ? groupRows(count) : count > 10 ? [count - 5, 5] : [count], cut = style === 'cut' && !framed;
        const [canvas, ctx] = posterFrame(SCALE, kit);
        ctx.fillStyle = `rgb(${MAIN})`; ctx.fillRect(0, 0, W, H);
        if (bg) drawCover(ctx, bg, 0, 96, W, H); // dưới dải tên giải
        const soft = []; // VĐV có ảnh hoặc khuôn mặt quá nhỏ, phóng lên sẽ mờ
        const spots = wall ? wallSpots(people.length, ...at.wall, W) : [];
        if (wall) drawPhotoWall(ctx, figures, people, spots, soft, at.names);
        else if (style === 'figure') drawFigureGroup(ctx, figures, people, at.figures, rows, wide);

        const topY = wall ? at.wall[0] : 100, topH = wall ? 56 : 115; // ghép liền: mờ ngắn để không che đầu
        const top = ctx.createLinearGradient(0, topY, 0, topY + topH);
        top.addColorStop(0, `rgba(${TEAL},1)`); top.addColorStop(1, `rgba(${TEAL},0)`);
        ctx.fillStyle = `rgb(${TEAL})`; ctx.fillRect(0, 0, W, topY + 1);
        ctx.fillStyle = top; ctx.fillRect(0, topY, W, topH);
        const [fade0, fade1] = at.fade;
        const bottom = ctx.createLinearGradient(0, fade0, 0, fade1);
        bottom.addColorStop(0, `rgba(${TEAL},0)`); bottom.addColorStop(0.5, `rgba(${TEAL},0.62)`); bottom.addColorStop(1, `rgba(${TEAL},1)`);
        ctx.fillStyle = bottom; ctx.fillRect(0, fade0, W, fade1 - fade0 + 1);
        const base = ctx.createLinearGradient(0, fade1, 0, FOOT_Y);
        base.addColorStop(0, `rgb(${TEAL})`); base.addColorStop(1, '#00585B');
        ctx.fillStyle = base; ctx.fillRect(0, fade1, W, FOOT_Y - fade1);
        // Tách nền: người vẽ sau lớp chuyển màu nên không bị phủ mờ. Chỉ chân ảnh, chỗ nằm sau chữ, tan nhanh vào nền
        if (cut) {
            const [groupTop, groupEnd] = at.group, layer = document.createElement('canvas');
            layer.width = W * SCALE; layer.height = groupEnd * SCALE;
            const lctx = layer.getContext('2d');
            lctx.scale(SCALE, SCALE); lctx.imageSmoothingQuality = 'high';
            if (stagger) drawStagger(lctx, figures, people, groupTop, groupEnd, soft, wide, center);
            else (flip ? drawTriangleFlip : drawTriangle)(lctx, figures, placeTop(people, center, flip), groupTop, groupEnd, soft, wide);
            const end = lctx.createLinearGradient(0, groupEnd - 50, 0, groupEnd);
            end.addColorStop(0, 'rgba(0,0,0,0)'); end.addColorStop(1, '#000');
            lctx.globalCompositeOperation = 'destination-out';
            lctx.fillStyle = end; lctx.fillRect(0, groupEnd - 50, W, 51);
            ctx.drawImage(layer, 0, 0, W, groupEnd);
            layer.width = layer.height = 0; // trả bộ nhớ cho iPhone
        }

        if (wall) drawWallNames(ctx, people, spots, at.names);
        if (framed) {
            const { w, h, spots } = cardLayout(people.length, ...at.cards, wide);
            people.forEach((p, i) => {
                drawPhotoCard(ctx, figures, p, spots[i].x, spots[i].y, w, h);
                if (p.photo && (isFar(p.face, h) || Math.min(p.photo.height, p.photo.width * h / w) * 1.6 < h * SCALE)) soft.push(p.ath.id);
            });
        }

        drawPosterHeader(ctx, logo, kit);
        // "CLB Hoài Anh" → dòng nhỏ "CLB", dòng lớn "HOÀI ANH", như họ và tên trên thẻ VĐV
        const name = bigTeamName(teamId), split = name.match(/^(CLB|CÂU LẠC BỘ|ĐỘI|TEAM)\s+(.+)$/u);
        drawPosterName(ctx, { tag: formatName(), small: split ? split[1] : '', big: split ? split[2] : name, ...(wide ? { maxW: 720, size: 150, min: 54 } : { maxW: 660, min: 54 }) }, kit);
        const women = people.filter(p => p.ath.gender === 'Nữ').length;
        drawPosterStats(ctx, [
            ['SỐ VĐV', String(people.length), 130, 76, GOLD],
            ...(people.every(p => p.ath.gender) ? [
                ['NAM', String(people.length - women), 100, 76, '#FFFFFF'],
                ['NỮ', String(women), 100, 76, '#FFFFFF']
            ] : [])
        ], kit);
        drawPosterFooter(ctx, window.qrcode ? eventUrl() : '', kit);
        drawConfirmStamp(ctx, ...at.stamp, POSTER, 'ĐỘI THAM DỰ');
        return { canvas, cutFailed, aiFailed, soft, missing: people.filter(p => style !== 'figure' && !p.photo).map(p => p.ath.id) };
    }

    // ---------- Cửa sổ xem & tải ảnh ----------
    let current = '', turn = 0;
    const centers = {}; // đội → VĐV BTC chọn ở đỉnh tam giác
    const files = {}; // coDong | raMat → { file, url }

    function modal() {
        let box = document.getElementById('team-poster-modal');
        if (box) return box;
        const panel = (key, title) => `
            <div data-poster="${key}" class="space-y-2.5">
                <div class="flex items-center justify-between gap-2 min-h-[44px]">
                    <h4 data-title class="font-bold text-sm text-slate-900">${title}</h4>
                    ${key === 'raMat' ? `<div data-orient role="group" aria-label="Khổ ảnh" class="shrink-0 inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
                        <button type="button" data-orient-value="doc">Dọc</button>
                        <button type="button" data-orient-value="ngang">Ngang</button>
                    </div>` : ''}
                </div>
                <div data-frame class="relative rounded-2xl overflow-hidden bg-slate-100 border border-slate-200" style="aspect-ratio:4/5">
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
                    <select data-style aria-label="Kiểu ảnh ra mắt đội" class="w-full sm:flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900">
                        <option value="wall">Ảnh VĐV ghép liền, không khung</option>
                        <option value="card">Ảnh VĐV trong khung</option>
                        <option value="cut-stagger">Ảnh VĐV tách nền, hai hàng so le</option>
                        <option value="cut">Ảnh VĐV tách nền, tam giác xuôi</option>
                        <option value="cut-flip">Ảnh VĐV tách nền, tam giác ngược</option>
                        <option value="figure">Hình người bí ẩn (dấu ?)</option>
                    </select>
                    <select data-center aria-label="Người ở đỉnh tam giác" class="hidden w-full sm:flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900"></select>
                </div>
                <label data-ai-row class="flex items-center gap-3 min-h-[44px] text-sm text-slate-800">
                    <input type="checkbox" data-ai checked class="w-5 h-5 shrink-0 accent-teal-700">
                    <span><strong>Làm nét ảnh VĐV bằng AI.</strong> Chạy ngay trên máy này. Nếu mặt ai trông không giống thì bỏ chọn.</span>
                </label>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    ${panel('coDong', 'Ảnh cổ động')}
                    ${panel('raMat', 'Ảnh ra mắt đội')}
                </div>
                <div data-photos class="hidden space-y-2">
                    <p class="text-sm text-slate-700"><strong>Đổi ảnh nét hơn:</strong> bấm tên VĐV rồi chọn ảnh gốc trong máy. Ảnh chỉ dùng để vẽ, không lưu lên giải.</p>
                    <div data-photo-list class="flex flex-wrap gap-2"></div>
                </div>
                <p class="text-sm text-slate-600">Trên điện thoại, nhấn giữ vào ảnh rồi chọn <strong>Lưu ảnh</strong> cũng được.</p>
            </div>`;
        document.body.appendChild(box);
        box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) close(); });
        box.querySelector('[data-team]').addEventListener('change', (e) => { current = e.target.value; paint(); });
        box.querySelector('[data-style]').addEventListener('change', () => paint(['raMat']));
        box.querySelector('[data-ai]').addEventListener('change', () => paint(['raMat']));
        box.querySelector('[data-center]').addEventListener('change', (e) => { centers[current] = e.target.value; paint(['raMat']); });
        box.querySelector('[data-orient]').addEventListener('click', (e) => {
            const btn = e.target.closest('[data-orient-value]');
            if (!btn || btn.getAttribute('aria-pressed') === 'true') return;
            orients[current] = btn.dataset.orientValue;
            paint(['raMat']);
        });
        box.querySelector('[data-photo-list]').addEventListener('change', async (e) => {
            const input = e.target, ath = input.dataset.ath, file = input.files && input.files[0];
            if (!ath || !file) return;
            if (!await useCardHdPhoto(ath, file)) { input.value = ''; return; }
            // Danh sách nằm dưới ảnh: cuộn lên để thấy ảnh đang vẽ lại
            box.querySelector('[data-poster="raMat"]').scrollIntoView({ block: 'start', behavior: 'smooth' });
            await paint(['raMat']);
            if (files.raMat) showToast('✅ Đã đổi ảnh VĐV');
        });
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

    // Nút đổi ảnh cho từng VĐV; đánh dấu người chưa có ảnh hoặc ảnh nhỏ
    function renderPhotoButtons(teamId, { soft = [], missing = [] } = {}, visible = true) {
        const box = modal();
        box.querySelector('[data-photos]').classList.toggle('hidden', !visible);
        box.querySelector('[data-photo-list]').replaceChildren(...(visible ? membersOf(teamId) : []).map(a => {
            const note = missing.includes(a.id) ? 'chưa có ảnh' : soft.includes(a.id) ? 'ảnh nhỏ' : cardHdPhotos[a.id] ? 'đã đổi' : '';
            const warn = note && note !== 'đã đổi';
            // Ô chọn tệp thật phủ kín nút, để iPhone luôn mở được thư viện ảnh khi chạm
            const btn = document.createElement('label');
            btn.className = `relative overflow-hidden px-3 py-3 rounded-xl border text-sm font-semibold focus-within:ring-2 focus-within:ring-teal-600 ${warn ? 'bg-amber-50 border-amber-400 text-amber-900' : 'bg-white border-slate-300 text-slate-800'}`;
            btn.textContent = `📷 ${a.name}${note ? ` · ${note}` : ''}`;
            const input = document.createElement('input');
            input.type = 'file'; input.accept = 'image/*'; input.dataset.ath = a.id;
            input.className = 'absolute inset-0 w-full h-full opacity-0 cursor-pointer';
            btn.append(input);
            return btn;
        }));
    }

    // Ô chọn người ở đỉnh tam giác, chỉ dùng cho kiểu tách nền
    function renderCenterSelect(teamId, visible, label) {
        const sel = modal().querySelector('[data-center]'), members = visible ? membersOf(teamId) : [];
        sel.classList.toggle('hidden', members.length < 3);
        sel.replaceChildren(new Option(`${label}: tự động`, ''), ...members.map(a => new Option(`${label}: ${a.name}`, a.id)));
        sel.value = members.some(a => a.id === centers[teamId]) ? centers[teamId] : '';
    }

    async function show(key, canvas, name, myTurn) {
        const blob = await new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('blob'))), 'image/png'));
        const src = await blobToDataUrl(blob); // trình duyệt trong Zalo chỉ nhấn giữ lưu được ảnh dạng data URL
        if (myTurn !== turn) return;
        const el = modal().querySelector(`[data-poster="${key}"]`);
        const file = new File([blob], name, { type: 'image/png' });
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
        // Ảnh ngang: khung xem trước rộng bằng cả cửa sổ
        const wide = !general && isWide(teamId), panel = box.querySelector('[data-poster="raMat"]');
        panel.classList.toggle('sm:col-span-2', wide);
        panel.classList.toggle('order-first', !general); // lên đầu để trên điện thoại mở ra là thấy ngay
        const count = general ? 0 : membersOf(teamId).length; // chỉ tính VĐV đã duyệt
        panel.querySelector('[data-title]').textContent = `Ảnh ra mắt đội${count ? ` · ${count} VĐV` : ''}`;
        panel.querySelector('[data-orient]').classList.toggle('hidden', !count);
        panel.querySelectorAll('[data-orient-value]').forEach(btn => {
            const on = (btn.dataset.orientValue === 'ngang') === wide;
            btn.setAttribute('aria-pressed', String(on));
            btn.className = `px-4 py-2 rounded-lg text-sm font-bold ${on ? 'bg-teal-700 text-white shadow' : 'text-slate-700'}`;
        });
        panel.querySelector('[data-frame]').style.aspectRatio = wide ? '3 / 2' : '4 / 5';
        if (keys.includes('coDong')) {
            await renderCoDong(teamId).then(c => show('coDong', c, `Co-dong-${slug}.png`, myTurn)).catch(fail('coDong'));
        }
        if (myTurn !== turn || !keys.includes('raMat')) return;
        const picked = box.querySelector('[data-style]').value, flip = picked === 'cut-flip', stagger = picked === 'cut-stagger', style = flip || stagger ? 'cut' : picked;
        const ai = box.querySelector('[data-ai]').checked;
        box.querySelector('[data-ai-row]').classList.toggle('hidden', general || style === 'figure');
        renderPhotoButtons(teamId, {}, false);
        renderCenterSelect(teamId, !general && style === 'cut', stagger ? 'Đứng giữa' : 'Đỉnh tam giác');
        if (general) { setStatus('raMat', 'Chọn một đội ở trên để tạo ảnh ra mắt đội.'); return; }
        if (!membersOf(teamId).length) { setStatus('raMat', 'Đội này chưa có VĐV.'); return; }
        if (style !== 'figure') setStatus('raMat', style === 'cut' ? 'Đang tách nền ảnh VĐV… Lần đầu có thể mất khoảng nửa phút.' : 'Đang căn khuôn mặt và làm nét ảnh VĐV…');
        const onStep = (text) => { if (myTurn === turn) setStatus('raMat', text); };
        await renderRaMat(teamId, { style, flip, stagger, ai, onStep, center: centers[teamId] }).then(async ({ canvas, cutFailed, aiFailed, ...photos }) => {
            await show('raMat', canvas, `Ra-mat-${slug}.png`, myTurn);
            if (myTurn === turn) renderPhotoButtons(teamId, photos, style !== 'figure');
            canvas.width = canvas.height = 0; // trả bộ nhớ ngay, iPhone giới hạn tổng cỡ canvas
            if (aiFailed && myTurn === turn) showToast('Máy này chưa chạy được AI làm nét, đã dùng cách làm nét thường.');
            if (cutFailed && myTurn === turn) showToast('Máy này chưa tách được nền ảnh, đã dùng ảnh trong khung.');
        }).catch((err) => {
            fail('raMat')(err);
            if (myTurn === turn) renderPhotoButtons(teamId, {}, style !== 'figure'); // vẫn cho đổi ảnh khi lỗi
        });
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
