const assert = require('node:assert/strict');
const fs = require('node:fs');

for (const filename of ['ro-survivors-helper.user.js', 'console-script.js']) {
  const source = fs.readFileSync(filename, 'utf8');
  const start = source.indexOf('  const ALL_MOVE_KEYS = [');
  const end = source.indexOf('  function isCaptainPrompt(', start);
  const navigation = source.slice(start, end);

  let now = 0;
  let timerId = 0;
  const timers = new Map();
  const timed = (fn, delay) => { const id = ++timerId; timers.set(id, { at: now + delay, fn }); return id; };
  const untimed = id => timers.delete(id);
  const advance = ms => {
    now += ms;
    for (const [id, { at, fn }] of [...timers]) {
      if (at <= now) { timers.delete(id); fn(); }
    }
  };

  const dispatched = [];
  const held = new Set();
  const window = {
    dispatchEvent(event) {
      dispatched.push(event);
      if (event.type === 'keydown') held.add(event.key);
      if (event.type === 'keyup') held.delete(event.key);
    }
  };
  class KeyboardEvent {
    constructor(type, options) { this.type = type; Object.assign(this, options); }
  }

  const stage = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 2140, height: 1263 }) };
  let playerRect = { left: 1034, top: 664, width: 72, height: 17 };
  let captainRect = { left: 873, bottom: 1044, width: 66, height: 21 };
  const document = {
    getElementById: id => id === 'stage' ? stage : null,
    querySelector: selector => selector.endsWith('.self') ? { getBoundingClientRect: () => playerRect } : null
  };

  const [walk, reset, press] = Function(
    'document', 'window', 'KeyboardEvent', 'updateStatus', 'performance', 'setTimeout', 'clearTimeout',
    'let hansCaptainStep = null; let isWalkingToNpc = false; let walkingSince = 0;\n' +
    navigation + '\nreturn [walkToHansCaptain, () => { hansCaptainStep = null; isWalkingToNpc = false; }, pressMoveKeys];'
  )(document, window, KeyboardEvent, () => {}, { now: () => now }, timed, untimed);

  const label = { getBoundingClientRect: () => captainRect };

  // --- Timer ownership: a new pressMoveKeys call must release the previous call's
  // still-pending keys before pressing its own, instead of letting the old timer
  // fire later and rip out whichever keys happen to be held at that point. ---
  let supersededCallbackRan = false;
  press([{ key: 'w', code: 'KeyW' }], 1000, () => { supersededCallbackRan = true; });
  assert.ok(held.has('w'), 'first call should press its key');
  advance(50); // well before the first call's own keyup timer fires
  dispatched.length = 0;
  press([{ key: 'w', code: 'KeyW' }], 1000, () => {});
  const keyupsBeforeOwnTimer = dispatched.filter(e => e.type === 'keyup').map(e => e.key);
  assert.ok(keyupsBeforeOwnTimer.includes('w'), 'superseded key must be released synchronously by the new call');
  assert.deepEqual([...held], ['w']);
  advance(950);
  // The superseded first timer must not fire later and release the second call's key.
  assert.ok(held.has('w'), 'an old, cancelled timer must not release the current key');
  assert.equal(supersededCallbackRan, false);
  advance(50);
  assert.ok(!held.has('w'), 'the current call\'s own timer should still release its key on schedule');
  reset();

  // --- Horizontal obstacle: once stalled, the detour commits to south first and
  // keeps pulsing that direction instead of oscillating back toward the goal. ---
  now = 0;
  dispatched.length = 0;
  playerRect = { left: 1034, top: 664, width: 72, height: 17 };
  captainRect = { left: 873, bottom: 475, width: 66, height: 21 };
  walk(label);
  assert.deepEqual([...held], ['a']);
  advance(2000);
  // Repeat without letting the player actually move (simulating a wall): distance stays
  // effectively constant, so the walker should detect the stall and commit to a detour.
  const horizontalSteps = [];
  for (let i = 0; i < 16; i++) {
    dispatched.length = 0;
    walk(label);
    horizontalSteps.push(...dispatched.filter(e => e.type === 'keydown').map(e => e.key));
    advance(2000);
  }
  assert.deepEqual(horizontalSteps.slice(0, 3), ['s', 's', 'a']);
  assert.ok(horizontalSteps.includes('w'), 'reverse north after repeated south and forward attempts fail');
  reset();

  // --- Vertical obstacle: committed detour defaults to east. ---
  now = 0;
  dispatched.length = 0;
  playerRect = { left: 1034, top: 1100, width: 72, height: 17 };
  captainRect = { left: 1037, bottom: 400, width: 66, height: 21 };
  walk(label);
  assert.deepEqual([...held], ['w']);
  advance(2000);
  let sawEastDetour = false;
  for (let i = 0; i < 4 && !sawEastDetour; i++) {
    dispatched.length = 0;
    walk(label);
    if (dispatched.some(e => e.type === 'keydown' && e.key === 'd')) sawEastDetour = true;
    advance(2000);
  }
  assert.ok(sawEastDetour, 'vertical obstacle should produce a committed east-first detour pulse');
  reset();
}
console.log('PASS HANS captain navigation: keyboard-only timer ownership and committed south/east detour');
