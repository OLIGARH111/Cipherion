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

Chromium bends the live page under the glass. Safari and Firefox cannot put
an SVG filter in `backdrop-filter`, so the library copies the named source
behind the glass (the chat list or the message list) and bends that copy,
on the graphics card when the source is a picture and otherwise as a DOM
copy. The page names that source on `body[data-glass-source]`. The copy stays
in the page and is not uploaded. A PWA uses the same path. If the copy cannot
be made, Safari falls back to frosted glass.

## What differs on iPhone Safari

- Refraction is of a copy of the chat list, the open page, or the messages,
  not of the live pixels Chromium reads through `backdrop-filter`.
- The copy is clipped to the control. Chromium leaves the pane unclipped so
  the tab drop, which lies under the pane, stays visible while it travels.
  Tab-button styles apply only to the real tabs, so copied chat rows keep
  their own size.
- Copies repeat page classes, so app lookups skip anything inside the glass
  and keep writing to the live chat list, messages and pages.
- The drop still stretches, travels and can be dragged. Changing tab keeps
  the same glass mounted, so the drop can stretch across; only the copied
  background is swapped for the page that is now behind the bar.
- Lite mode, reduced motion and reduced transparency skip the copy.
- Full optics clear the backdrop blur on the sidebar, chat header and composer.
  A parent blur would become the backdrop root, and the buttons inside would
  sample that flat blur instead of the page. On the light desktop sidebar those
  buttons otherwise read as gray slabs.
- The tab bar keeps a light wash and a halo on the labels. A row that scrolls
  under the bar stays visible through the glass, and the names stay readable.
  The centre stays mostly clear, and the rim still bends the background.
  Menus use a stronger wash because they carry sentences, and their rim
  still refracts. The wash is strong enough that a chat row behind the menu
  does not show through the labels. Sheets use a nearly opaque wash so the
  tab bar and the page behind them do not show through the text.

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
- `public/liquid-glass-vendor.js` — millkivey/liquid-glass 1.4.1, with one local
  change: a resize or theme refresh re-aims the tab drop while it is travelling
  and does not jump it to the destination
