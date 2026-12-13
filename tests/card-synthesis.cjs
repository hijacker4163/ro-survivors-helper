const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

for (const filename of ['ro-survivors-helper.user.js', 'console-script.js']) {
  const source = fs.readFileSync(filename, 'utf8');
  const start = source.indexOf('  // HANS card recipes');
  const end = source.indexOf('  // HANS merchant automation.', start);
  assert.ok(start >= 0 && end > start);
  const code = source.slice(start, end);
  const dom = new JSDOM([
    '<button id="lobby-prompt">和卡片合成師交談 空白鍵</button>',
    '<div id="ro-synth"><div id="ro-synth-recipes"></div><output></output></div>',
    '<div hidden id="cardsynth"><div class="ro-title">卡片合成師</div>',
    '<b id="sy-kafra">120,000</b><span id="test-total">累計合成 8 張</span>',
    '<div class="sy-row" data-id="4004033"><div class="cand-info"><b>波波利卡片・改⁴</b>',
    '<small>擁有 <span id="test-owned">13</span>／需要 6 → 波波利卡片・改⁵ · 效果 ×3 → ×3.5 · 每張 60,000 點</small></div>',
    '<div><button data-one="4004033">合成 1 張</button><button data-max="4004033">全部合成（×2）</button></div></div>',
    '<div class="sy-row" data-id="4293"><div class="cand-info"><b>甜餅人卡片</b>',
    '<small>擁有 6／需要 6 → 甜餅人卡片・改 · 效果 ×1 → ×1.5 · 每張 5,000 點</small></div>',
    '<div><button data-one="4293">合成 1 張</button></div></div><button id="sy-close">關閉</button></div>',
    '<div hidden id="npc-dialog"><div id="npc-name">卡片合成師</div><div id="npc-text"></div>',
    '<div id="npc-options"><button class="primary">合成</button></div></div>'
  ].join(''));
  const { document, HTMLElement } = dom.window;
  Object.defineProperty(HTMLElement.prototype, 'innerText', { get() { return this.textContent; } });
  const $ = s => document.querySelector(s);
  const visible = e => Boolean(e && !e.hidden);
  const config = { autoCardSynth: true, autoCardSynthBudget: 60000, autoCardSynthRecipes: [] };
  let time = 100;
  let saved = 0;
  let attempts = 0;
  let confirmed = 0;
  let opens = 0;
  const [tick, picker, queue] = Function(
    'document', 'config', 'saleElementVisible', 'saveConfig', 'releaseAllMovementKeys', 'Date',
    code + "\nreturn [tickCardSynthesis, syncSynthesisPicker, () => { cardSynthesis = { phase: 'ready' }; }];"
  )(document, config, visible, () => saved++, () => {}, { now: () => time });
  const shell = $('#cardsynth');
  const offer = $('#npc-dialog');
  $('#lobby-prompt').onclick = () => { shell.hidden = false; opens++; };
  $('#sy-close').onclick = () => { shell.hidden = true; };
  const one = $('[data-one="4004033"]');
  $('[data-max]').onclick = () => assert.fail('Batch synthesis button was pressed');
  $('[data-one="4293"]').onclick = () => assert.fail('An unselected recipe was pressed');
  const receipt = () => {
    $('#test-total').textContent = '累計合成 9 張';
    $('#sy-kafra').textContent = '60,000';
    $('#test-owned').textContent = '7';
  };
  one.onclick = () => { attempts++; receipt(); };
  assert.equal(tick(), false); // Starting in town does not trigger a return-only job.
  queue();
  assert.equal(tick(), false); // Unselected recipes never run.
  assert.equal(opens, 0);
  shell.hidden = false;
  picker();
  one.parentElement.querySelector('.ro-synth-add').click();
  assert.equal(saved, 1);
  assert.deepEqual(config.autoCardSynthRecipes, [{ id: '4004033', name: '波波利卡片・改⁴', result: '波波利卡片・改⁵' }]);
  shell.hidden = true;
  queue();
  tick();
  tick();
  tick();
  assert.equal(attempts, 1);
  assert.equal(shell.hidden, true); // One recipe reached the visit budget.
  assert.equal(tick(), false);
  assert.match($('#ro-synth output').textContent, /已合成 1 張/);

  function retry() {
    $('#test-total').textContent = '累計合成 8 張';
    $('#sy-kafra').textContent = '120,000';
    $('#test-owned').textContent = '13';
    offer.hidden = true;
    shell.hidden = true;
    queue();
    tick();
  }
  one.onclick = () => { attempts++; offer.hidden = false; };
  $('#npc-options .primary').onclick = () => { confirmed++; offer.hidden = true; receipt(); };
  retry();
  tick();
  $('#npc-text').textContent = '確認合成波波利卡片・改⁵，消耗 600,000 卡普拉點數？';
  tick();
  assert.equal(confirmed, 0);
  $('#npc-text').textContent = '確認合成波波利卡片・改⁵，消耗 60,000 卡普拉點數？';
  tick();
  tick();
  assert.equal(confirmed, 1);
  assert.equal(shell.hidden, true);

  retry();
  config.autoCardSynthBudget = 59999;
  tick();
  assert.equal(attempts, 2);
  assert.equal(shell.hidden, true);

  config.autoCardSynthBudget = 60000;
  one.onclick = () => { attempts++; }; // Unknown server response.
  retry();
  tick();
  time += 12001;
  tick();
  assert.equal(tick(), false);
  assert.equal(attempts, 3);
  assert.match($('#ro-synth output').textContent, /無法核對合成結果/);
}
console.log('PASS card synthesis: opt-in recipes, return-only execution, budget, exact quote, receipt, and no resubmission');
