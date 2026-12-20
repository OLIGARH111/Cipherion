# Liquid Glass integration
Cipherion vendors the unmodified ES module from [millkivey/liquid-glass
1.4.1](https://github.com/millkivey/liquid-glass/tree/b707f7e),
served on the same origin. The MIT and Apache 2.0 notices are distributed
together in `public/liquid-glass-license.txt`.

The main navigation uses upstream loupe tabs. Cipherion's original buttons
and aria-current state remain the navigation authority. Safari, Firefox and
Android can refract a small, same-origin decorative navigation image.
Chromium desktop also refracts the actual page under the navigation and the
main chat panes. A browser without suitable rendering capabilities can
still use the buttons with ordinary tint, rims and focus states. Custom
navigation fills, the Glass switch and reduced-motion preferences are
respected. No chat or profile data is copied into a reference image.
