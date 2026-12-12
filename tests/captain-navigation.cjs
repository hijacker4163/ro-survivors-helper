const assert = require('node:assert/strict');
const fs = require('node:fs');

for (const filename of ['ro-survivors-helper.user.js', 'console-script.js']) {
  const source = fs.readFileSync(filename, 'utf8');
  const start = source.indexOf('  function walkToHansCaptain(');
  const end = source.indexOf('  function isCaptainPrompt(', start);
  const navigation = source.slice(start, end);
  const stages = { left: 0, top: 0, width: 1705, height: 1214 };
  const stage = { getBoundingClientRect: () => stages };
  const document = { getElementById: id => id === 'stage' ? stage : null };
  const moves = [];
  let stop;
  const pressMoveKeys = (keys, duration, onFinish) => {
    assert.ok(duration >= 105 && duration <= 320);
    moves.push(keys.map(({ key }) => key).join(''));
    stop = onFinish;
  };
  const walk = Function(
    'document', 'pressMoveKeys', 'updateStatus',
    'let hansCaptainStep = null; let isWalkingToNpc = false;\n' +
    navigation + '\nreturn walkToHansCaptain;'
  )(document, pressMoveKeys, () => {});

  assert.equal(walk(null), false);
  const label = { getBoundingClientRect: () => ({ left: -15, bottom: 134, width: 66, height: 21 }) };
  assert.equal(walk(label), true);
  assert.deepEqual(moves, ['aw']); // Live reproduction: the captain was above and left.
  walk(label);
  assert.deepEqual(moves, ['aw']);
  stop();
  walk(label);
  stop();
  walk(label);
  assert.deepEqual(moves, ['aw', 'w', 'a']); // Alternate axes if blocked.
  stop();

  // The live test reached the captain by heading left once near the equipment merchant.
  const nearCaptain = { getBoundingClientRect: () => ({ left: 481, bottom: 421, width: 66, height: 21 }) };
  walk(nearCaptain);
  assert.deepEqual(moves, ['aw', 'w', 'a', 'a']);
  stop();
}
console.log('PASS HANS captain approach: upper-left, key release, stall, and retry');
