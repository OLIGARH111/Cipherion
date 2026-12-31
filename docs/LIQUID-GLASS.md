# Liquid Glass

Cipherion uses one reusable Liquid Glass layer for navigation and controls
that float above content. Chat rows, message bubbles and settings lists stay
on ordinary materials so text remains readable.

The look follows Apple's Liquid Glass guidance: glass belongs to the
controls and navigation layer, uses a regular variant where text sits on
top, and yields to reduced transparency, reduced motion and a lightweight
mode.

## What is glass

- Floating tab bar and the moving capsule of the active tab
- Search, new chat, call, send and AI buttons
- Chat header and composer islands
- Context menus, popovers and sheets
- Switch and slider knobs while they move

## Optics

The vendored millkivey/liquid-glass 1.4.1 module draws the glass. The centre
stays nearly clear. A rim about 10–15% of the control thickness bends the
background with Snell's law, with a thin highlight and a slight colour split.
The tab indicator is a liquid drop: it stretches toward the next tab, can be
dragged, and springs into place. The library is served from this origin and
loaded only in the full tier. MIT and Apache 2.0 notices are in
`public/liquid-glass-license.txt`.

Chromium bends the live page. WebKit and Firefox can parse a URL in
backdrop-filter without applying that displacement to the live page.
The vendor and the app both restrict that path to Chromium. In copy mode
`sourceOf` returns null even when an ancestor sets `data-glass-source`.
The bar uses the bowl displacement map. The loupe uses a separate ring map.
Both use a clipped CSS wallpaper as input on WebKit and Firefox. Its size
and offset come from the background box. Inverse scaling compensates for
the spring so the image follows the lens centre without stretching twice.
The chat title and composer use the centred cover image of the conversation.
Without wallpaper these engines show frost, tint and highlights. Scrolling
DOM pixels can show through the tint but are not displaced on those engines.

The loupe keeps 35% optical strength at rest. The spring still settles at
zero lift and stops requesting frames. While pressed, a proximity weight
scales the original icon and label up to 1.135× without changing hit targets.
The copy path omits chromatic separation to limit software rendering cost.
Only the persistent drop can advance by up to 180 ms on a delayed frame.

## What differs on iPhone Safari

- The tab drop stretches and travels with the finger. At rest it fits the
  button. While pressed it expands past the bar rim above the safe area.
- The composer stays one capsule: placeholder, draft and buttons share it.
- Lite mode, reduced motion and reduced transparency use the same frost or
  the solid fallback, without a page copy.
- Full optics clear the backdrop blur on the sidebar, chat header and composer.
  A parent blur would become the backdrop root, and the buttons inside would
  sample that flat blur instead of the page. On the light desktop sidebar those
  buttons otherwise read as gray slabs.
- The tab bar keeps a light wash and a halo on the labels. A row that scrolls
  under the bar stays visible through the frost, and the names stay readable.
  Menus use a stronger wash because they carry sentences. The wash is strong
  enough that a chat row behind the menu does not show through the labels.
  Sheets use a nearly opaque wash so the tab bar and the page behind them
  do not show through the text.

## Lightweight and accessibility modes

| Mode | When | What you get |
| --- | --- | --- |
| Full | Capable device, glass on | Clear centre, rim refraction, highlights, springs |
| Lite | Save-Data, at most 2 GB RAM or 2 threads, or the setting «Облегчённое стекло» | Blur and rims, no refraction copy |
| Solid | Glass off, `prefers-reduced-transparency`, forced colors, or no backdrop-filter | Opaque surfaces, full contrast |

`prefers-reduced-motion` keeps the capsule visible and skips springs.

## Files

- `public/liquid-glass-core.js` — quality, springs, shared displacement maps
- `public/glass-surfaces.js` / `.css` — navigation lens and control chrome
- `public/clear-glass.js` / `.css` — chat islands and message flow
- `public/liquid-glass.js` — switch and slider knobs
- `public/liquid-glass-vendor.js` — millkivey/liquid-glass 1.4.1
  ([upstream](https://github.com/millkivey/liquid-glass/tree/b707f7e5c877f9b871b76874a35d83ed52630fe9)).
  Local patches cover fixed labels, resize handling, source isolation,
  persistent loupe strength and the single-pass wallpaper filter.
