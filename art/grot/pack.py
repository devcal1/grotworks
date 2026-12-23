"""Positions as whole steps across a model's longest side, which halves them and squeezes better."""
import numpy as np

STEPS = 65535


def pack_positions(co):
    """The steps, padded to four so that each starts on a word, and what the game needs to undo it."""
    low = co.min(0).astype(float)
    size = float((co - low).max()) or 1.0
    steps = np.round((co - low) / size * STEPS).astype('<u2')
    return np.pad(steps, ((0, 0), (0, 1))), {'low': low.tolist(), 'size': size}
