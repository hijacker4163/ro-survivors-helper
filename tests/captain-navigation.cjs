const assert = require('node:assert/strict');
const fs = require('node:fs');

for (const filename of ['ro-survivors-helper.user.js', 'console-script.js']) {
  const source = fs.readFileSync(filename, 'utf8');
  const start = source.indexOf('  function clickHansCaptainGround(');
  const end = source.indexOf('  function isCaptainPrompt(', start);
  const navigation = source.slice(start, end);
  const stages = { left: 0, top: 0, width: 2560, height: 1215 };
  const pointerEvents = [];
  const canvas = {
    matches: selector => selector.includes('canvas.ro-cursor'),
    dispatchEvent: event => pointerEvents.push(event)
  };
  const stage = { getBoundingClientRect: () => stages, contains: element => element === canvas };
  let groundAvailable = false;
  let currentPlayer;
  let now = 0;
  const document = {
    getElementById: id => id === 'stage' ? stage : null,
    querySelector: selector => selector.endsWith('.self') ? currentPlayer : null,
    elementFromPoint: () => groundAvailable ? canvas : null
  };
  const moves = [];
  let stop;
  const pressMoveKeys = (keys, duration, onFinish) => {
    assert.ok(duration >= 105 && duration <= 320);
    moves.push(keys.map(({ key }) => key).join(''));
    stop = onFinish;
  };
  const [walk, reset] = Function(
    'document', 'pressMoveKeys', 'updateStatus', 'performance', 'PointerEvent',
    'let hansCaptainStep = null; let isWalkingToNpc = false;\n' +
    navigation + '\nreturn [walkToHansCaptain, () => { hansCaptainStep = null; }];'
  )(document, pressMoveKeys, () => {}, { now: () => now }, class {
    constructor(type, options) {
      this.type = type;
      Object.assign(this, options);
    }
  });

  assert.equal(walk(null), false);
  const offscreen = { getBoundingClientRect: () => ({ left: -15, bottom: 134, width: 66, height: 21 }) };
  assert.equal(walk(offscreen), true);
  assert.deepEqual(moves, ['aw']);
  walk(offscreen);
  assert.deepEqual(moves, ['aw']); // Do not interrupt an active key step.
  stop();
  walk(offscreen);
  stop();
  walk(offscreen);
  assert.deepEqual(moves, ['aw', 'w', 'a']); // Alternate axes if blocked.
  stop();

  reset();
  groundAvailable = true;
  currentPlayer = { getBoundingClientRect: () => ({ left: 1247, top: 669, width: 66, height: 21 }) };
  const liveCaptain = { getBoundingClientRect: () => ({ left: 1146, bottom: 620, width: 66, height: 21 }) };
  walk(liveCaptain);
  assert.deepEqual(pointerEvents.map(event => event.type), ['pointerdown', 'pointerup']);
  assert.equal(pointerEvents[0].clientX, 1179);
  assert.equal(Math.round(pointerEvents[0].clientY), 802); // Street at the captain's feet.
  assert.equal(pointerEvents[0].pointerType, 'mouse');
  now = 1000;
  walk(liveCaptain);
  assert.equal(moves.length, 3); // Give click-to-walk time to run without keys.
  assert.equal(pointerEvents.length, 2);
  now = 2100;
  walk(liveCaptain);
  assert.equal(moves.at(-1), 'a'); // No progress from the pointer, try one axis.
  stop();
  now = 2450;
  walk(liveCaptain);
  assert.equal(moves.at(-1), 's'); // Turn south if the horizontal approach is blocked.
  stop();

  reset();
  groundAvailable = false;
  currentPlayer = { getBoundingClientRect: () => ({ left: 1590, top: 802, width: 66, height: 21 }) };
  walk(liveCaptain);
  assert.equal(moves.at(-1), 'a'); // Use the player's feet, even when off-center.
}
console.log('PASS HANS captain navigation: native route, wait, and directional fallback');
