"""Generate pixel-art travel sprites matching the atlas sprite palette and outline style."""
from pathlib import Path
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / 'public/assets/travel'
OUT.mkdir(parents=True, exist_ok=True)

# Shared palette extracted directly from output/map-only/assets/sprites/*.png
PAL = {
    '.': (0, 0, 0, 0),
    'k': (59, 45, 60, 255),      # #3b2d3c dark plum outline
    's': (42, 33, 44, 150),      # subtle ground shadow
    'w': (129, 67, 64, 255),     # #814340 dark wood / leather
    'b': (166, 98, 66, 255),     # mid chestnut horse / wood
    'm': (198, 116, 69, 255),    # #c67445 warm camel / tan
    'g': (229, 164, 80, 255),    # #e5a450 ochre gold
    'y': (246, 196, 119, 255),   # #f6c477 light sand / gold highlight
    'l': (255, 244, 168, 255),   # #fff4a8 warm lantern / bright gold
    'c': (255, 240, 214, 255),   # #fff0d6 cream canvas / white horse
    'd': (217, 202, 198, 255),   # #d9cac6 shaded cloth / grey stone
    'a': (169, 152, 160, 255),   # #a998a0 stone mid
    'p': (113, 96, 115, 255),    # #716073 stone dark
    'r': (185, 67, 56, 255),     # #b94338 cinnabar red
    'o': (218, 96, 74, 255),     # bright vermilion highlight
    't': (35, 128, 131, 255),    # #238083 teal roof
    'e': (117, 210, 183, 255),   # #75d2b7 bright teal highlight
    'u': (54, 111, 148, 255),    # #366f94 slate blue
    'z': (37, 70, 87, 255),      # #254657 deep blue-teal
    'i': (234, 245, 248, 255),   # #eaf5f8 bright rail ivory-silver
}


def render(grid, name):
    h = len(grid)
    w = len(grid[0])
    assert all(len(row) == w for row in grid), f'{name}: jagged rows {[len(r) for r in grid]}'
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    px = im.load()
    for y, row in enumerate(grid):
        for x, ch in enumerate(row):
            px[x, y] = PAL[ch]
    im.save(OUT / name)
    return im


# 1. East Asian covered carriage + chestnut horse (26x18, facing right)
CARAVAN_EAST = [
    '..........................',
    '..k..kkkkkkk..k...........',
    '.kkktteeeeettkkk..........',
    'kkttttttttttttkk..........',
    '.kkrgllllllgrkk.......kk..',
    '.kkccddddddcckk......kbbk.',
    '.kkcclllllccckk.....kbbmmk',
    '.kkccddddddcckk...kkbbmkk.',
    '.kkwwwwwwwwwwkk.kkbbbbmk..',
    '.kkwggwwwwggwkkkkbbbbmmk..',
    '..kwwwwwwwwwwkk.kbbmmbbk..',
    '..kkgkk..kkgkk..kbk..kbk..',
    '..kgygk..kgygk..kbk..kbk..',
    '..kkgkk..kkgkk..kbk..kbk..',
    '...kkk....kkk...kk....kk..',
    '..ssssssssssssssssssssss..',
    '..........................',
    '..........................',
]

# 2. Western European hooded merchant wagon + grey draft horse (26x18, facing right)
CARAVAN_WEST = [
    '..........................',
    '...kkkkkkkkk..............',
    '..kccccddccck.............',
    '.kcccccdddccck............',
    '.kccdddddddcck........kk..',
    '.kcccdrrdddcck.......kcck.',
    '.kccdddddddcck......kccddk',
    '.kkwwwwwwwwwwkk...kkccdkk.',
    '.kkwbbwwwwbbwkk.kkccccdk..',
    '.kkwggwwwwggwkkkkccddcck..',
    '..kwwwwwwwwwwkk.kccddcck..',
    '..kkgkk..kkgkk..kdk..kdk..',
    '..kgygk..kgygk..kdk..kdk..',
    '..kkgkk..kkgkk..kdk..kdk..',
    '...kkk....kkk...kk....kk..',
    '..ssssssssssssssssssssss..',
    '..........................',
    '..........................',
]

# 3. Silk Road / MENA laden camel pair (26x18, facing right)
CARAVAN_DESERT = [
    '..........................',
    '..........................',
    '..........................',
    '.....kk.........kk....kk..',
    '....krrk....kk.krrk..kmmk.',
    '...kroyrk..kmmkroyrkkmmyyk',
    '..kmmggmmkkmmykmmggmmmykk.',
    '..kmmyyymmkmmkkmmyyymmk...',
    '..kmmryrmmmkk.kmmryrmmk...',
    '...kmmmmmmk....kmmmmmmk...',
    '...kmkkkmmk....kmkkkmmk...',
    '...kmk..kmk....kmk..kmk...',
    '...kmk..kmk....kmk..kmk...',
    '...kmk..kmk....kmk..kmk...',
    '...kk....kk....kk....kk...',
    '..ssssssssssssssssssssss..',
    '..........................',
    '..........................',
]

# 4. Player Party / Expedition Bannerman on white warhorse (26x24, facing right)
PLAYER_PARTY = [
    '..........................',
    '..........kkkkkkkkkkk.....',
    '..........krrrrrrrrrokk...',
    '..........krrllllrrrokk...',
    '..........krrrrrrrrrkk....',
    '..........krrlrrlrrrokk...',
    '..........kggggggggggkk...',
    '..........kgkkkkkkkkkk....',
    '..........kgk.............',
    '.......kkkkkk.............',
    '......kllllkgk............',
    '......krrorkgk............',
    '.....kkzzzzkgk......kkk...',
    '....kzzzggzkgk.....kcckk..',
    '....kzzrrrrkgk....kccddkk.',
    '....kzzwwwwkgk..kkcccdddk.',
    '...kcccddddckkkkkccccdkkk.',
    '..kccddddcccccccccccdkk...',
    '..kckkcccggggccccccddk....',
    '...k..kcckkkkkkcckkcdk....',
    '......kck......kck.kck....',
    '......kck......kck.kck....',
    '......kk.......kk...kk....',
    '...ssssssssssssssssssss...',
]

# 5. East Asian roadside relay pavilion / 驿馆 with upturned eaves (18x16)
POST_EAST = [
    '..................',
    '......kkkkkk......',
    '.k..kktteettkk..k.',
    '.kkkttttttttttkkk.',
    '..kkttttttttttkk..',
    '...kkrrrrrrrrkk...',
    '...kkccclllcckk...',
    '...kkcckllkcckk...',
    '...kkcckggkcckk...',
    '...kkwwkggkwwkk...',
    '...kkwwkggkwwkk...',
    '..kkpppaaaapppkk..',
    '..kkkkkkkkkkkkkk..',
    '..ssssssssssssss..',
    '..................',
    '..................',
]

# 6. Western stone roadside inn / 客栈 with chimney and warm hearth light (18x16)
POST_WEST = [
    '..................',
    '............kkk...',
    '.....kkkkkk.kpk...',
    '...kkrrrrrrkkpk...',
    '..kkroorrrrrkpk...',
    '.kkrrrrrrrrrrrkk..',
    '..kkkdddddddkkk...',
    '...kkddlllddkk....',
    '...kkddlllddkk....',
    '...kkddkggkddk....',
    '...kkaakggkaak....',
    '..kkpppkggkpppkk..',
    '..kkkkkkkkkkkkkk..',
    '..ssssssssssssss..',
    '..................',
    '..................',
]

# 7. Desert / Silk Road caravanserai / 商队驿站 with teal dome & gold finial (18x16)
POST_DESERT = [
    '........kl........',
    '.......kkkk.......',
    '.....kktteekk.....',
    '....kkttttttkk....',
    '..kkkttttttttkkk..',
    '..kyykkkkkkkkkyk..',
    '..kyyyyyyyyyyyyk..',
    '..kyyykggggkyyyk..',
    '..kyllkggggkllyk..',
    '..kyyykwwwwkyyyk..',
    '..kgggkwwwwkgggk..',
    '..kgggkwwwwkgggk..',
    '..kkkkkkkkkkkkkk..',
    '..ssssssssssssss..',
    '..................',
    '..................',
]

# 8. Moe-Rail light battery railcar / 萌铁轻载车组 (28x18, facing right)
TRAIN_MOE = [
    '............................',
    '............................',
    '........kk...kk.............',
    '.......kllk.kllk............',
    '.....kkkkkkkkkkkkkkkkk......',
    '....keeeeeeeeeeeeeeeeek.....',
    '...ktttttttttttttttttttk....',
    '..kzziiiiiiiiiiiiiiiiizzk...',
    '..kzillkzlkkillkzlkkilzzkk..',
    '..kzillkzlkkillkzlkkilzllk..',
    '..kzzuuuuuuuuuuuuuuuuuzzkk..',
    '..kggggggggggggggggggggggk..',
    '..kzzzzzzzzzzzzzzzzzzzzzzk..',
    '...kkppk..kkppk..kkppk..kk..',
    '....kdk....kdk....kdk.......',
    '..ssssssssssssssssssssssss..',
    '............................',
    '............................',
]

sprites = [
    (CARAVAN_EAST, 'caravan_east.png'),
    (CARAVAN_WEST, 'caravan_west.png'),
    (CARAVAN_DESERT, 'caravan_desert.png'),
    (PLAYER_PARTY, 'player_party.png'),
    (POST_EAST, 'post_east.png'),
    (POST_WEST, 'post_west.png'),
    (POST_DESERT, 'post_desert.png'),
    (TRAIN_MOE, 'train_moe.png'),
]

imgs = [render(g, name) for g, name in sprites]
print('Generated', len(imgs), 'sprites in', OUT)
