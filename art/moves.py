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
    """Hauling itself up out of the barrel, then both fists in the air at whoever let this happen."""
    p = slouch(Pose(), .6 * (1 - t))
    wriggle = sin(t * TAU * 3) * (1 - smooth((t - .6) / .2))
    p.turn('hips', 0, 9 * wriggle, 5 * wriggle).turn('chest', -6 + 14 * smooth((t - .6) / .2), -8 * wriggle).turn('head', 6 - 8 * t, 10 * wriggle)
    rim = 1.2 * (1 - t)
    shout = smooth((t - .62) / .14)
    for s, m in SIDES:
        p.foot(s, (m * .10, .085 + .07 * max(0, m * wriggle), .02), -10, -m * 12, (m * .4, 0, -1))
        grip = np.array((.33, np.clip(rim + .06, .34, 1.02), -.17))
        shake = np.array((.30, 1.02 + .07 * sin(t * TAU * 6 + m), -.20))
        p.hand(s, grip + (shake - grip) * shout, elbow=(1, -.2, .5))
        p.curl(s, .55 + .4 * shout, .6)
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
})
