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

On Chromium, `backdrop-filter` can take an SVG `feDisplacementMap`, so the
background bends at the rim of a glass element. Specular highlights follow
the pointer only while it is over glass. Pressing a control inflates it
slightly and the tab capsule springs to the next item. Animation frames run
only until the springs settle.

Safari on iPhone, including the installed PWA, cannot use SVG filters inside
`backdrop-filter`. It keeps the same layout, capsule, rims, highlights and
`backdrop-filter: blur() saturate()`. Edge lensing is approximated with the
rim and highlight layers. No chat content is copied into a snapshot.

The millkivey/liquid-glass 1.4.1 module stays lazy and loads only in the
full quality tier. MIT and Apache 2.0 notices remain in
`public/liquid-glass-license.txt`.

## Lightweight and accessibility modes

| Mode | When | What you get |
| --- | --- | --- |
| Full | Capable device, glass on | Blur, rim lensing, highlights, springs |
| Lite | Weak CPU/RAM, Save-Data, or the setting «Облегчённое стекло» | Blur and rims, no SVG maps, no WebGL |
| Solid | Glass off, `prefers-reduced-transparency`, forced colors, or no backdrop-filter | Opaque surfaces, full contrast |

`prefers-reduced-motion` keeps the capsule visible and skips springs.

## Files

- `public/liquid-glass-core.js` — quality, springs, shared displacement maps
- `public/glass-surfaces.js` / `.css` — navigation lens and control chrome
- `public/clear-glass.js` / `.css` — chat islands and message flow
- `public/liquid-glass.js` — switch and slider knobs
