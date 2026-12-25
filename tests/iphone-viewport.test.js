import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('iPhone web fills the short iOS viewport instead of leaving a strip under the tab bar', async () => {
  const css = await readFile('public/viewport.css', 'utf8');
  const js = await readFile('public/viewport.js', 'utf8');
  assert.match(css, /min-height:\s*min\(100lvh,\s*calc\(100% \+ env\(safe-area-inset-top/);
  assert.match(css, /html \{ background: var\(--bg\); \}/);
  assert.match(css, /#app \{[\s\S]*height: var\(--viewport-height, 100dvh\)/);
  assert.doesNotMatch(js, /Math\.max\(visible, window\.innerHeight, largeViewport\(\)\)/);
  assert.match(js, /--viewport-height/);
});
