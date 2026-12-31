"""Generate and verify static WebP tiles for the original 2210 x 1020 survey."""
import argparse
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageChops

TOOLS = Path(__file__).resolve().parent
DEST = TOOLS.parents[1] / 'output/map-only/assets/map/tiles'
SIDE = 512


def build(check):
    with Image.open(TOOLS / 'terrain-atlas.webp') as original:
        master = original.convert('RGB')
    if master.size != (4420, 2040):
        raise ValueError(f'Unexpected atlas size: {master.size}')
    if not check:
        DEST.mkdir(exist_ok=True)
    files = set()

    def emit(name, image, quality=None):
        path = DEST / name
        files.add(path)
        if quality:
            encoded = BytesIO()
            image.save(encoded, 'WEBP', quality=quality, method=4)
            if not check:
                path.write_bytes(encoded.getvalue())
            image = Image.open(encoded).convert('RGB')
        elif not check:
            image.save(path, lossless=True, method=6)
        with Image.open(path) as tile:
            if tile.size != image.size or ImageChops.difference(tile.convert('RGB'), image).getbbox():
                raise ValueError(f'Wrong tile size or pixels: {path}')

    emit('overview.webp', master.resize((1105, 510), Image.Resampling.LANCZOS), quality=82)
    for scale, level in [(1, master.resize((2210, 1020), Image.Resampling.LANCZOS)), (2, master)]:
        for row, y in enumerate(range(0, level.height, SIDE)):
            for col, x in enumerate(range(0, level.width, SIDE)):
                # Include one neighbour pixel on each interior edge for fractional zooms.
                box = (max(0, x - 1), max(0, y - 1), min(level.width, x + SIDE + 1), min(level.height, y + SIDE + 1))
                emit(f'{scale}-{col}-{row}.webp', level.crop(box), quality=87 if scale == 1 else None)
    extra = set(DEST.iterdir()) - files
    if extra:
        raise ValueError(f'Unexpected tiles: {extra}')
    print(f'{len(files)} WebPs checked against master, {sum(p.stat().st_size for p in files)} bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='compare decoded pixels without writing')
    build(parser.parse_args().check)
