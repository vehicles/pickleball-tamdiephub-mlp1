"""Đặt ảnh xem trước của link (og:image) = ảnh nền của giải đang nổi bật trên hub.

Zalo/Facebook không chạy JavaScript nên ảnh phải nằm sẵn trong index.html.
Chọn giải giống hub: giải chưa hoàn thành được cập nhật gần nhất, không có thì giải mới nhất.
Chạy thử với dữ liệu lưu sẵn: python3 .github/scripts/anh_link.py su-kien.json
"""
import base64
import hashlib
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

from PIL import Image

DB = 'https://tamdiephub-default-rtdb.asia-southeast1.firebasedatabase.app'
SITE = 'https://vehicles.github.io/pickleball-tamdiephub-mlp1/'
ROOT = Path(__file__).resolve().parents[2]
IMAGE = ROOT / 'og-giai.jpg'
PAGE = ROOT / 'index.html'
MAX_WIDTH = 1200


def fetch(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()


def updated_at(ev):
    try:
        return float(ev.get('updatedAt') or 0)
    except (TypeError, ValueError):
        return 0


def pick_event(events):
    values = events.values() if isinstance(events, dict) else events or []
    rows = sorted((e for e in values if isinstance(e, dict)), key=updated_at, reverse=True)
    active = [e for e in rows if e.get('status') != 'Đã hoàn thành']
    return (active or rows or [None])[0]


def banner_bytes(ev):
    banner = ev.get('banner')
    banner = banner.strip() if isinstance(banner, str) else ''
    m = re.match(r'data:image/(?:png|jpe?g|webp|gif);base64,(.+)', banner, re.I | re.S)
    if m:
        return base64.b64decode(m.group(1))
    return fetch(banner) if banner.lower().startswith('https://') else None


def to_jpeg(raw):
    im = Image.open(io.BytesIO(raw)).convert('RGB')
    if im.width > MAX_WIDTH:
        im = im.resize((MAX_WIDTH, round(im.height * MAX_WIDTH / im.width)), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, 'JPEG', quality=88)
    return out.getvalue(), im.size


def set_meta(html, key, value):
    html, n = re.subn(rf'(<meta (?:property|name)="{re.escape(key)}" content=")[^"]*(")',
                      lambda m: m.group(1) + value + m.group(2), html)
    if n != 1:
        raise SystemExit(f'index.html phải có đúng một thẻ {key}, đang có {n}')
    return html


def main():
    raw_events = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else fetch(f'{DB}/tam_diep_events.json')
    ev = pick_event(json.loads(raw_events))
    raw = banner_bytes(ev) if ev else None
    if not raw:
        print('Giải nổi bật chưa có ảnh nền, giữ ảnh cũ.')
        return
    # Mã trong ?v= lấy từ ảnh gốc: ảnh nền không đổi thì không ghi lại gì
    version = hashlib.sha256(raw).hexdigest()[:10]
    url = f'{SITE}{IMAGE.name}?v={version}'
    html = PAGE.read_bytes().decode('utf-8')
    if url in html and IMAGE.exists():
        print('Ảnh xem trước đã đúng ảnh nền hiện tại.')
        return
    data, (w, h) = to_jpeg(raw)
    for key, value in (('og:image', url), ('twitter:image', url),
                       ('og:image:width', str(w)), ('og:image:height', str(h))):
        html = set_meta(html, key, value)
    IMAGE.write_bytes(data)
    PAGE.write_bytes(html.encode('utf-8'))
    print(f'Đã đổi ảnh xem trước: {w}x{h}, {len(data) // 1024} KB')


if __name__ == '__main__':
    main()
