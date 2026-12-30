import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { serve, browserLogError } from './chrome.mjs';

test('browser logs ignore failed remote pictures but keep local and script errors', () => {
  const text = 'Failed to load resource: net::ERR_SOCKET_NOT_CONNECTED';
  assert.equal(browserLogError({ level: 'error', text, url: 'https://raw.githubusercontent.com/Harshit17x/Slop-Drift/main/src/assets/maps/previews/clay.jpg' }), null);
  assert.equal(browserLogError({ level: 'error', text, url: 'https://pbs.twimg.com/preview.png' }), null);
  assert.deepEqual(browserLogError({ level: 'error', text, url: 'http://127.0.0.1:3000/draw/film.js' }), ['log', `${text} http://127.0.0.1:3000/draw/film.js`]);
  assert.deepEqual(browserLogError({ level: 'error', text: 'Script failed', url: 'https://raw.githubusercontent.com/example/app.js' }), ['log', 'Script failed https://raw.githubusercontent.com/example/app.js']);
});

test('the browser test server serves index.html for a directory URL', async t => {
  const server = await serve(path.join(import.meta.dirname, '../skills/claymation'));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/assets/games/pad-hop/';
  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.equal(await page.text(), await (await fetch(url + 'index.html')).text());
});
