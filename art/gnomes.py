"""
The gnomes who sail the other ship: public/models/gnomes.glb. Four of them, each in jointed pieces that the game
poses: `body_N`, `head_N` about the neck, `upper_N` about the shoulder and `fore_N` about the elbow, and what they hold.
Everything about them is pressed, polished and pleased with itself. Sculpted facing -Z and turned to face +X.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot.clay import F, ball, blend, carve, chain, clay, limb, meet, mirrored, openness, sharpness, slab, surface
from grot.glb import write_glb
from grot.shape import Shape, noise, rgb

V = lambda *a: np.array(a, float)
BRASS, LEATHER, SKIN, FLUSH = '#d9a53a', '#3b2a26', '#e8b394', '#d4685a'
LOOKS = [
    {'coat': '#e9e4d4', 'trim': '#2c4f86', 'hat': '#2c4f86', 'beard': '#f4f1e8', 'style': 'grand', 'fat': 1.08, 'tall': 1.0},     # The captain.
    {'coat': '#2f5f96', 'trim': '#d9a83e', 'hat': '#b8322a', 'beard': '#efe3c4', 'style': 'spade', 'fat': 1.0, 'tall': 1.12},
    {'coat': '#3d7f50', 'trim': '#e0c27a', 'hat': '#c2452c', 'beard': '#c98d4e', 'style': 'fork', 'fat': 0.92, 'tall': 0.95},
    {'coat': '#7e3f70', 'trim': '#d9a83e', 'hat': '#a82a3a', 'beard': '#b9b3ae', 'style': 'curl', 'fat': 1.12, 'tall': 0.88},
]
NECK, SHOULDER, UPPER, FORE = V(0, .715, .0), V(.215, .635, .0), .155, .15
shapes = {}


class Piece:
    """Several sculpted surfaces that move as one. Shadow in the creases is painted in, from all of them together."""

    def __init__(self):
        self.made, self.fields = [], []

    def add(self, field, box, step, triangles, colour, rough=.85, metal=0., wear=1., thin=0.):
        self.fields.append(field)
        self.made.append((field, box, step, triangles, colour, rough, metal, wear, thin))
        return self

    def shape(self, about=(0, 0, 0)):
        whole = lambda p: np.minimum.reduce([f(p) for f in self.fields])
        co, normal, tint, worn, mat = [], [], [], [], []
        for field, box, step, triangles, colour, rough, metal, wear, thin in self.made:
            p, n, tris = surface(field, *box, step * 1.2, int(triangles * .5))
            open_ = np.clip(openness(whole, p, n), 0, 1)
            c = np.tile(rgb(colour), (len(p), 1)) if isinstance(colour, str) else colour(p, n)
            c = c * (1 + .18 * n[:, 1:2]) * (1 - (1 - open_)[:, None] * [.60, .70, .56])
            w = np.clip((sharpness(field, p, n) - .45) * 1.6, 0, 1) * wear * open_
            m = np.tile([metal, rough, thin, 0], (len(p), 1))
            # Three corners, the last of them twice, make a quad that the model writer turns back into a triangle.
            t = tris[:, [0, 1, 2, 2]]
            for out, data in ((co, p), (normal, n), (tint, c), (worn, w), (mat, m)):
                out.append(data[t])
        s = Shape(np.concatenate(co) - np.asarray(about, float))
        n = np.concatenate(normal)
        turn = lambda q: np.stack([-q[..., 2], q[..., 1], q[..., 0]], -1)
        s.co, n = turn(s.co), turn(n)
        s.tint, s.wear, s.mat = np.concatenate(tint), np.concatenate(worn), np.concatenate(mat)[:, 0, :3]
        s.normals = lambda crease=42: n
        return s


def painted(base, *spots):
    """A colour with others laid softly over it: (colour, where, reach, amount)."""
    def f(p, n):
        c = np.tile(rgb(base), (len(p), 1)) * (1 + .10 * noise(p[:, 0] * 23 + p[:, 1] * 31 + p[:, 2] * 19, 3))[:, None]
        for colour, at, reach, amount in spots:
            q = np.column_stack([np.abs(p[:, 0]), p[:, 1:]])
            k = np.exp(-(np.linalg.norm(q - at, axis=1) / reach) ** 2)[:, None] * amount
            c = c + (rgb(colour) - c) * k
        return c
    return f


def body(look):
    fat = look['fat']
    grand = look['style'] == 'grand'
    trunk = clay((ball((0, .44, -.012), (.225 * fat, .20, .205 * fat)), 0), (ball((0, .60, .005), (.185, .15, .15)), .07), (limb((0, .66, 0), (0, .72, 0), .085), .04), (mirrored(ball(SHOULDER - V(.03, .01, 0), .068)), .05))
    fold = lambda p: .006 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 11) * np.clip((.42 - p[:, 1]) / .2, 0, 1)

    def coat(p):
        r = np.hypot(p[:, 0] / fat, p[:, 2] * 1.06 / fat)
        bell = r - (.212 + .26 * np.clip(.42 - p[:, 1], 0, .3) + fold(p))
        d = blend(trunk(p), meet(bell, np.abs(p[:, 1] - .30) - .115, .02), .03)
        # Split behind and in front, as the best ones are.
        d = carve(d, meet(np.abs(p[:, 0]) - .012 - .14 * np.clip(.36 - p[:, 1], 0, 1), p[:, 1] - .37, 0), .008)
        return d

    legs = mirrored(limb((.085, .10, 0), (.085, .30, 0), .066, .085))
    boot = mirrored(clay((limb((.088, .17, .01), (.09, .06, .01), .078, .070), 0), (limb((.09, .055, .0), (.096, .058, -.12), .064, .068), .03), (ball((.098, .088, -.175), (.040, .036, .045)), .05)))
    sole = lambda p: meet(boot(p) - .007, np.abs(p[:, 1] - .008) - .012, .003)
    cut_boot = lambda p: meet(boot(p), .004 - p[:, 1], .004)
    cuff = mirrored(lambda p: meet(np.hypot(p[:, 0] - .088, p[:, 2] - .008) - .088, np.abs(p[:, 1] - .195) - .022, .01))
    belt = lambda p: meet(coat(p) - .014, np.abs(p[:, 1] - .405) - .026, .006)
    front = -.235 * fat
    buckle = lambda p: carve(slab((0, .405, front - .004), (.050, .042, .016), .006)(p), slab((0, .405, front - .01), (.030, .024, .05), .004)(p), .003)
    hem = lambda p: meet(coat(p) - .007, np.abs(p[:, 1] - .197) - .016, .005)
    lapel = lambda p: meet(meet(coat(p) - .008, np.abs(np.abs(p[:, 0]) - .036) - .010, .004), np.maximum(p[:, 2], np.abs(p[:, 1] - .54) - .13), .003)

    def buttons(p):
        d = np.full(len(p), 9., F)
        for y in (.46, .52, .58, .64):
            d = np.minimum(d, np.hypot(np.abs(p[:, 0]) - .072, p[:, 1] - y) - .0125)
        return meet(meet(coat(p) - .013, d, .004), p[:, 2], 0)
    s = Piece()
    s.add(legs, ((-.2, .06, -.12), (.2, .36, .12)), .008, 500, painted('#d9d2bd'))
    s.add(coat, ((-.33, .17, -.31), (.33, .78, .31)), .0075, 5200, painted(look['coat'], ('#5a4a58', (0, .2, 0), .16, .35)), rough=.9, wear=.4)
    s.add(cut_boot, ((-.2, -.01, -.25), (.2, .2, .1)), .006, 1500, painted('#2c2326'), rough=.25, wear=.5)
    s.add(sole, ((-.2, -.02, -.25), (.2, .04, .1)), .006, 500, '#7a5636')
    s.add(cuff, ((-.2, .16, -.1), (.2, .23, .12)), .006, 500, look['trim'], rough=.8)
    s.add(belt, ((-.3, .37, -.3), (.3, .44, .3)), .006, 1000, painted(LEATHER), rough=.4)
    s.add(buckle, ((-.07, .35, front - .04), (.07, .46, front + .04)), .0035, 700, BRASS, rough=.25, metal=.9)
    s.add(hem, ((-.34, .17, -.32), (.34, .23, .32)), .006, 1300, look['trim'], rough=.85)
    s.add(lapel, ((-.07, .40, -.28), (.07, .70, .02)), .005, 700, look['trim'], rough=.85)
    s.add(buttons, ((-.1, .43, -.28), (.1, .67, .0)), .0035, 800, BRASS, rough=.25, metal=.9)
    if grand:  # Epaulettes, with a fringe.
        pad = mirrored(lambda p: meet(ball((.205, .705, 0), (.075, .024, .065))(p), .69 - p[:, 1], .004))
        fringe = mirrored(clay(*[(limb((.205 + .066 * np.cos(a), .700, .058 * np.sin(a)), (.205 + .082 * np.cos(a), .655, .072 * np.sin(a)), .0095, .008), .002) for a in np.linspace(-1.9, 1.9, 11)]))
        s.add(pad, ((-.3, .66, -.09), (.3, .74, .09)), .005, 700, BRASS, rough=.35, metal=.7)
        s.add(fringe, ((-.31, .63, -.1), (.31, .72, .1)), .0045, 1500, BRASS, rough=.45, metal=.6)
    return s.shape()


def head(look):
    tall, style = look['tall'], look['style']
    face = clay((ball((0, .86, -.01), (.150, .145, .140)), 0), (mirrored(ball((.075, .825, -.098), (.050, .042, .042))), .03), (mirrored(ball((.150, .855, .01), (.022, .045, .032))), .02),
                ('-', mirrored(ball((.054, .886, -.150), (.028, .022, .02))), .012), (mirrored(limb((.022, .912, -.140), (.088, .930, -.112), .013, .010)), .012))
    nose = clay((ball((0, .848, -.168), (.046, .042, .044)), 0), (mirrored(ball((.034, .838, -.152), .020)), .012))
    eye = mirrored(ball((.054, .884, -.128), .0215))
    # Half shut. They have seen better.
    lid = mirrored(lambda p: meet(ball((.054, .884, -.128), .0250)(p), .889 - p[:, 1] - .15 * (p[:, 0] - .054), .002))
    brow = mirrored(chain([(.022, .925, -.150), (.058, .946, -.146), (.098, .932, -.112)], [.012, .016, .006], .004))
    strand = lambda p, k: .0065 * np.sin(np.arctan2(p[:, 0], .12 - p[:, 2]) * 26 + 1.5 * np.sin(p[:, 1] * 21 + k) + k)
    curls = lambda s_: chain([(s_ * .016, .812, -.176), (s_ * .070, .794, -.172), (s_ * .118, .806, -.140), (s_ * .148, .842, -.128), (s_ * .136, .866, -.140)], [.020, .026, .019, .011, .005], .008)
    if style == 'grand':
        drape = clay((ball((0, .765, -.085), (.150, .10, .085)), 0), (ball((0, .64, -.150), (.135, .15, .066)), .06), (ball((0, .525, -.200), (.085, .10, .046)), .05))
    elif style == 'spade':
        drape = clay((ball((0, .765, -.085), (.145, .09, .082)), 0), (ball((0, .655, -.160), (.105, .13, .055)), .05), (limb((0, .60, -.19), (0, .505, -.225), .05, .012), .04))
    elif style == 'fork':
        drape = clay((ball((0, .765, -.085), (.142, .09, .080)), 0), (mirrored(chain([(.04, .70, -.155), (.062, .61, -.205), (.088, .56, -.235), (.120, .565, -.250)], [.055, .040, .024, .007], .02)), .04))
    else:
        drape = clay((ball((0, .765, -.085), (.150, .085, .085)), 0), *[(ball((x, y, z), .046), .018) for x, y, z in ((-.09, .70, -.14), (0, .69, -.165), (.09, .70, -.14), (-.055, .635, -.175), (.055, .635, -.175), (0, .585, -.195))], (ball((0, .66, -.15), (.06, .07, .035)), .03))
    sides = mirrored(chain([(.135, .90, -.02), (.142, .83, -.045), (.115, .77, -.09)], [.022, .034, .04], .01))
    mouth = ball((0, .795, -.19), (.034, .011, .05))
    beard = lambda p: carve(blend(blend(drape(p), sides(p), .03), ball((0, .845, .055), (.135, .115, .10))(p), .02) + strand(p, 0), mouth(p), .006)
    tache = lambda p: np.minimum(curls(1)(p), curls(-1)(p)) + .5 * strand(p, 2)
    top = .965 + .60 * tall
    bend = [(0, .955, .010), (0, .965 + .22 * tall, .012), (0, .965 + .42 * tall, .040), (0, top - .02, .125 if style != 'grand' else .05)]
    cone = chain(bend, [.158, .098, .047, .012], .02)
    hat = lambda p: meet(cone(p) - .004 * np.sin(p[:, 1] * 46 + 2 * np.sin(p[:, 0] * 17)) * np.clip((p[:, 1] - 1.0) * 5, 0, 1), .948 + .18 * p[:, 2] - p[:, 1], .01)
    band = lambda p: meet(cone(p) - .013, np.abs(p[:, 1] - .972 - .18 * p[:, 2]) - .028, .010)
    s = Piece()
    s.add(lambda p: np.maximum(face(p), p[:, 1] - 1.0), ((-.2, .69, -.2), (.2, 1.02, .16)), .0055, 2200, painted(SKIN, (FLUSH, V(.082, .832, -.13), .045, .75), (FLUSH, V(.16, .855, 0), .04, .5)), rough=.5, wear=0, thin=.2)
    s.add(nose, ((-.07, .79, -.23), (.07, .90, -.10)), .0045, 700, painted(FLUSH, (SKIN, V(0, .885, -.17), .03, .5)), rough=.38, wear=0, thin=.4)
    s.add(eye, ((-.09, .85, -.16), (.09, .92, -.09)), .004, 400, lambda p, n: np.where((np.hypot(np.abs(p[:, 0]) - .050, p[:, 1] - .881) < .0115)[:, None], rgb('#141018'), rgb('#f3efe4')), rough=.12, wear=0)
    s.add(lid, ((-.09, .85, -.17), (.09, .92, -.09)), .004, 400, painted('#d99d80'), rough=.5, wear=0)
    s.add(brow, ((-.12, .90, -.18), (.12, .97, -.09)), .0045, 500, look['beard'], rough=.8, wear=0)
    s.add(beard, ((-.21, .40, -.29), (.21, .97, .17)), .006, 4200, painted(look['beard'], ('#8a7a90', (0, .80, -.10), .06, .3)), rough=.8, wear=.2)
    s.add(tache, ((-.18, .76, -.22), (.18, .89, -.10)), .0045, 1300, look['beard'], rough=.75, wear=.2)
    s.add(hat, ((-.18, .90, -.2), (.18, 1.70, .2)), .007, 2000, painted(look['hat']), rough=.92, wear=.5)
    s.add(band, ((-.2, .90, -.21), (.2, 1.05, .21)), .006, 900, look['coat'] if style != 'grand' else BRASS, rough=.8 if style != 'grand' else .3, metal=0 if style != 'grand' else .8, wear=.3)
    if style == 'grand':  # An anchor on the front of it, in case anybody was in doubt.
        y, z = 1.075, -.128
        badge = clay((limb((0, y + .038, z + .008), (0, y - .036, z - .010), .0065), 0), (limb((-.024, y + .020, z), (.024, y + .020, z), .0055), .002), (chain([(-.036, y - .008, z), (-.024, y - .032, z - .006), (0, y - .040, z - .010), (.024, y - .032, z - .006), (.036, y - .008, z)], [.003, .007, .008, .007, .003]), .002))
        s.add(badge, ((-.06, y - .06, z - .03), (.06, y + .06, z + .04)), .0028, 700, BRASS, rough=.25, metal=.9)
    else:  # Or a bobble.
        s.add(ball(bend[-1], .034), (V(*bend[-1]) - .05, V(*bend[-1]) + .05), .006, 260, BRASS, rough=.25, metal=.9, wear=0)
    return s.shape(NECK)


def upper(look):
    f = lambda p: limb((0, 0, 0), (0, -UPPER, 0), .064, .054)(p) - .0025 * np.sin(p[:, 1] * 95 + p[:, 0] * 30)
    return Piece().add(f, ((-.08, -.23, -.08), (.08, .08, .08)), .007, 500, painted(look['coat']), rough=.9, wear=.3).shape()


def fore(look):
    s = Piece()
    s.add(limb((0, 0, 0), (0, -FORE + .03, 0), .054, .052), ((-.07, -.20, -.07), (.07, .07, .07)), .007, 400, painted(look['coat']), rough=.9, wear=.3)
    cuff = lambda p: meet(np.hypot(p[:, 0], p[:, 2]) - .064, np.abs(p[:, 1] + FORE - .035) - .026, .012)
    s.add(cuff, ((-.08, -.17, -.08), (.08, -.06, .08)), .006, 400, look['trim'], rough=.85, wear=.4)
    # A mitten, shut, with the thumb to the front.
    fist = clay((ball((0, -FORE - .038, 0), (.042, .046, .050)), 0), (limb((-.012, -FORE - .015, -.040), (.014, -FORE - .048, -.052), .017, .014), .008), *[('-', limb((.045, -FORE - .03, z), (.030, -FORE - .085, z), .004), .006) for z in (-.014, .012)])
    s.add(fist, ((-.06, -FORE - .10, -.08), (.06, -FORE + .02, .07)), .005, 800, painted('#f0ead8'), rough=.8, wear=0)
    return s.shape()


for i, look in enumerate(LOOKS):
    for name, make in (('body', body), ('head', head), ('upper', upper), ('fore', fore)):
        shapes[f'{name}_{i}'] = make(look)

# What they hold, in the fist at the origin: a tool runs forward along -Z here, and so along +X in the game.
shapes['spyglass'] = (Piece().add(clay((limb((0, 0, .10), (0, 0, -.06), .030, .030), 0), (limb((0, 0, -.06), (0, 0, -.20), .024, .024), .002)), ((-.05, -.05, -.25), (.05, .05, .15)), .005, 500, LEATHER, rough=.4)
                      .add(clay(*[(limb((0, 0, z), (0, 0, z - .014), r), 0) for z, r in ((.11, .034), (-.05, .034), (-.20, .030))]), ((-.05, -.05, -.26), (.05, .05, .16)), .005, 600, BRASS, rough=.22, metal=.9)).shape()
shapes['axe'] = (Piece().add(limb((0, 0, .16), (0, 0, -.42), .017, .015), ((-.04, -.04, -.46), (.04, .04, .2)), .005, 400, '#c9a46a')
                 .add(lambda p: meet(slab((0, -.055, -.37), (.020, .105, .062), .004)(p), np.abs(p[:, 0]) - .017 * np.clip((p[:, 1] + .165) / .09, .12, 1), .003), ((-.04, -.18, -.46), (.04, .07, -.28)), .004, 600, '#b9c0c8', rough=.25, metal=.9)).shape()
shapes['linstock'] = (Piece().add(limb((0, 0, .30), (0, 0, -.55), .014, .013), ((-.03, -.03, -.6), (.03, .03, .35)), .005, 400, '#c9a46a')
                      .add(chain([(0, -.02, -.52), (.02, .03, -.55), (0, .045, -.60), (-.01, .02, -.66)], .013), ((-.05, -.06, -.7), (.05, .08, -.48)), .004, 300, '#d9cba0')).shape()
shapes['cup'] = (Piece().add(lambda p: carve(clay((ball((0, .02, -.03), (.045, .050, .045)), 0), (chain([(.04, .035, -.03), (.066, .03, -.03), (.060, .0, -.03), (.036, -.005, -.03)], .007), .004))(p), limb((0, .03, -.03), (0, .12, -.03), .040)(p), .004), ((-.07, -.05, -.1), (.09, .06, .04)), .004, 700, '#f6f2ea', rough=.18, wear=0)
                 .add(limb((0, .032, -.03), (0, .034, -.03), .036), ((-.05, -.02, -.08), (.05, .08, .02)), .006, 60, '#7a3f1c', rough=.15, wear=0)).shape()
shapes['needle'] = Piece().add(limb((0, 0, .06), (0, 0, -.26), .009, .003), ((-.03, -.03, -.3), (.03, .03, .1)), .004, 160, '#c8ced6', rough=.2, metal=.9).shape()

print({k: len(v) for k, v in shapes.items()})
write_glb('public/models/gnomes.glb', shapes)
if os.environ.get('GROTWORKS_LOOK'):
    from grot import stage

    def posed(i, dx):
        out = [shapes[f'body_{i}'], shapes[f'head_{i}']]
        moves = [(0, 0, 0), NECK]
        for s_ in (-1, 1):
            out += [shapes[f'upper_{i}'], shapes[f'fore_{i}']]
            at = V(0, SHOULDER[1], SHOULDER[0] * s_)
            moves += [at, at - V(0, UPPER, 0)]
        done = []
        for s, m in zip(out, moves):
            q = Shape(s.co + np.asarray(m, float) + V(0, 0, dx))
            q.tint, q.wear, q.mat, n = s.tint, s.wear, s.mat, s.normals()
            q.normals = lambda crease=42, n=n: n
            done.append(q)
        return done
    cast = [s for i in range(4) for s in posed(i, (i - 1.5) * .72)]
    stage.picture(f"{os.environ['GROTWORKS_LOOK']}/gnomes.png", cast, (3.4, 1.25, .5), (0, .78, 0), 42, (1400, 900), 32)
