import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keys } from '../src/client/keys.ts';
import { BUTTON } from '../src/sim/movement.ts';

test('the usual keys do what they always did', () => {
  const keys = new Keys();
  assert.equal(keys.button('KeyW'), BUTTON.forward);
  assert.equal(keys.button('ArrowUp'), BUTTON.forward);
  assert.equal(keys.button('ShiftRight'), BUTTON.crouch);
  assert.equal(keys.sign('Digit3'), 3);
  assert.equal(keys.action('KeyM'), 'music');
  assert.equal(keys.action('KeyQ'), undefined);
  assert.deepEqual(keys.kept, {});
  assert.equal(keys.names('crouch'), 'C or Shift');
});

test('taking a key that is in use swaps the two', () => {
  const keys = new Keys();
  assert.ok(keys.bind('use', 'KeyF'));
  assert.equal(keys.button('KeyF'), BUTTON.use);
  assert.equal(keys.button('KeyE'), BUTTON.lamp);
  // An arrow stops being a second way to walk, and the first way stays.
  assert.ok(keys.bind('jump', 'ArrowUp'));
  assert.equal(keys.button('ArrowUp'), BUTTON.jump);
  assert.equal(keys.button('KeyW'), BUTTON.forward);
  assert.equal(keys.action('Space'), undefined);
});

test('keys the browser needs are refused', () => {
  const keys = new Keys();
  for (const code of ['ControlLeft', 'AltLeft', 'MetaLeft', 'F5', 'Tab', 'Escape', '']) assert.equal(keys.bind('use', code), false, code);
  assert.equal(keys.name('use'), 'E');
});

test('changes are kept, and nonsense kept by mistake is ignored', () => {
  const keys = new Keys();
  keys.bind('use', 'KeyR');
  keys.bind('left', 'KeyQ');
  const again = new Keys(JSON.parse(JSON.stringify(keys.kept)));
  assert.equal(again.name('use'), 'R');
  assert.equal(again.name('left'), 'Q');
  assert.deepEqual(new Keys({ use: 7, lamp: 'F5', other: 'KeyP' }).kept, {});
  assert.deepEqual(new Keys('rubbish').kept, {});
  again.reset();
  assert.deepEqual(again.kept, {});
});

test('swapped keys are still swapped next time', () => {
  const keys = new Keys();
  keys.bind('use', 'KeyF');
  keys.bind('forward', 'KeyA');
  keys.bind('jump', 'KeyE');
  const again = new Keys(keys.kept);
  assert.deepEqual(again.kept, keys.kept);
});

test('words name the keys the player has, and leave other words alone', () => {
  const keys = new Keys();
  let told = 0;
  keys.onChange(() => told++);
  keys.bind('use', 'KeyG');
  keys.bind('left', 'KeyQ');
  assert.equal(told, 2);
  assert.equal(keys.say('A rope. Hold E at the rail. Hold F to cut it.'), 'A rope. Hold G at the rail. Hold F to cut it.');
  assert.equal(keys.cap('A D'), 'Q D');
  assert.equal(keys.cap('click'), 'click');
  keys.bind('use', 'IntlBackslash');
  keys.print(new Map([['IntlBackslash', '<'], ['KeyW', 'z']]));
  assert.equal(keys.name('forward'), 'Z');
  assert.equal(keys.mark('<kbd>E</kbd> let go'), '<kbd>&#60;</kbd> let go');
});
