"""
Every goblin movement: public/models/goblin-moves.glb. Clips are poses worked out by the
functions below, thirty a second. A clip only drives the bones it lists, so carrying or hammering
can be laid over walking. Clips starting `hands-` are the player's own arms, seen from the eyes.

Ears, eyes and eyelids are not here: the game moves them, because they answer to sound and fear.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from grot.rig import DIGITS, Pose, euler, write_rig

TAU = 2 * np.pi
SIDES = (('_r', 1), ('_l', -1))
FINGERS = [f'{d}{i}{s}' for d in DIGITS for i in (1, 2) for s in ('_r', '_l')]
ARMS = [b + s for b in ('clavicle', 'arm', 'forearm', 'hand') for s in ('_r', '_l')] + FINGERS
UPPER = ['spine', 'chest', *ARMS]
HEAD = ['neck', 'head']
sin, cos = np.sin, np.cos


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def keys(t, *points):
    """Ease through (time, value) pairs."""
    times, values = [p[0] for p in points], [np.asarray(p[1], float) for p in points]
    if t <= times[0]:
        return values[0]
    for i in range(1, len(times)):
        if t <= times[i]:
            return values[i - 1] + (values[i] - values[i - 1]) * smooth((t - times[i - 1]) / (times[i] - times[i - 1]))
    return values[-1]


def clip(seconds, pose, moves=None):
    count = int(round(seconds * 30)) + 1
    return seconds, [pose(i / (count - 1)) for i in range(count)], moves


def slouch(p, more=0.0):
    """The way a goblin stands: folded forward, head pushed out."""
    return p.turn('hips', -4 - 4 * more).turn('spine', -7 - 8 * more).turn('chest', -9 - 9 * more).turn('neck', 2 + 8 * more).turn('head', 13 + 12 * more)


def idle(t):
    a = t * TAU
    p = slouch(Pose())
    breath = sin(a * 2)
    p.move(.010 * sin(a), -.022 + .003 * breath, 0)
    p.turn('hips', 0, 0, -2 * sin(a)).turn('spine', 1.0 * breath, 0, 2 * sin(a)).turn('chest', 1.6 * breath, 3 * sin(a + .6), 1.2 * sin(a))
    p.turn('head', -1.5 * breath, 7 * sin(a + 1.2), 2.5 * sin(a + .4))
    p.both('clavicle', 0, 0, 2.5 * breath)
    for s, m in SIDES:
        p.foot(s, (m * .135, .085, .035 * -m), 0, -m * 14, (m * .35, 0, -1))
        p.hand(s, (.292 + .004 * breath, .395 + .006 * breath, -.055 + .012 * sin(a + m)), elbow=(.7, -.1, .8))
        p.curl(s, .20 + .04 * sin(a + m), .15)
    return p


def gait(t, *, reach, stance, lift, drop, bounce, lean, swing, crouch=0.0, wide=.115, roll=4.0, toes=22):
    """
    One full cycle, two steps. `reach` is how far a planted foot travels under the body, so a
    cycle covers reach / stance metres; the game plays the clip at the speed that matches.
    """
    a = t * TAU
    p = slouch(Pose(), crouch)
    p.move(.012 * sin(a), -drop + bounce * cos(a * 2 - .5), -.01 - .02 * crouch)
    p.turn('hips', -lean * .4, 9 * cos(a), roll * sin(a))
    p.turn('spine', -lean * .3, -9 * cos(a), -roll * .8 * sin(a)).turn('chest', -lean * .3 + 1.5 * cos(a * 2), -9 * cos(a), -roll * .5 * sin(a))
    p.turn('head', lean * .8 - 2.5 * cos(a * 2 - .9), 6 * cos(a), roll * .3 * sin(a))
    for s, m in SIDES:
        u = (t + (0 if m > 0 else .5)) % 1
        if u < stance:
            k = u / stance
            z, y = (k - .5) * reach, 0
            pitch = 12 * (1 - smooth(k / .2)) - toes * smooth((k - .68) / .32)
            y += .075 * np.sin(np.radians(max(-pitch, 0)))
        else:
            k = (u - stance) / (1 - stance)
            z = (.5 - smooth(k)) * reach
            pitch = -toes - 22 * sin(np.pi * min(k * 1.6, 1)) + (toes + 12) * smooth(k)
            y = lift * sin(np.pi * k ** .8) + .075 * np.sin(np.radians(toes)) * (1 - k)
        p.foot(s, (m * wide, .085 + y, .015 + z), pitch, -m * 9, (m * .30, 0, -1))
        # Arms swing against the legs, big hands lagging behind.
        w = -m * cos(a - .2)
        p.hand(s, (.265 + .02 * abs(w), .40 + .095 * swing * max(w, 0) + .02 * abs(w) + .03 * crouch, -.045 - .19 * swing * w - .10 * crouch), elbow=(.6, -.1, .9))
        p.curl(s, .30 + .10 * swing, .25)
    return p


def crouch(t):
    a = t * TAU
    p = slouch(Pose(), 1.25)
    p.move(.006 * sin(a), -.195 + .003 * sin(a * 2), .055).turn('hips', -14).turn('head', 13 + sin(a * 2), 9 * sin(a))
    for s, m in SIDES:
        p.foot(s, (m * .165, .085, .03 - m * .05), 0, -m * 22, (m * .9, .1, -1))
        p.hand(s, (.215, .275, -.255 + .008 * sin(a + m)), elbow=(.9, .1, .5))
        p.curl(s, .30, .2)
    return p


def creep(t):
    p = gait(t, reach=.34, stance=.60, lift=.055, drop=.185, bounce=.007, lean=16, swing=.45, crouch=1.2, wide=.150, roll=5, toes=16)
    return p.turn('head', 8)


def air(t):
    a = t * TAU
    p = slouch(Pose(), -.3)
    p.move(0, -.01, 0).turn('chest', 6).turn('head', -6)
    for s, m in SIDES:
        p.foot(s, (m * .16, .175 + .028 * sin(a + m), -.10 if m > 0 else .13), -14 if m > 0 else -42, -m * 14, (m * .5, 0, -1))
        p.hand(s, (.43, .80 + .035 * sin(a * 2 + m), -.06 - .05 * m), elbow=(.2, -1, .4))
        p.curl(s, -.15, -.3)
    return p


def sleep(t):
    """Sat down where it stood, chin on chest, legs out."""
    a = t * TAU
    p = Pose().move(0, -.315, .10)
    breath = sin(a)
    p.turn('hips', 8).turn('spine', -12 + 1.5 * breath, 0, 2).turn('chest', -15 + 2.5 * breath, 0, 3).turn('neck', -14).turn('head', -20 - 3 * breath, 6, 12)
    for s, m in SIDES:
        p.foot(s, (m * .20, .062, -.20 - m * .03), 62, -m * 24, (m * .5, 1, -.2))
        p.hand(s, (.27, .075, -.10), euler(-10, 0, 25 * m), elbow=(1, .2, .5))
        p.curl(s, .35, .3)
    return p


# --- knocked over ------------------------------------------------------------------------------

def lying(p, flail=0.0, a=0.0):
    p.move(0, -.325, .10).turn('hips', 84 + 3 * flail * sin(a)).turn('spine', -9).turn('chest', -6).turn('neck', -14).turn('head', -10, 14 * flail * sin(a))
    for s, m in SIDES:
        p.turn('thigh' + s, 30 + 16 * m * flail * sin(a), -m * 18, m * 12).turn('shin' + s, -52 - 14 * m * flail * sin(a + 1)).turn('foot' + s, 8)
        p.turn('arm' + s, 12 * flail * sin(a + m), 0, m * 34).turn('forearm' + s, 26 + 12 * flail * cos(a + m), 0, m * 8).turn('hand' + s, -10)
        p.curl(s, .1)
    return p


def mix(one, two, t):
    """Between two poses, bone by bone."""
    from grot.rig import quaternion
    one.solve(), two.solve()
    out = Pose()
    out.shift = one.shift + (two.shift - one.shift) * t
    for bone in out.local:
        a, b = quaternion(one.local[bone]), quaternion(two.local[bone])
        if a @ b < 0:
            b = -b
        q = a + (b - a) * t
        x, y, z, w = q / np.linalg.norm(q)
        out.local[bone] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                                    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                                    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    return out


def reel():
    """Hit in the chest: arms and legs thrown forward, body flying backwards."""
    p = Pose().move(0, .04, .06).turn('hips', 38).turn('spine', -14).turn('chest', -14).turn('neck', -10).turn('head', -16)
    for s, m in SIDES:
        p.turn('thigh' + s, 58 + 12 * m, -m * 10, m * 8).turn('shin' + s, -34).turn('foot' + s, 18)
        p.turn('arm' + s, 78 - 10 * m, 0, m * 20).turn('forearm' + s, 18).turn('hand' + s, 12)
        p.curl(s, -.2)
    return p


def knocked(t):
    s = t * 1.2
    if s < .16:
        return mix(idle(0), reel(), smooth(s / .16))
    if s < .42:
        k = (s - .16) / .26
        p = mix(reel(), lying(Pose()), k ** 1.5)
        return p.move(0, .10 * sin(np.pi * k), 0)
    k = s - .42
    # Bounces once, then lies kicking.
    return lying(Pose(), .9 * np.exp(-k * 2.5) + .12, k * 15).move(0, .055 * max(0, sin(np.pi * k / .2)) if k < .2 else 0, 0)


def rise(t):
    s = t * 1.0
    sit = sleep(0).turn('neck', 16).turn('head', 26)
    if s < .38:
        return mix(lying(Pose(), .12, .78 * 15), sit, smooth(s / .38))
    if s < .72:
        return mix(sit, crouch(0), smooth((s - .38) / .34))
    return mix(crouch(0), idle(0), smooth((s - .72) / .28))


# --- dying, and what comes after ------------------------------------------------------------------

def drowned(t):
    """Face down at the surface, limbs hanging. The game puts the water about .92 above the feet."""
    a = t * TAU
    p = Pose().move(.012 * sin(a), .42 + .012 * sin(a * 2), -.05).turn('hips', -82 + 3 * sin(a), 0, 5 * sin(a + 1))
    p.turn('spine', -7).turn('chest', -9 + 2 * sin(a), 0, 3 * sin(a)).turn('neck', -14).turn('head', -20 + 3 * sin(a + 1), 5 * sin(a))
    for s, m in SIDES:
        p.turn('thigh' + s, 34 + 7 * sin(a + m), -m * 6, m * 12).turn('shin' + s, -30 - 7 * sin(a + 2 * m)).turn('foot' + s, -30)
        p.turn('arm' + s, 62 + 8 * sin(a + 1 + m), 0, m * 34).turn('forearm' + s, 18 + 6 * sin(a + m), 0, 0)
        p.curl(s, .12, .1)
    return p


def climb(t):
    """
    Up out of the barrel: hands over the rim, a look each way, then a wriggle and a heave, and both
    fists in the air at whoever let this happen. The game puts the hands on the real rim until they let go.
    """
    p = slouch(Pose(), .6 * (1 - t))
    peek = smooth(t / .12) * (1 - smooth((t - .40) / .08))
    look = float(keys(t, (.10, 0), (.18, 1), (.25, 1), (.33, -1), (.40, -1), (.46, 0)))
    wriggle = sin((t - .4) * TAU * 3.4) * smooth((t - .40) / .06) * (1 - smooth((t - .68) / .1))
    p.move(0, -.10 * peek, 0)
    p.turn('hips', 0, 11 * wriggle, 7 * wriggle).turn('chest', -6 + 14 * smooth((t - .66) / .16), -10 * wriggle)
    p.turn('neck', 0, 18 * look).turn('head', 4 - 8 * t, 34 * look + 12 * wriggle, 6 * look)
    rim = 1.2 * (1 - t)
    shout = smooth((t - .70) / .12)
    for s, m in SIDES:
        p.foot(s, (m * .10, .085 + .12 * max(0, m * wriggle), .02), -10, -m * 12, (m * .4, 0, -1))
        grip = np.array((.33, np.clip(rim + .06, .34, 1.02), -.17))
        shake = np.array((.30, 1.02 + .09 * sin(t * TAU * 7 + m), -.20))
        p.hand(s, grip + (shake - grip) * shout, elbow=(1, -.2, .5))
        p.curl(s, .55 + .4 * shout, .6)
    return p


def die(t):
    """Knees go, a hand reaches for somebody, and it topples on its face. Holds its last pose."""
    s = t * 1.7
    sag = smooth(s / .55)
    drop = smooth((s - .5) / .35)
    over = smooth((s - .85) / .38) ** 1.6
    twitch = .10 * np.exp(-max(0, s - 1.25) * 7) * sin(s * 40) * (s > 1.23)
    kneel = Pose().move(.03 * sin(s * 9) * sag, -.10 * sag - .12 * drop, .02).turn('hips', -6 - 8 * drop, 0, 6 * sin(s * 7) * sag * (1 - drop))
    kneel.turn('spine', -12 * sag).turn('chest', -14 * sag + 18 * drop, 8 * drop).turn('neck', 10 * drop).turn('head', 6 - 16 * sag + 34 * drop, 8 * sin(s * 6) * sag)
    for side, m in SIDES:
        kneel.foot(side, (m * .14, .085 + .02 * drop, .02 + .20 * drop), -58 * drop, -m * 14, (m * .35, 0, -1))
    # One hand at its throat, the other out for help.
    kneel.hand('_l', np.array((.10, .84 - .16 * sag - .1 * drop, -.17)), euler(140, 0, -30), elbow=(1, -.5, .1)).curl('_l', .5, .4)
    kneel.hand('_r', np.array((.27, .42, -.05)) + (np.array((.16, .86, -.44)) - np.array((.27, .42, -.05))) * sag * (1 - .45 * over), elbow=(.8, -.4, .3)).curl('_r', .05, 0)
    if not over:
        return kneel
    flat = Pose().move(0, -.315, -.12).turn('hips', -84).turn('spine', 4).turn('chest', 5, 0, 5).turn('neck', 14, 18).turn('head', 16, 46, 8)
    for side, m in SIDES:
        flat.turn('thigh' + side, 2 + 5 * m, -m * 10, m * 12).turn('shin' + side, -14 - 14 * (m > 0) + 90 * twitch * (m > 0)).turn('foot' + side, -52)
        flat.turn('arm' + side, 96 if m > 0 else 12, 0, m * 26).turn('forearm' + side, 16 + 60 * twitch, 0, 0).turn('hand' + side, 4)
        flat.curl(side, .28, .2)
    return mix(kneel, flat, float(over))


# --- in the water -------------------------------------------------------------------------------------

def tread(t):
    """Keeping its chin up: bicycling legs and hands that push the water down in turn."""
    a = t * TAU
    p = Pose().move(.008 * sin(a), .012 * sin(a * 2), 0).turn('hips', -8, 6 * sin(a), 3 * sin(a)).turn('spine', -4).turn('chest', 2, -8 * sin(a)).turn('neck', 6).turn('head', 9, 3 * sin(a))
    for s, m in SIDES:
        k = a + (0 if m > 0 else np.pi)
        p.foot(s, (m * .15, .17 + .09 * sin(k), -.03 + .15 * cos(k)), -24 - 20 * sin(k), -m * 18, (m * .5, 0, -1))
        p.hand(s, (.40 + .05 * cos(k), .66 + .09 * sin(k), -.20 - .05 * cos(k)), euler(66 + 18 * sin(k), m * 10, m * 46), elbow=(.8, -.4, .6))
        p.curl(s, .06, 0)
    return p


def swim(t):
    """Dog paddle, chest down. The game tips the body over; here it only works its limbs and holds its head back."""
    a = t * TAU
    p = Pose().turn('hips', -6, 0, 9 * sin(a)).turn('spine', 5).turn('chest', 8, 0, 9 * sin(a)).turn('neck', 22).turn('head', 26, 6 * sin(a), -8 * sin(a))
    for s, m in SIDES:
        k = a + (0 if m > 0 else np.pi)
        # Out ahead along the top, and pulled back underneath. "Ahead" is overhead for a body lying down.
        p.hand(s, (.17 + .05 * max(0, sin(k)), .88 + .21 * cos(k), -.24 - .14 * -sin(k)), euler(128 + 34 * cos(k), 0, -m * 8), elbow=(.9, -.3, .2))
        p.curl(s, .10, .1)
        kick = sin(a * 2 + (0 if m > 0 else np.pi))
        p.turn('thigh' + s, 14 + 22 * kick, -m * 8, m * 5).turn('shin' + s, -26 - 22 * max(0, -kick)).turn('foot' + s, -42)
    return p


# --- the whole body at work ------------------------------------------------------------------------------

def brace(t):
    """Feet planted one before the other, knees bent, weight thrown to and fro."""
    a = t * TAU
    p = slouch(Pose(), .35).move(0, -.075 + .012 * cos(a), .015 * sin(a)).turn('hips', -5 - 3 * sin(a), -8).turn('spine', -4 * sin(a)).turn('chest', -4 * sin(a), 6)
    p.foot('_r', (.175, .085, .15), 0, -26, (.4, 0, -1)).foot('_l', (-.15, .085, -.13), 0, 12, (-.3, 0, -1))
    for s, m in SIDES:
        p.hand(s, (.19, .66, -.33), euler(92), elbow=(.9, -.6, .3)).curl(s, .75, .8)
    return p


def crank(t):
    """Round with the handle: down and over it, then up and back. `t` is the handle's own turn, from the top."""
    a = t * TAU
    # The handle is at its highest at 0 and its lowest at a half.
    low = .5 - .5 * cos(a)
    p = slouch(Pose(), .25 + .8 * low).move(-.035 * sin(a), -.055 - .10 * low, .01).turn('hips', -3 - 7 * low, 7 * sin(a), -5 * sin(a)).turn('spine', -3 - 8 * low, 0, 5 * sin(a)).turn('chest', -8 * low, 9 * sin(a), 5 * sin(a)).turn('head', 9 * low)
    p.foot('_r', (.185, .085, .11), 0, -26, (.5, 0, -1)).foot('_l', (-.175, .085, -.08), 0, 18, (-.5, 0, -1))
    for s, m in SIDES:
        p.hand(s, (.06 - m * .176 * sin(a) * m, .70 + .176 * cos(a), -.33), euler(92), elbow=(1, -.4, .3)).curl(s, .85, .9)
    return p


def haul(t):
    """Hand over hand down a rope, sitting back on each pull."""
    a = t * TAU
    p = slouch(Pose(), .1).move(0, -.085 - .03 * cos(a * 2), .05 + .02 * cos(a * 2)).turn('hips', 7 + 4 * cos(a * 2), 9 * sin(a)).turn('spine', 5).turn('chest', 6 * cos(a * 2), 13 * sin(a), 5 * sin(a)).turn('head', -4)
    p.foot('_r', (.17, .085, .10), 0, -24, (.5, 0, -1)).foot('_l', (-.15, .085, -.17), 6, 14, (-.3, 0, -1))
    for s, m in SIDES:
        u = (t + (0 if m > 0 else .5)) % 1
        y = 1.02 - .42 * smooth(u / .6) if u < .6 else .60 + .42 * smooth((u - .6) / .4)
        p.hand(s, (.06, y, -.30 + .07 * smooth(u / .6) - .05 * (u > .6)), euler(120 - 26 * u), elbow=(1, -.6, .3))
        p.curl(s, .9 if u < .62 else .35, .8)
    return p


def shovel(t):
    """Dig low on the right, swing up and across, let fly ahead, and back. Both hands on the shaft, the left one leading."""
    dig = (.27, .50, -.02), (-.20, .27, -.24)     # Where the right wrist is, and the left in its own mirrored terms.
    lift = (.31, .66, .06), (-.10, .52, -.33)
    fling = (.16, .74, -.20), (.06, .66, -.50)
    right = keys(t, (0, lift[0]), (.16, dig[0]), (.30, np.add(dig[0], (-.03, -.04, -.10))), (.55, lift[0]), (.70, fling[0]), (.80, fling[0]), (1, lift[0]))
    left = keys(t, (0, lift[1]), (.16, dig[1]), (.30, np.add(dig[1], (0, -.03, -.13))), (.55, lift[1]), (.70, fling[1]), (.80, fling[1]), (1, lift[1]))
    low = float(keys(t, (0, .2), (.16, 1), (.30, 1), (.55, .25), (.70, 0), (.8, 0), (1, .2)))
    toss = float(keys(t, (0, 0), (.5, 0), (.70, 1), (.82, 1), (1, 0)))
    p = slouch(Pose(), .2 + low).move(.02 * low, -.05 - .13 * low, .05 - .10 * toss).turn('hips', -6 - 10 * low, -14 * low + 6 * toss).turn('spine', -4 - 10 * low, -8 * low).turn('chest', -8 * low - 4 * toss, -16 * low + 14 * toss).turn('head', 10 * low, 10 * low)
    p.foot('_r', (.18, .085, .13), -10 * toss, -28, (.5, 0, -1)).foot('_l', (-.15, .085, -.16), 0, 10, (-.3, 0, -1))
    p.hand('_r', right, euler(70, 20, 10), elbow=(1, -.2, .6)).hand('_l', left, euler(74, -20, 0), elbow=(.9, -.5, .3))
    return p.curl('_r', .85, .9).curl('_l', .85, .9)


def stoop(t):
    """Bent double over something low."""
    a = t * TAU
    p = slouch(Pose(), 1.0).move(0, -.17 + .01 * sin(a), .06).turn('hips', -20).turn('spine', -12).turn('chest', -8 + 2 * sin(a)).turn('neck', 10).turn('head', 16)
    p.foot('_r', (.19, .085, .08), 0, -28, (.8, .1, -1)).foot('_l', (-.17, .085, -.10), 0, 18, (-.7, .1, -1))
    for s, m in SIDES:
        p.hand(s, (.17, .33, -.38), euler(70), elbow=(1, -.2, .4)).curl(s, .5, .4)
    return p


# --- arms at work, laid over any legs ----------------------------------------------------------

def carry(t):
    a = t * TAU
    p = Pose().turn('spine', 5).turn('chest', 7 + sin(a), 0, 1.2 * sin(a))
    p.both('clavicle', 0, 0, 5)
    for s, m in SIDES:
        p.hand(s, (.212, .505, -.255), euler(74, 0, 0) @ euler(0, 0, -m * 6), elbow=(.9, -.5, .3), on='chest')
        p.curl(s, .30, .1)
    return p


def swing_at(t):
    """0 with the hammer raised, 1 at the nail."""
    return float(keys(t, (0, 1), (.10, .82), (.52, 0), (.62, -.04), (.80, 1), (.86, .93), (1, 1)))


def hammer(t):
    k = swing_at(t)
    p = Pose().turn('spine', 5 - 10 * k, 5 - 12 * k).turn('chest', 6 - 14 * k, -14 + 28 * k)
    p.turn('clavicle_r', 0, 0, 16 * (1 - k))
    wrist = keys(k, (0, (.255, .985, -.02)), (.5, (.225, .945, -.24)), (1, (.135, .735, -.335)))
    p.hand('_r', wrist, euler(172 - 92 * k, 0, 0) @ euler(0, 0, -12), elbow=(1, -.2, .5), on='chest')
    p.curl('_r', .86, .9)
    # The other hand steadies the plank.
    p.hand('_l', (.165, .70, -.33), euler(112) @ euler(0, 25, 0), elbow=(.8, -.8, .2), on='chest')
    p.curl('_l', -.10, -.2)
    return p


def station(t):
    """Both hands on a wheel or pair of levers at chest height, working it."""
    a = t * TAU
    p = Pose().turn('spine', -5, 0, 4 * sin(a)).turn('chest', -4, 8 * sin(a), 5 * sin(a))
    for s, m in SIDES:
        up = m * sin(a)
        p.hand(s, (.205 - .025 * abs(up), .745 + .085 * up, -.290 + .015 * cos(a)), euler(98 + 14 * up) @ euler(0, 0, -m * 14 * up), elbow=(1, -.5, .3), on='chest')
        p.curl(s, .80, .85)
    return p


def choke(t):
    """Both hands at its own throat, heaving."""
    a = t * TAU
    p = Pose().turn('spine', -9 + 5 * sin(a)).turn('chest', -8 + 8 * sin(a), 4 * sin(a * 2)).both('clavicle', 0, 0, 10)
    for s, m in SIDES:
        p.hand(s, (.075, .865 + .012 * sin(a * 2 + m), -.215), euler(150, 0, 0) @ euler(0, 0, m * 38), elbow=(1, -.5, .1), on='chest')
        p.curl(s, .45 + .2 * sin(a * 2), .4)
    return p


def listen(t):
    """At the sonar: a hand behind one ear, and every now and then a lean closer."""
    a = t * TAU
    near = smooth((sin(a) + .2) / .9)
    p = Pose().turn('spine', -5 - 5 * near, 0, 2).turn('chest', -5 - 5 * near, 6).turn('neck', 2 + 4 * near).turn('head', 4, -13 - 4 * near, 8 + 4 * near)
    p.hand('_l', (.215, .995 - .035 * near, -.105 - .06 * near), euler(168, 26, 34), elbow=(1, -.6, -.1)).curl('_l', .16, .1)
    p.hand('_r', (.21, .72, -.30), euler(80), elbow=(.9, -.5, .3), on='chest').curl('_r', .1, .1)
    return p


def sew(t):
    """Stitching: one hand holds the cloth down and the other draws the thread right out."""
    a = t * TAU
    out = smooth(np.clip(sin(a) * .8 + .3, 0, 1))
    p = Pose().turn('spine', -11).turn('chest', -12, -9 * out).turn('neck', -4).turn('head', -8, 8 * out)
    p.hand('_l', (.10, .56, -.33), euler(66, -30, 0), elbow=(1, -.5, .2)).curl('_l', .30, .3)
    p.hand('_r', (.06 + .30 * out, .57 + .28 * out, -.34 + .08 * out), euler(90 + 40 * out, 20, 0), elbow=(1, -.2, .3)).curl('_r', .62, .9)
    return p


def cling(t):
    """Hugging something for dear life."""
    a = t * TAU
    p = Pose().turn('spine', -9).turn('chest', -11 + 1.5 * sin(a * 3)).both('clavicle', 0, 0, 13).turn('neck', -6).turn('head', 4, 24)
    for s, m in SIDES:
        p.hand(s, (.10, .70 + .05 * m, -.36), euler(94) @ euler(0, m * 58, 0), elbow=(1, -.3, -.1)).curl(s, .6, .6)
    return p


def throw(t):
    """Up over the head and away. The thing has left its hands by a third of the way."""
    k = float(keys(t, (0, 0), (.12, .1), (.34, 1), (.55, 1), (1, 0)))
    p = Pose().turn('spine', 12 - 26 * k).turn('chest', 14 - 30 * k).turn('head', -4 + 10 * k)
    for s, m in SIDES:
        p.hand(s, keys(t, (0, (.20, 1.12, -.06)), (.20, (.19, 1.10, -.30)), (.36, (.20, .92, -.46)), (.62, (.24, .60, -.36)), (1, (.27, .46, -.12))), euler(150 - 70 * k), elbow=(1, -.2, .3))
        p.curl(s, .05, -.1)
    return p


# --- fright -------------------------------------------------------------------------------------------

def panic(t):
    """Both arms over its head and no plan at all."""
    a = t * TAU
    p = Pose().turn('spine', 5, 0, 5 * sin(a)).turn('chest', 8, 10 * sin(a), 5 * sin(a)).both('clavicle', 0, 0, 16)
    for s, m in SIDES:
        k = a * 2 + (0 if m > 0 else 2.3)
        p.hand(s, (.27 + .09 * sin(k), 1.13 + .05 * cos(k), -.05 - .12 * sin(k + .8)), euler(176, 0, m * (14 + 26 * sin(k))), elbow=(1, -.1, .1), on='chest')
        p.curl(s, -.05 + .1 * sin(k), -.2)
    return p


def cower(t):
    """Holding its head on."""
    a = t * TAU
    p = Pose().turn('spine', -12 + .7 * sin(a * 9)).turn('chest', -14 + 1.5 * sin(a)).both('clavicle', 0, 0, 17).turn('neck', -8).turn('head', -6 + .8 * sin(a * 8), 7 * sin(a))
    for s, m in SIDES:
        p.hand(s, (.165, 1.085 + .004 * sin(a * 9 + m), -.055), euler(196, 0, m * 62), elbow=(1, -.25, -.35), on='chest')
        p.curl(s, .30, .1)
    return p


# --- gestures, each 2.4 seconds, up and down included -------------------------------------------------------

def up(t, rise=.12, fall=.86):
    """0 at both ends and 1 in between, to raise and lower whatever a gesture uses."""
    return float(smooth(t / rise) * (1 - smooth((t - fall) / (1 - fall))))


REST = (.285, .42, -.06)


def raised(k, to):
    return np.asarray(REST) + (np.asarray(to) - np.asarray(REST)) * k


def sign_wave(t):
    k, w = up(t), sin(t * TAU * 5)
    p = Pose().turn('spine', 0, 0, 5 * k).turn('chest', 4 * k, -6 * k, 7 * k + 3 * w * k).turn('head', 0, 0, -8 * k).turn('clavicle_r', 0, 0, 22 * k)
    p.hand('_r', raised(k, (.37 + .10 * w, 1.20 - .02 * abs(w), -.08)), euler(20 + 158 * k, 0, (-24 * w - 4) * k), elbow=(1, -.3, .2)).curl('_r', .2 - .3 * k, .1 - .4 * k)
    p.hand('_l', raised(k, (.23, .50, -.02)), euler(0, 0, 60 * k), elbow=(1, .1, .6)).curl('_l', .6, .5)
    return p


def sign_point(t):
    """The game aims this arm along the goblin's own gaze."""
    k = up(t, .10, .88)
    jab = .035 * max(0, sin(t * TAU * 4)) * k
    p = Pose().turn('spine', -4 * k, 9 * k).turn('chest', -4 * k, 16 * k).turn('head', 0, -16 * k).turn('clavicle_r', 0, 12 * k, 8 * k)
    p.hand('_r', raised(k, (.10, .84, -.42 - jab)), euler(92 * k), elbow=(1, -.5, .3)).curl('_r', .85, .8)
    for i in (1, 2):
        p.local[f'index{i}_r'] = np.eye(3)
    p.hand('_l', raised(k, (.23, .50, -.02)), euler(0, 0, 60 * k), elbow=(1, .1, .6)).curl('_l', .6, .5)
    return p


def sign_cheer(t):
    k, b = up(t), abs(sin(t * TAU * 2.5))
    p = Pose().turn('spine', 7 * k).turn('chest', 9 * k + 5 * b * k).turn('head', 10 * k).both('clavicle', 0, 0, 20 * k)
    for s, m in SIDES:
        p.hand(s, raised(k, (.31, 1.10 + .13 * b, -.08)), euler(172 * k, 0, m * 8 * k), elbow=(1, -.2, .2)).curl(s, .30 + .65 * k, .3 + .5 * k)
    return p


def sign_hush(t):
    """A finger to its lips, and the other hand patting the air down."""
    k, pat = up(t), sin(t * TAU * 3)
    p = Pose().turn('spine', -9 * k).turn('chest', -11 * k).turn('neck', -3 * k).turn('head', 4 * k, 5 * pat * k).both('clavicle', 0, 0, 9 * k)
    p.hand('_r', raised(k, (.030, .845, -.305)), euler(168 * k, 28 * k, 0), elbow=(1, -.45, .1)).curl('_r', .30 + .62 * k, .8 * k)
    for i in (1, 2):
        p.local[f'index{i}_r'] = np.eye(3)
    p.hand('_l', raised(k, (.30, .56 + .05 * pat, -.34)), euler(76 * k, 0, -20 * k), elbow=(1, -.2, .3)).curl('_l', .2 - .2 * k, 0)
    return p


def sign_taunt(t):
    """Thumbs in its ears, fingers flapping."""
    k, w = up(t), sin(t * TAU * 6)
    p = Pose().turn('spine', -6 * k, 0, 5 * w * k).turn('chest', -4 * k, 0, 5 * w * k).turn('neck', 8 * k).turn('head', 9 * k, 0, -13 * w * k).both('clavicle', 0, 0, 18 * k)
    for s, m in SIDES:
        p.hand(s, raised(k, (.245, 1.03, -.09)), euler(178 * k, -m * 64 * k, m * 16 * k), elbow=(1, -.1, .1)).curl(s, .22 + (-.12 + .32 * w * m) * k, -.4 * k)
    return p


# --- the player's own hands. The eyes are at (0, .98, 0) of the model; see EYES in hands.ts. ---

def own(right, left, turn_r, turn_l, curl_r=.3, curl_l=.3, thumb=.25, elbow=(.8, -.9, .4)):
    p = Pose()
    p.hand('_r', right, turn_r, elbow).hand('_l', left, turn_l, elbow)
    return p.curl('_r', curl_r, thumb).curl('_l', curl_l, thumb)


def ready(m, up=0.0):
    """Hands held loosely in front, backs up."""
    return euler(84 + up, m * 24, m * 40)


def hands_idle(t):
    a = t * TAU
    b = .006 * sin(a)
    return own((.222, .722 + b, -.275), (.222, .718 + .006 * sin(a + .7), -.270), ready(1, 2 * sin(a)), ready(-1, 2 * sin(a + .7)), .16 + .04 * sin(a), .16 + .04 * sin(a + 1))


def hands_run(t):
    a = t * TAU
    c = cos(a)
    y = .745 + .012 * cos(2 * a)
    return own((.205, y + .035 * c, -.250 - .085 * c), (.205, y - .035 * c, -.250 + .085 * c), ready(1, 12 * c), ready(-1, -12 * c), .52, .52)


def hands_crouch(t):
    a = t * TAU
    c = cos(a)
    return own((.190, .765 + .010 * c, -.275 - .02 * c), (.190, .765 - .010 * c, -.275 + .02 * c), ready(1, 10), ready(-1, 10), .22, .22)


def hands_air(t):
    a = t * TAU
    return own((.300, .845 + .012 * sin(a), -.290), (.300, .845 - .012 * sin(a), -.290), ready(1, 34), ready(-1, 34), -.1, -.1, -.3)


def hands_carry(t):
    a = t * TAU
    y = .735 + .005 * sin(a)
    return own((.205, y, -.235), (.205, y, -.235), euler(74, 6, 0), euler(74, -6, 0), .28, .28, .1)


def hands_hammer(t):
    k = swing_at(t)
    wrist = keys(k, (0, (.270, .985, -.150)), (.5, (.215, .960, -.275)), (1, (.110, .825, -.325)))
    return own(wrist, (.150, .790, -.330), euler(160 - 82 * k, 0, 0) @ euler(0, 0, -14), euler(100, -20, 0), .86, -.08, .8)


def hands_station(t):
    a = t * TAU
    u = sin(a)
    return own((.170, .800 + .065 * u, -.315), (.170, .800 - .065 * u, -.315), euler(96 + 12 * u, 0, -12 * u), euler(96 - 12 * u, 0, -12 * u), .80, .80, .85)


def hands_choke(t):
    """Clawing upwards for air."""
    a = t * TAU
    c = sin(a)
    return own((.200, .860 + .07 * c, -.300), (.200, .860 - .07 * c, -.300), ready(1, 40 + 14 * c), ready(-1, 40 - 14 * c), .25 - .3 * c, .25 + .3 * c, .0)


def hands_swim(t):
    """Breast stroke: out ahead together, then swept apart and back."""
    out = keys(t, (0, 0), (.30, 1), (.72, 2), (1, 3))
    at = keys(float(out), (0, (.13, .74, -.20)), (1, (.07, .80, -.40)), (2, (.36, .76, -.24)), (3, (.13, .74, -.20)))
    flat = float(keys(t, (0, 60), (.3, 84), (.45, 70), (.72, 50), (1, 60)))
    tip = float(keys(t, (0, 20), (.3, 10), (.45, 62), (.72, 70), (1, 20)))
    return own(at, at, euler(flat, 0, tip), euler(flat, 0, -tip), .06, .06, .0)


def hands_panic(t):
    a = t * TAU * 2
    return own((.23, .93 + .07 * sin(a), -.30), (.23, .93 + .07 * sin(a + 2.3), -.30), ready(1, 66 + 22 * sin(a)), ready(-1, 66 + 22 * sin(a + 2.3)), -.05, -.05, -.2)


def hands_climb(t):
    """Over the barrel's rim, and then both fists."""
    shout = smooth((t - .70) / .12)
    y = .80 + .14 * shout + .05 * shout * sin(t * TAU * 7)
    return own((.21, y - .16 * smooth((t - .4) / .3) * (1 - shout), -.30), (.21, y - .16 * smooth((t - .4) / .3) * (1 - shout), -.30), ready(1, 10 + 56 * shout), ready(-1, 10 + 56 * shout), .55 + .4 * shout, .55 + .4 * shout, .6)


def hands_shovel(t):
    low = float(keys(t, (0, .2), (.16, 1), (.30, 1), (.55, .25), (.70, 0), (.8, 0), (1, .2)))
    toss = float(keys(t, (0, 0), (.5, 0), (.70, 1), (.82, 1), (1, 0)))
    return own((.25 - .05 * toss, .80 - .13 * low, -.20 - .06 * toss), (-.02 + .09 * toss, .74 - .15 * low + .07 * toss, -.36 - .06 * toss), euler(70, 24, 0), euler(84, -24, 0), .85, .85, .9)


def hands_throw(t):
    at = keys(t, (0, (.17, 1.10, -.22)), (.22, (.15, 1.0, -.38)), (.5, (.20, .72, -.34)), (1, (.222, .60, -.275)))
    return own(at, at, ready(1, 40 * (1 - t)), ready(-1, 40 * (1 - t)), .0, .0, -.2)


LOW = (.222, .56, -.24)


def shown(k, to):
    return np.asarray(LOW) + (np.asarray(to) - np.asarray(LOW)) * k


def hands_sign_wave(t):
    k, w = up(t), sin(t * TAU * 5)
    return own(shown(k, (.20 + .07 * w, .93, -.31)), LOW, euler(80 + 94 * k, 0, -22 * w * k), ready(-1), -.05, .3, -.2)


def pointing(p):
    for i in (1, 2):
        p.local[f'index{i}_r'] = np.eye(3)
    return p


def hands_sign_point(t):
    k = up(t, .10, .88)
    return pointing(own(shown(k, (.12, .84, -.36 - .03 * max(0, sin(t * TAU * 4)) * k)), LOW, euler(80 + 14 * k, 8 * k, 0), ready(-1), .85, .3, .8))


def hands_sign_cheer(t):
    k, b = up(t), abs(sin(t * TAU * 2.5))
    at = shown(k, (.22, .86 + .09 * b, -.32))
    return own(at, at, euler(80 + 88 * k), euler(80 + 88 * k), .3 + .65 * k, .3 + .65 * k, .8)


def hands_sign_hush(t):
    k, pat = up(t), sin(t * TAU * 3)
    return pointing(own(shown(k, (.045, .80, -.25)), shown(k, (.24, .78 + .035 * pat, -.34)), euler(80 + 84 * k, 20 * k, 0), ready(-1, 4 * k), .3 + .6 * k, .1, .8 * k))


def hands_sign_taunt(t):
    k, w = up(t), sin(t * TAU * 6)
    at = shown(k, (.27, .97, -.27))
    return own(at, at, euler(80 + 90 * k, -60 * k, 0), euler(80 + 90 * k, 60 * k, 0), .1 + .3 * w * k, .1 - .3 * w * k, -.3)


def fingers(amount, thumb):
    return lambda t: Pose().curl('_r', amount, thumb).curl('_l', amount, thumb)


RUN = dict(reach=.46, stance=.36, lift=.13, drop=.035, bounce=.026, lean=15, swing=1.15, roll=5)
WALK = dict(reach=.36, stance=.60, lift=.055, drop=.030, bounce=.009, lean=4, swing=.65)
write_rig('public/models/goblin-moves.glb', clips={
    'idle': clip(3.6, idle),
    'walk': clip(1.0, lambda t: gait(t, **WALK)),
    'run': clip(1.0, lambda t: gait(t, **RUN)),
    'crouch': clip(3.0, crouch),
    'creep': clip(1.0, creep),
    'air': clip(.7, air),
    'sleep': clip(3.2, sleep),
    'knocked': clip(1.2, knocked),
    'rise': clip(1.0, rise),
    'drowned': clip(4.0, drowned),
    'climb': clip(1.6, climb),
    'die': clip(1.7, die),
    'tread': clip(1.5, tread),
    'swim': clip(1.0, swim),
    'brace': clip(1.4, brace),
    'crank': clip(1.0, crank),
    'haul': clip(1.0, haul),
    'shovel': clip(1.0, shovel),
    'stoop': clip(1.6, stoop),
    'listen': clip(5.0, listen, UPPER + HEAD),
    'sew': clip(1.6, sew, UPPER + HEAD),
    'cling': clip(2.4, cling, UPPER + HEAD),
    'throw': clip(.55, throw, UPPER + HEAD),
    'panic': clip(.9, panic, UPPER),
    'cower': clip(2.0, cower, UPPER + HEAD),
    'sign-wave': clip(2.4, sign_wave, UPPER + HEAD),
    'sign-point': clip(2.4, sign_point, UPPER + HEAD),
    'sign-cheer': clip(2.4, sign_cheer, UPPER + HEAD),
    'sign-hush': clip(2.4, sign_hush, UPPER + HEAD),
    'sign-taunt': clip(2.4, sign_taunt, UPPER + HEAD),
    # Only fingers: round a bar, and flat against something. For hands the game has put somewhere itself.
    'grip': clip(.1, fingers(.82, .85), FINGERS),
    'flat': clip(.1, fingers(.12, .05), FINGERS),
    'choke': clip(1.1, choke, UPPER),
    'carry': clip(2.0, carry, UPPER),
    'hammer': clip(.75, hammer, UPPER),
    'station': clip(2.6, station, UPPER),
    'hands-idle': clip(3.0, hands_idle, ARMS),
    'hands-run': clip(1.0, hands_run, ARMS),
    'hands-crouch': clip(1.0, hands_crouch, ARMS),
    'hands-air': clip(.7, hands_air, ARMS),
    'hands-carry': clip(2.0, hands_carry, ARMS),
    'hands-hammer': clip(.75, hands_hammer, ARMS),
    'hands-choke': clip(1.1, hands_choke, ARMS),
    'hands-station': clip(2.6, hands_station, ARMS),
    'hands-swim': clip(1.4, hands_swim, ARMS),
    'hands-panic': clip(.9, hands_panic, ARMS),
    'hands-climb': clip(1.6, hands_climb, ARMS),
    'hands-shovel': clip(1.0, hands_shovel, ARMS),
    'hands-throw': clip(.55, hands_throw, ARMS),
    'hands-sign-wave': clip(2.4, hands_sign_wave, ARMS),
    'hands-sign-point': clip(2.4, hands_sign_point, ARMS),
    'hands-sign-cheer': clip(2.4, hands_sign_cheer, ARMS),
    'hands-sign-hush': clip(2.4, hands_sign_hush, ARMS),
    'hands-sign-taunt': clip(2.4, hands_sign_taunt, ARMS),
})
