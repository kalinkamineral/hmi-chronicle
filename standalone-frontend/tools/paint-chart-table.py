"""Original pixel artwork for the atlas. Run offline with Pillow."""
from math import cos, sin, tau
from pathlib import Path
from random import Random

from PIL import Image, ImageDraw

DEST = Path(__file__).resolve().parents[2] / 'output/map-only/assets/map'
rng = Random(867)
pick, rand = rng.choice, rng.randint
ink, plum, bark = '#2c1e2b', '#442839', '#774139'
bronze, brass, gold, light = '#985732', '#c18845', '#efbe69', '#ffeaab'
shadow, ochre, paper, cream = '#995d40', '#c7935a', '#e3b976', '#f7d99a'
deep, teal, jade = '#18333b', '#295055', '#467570'


def new(w, h):
    return Image.new('RGBA', (w, h))


def save(im, name):
    im.save(DEST / (name+'.webp'), lossless=True, method=6)


def ring(d, x, y, radius, *ramp):
    for i, color in enumerate(ramp):
        r = radius-i
        d.ellipse((x-r, y-r, x+r, y+r), color)


def inset(d, box, *ramp):
    x, y, u, v = box
    for i, color in enumerate(ramp):
        d.rectangle((x+i, y+i, u-i, v-i), color)


def diamond(d, x, y, radius, *ramp):
    for i, color in enumerate(ramp):
        a = radius-i
        d.polygon([(x, y-a), (x+a, y), (x, y+a), (x-a, y)], color)


def star(d, x, y, size, a, b, line):
    def at(i, n):
        return x+round(cos(i*tau/16)*n), y+round(sin(i*tau/16)*n)
    for i in range(0, 16, 2):
        tip = at(i, size if i % 4 == 0 else size*.64)
        p, q = at(i-1, size*.24), at(i+1, size*.24)
        d.polygon([(x, y), p, tip], a)
        d.polygon([(x, y), tip, q], b)
        d.line([p, tip, q], line)


def layer(base, part, x, y, angle=0, drop=3):
    im = part.rotate(angle, expand=True)
    a = im.getchannel('A')
    base.paste((28, 12, 24, 136), (x+2, y+drop, x+im.width+2, y+im.height+drop), a)
    base.paste(im, (x, y), a)


def walnut():
    # Horizontal planks wrap on both axes. Fibres bow around the dark knots.
    w, h = 768, 512
    im = new(w, h)
    d = ImageDraw.Draw(im)
    shades = ['#35202b', '#482934', '#563039', '#603337', '#693a39', '#73413a',
              '#7d473c', '#895041', '#985d46', '#ac714d']
    for y0, y1 in zip([0, 84, 175, 241, 349, 436], [84, 175, 241, 349, 436, 512]):
        base = pick([4, 5, 5, 6])
        d.rectangle((0, y0, w, y1-1), shades[base])
        knots = [(rand(0, w), rand(y0+17, y1-18), rand(8, 24)) for _ in range(4)]
        for _ in range(175):
            cy = rand(y0+4, y1-4)
            start = rand(0, w)
            end = start+rand(12, 212)
            width = pick([1, 1, 1, 2, 3])
            col = shades[base+pick([-2, -1, -1, 1, 1, 2])]
            for x in range(start, end):
                u = x % w
                y = cy + round(1.3*sin(tau*u*4/w + cy*.04) + .55*sin(tau*u*9/w))
                for k, l, size in knots:
                    dist = min(abs(u-k), w-abs(u-k))
                    if dist < 3*size and abs(cy-l) < 15:
                        y += round((1-dist/(3*size))**2 * (1-abs(cy-l)/15) * (9 if cy >= l else -9))
                length = min(width, 1+(x-start)//25, 1+(end-x)//25)
                d.line((u, y, u, y+length-1), col)
        for x, y, size in knots:
            for dx in (-w, 0, w):
                for j, index in enumerate([base-1, base+1, base-1, base-2, 2]):
                    rx, ry = size-j*2, 5-j
                    d.ellipse((x+dx-rx, y-ry, x+dx+rx, y+ry), shades[index])
        for j, index in enumerate([0, 2, base+2, base+1]):
            d.line((0, y0+j, w, y0+j), shades[index])
        d.line((0, y1-1, w, y1-1), shades[2])
        for _ in range(14):
            u = rand(0, w)
            d.line((u, y0+2, u+rand(2, 21), y0+2), shades[base+3])
        u = rand(8, w-9)
        d.line((u, y0+2, u, y1-2), shades[1])
        d.line((u+1, y0+2, u+1, y1-2), shades[base+1])
        for v in (y0+10, y1-11):
            for x in (u-6, u+6):
                ring(d, x, v, 2, shades[2], shades[4])
                d.point((x-1, v-1), shades[7])
    save(im.convert('RGB'), 'chart-walnut')


def binding():
    m = 44
    w, h = Image.open(Path(__file__).with_name('terrain-original-simplified.webp')).size
    frame = new(w+2*m, h+2*m)
    d = ImageDraw.Draw(frame)
    inset(d, (0, 0, frame.width-1, frame.height-1), ink, plum, bark, brass, light,
          bronze, plum, deep, teal, jade, deep, bronze, gold, bark, ochre, paper, cream)
    for _ in range(18000):
        x, y = rand(14, frame.width-15), rand(14, frame.height-15)
        if x < m or y < m or x >= w+m or y >= h+m:
            d.line((x, y, x+rand(1, 5), y), pick([paper, light, '#efcd8d']))
    for i, c in [(19, shadow), (22, plum), (29, plum), (33, shadow), (36, bronze),
                 (37, light), (38, bark), (39, ink), (40, teal), (41, deep), (42, ink), (43, ink)]:
        d.rectangle((i, i, frame.width-i-1, frame.height-i-1), outline=c)
    for swap, span in [(False, w), (True, h)]:
        strip = new(span, m)
        s = ImageDraw.Draw(strip)
        count = round(span/36/2)*2
        for i in range(count):
            x0, x1 = round(i*span/count), round((i+1)*span/count)
            s.rectangle((x0, 23, x1-1, 28), (bark if i % 4 else teal) if i % 2 == 0 else light)
            s.line((x0, 21, x0, 31), plum)
            s.line(((x0+x1)//2, 27, (x0+x1)//2, 31), plum)
            for x in range(x0, x1, 6):
                s.point((x, 17), shadow)
            if i % 4 == 0:
                diamond(s, x0, 9, 6, ink, bronze, gold, light, brass)
                for k in (x0+11, x1-11):
                    s.line((k, 8, k+4, 8), brass)
        if swap:
            strip = strip.transpose(Image.Transpose.TRANSPOSE)
            frame.alpha_composite(strip, (0, m))
            frame.alpha_composite(strip.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (w+m, m))
        else:
            frame.alpha_composite(strip, (m, 0))
            frame.alpha_composite(strip.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (m, h+m))
    corner = new(116, 116)
    s = ImageDraw.Draw(corner)
    for i, c in enumerate([ink, bronze, light, gold, bronze, deep, teal]):
        s.polygon([(i, i), (111-3*i, i), (96-3*i, 15-i), (65, 15-i),
                   (48-i, 31-i), (48-i, 48-i), (31-i, 48-i), (15-i, 65),
                   (15-i, 96-3*i), (i, 111-3*i)], c)
    for x, y in ((64, 8), (8, 64)):
        diamond(s, x, y, 7, ink, bronze, light, gold, bark, plum)
    ring(s, 24, 24, 22, ink, bronze, gold, light, bronze, deep, teal)
    star(s, 24, 24, 18, light, brass, bronze)
    ring(s, 24, 24, 6, ink, light, bronze, '#882638', '#d85343')
    s.point((23, 23), '#ffdca0')
    for side in (0, 1):
        for bottom in (0, 1):
            jewel = corner
            if side:
                jewel = jewel.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            if bottom:
                jewel = jewel.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            frame.alpha_composite(jewel, ((frame.width-116)*side, (frame.height-116)*bottom))
    # No opaque pixels inside the actual map.
    d.rectangle((m, m, w+m-1, h+m-1), (0, 0, 0, 0))
    save(frame, 'chart-binding')


def compass():
    im = new(87, 100)
    d = ImageDraw.Draw(im)
    ring(d, 43, 9, 9, ink, gold, brass, bronze, ink, (0, 0, 0, 0))
    inset(d, (39, 13, 47, 21), ink, bronze, brass)
    for y in (58, 55, 53):
        ring(d, 43, y, 41, ink, bark, bronze, brass)
    ring(d, 43, 53, 40, bronze, gold, light, brass, bronze, plum, gold, bronze, deep, teal)
    d.arc((4, 14, 82, 92), 15, 118, bronze, 2)
    d.arc((4, 14, 82, 92), 190, 258, light, 2)
    for i in range(64):
        a = i*tau/64
        tick = 4 if i % 4 == 0 else 2
        def at(r):
            return 43+round(cos(a)*r), 53+round(sin(a)*r)
        d.line([at(31), at(31-tick)], gold if tick > 2 else '#92aa89')
    ring(d, 43, 53, 25, brass, deep, '#24404b')
    star(d, 43, 53, 24, cream, brass, bronze)
    d.polygon([(41, 52), (51, 26), (46, 55), (35, 80)], '#a73535', ink)
    d.line([(41, 54), (51, 26)], '#ff7950')
    d.polygon([(41, 52), (46, 54), (35, 80)], '#ace6df', deep)
    ring(d, 43, 53, 5, ink, bronze, gold, light, bronze)
    for x, y in ((18, 28), (68, 28), (18, 78), (68, 78)):
        ring(d, x, y, 2, bronze, light)
    return im


def logbook():
    im = new(126, 158)
    d = ImageDraw.Draw(im)
    inset(d, (2, 7, 119, 144), ink, plum, '#893540', ink, bronze, paper)
    for y in range(135, 142, 2):
        d.line((4, y, 115, y), ochre)
    d.polygon([(74, 129), (85, 129), (85, 156), (79, 151), (74, 156)], '#a93242', plum)
    inset(d, (2, 1, 119, 135), ink, plum, '#b7644e', '#763141', '#632737')
    inset(d, (16, 6, 114, 130), plum, gold, bronze, '#843443', '#783440')
    d.rectangle((22, 12, 108, 124), outline=brass)
    for i in range(1300):
        x, y = rand(24, 106), rand(13, 123)
        d.point((x, y), pick(['#803643', '#6a3041']))
    for x, dx in ((18, 1), (112, -1)):
        for y, dy in ((8, 1), (128, -1)):
            d.polygon([(x, y), (x+dx*19, y), (x, y+dy*19)], brass, gold)
            diamond(d, x+dx*5, y+dy*5, 4, bark, gold, plum)
    for y in (12, 30, 104, 122):
        inset(d, (2, y, 15, y+5), plum, bronze, gold)
    d.line((7, 3, 7, 131), '#b05a51')
    for x in (64, 65):
        d.ellipse((x-33, 35, x+33, 101), outline=brass)
    for y in (27, 109):
        diamond(d, 65, y, 6, bronze, gold, plum, gold)
    ring(d, 65, 68, 29, gold, bark, plum)
    # A naval anchor on the cover.
    d.line((65, 54, 65, 85), brass, 5)
    d.line((64, 54, 64, 85), gold, 2)
    ring(d, 65, 51, 6, bronze, gold, brass, plum)
    d.line((52, 60, 78, 60), gold, 3)
    d.arc((46, 46, 84, 86), 19, 161, brass, 4)
    d.arc((46, 46, 84, 86), 19, 161, light)
    for x, s in ((46, 1), (84, -1)):
        d.polygon([(x, 68), (x-s*2, 79), (x+s*8, 75)], gold)
    for x in (102, 106):
        inset(d, (x, 62, 123, 74), ink, bronze, brass)
    diamond(d, 111, 68, 5, plum, light, deep, jade)
    return im


def note():
    im = new(131, 76)
    d = ImageDraw.Draw(im)
    inset(d, (0, 0, 130, 75), ink, shadow, ochre, paper, cream)
    d.line([(3, 72), (64, 27), (127, 72)], ochre, 2)
    d.line([(3, 71), (64, 26), (127, 71)], light)
    d.polygon([(2, 3), (64, 49), (128, 3)], paper, shadow)
    d.line([(3, 2), (64, 46), (127, 2)], light, 2)
    d.line([(3, 3), (64, 46), (127, 3)], ochre)
    d.line((0, 36, 130, 36), '#9c4741', 2)
    d.line((65, 0, 65, 74), '#9c4741', 2)
    for _ in range(9):
        ring(d, rand(60, 70), rand(32, 40), 9, '#7b2733', '#ae373c')
    ring(d, 65, 36, 12, '#7e2532', '#ef7151', '#bb393b', '#852739', '#ac3439')
    star(d, 65, 36, 8, '#f08056', '#e25a45', '#ef7151')
    return im


def writing():
    im = new(164, 107)
    layer(im, note(), 0, 19, -8)
    d = ImageDraw.Draw(im)
    for y in range(82, 68, -1):
        d.ellipse((104, y-10, 142, y+9), '#132636' if y < 82 else ink, ink)
    for x, c in [(106, teal), (107, jade), (109, teal), (111, '#79a7a0'), (112, jade), (114, teal)]:
        d.line((x, 72, x, 84), c)
    d.ellipse((104, 59, 142, 80), teal, ink)
    d.ellipse((106, 60, 140, 78), jade, '#7f9e89')
    d.ellipse((110, 56, 136, 74), brass, plum, 2)
    d.ellipse((110, 54, 136, 70), gold, bark)
    d.ellipse((113, 56, 133, 68), ink, bronze)
    d.ellipse((115, 58, 131, 65), '#142338', deep)
    d.polygon([(128, 53), (127, 42), (127, 29), (132, 20), (133, 25), (137, 13), (147, 6),
               (162, 0), (157, 14), (150, 23), (156, 20), (151, 29), (138, 38), (145, 36),
               (136, 46)], '#ecddbf', plum)
    d.polygon([(128, 51), (146, 22), (158, 6), (148, 24), (138, 38), (144, 37)],
              '#b4abb0')
    d.line([(124, 62), (131, 43), (143, 23), (158, 5)], '#967e74', 2)
    d.line([(123, 62), (130, 43), (142, 23), (157, 5)], '#fff7d1')
    for x, y in [(129, 40), (133, 31), (137, 25), (143, 18), (149, 12)]:
        d.line((x, y, x+1, y-6), '#fff9df')
        d.line((x+6, y, x+13, y-5), '#ddd1bf')
    return im


def instruments():
    im = new(228, 111)
    d = ImageDraw.Draw(im)
    # A pair of brass dividers and a short graduated scale.
    ruler = new(142, 19)
    s = ImageDraw.Draw(ruler)
    inset(s, (0, 0, 141, 18), ink, bronze, gold, brass)
    for i in range(33):
        u = 6+4*i
        s.line((u, 3, u, 10 if i % 4 == 0 else 6), bark)
    layer(im, ruler, 6, 42, -9)
    for x, y in [(62, 94), (102, 96)]:
        d.line((122, 18, x, y), ink, 6)
        d.line((122, 18, x, y), bronze, 4)
        d.line((121, 18, x-1, y), gold, 2)
        d.line((x, y, x-5 if x == 62 else x-1, y+8), '#bcb1a3')
    ring(d, 122, 18, 9, ink, bronze, gold, brass, bronze, plum, gold)
    d.line((96, 46, 119, 46), bronze, 3)
    d.line((96, 45, 119, 45), light)
    layer(im, compass(), 132, 1, -4)
    return im


walnut()
binding()
save(logbook().rotate(13, expand=True), 'chart-log')
save(instruments(), 'chart-compass')
save(writing(), 'chart-letter')
