"""Repaint the 867 relief at 2x fine pixel density. Requires Pillow, NumPy, SciPy."""
import json
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

TOOLS = Path(__file__).resolve().parent
MAP = TOOLS.parents[1] / 'output/map-only'
DEST = MAP / 'assets/map'
S = 2
rng = random.Random(867)
rand = rng.randint
pick = rng.choice


def colors(s):
    return [tuple(bytes.fromhex(c)) for c in s.split()]


def field(size):
    gw, gh = w // size + 1, h // size + 1
    small = Image.frombytes('L', (gw, gh), rng.randbytes(gw * gh))
    return np.asarray(small.resize((w, h), Image.Resampling.BICUBIC), dtype=float) / 255 - .5


def diffuse(mask, blur):
    return np.asarray(Image.fromarray(np.uint8(mask * 255)).filter(
        ImageFilter.GaussianBlur(blur)), dtype=float) / 255


def shade(values, palette):
    ramp = np.array(colors(palette), dtype='uint8')
    return ramp[np.clip(np.rint(values).astype(int), 0, len(ramp)-1)]


def up_mask(mask, thresh=0.5, sigma=0.75):
    """Upscale a binary mask to Sx with gentle organic rounding while preserving tiny islands."""
    raw = np.repeat(np.repeat(mask.astype(np.float32), S, axis=0), S, axis=1)
    smooth = ndi.gaussian_filter(raw, sigma=sigma)
    out = smooth >= thresh
    if mask.any():
        tiny = mask & ~ndi.binary_erosion(mask, iterations=1)
        tiny_hi = np.repeat(np.repeat(tiny, S, axis=0), S, axis=1)
        out |= (tiny_hi & (smooth >= 0.34))
    return out


# The source palette is also the input to build-road-details.py. Keep water,
# river crossings and the ice line in register, even on the smallest islands.
src1 = Image.open(TOOLS / 'terrain-original-simplified.webp').convert('RGB')
land1 = np.asarray(Image.open(TOOLS / 'land.png'), dtype=bool)
h1, w1 = land1.shape
w, h = w1 * S, h1 * S

src_nn = np.asarray(src1.resize((w, h), Image.Resampling.NEAREST), dtype=int)
r1, g1, b1 = np.asarray(src1, dtype=int).transpose(2, 0, 1)

water1 = land1 & (b1 - r1 > 34) & (g1 >= 105)
coast1 = land1 & (r1 == 38) & (g1 == 53)
dry1 = land1 & (r1 > 204) & (r1 - g1 >= 15) & (g1 - b1 >= 42)
rock1 = land1 & ~dry1 & (g1 <= r1 + 8) & (r1 >= 95)
ice1 = rock1 & (r1 >= 228)
woods1 = land1 & ~rock1 & ~dry1 & ~coast1 & ~water1

land = up_mask(land1, thresh=0.49, sigma=0.72)
water = land & up_mask(water1, thresh=0.46, sigma=0.62)
coast = land & ~ndi.binary_erosion(land, iterations=1)
dry = land & ~water & ~coast & up_mask(dry1, thresh=0.5, sigma=0.85)
rock = land & ~dry & ~water & ~coast & up_mask(rock1, thresh=0.5, sigma=0.85)
ice = rock & up_mask(ice1, thresh=0.5, sigma=0.8)
woods = land & ~rock & ~dry & ~coast & ~water

land_f = ndi.gaussian_filter(land.astype(np.float32), sigma=0.9)
sea_f = ndi.gaussian_filter((~land).astype(np.float32), sigma=0.9)
src_land_rgb = np.stack([
    ndi.gaussian_filter((src_nn[:, :, ch] * land).astype(np.float32), sigma=0.9) / np.maximum(land_f, 1e-3)
    for ch in range(3)
], axis=2)
src_sea_rgb = np.stack([
    ndi.gaussian_filter((src_nn[:, :, ch] * (~land)).astype(np.float32), sigma=0.9) / np.maximum(sea_f, 1e-3)
    for ch in range(3)
], axis=2)
src = np.where(land[:, :, None], src_land_rgb, src_sea_rgb)
r, g, b = src.transpose(2, 0, 1)
r_nn, g_nn, b_nn = src_nn.transpose(2, 0, 1)

broad, fleck, grain, micro = field(24 * S), field(6 * S), field(2 * S), field(2)
variation = broad * .92 + fleck * .62 + grain * .32 + micro * .22

ground = shade((g - 126) / 12 + variation,
               '477664 548360 639060 769e63 8bab66 9bb66e afc377 bbc87a c7d084 d3d691')
ground[dry] = shade((r[dry] - 219) / 8 + variation[dry],
                    'bc7953 cd895b dc9964 e8ae71 edbd7e f4cc8b f9d99b fee4a8')
ground[rock] = shade((r[rock] - 108) / 19 + variation[rock],
                     '666075 817584 96838a ae9692 bba69d c8b8ab d5cabb e1d7c8 eee6d7')
plateau = (g < r) & (b < 160) & rock & (r >= 180)
ground[plateau] = shade((g[plateau] - 152) / 9 + variation[plateau],
                        'a08a75 af997b b9a77e c9b78c d8c999')
ground[ice] = shade((g[ice] - 207) / 14 + variation[ice],
                    'a5a6b0 c4c5c6 dbd9d3 eee9db f8f0da')
ground[water] = shade((g_nn[water] - 158) / 10 + variation[water], '307080 378595 56a5a9 79c6be')
ground[coast] = colors('4d5147')[0]

depth = (g - 86) / 17 + .52 * broad + .16 * fleck + .09 * micro
sea = shade(depth, '25425e 2a516e 2c5e7b 326f88 398296 48969f 63afa9 87c7b5 aedbc2')
sea[g_nn == 58] = colors('283e4a')[0]
sea[(r_nn == 173) & (g_nn == 224)] = colors('c7e2c6')[0]
ocean = Image.fromarray(sea)
canvas = Image.fromarray(ground)
paint = ImageDraw.Draw(canvas)


def stamp(rows, palette):
    ink = [None] + colors(palette)
    sprite = Image.new('RGBA', (max(map(len, rows)), len(rows)))
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != '.':
                sprite.putpixel((x, y), ink[int(ch)])
    return sprite


def plant(surface, im, x, y):
    surface.paste(im, (x - im.width // 2, y - im.height + 1), im)


pine = ['....1', '...151', '...1421', '..15431', '...132', '..15431', '.1554321',
        '..14321', '.1544431', '154433221', '.1333221', '...2166', '....1']
oak = ['...1111', '..155421', '.15444321', '1544433321', '1543534221', '1435443321',
       '.13433221', '..122221', '....16', '...6166']
fir = ['...1', '..151', '..142', '.15431', '..132', '.15431', '1543321', '.13321', '...16']
pine_lg = [
    '......1......', '.....151.....', '....15421....', '.....142.....',
    '...1554321...', '....14432....', '..155443221..', '...1443321...',
    '.15544433221.', '..144333221..', '1554433322211', '.1333322221..',
    '....12166....', '.....116.....', '......1......'
]
oak_lg = [
    '....111111....', '..1155544211..', '.155444433221.', '15544544333221',
    '15445544333221', '15444443332221', '1443443332221.', '.13333322221..',
    '..122222211...', '.....1166.....', '....611666....'
]
forest = [
    [stamp(form, pal) for form in (pine, fir, oak, pine_lg, oak_lg)]
    for pal in ('365749 406449 4e7e53 6d9c60 9eb96d 4b7755',
                '426447 4e734b 609453 85ad60 b5ce76 608957',
                '31584f 386556 427e63 62a074 92b977 456f5b')
]


def ridge(height, snowy):
    """Split a crag into sunlit west faces and cool eastern scree."""
    outline, shade1, shade2, base, face, warm, frost, snow, white = colors(
        '746778 857886 93838d a79798 bfa89d d6bfa8 a9acbf d2d5db f2ebd8' if snowy else
        '796661 937b70 a58979 b89b81 ceb18c e1c79f cdbba4 ead6ad ffebbf')
    width = int(height * rng.uniform(1.45, 2.25)) | 1
    tip = width // 2 + rand(-width // 9, width // 9)
    img = Image.new('RGBA', (width + 2, height + 2))
    d = ImageDraw.Draw(img)
    shear = rand(-5, 5)
    snowline = height * rng.uniform(.26, .55)
    for j in range(height):
        t = j / height
        c = tip + int(t * shear + t * 2.6 * np.sin(j * .42))
        xl = max(1, tip - int(t * tip + t * rand(-2, 3)))
        xr = min(width, tip + int(t * (width - tip) + t * rand(-2, 3)))
        mid = max(xl, min(xr, c))
        y = j + 1
        if j >= height - 3:
            xl += rand(1, 4)
            xr -= rand(0, 4)
        d.line((xl - 1, y, xr + 1, y), outline)
        for x in range(xl, xr + 1):
            if j >= height - 3 and (x + j * 2) % 5 == 0:
                continue
            k = (x - mid) / max(1, xr - mid if x > mid else mid - xl)
            if k <= 0:
                color = warm if k < -.78 or -.42 < k < -.27 else face if k < -.11 else base
            else:
                color = shade2 if .32 < k < .60 else shade1
                if .58 <= k < .72 and t > .63:
                    color = base
            if snowy and j <= snowline * (1.03 + .28 * np.sin(k * 10) - .18 * k):
                color = white if k <= 0 else snow if k < .63 else frost
            if j >= height - 4 and rand(0, 3) == 1:
                color = pick([base, shade2, face])
            img.putpixel((x, y), color)
    d.point((tip, 0), outline)
    return img


peaks = {(snow, size): [ridge(size + rand(-3, 3), snow) for _ in range(9)]
         for snow in (False, True) for size in (14, 24, 34, 44)}


def dune(width, height):
    img = Image.new('RGBA', (width, height + 2))
    d = ImageDraw.Draw(img)
    tip = rand(width // 3, 2 * width // 3)
    for i in range(width):
        t = (i - tip) / (tip if i < tip else width - tip)
        top = round(height * (1 - (1 - abs(t)) ** 1.5))
        if i >= tip:
            bottom = min(height, round(height * (1 - (1 - t) ** 3.6) + 2))
            d.line((i, top, i, bottom), '#dc9861')
            d.point((i, top + 1), '#c78456')
        d.point((i, top), '#ffe6ad')
        if i < tip and abs(t) < .7:
            d.point((i, top + 1), '#fbd497')
    return img


dunes = [dune(rand(22, 52), rand(5, 10)) for _ in range(18)]
spray = [stamp(rows, '40748d 609cae 95c6c1') for rows in
         [['......222...', '...22233321..1', '.111....11221'], ['...222.', '111..221'], ['.1111..1']]]

for _ in range(92000):
    x, y = rand(6, w - 12), rand(6, h - 8)
    if not land[y, x]:
        if 76 <= g_nn[y, x] <= 159 and rand(0, 12) == 0:
            plant(ocean, pick(spray), x, y)
        continue
    if coast[y, x] or water[y, x]:
        continue
    if dry[y, x] or plateau[y, x]:
        light, dark = ('#f9d598', '#d99964') if dry[y, x] else ('#d6c492', '#ab9671')
        paint.line((x, y, x + rand(2, 6), y), pick((light, dark)))
        paint.point((x - 2, y + 1), dark)
    elif woods[y, x]:
        light, dark = ('#9db66e', '#52835b') if g[y, x] < 170 else ('#d4d983', '#849e59')
        paint.point((x - 1, y - 1), dark)
        paint.line((x, y, x + 2, y), dark)
        paint.point((x + 1, y - 1), light)
        paint.point((x + 2, y - 2), light)
        if rand(0, 16) == 0:
            paint.point((x - 1, y - 2), '#f7d789')
    elif rock[y, x]:
        paint.line((x, y, x + 2, y - 1), '#c6b6ac' if ice[y, x] else '#938187')

allowed = land & ~water & ~coast
centers = Image.new('L', (w, h))
clear = ImageDraw.Draw(centers)
for file in (MAP / 'data/map-layers.json', TOOLS.parent / 'public/assets/duchies/settlements.json'):
    for site in json.loads(file.read_text('utf-8'))['cities']:
        x, y = site['xy'][0] * S, site['xy'][1] * S
        clear.ellipse((x - 7 * S, y - 5 * S, x + 7 * S, y + 6 * S), fill=255)
empty = np.asarray(centers) == 0
thicket = diffuse(woods & (g <= 156), 4 * S) + .62 * broad + .53 * fleck
massif = diffuse(rock & ~plateau, 5 * S)
snowcap = diffuse(ice, 6 * S)
sand = diffuse(dry, 5 * S)
rows = []
for y in range(5 * S, h - 2 * S, 4 * S):
    for x in range(5 * S, w - 5 * S, 5 * S):
        a, b = x + rand(-2 * S, 2 * S), y + rand(-2 * S, 2 * S)
        if not (allowed[b, a] and empty[b, a]):
            continue
        if woods[b, a] and thicket[b, a] > .57 and rng.random() < .63:
            group = forest[2 if g[b, a] <= 138 else 0 if g[b, a] < 160 else 1]
            i = pick((0, 1, 2, 3)) if b < 400 * S or massif[b, a] > .12 else pick((1, 2, 4))
            rows.append((b, a, group[i]))
        elif rock[b, a] and massif[b, a] > .17 and rng.random() < .26:
            size = 14 if massif[b, a] < .38 else 24 if massif[b, a] < .7 else pick((24, 24, 34, 44))
            rows.append((b, a, pick(peaks[snowcap[b, a] > .12, size])))
        elif sand[b, a] > .82 and broad[b, a] > .02 and rng.random() < .17:
            rows.append((b, a, pick(dunes)))
for y, x, sprite in sorted(rows, key=lambda item: (item[0], item[1])):
    plant(canvas, sprite, x, y)

detail = Image.composite(Image.fromarray(ground), canvas, centers.filter(ImageFilter.GaussianBlur(4 * S)))
result = np.array(ocean)
result[(g_nn > 159) | (g_nn < 76)] = sea[(g_nn > 159) | (g_nn < 76)]
result[land] = ground[land]
result[allowed] = np.asarray(detail)[allowed]


def paint_hexi():
    chart = json.loads((MAP / 'data/map-layers.json').read_text('utf-8'))
    towns = chart['chartPositions']
    seats = [(towns['s_' + key][0] * S, towns['s_' + key][1] * S)
             for key in ('yangguan', 'dunhuang_2', 'jinchang', 'jiuquan', 'zhangye', 'guzang')]
    left, top, right, bottom = 1438 * S, 366 * S, 1624 * S, 453 * S
    area = np.s_[top:bottom, left:right]
    yy, xx = np.mgrid[top:bottom, left:right]
    noise = 2.6 * broad[area] + 1.8 * fleck[area] + grain[area] + .65 * micro[area]
    valley = np.full_like(noise, -1.)
    for (x, y), rx, ry in zip(seats, (18*S, 19*S, 23*S, 24*S, 21*S, 21*S), (11*S, 14*S, 11*S, 14*S, 12*S, 14*S)):
        u = (xx - x) / rx
        v = (yy - y - .24 * (xx - x)) / ry
        valley = np.maximum(valley, 1 - np.hypot(u, v))
    valley += .13 * noise
    line = np.interp(xx, *zip(*seats)) + noise * (1.3 * S)
    distance = np.hypot(xx - np.clip(xx, 1464 * S, 1592 * S), (yy - line) * 1.5)
    fan = np.maximum(valley, .60 - distance / (23 * S))
    rim = np.clip((fan - .01) * 4.7, 0, 1) * allowed[area]
    tint = shade(1.7 + 4.5 * fan + .78 * noise + .9 * grain[area] + .4 * micro[area],
                 'b99574 c8a475 d1ad76 d6bb79 c6bc73 acb969 92ae60 78a05b 649258 508351')
    patch = Image.fromarray(tint)
    brush = ImageDraw.Draw(patch)
    local = random.Random(867)
    for _ in range(2200):
        x, y = local.randrange(patch.width), local.randrange(patch.height)
        brush.line((x, y, x + local.randint(1, 4), y), local.choice(
            ['#799553', '#c4c871', '#d4ce82'] if fan[y, x] > .50 else ['#c5a36d', '#e3c88a', '#b79e62']))
    for x, y in seats:
        for _ in range(28):
            a = x - left + local.randint(-10 * S, 10 * S)
            b = y - top + local.randint(-6 * S, 6 * S)
            if not (2 <= a < patch.width - 8 and 6 <= b < patch.height - 6):
                continue
            if fan[b, a] < .42 or abs(b + top - line[b, a]) < 2 * S:
                continue
            if local.random() < .56:
                fw = local.randint(3, 7)
                fh = local.randint(2, 3)
                brush.rectangle((a, b, a + fw, b + fh), local.choice(['#c7be62', '#a5b958', '#789747']))
                brush.line((a, b + fh + 1, a + fw - 1, b + fh + 1), '#869450')
            else:
                brush.line((a, b, a, b - 5), '#496d40')
                brush.line((a - 1, b - 1, a - 1, b - 4), '#648840')
                brush.line((a + 1, b - 2, a + 1, b - 4), '#537b45')
                brush.point((a - 1, b - 5), '#afbd56')
    alpha = rim[:, :, None]
    result[area] = np.rint(np.asarray(patch) * alpha + result[area] * (1 - alpha))


def paint_wei():
    zone = np.s_[484 * S:511 * S, 1658 * S:1725 * S]
    y, x = np.mgrid[484 * S:511 * S, 1658 * S:1725 * S]
    riverbank = np.interp(x, [1658*S, 1680*S, 1694*S, 1704*S, 1724*S], [495*S, 497*S, 498*S, 498*S, 495*S])
    f = 1 - np.hypot((x - 1694 * S) / (33 * S), (y - riverbank + fleck[zone] * (3 * S)) / (9 * S))
    mix = (np.clip(f * 2.7 + .25 * grain[zone], 0, 1) * allowed[zone])[:, :, None]
    meadow = shade(1.7 + 4 * f + 1.7 * variation[zone],
                   '987e70 b59a71 b6a967 b8b665 afbd65 98af60 84a358 65915a')
    fields = Image.fromarray(meadow)
    draw = ImageDraw.Draw(fields)
    local = random.Random(867)
    for _ in range(220):
        u, v = local.randrange(fields.width - 8), local.randrange(fields.height - 5)
        if f[v, u] < .35:
            continue
        fw = local.randint(3, 7)
        fh = local.randint(2, 3)
        draw.rectangle((u, v, u + fw, v + fh), local.choice(['#bbbf73', '#a0b254', '#82a059', '#c7c97c']))
        draw.line((u, v + fh + 1, u + fw - 1, v + fh + 1), '#79964e')
    result[zone] = np.rint(np.asarray(fields) * mix + result[zone] * (1 - mix))


paint_hexi()
paint_wei()
atlas = Image.fromarray(result)
atlas.save(TOOLS / 'terrain-atlas.webp', lossless=True, method=6)
atlas.resize((276, 128), Image.Resampling.LANCZOS).save(DEST / 'minimap.webp', quality=92)
print('Atlas painted:', atlas.size, (TOOLS / 'terrain-atlas.webp').stat().st_size, 'bytes')
