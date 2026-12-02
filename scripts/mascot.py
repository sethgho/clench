#!/usr/bin/env python3
"""Draws the clench mascot.

Writes the master drawing (assets/brand/mascot.svg, copied into the Apple
app's asset catalog), the layers the landing page moves
(apps/web/landing/art/mascot) and two simpler drawings for icons
(mascot-small.svg and mascot-tiny.svg). Run it from anywhere:

    python3 scripts/mascot.py

The drawing is a red brain with a face: lobes of different sizes around a
round face, folds that swell and taper, two spiral eyes with pupils and
lids, heavy brows, clenched teeth and one drop of sweat. It is turned a
little to one side and lit from the upper left. Every layer uses the
master's 1024 x 1024 coordinates, except the eye parts, which are drawn
around their own centre so they can be placed and scaled.
"""
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RED, CREAM, INK = "#D02519", "#F8F0E0", "#0B0B0C"
SHADOW, GLINT = "#A81C12", "#E64A3C"

FACE = (512.0, 610.0, 372.0)
# Left to right. The two small lobes at the top leave a dip between the halves.
LOBES = [(176, 456, 122), (236, 320, 152), (366, 228, 130), (434, 204, 100), (590, 204, 100), (658, 228, 130), (788, 320, 152), (848, 456, 122)]
FOLDS = [
    ("M214 362 C250 282 330 344 378 274 C410 228 376 190 414 160", 44),
    ("M512 150 C474 220 556 246 512 330", 50),
    ("M810 362 C774 282 694 344 646 274 C614 228 648 190 610 160", 44),
    ("M296 196 C258 220 246 256 272 292", 34),
    ("M728 196 C766 220 778 256 752 292", 34),
    ("M118 440 C150 404 200 420 214 362", 34),
    ("M906 440 C874 404 824 420 810 362", 34),
]
# The turn: the near (left) side grows, the far side tucks in, and the face slides towards the far side.
NEAR_GROW, FAR_SHRINK = 1.05, 0.93
FEATURE_SHIFT = 22
TILT = -4
# Eye centres and sizes after the turn; an eye part is drawn in a box 248 units wide around (0, 0).
EYE_L = (362, 560, 1.05)
EYE_R = (696, 556, 0.90)
MOUTH = "translate(530 800) rotate(-3) scale(0.6 0.62)"

SPIRAL = "M0.0 0.0 L0.5 0.0 L0.9 0.2 L1.4 0.4 L1.7 0.8 L2.1 1.2 L2.3 1.7 L2.5 2.2 L2.5 2.8 L2.5 3.5 L2.4 4.1 L2.1 4.8 L1.8 5.4 L1.3 6.0 L0.7 6.6 L0.0 7.1 L-0.8 7.5 L-1.7 7.9 L-2.6 8.1 L-3.7 8.2 L-4.7 8.2 L-5.8 8.1 L-7.0 7.7 L-8.1 7.3 L-9.2 6.7 L-10.3 5.9 L-11.3 5.0 L-12.2 4.0 L-13.0 2.8 L-13.7 1.4 L-14.2 0.0 L-14.6 -1.5 L-14.8 -3.2 L-14.9 -4.8 L-14.7 -6.6 L-14.4 -8.3 L-13.8 -10.0 L-13.0 -11.7 L-12.0 -13.4 L-10.9 -15.0 L-9.5 -16.4 L-7.9 -17.7 L-6.1 -18.9 L-4.2 -19.9 L-2.2 -20.7 L-0.0 -21.3 L2.3 -21.7 L4.6 -21.8 L7.0 -21.6 L9.4 -21.2 L11.8 -20.5 L14.2 -19.6 L16.5 -18.3 L18.7 -16.8 L20.7 -15.0 L22.6 -13.0 L24.2 -10.8 L25.7 -8.3 L26.9 -5.7 L27.8 -2.9 L28.4 -0.0 L28.7 3.0 L28.7 6.1 L28.4 9.2 L27.7 12.3 L26.7 15.4 L25.3 18.4 L23.6 21.2 L21.6 23.9 L19.2 26.5 L16.6 28.7 L13.7 30.7 L10.5 32.4 L7.2 33.8 L3.7 34.9 L0.0 35.5 L-3.8 35.8 L-7.6 35.7 L-11.4 35.2 L-15.2 34.2 L-19.0 32.8 L-22.6 31.1 L-26.0 28.9 L-29.2 26.3 L-32.2 23.4 L-34.9 20.1 L-37.2 16.6 L-39.2 12.7 L-40.8 8.7 L-41.9 4.4 L-42.6 0.0 L-42.9 -4.5 L-42.6 -9.1 L-41.9 -13.6 L-40.7 -18.1 L-39.0 -22.5 L-36.8 -26.7 L-34.2 -30.8 L-31.1 -34.5 L-27.6 -38.0 L-23.7 -41.0 L-19.5 -43.7 L-14.9 -46.0 L-10.1 -47.7 L-5.2 -49.0 L-0.0 -49.8 L5.3 -50.0 L10.5 -49.6 L15.8 -48.7 L21.0 -47.2 L26.1 -45.1 L30.9 -42.6 L35.5 -39.4 L39.8 -35.8 L43.7 -31.8 L47.2 -27.2 L50.2 -22.4 L52.7 -17.1 L54.7 -11.6 L56.1 -5.9 L56.9 -0.0 L57.0 6.0 L56.5 12.0 L55.4 18.0 L53.7 23.9 L51.3 29.6 L48.3 35.1 L44.7 40.3 L40.6 45.1 L35.9 49.5 L30.8 53.3 L25.2 56.7 L19.3 59.5 L13.1 61.6 L6.6 63.1 L0.0 64.0 L-6.7 64.1 L-13.5 63.5 L-20.2 62.2 L-26.8 60.2 L-33.2 57.5 L-39.3 54.1 L-45.0 50.0 L-50.4 45.3 L-55.2 40.1 L-59.5 34.4 L-63.2 28.1 L-66.2 21.5 L-68.6 14.6 L-70.2 7.4 L-71.1 0.0 L-71.2 -7.5 L-70.5 -15.0 L-69.0 -22.4 L-66.7 -29.7 L-63.6 -36.7 L-59.8 -43.4"
MOUTH_BACK = "M-362.0 -75.0 L-343.9 -85.2 L-325.8 -94.9 L-307.7 -104.1 L-289.6 -112.8 L-271.5 -120.9 L-253.4 -128.5 L-235.3 -135.6 L-217.2 -142.2 L-199.1 -148.2 L-181.0 -153.8 L-162.9 -158.7 L-144.8 -163.2 L-126.7 -167.1 L-108.6 -170.6 L-90.5 -173.4 L-72.4 -175.8 L-54.3 -177.6 L-36.2 -178.9 L-18.1 -179.7 L0.0 -180.0 L18.1 -179.7 L36.2 -178.9 L54.3 -177.6 L72.4 -175.8 L90.5 -173.4 L108.6 -170.6 L126.7 -167.1 L144.8 -163.2 L162.9 -158.7 L181.0 -153.8 L199.1 -148.2 L217.2 -142.2 L235.3 -135.6 L253.4 -128.6 L271.5 -120.9 L289.6 -112.8 L307.7 -104.1 L325.8 -95.0 L343.9 -85.2 L362.0 -75.0 L362.0 230.0 L343.9 224.2 L325.8 218.6 L307.7 213.4 L289.6 208.4 L271.5 203.8 L253.4 199.4 L235.3 195.3 L217.2 191.6 L199.1 188.2 L181.0 185.0 L162.9 182.2 L144.8 179.6 L126.7 177.3 L108.6 175.4 L90.5 173.8 L72.4 172.4 L54.3 171.3 L36.2 170.6 L18.1 170.2 L0.0 170.0 L-18.1 170.2 L-36.2 170.6 L-54.3 171.3 L-72.4 172.4 L-90.5 173.8 L-108.6 175.4 L-126.7 177.3 L-144.8 179.6 L-162.9 182.2 L-181.0 185.0 L-199.1 188.2 L-217.2 191.6 L-235.3 195.3 L-253.4 199.4 L-271.5 203.8 L-289.6 208.4 L-307.7 213.3 L-325.8 218.6 L-343.9 224.2 L-362.0 230.0 Z"
TEETH_TOP = [
    "M-336.0 -66.5 L-326.2 -71.8 L-316.3 -76.8 L-306.5 -81.7 L-296.7 -86.5 L-286.8 -91.1 L-277.0 -95.5 L-267.2 -99.8 L-257.3 -103.9 L-257.3 16.7 L-267.2 19.9 L-277.0 23.3 L-286.8 26.8 L-296.7 30.4 L-306.5 34.1 L-316.3 38.0 L-326.2 42.0 L-336.0 46.1 Z",
    "M-217.3 -119.2 L-207.5 -122.5 L-197.7 -125.7 L-187.8 -128.7 L-178.0 -131.6 L-168.2 -134.3 L-158.3 -136.9 L-148.5 -139.3 L-138.7 -141.6 L-138.7 -12.9 L-148.5 -11.1 L-158.3 -9.2 L-168.2 -7.2 L-178.0 -5.1 L-187.8 -2.8 L-197.7 -0.4 L-207.5 2.1 L-217.3 4.7 Z",
    "M-98.7 -149.2 L-88.8 -150.7 L-79.0 -152.0 L-69.2 -153.2 L-59.3 -154.2 L-49.5 -155.0 L-39.7 -155.7 L-29.8 -156.3 L-20.0 -156.7 L-20.0 -24.7 L-29.8 -24.4 L-39.7 -24.0 L-49.5 -23.5 L-59.3 -22.8 L-69.2 -22.0 L-79.0 -21.1 L-88.8 -20.0 L-98.7 -18.9 Z",
    "M20.0 -156.7 L29.8 -156.3 L39.7 -155.7 L49.5 -155.0 L59.3 -154.2 L69.2 -153.2 L79.0 -152.0 L88.8 -150.7 L98.7 -149.2 L98.7 -18.9 L88.8 -20.0 L79.0 -21.1 L69.2 -22.0 L59.3 -22.8 L49.5 -23.5 L39.7 -24.0 L29.8 -24.4 L20.0 -24.7 Z",
    "M138.7 -141.6 L148.5 -139.3 L158.3 -136.9 L168.2 -134.3 L178.0 -131.6 L187.8 -128.7 L197.7 -125.7 L207.5 -122.5 L217.3 -119.2 L217.3 4.7 L207.5 2.1 L197.7 -0.4 L187.8 -2.8 L178.0 -5.1 L168.2 -7.2 L158.3 -9.2 L148.5 -11.1 L138.7 -12.9 Z",
    "M257.3 -103.9 L267.2 -99.8 L277.0 -95.5 L286.8 -91.1 L296.7 -86.5 L306.5 -81.7 L316.3 -76.8 L326.2 -71.8 L336.0 -66.5 L336.0 46.1 L326.2 42.0 L316.3 38.0 L306.5 34.1 L296.7 30.4 L286.8 26.8 L277.0 23.3 L267.2 19.9 L257.3 16.7 Z",
]
TEETH_BOTTOM = [
    "M-336.0 86.1 L-326.2 82.0 L-316.3 78.0 L-306.5 74.1 L-296.7 70.4 L-286.8 66.8 L-277.0 63.3 L-267.2 59.9 L-257.3 56.7 L-257.3 177.3 L-267.2 179.7 L-277.0 182.1 L-286.8 184.7 L-296.7 187.3 L-306.5 190.0 L-316.3 192.8 L-326.2 195.7 L-336.0 198.7 Z",
    "M-217.3 44.7 L-207.5 42.1 L-197.7 39.6 L-187.8 37.2 L-178.0 34.9 L-168.2 32.8 L-158.3 30.8 L-148.5 28.9 L-138.7 27.1 L-138.7 155.8 L-148.5 157.1 L-158.3 158.5 L-168.2 159.9 L-178.0 161.5 L-187.8 163.2 L-197.7 164.9 L-207.5 166.7 L-217.3 168.6 Z",
    "M-98.7 21.1 L-88.8 20.0 L-79.0 18.9 L-69.2 18.0 L-59.3 17.2 L-49.5 16.5 L-39.7 16.0 L-29.8 15.6 L-20.0 15.3 L-20.0 147.2 L-29.8 147.4 L-39.7 147.7 L-49.5 148.1 L-59.3 148.6 L-69.2 149.2 L-79.0 149.9 L-88.8 150.6 L-98.7 151.5 Z",
    "M20.0 15.3 L29.8 15.6 L39.7 16.0 L49.5 16.5 L59.3 17.2 L69.2 18.0 L79.0 18.9 L88.8 20.0 L98.7 21.1 L98.7 151.5 L88.8 150.6 L79.0 149.9 L69.2 149.2 L59.3 148.6 L49.5 148.1 L39.7 147.7 L29.8 147.4 L20.0 147.2 Z",
    "M138.7 27.1 L148.5 28.9 L158.3 30.8 L168.2 32.8 L178.0 34.9 L187.8 37.2 L197.7 39.6 L207.5 42.1 L217.3 44.7 L217.3 168.6 L207.5 166.7 L197.7 164.9 L187.8 163.2 L178.0 161.5 L168.2 159.9 L158.3 158.5 L148.5 157.1 L138.7 155.8 Z",
    "M257.3 56.7 L267.2 59.9 L277.0 63.3 L286.8 66.8 L296.7 70.4 L306.5 74.1 L316.3 78.0 L326.2 82.0 L336.0 86.1 L336.0 198.7 L326.2 195.7 L316.3 192.8 L306.5 190.0 L296.7 187.3 L286.8 184.7 L277.0 182.1 L267.2 179.7 L257.3 177.3 Z",
]
DROP = "M812 181 C812 181 848 230 848 250 A36 36 0 1 1 776 250 C776 230 812 181 812 181 Z"
PUFF = "M34 96 A30 30 0 0 1 40 38 A36 36 0 0 1 108 30 A30 30 0 0 1 150 70 A26 26 0 0 1 140 110 Q86 122 34 96 Z"


def circle(c, grow=0, fill=RED):
    return f'<circle cx="{c[0]:.1f}" cy="{c[1]:.1f}" r="{c[2] + grow:.1f}" fill="{fill}"/>'


def cubic_points(d, per=22):
    """Points along a path made of one move and cubic curves."""
    nums = [float(n) for n in re.findall(r"-?\d+\.?\d*", d)]
    p0 = (nums[0], nums[1])
    pts = [p0]
    for i in range(2, len(nums) - 5, 6):
        c1, c2, p3 = (nums[i], nums[i + 1]), (nums[i + 2], nums[i + 3]), (nums[i + 4], nums[i + 5])
        for k in range(1, per + 1):
            t = k / per
            u = 1 - t
            pts.append((u**3 * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t**3 * p3[0],
                        u**3 * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t**3 * p3[1]))
        p0 = p3
    return pts


def taper(d, widest, thinnest=9, fill=CREAM, peak=0.42):
    """A stroke that swells and thins along its length, as a filled shape. It is widest at `peak` of the way along."""
    pts = cubic_points(d)
    n = len(pts)
    left, right = [], []
    for i, (x, y) in enumerate(pts):
        ax, ay = pts[max(i - 1, 0)]
        bx, by = pts[min(i + 1, n - 1)]
        dx, dy = bx - ax, by - ay
        m = math.hypot(dx, dy) or 1
        t = i / (n - 1)
        swell = math.sin(math.pi * (t ** (math.log(0.5) / math.log(peak)))) ** 0.8
        w = (thinnest + (widest - thinnest) * swell) / 2
        left.append((x - dy / m * w, y + dx / m * w))
        right.append((x + dy / m * w, y - dx / m * w))
    outline = " L".join(f"{x:.1f} {y:.1f}" for x, y in left + right[::-1])
    ends = "".join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{thinnest / 2}" fill="{fill}"/>' for x, y in (pts[0], pts[-1]))
    return f'<path d="M{outline} Z" fill="{fill}"/>{ends}'


def wedge(x1, y1, r1, x2, y2, r2, fill=INK):
    """A bar that is heavier at one end: two circles and the shape between them."""
    dx, dy = x2 - x1, y2 - y1
    m = math.hypot(dx, dy)
    nx, ny = -dy / m, dx / m
    return (f'<path d="M{x1 + nx * r1:.1f} {y1 + ny * r1:.1f} L{x2 + nx * r2:.1f} {y2 + ny * r2:.1f} L{x2 - nx * r2:.1f} {y2 - ny * r2:.1f} L{x1 - nx * r1:.1f} {y1 - ny * r1:.1f} Z" fill="{fill}"/>'
            f'<circle cx="{x1}" cy="{y1}" r="{r1:.1f}" fill="{fill}"/><circle cx="{x2}" cy="{y2}" r="{r2:.1f}" fill="{fill}"/>')


def crescent(c, towards_light, fill=SHADOW):
    """The part of circle `c` left uncovered by a copy moved towards the light: its shadow side."""
    cx, cy, r = c
    sx, sy = towards_light
    d = math.hypot(sx, sy)
    away = math.atan2(-sy, -sx)
    outer = math.pi - math.acos(d / (2 * r))
    inner = math.acos(d / (2 * r))
    pts = [(cx + r * math.cos(away + outer * (k / 24 - 1)), cy + r * math.sin(away + outer * (k / 24 - 1))) for k in range(49)]
    pts += [(cx + sx + r * math.cos(away + inner * (1 - k / 24)), cy + sy + r * math.sin(away + inner * (1 - k / 24))) for k in range(49)]
    return '<path d="M' + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + f' Z" fill="{fill}"/>'


def lid(r, from_angle, to_angle):
    """The top slice of an eye between two angles, in degrees counter-clockwise from the right."""
    def at(a):
        return r * math.cos(math.radians(a)), -r * math.sin(math.radians(a))
    (x1, y1), (x2, y2) = at(from_angle), at(to_angle)
    return f'<path d="M{x1:.1f} {y1:.1f} A{r} {r} 0 0 1 {x2:.1f} {y2:.1f} Z" fill="{INK}"/>'


def layers():
    """Every layer by name, back to front."""
    lobes = []
    for x, y, r in LOBES:
        near = x < 512
        lobes.append((x + (-4 if near else -14), y, r * (NEAR_GROW if near else FAR_SHRINK)))
    brain = "".join(circle(c, 30, CREAM) for c in lobes) + "".join(circle(c) for c in lobes)
    brain += "".join(crescent(c, (-20, -24)) for c in lobes[-3:])
    for x, y, r in lobes[:5]:
        gx, gy = x - 0.36 * r, y - 0.44 * r
        brain += f'<ellipse cx="{gx:.1f}" cy="{gy:.1f}" rx="{0.27 * r:.1f}" ry="{0.13 * r:.1f}" transform="rotate(-36 {gx:.1f} {gy:.1f})" fill="{GLINT}"/>'
    # One light, upper left: a core shadow on the far cheek and the brain's own shadow on the brow.
    face = circle(FACE) + crescent(FACE, (-58, -70)) + "".join(crescent((x + 12, y + 30, r), (-12, -30)) for x, y, r in lobes[1:-1])
    folds = '<g transform="translate(-8 0)">' + "".join(taper(d, w) for d, w in FOLDS) + "</g>"
    s = FEATURE_SHIFT
    teeth = lambda ds: "".join(f'<path d="{d}" fill="{CREAM}"/>' for d in ds)
    return {
        "outline": circle(FACE, 30, CREAM),
        "brain": brain,
        "face": face,
        "folds": folds,
        "eye": f'<circle cx="0" cy="0" r="112" fill="{CREAM}" stroke="{INK}" stroke-width="19"/>',
        "spiral": f'<path d="{SPIRAL}" fill="none" stroke="{INK}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>',
        # A pupil gives the eye a direction, a catchlight makes it wet, a lid gives it a mood.
        "pupil-l": f'<circle cx="16" cy="12" r="33" fill="{INK}"/><circle cx="4" cy="-2" r="11" fill="{CREAM}"/>',
        "pupil-r": f'<circle cx="-16" cy="12" r="33" fill="{INK}"/><circle cx="-28" cy="-2" r="11" fill="{CREAM}"/>',
        "lid-l": lid(122, 158, 18),
        "lid-r": lid(122, 162, 22),
        "brow-l": wedge(214 + s, 396, 26, 446 + s, 484, 42),
        "brow-r": wedge(810 + s - 16, 386, 23.4, 578 + s, 478, 38.64),
        "mouth": f'<g transform="{MOUTH}"><path d="{MOUTH_BACK}" fill="{INK}"/></g>',
        "teeth-top": f'<g transform="{MOUTH}">{teeth(TEETH_TOP)}</g>',
        "teeth-bottom": f'<g transform="{MOUTH}">{teeth(TEETH_BOTTOM)}</g>',
        "drop": f'<path d="{DROP}" fill="{CREAM}" stroke="{INK}" stroke-width="15" stroke-linejoin="round"/>',
        "puff": f'<path d="{PUFF}" fill="{CREAM}" stroke="{INK}" stroke-width="13" stroke-linejoin="round"/>',
    }


def small_teeth(columns=3, gap=84, inset=30):
    """Both rows of teeth for the small drawing: fewer and further apart, inside the same mouth."""
    top = lambda x: -180 + 105 * (x / 362) ** 2
    bottom = lambda x: 170 + 60 * (x / 362) ** 2
    middle = lambda x: -4.9 + 71 * (x / 336) ** 2
    width = (672 - gap * (columns - 1)) / columns
    out = ""
    for i in range(columns):
        xs = [-336 + i * (width + gap) + width * k / 8 for k in range(9)]
        for upper, lower in ((lambda x: top(x) + inset, lambda x: middle(x) - gap / 2), (lambda x: middle(x) + gap / 2, lambda x: bottom(x) - inset)):
            pts = [(x, upper(x)) for x in xs] + [(x, lower(x)) for x in reversed(xs)]
            out += '<path d="M' + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + f' Z" fill="{CREAM}"/>'
    return out


def square_around(circles, pivot=(512, 640)):
    """The view box of the smallest square that holds `circles` once the drawing is tilted about `pivot`."""
    a = math.radians(TILT)
    xs, ys = [], []
    for x, y, r in circles:
        dx, dy = x - pivot[0], y - pivot[1]
        cx, cy = pivot[0] + dx * math.cos(a) - dy * math.sin(a), pivot[1] + dx * math.sin(a) + dy * math.cos(a)
        xs += [cx - r, cx + r]
        ys += [cy - r, cy + r]
    side = max(max(xs) - min(xs), max(ys) - min(ys))
    return f"{(min(xs) + max(xs) - side) / 2:.1f} {(min(ys) + max(ys) - side) / 2:.1f} {side:.1f} {side:.1f}"


def small(p):
    """The mascot for 48 px and below: flat colour, three folds, plain pupils, three teeth across and heavier lines."""
    lobes = []
    for x, y, r in LOBES:
        near = x < 512
        lobes.append((x + (-4 if near else -14), y, r * (NEAR_GROW if near else FAR_SHRINK)))
    head = lobes + [FACE]
    body = "".join(circle(c, 46, CREAM) for c in head) + "".join(circle(c) for c in head)
    body += '<g transform="translate(-8 0)">' + "".join(taper(d, 66, 22) for d, _ in FOLDS[:3]) + "</g>"
    for side, (x, y, k) in (("l", EYE_L), ("r", EYE_R)):
        look = 16 if side == "l" else -16
        body += (f'<g transform="translate({x} {y}) scale({k * 1.18})"><circle cx="0" cy="0" r="108" fill="{CREAM}" stroke="{INK}" stroke-width="38"/>'
                 f'<circle cx="{look}" cy="14" r="46" fill="{INK}"/>{p["lid-" + side]}</g>')
    s = FEATURE_SHIFT
    body += wedge(214 + s, 396, 34, 446 + s, 484, 54) + wedge(810 + s - 16, 386, 31, 578 + s, 478, 50)
    body += f'<g transform="translate(530 806) rotate(-3) scale(0.68 0.7)"><path d="{MOUTH_BACK}" fill="{INK}"/>{small_teeth()}</g>'
    return svg(f'<g transform="rotate({TILT} 512 640)">{body}</g>', square_around([(x, y, r + 46) for x, y, r in head]))


def tiny():
    """The mascot at 16 px, drawn on the pixel grid: the head's outline, two folds, brows, eyes and one row of three teeth."""
    k = 15.6 / 916
    ox, oy = 8 - 512 * k, 0.5 - 104 * k
    rects = lambda fill, *boxes: "".join(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}"/>' for x, y, w, h in boxes)
    body = "".join(f'<circle cx="{ox + x * k:.2f}" cy="{oy + y * k:.2f}" r="{r * k:.2f}" fill="{RED}"/>' for x, y, r in LOBES + [FACE])
    body += rects(CREAM, (5, 1, 1, 3), (10, 1, 1, 3))
    body += f'<rect x="4" y="7" width="3" height="3" rx="1" fill="{CREAM}"/><rect x="9" y="7" width="3" height="3" rx="1" fill="{CREAM}"/>'
    body += rects(INK, (6, 8, 1, 1), (9, 8, 1, 1), (2, 5, 3, 1), (4, 6, 3, 1), (11, 5, 3, 1), (9, 6, 3, 1), (4, 11, 8, 3))
    body += rects(CREAM, (4, 12, 2, 2), (7, 12, 2, 2), (10, 12, 2, 2))
    return svg(body, "0 0 16 16")


def svg(body, box="0 0 1024 1024"):
    w, h = box.split()[2:]
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" width="{w}" height="{h}">{body}</svg>\n'


# The view box of each layer that is not drawn in the master's coordinates.
BOXES = {"eye": "-124 -124 248 248", "pupil-l": "-124 -124 248 248", "pupil-r": "-124 -124 248 248", "lid-l": "-124 -124 248 248",
         "lid-r": "-124 -124 248 248", "spiral": "-100 -100 200 200", "drop": "764 170 96 130", "puff": "0 0 180 130"}


def master(p):
    def eye(side, at):
        x, y, k = at
        flip = -1 if side == "r" else 1
        return (f'<g transform="translate({x} {y}) scale({k})">{p["eye"]}<g transform="scale({flip} 1)">{p["spiral"]}</g>'
                f'{p["pupil-" + side]}{p["lid-" + side]}</g>')
    body = (p["outline"] + p["brain"] + p["face"] + p["folds"] + eye("l", EYE_L) + eye("r", EYE_R) + p["brow-l"] + p["brow-r"]
            + p["mouth"] + p["teeth-top"] + p["teeth-bottom"] + p["drop"])
    return svg(f'<g transform="rotate({TILT} 512 640)">{body}</g>')


def main():
    p = layers()
    whole = master(p)
    (ROOT / "assets/brand/mascot.svg").write_text(whole)
    (ROOT / "apps/apple/Clench/Assets.xcassets/Mascot.imageset/mascot.svg").write_text(whole)
    (ROOT / "assets/brand/mascot-small.svg").write_text(small(p))
    (ROOT / "assets/brand/mascot-tiny.svg").write_text(tiny())
    art = ROOT / "apps/web/landing/art/mascot"
    art.mkdir(parents=True, exist_ok=True)
    for name, body in p.items():
        (art / f"{name}.svg").write_text(svg(body, BOXES.get(name, "0 0 1024 1024")))
    print(f"wrote the master, the Apple asset, the two icon drawings and {len(p)} layers")


if __name__ == "__main__":
    main()
