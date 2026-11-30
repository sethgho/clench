# Brand masters

Vector sources for the icon and mascot. The PNGs in the app icon set, the web
reader's `public/icons` and the extension's `public/icons` are rendered from
these.

| File | Use |
|---|---|
| `icon.svg` | The icon: clenched teeth, one red pivot tooth, the reader's guide marks |
| `icon-dark.svg` | iOS dark appearance, on a transparent ground |
| `icon-tinted.svg` | iOS tinted appearance, grayscale |
| `icon-small.svg` | Simplified drawing for 48 px and below (four teeth, no guide marks) |
| `icon-maskable.svg` | The icon inside the maskable safe zone, for the web manifest |
| `mascot.svg` | The mascot head with effort lines, for the README and marketing |

The landing page (`apps/web/landing/art`) uses the mascot cut into layers
so its parts can move: `head.svg`, `eye.svg`, `effort.svg` (the effort
lines) and `teeth.svg`, plus `icon.svg`, the icon on its dark ground.
Redraw those when `mascot.svg` or `icon-dark.svg` changes.

Colours: red `#D02519`, dark-ground red `#FF5442`, cream `#F8F0E0`, ink `#0B0B0C`.
