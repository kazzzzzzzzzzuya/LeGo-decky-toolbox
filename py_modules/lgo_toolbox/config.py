"""Settings schema of the hardware modules (everything except the gyro,
which keeps its own file)."""

import copy
import json
import os

from . import controller, fan

POWER_PROFILE_DEFAULT = {
    "mode": "custom",      # "custom" or one of the device's power modes
    "tdp": 15,
    "auto": False,         # lowest TDP that holds target_fps
    "target_fps": 60,
    "min_tdp": 8,
}
SETTINGS_VERSION = 3
# Controller InputPlumber presents to Steam. "xbox" is InputPlumber's own
# choice (no gyro in Steam); the default here is the Steam Deck controller.
STEAM_CONTROLLERS = ("deck-uhid", "xbox", "ds5-edge", "ds5")
DEFAULT_STEAM_CONTROLLER = "deck-uhid"
SWAP_LAYOUTS = ("lview_steam_menu", "steam_view", "steam_menu", "lmenu_steam_view")   # first: the default
FG_AUTO = 0
FG_MULTIPLIERS = (FG_AUTO, 1, 2, 3, 4)
PLAYTIME_FLOORS = (30, 36, 40, 45, 48, 60)
TARGET_FPS_CHOICES = (30, 40, 45, 48, 50, 60, 72, 90, 120, 144)
TDP_ABS_MIN = 4
TDP_ABS_MAX = 40


def defaults():
    return {
        "version": SETTINGS_VERSION,
        "lighting": {
            "sticks": {
                "managed": False,
                "on": True,
                "mode": "solid",
                "color": [0, 140, 255],
                "brightness": 0.8,
                "speed": 0.5,
            },
            "power_led": {"managed": False, "on": True, "off_in_sleep": False},
        },
        "battery": {"charge_limit": None},
        "fan": {
            "enabled": False,
            "per_game": False,
            "per_power": False,
            # "default", "default:ac", "<appid>", "<appid>:ac" -> profile
            "profiles": {"default": fan_profile_default()},
        },
        "power": {
            "enabled": False,
            "per_game": False,
            "cpu_boost": None,
            "profiles": {"default": dict(POWER_PROFILE_DEFAULT)},
            # Auto TDP's last stable watts per game: {"<appid>" or "<appid>:ac":
            # {"tdp", "target"}} - where the next session starts.
            "learned": {},
        },
        # Smooth mode per game: {appid: {"fps", "fg", "name", "prefix", "added_command"}}
        # "fps" is the game's own cap; "fg" the frame-generation multiplier
        # (0 = follow lsfg-vk's settings, 1 = none, 2-4 = fixed), so the
        # screen shows fps * multiplier.
        # lock: capped games are locked to the screen's refreshes (pacing.py)
        "smooth": {"games": {}, "lock": True},
        # Battery playtime per game: {appid: {"hours", "floor", "allow_fg",
        # "name", "played_s", "last_pct"}}; "learned": what each game draws
        # per power limit, {appid: {tdp: [watts, fps_ok]}}.
        "playtime": {"games": {}, "learned": {}},
        "controls": {
            "swap_menu": False,
            "swap_layout": SWAP_LAYOUTS[0],
            "steam_controller": DEFAULT_STEAM_CONTROLLER,
            # Per game: {appid: {"type": ..., "name": ...}}
            "steam_controller_games": {},
            "remap_managed": False,
            "remap": {name: "none" for name in controller.REMAP_BUTTONS},
            "touchpad": None,
        },
    }


def fan_profile_default():
    return {"full_speed": False, "curve": list(fan.DEFAULT_CURVE), "name": ""}


def _fan_key_ok(key):
    if not isinstance(key, str):
        return False
    base, _, suffix = key.partition(":")
    if suffix not in ("", "ac"):
        return False
    return base == "default" or (base.isdigit() and len(base) <= 12)


def sanitize_fan_profile(src, base):
    out = dict(base)
    if not isinstance(src, dict):
        return out
    out["full_speed"] = _flag(src.get("full_speed"), out["full_speed"])
    try:
        out["curve"] = list(fan.sanitize_curve(src.get("curve")))
    except ValueError:
        out["curve"] = list(out["curve"])
    name = src.get("name")
    out["name"] = name[:120] if isinstance(name, str) else out.get("name", "")
    return out


def _flag(value, fallback):
    return value if isinstance(value, bool) else fallback


def _opt_flag(value, fallback):
    return value if value is None or isinstance(value, bool) else fallback


def _num(value, fallback, lo, hi):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return fallback
    return max(lo, min(hi, value))


def sanitize_profile(src, base=None):
    out = dict(base or POWER_PROFILE_DEFAULT)
    if not isinstance(src, dict):
        return out
    mode = src.get("mode")
    if isinstance(mode, str) and 0 < len(mode) <= 32 and mode.replace("-", "").replace("_", "").isalnum():
        out["mode"] = mode
    out["tdp"] = int(round(_num(src.get("tdp"), out["tdp"], TDP_ABS_MIN, TDP_ABS_MAX)))
    out["min_tdp"] = int(round(_num(src.get("min_tdp"), out["min_tdp"], TDP_ABS_MIN, TDP_ABS_MAX)))
    out["auto"] = _flag(src.get("auto"), out["auto"])
    out["target_fps"] = int(round(_num(src.get("target_fps"), out["target_fps"], 15, 240)))
    return out


def sanitize(data):
    out = defaults()
    if not isinstance(data, dict):
        return out
    version = data.get("version")
    old = not isinstance(version, int) or isinstance(version, bool) or version < 2
    before_v3 = old or version < 3

    light = data.get("lighting")
    if isinstance(light, dict):
        s, d = light.get("sticks"), out["lighting"]["sticks"]
        if isinstance(s, dict):
            d["managed"] = _flag(s.get("managed"), d["managed"])
            d["on"] = _flag(s.get("on"), d["on"])
            if s.get("mode") in controller.RGB_MODES:
                d["mode"] = s["mode"]
            color = s.get("color")
            if (isinstance(color, (list, tuple)) and len(color) == 3
                    and all(isinstance(c, (int, float)) and not isinstance(c, bool)
                            for c in color)):
                d["color"] = [int(max(0, min(255, c))) for c in color]
            d["brightness"] = round(float(_num(s.get("brightness"), d["brightness"], 0.0, 1.0)), 3)
            d["speed"] = round(float(_num(s.get("speed"), d["speed"], 0.0, 1.0)), 3)
        p, d = light.get("power_led"), out["lighting"]["power_led"]
        if isinstance(p, dict):
            for key in ("managed", "on", "off_in_sleep"):
                d[key] = _flag(p.get(key), d[key])

    batt = data.get("battery")
    if isinstance(batt, dict):
        out["battery"]["charge_limit"] = _opt_flag(batt.get("charge_limit"), None)

    f = data.get("fan")
    if isinstance(f, dict):
        d = out["fan"]
        d["enabled"] = _flag(f.get("enabled"), False)
        d["per_game"] = _flag(f.get("per_game"), False)
        d["per_power"] = _flag(f.get("per_power"), False)
        profiles = f.get("profiles") if isinstance(f.get("profiles"), dict) else {}
        default = sanitize_fan_profile(profiles.get("default"), fan_profile_default())
        # Version 2.3 and older kept one curve at the top level; a patch may
        # also still address the default profile that way.
        legacy = {k: f[k] for k in ("full_speed", "curve") if k in f}
        if legacy:
            default = sanitize_fan_profile(dict(default, **legacy), default)
        default["name"] = ""
        d["profiles"] = {"default": default}
        keys = [k for k in list(profiles)[:1000] if k != "default" and _fan_key_ok(k)]
        # Plain keys first, so a ":ac" profile can start from its game's one.
        for key in sorted(keys, key=lambda k: (k.endswith(":ac"), k)):
            base = key.partition(":")[0]
            if key.endswith(":ac"):
                parent = d["profiles"].get(base) or d["profiles"].get("default:ac") or default
            else:
                parent = default
            d["profiles"][key] = sanitize_fan_profile(profiles[key], parent)

    p = data.get("power")
    if isinstance(p, dict):
        d = out["power"]
        d["enabled"] = _flag(p.get("enabled"), False)
        d["per_game"] = _flag(p.get("per_game"), False)
        d["cpu_boost"] = _opt_flag(p.get("cpu_boost"), None)
        profiles = p.get("profiles")
        if isinstance(profiles, dict):
            d["profiles"]["default"] = sanitize_profile(profiles.get("default"))
            for key, value in list(profiles.items())[:500]:
                if key != "default" and isinstance(key, str) and key.isdigit() and len(key) <= 12:
                    d["profiles"][key] = sanitize_profile(value, d["profiles"]["default"])

        learned = p.get("learned")
        if isinstance(learned, dict):
            for key, v in list(learned.items())[:1000]:
                if not (_fan_key_ok(key) and key.partition(":")[0] != "default"
                        and isinstance(v, dict)):
                    continue
                tdp, target = v.get("tdp"), v.get("target")
                if any(isinstance(x, bool) or not isinstance(x, int) for x in (tdp, target)):
                    continue
                if TDP_ABS_MIN <= tdp <= TDP_ABS_MAX and 15 <= target <= 1000:
                    d["learned"][key] = {"tdp": tdp, "target": target}

    sm = data.get("smooth")
    if isinstance(sm, dict):
        out["smooth"]["lock"] = _flag(sm.get("lock"), True)
    if isinstance(sm, dict) and isinstance(sm.get("games"), dict):
        for key, v in list(sm["games"].items())[:500]:
            if not (isinstance(key, str) and key.isdigit() and len(key) <= 12 and isinstance(v, dict)):
                continue
            fps = v.get("fps")
            prefix = v.get("prefix")
            if isinstance(fps, bool) or not isinstance(fps, int) or not 15 <= fps <= 240:
                continue
            if not isinstance(prefix, str) or not prefix or len(prefix) > 200:
                continue
            name = v.get("name")
            fg = v.get("fg")
            if before_v3 and fg == 1:
                fg = FG_AUTO   # 2.6.0 stored 1 by default; following lsfg-vk is the new default
            out["smooth"]["games"][key] = {
                "fps": fps, "prefix": prefix,
                "fg": fg if fg in FG_MULTIPLIERS and not isinstance(fg, bool) else FG_AUTO,
                "added_command": _flag(v.get("added_command"), False),
                # Decky-Framegen (OptiScaler) is set up for the game: its
                # generated frames pass MangoHud's limiter.
                "fgmod": _flag(v.get("fgmod"), False),
                "name": name[:120] if isinstance(name, str) else "",
            }

    pt = data.get("playtime")
    if isinstance(pt, dict):
        games = pt.get("games")
        for key, v in (list(games.items())[:200] if isinstance(games, dict) else []):
            if not (isinstance(key, str) and key.isdigit() and len(key) <= 12 and isinstance(v, dict)):
                continue
            hours, floor, played = v.get("hours"), v.get("floor"), v.get("played_s", 0.0)
            if isinstance(hours, bool) or not isinstance(hours, (int, float)) or not 0.5 <= hours <= 24:
                continue
            if floor not in PLAYTIME_FLOORS or isinstance(floor, bool):
                floor = PLAYTIME_FLOORS[0]
            if isinstance(played, bool) or not isinstance(played, (int, float)) or not 0 <= played <= 7 * 86400:
                played = 0.0
            last = v.get("last_pct")
            name = v.get("name")
            out["playtime"]["games"][key] = {
                "hours": float(hours), "floor": floor, "allow_fg": _flag(v.get("allow_fg"), True),
                "name": name[:120] if isinstance(name, str) else "",
                "played_s": float(played),
                "last_pct": last if isinstance(last, int) and not isinstance(last, bool) and 0 <= last <= 100 else None,
            }
        learned = pt.get("learned")
        for key, v in (list(learned.items())[:500] if isinstance(learned, dict) else []):
            if isinstance(key, str) and key.isdigit() and len(key) <= 12 and isinstance(v, dict):
                from .playtime import Model
                bins = Model(dict(list(v.items())[:64])).to_json()
                if bins:
                    out["playtime"]["learned"][key] = bins

    c = data.get("controls")
    if isinstance(c, dict):
        d = out["controls"]
        d["swap_menu"] = _flag(c.get("swap_menu"), False)
        if c.get("swap_layout") in SWAP_LAYOUTS:
            d["swap_layout"] = c["swap_layout"]
        elif "swap_menu" in c and "swap_layout" not in c:
            # Saved before there was a choice: the swap then was Steam <-> Menu, QAM <-> View. Kept.
            d["swap_layout"] = "steam_menu"
        steam = c.get("steam_controller")
        if steam == "default":
            # Version 1 called the Xbox pad "default" and used it unless the
            # user picked another type. Version 2 defaults to the Steam Deck
            # controller, so an untouched old setting moves to that.
            steam = DEFAULT_STEAM_CONTROLLER if old else "xbox"
        if steam in STEAM_CONTROLLERS:
            d["steam_controller"] = steam
        games = c.get("steam_controller_games")
        if isinstance(games, dict):
            for key, value in list(games.items())[:500]:
                if not (isinstance(key, str) and key.isdigit() and len(key) <= 12):
                    continue
                if not isinstance(value, dict) or value.get("type") not in STEAM_CONTROLLERS:
                    continue
                name = value.get("name")
                d["steam_controller_games"][key] = {
                    "type": value["type"],
                    "name": name[:120] if isinstance(name, str) else "",
                }
        d["remap_managed"] = _flag(c.get("remap_managed"), False)
        d["touchpad"] = _opt_flag(c.get("touchpad"), None)
        remap = c.get("remap")
        if isinstance(remap, dict):
            for name in controller.REMAP_BUTTONS:
                if remap.get(name) in controller.REMAP_ACTIONS:
                    d["remap"][name] = remap[name]
    return out


def merge(current, patch):
    def _merge(a, b):
        res = dict(a)
        for k, v in b.items():
            if isinstance(v, dict) and isinstance(res.get(k), dict):
                res[k] = _merge(res[k], v)
            else:
                res[k] = v
        return res

    if not isinstance(patch, dict):
        return sanitize(current)
    return sanitize(_merge(copy.deepcopy(current), patch))


def load(path):
    try:
        with open(path, "r") as f:
            return sanitize(json.load(f))
    except (OSError, IOError, ValueError):
        return defaults()


def save(path, data):
    try:
        folder = os.path.dirname(path)
        if folder and not os.path.isdir(folder):
            os.makedirs(folder)
        tmp = path + ".tmp"
        with open(tmp, "w") as f:
            json.dump(data, f, indent=2, sort_keys=True)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
        return True
    except (OSError, IOError):
        return False
