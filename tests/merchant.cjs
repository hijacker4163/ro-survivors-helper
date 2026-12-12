const {JSDOM}=require('jsdom'), assert=require('node:assert/strict');
const src=require('fs').readFileSync('ro-survivors-helper.user.js','utf8');
const code=src.slice(src.indexOf('// HANS merchant'),src.indexOf('  function handleEnterMap()'));
const dom=new JSDOM(`<div id="ro-sale"><input type="checkbox" id="ro-sale-on"><input type="checkbox" data-quality="1" checked><input type="checkbox" data-quality="3"><input id="ro-sale-tier" value="6"><output></output></div>
<button id="lobby-prompt">和裝備商人交談 空白鍵</button>
<div class="shop-window" hidden><div class="ro-title">裝備商人</div><div id="shop-sell"><div id="shop-filters"><b class="active" data-f="all"></b></div>
<div id="shop-quality"><button class="q-chip" data-q="1">優良 1</button><button class="q-chip" data-q="3">史詩 1</button></div>
<div id="shop-info"></div><div id="shop-items"></div><span id="shop-total"></span><span id="shop-kafra">10</span><button id="shop-sell-btn"></button><button id="shop-close"></button></div></div><div hidden id="npc-dialog"><div id="npc-name">礦石商人</div><div id="npc-text">1 件物品，65 卡普拉點數 賣給我如何？</div><div id="npc-options"><button class="primary">販賣</button></div></div>`);
const {document,HTMLElement}=dom.window;
Object.defineProperty(HTMLElement.prototype,'innerText',{get(){return this.textContent}});
HTMLElement.prototype.getClientRects=function(){return this.hidden?[]:[{}]};
const $=s=>document.querySelector(s),shop=$('.shop-window'), bag=$('#shop-items'),config={enabled:true};
let sent=0, opened=0;
const dialog=$('#npc-dialog');
global.MutationObserver=dom.window.MutationObserver;
$('#lobby-prompt').onclick=()=>shop.hidden=false;
$('#shop-close').onclick=()=>shop.hidden=true;
$('#shop-sell-btn').onclick=()=>{opened++;dialog.hidden=false};
$('#npc-options button').onclick=()=>{sent++;dialog.hidden=true};
const [tick,reset]=Function('document','config','getComputedStyle','setControllerEnabled',code+";return [merchantTick,()=>sale={phase:'ready'}]")(document,config,()=>({visibility:'visible'}),v=>config.enabled=v);
function stock(){
bag.innerHTML=['q1','q1 worn','q1 locked','q4','q1','q1','q1','q1','q1','q3'].map((c,i)=>`<div class="item-cell shop-cell ${c}" data-uid="${i}" ${i===4?'data-card="1"':''}><img src="assets/items/1420.png">${i===5?'<span>+8</span>':''}<span class="price">65</span></div>`).join('');
for(const e of bag.children)e.onclick=()=>{
  e.classList.toggle('picked');
  const id=Number(e.dataset.uid);
  if(id!==8) $('#shop-info').textContent='長角槍・二章'+(id===6?'T10':id===7?'未知':'T6')+'（INT 智力） · '+(id===9?'史詩':'優良')+' · 65 卡普拉點數';
  const n=bag.querySelectorAll('.picked').length;
  $('#shop-total').textContent=n?'已選 '+n+' 個 · '+(65*n)+' 卡普拉點數':'';
};
}
assert.equal(tick(),false);
$('#ro-sale-on').checked=true;
for(let i=1;i<=2;i++){
reset();stock();tick();tick();tick();
assert.equal(opened,i);assert.equal(sent,i-1);
tick();tick();assert.equal(opened,i);
assert.equal(sent,i);assert.deepEqual([...bag.querySelectorAll('.picked')].map(e=>e.dataset.uid),['0']);
bag.firstChild.remove();$('#shop-kafra').textContent=String(10+65*i);$('#shop-total').textContent='';
assert.equal(tick(),true);assert.equal(shop.hidden,true);assert.equal(tick(),false);
}
reset();stock();tick();tick();bag.firstChild.click();tick();assert.equal(config.enabled,false);assert.equal(sent,2);
function start(limit){
  config.enabled=true;reset();stock();shop.hidden=true;dialog.hidden=true;
  $('#shop-total').textContent='';$('#ro-sale-on').checked=true;
  $('#ro-sale-tier').value=limit;tick();tick();tick();
}
start('5');assert.equal(opened,2);assert.equal(shop.hidden,true);
start('');assert.equal(config.enabled,false);assert.equal(opened,2);
start('6');$('#npc-text').textContent='1 件物品，66 卡普拉點數 賣給我如何？';
tick();assert.equal(config.enabled,false);assert.equal(sent,2);
start('6');$('#npc-text').textContent='1 件物品，65 卡普拉點數 賣給我如何？';
bag.firstChild.dataset.uid='different';tick();assert.equal(config.enabled,false);assert.equal(sent,2);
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
assert.equal(config.enabled, false);
assert.equal(sent, 3);
start('6');
setEpicOffer(1);
assert.deepEqual([...bag.querySelectorAll('.picked')].map(e => e.dataset.uid), ['9']);
tick();
tick();
assert.equal(sent, 4);
console.log('PASS HANS epic quote with exact warning and rejection of mismatched warning');
console.log('PASS tier, unknown, stale, mismatch, two-step sale');
console.log('PASS disabled, startup, return, protection, single submission, manual selection');
