# Brand masters

Vector sources for the icon and mascot. The PNGs in the app icon set, the web
reader's `public/icons` and the extension's `public/icons` are rendered from
these.

The apps and the installed web reader use the icon. Browser tabs and the
Chrome extension use the mascot's face, which reads better at toolbar size.

| File | Use |
|---|---|
| `icon.svg` | The icon: clenched teeth, one red pivot tooth, the reader's guide marks |
| `icon-dark.svg` | iOS dark appearance, on a transparent ground |
| `icon-tinted.svg` | iOS tinted appearance, grayscale |
| `icon-small.svg` | Simplified drawing for 48 px and below (four teeth, no guide marks) |
| `icon-maskable.svg` | The icon inside the maskable safe zone, for the web manifest |
| `mascot.svg` | The mascot: a brain with a face, turned a little and lit from the upper left. Written by `scripts/mascot.py`; do not edit it by hand |
| `mascot-small.svg` | The mascot for 32 and 48 px: flat colour, three folds, plain pupils, three teeth across. Written by `scripts/mascot.py` |
| `mascot-tiny.svg` | The mascot for 16 px, drawn on the pixel grid. Written by `scripts/mascot.py` |

`python3 scripts/mascot.py` draws the mascot and writes three things: the
master here, the copy in the Apple app's asset catalog, and the layers the
landing page moves (`apps/web/landing/art/mascot`: head, folds, eye parts,
brows, mouth, teeth, sweat and steam, each its own file). Change the mascot
in the script, run it, and render `assets/logo.png`, `assets/logo-768.png`
and the web reader's `icons/logo-480.png` again from the master, centred on
black.

`apps/web/landing/art` also holds `teeth.svg`, cut from the icon, and
`icon.svg`, the icon on its dark ground.

`bun run icons` draws the mascot and renders its face for tabs
(`apps/web/public/icons/face-*.png`) and for the extension
(`apps/extension/public/icons`): the tiny drawing at 16 px, the small one at
32 and 48 px. The extension's 128 px icon is the full mascot at 96 px with
16 px of clear space on every side, which is how the Chrome Web Store asks
for it.

The promotional pictures (the store's promo tiles and the site's link
preview, `apps/web/public/og.png`) share one poster, the mascot beside a
few words on ink, in `apps/web/poster/poster.ts`.

Colours: red `#D02519`, dark-ground red `#FF5442`, cream `#F8F0E0`, ink `#0B0B0C`.
