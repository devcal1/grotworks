"""
One goblin of the crew, sculpted and rigged: public/models/goblin-N.glb. Pass its number (0 to 3).
All share a skeleton (grot/rig.py) and differ in build, face and ears. Pass `heads` instead for what
any of them can wear on top, goblin-heads.glb, or `suit` for the diving suit, goblin-suit.glb.

What a player can choose the colour of is not painted here. Its tint is how much of each of three
inks it takes, with its shadows apart in `shade`; src/client/scene/body.ts mixes them:
  skin: base, light, flush.  cloth: overalls, shirt, stripe.  heads: hair, cloth.  suit: canvas, cloth, leather.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot import rig
from grot.clay import F, ball, blend, carve, chain, clay, gradient, limb, loft, meet, mirrored, openness, sharpness, slab, surface
from grot.shape import noise, rgb

LOOKS = [
    {   # The bosun: classic green, hooked nose, topknot and side whiskers.
        'skin': '#5d932a', 'light': '#b4c65a', 'flush': '#b8482c', 'cloth': '#a5302a', 'shirt': '#c9b493', 'hair': '#4b3a5e', 'eye': '#e8a326',
        'ear': dict(length=.33, wide=1.0, up=.62, back=.30), 'nose': dict(long=1.0, fat=1.0, hook=1.0), 'belly': .0, 'chin': 1.0, 'hairdo': 'topknot',
    },
    {   # The stoker: lanky and teal, ears straight out, needle nose, orange crest, striped jersey.
        'skin': '#2f8f7a', 'light': '#8cc4a0', 'flush': '#b8586a', 'cloth': '#c98a22', 'shirt': '#cfc3a6', 'hair': '#d2541c', 'eye': '#f0d84a',
        'ear': dict(length=.40, wide=.78, up=.12, back=.34), 'nose': dict(long=1.45, fat=.72, hook=.2), 'belly': -.022, 'chin': 1.25, 'hairdo': 'crest', 'stripes': '#2c4a63',
    },
    {   # The cook: round and sickly yellow, drooping ears, potato nose, bald with a great white moustache.
        'skin': '#b9b43a', 'light': '#e2dc94', 'flush': '#c23f34', 'cloth': '#2f5f96', 'shirt': '#b8a58c', 'hair': '#d9cfc0', 'eye': '#8fc4d8',
        'ear': dict(length=.29, wide=1.2, up=-.42, back=.22), 'nose': dict(long=.95, fat=1.45, hook=.5), 'belly': .045, 'chin': .7, 'hairdo': 'moustache',
    },
    {   # The diver: plum-skinned, tall bat ears, snub nose, wild black hair under brass goggles.
        'skin': '#80598f', 'light': '#bd96b4', 'flush': '#c4506a', 'cloth': '#4c7a35', 'shirt': '#a86a44', 'hair': '#26222c', 'eye': '#b8e04a',
        'ear': dict(length=.35, wide=1.08, up=1.35, back=.25), 'nose': dict(long=.62, fat=.95, hook=-.5), 'belly': .008, 'chin': .85, 'hairdo': 'shock',
    },
]
PART = sys.argv[sys.argv.index('--') + 1]
WHO = int(PART) if PART.isdigit() else 0
# The suit has to go round the stoutest of them.
LOOK = {**LOOKS[WHO], 'belly': .045} if PART == 'suit' else LOOKS[WHO]
INKS = np.eye(3)
# Shares are stored at this scale, to leave room for lit places above 1.
INK_ROOM = .6
LEATHER, DARK_LEATHER = '#5a3626', '#33211d'
BRASS, IRON = '#b07a2c', '#4a4850'
flat = lambda *a: np.array(a, F)
V = lambda *a: np.array(a, float)


# --- the bare goblin ---------------------------------------------------------------------------

def ear_shape():
    e = LOOK['ear']
    along = V(np.cos(e['up']), np.sin(e['up']), e['back'])
    along /= np.linalg.norm(along)
    face = V(.12, -.10, -1.0)
    width = np.array([.030, .058, .066, .058, .043, .029, .017, .0095, .006]) * e['wide']
    # Sweeps up and then curls over at the tip.
    side = np.array([0, .006, .010, .008, .004, .000, -.003, -.004, -.001])
    lift = np.array([0, -.004, -.006, -.004, .001, .007, .013, .017, .018])
    start = rig.EAR + V(-.022, 0, .012)
    shell = loft(start, along, face, e['length'], width, [.018, .015, .0125, .0115, .0105, .0095, .008, .007, .006], side, lift)
    bowl = loft(start + along * .026, along, face, e['length'] * .74, width[:8] * .70, [.013, .014, .012, .011, .010, .008, .006, .004], side[:8], lift[:8] + .0125)
    ridge = loft(start + along * .02, along, face, e['length'] * .5, [.008, .007, .006, .004], [.007, .006, .005, .003], [-.02, -.012, 0, .006], [.006, .002, .002, .006])
    return shell, clay((shell, 0), ('-', bowl, .010), (ridge, .010)), bowl


EAR_SHELL, EAR, EAR_BOWL = ear_shape()


def mouth_line(p):
    """The height at which the lips meet, all the way across."""
    return .9338 - .06 * np.maximum(np.abs(p[:, 0]) - .034, 0)


def slit(p):
    """The gap between the lips, deep enough to open."""
    d = meet(np.abs(p[:, 1] - mouth_line(p)) - .0031, p[:, 2] + .186, .002)
    return meet(d, np.abs(p[:, 0]) - .061, .003)


def head_field():
    n, chin = LOOK['nose'], LOOK['chin']
    long, fat, hook = n['long'], n['fat'], n['hook']
    bridge, mid = V(0, 1.040, -.226), V(0, 1.012, -.262 - .012 * (long - 1))
    tip = V(0, .984 - .010 * hook - .012 * (long - 1), -.262 - .042 * long)
    end = tip + V(0, -.017 * max(hook, 0) + .010 * max(-hook, 0), .006)
    return clay(
        (ball((0, 1.052, -.085), (.112, .098, .124)), 0),
        (ball((0, .958, -.135), (.092, .080, .094)), .05),
        (limb((.062, .938, -.10), (.030, .905, -.17), .038, .030), .035),
        (ball((0, .893 - .006 * chin, -.190 - .014 * chin), (.036, .028 + .004 * chin, .032)), .030),
        (ball((.074, .990, -.178), (.034, .024, .034)), .028),
        ('-', ball((.125, 1.025, -.160), (.030, .040, .040)), .035),
        (limb((.014, 1.050, -.221), (.082, 1.076, -.188), .020, .014), .022),
        ('-', ball((.049, 1.020, -.236), (.031, .021, .026)), .014),
        # Muzzle, lips and a wide sour mouth.
        (ball((0, .945, -.205), (.062, .036, .036)), .030),
        (chain([(0, .944, -.243), (.030, .945, -.234), (.062, .938, -.202)], [.010, .0095, .006]), .012),
        (chain([(0, .921, -.241), (.030, .924, -.231), (.056, .930, -.203)], [.0135, .012, .006]), .012),
        ('-', chain([(0, .933, -.256), (.032, .935, -.245), (.070, .930, -.203)], [.0035, .0035, .003]), .007),
        ('-', slit, .003),
        # Nose.
        (chain([bridge, mid, tip, end], np.array([.0145, .0195, .0265, .020]) * [1, fat ** .7, fat, fat], .02), .018),
        (ball(tip * [1, 1, 1] + V(.023 * fat, .002, .030), np.array([.0165, .0145, .021]) * fat), .014),
        ('-', ball(tip + V(.0125 * fat, -.0165 * fat, .020), np.array([.0068, .010, .0085]) * fat), .005),
        # Old skin: folds beside the mouth, bags under the eyes, a furrowed brow.
        ('-', chain([(.036, .985, -.222), (.060, .960, -.212), (.076, .922, -.180)], [.005, .0062, .004]), .012),
        (chain([(.022, 1.000, -.224), (.048, .996, -.222), (.076, 1.006, -.200)], [.006, .008, .005]), .010),
        ('-', chain([(0, 1.092, -.210), (.040, 1.096, -.200), (.072, 1.104, -.176)], [.005, .005, .003]), .010),
        ('-', chain([(0, 1.112, -.198), (.034, 1.115, -.192), (.060, 1.121, -.170)], [.005, .0045, .003]), .010),
        ('-', limb((.0085, 1.044, -.246), (.0065, 1.074, -.234), .0045, .003), .008),
        ('-', chain([(.078, .985, -.196), (.090, .960, -.172), (.088, .930, -.140)], [.004, .0055, .003]), .011),
        # Crow's feet, and rings across the bridge of the nose.
        ('-', limb((.078, 1.012, -.196), (.100, 1.004, -.168), .003), .007),
        ('-', limb((.079, 1.024, -.194), (.102, 1.026, -.166), .003), .007),
        ('-', limb((-.02, 1.032, -.238), (.02, 1.032, -.238), .004), .006),
        (EAR_BASE, .03),
        (EAR, .016),
    )


EAR_BASE = ball(rig.EAR + V(-.006, 0, .004), (.022, .030, .024))


def hand_field():
    h = rig.in_hand
    d = rig.DIGITS
    steps = [
        (limb(h(.0, 0, 0), h(.03, .002, 0), .031, .034), 0),
        (limb(h(.040, .022, 0), h(.074, .026, -.002), .023, .0215), .022),
        (limb(h(.040, -.018, 0), h(.074, -.024, -.002), .024, .0205), .022),
        (limb(h(.012, .020, .008), d['thumb'][0], .023, .021), .018),
    ]
    for name, thick in (('thumb', .0165), ('index', .0150), ('middle', .0158), ('ring', .0142)):
        a, b, c = d[name]
        steps += [(limb(a, b, thick, thick * .94), .010), (limb(b, c, thick * .98, thick * .72), .006),
                  (ball(b - rig.HAND_PALM * .003, thick * 1.10), .007)]
        if name != 'thumb':
            steps.append((ball(a - rig.HAND_PALM * .010, .0145), .010))
    # Palm hollow.
    steps.append(('-', ball(h(.062, .004, .034), (.020, .024, .020)), .016))
    return clay(*steps)


HAND = hand_field()


def claws():
    out = []
    for name, (a, b, c) in rig.DIGITS.items():
        along = (c - b) / np.linalg.norm(c - b)
        back = -rig.HAND_PALM + along * (rig.HAND_PALM @ along)
        out.append((limb(c + along * .002 + back * .006, c + along * .021 + rig.HAND_PALM * .002, .0082, .0028), 0))
    return mirrored(clay(*out))


def body_field():
    b = LOOK['belly']
    s, e, w = rig.SHOULDER, rig.ELBOW, rig.WRIST
    out = (e - s) / np.linalg.norm(e - s)
    return clay(
        (ball((0, .425, .022), (.118 + b * .5, .080, .098 + b * .5)), 0),
        (ball((0, .535, -.004 - b * .5), (.118 + b, .115, .104 + b)), .06),
        (ball((0, .478, .010 - b * .3), (.124 + b * .8, .070, .108 + b * .8)), .03),
        (ball((0, .680, .018), (.148, .105, .102)), .07),
        (ball((0, .745, .060), (.118, .085, .080)), .06),
        (ball((.062, .705, -.058), (.062, .044, .036)), .030),
        ('-', limb((0, .76, -.100), (0, .705, -.112), .003), .018),
        (limb((0, .79, .015), (0, .925, -.075), .066, .058), .045),
        (limb((.035, .845, .010), s + V(-.03, .02, .01), .034, .040), .040),
        # Arms: thin at the elbow, thick in the forearm.
        (ball(s, (.062, .062, .060)), .035),
        (limb(s, e, .050, .036), .020),
        (ball(s + out * .095 + V(.0, .0, -.014), (.043, .052, .043)), .022),
        (limb(e, w, .038, .031), .014),
        (ball(e + (w - e) * .34 + V(.006, 0, -.002), (.053, .068, .052)), .026),
        (ball(e + V(.004, .002, .026), .026), .014),
        (HAND, .012),
    )


def leg_field():
    return clay(
        (limb(rig.HIP + V(.004, .01, .004), rig.KNEE, .088, .066), 0),
        (limb(rig.KNEE, rig.ANKLE + V(0, .02, 0), .064, .058), .03),
        (ball((.060, .400, .060), (.068, .070, .062)), .04),
    )


HEAD, BODY, LEG = mirrored(head_field()), mirrored(body_field()), mirrored(leg_field())
SKIN = lambda p: blend(HEAD(p), BODY(p), .035)
TORSO = lambda p: blend(BODY(p), LEG(p), .05)


# --- clothes -----------------------------------------------------------------------------------

ripple = lambda p, size, seed=0: (np.sin(p[:, 0] * 37 / size + 1.3 * np.sin(p[:, 1] * 51 / size + seed) + p[:, 2] * 29 / size + seed)
                                  * np.sin(p[:, 1] * 43 / size + 1.1 * np.sin(p[:, 2] * 47 / size) + seed * 2)).astype(F)


def bunch(p, y, reach, count=3):
    """Cloth folds that pile up around a height."""
    near = np.exp(-((p[:, 1] - y) / reach) ** 2)
    return near * np.sin((p[:, 1] - y) / reach * count * 2.2 + np.arctan2(p[:, 2], np.abs(p[:, 0]) - .1) * 1.3)


def trousers(p):
    d = TORSO(p) - .013 - .003 * ripple(p, 1.6) - .0045 * bunch(p, .215, .055) - .003 * bunch(p, .36, .05, 2)
    d = meet(d, p[:, 1] - .488, .006)
    # The body's hands hang at this height too, and wear no trousers.
    return meet(meet(d, .165 - p[:, 1], .006), np.abs(p[:, 0]) - .235, 0)


def bib(p):
    front = meet(BODY(p) - .021 - .0015 * ripple(p, 2), -(BODY(p) - .002), .003)
    top, wide = .700, .083 + .30 * np.clip(.62 - p[:, 1], 0, .2)
    d = meet(front, np.abs(p[:, 0]) - wide, .008)
    d = meet(d, p[:, 1] - top, .008)
    d = meet(d, .45 - p[:, 1], .004)
    d = meet(d, p[:, 2] + .01, .004)
    # A pocket, stitched on.
    pocket = meet(meet(front - .007, np.abs(p[:, 0]) - .048, .006), np.abs(p[:, 1] - .612) - .036, .006)
    return np.minimum(d, meet(pocket, p[:, 2] + .01, 0))


def straps(p):
    x = np.abs(p[:, 0])
    line = np.where(p[:, 2] < .02, .072 + .10 * np.clip(p[:, 1] - .70, 0, .1), .082 - .42 * np.clip(.80 - p[:, 1], 0, .19))
    d = meet(BODY(p) - .021, -(BODY(p) - .004), .003)
    d = meet(d, np.abs(x - line) - .0175, .005)
    d = meet(d, .46 - p[:, 1], .003)
    return meet(d, np.where(p[:, 2] < -.02, .672 - p[:, 1], -1.0), .003)


def shirt(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    ragged = .010 * np.sin(q[:, 2] * 95 + q[:, 1] * 40) + .006 * np.sin(q[:, 2] * 210)
    d = BODY(p) - .0095 - .003 * ripple(p, 1.3, 2)
    s, along = rig.SHOULDER.astype(F), ((rig.ELBOW - rig.SHOULDER) / np.linalg.norm(rig.ELBOW - rig.SHOULDER)).astype(F)
    sleeve = {0: .030, 1: .125, 2: .085, 3: .012}[WHO]
    d = meet(d, (q - s) @ along - sleeve - ragged, .004)
    # The neck hangs open in front.
    low = {0: .735, 1: .790, 2: .765, 3: .750}[WHO]
    d = meet(d, -ball((0, low + .085, -.10), (.075, .085 + ragged.mean(), .10))(p), .006)
    d = meet(d, q[:, 1] - .842, .006)
    return meet(d, .44 - p[:, 1], .004)


def belt(p):
    d = meet(BODY(p) - .0245, np.abs(p[:, 0]) - .235, 0)
    return meet(d, np.abs(p[:, 1] - .472) - .0215, .007)


def _belt_front():
    z = np.linspace(-.25, -.05, 400)
    return float(z[np.argmin(np.abs(BODY(np.column_stack([z * 0, z * 0 + .472, z]).astype(F)) - .0245))])


BELT_FRONT = _belt_front()


def buckle(p):
    z = BELT_FRONT - .001
    ring = carve(slab((0, .472, z), (.036, .030, .012), .006)(p), slab((0, .472, z), (.021, .016, .03), .004)(p), .002)
    return np.minimum(ring, slab((.004, .472, z - .006), (.024, .0042, .006), .003)(p))


def buttons(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    at = flat(.068, .682, 0)
    d = np.hypot(q[:, 0] - at[0], q[:, 1] - at[1]) - .0135
    return meet(meet(BODY(p) - .031, d, .005), p[:, 2] + .01, 0)


def pouch(p):
    side = .125 + LOOK['belly'] * .8
    d = slab((side, .425, .035), (.032, .045, .046), .014)(p)
    flap = slab((side + .006, .452, .035), (.032, .020, .050), .012)(p)
    return np.minimum(d, flap)


def boots(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    x, floor = .125, .012
    d = clay(
        (limb((.119, .205, -.004), (x, .075, .022), .066, .056), 0),
        (ball((x, .050, .040), (.055, .052, .062)), .03),
        (limb((x + .004, .058, .01), (x + .014, .046, -.115), .054, .058), .035),
        (ball((x + .017, .050, -.150), (.069, .056, .066)), .030),
        ('-', chain([(x - .07, .095, -.062), (x, .125, -.068), (x + .08, .095, -.058)], .004), .016),
        ('-', chain([(x - .07, .118, -.03), (x, .150, -.052), (x + .08, .118, -.03)], .003), .016),
    )(q) - .0035 * bunch(q, .135, .05) - .0015 * ripple(p, 1.2)
    d = meet(d, floor - q[:, 1], .006)
    d = meet(d, q[:, 1] - .212 - .10 * (q[:, 2] + .0), .004)
    # A turned-down cuff.
    cuff = limb((.118, .225, -.004), (.121, .165, .002), .084, .073)(q) - .002 * ripple(p, .9)
    cuff = meet(cuff, np.abs(q[:, 1] - .196 - .10 * q[:, 2]) - .022, .008)
    return np.minimum(d, cuff)


def soles(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    x = .125
    outline = clay((limb((x, 0, .045), (x + .014, 0, -.12), .056, .060), 0), (ball((x + .017, 0, -.150), (.073, .06, .070)), .03))
    flat_q = q * flat(1, 0, 1)
    d = meet(outline(flat_q) - .003, np.abs(q[:, 1] - .010) - .010, .005)
    heel = meet(outline(flat_q) - .004, meet(np.abs(q[:, 1] - .014) - .014, -.005 - q[:, 2], 0), .004)
    return np.minimum(d, heel)


def gloves(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    along = (q - rig.WRIST.astype(F)) @ rig.HAND_ALONG.astype(F)
    front = (q - rig.WRIST.astype(F)) @ rig.HAND_FRONT.astype(F)
    d = BODY(p) - .0058 - .0014 * ripple(p, .45)
    # Knuckles poke through holes, and seams run up the back between them.
    for name in ('index', 'middle', 'ring'):
        d = carve(d, ball(rig.DIGITS[name][0] - rig.HAND_PALM * .026, .0128)(q), .003)
    for side in (.0165, -.0165):
        d = carve(d, limb(rig.in_hand(.022, side * .8, -.034), rig.in_hand(.088, side, -.026), .0042)(q), .004)
    cut = .117 + .003 * np.sin(front * 400)
    thumb = np.maximum(front - .052, 0) * 1.6
    d = meet(d, along - cut + thumb, .003)
    d = meet(d, -.035 - along, .004)
    strap = meet(BODY(p) - .0125, np.abs(along + .012) - .0125, .005)
    return np.minimum(d, strap)


# --- hair --------------------------------------------------------------------------------------

def hair_field(style):
    rng = np.random.default_rng(7 + ['topknot', 'crest', 'moustache', 'shock', 'braids'].index(style))
    locks = []

    def lock(points, radii, k=.004):
        locks.append((chain(points, radii, .01), k))

    if style == 'topknot':
        top = V(0, 1.150, -.045)
        for a in np.linspace(0, np.pi * 2, 15, endpoint=False):
            r = V(np.cos(a) * .092, 0, np.sin(a) * .100)
            root = V(0, 1.078, -.055) + r
            lock([root, root * .5 + top * .5 + V(0, .016, 0), top], [.013, .015, .013])
        for i in range(22):
            a = i * 2.4
            r = V(np.cos(a), 0, np.sin(a)) * .020 * np.sqrt((i + .5) / 22)
            f, w = rng.uniform(.8, 1.15), rng.uniform(-.012, .012)
            lock([top + r * .6 + V(0, .006, 0), top + r * 1.2 + V(0, .058, .008), top + r * 2.4 + V(w, .098 + r[2], .052), top + r * 2.6 + V(w * 2, .060 * f, .112),
                  top + r * 2.2 + V(w * 3, -.030 * f, .142), top + r * 1.6 + V(w * 3, -.110 * f, .138)], [.0085, .0110, .0125, .0125, .0095, .002], .006)
        for s in (1, -1):
            for i in range(5):
                z = -.125 + i * .017
                y = .990 - i * .006
                lock([(s * .092, y + .02, z), (s * (.098 - i * .002), y - .035, z - .012), (s * .080, y - .088 + rng.uniform(-.01, .01), z - .022)], [.011, .012, .003])
    elif style == 'crest':
        for i in range(11):
            t = i / 10
            a = -0.55 + t * 2.75
            root = V(0, 1.052 + np.cos(a) * .088, -.085 + np.sin(a) * .112)
            out = V(0, np.cos(a * .8), np.sin(a * .8) + .35)
            tall = .125 * np.sin(np.pi * (.22 + t * .62)) + .012
            for s in (-1, 0, 1):
                x = s * .010
                lock([root + V(x, -.01, 0), root + out * tall * .55 + V(x * 1.4, 0, .004), root + out * tall * rng.uniform(.9, 1.12) + V(x * 1.1 + rng.uniform(-.006, .006), 0, .034)], [.016, .0135, .003])
        for s in (1, -1):
            for i in range(3):
                lock([(s * .010 * (i + .3), .884 - i * .003, -.214), (s * .010 * (i + .3), .846 + i * .012, -.226)], [.009, .002])
    elif style == 'moustache':
        for s in (1, -1):
            for i in range(11):
                t = i / 10
                w = rng.uniform(-.004, .004)
                lock([(s * (.004 + t * .010), .966 - .006 * t, -.252 + .004 * t), (s * (.034 + t * .016), .962 - .026 * t, -.256 + .010 * t), (s * (.082 - .006 * t), .936 - .050 * t + w, -.222 + .012 * t),
                      (s * (.124 - .040 * t), .936 - .088 * t + w * 2, -.188 - .004 * t)], [.0105, .0135, .0105, .002], .003)
            for i in range(7):
                a = i / 6
                lock([(s * (.104 - .012 * a), 1.040 - .040 * a, -.010 + .052 * a), (s * (.122 - .02 * a), 1.000 - .030 * a, .012 + .055 * a), (s * (.108 - .02 * a), .955 - .020 * a, .008 + .058 * a)], [.014, .016, .003])
            for i in range(4):
                lock([(s * (.018 + i * .018), 1.074 + i * .005, -.240 + i * .008), (s * (.036 + i * .019), 1.083 + i * .008, -.252 + i * .013)], [.0085, .002])
    elif style == 'braids':
        # Parted down the middle, plaited over each shoulder.
        for s in (1, -1):
            for i in range(13):
                a = -.62 + i * .19
                root = V(s * .004, 1.052 + np.cos(a) * .096, -.085 + np.sin(a) * .122)
                lock([root, V(s * .062, 1.052 + np.cos(a) * .084, -.085 + np.sin(a) * .112), V(s * .110, 1.045 + np.cos(a) * .024, -.070 + np.sin(a) * .075), V(s * .118, .985, -.030)], [.012, .016, .015, .013], .006)
            for i in range(6):
                y, x = .985 - i * .027, s * (.120 + .018 * np.sin(i * .35))
                z = -.030 - .010 * i
                for k in (1, -1):
                    lock([(x + k * .012, y + .010, z), (x, y - .006, z - .010), (x - k * .010, y - .022, z)], [.010, .0125, .009], .003)
            lock([(s * .134, .834, -.090), (s * .137, .806, -.097), (s * .134, .775, -.096)], [.010, .015, .003])
        for i in range(5):
            x = -.03 + i * .015
            lock([(x, 1.146, -.140), (x * 1.5, 1.140, -.196), (x * 2.2, 1.108, -.222)], [.013, .011, .002])
    else:
        for i in range(70):
            a, b = rng.uniform(0, 2 * np.pi), rng.uniform(.0, 1.35)
            d = V(np.sin(b) * np.cos(a), np.cos(b), np.sin(b) * np.sin(a))
            if d[2] < -.45 or (abs(d[0]) > .80 and d[1] < .55):
                continue
            root = V(0, 1.052, -.085) + d * [.106, .094, .118]
            tall = rng.uniform(.055, .095)
            lift = d + V(0, .35, .35) + rng.uniform(-.25, .25, 3)
            lock([root, root + lift * tall * .6, root + lift * tall + V(0, -.018, .012)], [.021, .0165, .002])
        for i in range(5):
            x = -.05 + i * .024
            lock([(x, 1.140, -.150), (x * 1.2 + .010, 1.142, -.200), (x * 1.3 + .022, 1.112 + abs(x) * .3, -.226)], [.018, .013, .002])
    return clay(*locks)


def goggles():
    parts = {}
    lens = V(.043, 1.118, -.192)
    aim = V(.18, .42, -1.0)
    aim /= np.linalg.norm(aim)

    def cup(p):
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        q = q - lens.astype(F)
        u = q @ aim.astype(F)
        r = np.linalg.norm(q - u[:, None] * aim.astype(F), axis=1)
        ring = meet(r - .037, np.abs(u - .004) - .020, .006)
        ring = carve(ring, meet(r - .0275, -.012 - u, 0), .004)
        return np.minimum(ring, slab((0, 1.121, -.204), (.012, .007, .007), .003)(p))

    def glass(p):
        q = p.copy()
        q[:, 0] = np.abs(q[:, 0])
        return ball(lens + aim * .004, .029)(q)

    def band(p):
        y = p[:, 1] - 1.112 - .10 * (p[:, 2] + .19)
        return meet(np.minimum(HEAD_ROUND(p) - .017, 9), np.abs(y) - .014, .005)
    parts['cup'], parts['glass'], parts['band'] = cup, glass, band
    return parts


HEAD_ROUND = ball((0, 1.052, -.085), (.112, .098, .124))


# --- turning fields into painted, weighted meshes ----------------------------------------------

SEGMENTS = {
    'hips': ([0, .40, .02], [0, .45, .02], .10), 'spine': ([0, .51, .01], [0, .58, .01], .11), 'chest': ([0, .67, .02], [0, .76, .04], .12),
    'neck': ([0, .845, -.01], [0, .885, -.045], .055), 'head': ([0, .97, -.12], [0, 1.06, -.09], .10),
}
for s, m in (('_r', V(1, 1, 1)), ('_l', V(-1, 1, 1))):
    along = V(np.cos(LOOK['ear']['up']), np.sin(LOOK['ear']['up']), LOOK['ear']['back'])
    along /= np.linalg.norm(along)
    L = LOOK['ear']['length']
    joints = {
        'clavicle': (V(.09, .78, .02), V(.14, .775, .015), .05), 'arm': (rig.SHOULDER + V(.012, -.018, 0), rig.ELBOW, .045), 'forearm': (rig.ELBOW, rig.WRIST, .040),
        'hand': (rig.WRIST, rig.in_hand(.07, 0, 0), .034), 'thigh': (rig.HIP, rig.KNEE, .08), 'shin': (rig.KNEE, rig.ANKLE + V(0, .02, 0), .06),
        'foot': (rig.ANKLE + V(0, -.03, 0), V(.14, .045, -.15), .055),
        'ear': (rig.EAR + along * .01, rig.EAR + along * L * .36, .02), 'eartip': (rig.EAR + along * L * .52, rig.EAR + along * L, .02),
        **{f'{d}{i + 1}': (j[i], j[i + 1], .015) for d, j in rig.DIGITS.items() for i in range(2)},
    }
    for name, (a, b, r) in joints.items():
        SEGMENTS[name + s] = (np.array(a) * m, np.array(b) * m, r)


def weigh(p, bones, soft):
    """Each point follows its nearest bones, shared softly around joints."""
    names = [b for b in rig.NAMES if b in SEGMENTS and (b in bones or b[:-2] in bones)]
    d = np.stack([limb(*SEGMENTS[b])(p) for b in names], 1)
    soft = np.broadcast_to(soft, len(p))[:, None]
    w = np.exp(-(d - d.min(1, keepdims=True)) / soft)
    best = np.argsort(-w, axis=1)[:, :4]
    if best.shape[1] < 4:
        best = np.pad(best, ((0, 0), (0, 4 - best.shape[1])))
        w = np.pad(np.take_along_axis(w, best[:, :len(names)], 1) if len(names) < 4 else w, ((0, 0), (0, 4 - len(names))))
        w = w[:, :4]
    else:
        w = np.take_along_axis(w, best, 1)
    return np.array([rig.NAMES.index(b) for b in names])[best], w


def bytes_of(w):
    w = w / w.sum(1, keepdims=True)
    b = np.round(w * 255).astype(int)
    b[np.arange(len(b)), b.argmax(1)] += 255 - b.sum(1)
    return b


ALL_BODY = ('hips', 'spine', 'chest', 'neck', 'clavicle', 'arm', 'forearm', 'hand', *[f'{d}{i}' for d in rig.DIGITS for i in (1, 2)])
made = {}


def whole(p):
    """Everything worn and bare, for painted-in shadow."""
    d = np.minimum(SKIN(p), LEG(p) - .012)
    for f in WORN:
        d = np.minimum(d, f(p))
    return d


def add(group, field, box, step, triangles, colour, bones, soft=.016, rough=.85, metal=0.0, thin=0.0, glow=0.0, hidden=None, shadow=1.0, edge=1.0, lines=0.0, dim=None):
    """`group` is the mesh it goes in. Those ending `kit`, `hands` and `face` are painted for good; the rest hold inks. `dim` darkens some places."""
    p, n, tris = surface(field, *box, step, triangles)
    if hidden is not None:
        # Nobody sees skin under clothes: drop it well inside, so edges stay tucked in.
        away = hidden(p) < 0
        tris = tris[~away[tris].all(1)]
        used = np.unique(tris)
        place = np.zeros(len(p), int)
        place[used] = np.arange(len(used))
        p, n, tris = p[used], n[used], place[tris]
    open_ = openness(whole, p, n)
    fixed = group.endswith(('kit', 'hands', 'face'))
    tint = (np.tile(rgb(colour) if isinstance(colour, str) else colour, (len(p), 1)) if not callable(colour) else colour(p, n, open_)).astype(float)
    # Creases sink into purple; a painter never uses black.
    dark = (1 - np.clip(open_, 0, 1))[:, None] * shadow
    line = np.clip(np.clip(1 - field(p + n * F(.0055)) / .0055, 0, 1)[:, None] * 1.7 - .12, 0, 1) * lines
    if dim is not None:
        dark = np.maximum(dark, dim(p, n))
    # body.ts does the same with these numbers to whatever is inked.
    if fixed:
        tint = tint * (1 - line * [.55, .62, .50]) * (1 - dark * [.62, .74, .58])
    else:
        tint = tint * INK_ROOM
    wear = np.clip((sharpness(field, p, n) - .42) * 1.9, 0, 1) * edge * np.clip(open_ * 1.4, 0, 1)
    joints, weights = bones(p) if callable(bones) else weigh(p, bones, soft)
    value = lambda v: v(p, n) if callable(v) else np.full(len(p), v)
    made.setdefault(group, []).append(dict(co=p, normal=n, tint=tint, wear=wear, mat=np.column_stack([value(metal), value(rough), value(thin), value(glow)]),
                                           joints=joints, weights=bytes_of(weights), tris=tris, **({} if fixed else {'shade': np.column_stack([dark, line])})))


def near(p, at, reach):
    q = np.abs(p * [1, 0, 0]) + p * [0, 1, 1]
    return np.exp(-(np.linalg.norm(q - np.array(at), axis=1) / reach) ** 2)[:, None]


def mottle(p, size, seed=0):
    return (noise(p[:, 0] / size + 3 * noise(p[:, 1] / size, seed), seed + 1) * noise(p[:, 2] / size + 2 * noise(p[:, 1] / size + 9, seed + 2), seed + 3))[:, None]


def skin_colour(p, n, open_):
    base, light, flush = INKS
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    c = np.tile(base, (len(p), 1))
    to = lambda c, other, amount: c + (other - c) * np.clip(amount, 0, 1)
    # Lit from above even before any lamp: pale tops, deeper undersides, pale throat and belly.
    c = c * (1 + .22 * n[:, 1:2])
    c = to(c, light, .62 * near(p, (0, .915, -.20), .055) + .30 * near(p, (0, .70, -.10), .10))
    c = to(c, light, .30 * near(p, (.050, 1.075, -.215), .035) + .30 * near(p, (.075, .995, -.20), .024))
    # Blood shows in the nose, ears, lips, knuckles and elbows.
    tip = V(0, .984, -.262 - .042 * LOOK['nose']['long'])
    c = to(c, flush, .85 * near(p, tip, .040) + .55 * near(p, (.076, .985, -.200), .028))
    bowl = np.clip(-EAR_BOWL(q) / .004 + .9, 0, 1)[:, None] * (EAR_SHELL(q) < .004)[:, None]
    c = to(c, flush * .86, .62 * bowl)
    along = V(np.cos(LOOK['ear']['up']), np.sin(LOOK['ear']['up']), LOOK['ear']['back'])
    along /= np.linalg.norm(along)
    far = np.clip(((q - rig.EAR) @ along / LOOK['ear']['length'] - .62) / .38, 0, 1)[:, None] * (q[:, 0:1] > .1) * (p[:, 1:2] > .80)
    c = to(c, flush * .62, .70 * far)
    lips = np.maximum(near(p, (.020, .920, -.247), .017), near(p, (.044, .925, -.226), .014))
    c = to(c, flush * .72 + base * .10, .58 * lips)
    c = to(c, base * .46, .72 * near(p, (.049, 1.018, -.222), .026))
    c = to(c, flush * .30, in_mouth(p))
    for a, b, tipward in rig.DIGITS.values():
        c = to(c, flush, .34 * near(p, b - rig.HAND_PALM * .012, .016) + .42 * near(p, tipward, .020))
    c = to(c, flush * .8 + base * .2, .36 * near(p, rig.ELBOW + V(0, 0, .04), .035))
    # Freckles and old bruises.
    c = c * (1 + .24 * mottle(p, .030, 4) + .15 * mottle(p, .011, 11))
    rng = np.random.default_rng(3 + WHO)
    for _ in range(16):
        at = V(rng.uniform(-.09, .09), rng.uniform(.95, 1.14), -.20) if rng.random() < .5 else V(rng.choice([-1, 1]) * rng.uniform(.18, .36), rng.uniform(.45, .8), rng.uniform(-.05, .03))
        spot = np.exp(-(np.linalg.norm((p - at) * ([1, 1, .3] if at[2] < -.1 else [1, 1, .6]), axis=1) / rng.uniform(.004, .008)) ** 2)[:, None]
        c = c * (1 - .42 * spot)
    return c


def in_mouth(p):
    """1 on what shows only when the mouth is open."""
    return (np.clip(1.6 - np.abs(slit(p)) / .003, 0, 1) * np.clip((p[:, 2] + .236 + .35 * np.abs(p[:, 0])) / .008, 0, 1))[:, None]


BROW_RIDGE = limb((.014, 1.056, -.226), (.082, 1.080, -.192), .006)


def face_bones(p, j, w):
    """Hand some of the head's share to the jaw, brows and mouth corners."""
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    ramp = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))
    # Sharp between the lips, and stretching like a cheek everywhere else.
    soft = .0012 + .034 * ramp((q[:, 0] - .052) / .03) + .034 * ramp((q[:, 2] + .188) / .03)
    jaw = ramp((mouth_line(p) - p[:, 1]) / soft * .5 + .5) * ramp((-.095 - p[:, 2]) / .07)
    brow = .92 * np.exp(-(np.maximum(BROW_RIDGE(q), 0) / .015) ** 2) * (q[:, 1] > 1.036)
    lip = .85 * np.exp(-(np.linalg.norm(q - rig.LIP, axis=1) / .021) ** 2)
    head = (w * (j == rig.NAMES.index('head'))).sum(1) / w.sum(1)
    neck = 1 - head
    side = np.where(p[:, 0] >= 0, 0, 1)
    pick = lambda b: np.array([rig.NAMES.index(b + '_r'), rig.NAMES.index(b + '_l')])[side]
    low = p[:, 1] < 1.0
    joints = np.column_stack([np.full(len(p), rig.NAMES.index('head')), np.full(len(p), rig.NAMES.index('neck')), np.where(low, rig.NAMES.index('jaw'), pick('brow')), pick('lip')])
    third = np.where(low, jaw * (1 - lip), brow)
    lip = lip * low
    return joints, np.column_stack([head * np.clip(1 - third - lip, 0, 1), neck, head * third, head * lip])


def skin_bones(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    j, w = weigh(p, ALL_BODY, np.where((q - rig.WRIST) @ rig.HAND_ALONG > .02, .0045, .018))
    up = (p[:, 1] > .845) & (q[:, 0] < .135) | (EAR_SHELL(q) < .006)
    hj, hw = weigh(p, ('neck', 'head'), .016)
    fj, fw = face_bones(p, hj, hw)
    j[up], w[up] = fj[up], fw[up]
    ear = EAR_SHELL(q) < .006
    ej, ew = weigh(p, ('head', 'ear', 'eartip'), .016)
    # Only the ear on its own side.
    wrong = np.array([rig.NAMES[a].endswith('_l') for a in range(len(rig.NAMES))])[ej] != (p[:, :1] < 0)
    ew = np.where(wrong & (ej != rig.NAMES.index('head')), 0, ew)
    j[ear], w[ear] = ej[ear], ew[ear]
    return j, w


def solid(bone):
    i = rig.NAMES.index(bone)
    return lambda p: (np.tile([i, 0, 0, 0], (len(p), 1)), np.tile([1., 0, 0, 0], (len(p), 1)))


def cloth_paint(colour, stripes=None):
    def f(p, n, open_):
        c = np.tile(rgb(colour) if isinstance(colour, str) else colour, (len(p), 1)) * (1 + .20 * n[:, 1:2])
        if stripes is not None:
            q = p.copy()
            q[:, 0] = np.abs(q[:, 0])
            along = (q - rig.SHOULDER) @ ((rig.ELBOW - rig.SHOULDER) / np.linalg.norm(rig.ELBOW - rig.SHOULDER))
            run = np.where((along > .0) & (q[:, 0] > .165), along + .77, -p[:, 1] + 1.545)
            c = np.where((np.sin(run * 2 * np.pi / .046) > .15)[:, None], stripes * (1 + .20 * n[:, 1:2]), c)
        # Grease and salt.
        c = c * (1 + .30 * mottle(p, .055, 21) + .14 * mottle(p, .017, 5))
        low = np.clip((.30 - p[:, 1]) / .16, 0, 1)[:, None]
        return c * (1 - .42 * low)
    return f


BODY_BOX = ((-.50, .10, -.20), (.50, .87, .20))
wide_ear = .11 + LOOK['ear']['length'] * max(.3, np.cos(LOOK['ear']['up'])) + .05
tall_ear = 1.17 + LOOK['ear']['length'] * max(0, np.sin(LOOK['ear']['up'])) + .02
low_ear = .82 + min(0, LOOK['ear']['length'] * np.sin(LOOK['ear']['up'])) * .55


def under_clothes(p):
    """Below zero where skin sits well inside cloth."""
    return np.minimum.reduce([shirt(p), trousers(p), boots(p), gloves(p)]) + .0062


def crew_member():
    global WORN
    WORN = [trousers, bib, straps, shirt, belt, boots, gloves]
    ear_at = lambda p: EAR_SHELL(np.abs(p) * [1, 0, 0] + p * [0, 1, 1])
    add('skin', SKIN, ((-.52, .15, -.36), (.52, tall_ear, .20)), .0031, 29000, skin_colour, skin_bones, hidden=under_clothes, rough=lambda p, n: .56 - .16 * near(p, (0, .985, -.30), .05)[:, 0],
        thin=lambda p, n: np.clip(ear_at(p) / -.004 + 1.2, 0, 1) * (ear_at(p) < .004), edge=.35, lines=1.0, dim=lambda p, n: .85 * in_mouth(p))
    # Any shirt may be striped, so all have corners enough for it.
    add('cloth', shirt, ((-.36, .42, -.20), (.36, .88, .20)), .0042, 15000, cloth_paint(INKS[1], INKS[2]), ('hips', 'spine', 'chest', 'neck', 'clavicle', 'arm'), .018, rough=.92, edge=.6,
        hidden=lambda p: np.minimum(trousers(p), bib(p)) + .012)
    add('cloth', trousers, ((-.24, .14, -.19), (.24, .50, .20)), .0045, 6000, cloth_paint(INKS[0]), ('hips', 'spine', 'thigh', 'shin'), .020, rough=.9, edge=.7, hidden=lambda p: boots(p) + .010)
    add('cloth', bib, ((-.18, .43, -.21), (.18, .73, .02)), .0032, 3400, cloth_paint(INKS[0]), ('hips', 'spine', 'chest'), .018, rough=.9, hidden=lambda p: belt(p) + .006)
    add('kit', straps, ((-.16, .44, -.17), (.16, .90, .18)), .0034, 3000, cloth_paint(LEATHER), ('hips', 'spine', 'chest', 'neck', 'clavicle'), .018, rough=.62)
    add('kit', belt, ((-.22, .43, -.22), (.22, .51, .20)), .0036, 2000, cloth_paint(DARK_LEATHER), ('hips', 'spine'), .018, rough=.55)
    add('kit', buckle, ((-.05, .42, -.21), (.05, .52, -.09)), .0024, 900, BRASS, solid('hips'), rough=.34, metal=.9)
    add('kit', buttons, ((-.10, .65, -.18), (.10, .72, -.04)), .0022, 700, BRASS, ('spine', 'chest'), rough=.34, metal=.9)
    add('kit', pouch, ((.07, .36, -.03), (.21, .49, .10)), .0032, 900, cloth_paint(LEATHER), solid('hips'), rough=.65)
    add('kit', boots, ((-.24, .0, -.24), (.24, .26, .12)), .0042, 6000, cloth_paint(DARK_LEATHER if WHO % 2 else LEATHER), ('shin', 'foot'), .016, rough=.5)
    add('kit', soles, ((-.24, -.01, -.24), (.24, .04, .13)), .0036, 1600, '#1c1412', ('foot',), rough=.9)
    add('hands', gloves, ((-.52, .22, -.20), (.52, .50, .12)), .0026, 12000, cloth_paint(DARK_LEATHER if WHO % 2 == 0 else LEATHER), skin_bones, rough=.72, lines=1.0)
    add('hands', claws(), ((-.55, .20, -.25), (.55, .40, .08)), .0022, 1400, '#3a2e28', skin_bones, rough=.35, shadow=.3)
    if LOOK['hairdo'] in ('topknot', 'crest'):
        # A brass ring through one ear.
        e = LOOK['ear']
        along = V(np.cos(e['up']), np.sin(e['up']), e['back'])
        along /= np.linalg.norm(along)
        at = (rig.EAR + along * e['length'] * .30 + V(0, -.058 * e['wide'], 0)).astype(F)
        hoop = lambda p: np.hypot(np.hypot(p[:, 1] - at[1] + .012, p[:, 2] - at[2]) - .017, p[:, 0] - at[0]) - .0038
        add('face', hoop, (at - .035, at + .035), .0018, 500, BRASS, solid('ear_r'), rough=.3, metal=.9)

    # Two tusks and a few pegs below, a crooked row above that hides until the mouth opens, and a tongue.
    tusk = mirrored(clay((chain([(.034, .926, -.226), (.037, .944, -.240), (.036, .960, -.240)], [.0068, .0058, .0016]), 0),
                         (limb((.012, .926, -.232), (.013, .940, -.247), .0044, .0034), 0)))
    add('face', tusk, ((-.06, .90, -.27), (.06, .98, -.20)), .0018, 700, '#d8c48c', solid('jaw'), rough=.4, shadow=.6)
    above = clay(*[(limb((x, .944, z), (x * 1.04, low, z - .004), r, r * .55), 0) for x, z, low, r in
                   ((.007, -.234, .923, .0066), (-.008, -.234, .927, .0060), (.021, -.230, .925, .0058), (-.022, -.230, .921, .0062), (.046, -.214, .922, .0055), (-.047, -.214, .925, .0050))])
    add('face', above, ((-.06, .90, -.26), (.06, .96, -.19)), .0018, 700, '#cdb87e', solid('head'), rough=.4, shadow=.3)
    add('face', ball((0, .9175, -.206), (.030, .0115, .034)), ((-.04, .90, -.25), (.04, .94, -.16)), .0022, 400, '#8e3140', solid('jaw'), rough=.3, shadow=.2, edge=0)
    eyes()


def eyes():
    """Eyes, and lids that slide down over them. Built from rings so the iris has a crisp edge."""
    for s, sign in (('_r', 1), ('_l', -1)):
        r = .0268
        gaze = V(sign * .10, -.02, -1)
        gaze /= np.linalg.norm(gaze)
        right = np.cross(gaze, V(0, 1, 0))
        right /= np.linalg.norm(right)
        up = np.cross(right, gaze)
        centre = rig.EYE * [sign, 1, 1]
        iris = rgb(LOOK['eye'])
        bands = [(0, '#080405'), (13, '#080405'), (13.5, iris * .55), (20, iris), (27, iris * .9), (30, iris * .25), (32.5, '#2a1610'), (34, '#e2d3a4'), (60, '#d8bd8c'), (100, '#a8705a')]
        a = np.linspace(0, 2 * np.pi, 25)[:-1]
        n = np.concatenate([[gaze * np.cos(t) + (right * np.cos(b) + up * np.sin(b)) * np.sin(t) for b in a] for t in np.radians([b[0] for b in bands])])
        tint = np.repeat([rgb(c) if isinstance(c, str) else c for _, c in bands], 24, 0)
        k = np.arange(24)
        tris = []
        for i in range(len(bands) - 1):
            lo, hi, k2 = i * 24, (i + 1) * 24, (k + 1) % 24
            tris += [np.column_stack([lo + k, hi + k, hi + k2]), np.column_stack([lo + k, hi + k2, lo + k2])]
        tris = np.concatenate(tris)
        p = centre + n * r
        out = (np.cross(p[tris[:, 1]] - p[tris[:, 0]], p[tris[:, 2]] - p[tris[:, 0]]) * n[tris[:, 1]]).sum(1)
        if out.sum() < 0:
            tris = tris[:, ::-1]
        count = len(p)
        made['face'].append(dict(co=p, normal=n, tint=tint, wear=np.zeros(count), mat=np.tile([0, .12, 0, .5], (count, 1)), joints=np.tile([rig.NAMES.index('eye' + s), 0, 0, 0], (count, 1)),
                         weights=np.tile([255, 0, 0, 0], (count, 1)), tris=tris))
        for upper in (True, False):
            # As sculpted, the upper lid covers the top third of the eye and the lower lid a sliver.
            def lid(q, c=centre.astype(F), upper=upper, sign=sign):
                v = q - c
                shell = meet(np.linalg.norm(v, axis=1) - .0305, .0274 - np.linalg.norm(v, axis=1), .001)
                slope = .30 * sign * v[:, 0]
                edge = v[:, 1] - .0085 - slope if upper else -v[:, 1] - .0125
                return meet(meet(shell, -edge - v[:, 2] * (0.05), .0015), v[:, 2] - .012, .001)
            lid_colour = lambda q, n, o: np.tile(INKS[0] * .80 + INKS[2] * .06, (len(q), 1))
            add('skin', lid, (centre - .036, centre + .036), .0017, 700, lid_colour, solid('lid' + s) if upper else solid('head'), rough=.5, shadow=.45, edge=.5)


# --- what goes on top --------------------------------------------------------------------------

def hair_paint(p, n, open_):
    strands = np.sin(p[:, 0] * 420 + p[:, 1] * 130 + 2 * np.sin(p[:, 2] * 90))[:, None]
    return np.tile(INKS[0], (len(p), 1)) * (1.05 + .45 * n[:, 1:2] + .16 * strands)


def hair_bones(p):
    """All on the head, but for beards."""
    j, w = solid('head')(p)
    j[(p[:, 1] < .905) & (p[:, 2] < -.15), 0] = rig.NAMES.index('jaw')
    return j, w


def bandana(p):
    line = 1.100 - .28 * (p[:, 2] + .2)
    d = HEAD_ROUND(p) - .0125 - .0018 * ripple(p, .8) - .005 * np.exp(-((p[:, 1] - line - .008) / .008) ** 2)
    d = meet(d, line - p[:, 1], .005)
    knot = clay((ball((.008, 1.030, .050), (.024, .017, .016)), 0), (chain([(.012, 1.026, .055), (.034, .985, .082), (.030, .935, .078)], [.009, .015, .010]), .008),
                (chain([(-.002, 1.026, .055), (-.026, .990, .074), (-.040, .955, .088)], [.009, .014, .008]), .008))
    return np.minimum(d, knot(p) - .001 * ripple(p, .5))


def tipped(p, at, x, z):
    """Points as a hat sees them, that sits crooked."""
    return (p - np.array(at, F)) @ rig.euler(x, 0, z).astype(F)


def pot(p):
    q = tipped(p, (0, 1.105, -.080), 7, -6)
    r = np.hypot(q[:, 0], q[:, 2] / 1.07)
    dents = .004 * np.sin(q[:, 0] * 31 + 1) * np.sin(q[:, 1] * 37 + q[:, 2] * 23)
    d = meet(r - .137 + .10 * np.maximum(q[:, 1] - .03, 0) + dents, np.abs(q[:, 1] - .060) - .062, .035)
    d = np.minimum(d, np.hypot(r - .139, q[:, 1]) - .0095)
    handle = limb((.12, .012, .06), (.265, .030, .135), .013, .016)(q)
    return np.minimum(blend(d, handle, .012), np.minimum(ball((.128, .030, .038), .011)(q), ball((.108, .030, .088), .011)(q)))


def topper(p):
    q = tipped(p, (0, 1.122, -.075), 6, 8)
    r = np.hypot(q[:, 0], q[:, 2] / 1.06)
    up = .9 * q[:, 0] ** 2 - .35 * q[:, 2] ** 2
    brim = meet(np.abs(q[:, 1] - up) - .0065, r - .196 - .006 * np.sin(np.arctan2(q[:, 2], q[:, 0]) * 3), .008)
    # Sat on at least once.
    lean = q.copy()
    lean[:, 0] -= .20 * np.maximum(q[:, 1] - .07, 0)
    r = np.hypot(lean[:, 0], lean[:, 2] / 1.06)
    crown = meet(r - .108 - .10 * np.maximum(q[:, 1] - .03, 0) + .007 * np.sin(q[:, 1] * 70) * np.clip(q[:, 1] / .05, 0, 1), np.abs(q[:, 1] - .075) - .082 - .010 * np.sin(q[:, 0] * 30), .010)
    return blend(brim, crown, .012)


def hat_band(p):
    q = tipped(p, (0, 1.122, -.075), 6, 8)
    return meet(topper(p) - .0045, meet(np.abs(q[:, 1] - .036) - .0165, np.hypot(q[:, 0], q[:, 2] / 1.06) - .126, .002), .004)


def tops():
    """Two meshes for each: what is inked, and what is not."""
    global WORN
    full = ((-.17, .76, -.30), (.17, 1.33, .19))
    for style in ('topknot', 'crest', 'moustache', 'shock', 'braids'):
        hair = hair_field(style)
        WORN = [hair]
        add(style, hair, full, .0032, 8000, hair_paint, hair_bones, rough=.6, edge=.8)
        if style == 'topknot':
            tie = lambda p: meet(np.hypot(p[:, 0], p[:, 2] + .045) - .027, np.abs(p[:, 1] - 1.158) - .010, .007)
            add(style, tie, ((-.05, 1.13, -.09), (.05, 1.19, .0)), .0026, 500, INKS[1], solid('head'), rough=.8)
        if style == 'braids':
            for s in (1, -1):
                tie = ball((s * .134, .842, -.088), (.0165, .009, .0165))
                add(style, tie, ((s * .134 - .03, .82, -.12), (s * .134 + .03, .87, -.06)), .0024, 300, INKS[1], solid('head'), rough=.8)
        if style == 'shock':
            g = goggles()
            add('shock_kit', g['band'], ((-.16, 1.05, -.24), (.16, 1.18, .08)), .0036, 1200, cloth_paint(DARK_LEATHER), solid('head'), rough=.6)
            add('shock_kit', g['cup'], ((-.10, 1.05, -.26), (.10, 1.18, -.14)), .0024, 2600, BRASS, solid('head'), rough=.35, metal=.9)
            add('shock_kit', g['glass'], ((-.10, 1.05, -.26), (.10, 1.18, -.14)), .003, 500, '#1d5a5c', solid('head'), rough=.12, shadow=.2, edge=0)
    WORN = [bandana]
    add('bandana', bandana, full, .0032, 5000, cloth_paint(INKS[1]), solid('head'), rough=.92, lines=.7)
    WORN = [pot]
    add('pot_kit', pot, ((-.20, 1.03, -.28), (.32, 1.27, .16)), .0036, 5000, cloth_paint('#4a4850'), solid('head'), rough=.45, metal=.75)
    WORN = [topper, hat_band]
    add('hat_kit', topper, ((-.24, 1.05, -.32), (.24, 1.33, .17)), .0036, 6000, cloth_paint('#3a2f3c'), solid('head'), rough=.85, lines=.6)
    add('hat', hat_band, ((-.18, 1.10, -.24), (.18, 1.22, .10)), .0032, 1600, cloth_paint(INKS[1]), solid('head'), rough=.9)


# --- the diving suit ---------------------------------------------------------------------------

def past_wrist(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    # Legs hang at this height too.
    return np.where((q[:, 0] > .235) & (q[:, 1] > .2), (q - rig.WRIST.astype(F)) @ rig.HAND_ALONG.astype(F), F(-1))


def canvas(p):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    bent = np.linalg.norm(q - rig.ELBOW.astype(F), axis=1)
    folds = .0050 * np.exp(-(bent / .085) ** 2) * np.sin((q @ rig.HAND_ALONG.astype(F)) * 150)
    d = TORSO(p) - .0235 - .0035 * ripple(p, 1.9, 3) - .0070 * bunch(p, .245, .055) - .0060 * bunch(p, .455, .05) - .0045 * bunch(p, .615, .05, 2) - .008 * np.clip((.24 - p[:, 1]) / .08, 0, 1) - folds
    d = meet(d, past_wrist(p) + .018, .006)
    return meet(meet(d, p[:, 1] - .872, .006), .125 - p[:, 1], .006)


def cuffs(p):
    """Rubber at the wrists, bound tight."""
    along = past_wrist(p)
    d = meet(BODY(p) - .0175 - .004 * np.cos((along + .012) * 300), np.abs(along + .012) - .024, .006)
    return np.where(along < -.5, F(1), d)


def lead_belt(p):
    d = meet(canvas(p) - .010, np.abs(p[:, 1] - .462) - .022, .006)
    return meet(d, np.abs(p[:, 0]) - .235, 0)


def lead(p):
    """Blocks of it, strung round the belt."""
    round_ = np.arctan2(p[:, 0], -p[:, 2]) / (2 * np.pi) * 9 + .5
    gap = np.abs(round_ - np.round(round_)) * .11
    d = meet(canvas(p) - .030, np.abs(p[:, 1] - .462) - .036, .010)
    return meet(meet(d, gap - .038, .008), np.abs(p[:, 0]) - .245, 0)


def big_boots(p):
    return boots(p) - .013 - .02 * np.clip(.03 - p[:, 1], 0, .03)


def toe_caps(p):
    return meet(meet(big_boots(p) - .005, p[:, 2] + .132, .006), .030 - p[:, 1], .004)


def boot_straps(p):
    d = big_boots(p) - .006
    return meet(d, np.minimum(np.abs(p[:, 2] + .060 - .4 * (p[:, 1] - .05)) - .012, np.abs(p[:, 1] - .150) - .011), .004)


def iron_soles(p):
    return meet(big_boots(p) - .006, np.abs(p[:, 1] - .016) - .017, .005)


def rivets(p):
    d = np.full(len(p), F(1))
    q = np.abs(p * [1, 0, 0]).astype(F) + p * np.array([0, 1, 1], F)
    for x, z in ((.075, -.155), (.205, -.155), (.066, -.05), (.196, -.05), (.075, .05), (.180, .05)):
        d = np.minimum(d, np.hypot(q[:, 1] - .018, np.hypot(q[:, 0] - x, q[:, 2] - z)) - .012)
    return meet(iron_soles(p) - .006, d, .003)


def suit_paint(p, n, open_):
    q = p.copy()
    q[:, 0] = np.abs(q[:, 0])
    c = cloth_paint(INKS[0])(p, n, open_)
    to = lambda c, other, where: np.where(where[:, None], other * (1 + .20 * n[:, 1:2]) * (1 + .22 * mottle(p, .055, 21)), c)
    down = (q - rig.SHOULDER) @ ((rig.ELBOW - rig.SHOULDER) / np.linalg.norm(rig.ELBOW - rig.SHOULDER))
    arm = (q[:, 0] > .19) & (p[:, 1] > .5)
    # Whose suit it is today: a band on each arm and leg, and a stripe down the front.
    c = to(c, INKS[1], arm & (np.abs(down - .100) < .024))
    c = to(c, INKS[1], (np.abs(p[:, 1] - .345) < .020) & (q[:, 0] < .235))
    c = to(c, INKS[1], (q[:, 0] < .021) & (p[:, 2] < -.03) & (p[:, 1] > .49))
    # Leather where knees and elbows go through.
    c = to(c, INKS[2], (np.linalg.norm((q - V(.118, .262, -.085)) * [1, .8, .55], axis=1) < .050) & (p[:, 2] < -.02))
    c = to(c, INKS[2], np.linalg.norm(q - rig.ELBOW - V(.01, 0, .055), axis=1) < .046)
    # Double stitching up the sides.
    seam = np.abs(p[:, 2] - .012 - .006 * np.sign(np.sin(p[:, 1] * 420)))
    return c * (1 - .45 * ((seam < .0022) & ~arm)[:, None])


def diving_suit():
    global WORN
    WORN = [canvas, big_boots, lead_belt, lead, cuffs]
    trunk = ('hips', 'spine', 'chest', 'clavicle', 'arm', 'forearm', 'thigh', 'shin')
    add('suit', canvas, ((-.46, .10, -.24), (.46, .89, .24)), .0040, 26000, suit_paint, trunk, .020, rough=.88, edge=.7, lines=.6, hidden=lambda p: big_boots(p) + .012)
    add('suit_kit', cuffs, ((-.46, .34, -.12), (.46, .50, .12)), .0030, 1800, '#2b2427', ('forearm', 'hand'), .010, rough=.6)
    add('suit_kit', lead_belt, ((-.24, .42, -.26), (.24, .50, .24)), .0036, 2000, cloth_paint(DARK_LEATHER), ('hips', 'spine'), .018, rough=.55)
    add('suit_kit', lead, ((-.27, .40, -.29), (.27, .53, .27)), .0040, 3000, cloth_paint('#565560'), ('hips',), rough=.5, metal=.6)
    add('suit_kit', big_boots, ((-.26, .0, -.27), (.26, .28, .14)), .0042, 6000, cloth_paint(LEATHER), ('shin', 'foot'), .016, rough=.5)
    add('suit_kit', boot_straps, ((-.26, .02, -.12), (.26, .18, .14)), .0036, 2400, cloth_paint(DARK_LEATHER), ('shin', 'foot'), .016, rough=.5)
    add('suit_kit', iron_soles, ((-.27, -.01, -.28), (.27, .05, .15)), .0040, 2200, '#3f3e46', ('foot',), rough=.5, metal=.8)
    add('suit_kit', rivets, ((-.27, -.01, -.28), (.27, .05, .15)), .0030, 800, BRASS, ('foot',), rough=.35, metal=.9)
    add('suit_kit', toe_caps, ((-.26, .0, -.28), (.26, .15, -.10)), .0032, 2400, BRASS, ('foot',), rough=.35, metal=.9)


def finish(name):
    meshes = {}
    for group, parts in made.items():
        start = 0
        for m in parts:
            m['tris'] = m['tris'] + start
            start += len(m['co'])
        print(group, [len(m['tris']) for m in parts])
        meshes[group] = {k: np.concatenate([m[k] for m in parts]) for k in parts[0]}
    rig.write_rig(f'public/models/goblin-{name}.glb', meshes)


{'heads': tops, 'suit': diving_suit}.get(PART, crew_member)()
finish(PART)
