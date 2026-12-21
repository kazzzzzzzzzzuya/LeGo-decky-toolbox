"""Screen lock: every frame of a capped game shown for the same number of refreshes.

MangoHud holds the cap with its own clock. That clock and the screen's drift
past each other, and while they cross, a game at a perfect 72 fps on a 144 Hz
screen shows some frames for one refresh and others for three. gamescope's
limiter releases frames on the display's own refreshes. Since gamescope 3.17
(and 3.16.30.2) it counts real refreshes, so it holds that rhythm.

The lock uses both: gamescope decides when a frame is shown, and MangoHud's
cap sits just below the screen's measured rate, so finished frames do not queue
up in front of the screen (a queue is input lag).

It switches on only once the screen's real rate has been measured and the game
holds its cap, compares the evenness before and after, and leaves the game
alone for the rest of the session if the lock did not help.
"""

import re

from . import sysio

MARGIN = 0.9995          # cap below the measured rate: about one repeated frame in 30 s
HZ_TOLERANCE = 0.007     # a measured rate further from the nominal one is not believed
MIN_SECONDS = 4.0        # of frames needed to measure
QUANTUM = 0.15           # how far from a whole number of refreshes a frame time may be
QUANTIZED = 0.95         # share of frame times that must be whole refreshes

VERSION_RE = re.compile(r"version\s+v?(\d+(?:\.\d+)+)")


def gamescope_version(run=sysio.run):
    """gamescope's version as a tuple, or None."""
    code, out, err = run(["gamescope", "--version"])
    m = VERSION_RE.search("%s\n%s" % (out, err))
    return tuple(int(p) for p in m.group(1).split(".")) if m else None


def counts_refreshes(version):
    """This gamescope's limiter counts real refreshes (before, a stall could
    leave a game out of step with it, at a fraction of its frame rate)."""
    if not version:
        return False
    return version >= (3, 17) or (version[:3] == (3, 16, 30) and version >= (3, 16, 30, 2))


def _refreshes(times, rate):
    return [max(1, int(round(t * rate))) for t in times]


def true_rate(times, rate):
    """The screen's real refresh rate from frame times that are whole numbers
    of refreshes, or None (too few, or not timed by the screen)."""
    if not rate or sum(times) < MIN_SECONDS:
        return None
    counts = _refreshes(times, rate)
    good = [(t, n) for t, n in zip(times, counts) if abs(t * rate - n) <= QUANTUM]
    if len(good) < QUANTIZED * len(times):
        return None
    hz = sum(n for _, n in good) / sum(t for t, _ in good)
    return hz if abs(hz / rate - 1.0) <= HZ_TOLERANCE else None


def evenness(times, rate, shown):
    """Share of frames that stayed on screen exactly as long as they should
    (0-1), or None without enough frames or where the rate does not divide."""
    if not rate or not shown or rate % shown or len(times) < 20:
        return None
    want = rate // shown
    return sum(1 for n in _refreshes(times, rate) if n == want) / float(len(times))


class ScreenLock(object):
    """Decides when a game's frames are locked to the screen. ``step`` is
    called about once a second."""

    HOLD_RATIO = 0.95        # the game holds its cap
    DROP_RATIO = 0.80        # far below it: an unlocked screen is the better one
    HOLD_S = 6.0
    DROP_S = 8.0
    SETTLE_S = 4.0           # after switching: frames from before must not count
    JUDGE_S = 12.0           # evenness with the lock is judged this long after that
    RETRY_S = 60.0           # switching can cost a short hitch: never flip-flop
    WORSE = 0.08             # less even by this much: the lock does not work for the game

    def __init__(self):
        self.reset()

    def reset(self):
        self.locked = False
        self.gave_up = False
        self.factor = 1.0       # what MangoHud's cap is multiplied with
        self.hz = None
        self.even = None
        self._target = None
        self._since = None      # holding (or dropping) since
        self._changed_at = None
        self._before = None
        self._judged = False

    def _switch(self, on, now):
        self.locked = on
        self._changed_at = now
        self._since = None
        self._judged = False
        if not on:
            self.factor = 1.0

    def fresh(self, now):
        """Seconds of frames that belong to the present setting."""
        if self._changed_at is None:
            return None
        return max(0.0, now - self._changed_at - self.SETTLE_S)

    def step(self, now, allowed, shown, rate, fps, times):
        """`shown` frames a second on a screen at `rate` Hz; `times` are the
        latest frame times (of the present setting). Returns True when the
        lock was switched on or off."""
        if self._target != (shown, rate):
            was = self.locked
            gave_up = self.gave_up
            self.reset()
            self.gave_up = gave_up
            self._target = (shown, rate)
            self._changed_at = now
            if was:
                return True
        self.even = evenness(times, rate, shown)
        if not allowed or not shown or not rate or rate % shown:
            if self.locked:
                self._switch(False, now)
                return True
            return False
        self.hz = true_rate(times, rate) or self.hz
        if fps is None:            # menu, loading, paused: leave it as it is
            self._since = None
            return False
        ratio = fps / float(shown)
        if self.locked:
            if not self._judged and now - self._changed_at >= self.SETTLE_S + self.JUDGE_S:
                if self.even is not None and ratio >= self.HOLD_RATIO:
                    self._judged = True
                    if self._before is not None and self.even < self._before - self.WORSE:
                        self.gave_up = True
                        self._switch(False, now)
                        return True
            if ratio >= self.DROP_RATIO:
                self._since = None
            elif self._since is None:
                self._since = now
            elif now - self._since >= self.DROP_S:
                self._switch(False, now)
                self._retry_at = now + self.RETRY_S
                return True
            return False
        if self.gave_up or now < getattr(self, "_retry_at", 0.0):
            return False
        if ratio < self.HOLD_RATIO or self.hz is None:
            self._since = None
            return False
        if self._since is None:
            self._since = now
        elif now - self._since >= self.HOLD_S:
            self._before = self.even
            self._switch(True, now)
            self.factor = self.hz / rate * MARGIN
            return True
        return False
