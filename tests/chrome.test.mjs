import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { serve } from './chrome.mjs';

test('the browser test server serves index.html for a directory URL', async t => {
  const server = await serve(path.join(import.meta.dirname, '../skills/claymation'));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/assets/games/pad-hop/';
  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), await (await fetch(url + 'index.html')).text());
});
