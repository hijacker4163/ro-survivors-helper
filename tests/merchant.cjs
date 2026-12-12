const {JSDOM}=require('jsdom'), assert=require('node:assert/strict');
const src=require('fs').readFileSync('ro-survivors-helper.user.js','utf8');
const code=src.slice(src.indexOf('// HANS merchant'),src.indexOf('  function handleEnterMap()'));
const dom=new JSDOM(`<div id="ro-sale"><input type="checkbox" id="ro-sale-on"><input type="checkbox" data-quality="1" checked><output></output></div>
<button id="lobby-prompt">和裝備商人交談 空白鍵</button>
<div class="shop-window" hidden><div class="ro-title">裝備商人</div><div id="shop-sell"><div id="shop-filters"><b class="active" data-f="all"></b></div>
<div id="shop-quality"><button class="q-chip" data-q="1">優良 1</button></div>
<div id="shop-items"></div><span id="shop-total"></span><span id="shop-kafra">10</span><button id="shop-sell-btn"></button><button id="shop-close"></button></div></div>`);
const {document,HTMLElement}=dom.window;
Object.defineProperty(HTMLElement.prototype,'innerText',{get(){return this.textContent}});
HTMLElement.prototype.getClientRects=function(){return this.hidden?[]:[{}]};
const $=s=>document.querySelector(s),shop=$('.shop-window'), bag=$('#shop-items'),config={enabled:true};
let sent=0;
$('#lobby-prompt').onclick=()=>shop.hidden=false;
$('#shop-close').onclick=()=>shop.hidden=true;
$('#shop-sell-btn').onclick=()=>sent++;
const [tick,reset]=Function('document','config','getComputedStyle','setControllerEnabled',code+";return [merchantTick,()=>sale={phase:'ready'}]")(document,config,()=>({visibility:'visible'}),v=>config.enabled=v);
function stock(){
bag.innerHTML=['q1','q1 worn','q1 locked','q4','q1','q1'].map((c,i)=>`<div class="item-cell shop-cell ${c}" data-uid="${i}" ${i===4?'data-card="1"':''}><img src="assets/items/1420.png">${i===5?'<span>+8</span>':''}<span class="price">65</span></div>`).join('');
for(const e of bag.children)e.onclick=()=>{e.classList.add('picked');$('#shop-total').textContent='已選 1 個 · 65 卡普拉點數'};
}
assert.equal(tick(),false);
$('#ro-sale-on').checked=true;
for(let i=1;i<=2;i++){
reset();stock();tick();tick();tick();tick();
assert.equal(sent,i);assert.deepEqual([...bag.querySelectorAll('.picked')].map(e=>e.dataset.uid),['0']);
bag.firstChild.remove();$('#shop-kafra').textContent=String(10+65*i);$('#shop-total').textContent='';
assert.equal(tick(),true);assert.equal(shop.hidden,true);assert.equal(tick(),false);
}
reset();stock();tick();tick();bag.firstChild.click();tick();assert.equal(config.enabled,false);assert.equal(sent,2);
console.log('PASS disabled, startup, return, protection, single submission, manual selection');
