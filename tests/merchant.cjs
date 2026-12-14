const {JSDOM}=require('jsdom'), assert=require('node:assert/strict');
const src=require('fs').readFileSync('ro-survivors-helper.user.js','utf8');
const code=src.slice(src.indexOf('// HANS merchant'),src.indexOf('  function handleEnterMap()'));
const dom=new JSDOM(`<div id="ro-sale"><input type="checkbox" id="ro-sale-on"><input type="checkbox" data-quality="1" checked><input type="checkbox" data-quality="3"><input id="ro-sale-tier" value="6"><output></output></div>
<button id="lobby-char">角色</button>
<div id="charpanel" hidden><button id="cp-back">回到普隆德拉</button>
<button class="tab-btn active" data-tab="equip">裝備</button><button class="tab-btn" data-tab="inv">背包</button>
<button id="bgf-inv-btn" aria-expanded="false">篩選</button>
<div id="bgf-inv" hidden>
<button class="active" data-bq="4">傳說</button>
<select data-bk="t0"></select><select data-bk="t1"></select>
<select data-bk="set"><option value="">不限</option><option value="angel" selected>天使</option></select>
<select data-bk="mk"><option value="">不限</option><option value="boss" selected>首領</option></select>
</div>
<div><div class="inv-filters"><button data-f="all">全部</button><button class="active" data-f="weapon">武器</button></div>
<div id="cp-inventory"></div></div><div id="fixture-gear-detail"></div></div>
<button id="lobby-prompt">和裝備商人交談 空白鍵</button>
<div class="shop-window" hidden><div class="ro-title">裝備商人</div><div id="shop-sell"><div id="shop-filters"><b class="active" data-f="all"></b></div>
<div id="shop-quality"><button class="q-chip" data-q="1">優良 1</button><button class="q-chip" data-q="3">史詩 1</button></div>
<div id="shop-info"></div><div id="shop-items"></div><span id="shop-total"></span><span id="shop-kafra">10</span><button id="shop-sell-btn"></button><button id="shop-close"></button></div></div><div hidden id="npc-dialog"><div id="npc-name">裝備商人</div><div id="npc-text">1 件物品，65 卡普拉點數 賣給我如何？</div><div id="npc-options"><button>取消</button><button class="primary">販賣</button></div></div>`);
const {document,HTMLElement}=dom.window;
Object.defineProperty(HTMLElement.prototype,'innerText',{get(){return this.textContent}});
HTMLElement.prototype.getClientRects=function(){return this.hidden?[]:[{}]};
const $=s=>document.querySelector(s),shop=$('.shop-window'), bag=$('#shop-items'),config={enabled:true};
let sent=0, opened=0, cancelled=0, savedSettings;
const dialog=$('#npc-dialog');
const actualTier = new Map([[0,6],[1,6],[2,6],[3,6],[4,6],[5,6],[6,10],[8,6],[9,6]]);
const native = key => $('#bgf-inv [data-bk="' + key + '"]');
for (const key of ['t0', 't1']) {
  const select = native(key);
  for (let i = 1; i <= 11; i++) select.add(new dom.window.Option('T' + i, String(i)));
}
native('t0').value = '9';
native('t1').value = '11';
function renderInventory() {
  const restrict = Boolean($('#bgf-inv [data-bq].active') || native('set').value || native('mk').value);
  const grid = $('#cp-inventory');
  grid.replaceChildren();
  if (restrict) return;
  for (const [id, tier] of actualTier) {
    if (tier < Number(native('t0').value) || tier > Number(native('t1').value)) continue;
    const cell = document.createElement('div');
    cell.className = id === 1 ? 'item-cell equipped' : id === 0 ? 'item-cell locked' : 'item-cell';
    cell.dataset.uid = id;
    cell.onclick = () => {
      grid.querySelector('.sel')?.classList.remove('sel');
      cell.classList.add('sel');
      const lock = document.createElement('button');
      lock.id = 'cp-safe';
      lock.textContent = id === 2 ? '🔓 解鎖' : '🔒 上鎖';
      $('#fixture-gear-detail').replaceChildren(lock);
    };
    grid.append(cell);
  }
}
$('#lobby-char').onclick = () => { $('#charpanel').hidden = false; renderInventory(); };
$('#cp-back').onclick = () => { $('#charpanel').hidden = true; };
$('#bgf-inv-btn').onclick = event => {
  const button = event.currentTarget;
  $('#bgf-inv').hidden = !$('#bgf-inv').hidden;
  button.setAttribute('aria-expanded', String(!$('#bgf-inv').hidden));
};
$('#bgf-inv [data-bq]').onclick = event => { event.currentTarget.classList.toggle('active'); renderInventory(); };
for (const select of document.querySelectorAll('#bgf-inv select')) select.onchange = renderInventory;
for (const selector of ['#charpanel .tab-btn', '#charpanel .inv-filters button']) {
  for (const button of document.querySelectorAll(selector)) button.onclick = () => {
    $(selector + '.active')?.classList.remove('active');
    button.classList.add('active');
    renderInventory();
  };
}
global.MutationObserver=dom.window.MutationObserver;
$('#lobby-prompt').onclick=()=>shop.hidden=false;
$('#shop-close').onclick=()=>shop.hidden=true;
$('#shop-sell-btn').onclick=()=>{opened++;dialog.hidden=false};
$('#npc-options button.primary').onclick=()=>{sent++;dialog.hidden=true};
$('#npc-options button:not(.primary)').onclick=()=>{cancelled++;dialog.hidden=true};
const [tick, reset, applySettings] = Function('document', 'config', 'getComputedStyle', 'saveConfig', 'Event',
  code + ";return [merchantTick,()=>sale={phase:'ready'},applySaleSettings]"
)(document, config, () => ({ visibility: 'visible' }), () => { savedSettings = JSON.parse(JSON.stringify(config)); }, dom.window.Event);
const apply = () => applySettings({ currentTarget: $('#ro-sale') });
function stock(){
bag.innerHTML=['q1','q1 worn','q1','q4','q1','q1','q1','q1','q1','q3'].map((c,i)=>`<div class="item-cell shop-cell ${c}" data-uid="${i}" ${i===4?'data-card="1"':''}><img src="assets/items/1420.png">${i===5?'<span>+8</span>':''}<span class="price">65</span></div>`).join('');
for(const e of bag.children)e.onclick=()=>{
  e.classList.toggle('picked');
  const id=Number(e.dataset.uid);
  if(id!==8) $('#shop-info').textContent='鏡盾・'+(id===6?'T6':'改³')+'（INT 智力） · '+(id===9?'史詩':'優良')+' · 65 卡普拉點數';
  const n=bag.querySelectorAll('.picked').length;
  $('#shop-total').textContent=n?'已選 '+n+' 個 · '+(65*n)+' 卡普拉點數':'';
};
}
assert.equal(tick(),false);
$('#ro-sale-on').checked=true;
apply();
for(let i=1;i<=2;i++){
reset();stock();tick();tick();tick();
assert.equal(opened,i);assert.equal(sent,i-1);
assert.equal($('#charpanel').hidden, true);
assert.equal($('#bgf-inv').hidden, true);
assert.equal($('#charpanel .tab-btn.active').dataset.tab, 'equip');
assert.equal($('#charpanel .inv-filters button.active').dataset.f, 'weapon');
assert.equal(native('t0').value, '9');
assert.equal(native('t1').value, '11');
assert.equal(native('set').value, 'angel');
assert.equal(native('mk').value, 'boss');
assert.equal($('#bgf-inv [data-bq]').classList.contains('active'), true);
tick();tick();assert.equal(opened,i);
assert.equal(sent,i);assert.deepEqual([...bag.querySelectorAll('.picked')].map(e=>e.dataset.uid),['0']);
bag.firstChild.remove();$('#shop-kafra').textContent=String(10+65*i);$('#shop-total').textContent='';
assert.equal(tick(),true);assert.equal(shop.hidden,true);assert.equal(tick(),false);
}
reset();stock();tick();tick();bag.firstChild.click();tick();assert.equal(config.enabled,true);assert.equal(config.autoSellEnabled,true);assert.equal(sent,2);
function start(limit){
  config.enabled=true;reset();stock();shop.hidden=true;dialog.hidden=true;
  $('#shop-total').textContent='';$('#ro-sale-on').checked=true;
  $('#ro-sale-tier').value=limit;apply();tick();tick();tick();
}
start('5');assert.equal(opened,2);assert.equal(shop.hidden,true);
start('');
assert.equal(config.enabled, true);
assert.equal($('#ro-sale-on').checked, true);
assert.equal(opened, 2);
assert.match($('#ro-sale output').textContent, /T 級上限/);
$('[data-quality="1"]').checked = false;
start('6');
assert.equal(config.enabled, true);
assert.equal($('#ro-sale-on').checked, true);
assert.equal(opened, 2);
assert.match($('#ro-sale output').textContent, /品質/);
$('[data-quality="1"]').checked = true;
start('6');$('#npc-text').textContent='1 件物品，66 卡普拉點數 賣給我如何？';
tick();assert.equal(config.enabled,true);assert.equal(config.autoSellEnabled,true);assert.equal(sent,2);
start('6');
$('#npc-name').textContent='礦石商人';
$('#npc-text').textContent='1 件物品，65 卡普拉點數 賣給我如何？';
tick();
assert.equal(sent,2);
$('#npc-name').textContent='裝備商人';
start('6');$('#npc-text').textContent='1 件物品，65 卡普拉點數 賣給我如何？';
bag.firstChild.dataset.uid='different';tick();assert.equal(config.enabled,true);assert.equal(config.autoSellEnabled,true);assert.equal(sent,2);
start('10');$('#npc-text').textContent='2 件物品，130 卡普拉點數 賣給我如何？';
tick();tick();assert.equal(sent,3);
const setEpicOffer = warningCount => {
  $('#npc-text').innerHTML = '1 件物品，<b>65 卡普拉點數</b> 賣給我如何？<br>' +
    '<span class="warn-note">當中有 ' + warningCount + ' 件是史詩或傳說物品。</span>';
};
$('[data-quality="1"]').checked = false;
$('[data-quality="3"]').checked = true;
start('6');
setEpicOffer(2);
tick();
assert.equal(config.enabled, true);
assert.equal(config.autoSellEnabled, true);
assert.equal(sent, 3);
start('6');
setEpicOffer(1);
assert.deepEqual([...bag.querySelectorAll('.picked')].map(e => e.dataset.uid), ['9']);
tick();
tick();
assert.equal(sent, 4);
start('6');
setEpicOffer(1);
const previousCancellations = cancelled;
$('#ro-sale-tier').value = '8';
apply();
assert.equal(cancelled, previousCancellations + 1);
assert.equal(shop.hidden, true);
assert.equal(sent, 4);
assert.equal($('#ro-sale-on').checked, true);
assert.equal(config.enabled, true);
assert.equal(savedSettings.autoSellEnabled, true);
assert.deepEqual(savedSettings.autoSellQualities, [3]);
assert.equal(savedSettings.autoSellTier, 8);
$('#ro-sale-on').checked = false;
apply();
assert.equal(config.enabled, true);
assert.equal(savedSettings.autoSellEnabled, false);
assert.equal(tick(), false);
$('#ro-sale-on').checked = true;
apply();
assert.equal(config.enabled, true);
assert.equal(savedSettings.autoSellEnabled, true);
console.log('PASS missing filters and an in-progress edit preserve both switches');
console.log('PASS HANS epic quote with exact warning and rejection of mismatched warning');
console.log('PASS native Tier overrides shop name, handles 改³, restores filters, and excludes unknown tiers');
console.log('PASS job-restricted but unlocked gear is sold; genuinely locked gear is kept');
console.log('PASS stale details, mismatch, and two-step sale');
console.log('PASS disabled, startup, return, protection, single submission, manual selection');
