import test from 'node:test';
import assert from 'node:assert/strict';
import { directoryMove } from '../src/directory-navigation.js';

test('directory arrows and page jumps use absolute rows and clamp the last partial page', () => {
  let handled = 0;
  const move = (key, cursor, size) => directoryMove({
    key, preventDefault() { handled++; },
  }, cursor, size, 14);
  assert.equal(move('ArrowDown', 4, 5), 5);
  assert.equal(move('PageDown', 5, 6), 11);
  assert.equal(move('PageDown', 11, 6), 13);
  assert.equal(move('ArrowDown', 13, 6), 13);
  assert.equal(move('PageUp', 13, 4), 9);
  assert.equal(move('PageUp', 2, 4), 0);
  assert.equal(move('ArrowUp', 0, 4), 0);
  assert.equal(handled, 7);
});

test('directory input leaves IME, editing shortcuts, and empty results untouched', () => {
  for (const key of ['isComposing', 'altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
    assert.equal(directoryMove({ key: 'ArrowDown', [key]: true }, 1, 5, 10), null);
  }
  assert.equal(directoryMove({ key: 'ArrowLeft' }, 3, 4, 8), null);
  assert.equal(directoryMove({ key: 'PageDown' }, 0, 4, 0), null);
});
