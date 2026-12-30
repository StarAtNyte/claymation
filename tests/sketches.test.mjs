import test from 'node:test';
import assert from 'node:assert/strict';
import { SKETCHES } from '../site/draw/sketches.js';

test('the penguin has a closed body, two attached flippers and two feet on the table', () => {
  const penguin = SKETCHES.find(({ name }) => name === 'a penguin');
  assert.ok(penguin, 'Draw one for me offers a penguin');
  const [body, ...limbs] = penguin.lines;
  assert.deepEqual(body[0], body.at(-1));
  assert.equal(limbs.length, 4);
  for (const limb of limbs) {
    assert.ok(body.some(([x, y]) => x === limb[0][0] && y === limb[0][1]), 'each limb starts on the body');
  }
  const feet = limbs.filter((line) => line.at(-1)[1] === 97);
  assert.equal(feet.length, 2);
  assert.ok(feet.some((line) => line.at(-1)[0] < 50) && feet.some((line) => line.at(-1)[0] > 50), 'a foot on each side');
  for (const [x, y] of penguin.lines.flat()) assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100);
});

test('the snail has a low closed body, a round shell and two feelers', () => {
  const snail = SKETCHES.find(({ name }) => name === 'a snail');
  assert.ok(snail, 'Draw one for me offers a snail');
  const [body, shell, ...feelers] = snail.lines;
  assert.deepEqual(body[0], body.at(-1));
  assert.deepEqual(shell[0], shell.at(-1));
  assert.ok(Math.max(...body.map(([, y]) => y)) >= 97, 'the body rests on the table');
  assert.ok(Math.max(...body.map(([, y]) => y)) - Math.min(...body.map(([, y]) => y)) < 30, 'the body stays low');
  assert.ok(Math.min(...shell.map(([, y]) => y)) < Math.min(...body.map(([, y]) => y)), 'the shell rises over the body');
  const shellWidth = Math.max(...shell.map(([x]) => x)) - Math.min(...shell.map(([x]) => x));
  const shellHeight = Math.max(...shell.map(([, y]) => y)) - Math.min(...shell.map(([, y]) => y));
  assert.ok(shellWidth / shellHeight > 0.8 && shellWidth / shellHeight < 1.6, 'the shell is round');
  assert.equal(feelers.length, 2);
  for (const feeler of feelers) {
    assert.ok(body.some(([x, y]) => x === feeler[0][0] && y === feeler[0][1]), 'each feeler starts on the body');
    assert.ok(feeler.at(-1)[1] < Math.min(...shell.map(([, y]) => y)), 'feelers reach above the shell');
  }
  for (const [x, y] of snail.lines.flat()) assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100);
});
