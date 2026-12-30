"""Persistent stdio JSON-lines worker that decodes CK3 Mod DDS/PNG/JPG textures
into cached WebP files for standalone-frontend.

Protocol:
  stdin:  JSON line {"id": 1, "src": "...", "dst": "...", "mode": "full|portrait|avatar|cg", "w": 640}
  stdout: JSON line {"id": 1, "ok": true, "dst": "...", "width": ..., "height": ...}
"""

import json
import os
import sys
from pathlib import Path
from PIL import Image, ImageOps


def _trim_transparent(im: Image.Image, pad_ratio: float = 0.03) -> Image.Image:
    if im.mode != 'RGBA':
        return im
    alpha = im.getchannel('A')
    mask = alpha.point(lambda v: 255 if v > 12 else 0)
    bb = mask.getbbox()
    if not bb:
        return im
    x0, y0, x1, y1 = bb
    w, h = im.size
    pad_x = max(6, int((x1 - x0) * pad_ratio))
    pad_y = max(6, int((y1 - y0) * pad_ratio))
    return im.crop((
        max(0, x0 - pad_x),
        max(0, y0 - pad_y),
        min(w, x1 + pad_x),
        min(h, y1 + pad_y),
    ))


def _smart_portrait_crop(im: Image.Image, aspect: float = 0.8, head_zoom: float = 0.62) -> Image.Image:
    """Crop upper-body/portrait centered around the upper-28% alpha centroid.
    Works cleanly for wide shipgirl riggings, tall operators, and opaque frames alike.
    """
    w, h = im.size
    if im.mode == 'RGBA':
        alpha = im.getchannel('A')
        extrema = alpha.getextrema()
        has_transparency = extrema[0] < 245
    else:
        has_transparency = False

    if not has_transparency:
        # Opaque illustration / portrait card: standard top-biased center crop
        target_w = min(w, int(h * aspect))
        target_h = min(h, int(target_w / aspect))
        cx = w / 2.0
        x0 = max(0, min(w - target_w, int(round(cx - target_w / 2.0))))
        y0 = 0
        return im.crop((x0, y0, x0 + target_w, min(h, y0 + target_h)))

    mask = alpha.point(lambda v: 255 if v > 20 else 0)
    bb = mask.getbbox()
    if not bb:
        return im
    bx0, by0, bx1, by1 = bb
    bw = max(1, bx1 - bx0)
    bh = max(1, by1 - by0)

    # Locate head/torso horizontal center from the top 28% band of the character
    band_h = max(16, int(bh * 0.28))
    top_band = mask.crop((bx0, by0, bx1, min(by1, by0 + band_h)))
    tbb = top_band.getbbox()
    if tbb:
        tx0, _, tx1, _ = tbb
        # Blend top-band center with overall center to stay stable if a weapon sticks out
        top_cx = bx0 + (tx0 + tx1) / 2.0
        box_cx = (bx0 + bx1) / 2.0
        top_span = tx1 - tx0
        if top_span > bw * 0.72:
            head_cx = box_cx * 0.55 + top_cx * 0.45
        else:
            head_cx = top_cx * 0.78 + box_cx * 0.22
    else:
        head_cx = (bx0 + bx1) / 2.0

    crop_h = max(180, int(bh * head_zoom))
    crop_w = max(140, int(round(crop_h * aspect)))

    # Ensure crop fits inside source canvas
    if crop_w > w:
        crop_w = w
        crop_h = min(h, int(round(crop_w / aspect)))
    if crop_h > h:
        crop_h = h
        crop_w = min(w, int(round(crop_h * aspect)))

    top_pad = max(8, int(crop_h * 0.055))
    y0 = max(0, by0 - top_pad)
    if y0 + crop_h > h:
        y0 = max(0, h - crop_h)

    x0 = int(round(head_cx - crop_w / 2.0))
    x0 = max(0, min(w - crop_w, x0))
    return im.crop((x0, y0, x0 + crop_w, y0 + crop_h))


def convert_one(src: str, dst: str, mode: str, max_w: int, quality: int = 84) -> tuple[int, int]:
    src_path = Path(src)
    dst_path = Path(dst)
    dst_path.parent.mkdir(parents=True, exist_ok=True)

    with Image.open(src_path) as raw:
        im = raw.convert('RGBA') if raw.mode not in ('RGB', 'RGBA') else raw.copy()

    if mode == 'avatar':
        im = _smart_portrait_crop(im, aspect=1.0, head_zoom=0.46)
        target_w = max(64, min(max_w or 192, 512))
        if im.width != target_w:
            target_h = max(1, round(im.height * target_w / im.width))
            im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    elif mode == 'portrait':
        im = _smart_portrait_crop(im, aspect=0.78, head_zoom=0.66)
        target_w = max(96, min(max_w or 360, 900))
        if im.width > target_w:
            target_h = max(1, round(im.height * target_w / im.width))
            im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    elif mode == 'full':
        im = _trim_transparent(im, pad_ratio=0.025)
        target_w = max(160, min(max_w or 1024, 1600))
        if im.width > target_w:
            target_h = max(1, round(im.height * target_w / im.width))
            im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
    else:
        # cg / wide scene
        target_w = max(240, min(max_w or 1440, 2200))
        if im.width > target_w:
            target_h = max(1, round(im.height * target_w / im.width))
            im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Flatten fully opaque images to RGB for smaller webp size
    if im.mode == 'RGBA':
        alpha = im.getchannel('A')
        if alpha.getextrema() == (255, 255):
            im = im.convert('RGB')

    tmp_path = dst_path.with_suffix(dst_path.suffix + f'.{os.getpid()}.tmp')
    im.save(tmp_path, 'WEBP', quality=quality, method=4)
    os.replace(tmp_path, dst_path)
    return im.size


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stdin.reconfigure(encoding='utf-8')
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            req = json.loads(line)
            req_id = req.get('id')
            src = req['src']
            dst = req['dst']
            mode = req.get('mode') or 'cg'
            max_w = int(req.get('w') or 0)
            quality = int(req.get('q') or 84)
            w, h = convert_one(src, dst, mode, max_w, quality)
            resp = {'id': req_id, 'ok': True, 'dst': dst, 'width': w, 'height': h}
        except Exception as exc:
            resp = {'id': req_id, 'ok': False, 'error': str(exc)}
        sys.stdout.write(json.dumps(resp, ensure_ascii=False) + '\n')
        sys.stdout.flush()


if __name__ == '__main__':
    main()
