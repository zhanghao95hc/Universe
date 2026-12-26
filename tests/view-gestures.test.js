import test from 'node:test';
import assert from 'node:assert/strict';
import { bindViewGestures, createViewGestures } from '../src/view-gestures.js';

function setup() {
  const captured = [], rotations = [], zooms = [], taps = [];
  const canvas = { setPointerCapture: id => captured.push(id) };
  const gestures = bindViewGestures(canvas, {
    rotate: (x, y) => rotations.push([x, y]),
    zoom: amount => zooms.push(amount),
    tap: e => taps.push(e.pointerId),
  });
  const send = (type, pointerId, clientX, clientY = 10, button = 0) =>
    canvas['on' + type]({ pointerId, clientX, clientY, button });
  return { send, captured, rotations, zooms, taps, gestures };
}

test('a small movement can be a tap, a captured drag cannot', () => {
  const { send, captured, rotations, taps, gestures } = setup();
  send('pointerdown', 4, 10, 10, 2);
  send('pointerdown', 1, 12);
  send('pointermove', 1, 14);
  send('pointerup', 1, 13);
  send('pointerdown', 2, 20);
  send('pointermove', 2, 26, 8);
  assert.ok(gestures.dragging);
  send('pointermove', 2, 12, 8);
  send('pointerup', 2, 20);
  assert.deepEqual(captured, [1, 2]);
  assert.deepEqual(taps, [1]);
  assert.deepEqual(rotations, [[6, -2], [-14, 0]]);
  assert.equal(gestures.dragging, false);
});

test('pinching in and out is reversible and lifting the last finger never picks a star', () => {
  const { send, zooms, rotations, taps, captured } = setup();
  send('pointerdown', 1, 10);
  send('pointerdown', 2, 30);
  send('pointerdown', 3, 60);
  send('pointermove', 2, 50);
  send('pointermove', 2, 30);
  send('pointerup', 2, 30);
  send('pointerup', 1, 10);
  assert.deepEqual(captured, [1, 2]);
  assert.deepEqual(zooms, [-Math.log(2), Math.log(2)]);
  assert.deepEqual(rotations, []);
  assert.deepEqual(taps, []);
});

test('cancellation, focus loss and lost capture release all old pointer state', () => {
  const { send, gestures, taps, rotations } = setup();
  send('pointerdown', 5, 12);
  send('lostpointercapture', 5, 12);
  send('pointerup', 5, 12);
  send('pointerdown', 6, 13);
  send('pointercancel', 6, 13);
  send('pointermove', 6, 25);
  send('pointerdown', 7, 14);
  gestures.reset();
  send('pointerup', 7, 14);
  send('pointerdown', 8, 10);
  send('pointerup', 8, 10);
  assert.deepEqual(taps, [8]);
  assert.deepEqual(rotations, []);
});

test('the sky can pan with the right button and a drag consumes only the corresponding click', () => {
  const moves = [];
  const input = createViewGestures({ pan: (x, y) => moves.push([x, y]) });
  const surface = { setPointerCapture() {} };
  const event = { pointerId: 3, clientX: 50, clientY: 24, button: 2 };
  input.down(event, surface);
  input.move({ ...event, clientX: 61 });
  input.up({ ...event, clientX: 61 });
  assert.equal(input.active, false);
  assert.equal(input.consumed, true);
  assert.deepEqual(moves, [[11, 0]]);
  input.down({ ...event, button: 0 }, surface);
  input.up({ ...event, button: 0 });
  assert.equal(input.consumed, false);
});
