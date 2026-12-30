import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTS, alive } from '../skills/claymation/assets/lib/clayalive.js';

function stubDoodle(arms = 1) {
  const poses = [];
  return {
    poses,
    height: 1,
    width: 1,
    legs: [],
    arms,
    pose(p) {
      poses.push(p);
    },
  };
}

// How many times it leaves the table.
const jumps = (rows) => rows.filter((row, i) => row.y > 0 && !(rows[i - 1]?.y > 0)).length;

test('ACTS.cheer is two quick little jumps with the arms up and a big smile, ending at rest', () => {
  assert.ok(Array.isArray(ACTS.cheer));
  assert.deepEqual(ACTS.cheer.at(-1), {});
  assert.equal(jumps(ACTS.cheer), 2);

  const top = Math.max(...ACTS.hop.map((row) => row.y ?? 0));
  const air = ACTS.cheer.filter((row) => row.y > 0);
  for (const row of air) {
    assert.ok(row.y < top, 'smaller than hop');
    assert.ok(row.sway >= 0.5, 'arms up');
    assert.equal(row.mouth, 'laugh');
  }
  const first = ACTS.cheer.findIndex((row) => row.y > 0);
  const last = ACTS.cheer.findLastIndex((row) => row.y > 0);
  assert.ok(last - first < 12, 'both jumps within a second');
  assert.ok(ACTS.cheer.slice(first, last).some((row) => !row.y && row.squash < 0.9), 'lands between the two');
  assert.ok(ACTS.cheer[last + 1].squash < 0.9 && !ACTS.cheer[last + 1].y, 'lands after the second');

  for (const arms of [1, 0]) {
    const d = stubDoodle(arms);
    const life = alive(d, { seed: 3, calm: true });
    life.play('cheer');
    assert.equal(life.busy, true);
    for (let i = 0; i < ACTS.cheer.length; i++) life.step();
    assert.equal(life.busy, false);
    assert.equal(d.poses.length, ACTS.cheer.length);
    assert.equal(jumps(d.poses), 2, 'arms or no arms');
    assert.equal(d.poses.at(-1).y, 0);
    assert.equal(d.poses.at(-1).mouth, 'smile');
  }

  const mirrored = stubDoodle();
  const mirroredLife = alive(mirrored, { seed: 3, calm: true });
  mirroredLife.play('cheer', { mirror: true });
  for (let i = 0; i < ACTS.cheer.length; i++) mirroredLife.step();
  assert.equal(Math.sign(mirrored.poses[first].bend), -Math.sign(ACTS.cheer[first].bend));
});

test('alive() includes cheer in its idle rotation', () => {
  const d = stubDoodle();
  const life = alive(d, { seed: 2 });
  for (let i = 0; i < 6000; i++) life.step();
  const cheering = d.poses.filter((p) => p.y > 0 && p.mouth === 'laugh' && p.sway >= 0.5);
  assert.ok(cheering.length >= 6, 'expected idle rotation to trigger the cheer act');
});
