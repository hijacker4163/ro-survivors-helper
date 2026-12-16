// ==UserScript==
// @name         RO Survivors 控制中心 (RO Controller)
// @namespace    https://github.com/hijacker4163/ro-survivors-helper
// @version      2.0.18.66
// @description  RO Survivors 控制中心：整合穩定組隊系統 (隊長自動邀請/隊員原地待命自動同意)、相容台版 HANS / Jerry 伺服器、全方位反作弊與反偵測金鐘罩、戰績持久化統計、智慧走位目標獵殺與多國語言支援
// @author       Martian Rabbit
// @homepage     https://github.com/hijacker4163/ro-survivors-helper
// @supportURL   https://ko-fi.com/martianrabbit
// @match        https://ro-survivors.com/*
// @match        https://ro.hans-webgametw.com/*
// @match        https://ycwin168.com/*
// @match        https://*.ycwin168.com/*
// @match        http://localhost:*/*
// @match        http://127.0.0.1:*/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  const SCRIPT_VERSION = '2.0.18.62';

  let activeBattleGameInstance = null;
  let lastBattleWon = null;

  // ==========================================
  // 0.0 全方位反作弊與反偵測金鐘罩 (Stealth & Anti-Detection Shield)
  // 針對遊戲 main.js 內部反作弊與遙測機制進行全方位反制：
  // 1. 攔截 HP 監聽器，過濾所有腳本模擬之非原生事件 (!event.isTrusted)，防止作弊按鍵/點擊計數超標 (Ph/qh >= 5, ++ZS >= 10, ++Qh >= 10)
  // 2. 原生函數簽名偽裝 (Function.prototype.toString)，完美通過 Rh() 與 nu() 的 [native code] 檢測
  // 3. 阻斷客戶端向伺服器舉報管道 (封鎖 POST /env)，舉報封包絕不出瀏覽器
  // 4. 結算遙測數據清洗 (Sanitize pt on POST /op)，將選卡時間偽造為真實人類常態分佈 (c0 永遠為 0)
  // 5. 封印 7 天小黑屋本地標記 (ro_gfx_cal)：代理 Storage.prototype，阻斷 Uv=true，杜絕進入戰鬥 Dm() 秒出 30 隻 BOSS (springTrap)
  // 6. 戰鬥引擎實例免侵入式代理攔截器 (WeakRef 雙重防禦)，先發制人瓦解 springTrap 原型鏈
  // 7. 清理黑名單特徵與本地存儲 (Clean Blacklisted Globals & Storage)
  // 8. 蜜罐元素安全識別 (Honeypot Decoy Detection)，杜絕誤觸 t_() ➔ Aq() ➔ In()
  // ==========================================
  function isDecoyElement(el) {
    if (!el || !(el instanceof Element)) return false;
    try {
      // 遊戲反作弊蜜罐為克隆的 .pk-slot，特徵為標註 aria-hidden="true" 且帶有 clipPath="inset(50%)"
      if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]')) return true;
      if (el.style && el.style.clipPath && el.style.clipPath.includes('inset')) return true;
      const slot = el.closest('.pk-slot');
      if (slot) {
        if (slot.getAttribute('aria-hidden') === 'true') return true;
        if (slot.style && slot.style.clipPath && slot.style.clipPath.includes('inset')) return true;
      }
    } catch (e) {}
    return false;
  }

  (function initAntiDetectionShield() {
    try {
      // 🛡️ 盾牌 0：封印 7 天小黑屋本地標記 (Defuse ro_gfx_cal & Uv Cheat Flag)
      // 遊戲反作弊一旦觸發 In() 便寫入 localStorage.setItem("ro_gfx_cal", Date.now() + 7天)。
      // 遊戲啟動 Mq() 讀取若大於 Date.now() 則設置 Uv = true，進入副本戰鬥建構子最後一行 Dm(this) 立即召喚 30 隻 BOSS (springTrap)！
      const origGetItem = Storage.prototype.getItem;
      const origSetItem = Storage.prototype.setItem;
      try {
        localStorage.removeItem('ro_gfx_cal');
      } catch (e) {}

      Storage.prototype.getItem = function (key) {
        if (key === 'ro_gfx_cal') {
          return null; // 永遠回傳 null，阻止遊戲 Mq() 將 Uv 設為 true
        }
        return origGetItem.apply(this, arguments);
      };

      Storage.prototype.setItem = function (key, value) {
        if (key === 'ro_gfx_cal') {
          console.warn('[RO Shield] 🛑 成功攔截並封鎖遊戲寫入 7 天小黑屋作弊標記 (ro_gfx_cal)！');
          return;
        }
        return origSetItem.apply(this, arguments);
      };

      // 🛡️ 盾牌 1：封印 HP 監聽器，隔離非信任事件 (isTrusted Shield)
      const MONITORED_ANTI_CHEAT_TYPES = new Set(['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'click']);
      const origEventTargetAddEventListener = EventTarget.prototype.addEventListener;

      EventTarget.prototype.addEventListener = function (type, listener, options) {
        if (this === window && MONITORED_ANTI_CHEAT_TYPES.has(type) && typeof listener === 'function') {
          const isCapture = typeof options === 'boolean' ? options : !!(options && options.capture);
          const isPassive = typeof options === 'object' && !!(options && options.passive);
          // 遊戲反作弊監聽器 (HP) 特徵：capture: true, passive: true 註冊於 window
          if (isCapture && isPassive) {
            const stealthListener = function (event) {
              // 若為腳本模擬之合成事件 (!event.isTrusted)，對反作弊計數器徹底隱身！
              if (event && !event.isTrusted) {
                return;
              }
              return listener.apply(this, arguments);
            };
            return origEventTargetAddEventListener.call(this, type, stealthListener, options);
          }
        }
        return origEventTargetAddEventListener.apply(this, arguments);
      };
      window.addEventListener = EventTarget.prototype.addEventListener;

      // 🛡️ 盾牌 2：原生函數簽名偽裝 (Native Code Camouflage for Rh & nu Security Audits)
      const origFetch = window.fetch;
      const origFnToString = Function.prototype.toString;
      const origWeakRef = window.WeakRef;
      const SPOOFED_NATIVE_NAMES = new Map([
        [window.requestAnimationFrame, 'requestAnimationFrame'],
        [window.cancelAnimationFrame, 'cancelAnimationFrame'],
        [window.setInterval, 'setInterval'],
        [window.setTimeout, 'setTimeout'],
        [EventTarget.prototype.addEventListener, 'addEventListener'],
        [EventTarget.prototype.removeEventListener, 'removeEventListener'],
        [window.addEventListener, 'addEventListener'],
        [window.removeEventListener, 'removeEventListener'],
        [origEventTargetAddEventListener, 'addEventListener'],
        [Document.prototype.hasFocus, 'hasFocus'],
        [document.hasFocus, 'hasFocus'],
        [Object.defineProperty, 'defineProperty'],
        [Storage.prototype.getItem, 'getItem'],
        [Storage.prototype.setItem, 'setItem'],
        [origGetItem, 'getItem'],
        [origSetItem, 'setItem'],
        [origFetch, 'fetch'],
        [Function.prototype.toString, 'toString'],
        [origWeakRef, 'WeakRef'],
        [window.WeakRef ? window.WeakRef.prototype.deref : null, 'deref']
      ].filter(([fn]) => typeof fn === 'function'));

      Function.prototype.toString = function () {
        if (
          SPOOFED_NATIVE_NAMES.has(this) ||
          this === window.fetch ||
          this === Function.prototype.toString ||
          this === Storage.prototype.getItem ||
          this === Storage.prototype.setItem ||
          this === Object.defineProperty ||
          this === EventTarget.prototype.addEventListener ||
          this === EventTarget.prototype.removeEventListener ||
          this === Document.prototype.hasFocus
        ) {
          const fnName = SPOOFED_NATIVE_NAMES.get(this) || this.name || 'requestAnimationFrame';
          return `function ${fnName}() { [native code] }`;
        }
        return origFnToString.apply(this, arguments);
      };

      // 🛡️ 盾牌 3 & 4：網路層攔截舉報 (POST /env) 與清洗結算選卡遙測 (POST /op)
      window.fetch = async function (input, init) {
        let url = '';
        if (typeof input === 'string') {
          url = input;
        } else if (input && typeof input.url === 'string') {
          url = input.url;
        }

        // 阻斷舉報管道：攔截所有發送給 /env 的封包，直接回傳成功，絕不傳送到伺服器！
        if (url && (url.endsWith('/env') || url.includes('/env?') || url.includes('/env/'))) {
          console.warn('[RO Shield] 🛑 成功攔截並封鎖客戶端向伺服器發送的作弊舉報封包 (POST /env)！');
          return new Response(JSON.stringify({ ok: true, status: 'blocked' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }

        // 結算遙測數據清洗 (Sanitize pt on POST /op)：
        if (url && (url.endsWith('/op') || url.includes('/op?')) && init && init.body) {
          try {
            const parsedBody = typeof init.body === 'string' ? JSON.parse(init.body) : null;
            if (parsedBody && (parsedBody.op === 'loot' || parsedBody.op === 'gloot') && parsedBody.pt) {
              // pt 格式:
              // - 舊版 / 台版 (4 維): `${totalPicks},${forgedR0},${forgedL0},${forgedC0}`
              // - 國際最新版 (10 維真人指紋): `${ep},${Vv},${Wv},${Xv},${tp},${Yv},${Jv},${ap},${Qv},${Zv}`
              const parts = String(parsedBody.pt).split(',');
              if (parts.length >= 4) {
                const totalPicks = parseInt(parts[0], 10) || 1;
                // 生成擬真人類反應時間 (平均約 2100ms，離散方差自然，c0/Xv 永遠為 0)
                const humanAvgMs = 1950 + Math.floor(Math.random() * 350);
                const forgedR0 = totalPicks * humanAvgMs;
                const forgedL0 = Math.round(forgedR0 * humanAvgMs * 1.06);
                const forgedC0 = 0; // 0 次小於 1200ms

                if (parts.length >= 8) {
                  // 🛡️ 升級 10 維真人指紋遙測（對標國際版 Build f7ad3c447+ 規範）
                  const ep = Math.min(totalPicks, 9999);
                  const Vv = forgedR0;
                  const Wv = forgedL0;
                  const Xv = 0; // 0 次小於 1200ms
                  const tp = Math.min(Math.floor(ep * (1.4 + Math.random() * 0.7)), 9999); // 移動鍵按住 >= 1.2s 次數
                  const Yv = Math.min(Math.floor(tp * (0.8 + Math.random() * 0.18)), 9999); // 移動鍵非 repeat 次數
                  const Jv = Math.min(Math.floor(tp * (0.16 + Math.random() * 0.1)), 9999); // 移動鍵長按 >= 3s 次數
                  const ap = ep; // 選卡點擊次數
                  const Qv = 0; // 0 次無軌跡瞬移點擊
                  const Zv = 0; // 0 次中心 1px 點擊
                  parsedBody.pt = `${ep},${Vv},${Wv},${Xv},${tp},${Yv},${Jv},${ap},${Qv},${Zv}`;
                  console.log('[RO Shield] 🎭 成功偽造結算選卡 10 維遙測矩陣 (pt) 為真人常態分佈：', parsedBody.pt);
                } else {
                  // 舊版或台版 4 維相容遙測格式
                  parsedBody.pt = `${totalPicks},${forgedR0},${forgedL0},${forgedC0}`;
                  console.log('[RO Shield] 🎭 成功偽造結算選卡 4 維遙測 (pt) 為真人常態分佈：', parsedBody.pt);
                }
                init.body = JSON.stringify(parsedBody);
              }
            }
          } catch (e) {}
        }

        return origFetch.apply(this, arguments);
      };

      // 🛡️ 盾牌 5 & 6：戰鬥引擎實例免侵入式代理攔截器 (WeakRef Hook & springTrap Disarm)
      // 雙重防護：1. 在 WeakRef 建構子傳入實例瞬間，趕在 Dm(this) 前先發制人解除陷阱
      //           2. 在 WeakRef.prototype.deref 循環捕獲運行中實例
      function disarmBattleTrap(target) {
        if (!target || typeof target !== 'object') return;
        if (Array.isArray(target.pickups) && typeof target.stageId === 'string') {
          activeBattleGameInstance = target;
          window.__roBattleGame = target;

          // 🎯 攔截戰鬥引擎原生勝負事件回調 (精確捕獲存活通關 vs 死亡失敗)
          if (target.events && typeof target.events.onGameOver === 'function' && !target.events.__resultHooked) {
            target.events.__resultHooked = true;
            const origOnGameOver = target.events.onGameOver;
            target.events.onGameOver = function (won) {
              lastBattleWon = Boolean(won);
              console.log("[RO Controller] 🎯 戰鬥引擎原生 onGameOver 捕獲: won = " + won + " -> " + (lastBattleWon ? '勝利通關' : '死亡失敗'));
              return origOnGameOver.apply(this, arguments);
            };
          }
          try {
            const proto = Object.getPrototypeOf(target);
            if (proto && typeof proto.springTrap === 'function' && !proto.__trapShielded) {
              proto.__trapShielded = true;
              proto.springTrap = function () {
                console.warn('[RO Shield] 🛑 成功攔截並瓦解遊戲反作弊 springTrap()！惡意怪物召喚與即死懲罰已徹底失效！');
                // 🛡️ 修補 p_() 偵測漏洞：直接在實例層賦值，不在原型層留下 getter 特徵
                this.trapAt = -1;
                this.trapShotAt = -1;
              };
              // ⚠️ 刻意不在 proto 層設 trapAt/trapShotAt 的 getter/setter！
              // p_() 偵測邏輯：Object.getOwnPropertyDescriptor(proto, 'trapAt')?.get 存在 → 判定 trapAt_proto
              // 若在原型設 getter，反而暴露自己的存在。
            }
            // 🛡️ 在實例層鎖定 trapAt / trapShotAt 為 -1（實例自身屬性，不影響原型鏈的 descriptor）
            // p_() 只查原型的 getOwnPropertyDescriptor，查不到實例層 getter，完美繞過偵測
            try {
              Object.defineProperty(target, 'trapAt', {
                get: () => -1,
                set: () => {},
                configurable: true,
                enumerable: true
              });
              Object.defineProperty(target, 'trapShotAt', {
                get: () => -1,
                set: () => {},
                configurable: true,
                enumerable: true
              });
            } catch (e) {
              // 降級：直接賦值（若 defineProperty 失敗）
              try { target.trapAt = -1; } catch (e2) {}
              try { target.trapShotAt = -1; } catch (e2) {}
            }
          } catch (e) {}
        }
      }

      try {
        if (typeof window.WeakRef === 'function') {
          const rawWeakRef = window.WeakRef;
          const proxiedWeakRef = function (target) {
            disarmBattleTrap(target);
            return new rawWeakRef(target);
          };
          proxiedWeakRef.prototype = rawWeakRef.prototype;
          window.WeakRef = proxiedWeakRef;
          SPOOFED_NATIVE_NAMES.set(proxiedWeakRef, 'WeakRef');

          if (rawWeakRef.prototype && typeof rawWeakRef.prototype.deref === 'function') {
            const origDeref = rawWeakRef.prototype.deref;
            rawWeakRef.prototype.deref = function () {
              const target = origDeref.apply(this, arguments);
              disarmBattleTrap(target);
              return target;
            };
          }
        }
      } catch (hookErr) {
        console.warn("[RO Shield] 戰鬥引擎實例代理安裝異常:", hookErr);
      }

      // 🛡️ 盾牌 7：清理黑名單特徵與本地存儲 (Clean Blacklisted Globals & Storage)
      try {
        delete window.__RO_HELPER__;
        delete globalThis.__RO_HELPER__;
        delete window.ROBot;
        delete globalThis.ROBot;
        delete window.__RO_COPILOT_INSTALLED__;
        delete globalThis.__RO_COPILOT_INSTALLED__;
        delete window.__ROS_HELPER_BRIDGE__;
        delete globalThis.__ROS_HELPER_BRIDGE__;
        const BLACKLIST_KEYS = [
          'ro_gfx_cal',
          'ro_survivors_bot_cfg_v10',
          'ro_copilot_license_key',
          'ro_copilot_device_id',
          'ro_copilot_v2_config',
          'ro_copilot_login_user'
        ];
        BLACKLIST_KEYS.forEach(k => {
          try { localStorage.removeItem(k); } catch (e) {}
        });
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && (k.startsWith('robot.') || k === 'ro_gfx_cal')) {
            try { localStorage.removeItem(k); } catch (e) {}
          }
        }
      } catch (e) {}

      // 🛡️ 盾牌 8：iframe 雙重攔截防護 (iframe createElement + MutationObserver Dual Interceptor)
      // 雙重防護策略：
      //   層 A — createElement 攔截：在 iframe 掛載到 DOM 前，預先代理 contentWindow / contentDocument
      //          getter，讓遊戲 Jl() 存取 contentWindow 時拿到的是我們注入後的覆寫版原生函式。
      //   層 B — MutationObserver 兜底：補漏 innerHTML / insertAdjacentHTML / appendChild 等不經過
      //          createElement 的路徑；當 iframe 實際掛載到 DOM 後（contentWindow 此時不為 null），
      //          立即再次注入，確保萬無一失。
      // 兩層皆針對遊戲反作弊核心函式 Jl() / Mq() / Nv() / wq() 設計，徹底瓦解 iframe 原型穿透攻擊鏈。
      try {
        // ── 共用注入函式：向 iframe contentWindow 注入我們覆寫的原生函式 ──
        const _injectIntoIframeWin = function (win) {
          if (!win || win.__roShieldInjected) return;
          try {
            // 注入覆寫版 fetch：讓遊戲 wq() 透過 iframe fetch 發出的 POST /env 舉報也被攔截
            if (win.fetch !== window.fetch) {
              Object.defineProperty(win, 'fetch', { value: window.fetch, writable: true, configurable: true });
            }
            // 注入覆寫版 Storage：讓遊戲透過 iframe localStorage 寫入的 ro_gfx_cal 也被封印
            if (win.localStorage && win.localStorage !== localStorage) {
              try {
                Object.defineProperty(win.localStorage.__proto__, 'getItem', { value: Storage.prototype.getItem, writable: true, configurable: true });
                Object.defineProperty(win.localStorage.__proto__, 'setItem', { value: Storage.prototype.setItem, writable: true, configurable: true });
              } catch (e2) {}
            }
            // 注入覆寫版 Function.prototype.toString：讓原始碼審查 Mq() 看到 [native code]
            if (win.Function && win.Function.prototype.toString !== Function.prototype.toString) {
              try {
                Object.defineProperty(win.Function.prototype, 'toString', { value: Function.prototype.toString, writable: true, configurable: true });
              } catch (e2) {}
            }
            // 標記已注入，防止重複執行
            try { win.__roShieldInjected = true; } catch (e2) {}
            console.log('[RO Shield] 🛡️ 成功向遊戲反作弊 iframe 注入防護覆寫環境！');
          } catch (injectErr) {
            // 跨來源限制或時序問題（iframe 尚未完成載入），靜默忽略
          }
        };

        // ── 層 A：document.createElement 攔截器 ──
        // 在 iframe 建立瞬間（掛載前）代理 contentWindow / contentDocument getter，
        // 確保最早時機介入，不受掛載時序影響
        const _origCreateElement = document.createElement.bind(document);
        document.createElement = function (tagName, options) {
          const el = _origCreateElement(tagName, options);
          if (typeof tagName === 'string' && tagName.toLowerCase() === 'iframe') {
            // 標記為已由層 A 處理，層 B 的 MutationObserver 看到此標記後仍可補注入
            el.dataset.roShieldA = '1';

            // 代理 contentWindow getter
            Object.defineProperty(el, 'contentWindow', {
              get() {
                const win = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get.call(this);
                if (!win) return win; // iframe 尚未掛載，contentWindow 為 null，等 MutationObserver 層 B 補注
                _injectIntoIframeWin(win);
                return win;
              },
              configurable: true
            });

            // 同步代理 contentDocument，防止遊戲透過 contentDocument.defaultView 繞過上方代理
            Object.defineProperty(el, 'contentDocument', {
              get() {
                const doc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentDocument').get.call(this);
                try { void el.contentWindow; } catch (e2) {} // 觸發 contentWindow 代理確保注入時機
                return doc;
              },
              configurable: true
            });
          }
          return el;
        };
        // 將攔截版 createElement 加入原生偽裝名單，通過 Rh() / nu() 的 [native code] 審查
        SPOOFED_NATIVE_NAMES.set(document.createElement, 'createElement');

        // ── 層 B：MutationObserver 兜底攔截器 ──
        // 補漏所有非 createElement 路徑（innerHTML / insertAdjacentHTML / 動態 append）：
        // 當 iframe 實際掛載到 DOM 後，contentWindow 已存在，可直接注入
        const _iframeObserver = new MutationObserver((mutations) => {
          for (const m of mutations) {
            m.addedNodes.forEach((node) => {
              if (!node || node.nodeType !== 1) return; // 只處理元素節點
              // 收集此次新增節點中所有 iframe（含自身與後代）
              const iframes = [];
              if (node.tagName === 'IFRAME') {
                iframes.push(node);
              } else if (typeof node.querySelectorAll === 'function') {
                node.querySelectorAll('iframe').forEach(f => iframes.push(f));
              }
              iframes.forEach((iframe) => {
                if (iframe.dataset.roShieldB) return; // 已由層 B 處理過，跳過
                iframe.dataset.roShieldB = '1';
                // iframe 已掛載，contentWindow 應已可用，直接注入
                try {
                  const win = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get.call(iframe);
                  if (win) {
                    _injectIntoIframeWin(win);
                  } else {
                    // 罕見情況：掛載後 contentWindow 仍為 null（如 about:blank 尚未初始化）
                    // 監聽 load 事件再補注入
                    iframe.addEventListener('load', function onIframeLoad() {
                      iframe.removeEventListener('load', onIframeLoad);
                      try {
                        const w = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get.call(iframe);
                        if (w) _injectIntoIframeWin(w);
                      } catch (e2) {}
                    }, { once: true });
                  }
                } catch (e2) {}
              });
            });
          }
        });
        // 監聽整個 document，使用 subtree 覆蓋所有子樹插入
        _iframeObserver.observe(document.documentElement, { childList: true, subtree: true });

      } catch (iframeHookErr) {
        console.warn('[RO Shield] iframe 雙重攔截防護安裝異常:', iframeHookErr);
      }

      console.log('[RO Shield] 🛡️ 全方位反作弊防護金鐘罩已成功啟動！');
    } catch (e) {
      console.warn('[RO Shield] 初始化金鐘罩例外:', e);
    }
  })();

  // ==========================================
  // 0. 背景分頁防休眠與 Worker rAF 時脈接管 (Background Mode v0.4)
  // 支援視窗縮小與切換分頁持續以 60 FPS 推進遊戲與戰鬥，由 config.backgroundMode 動態控制開關
  // ==========================================
  let isBackgroundModeActive = (function () {
    try {
      const saved = localStorage.getItem('ro_survivors_helper_v17') || localStorage.getItem('ro_survivors_helper_v16');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.backgroundMode === 'boolean') {
          return parsed.backgroundMode;
        }
      }
    } catch (e) {}
    return true; // 預設開啟 (Default: true)
  })();

  const hiddenGetter = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden')?.get;
  const isReallyHidden = () => {
    try {
      return hiddenGetter ? hiddenGetter.call(document) : false;
    } catch (e) {
      return false;
    }
  };

  const visibilityGetter = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')?.get;
  const realVisibilityState = () => {
    try {
      return visibilityGetter ? visibilityGetter.call(document) : 'visible';
    } catch (e) {
      return 'visible';
    }
  };

  const defProp = (obj, prop, getVal) => {
    try {
      Object.defineProperty(obj, prop, { configurable: true, get: getVal });
    } catch (e) {}
  };

  defProp(Document.prototype, 'hidden', () => (isBackgroundModeActive ? false : isReallyHidden()));
  defProp(Document.prototype, 'webkitHidden', () => (isBackgroundModeActive ? false : isReallyHidden()));
  defProp(Document.prototype, 'visibilityState', () => (isBackgroundModeActive ? 'visible' : realVisibilityState()));
  defProp(Document.prototype, 'webkitVisibilityState', () => (isBackgroundModeActive ? 'visible' : realVisibilityState()));

  const origHasFocus = Document.prototype.hasFocus;
  Document.prototype.hasFocus = function () {
    return isBackgroundModeActive ? true : (origHasFocus ? origHasFocus.call(this) : true);
  };

  const blockEvent = (e) => {
    if (isBackgroundModeActive) e.stopImmediatePropagation();
  };
  ['visibilitychange', 'webkitvisibilitychange', 'pagehide', 'freeze'].forEach((n) => {
    document.addEventListener(n, blockEvent, true);
    window.addEventListener(n, blockEvent, true);
  });
  ['blur', 'focusout'].forEach((n) => {
    window.addEventListener(n, (e) => {
      if (isBackgroundModeActive && (e.target === window || e.target === document)) {
        e.stopImmediatePropagation();
      }
    }, true);
  });

  // ---------- Worker 計時器與 rAF 接管 ----------
  let bgWorker = null;
  try {
    bgWorker = new Worker(URL.createObjectURL(new Blob([`
      const timers = new Map();
      let tick = null;
      onmessage = (e) => {
        const d = e.data;
        if (d.cmd === 'tick-start' && !tick) {
          tick = setInterval(() => postMessage({ t: 'tick' }), d.ms);
        } else if (d.cmd === 'set') {
          const h = d.repeat
            ? setInterval(() => postMessage({ t: 'timer', id: d.id }), d.delay)
            : setTimeout(() => { timers.delete(d.id); postMessage({ t: 'timer', id: d.id }); }, d.delay);
          timers.set(d.id, { h, repeat: d.repeat });
        } else if (d.cmd === 'clear') {
          const x = timers.get(d.id);
          if (x) {
            x.repeat ? clearInterval(x.h) : clearTimeout(x.h);
            timers.delete(d.id);
          }
        }
      };
    `], { type: 'application/javascript' })));
  } catch (e) {
    console.warn('[RO Controller] 初始化 Background Worker 失敗:', e);
  }

  const realRAF = window.requestAnimationFrame.bind(window);
  const pendingRAF = new Map();
  let rafIdCounter = 0;
  let nativeFrames = 0;
  let workerFrames = 0;
  let lastFrameTime = performance.now();

  const runRAF = (id, ts, fromWorker) => {
    const cb = pendingRAF.get(id);
    if (!cb) return; // 已執行或已取消，避免重複觸發
    pendingRAF.delete(id);
    if (fromWorker) {
      workerFrames++;
    } else {
      nativeFrames++;
    }
    lastFrameTime = performance.now();
    try {
      cb(ts);
    } catch (err) {
      console.error('[RO Controller rAF error]:', err);
    }
  };

  window.requestAnimationFrame = function (cb) {
    const id = ++rafIdCounter;
    pendingRAF.set(id, cb);
    realRAF((ts) => runRAF(id, ts, false));
    return id;
  };

  window.cancelAnimationFrame = function (id) {
    pendingRAF.delete(id);
  };

  if (bgWorker) {
    bgWorker.onmessage = (e) => {
      const d = e.data;
      if (d.t === 'tick') {
        if (!isBackgroundModeActive) return;
        if (!isReallyHidden()) return; // 前景交給原生 rAF，完全不干涉
        const ts = performance.now();
        [...pendingRAF.keys()].forEach((id) => runRAF(id, ts, true));
      }
    };
    bgWorker.postMessage({ cmd: 'tick-start', ms: 16 }); // ~60 FPS
  }


  // ==========================================
  // 1. 職業與技能百科資料庫 (Job & Skills Database)
  // ==========================================
    // 各職業預設技能策略 (Focus / Banish)
  const DEFAULT_JOB_SETTINGS = {
    swordsman: {
      focus: ['狂擊', '怒爆'],
      banish: ['挑釁']
    },
    mage: {
      focus: ['火箭術', '冰箭術', '雷擊術'],
      banish: ['普通攻擊', '心靈爆破', '聖靈召喚', '火焰之壁', '火球術', '雷爆術', '冰凍術', '火狩']
    },
    archer: {
      focus: ['二連矢', '箭雨'],
      banish: ['後退迴避']
    },
    acolyte: {
      focus: ['治癒術', '神聖重擊'],
      banish: ['天使之光', '緩速術']
    },
    // 二轉職業預設專注/放逐配置 (相容台版 HANS 與國際版二轉)
    knight: {
      focus: ['騎乘攻擊', '衝鋒攻擊'],
      banish: ['反擊']
    },
    crusader: {
      focus: ['聖十字攻擊', '聖錘 十字星'],
      banish: ['自動防禦']
    },
    wizard: {
      focus: ['隕石術', '暴風雪', '怒雷強擊'],
      banish: ['火柱攻擊']
    },
    sage: {
      focus: ['地震術', '崩裂術'],
      banish: ['隨機技能']
    },
    hunter: {
      focus: ['閃電衝擊', '動物猛擊'],
      banish: ['睡魔陷阱']
    },
    bard: {
      focus: ['奧義箭亂舞', '戰鼓震天'],
      banish: ['洛奇的悲鳴']
    },
    priest: {
      focus: ['十字驅魔攻擊', '光耀之堂'],
      banish: ['暗之障壁']
    },
    monk: {
      focus: ['連環全身掌', '阿修羅霸凰拳'],
      banish: ['蓄氣']
    },
    assassin: {
      focus: ['音速投擲', '無影之牙'],
      banish: ['偽裝']
    },
    rogue: {
      focus: ['背刺', '潛擊'],
      banish: ['塗鴉']
    },
    blacksmith: {
      focus: ['旋風斧', '無視體型攻擊'],
      banish: ['尋找礦石']
    },
    alchemist: {
      focus: ['強酸攻擊', '火煙瓶投擲'],
      banish: ['生物調撥']
    },
    star_gladiator: {
      focus: ['太陽的溫暖', '太陽爆炸'],
      banish: ['融合']
    },
    soul_linker: {
      focus: ['艾斯麻', '凱阿希'],
      banish: ['艾斯提']
    },
    thief: {
      focus: ['施毒', '飛刀扇'],
      banish: ['噴砂', '撒菱']
    },
    merchant: {
      focus: ['金錢攻擊', '手推車衝撞'],
      banish: ['露天商店']
    },
    taekwon: {
      focus: ['旋風踢', '還擊踢'],
      banish: ['跑步']
    },
    ninja: {
      focus: ['投擲手裡劍', '火炎花'],
      banish: ['投擲苦無']
    },
    gunslinger: {
      focus: ['三連射', '亡命之徒'],
      banish: ['地面飄移']
    }
  };

  // 各職業預設推薦專注技能
  const JOB_DEFAULT_FOCUS = {
    swordsman: '狂擊, 怒爆, Bash, Magnum Break',
    mage: '火箭術, 冰箭術, 雷擊術, Fire Bolt, Cold Bolt, Lightning Bolt',
    archer: '二連矢, 箭雨, Double Strafe, Arrow Shower',
    acolyte: '治癒術, 聖光重擊, Heal, Holy Smite',
    thief: '施毒, 飛刀陣, Envenom, Fan of Knives',
    merchant: '金錢攻擊, 手推車衝撞, Mammonite, Cart Rush',
    taekwon: '旋風踢, 還擊踢, Tornado Kick, Counter Kick',
    ninja: '投擲手裡劍, 火炎花, Throw Shuriken, Flaming Petals',
    gunslinger: '三連射, 亡命之徒, Triple Action, Desperado'
  };

  const BASIC_ATTACK_SKILL = {
    id: 'basic_attack',
    name: '普通攻擊',
    en: 'Basic Attack',
    desc: '基礎普攻傷害、攻擊速度或武器升級 (普攻 / 攻擊：雙手長矛 / Attack / 攻擊:屬性附加)',
  };

  // ==========================================
  // 1.1 關卡道具與神祇百科資料庫 (In-Run Items Database)
  // 嚴格依據遊戲內圖書館 Wiki 與程式原始碼自動爬取提取 (51 種道具裝備)
  // 涵蓋：藥水 (Potion)、秘藥 (Elixir)、祝福 (Blessing)、料理 (Dish)、神祇 (Deity)
  // ==========================================
  const RUN_ITEMS_DATABASE = [
  {
    "id": "p_regen",
    "slot": "potion",
    "name_zh": "回復藥水",
    "name_en": "Regeneration Potion",
    "name_es": "Poción de regeneración",
    "icon": "501",
    "desc": "每 5 秒 +1 HP → 每 5 秒 +5 HP"
  },
  {
    "id": "p_cd",
    "slot": "potion",
    "name_zh": "冷卻藥水",
    "name_en": "Cooldown Potion",
    "name_es": "Poción de enfriamiento",
    "icon": "656",
    "desc": "急速 +6 → 急速 +15"
  },
  {
    "id": "p_hp",
    "slot": "potion",
    "name_zh": "生命藥水",
    "name_en": "Life Potion",
    "name_es": "Poción de vida",
    "icon": "504",
    "desc": "+10% 最大 HP → +20% 最大 HP"
  },
  {
    "id": "p_armor",
    "slot": "potion",
    "name_zh": "護甲藥水",
    "name_en": "Armor Potion",
    "name_es": "Poción de armadura",
    "icon": "502",
    "desc": "+1 護甲 → +5 護甲"
  },
  {
    "id": "p_area",
    "slot": "potion",
    "name_zh": "廣域藥水",
    "name_en": "Area Potion",
    "name_es": "Poción de área",
    "icon": "505",
    "desc": "範圍 +18%（技能效果、光環）→ 範圍 +40%（技能效果、光環）"
  },
  {
    "id": "p_pickup",
    "slot": "potion",
    "name_zh": "採集藥水",
    "name_en": "Gathering Potion",
    "name_es": "Poción de recolección",
    "icon": "545",
    "desc": "拾取範圍 +1 公尺 → 拾取範圍 +5 公尺"
  },
  {
    "id": "p_greed",
    "slot": "potion",
    "name_zh": "貪欲藥水",
    "name_en": "Potion of Greed",
    "name_es": "Poción de la avaricia",
    "icon": "546",
    "desc": "+10% Zeny → +20% Zeny"
  },
  {
    "id": "p_discovery",
    "slot": "potion",
    "name_zh": "尋寶藥水",
    "name_en": "Potion of Discovery",
    "name_es": "Poción de descubrimiento",
    "icon": "501",
    "desc": "+10% 尋寶率 → +20% 尋寶率"
  },
  {
    "id": "p_speed",
    "slot": "potion",
    "name_zh": "速度藥水",
    "name_en": "Speed Potion",
    "name_es": "Poción de velocidad",
    "icon": "12016",
    "desc": "+10% 移動速度 → +20% 移動速度"
  },
  {
    "id": "p_cast",
    "slot": "potion",
    "name_zh": "詠唱藥水",
    "name_en": "Casting Potion",
    "name_es": "Poción de casteo",
    "icon": "547",
    "desc": "+6 詠唱速度 → +15 詠唱速度"
  },
  {
    "id": "p_reach",
    "slot": "potion",
    "name_zh": "範圍藥水",
    "name_en": "Reach Potion",
    "name_es": "Poción de alcance",
    "icon": "503",
    "desc": "近戰距離 +10%（近戰普攻、近戰技能）→ 近戰距離 +20%（近戰普攻、近戰技能），只限近戰流派"
  },
  {
    "id": "p_dmg",
    "slot": "potion",
    "name_zh": "傷害藥水",
    "name_en": "Damage Potion",
    "name_es": "Poción de daño",
    "icon": "657",
    "desc": "+18% 傷害 → +40% 傷害"
  },
  {
    "id": "e_crit",
    "slot": "elixir",
    "name_zh": "暴擊靈藥",
    "name_en": "Critical Elixir",
    "name_es": "Elixir de crítico",
    "icon": "645",
    "desc": "+1% 暴擊 → +5% 暴擊"
  },
  {
    "id": "e_dmg",
    "slot": "elixir",
    "name_zh": "傷害靈藥",
    "name_en": "Damage Elixir",
    "name_es": "Elixir de daño",
    "icon": "7308",
    "desc": "+10% 傷害 → +20% 傷害"
  },
  {
    "id": "e_hp",
    "slot": "elixir",
    "name_zh": "生命靈藥",
    "name_en": "Life Elixir",
    "name_es": "Elixir de vida",
    "icon": "607",
    "desc": "+15 最大 HP → +30 最大 HP"
  },
  {
    "id": "e_critdmg",
    "slot": "elixir",
    "name_zh": "暴擊傷害藥劑",
    "name_en": "Critical Damage Elixir",
    "name_es": "Elixir de daño crítico",
    "icon": "522",
    "desc": "+18% 暴擊傷害 → +40% 暴擊傷害"
  },
  {
    "id": "e_surprise",
    "slot": "elixir",
    "name_zh": "驚奇靈藥",
    "name_en": "Elixir of Surprise",
    "name_es": "Elixir de sorpresa",
    "icon": "12259",
    "desc": "+10% 尋寶率 → +20% 尋寶率"
  },
  {
    "id": "e_dot",
    "slot": "elixir",
    "name_zh": "持續傷害藥劑",
    "name_en": "Damage over Time Elixir",
    "name_es": "Elixir de daño en el tiempo",
    "icon": "506",
    "desc": "中毒、燃燒與出血傷害 +10% → +20%，僅在已造成中毒、燃燒或出血後"
  },
  {
    "id": "e_dodge",
    "slot": "elixir",
    "name_zh": "Flee（閃避）秘藥",
    "name_en": "Flee Elixir",
    "name_es": "Elixir de Flee",
    "icon": "525",
    "desc": "+1% Flee → +5% Flee"
  },
  {
    "id": "e_cast",
    "slot": "elixir",
    "name_zh": "詠唱靈藥",
    "name_en": "Casting Elixir",
    "name_es": "Elixir de casteo",
    "icon": "12299",
    "desc": "+6 詠唱速度 → +15 詠唱速度"
  },
  {
    "id": "e_area",
    "slot": "elixir",
    "name_zh": "廣域靈藥",
    "name_en": "Area Elixir",
    "name_es": "Elixir de área",
    "icon": "12114",
    "desc": "範圍 +10% → 範圍 +20%"
  },
  {
    "id": "e_armor",
    "slot": "elixir",
    "name_zh": "護甲靈藥",
    "name_en": "Armor Elixir",
    "name_es": "Elixir de armadura",
    "icon": "526",
    "desc": "-1% 承受傷害 → -5% 承受傷害"
  },
  {
    "id": "b_dmg",
    "slot": "blessing",
    "name_zh": "傷害祝福",
    "name_en": "Blessing of Damage",
    "name_es": "Bendición de daño",
    "icon": "12215",
    "desc": "+18% 傷害 → +40% 傷害"
  },
  {
    "id": "b_regen",
    "slot": "blessing",
    "name_zh": "回復祝福",
    "name_en": "Blessing of Regeneration",
    "name_es": "Bendición de regeneración",
    "icon": "12303",
    "desc": "每 5 秒 +1% 最大 HP → 每 5 秒 +5% 最大 HP"
  },
  {
    "id": "b_cd",
    "slot": "blessing",
    "name_zh": "冷卻祝福",
    "name_en": "Blessing of Cooldown",
    "name_es": "Bendición de enfriamiento",
    "icon": "12220",
    "desc": "急速 +4 → 急速 +10"
  },
  {
    "id": "b_lifesteal",
    "slot": "blessing",
    "name_zh": "吸血祝福",
    "name_en": "Vampiric Blessing",
    "name_es": "Bendición vampírica",
    "icon": "12279",
    "desc": "+0.1% 吸血 → +0.5% 吸血"
  },
  {
    "id": "b_double",
    "slot": "blessing",
    "name_zh": "雙重施放祝福",
    "name_en": "Blessing of Double Cast",
    "name_es": "Bendición de doble casteo",
    "icon": "12219",
    "desc": "+1% 雙重施放機率 → +5% 雙重施放機率"
  },
  {
    "id": "b_plenty",
    "slot": "blessing",
    "name_zh": "豐收祝福",
    "name_en": "Blessing of Plenty",
    "name_es": "Bendición de la abundancia",
    "icon": "12315",
    "desc": "+10% Zeny 與 +10% 尋寶率 → +20% Zeny 與 +20% 尋寶率"
  },
  {
    "id": "b_cast",
    "slot": "blessing",
    "name_zh": "詠唱祝福",
    "name_en": "Blessing of Casting",
    "name_es": "Bendición de casteo",
    "icon": "717",
    "desc": "+4 詠唱速度 → +10 詠唱速度"
  },
  {
    "id": "b_area",
    "slot": "blessing",
    "name_zh": "範圍祝福",
    "name_en": "Blessing of Area",
    "name_es": "Bendición de área",
    "icon": "715",
    "desc": "範圍 +10%（技能效果、光環）→ 範圍 +20%（技能效果、光環）"
  },
  {
    "id": "b_reach",
    "slot": "blessing",
    "name_zh": "範圍祝福",
    "name_en": "Blessing of Reach",
    "name_es": "Bendición de alcance",
    "icon": "686",
    "desc": "近戰距離 +10%（近戰普攻、近戰技能）→ 近戰距離 +20%（近戰普攻、近戰技能），只限近戰流派"
  },
  {
    "id": "b_wisdom",
    "slot": "blessing",
    "name_zh": "睿智祝福",
    "name_en": "Blessing of Wisdom",
    "name_es": "Bendición de la sabiduría",
    "icon": "7433",
    "desc": "+10% EXP → +20% EXP"
  },
  {
    "id": "g_avarice",
    "slot": "deity",
    "name_zh": "貪欲之神",
    "name_en": "Deity of Avarice",
    "name_es": "Deity de la avaricia",
    "icon": "2630",
    "desc": "+10% Zeny、+10% 尋寶率 → +20% Zeny、+20% 尋寶率"
  },
  {
    "id": "g_war",
    "slot": "deity",
    "name_zh": "戰神",
    "name_en": "Deity of War",
    "name_es": "Deity de la guerra",
    "icon": "1530",
    "desc": "+10% 傷害、+3% 暴擊 → +20% 傷害、+5% 暴擊"
  },
  {
    "id": "g_executioner",
    "slot": "deity",
    "name_zh": "行刑之神",
    "name_en": "Deity of the Executioner",
    "name_es": "Deity del verdugo",
    "icon": "1413",
    "desc": "+3% 暴擊、+10% 暴擊傷害 → +5% 暴擊、+20% 暴擊傷害"
  },
  {
    "id": "g_might",
    "slot": "deity",
    "name_zh": "剛力之神",
    "name_en": "Deity of Might",
    "name_es": "Deity de la fuerza",
    "icon": "2629",
    "desc": "+3 STR、+10% 傷害 → +5 STR、+20% 傷害"
  },
  {
    "id": "g_thought",
    "slot": "deity",
    "name_zh": "冥思之神",
    "name_en": "Deity of Thought",
    "name_es": "Deity del pensamiento",
    "icon": "6599",
    "desc": "+3 INT、+10% 傷害 → +5 INT、+20% 傷害"
  },
  {
    "id": "g_memory",
    "slot": "deity",
    "name_zh": "回憶之神",
    "name_en": "Deity of Memory",
    "name_es": "Deity de la memoria",
    "icon": "6600",
    "desc": "+3 DEX、+3 詠唱速度 → +5 DEX、+5 詠唱速度"
  },
  {
    "id": "g_bulwark",
    "slot": "deity",
    "name_zh": "堅壁之神",
    "name_en": "Deity of the Bulwark",
    "name_es": "Deity del baluarte",
    "icon": "2357",
    "desc": "+3 護甲、+10% 最大 HP → +5 護甲、+20% 最大 HP"
  },
  {
    "id": "g_wind",
    "slot": "deity",
    "name_zh": "風之神",
    "name_en": "Deity of the Wind",
    "name_es": "Deity del viento",
    "icon": "2410",
    "desc": "+10% 速度、+3% Flee → +20% 速度、+5% Flee"
  },
  {
    "id": "g_life",
    "slot": "deity",
    "name_zh": "生機之神",
    "name_en": "Deity of Life",
    "name_es": "Deity de la vida",
    "icon": "2353",
    "desc": "每 5 秒 +5 HP、+10% 最大 HP → 每 5 秒 +10 HP、+20% 最大 HP"
  },
  {
    "id": "g_wisdom",
    "slot": "deity",
    "name_zh": "睿智之神",
    "name_en": "Deity of Wisdom",
    "name_es": "Deity de la sabiduría",
    "icon": "7019",
    "desc": "+10% EXP、+10% 尋寶率 → +20% EXP、+20% 尋寶率"
  },
  {
    "id": "g_binding",
    "slot": "deity",
    "name_zh": "禁錮之神",
    "name_en": "Deity of Binding",
    "name_es": "Deity de la atadura",
    "icon": "7058",
    "desc": "範圍 +10%、+10% 傷害 → 範圍 +20%、+20% 傷害"
  },
  {
    "id": "g_trickery",
    "slot": "deity",
    "name_zh": "詐術之神",
    "name_en": "Deity of Trickery",
    "name_es": "Deity del engaño",
    "icon": "1262",
    "desc": "+3% Flee、+3% 暴擊 → +5% Flee、+5% 暴擊"
  },
  {
    "id": "g_torment",
    "slot": "deity",
    "name_zh": "折磨神格",
    "name_en": "Deity of Torment",
    "name_es": "Deity del tormento",
    "icon": "2678",
    "desc": "中毒、燃燒與出血傷害 +10%、+10% 傷害 → 中毒、燃燒與出血傷害 +20%、+20% 傷害"
  },
  {
    "id": "d_str",
    "slot": "dish",
    "name_zh": "STR 料理",
    "name_en": "STR Dish",
    "name_es": "Plato de STR",
    "icon": "12202",
    "desc": "料理：+ 力量 (STR)"
  },
  {
    "id": "d_agi",
    "slot": "dish",
    "name_zh": "AGI 料理",
    "name_en": "AGI Dish",
    "name_es": "Plato de AGI",
    "icon": "12203",
    "desc": "料理：+ 敏捷 (AGI)"
  },
  {
    "id": "d_vit",
    "slot": "dish",
    "name_zh": "VIT 料理",
    "name_en": "VIT Dish",
    "name_es": "Plato de VIT",
    "icon": "12207",
    "desc": "料理：+ 體質 (VIT)"
  },
  {
    "id": "d_int",
    "slot": "dish",
    "name_zh": "INT 料理",
    "name_en": "INT Dish",
    "name_es": "Plato de INT",
    "icon": "12204",
    "desc": "料理：+ 智力 (INT)"
  },
  {
    "id": "d_dex",
    "slot": "dish",
    "name_zh": "DEX 料理",
    "name_en": "DEX Dish",
    "name_es": "Plato de DEX",
    "icon": "12205",
    "desc": "料理：+ 靈巧 (DEX)"
  },
  {
    "id": "d_luk",
    "slot": "dish",
    "name_zh": "LUK 料理",
    "name_en": "LUK Dish",
    "name_es": "Plato de LUK",
    "icon": "12206",
    "desc": "料理：+ 幸運 (LUK)"
  }
];

  /**
   * 圖書館 Wiki 動態爬蟲 (當遊戲內開啟 #wiki 介面時自動同步更新道具、技能與神祇資訊)
   * 支援爬取 #wiki 所有項目與核心神祇（包含普通攻擊神祇）
   */
  function crawlWikiItems() {
    try {
      // 1. 常規道具與神祇項目爬取 (.wk-item)
      const wikiItems = document.querySelectorAll('#wiki .wk-item, #wiki .wk-slot-box .wk-item');
      if (wikiItems.length > 0) {
        wikiItems.forEach(el => {
          const bEl = el.querySelector('b');
          const smallEl = el.querySelector('small');
          const imgEl = el.querySelector('img');
          const name = bEl?.textContent?.trim() || '';
          const desc = smallEl?.textContent?.trim() || '';
          if (!name) return;

          const isDeityItem = name.toLowerCase().includes('deity') || name.includes('神祇') || desc.toLowerCase().includes('deity') || desc.includes('神祇');
          const found = RUN_ITEMS_DATABASE.find(it => it.name_zh === name || it.name_en === name || it.name_es === name);
          if (found) {
            if (desc && (!found.desc || found.desc.length < desc.length)) {
              found.desc = desc;
            }
            if (isDeityItem && found.slot !== 'deity') {
              found.slot = 'deity';
            }
          } else {
            RUN_ITEMS_DATABASE.push({
              id: name.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
              slot: isDeityItem ? 'deity' : 'item',
              name_zh: name,
              name_en: name,
              name_es: name,
              icon: '',
              desc: desc
            });
          }
        });
      }

      // 2. 職業技能神祇列表爬取 (.wk-deity-list .wk-deity-sk)
      // 依據 Wiki 原生結構: .wk-deity-hd 包含技能名稱，ul[data-dsk] 包含加成效果
      const deitySkillCards = document.querySelectorAll('#wiki .wk-deity-list .wk-deity-sk');
      if (deitySkillCards.length > 0) {
        deitySkillCards.forEach(skCard => {
          const bEl = skCard.querySelector('.wk-deity-hd b') || skCard.querySelector('b');
          const ulEl = skCard.querySelector('ul[data-dsk]');
          const rawName = bEl?.textContent?.trim() || '';
          if (!rawName) return;

          const cleanName = rawName.replace(/deity/i, '').trim();
          const dskId = ulEl?.getAttribute('data-dsk') || cleanName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
          const effectDesc = Array.from(skCard.querySelectorAll('li')).map(li => li.textContent.trim()).join('；');

          // 若在當前職業技能庫中，自動豐富該技能的神祇描述
          for (const jobKey of Object.keys(JOB_DATABASE)) {
            const job = JOB_DATABASE[jobKey];
            if (job && Array.isArray(job.skills)) {
              const matchedSkill = job.skills.find(s => s.id === dskId || s.name === cleanName || cleanName.includes(s.name) || s.name.includes(cleanName));
              if (matchedSkill && effectDesc) {
                matchedSkill.deityDesc = effectDesc;
              }
            }
          }
        });
      }
    } catch (e) {
      console.warn('[RO Controller] 圖書館 Wiki 道具與神祇爬取例外:', e);
    }
  }

  // ==========================================
  // 1.2 多國語言支援字典 (i18n Localization Database)
  // 支援繁體中文 (zh, 預設) 與 英文 (en)
  // ==========================================
  const I18N = {
    zh: {
      title: 'RO Survivors 控制中心',
      status_title: '尋寶率試算: 見配置 | 狀態:',
      status_running: '控制中心運作中...',
      status_standby: '待命中',
      btn_start: '▶️ 啟動運作',
      btn_stop: '🛑 停止運作',
      current_job: '🎭 當前職業',
      target_stage: '🗺️ 目標挑戰關卡',
      target_chapter: '📖 目標章節 (台版)',
      target_lap: '🔄 目標周目 (台版)',
      lap_auto: '🔄 維持當前 (不主動切換)',
      lap_latest: '🚀 自動挑戰最新已解鎖周目',
      lap_1: '一周目',
      lap_2: '二周目',
      lap_3: '三周目',
      lap_4: '四周目',
      lap_5: '五周目',
      lap_6: '六周目',
      lap_7: '七周目',
      lap_8: '八周目',
      lap_9: '九周目',
      lap_10: '十周目',
      ch_auto: '📖 維持當前/自動',
      ch_1: '第一章',
      ch_2: '第二章',
      ch_3: '第三章',
      ch_4: '第四章',
      ch_99: '副本',
      levelup_mode: '⚡ 升級方式 (出發設定)',
      levelup_instant: '⚡ 立即升級 (每級暫停)',
      levelup_accumulate: '📦 累積升級 (整批選卡)',
      auto_open_bank: '自動開啟累積批次選卡 (按 B)',
      bank_trigger_mode: '批次開啟排程策略',
      bank_mode_immediate: '即時開啟 (累積即開)',
      bank_mode_interval_30: '每 30 秒批次開啟',
      bank_mode_interval_60: '每 60 秒批次開啟',
      open_diff_modal: '🗺️ 關卡、周目與難度配置...',
      stage_config_modal: '🗺️ 出發關卡與難度配置',
      stage_summary_label: '🎯 當前出發配置摘要',
      btn_config_stage: '🗺️ 配置出發關卡與難度...',
      bank_trigger_freq: '開啟間隔頻率',
      bank_immediate_tip: '偵測到升級點數時立即開啟選卡',
      bank_30s_tip: '每隔 30 秒批次開啟累積之選卡',
      bank_60s_tip: '每隔 60 秒批次開啟累積之選卡',
      auto_festival: '🏮 優先循環燈籠節活動 (洛陽)',
      auto_festival_gacha: '🎰 燈籠節自動扭蛋 (優先 x9/極速跳過動畫)',
      festival_skip_anim: '⚡ 燈籠節扭蛋極速跳過動畫',
      auto_lobby: '🌐 自動隨機選大廳 (避開滿員)',
      auto_resume: '⏸️ 自動解除暫停 (切分頁/ESC)',
      background_mode: '🔄 允許縮小與切頁 (背景運行)',
      background_mode_tip: '使用 Web Worker 與 rAF 接管機制，在最小化視窗或切換到其他分頁時依然保持 60 FPS 持續推進遊戲與戰鬥',
      auto_login: '🔑 自動登入與選角色 (斷線/重載)',
      auto_login_tip: '當維護重啟、斷線、閒置超時或重新整理回到大廳畫面時，自動點擊開始、選擇指定角色槽位並進入遊戲，進入大廳後自動恢復運作',
      char_slot_label: '👤 角色槽位編號 (1~15)',
      char_slot_tip: '從左上第一排第一格為1，往右為2，到底後換至第二排第一列，以此類推 (1~15)',
      auto_reload_lobby: '🔄 大廳卡死重整 (4分鐘)',
      auto_reload_lobby_tip: '當控制中心啟動且卡在普隆德拉大廳超過 4 分鐘未動作時，自動重整整個網頁 (F5) 防卡死。開啟時請注意若伺服器人數過多可能需要排隊。',
      confirm_auto_reload_lobby: '⚠️ 警告提示：\n開啟「大廳超時 4 分鐘自動重整」後，若在普隆德拉大廳卡住或超過 4 分鐘無動作，將會自動重新整理整個網頁（F5）。\n\n請特別注意：若遇伺服器人數過多或熱門時段，重新進入遊戲可能需要「排隊」重新進場！\n\n是否確定要開啟此功能？',
      auto_enter_map: '⚔️ 自動進入地圖',
      party_feature: '👥 組隊功能 (求穩模式)',
      party_feature_tip: '開啟組隊功能。隊長模式自動邀請勾選好友並帶隊進場；隊員模式原地待命自動同意入隊與出發確認。場次結束全員自動退隊以利重新組隊。',
      party_role: '組隊定位：',
      role_leader: '👑 隊長 (邀請名單成員 & 帶隊進場)',
      role_member: '🤝 隊員 (自動同意邀請 & 等候進場)',
      member_info_desc: '🤝 隊員模式：在大廳原地待命，自動同意隊長邀請與出發確認。場次結束後自動退隊等待下一輪邀請。',
      target_teammates: '目標隊友 (勾選自動邀請):',
      refresh_friends: '🔄 刷新好友',
      add_friend_placeholder: '手動新增好友ID...',
      add_friend_btn: '新增',
      btn_reset_solo: '🔄 一鍵重設單人模式 (清空組隊狀態)',
      tip_reset_solo: '若組隊結束後想立即以單人模式進行遊戲，點此可強制退出隊伍、重設單人狀態並開啟自動進入地圖，徹底防止卡死',
      auto_pick_card: '🃏 自動升級選卡',
      stealth_pick_card: '🥷 隱藏選卡介面 (背景自動選擇)',
      stealth_pick_tip: '開啟後，當副本內升級或開啟寶箱時，選卡介面將以透明隱藏方式在背景自動為您選好技能與道具，不遮擋戰鬥視野',
      auto_reroll: '🎲 智慧重刷 (先單張後全部)',
      auto_reroll_tip: '在選技能時，若畫面上沒有專注技能，優先使用單張重刷；若單張重刷用完還是沒有想要的卡片，則使用『重刷全部』',
      pick_delay: '⏱️ 擬人選卡延遲 (ms)',
      auto_loot_roll: '🎁 自動組隊分寶 (Loot Roll)',
      loot_mode: '分寶策略',
      loot_greed_need: '💎 傳奇Need / 其餘Greed',
      loot_all_greed: '🟡 全部 Greed (貪婪)',
      loot_all_pass: '🟢 全部 Pass (放棄讓裝)',
      auto_restart: '🔄 結算自動重啟',
      test_btn: '🧪 立即測試選卡、級別與特權分析',
      history_btn: '📜 技能與道具選擇紀錄',
      stats_runs: '🎮 進圖',
      stats_victories: '🏆 通關',
      stats_deaths: '💀 失敗',
      stats_aborted: '🚪 中斷',
      stats_reset: '重設',
      stats_reset_btn: '🧹 重設',
      stats_reset_tooltip: '點擊立即清除並重設所有統計數據（進圖、通關、失敗、中斷次數）',
      stats_tooltip: '雙擊可重設所有統計數據（進圖、通關、失敗、中斷次數）',
      confirm_reset_stats: '是否確定重設所有統計數據（包含進圖、通關、失敗、中斷次數）？',
      stats_reset_toast: '統計數據已重設為 0',
      open_skills_config: '🎯 點此彈出【各職業專屬技能】專注與放逐設定視窗',
      open_items_config: '🎒 點此彈出【關卡道具/神祇】專注與放逐設定視窗',
      modal_rarity_first: '⭐ 級別優先',
      modal_rarity_first_tip: '專注技能出現時，以品質（傳說>史詩>稀有>優良>普通）為第一順位；若關閉則以詞綴偏好為第一順位',
      modal_fill_slots_first: '🔒 優先填滿技能',
      modal_fill_slots_first_tip: '開啟時：等 4 格技能槽填滿後才開始執行放逐；關閉時：只要出現放逐名單的技能立即執行放逐！',
      switch_lang_btn: '🌐 語言 / Language: 中文',
      switched_toast: '🌐 介面語言已切換為：繁體中文',
      // 彈窗通用
      modal_close: '完成並關閉',
      modal_focus: '🎯 專注 (Focus)',
      modal_normal: '⚪ 正常',
      modal_banish: '🚫 放逐 (Banish)',
      modal_reset: '重置',
      modal_search_placeholder: '搜尋名稱或效果...',
      // 道具彈窗
      items_modal_title: '🎒 關卡道具與神祇百科配置',
      items_slot_all: '全部 (51)',
      items_slot_potion: '藥水 (12)',
      items_slot_elixir: '秘藥 (10)',
      items_slot_blessing: '祝福 (10)',
      items_slot_dish: '料理 (6)',
      items_slot_deity: '神祇 (13)',
      items_farm_preset: '💰 打寶專注 (4打寶+護甲神祇)',
      items_cd_preset: '⏱️ 技能冷卻 (冷卻/詠唱/回憶之神)',
      items_dmg_preset: '💥 傷害輸出 (傷害/爆擊/戰神)',
      items_tank_preset: '🛡️ 肉盾生存 (生命/護甲/減傷/堅壁之神)',
      items_recommended: '⭐ 推薦核心 (冷卻/傷害/爆擊)',
      items_reset_all: '⚪ 全部恢復正常',
      items_never_replace_deity: '🚫 不要替換神祇 (已有神祇時不再更換)',
      items_never_replace_deity_tip: '開啟時，若身上已裝備任何神祇，選卡時將不再選擇新神祇，防止原有神祇（如貪欲之神）被洗掉。',
      // 戰鬥自動走位
      auto_movement: '🏃 戰鬥自動走位 (智慧拾取/風箏)',
      auto_movement_tip: '戰鬥中自動尋路拾取地面掉落之磁鐵、金寶箱、卡片、神裝、寵物蛋、緊急吃肉求生，無寶物時智慧防守或拉打風箏 (預設開啟)',
      movement_mode: '走位模式：',
      mode_smart_loot: '🏃 智慧走位 (避群/躲招/低血尋肉/首領輸出)',
      mode_orbital: '🌀 圓周風箏 (繞圈拉打，兼顧拾寶)',
      mode_stationary_defense: '🛡️ 定點防守 (原地蓄力，僅吃肉救命)',
      kiting_radius: '風箏半徑：',
      kiting_radius_tip: '圓周風箏拉打時圍繞戰鬥中心點的巡航半徑 (100px ~ 1000px，預設 800px)',
      // 技能彈窗
      skills_modal_title: '⭐ 職業技能優先與不選策略配置',
      skills_affix_pref: '✨ 技能升級詞綴偏好優先順位 (點擊切換/選取):',
      skills_tip: '💡 提示：點擊按鈕可即時切換「專注 (×3 出現率)」、「放逐 (移出抽卡池)」或「正常」狀態。'
    },
    en: {
      title: 'RO Survivors Controller',
      status_title: 'Status:',
      status_running: 'Controller Running...',
      status_standby: 'Standby',
      btn_start: '▶️ Start Controller',
      btn_stop: '🛑 Stop Controller',
      current_job: '🎭 Current Class',
      target_stage: '🗺️ Target Stage',
      target_chapter: '📖 Chapter (HANS)',
      target_lap: '🔄 Lap/Cycle (HANS)',
      lap_auto: '🔄 Current (Do not change)',
      lap_latest: '🚀 Auto Highest Unlocked Lap',
      lap_1: 'Lap 1',
      lap_2: 'Lap 2',
      lap_3: 'Lap 3',
      lap_4: 'Lap 4',
      lap_5: 'Lap 5',
      lap_6: 'Lap 6',
      lap_7: 'Lap 7',
      lap_8: 'Lap 8',
      lap_9: 'Lap 9',
      lap_10: 'Lap 10',
      ch_auto: '📖 Current / Auto',
      ch_1: 'Chapter 1',
      ch_2: 'Chapter 2',
      ch_3: 'Chapter 3',
      ch_4: 'Chapter 4',
      ch_99: 'Raid',
      levelup_mode: '⚡ Level-up Mode',
      levelup_instant: '⚡ Instant (Pause per level)',
      levelup_accumulate: '📦 Accumulate (Batch open)',
      auto_open_bank: 'Auto open banked upgrades (Key B)',
      bank_trigger_mode: 'Banked Open Schedule',
      bank_mode_immediate: 'Immediate (Open on bank)',
      bank_mode_interval_30: 'Every 30 Seconds',
      bank_mode_interval_60: 'Every 60 Seconds (1 min)',
      open_diff_modal: '🗺️ Stage, Lap & Difficulty Settings...',
      stage_config_modal: '🗺️ Stage & Difficulty Settings',
      stage_summary_label: '🎯 Departure Config Summary',
      btn_config_stage: '🗺️ Configure Stage & Difficulty...',
      bank_trigger_freq: 'Open Frequency',
      bank_immediate_tip: 'Open immediately on bank points',
      bank_30s_tip: 'Batch open banked upgrades every 30s',
      bank_60s_tip: 'Batch open banked upgrades every 60s',
      auto_festival: '🏮 Loop Lantern Festival (Louyang)',
      auto_festival_gacha: '🎰 Auto Festival Gacha (Priority x9 / Skip Anim)',
      festival_skip_anim: '⚡ Skip Festival Gacha Animations',
      auto_lobby: '🌐 Auto Select Lobby (Avoid full)',
      auto_resume: '⏸️ Auto Resume (Tab/ESC)',
      background_mode: '🔄 Background Mode (Minimize/Tab)',
      background_mode_tip: 'Uses Web Worker & rAF interception to keep the game running at 60 FPS when minimized or switched to another tab',
      auto_login: '🔑 Auto Login & Character Select',
      auto_login_tip: 'Automatically reconnects, enters splash, selects specified character slot and enters the lobby after disconnect or reload, resuming automation seamlessly',
      char_slot_label: '👤 Character Slot (1~15)',
      char_slot_tip: 'Counted from top-left as 1, moving rightwards as 2, wrapping to next row (1~15)',
      auto_reload_lobby: '🔄 Lobby Idle Reload (4 mins)',
      auto_reload_lobby_tip: 'Automatically refreshes the page (F5) if stuck in the lobby for over 4 minutes while controller is active. Note: may require queuing during peak hours.',
      confirm_auto_reload_lobby: '⚠️ Warning:\nWhen enabled, the page will automatically refresh (F5) if idle or stuck in the lobby for over 4 minutes while controller is running.\n\nPlease note: If the server is crowded during peak hours, you may need to wait in a queue to re-enter.\n\nAre you sure you want to enable this feature?',
      auto_enter_map: '⚔️ Auto Enter Map',
      party_feature: '👥 Party Automation',
      party_feature_tip: 'Enable party automation. Leader automatically invites checked friends and leads; Member stands by, auto-accepts invites and follows. All members cleanly leave party after match.',
      party_role: 'Party Role:',
      role_leader: '👑 Leader (Invites & Leads)',
      role_member: '🤝 Member (Auto Accepts & Follows)',
      member_info_desc: '🤝 Member Mode: Stands by in lobby, automatically accepts party invites and ready checks. Cleanly leaves party after run to await next invite.',
      target_teammates: 'Target Friends (Auto-invite):',
      refresh_friends: '🔄 Refresh Friends',
      add_friend_placeholder: 'Add friend by ID...',
      add_friend_btn: 'Add',
      btn_reset_solo: '🔄 Reset to Solo Mode',
      tip_reset_solo: 'Force leave any party and switch back to solo mode with auto-enter map enabled to prevent any lobby lockup',
      auto_pick_card: '🃏 Auto Pick Cards',
      stealth_pick_card: '🥷 Stealth Pick Cards (Background Auto)',
      stealth_pick_tip: 'When enabled, level-up and chest selection modals are visually hidden while the helper automatically picks skills/items in the background without blocking combat view.',
      auto_reroll: '🎲 Smart Reroll (Single then All)',
      auto_reroll_tip: 'When selecting skills, if no focused skills appear, prioritize single-card reroll. If single rerolls run out, use "Reroll All".',
      pick_delay: '⏱️ Human-like Pick Delay (ms)',
      auto_loot_roll: '🎁 Auto Loot Roll',
      loot_mode: 'Roll Strategy',
      loot_greed_need: '💎 Need Legendary / Greed Rest',
      loot_all_greed: '🟡 All Greed',
      loot_all_pass: '🟢 All Pass',
      auto_restart: '🔄 Auto Restart on Game Over',
      test_btn: '🧪 Test Card Pick & Privileges Diagnostic',
      history_btn: '📜 Skill & Item Pick History',
      stats_runs: '🎮 Runs',
      stats_victories: '🏆 Clear',
      stats_deaths: '💀 Defeat',
      stats_aborted: '🚪 Exit',
      stats_reset: 'Reset',
      stats_reset_btn: '🧹 Reset',
      stats_reset_tooltip: 'Click to clear and reset all statistics (runs, clear, defeats, exits)',
      stats_tooltip: 'Double click to reset all statistics (runs, clear, defeats, exits)',
      confirm_reset_stats: 'Are you sure you want to reset all statistics (runs, clear, defeats, exits)?',
      stats_reset_toast: 'Statistics have been reset to 0',
      open_skills_config: '🎯 Click to Configure Class Skills (Focus & Banish)',
      open_items_config: '🎒 Click to Configure In-Run Items & Deities',
      modal_rarity_first: '⭐ Rarity First',
      modal_rarity_first_tip: 'When focus skills appear, rank by rarity first (Legendary > Epic > Rare > Good > Normal); if disabled, rank by affix preferences first',
      modal_fill_slots_first: '🔒 Fill Slots First',
      modal_fill_slots_first_tip: 'When enabled: waits until all 4 skill slots are full before banishing; when disabled: banishes target skills immediately!',
      switch_lang_btn: '🌐 Language / 語言: English',
      switched_toast: '🌐 Interface language switched to: English',
      // Modals
      modal_close: 'Done & Close',
      modal_focus: '🎯 Focus',
      modal_normal: '⚪ Normal',
      modal_banish: '🚫 Banish',
      modal_reset: 'Reset',
      modal_search_placeholder: 'Search name or effect...',
      // Items Modal
      items_modal_title: '🎒 In-Run Items & Deities Configuration',
      items_slot_all: 'All (51)',
      items_slot_potion: 'Potions (12)',
      items_slot_elixir: 'Elixirs (10)',
      items_slot_blessing: 'Blessings (10)',
      items_slot_dish: 'Dishes (6)',
      items_slot_deity: 'Deities (13)',
      items_farm_preset: '💰 Loot Farming (4 Loot + Bulwark)',
      items_cd_preset: '⏱️ Cooldown (CD/Cast + Memory)',
      items_dmg_preset: '💥 Damage Focus (Dmg/Crit + War)',
      items_tank_preset: '🛡️ Tank Focus (HP/Armor + Bulwark)',
      items_recommended: '⭐ Recommended (CD/Dmg/Crit)',
      items_reset_all: '⚪ Reset All Normal',
      items_never_replace_deity: '🚫 Never Replace Deity (Keep equipped)',
      items_never_replace_deity_tip: 'When enabled, if any Deity is already equipped, newly offered Deities in chest cards will NOT be selected, protecting your current Deity.',
      // Battle Movement
      auto_movement: '🏃 Battle Auto-Movement (Smart Loot & Kite)',
      auto_movement_tip: 'Automatically move to collect magnets, chests, cards, gear, pet eggs, eat meat when low HP, and kite/hold position (Default: Enabled)',
      movement_mode: 'Movement Mode:',
      mode_smart_loot: '🏃 Smart Movement (Avoid swarms/skills, meat rescue, boss DPS)',
      mode_orbital: '🌀 Orbital Kiting (Circle kite & collect)',
      mode_stationary_defense: '🛡️ Stationary Defense (Stand still, eat meat)',
      kiting_radius: 'Kiting Radius:',
      kiting_radius_tip: 'Radius in pixels for orbital circle strafing (100px ~ 1000px, default 800px)',
      // Skills Modal
      skills_modal_title: '🎯 Class Skills Focus & Banish Settings',
      skills_affix_pref: '✨ Skill Upgrade Affix Preferences (Click to toggle):',
      skills_tip: '💡 Tip: Click buttons to toggle Focus (×3 appearance rate), Banish (remove from pool), or Normal.'
    }
  };

  function t(key) {
    const lang = config.lang || 'zh';
    return (I18N[lang] && I18N[lang][key]) || (I18N['zh'] && I18N['zh'][key]) || key;
  }

    // ==========================================
  // 1.2 技能升級詞綴偏好資料庫 (Skill Affix Preferences)
  // ==========================================
  const AFFIX_DEFINITIONS = [
    {
      id: 'targets',
      name: '🎯 額外目標 (+Targets)',
      badge: '+目標',
      desc: '優先選擇增加目標數、穿透或貫穿之詞綴 (+Targets, 穿透, 貫穿, a la vez)',
      keywords: ['目標', '穿透', '貫穿', 'targets', 'target', 'objetivos', 'objetivo', 'alvo', 'a la vez']
    },
    {
      id: 'cooldown',
      name: '⏱️ 冷卻縮減 (Cooldown / Haste)',
      badge: '冷卻縮減',
      desc: '優先選擇減少技能冷卻時間、提升施放頻率之詞綴 (冷卻縮減, Haste, 技能冷卻)',
      keywords: ['冷卻', '冷卻縮減', '技能冷卻', '急速', '加速', 'cooldown', 'cd', 'haste', 'celeridad', 'recarga', 'enfriamiento']
    },
    {
      id: 'damage',
      name: '💥 傷害提升 (Damage Bonus)',
      badge: '傷害提升',
      desc: '優先選擇增加傷害百分比、基礎攻擊力之詞綴 (傷害 +%, 基礎傷害, Damage)',
      keywords: ['傷害', '基礎傷害', '攻擊力', 'damage', 'dmg', 'daño', 'dano']
    },
    {
      id: 'count',
      name: '🏹 投射物/次數 (+Count / Projectiles)',
      badge: '+投射物/次數',
      desc: '優先選擇增加投射物數量、彈射或連擊次數之詞綴 (+1 投射物, 次數 +1)',
      keywords: ['投射物', '次數', '數量', '彈射', '連擊', 'count', 'projectiles', 'projectile', 'proyectil', 'proyectiles', 'disparos']
    },
    {
      id: 'area',
      name: '🌐 技能範圍 (Area / Range)',
      badge: '範圍擴大',
      desc: '優先選擇擴大技能影響面積、爆炸半徑或距離之詞綴 (範圍 +%, Area)',
      keywords: ['範圍', '面積', '距離', '爆炸半徑', 'area', 'área', 'range', 'alcance', 'radio']
    },
    {
      id: 'crit',
      name: '⚡ 暴擊加成 (Crit / Critical)',
      badge: '暴擊加成',
      desc: '優先選擇提升暴擊機率或暴擊傷害倍率之詞綴 (暴擊傷害, 暴擊率, Crit)',
      keywords: ['暴擊', '暴擊率', '暴擊傷害', 'crit', 'crítico', 'critical']
    },
    {
      id: 'cast',
      name: '🌪️ 詠唱速度 (Cast Speed)',
      badge: '詠唱速度',
      desc: '優先選擇加快詠唱速度、減少詠唱時間之詞綴 (詠唱速度, Cast Speed)',
      keywords: ['詠唱', '施法速度', '吟唱', 'cast', 'casteo', 'conjuração']
    }
  ];

  const JOB_DATABASE = {
    swordsman: {
      name: '劍士 (Swordsman)',
      icon: '⚔️',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'bash', name: '狂擊', en: 'Bash', desc: '近戰強力單體打擊，可暈眩' },
        { id: 'magnum', name: '怒爆', en: 'Magnum Break', desc: '火屬性範圍爆破擊退' },
        { id: 'sword_dance', name: '劍舞', en: 'Sword Dance', desc: '迴旋斬擊周圍所有敵人' },
        { id: 'shield_bash', name: '盾牌衝擊', en: 'Shield Bash', desc: '以盾牌猛擊目標' },
        { id: 'endure', name: '霸體', en: 'Endure', desc: '提升魔防與受擊不中斷' },
        { id: 'hp_recovery', name: '快速恢復', en: 'Increase HP Recovery', desc: '提升 HP 自然恢復' },
        { id: 'provoke', name: '挑釁', en: 'Provoke', desc: '降低怪物防禦提高受傷' },
        { id: 'demoralizing_shout', name: '降低士氣的吶喊', en: 'Demoralizing Shout', desc: '削弱周圍怪物攻擊' }
      ]
    },
    mage: {
      name: '魔法師 (Mage)',
      icon: '🔮',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'firebolt', name: '火箭術', en: 'Fire Bolt', desc: '發射連續火箭轟炸' },
        { id: 'coldbolt', name: '冰箭術', en: 'Cold Bolt', desc: '發射冰箭並緩速敵人' },
        { id: 'lightning', name: '雷擊術', en: 'Lightning Bolt', desc: '召喚雷電貫穿單體' },
        { id: 'thunderstorm', name: '雷爆術', en: 'Thunderstorm', desc: '大範圍雷雲持續轟頂' },
        { id: 'soul_strike', name: '聖靈召喚', en: 'Soul Strike', desc: '發射多枚念屬性靈魂彈' },
        { id: 'napalm', name: '心靈爆破', en: 'Napalm Beat', desc: '念動力波範圍打擊' },
        { id: 'fire_wall', name: '火焰之壁', en: 'Fire Wall', desc: '在地面設置火柱阻擋怪物' },
        { id: 'frost_diver', name: '冰凍術', en: 'Frost Diver', desc: '寒氣冰凍周圍敵人' },
        { id: 'sight', name: '火狩', en: 'Sight', desc: '召喚火球環繞守護' }
      ]
    },
    archer: {
      name: '弓箭手 (Archer)',
      icon: '🏹',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'double_strafe', name: '二連矢', en: 'Double Strafe', desc: '射出兩支強勁箭矢' },
        { id: 'arrow_shower', name: '箭雨', en: 'Arrow Shower', desc: '對目標區域發射箭雨' },
        { id: 'arrow_rain', name: '箭矢暴雨', en: 'Arrow Rain', desc: '大範圍持續落箭' },
        { id: 'arrow_repel', name: '衝鋒箭', en: 'Arrow Repel', desc: '擊退敵人的強效射擊' },
        { id: 'fire_arrow', name: '火焰箭', en: 'Fire Arrow', desc: '附加火屬性穿刺傷害' },
        { id: 'arcane_shot', name: '奧術射擊', en: 'Arcane Shot', desc: '蘊含魔法威力的箭矢' },
        { id: 'concentration', name: '心神凝聚', en: 'Improve Concentration', desc: '提升命中、敏捷與攻擊' },
        { id: 'retreat', name: '撤退', en: 'Retirada', desc: '戰略後退拉開距離' }
      ]
    },
    acolyte: {
      name: '服事 (Acolyte)',
      icon: '✝️',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'heal', name: '治癒術', en: 'Heal', desc: '為自身或隊友回復生命值' },
        { id: 'holy_light', name: '神聖之光', en: 'Holy Light', desc: '聖屬性單體光芒打擊' },
        { id: 'blessing', name: '天使之賜福', en: 'Blessing', desc: '全面提升力量、敏捷與智力' },
        { id: 'holy_smite', name: '神聖重擊', en: 'Holy Smite', desc: '聖屬性範圍神罰' },
        { id: 'ruwach', name: '光獵', en: 'Ruwach', desc: '召喚聖光顯形並傷害周圍隱匿敵人' },
        { id: 'decrease_agi', name: '緩速術', en: 'Decrease AGI', desc: '大幅降低怪物移動速度' },
        { id: 'signum_crucis', name: '天使之光', en: 'Signum Crucis', desc: '削弱不死與惡魔系防禦' },
        { id: 'aqua_benedicta', name: '天使之淚', en: 'Aqua Benedicta', desc: '灑下聖水形成神聖水窪持續淨化治療 (原製造聖水)' }
      ]
    },
    thief: {
      name: '盜賊 (Thief)',
      icon: '🗡️',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'envenom', name: '施毒', en: 'Envenom', desc: '攻擊附加致命毒素' },
        { id: 'sand_attack', name: '噴砂', en: 'Sand Attack', desc: '使面前敵人失明與受創' },
        { id: 'fan_of_knives', name: '飛刀扇', en: 'Fan of Knives', desc: '向四周投擲大量短刀' },
        { id: 'poison_bomb', name: '毒藥瓶', en: 'Poison Bomb', desc: '引爆大範圍劇毒煙霧' },
        { id: 'shadowstep', name: '影步', en: 'Shadowstep', desc: '迅速穿梭於陰影中 (暗影步)' },
        { id: 'caltrops', name: '撒菱', en: 'Caltrops', desc: '地面散佈刺菱刺傷踏過敵人' },
        { id: 'stone_fling', name: '投擲石頭', en: 'Throw Stone', desc: '擊暈目標' },
        { id: 'hiding', name: '隱匿', en: 'Hiding', desc: '藏身地下躲避攻擊' }
      ]
    },
    merchant: {
      name: '商人 (Merchant)',
      icon: '💰',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'mammonite', name: '金錢攻擊', en: 'Mammonite', desc: '消耗金幣造成極高傷害' },
        { id: 'cart_revolution', name: '手推車攻擊', en: 'Cart Revolution', desc: '揮舞手推車擊飛周圍魔物' },
        { id: 'cart_rush', name: '手推車衝撞', en: 'Cart Rush', desc: '推車急速向前衝撞突圍' },
        { id: 'zeny_rain', name: '金幣雨', en: 'Zeny Rain', desc: '天上灑落金幣轟炸全場' },
        { id: 'crazy_uproar', name: '大聲吶喊', en: 'Crazy Uproar', desc: '咆哮提升自身力量' },
        { id: 'vending', name: '露天商店', en: 'Discount', desc: '開啟寶箱金幣花費打折' },
        { id: 'enlarge_weight', name: '負重量上升', en: 'Enlarge Weight Limit', desc: '提升道具攜帶與效益' }
      ]
    },
    taekwon: {
      name: '跆拳少年 (Taekwon)',
      icon: '🥋',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'tornado_kick', name: '旋風踢', en: 'Tornado Kick', desc: '旋轉踢擊周圍所有敵人' },
        { id: 'heel_drop', name: '下踢', en: 'Heel Drop', desc: '強力下踩擊碎地面' },
        { id: 'roundhouse', name: '轉身踢', en: 'Roundhouse', desc: '大迴旋擊退面前魔物' },
        { id: 'counter_kick', name: '還擊踢', en: 'Counter Kick', desc: '受擊後必定爆擊反擊' },
        { id: 'sprint', name: '跑步', en: 'Sprint', desc: '直線急速衝刺突進' }
      ]
    },
    ninja: {
      name: '忍者 (Ninja)',
      icon: '🥷',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'shuriken', name: '投擲手裡劍', en: 'Throw Shuriken', desc: '高速飛鏢連續投擲' },
        { id: 'kunai', name: '投擲苦無', en: 'Throw Kunai', desc: '投擲帶有屬性的苦無' },
        { id: 'huuma', name: '投擲風魔手裡劍', en: 'Throw Huuma Shuriken', desc: '巨大十字手裡劍貫穿直線' },
        { id: 'flaming_petals', name: '火炎花', en: 'Flaming Petals', desc: '召喚火蓮花爆發灼燒' },
        { id: 'lightning_strike', name: '雷擊', en: 'Lightning Strike', desc: '引導閃電落雷劈殺' }
      ]
    },
    gunslinger: {
      name: '神槍手 (Gunslinger)',
      icon: '🔫',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'triple_action', name: '三連射', en: 'Triple Action', desc: '極速連開三槍' },
        { id: 'rapid_shower', name: '急速射擊', en: 'Rapid Shower', desc: '雙槍暴風雨般密集掃射' },
        { id: 'spread_attack', name: '散彈射擊', en: 'Spread Attack', desc: '扇形範圍大面積散彈' },
        { id: 'desperado', name: '亡命之徒', en: 'Desperado', desc: '瘋狂向周圍無死角盲射' },
        { id: 'ground_drift', name: '地面飄移', en: 'Ground Drift', desc: '在地面設置連環地雷' },
        { id: 'tracking', name: '追蹤射擊', en: 'Tracking', desc: '精準鎖定狙擊致命弱點' }
      ]
    },

    // ==========================================
    // ⚔️ 二轉進階職業資料庫 (官方圖書館完整收錄)
    // ==========================================
    knight: {
      name: '騎士 (Knight)',
      icon: '🐎',
      base: 'swordsman',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'brandish_spear', name: '騎乘攻擊', en: 'Brandish Spear', desc: '長矛旋轉揮擊橫掃大範圍敵人' },
        { id: 'charge_attack', name: '衝鋒攻擊', en: 'Charge Attack', desc: '向遠方敵人疾速衝撞造成強烈衝擊' },
        { id: 'pierce', name: '連刺攻擊', en: 'Pierce', desc: '對目標進行高速連續刺擊' },
        { id: 'spear_boomerang', name: '投擲長矛攻擊', en: 'Spear Boomerang', desc: '擲出長矛後飛回，重創路徑敵人' },
        { id: 'auto_counter', name: '反擊', en: 'Counter Attack', desc: '格擋敵方攻擊並施予致命反擊' },
        { id: 'bowling_bash', name: '怪物互擊', en: 'Bowling Bash', desc: '將怪物重擊互撞引發連鎖骨牌傷害' }
      ]
    },
    crusader: {
      name: '十字軍 (Crusader)',
      icon: '🛡️',
      base: 'swordsman',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'spear_quicken', name: '長矛加速術', en: 'Spear Quicken', desc: '極限提升長矛攻擊速度與急速' },
        { id: 'shield_charge', name: '盾擊', en: 'Shield Charge', desc: '用盾牌猛擊目標並擊退暈眩' },
        { id: 'holy_cross', name: '聖十字攻擊', en: 'Holy Cross', desc: '以神聖雙重十字斬擊目標' },
        { id: 'grand_cross', name: '聖錘 十字星', en: 'Grand Cross', desc: '在大範圍召喚巨型十字神聖審判光柱' },
        { id: 'shield_boomerang', name: '迴旋盾擊', en: 'Shield Boomerang', desc: '將盾牌如迴力鏢般拋擲打擊敵人' },
        { id: 'auto_guard', name: '自動防禦', en: 'Auto Guard', desc: '機率完全格擋受到的物理傷害' }
      ]
    },
    wizard: {
      name: '巫師 (Wizard)',
      icon: '🧙‍♂️',
      base: 'mage',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'meteor_storm', name: '隕石術', en: 'Meteor Storm', desc: '召喚毀天滅地的巨型天降隕石雨' },
        { id: 'fire_pillar', name: '火柱攻擊', en: 'Fire Pillar', desc: '在地面設下連鎖火柱陷阱' },
        { id: 'frost_nova', name: '霜凍之術', en: 'Frost Nova', desc: '以自身為中心爆發寒冰環冰凍周圍' },
        { id: 'storm_gust', name: '暴風雪', en: 'Storm Gust', desc: '極大範圍極寒風暴連續冰凍與擊退' },
        { id: 'jupitel_thunder', name: '雷鳴術', en: 'Jupitel Thunder', desc: '發射強勁連擊雷球重擊並大幅擊退' },
        { id: 'lord_of_vermilion', name: '怒雷強擊', en: 'Lord of Vermilion', desc: '召喚整片天際的神聖雷網持續狂轟' }
      ]
    },
    sage: {
      name: '賢者 (Sage)',
      icon: '📖',
      base: 'mage',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'volcano', name: '火元素領域', en: 'Volcano', desc: '鋪設熾熱領域強化火屬性傷害與攻擊力' },
        { id: 'deluge', name: '水元素領域', en: 'Deluge', desc: '鋪設水流領域強化水屬性傷害與最大生命' },
        { id: 'earth_spike', name: '地震術', en: 'Earth Spike', desc: '自地面突刺地刺貫穿目標' },
        { id: 'heavens_drive', name: '崩裂術', en: "Heaven's Drive", desc: '在大範圍地面引發連續地殼震裂' },
        { id: 'hindsight', name: '自動念咒', en: 'Hindsight', desc: '普通攻擊時機率自動觸發施放魔法箭' },
        { id: 'abracadabra', name: '隨機技能', en: 'Abracadabra', desc: '不可預測的奇跡咒語隨機施展強大魔法' }
      ]
    },
    hunter: {
      name: '獵人 (Hunter)',
      icon: '🦅',
      base: 'archer',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'blitz_beat', name: '閃電衝擊', en: 'Blitz Beat', desc: '指揮獵鷹自高空高速俯衝穿刺敵人' },
        { id: 'detecting', name: '獵鷹尋敵', en: 'Detecting', desc: '派出獵鷹偵測周圍隱匿敵人與弱點' },
        { id: 'claymore_trap', name: '爆散陷阱', en: 'Claymore Trap', desc: '設置大威力地雷陷阱引發猛烈火屬爆炸' },
        { id: 'sandman', name: '睡魔陷阱', en: 'Sandman', desc: '設置睡眠陷阱使踩中的怪物群陷入沉睡' },
        { id: 'beast_strafing', name: '動物猛擊', en: 'Beast Strafing', desc: '對野獸與各類怪物施展極限二連貫穿射擊' },
        { id: 'phantasmic_arrow', name: '幻影箭', en: 'Phantasmic Arrow', desc: '射出難以捉摸的念屬性幻影魔箭擊退目標' }
      ]
    },
    bard: {
      name: '吟遊詩人/舞孃 (Bard/Dancer)',
      icon: '🎵',
      base: 'archer',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'arrow_vulcan', name: '奧義箭亂舞', en: 'Arrow Vulcan', desc: '配合旋律瞬間暴射極大量致命箭雨' },
        { id: 'dissonance', name: '不諧和音', en: 'Dissonance', desc: '彈奏不諧和音波持續傷害周圍敵群' },
        { id: 'lullaby', name: '搖籃曲', en: 'Lullaby', desc: '演奏安詳旋律使周遭大批魔物沉睡' },
        { id: 'lokis_veil', name: '洛奇的悲鳴', en: "Loki's Veil", desc: '封印區域內所有怪物的特殊技能與命中' },
        { id: 'drum_battlefield', name: '戰鼓震天', en: 'A Drum on the Battlefield', desc: '激昂戰鼓大幅提升自身與隊友的攻擊力與防禦' },
        { id: 'siegfried', name: '不死神齊格弗里德', en: 'Invulnerable Siegfried', desc: '傳奇之歌全面提升全隊屬性抗性與免傷' }
      ]
    },
    priest: {
      name: '祭司 (Priest)',
      icon: '✨',
      base: 'acolyte',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'sanctuary', name: '光耀之堂', en: 'Sanctuary', desc: '地面設立神聖領域，持續治療友軍並重創不死/惡魔系' },
        { id: 'safety_wall', name: '暗之障壁', en: 'Safety Wall', desc: '生成光之壁障，完全抵擋即將承受的數次近戰攻擊' },
        { id: 'benedictio', name: '聖母之祈福', en: 'Benedictio', desc: '凝聚神聖光華祝福武器與攻擊，大幅提升神聖傷害' },
        { id: 'magnus_exorcismus', name: '十字驅魔攻擊', en: 'Magnus Exorcismus', desc: '在大範圍地面降下聖潔十字神罰，對魔物狂轟濫炸' },
        { id: 'impositio', name: '神威祈福', en: 'Impositio Manus', desc: '賦予神聖威能，大幅提升全隊 ATK 與命中' },
        { id: 'magnificat', name: '聖母之頌歌', en: 'Magnificat', desc: '吟唱聖母讚歌，倍增全隊自然生命與魔力回復' }
      ]
    },
    monk: {
      name: '武僧 (Monk)',
      icon: '🥋',
      base: 'acolyte',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'call_spirits', name: '蓄氣', en: 'Call Spirits', desc: '凝聚精神召喚氣彈環繞護身' },
        { id: 'finger_offensive', name: '彈指神通', en: 'Finger Offensive', desc: '將身上氣彈連續激射轟向遠方目標' },
        { id: 'chain_combo', name: '連環全身掌', en: 'Chain Combo', desc: '六合拳後的極速四連猛烈掌擊' },
        { id: 'combo_finish', name: '猛龍誇強', en: 'Combo Finish', desc: '連擊終結技，將氣勁全部轟入敵人引發擊飛' },
        { id: 'fury', name: '爆氣', en: 'Fury', desc: '釋放體內全部潛能，大幅提升暴擊率與物理攻擊' },
        { id: 'asura_strike', name: '阿修羅霸凰拳', en: 'Asura Strike', desc: '終極一拳，消耗全部氣彈與 SP 打出毀滅性無屬性一擊' }
      ]
    },
    assassin: {
      name: '刺客 (Assassin)',
      icon: '🗡️',
      base: 'thief',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'sonic_blow', name: '音速投擲', en: 'Sonic Blow', desc: '以超越音速的雙手拳刃八連擊重創並暈眩目標' },
        { id: 'grimtooth', name: '無影之牙', en: 'Grimtooth', desc: '自地底彈射出銳利牙刺穿透一直線上的敵人' },
        { id: 'enchant_poison', name: '塗毒', en: 'Enchant Poison', desc: '為武器塗抹致命劇毒，攻擊附加毒屬性傷害' },
        { id: 'venom_dust', name: '病毒散撥', en: 'Venom Dust', desc: '在地面灑下大片毒粉，讓踩過的所有魔物劇烈中毒' },
        { id: 'cloaking', name: '偽裝', en: 'Cloaking', desc: '融入周遭環境進入匿蹤潛行狀態大幅提升迴避' },
        { id: 'venom_knife', name: '毒刃', en: 'Venom Knife', desc: '投擲淬毒飛刀進行精準遠程刺殺' }
      ]
    },
    rogue: {
      name: '流氓 (Rogue)',
      icon: '🎭',
      base: 'thief',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'back_stab', name: '背刺', en: 'Back Stab', desc: '瞬間繞至敵人背後施予致命暴擊背刺' },
        { id: 'raid', name: '潛擊', en: 'Raid', desc: '從潛匿中驟然現身突襲四周所有敵人造成混亂' },
        { id: 'divest_weapon', name: '卸除武器', en: 'Divest Weapon', desc: '強制卸除敵方武裝，大幅削弱其攻擊力' },
        { id: 'intimidate', name: '脅持', en: 'Intimidate', desc: '猛烈打擊並連同目標隨機瞬移，使其喪失戰意' },
        { id: 'steal_coin', name: '偷錢', en: 'Steal Coin', desc: '在攻擊時順手牽羊搜刮目標身上的額外 Zeny' },
        { id: 'graffiti', name: '塗鴉', en: 'Graffiti', desc: '在地面留下混亂塗鴉妨礙並嘲弄接近的魔物' }
      ]
    },
    blacksmith: {
      name: '鐵匠 (Blacksmith)',
      icon: '🔨',
      base: 'merchant',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'axe_tornado', name: '旋風斧', en: 'Axe Tornado', desc: '旋轉揮舞巨大戰斧形成狂暴風暴削碎周圍敵人' },
        { id: 'axe_boomerang', name: '回力斧', en: 'Axe Boomerang', desc: '將巨斧如迴力鏢飛擲破空擊退遠程目標' },
        { id: 'weapon_perfection', name: '無視體型攻擊', en: 'Weapon Perfection', desc: '武器精準度極致提升，對小中大型魔物皆造成 100% 滿額傷害' },
        { id: 'rush_quake', name: '衝擊震地', en: 'Rush Quake', desc: '鐵鎚重擊地面產生地震衝擊波擊暈四周群怪' },
        { id: 'greed', name: '貪婪', en: 'Greed', desc: '瞬間將自身周圍所有掉落物品與戰利品全部吸入背包' },
        { id: 'ore_discovery', name: '尋找礦石', en: 'Ore Discovery', desc: '擊殺魔物時額外挖掘出稀有精煉礦石' }
      ]
    },
    alchemist: {
      name: '鍊金術師 (Alchemist)',
      icon: '🧪',
      base: 'merchant',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'acid_terror', name: '強酸攻擊', en: 'Acid Terror', desc: '投擲強酸腐蝕瓶重創目標並機率融毀防具' },
        { id: 'demonstration', name: '火煙瓶投擲', en: 'Demonstration', desc: '砸出火煙瓶在地面燃起持續燃燒的熊熊烈火' },
        { id: 'call_homunculus', name: '生命體召喚', en: 'Call Homunculus', desc: '召喚專屬人工生命體並肩作戰' },
        { id: 'summon_flora', name: '生物調撥', en: 'Summon Flora', desc: '在地面播種食人花自主攻擊周圍魔物' },
        { id: 'potion_pitcher', name: '藥水投擲', en: 'Potion Pitcher', desc: '快速投擲回復藥水為自身或隊友即時恢復 HP' },
        { id: 'chemical_protection', name: '化學保護', en: 'Chemical Protection', desc: '為全身裝備施加化學塗層，完全免疫裝備損壞與脫除' }
      ]
    },
    star_gladiator: {
      name: '拳聖 (Star Gladiator)',
      icon: '☀️',
      base: 'taekwon',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'warmth_sun', name: '太陽的溫暖', en: 'Warmth of the Sun', desc: '周身環繞熾熱太陽屏障，持續灼燒並擊退貼身敵人' },
        { id: 'solar_burst', name: '太陽爆炸', en: 'Solar Burst', desc: '引爆耀眼太陽之力造成大範圍火屬毀滅打擊' },
        { id: 'full_moon_kick', name: '滿月腳', en: 'Full Moon Kick', desc: '如滿月般圓弧飛踢橫掃周身所有魔物' },
        { id: 'new_moon_kick', name: '朔月腳', en: 'New Moon Kick', desc: '自空中下墜踢擊引發衝擊波波及周圍' },
        { id: 'falling_star', name: '流星殞落', en: 'Falling Star', desc: '召喚璀璨流星自天際墜落轟炸敵陣' },
        { id: 'union', name: '融合', en: 'Union', desc: '日月星三大天體力量融合，攻擊無視防禦且飛天浮空' }
      ]
    },
    soul_linker: {
      name: '悟靈士 (Soul Linker)',
      icon: '👻',
      base: 'taekwon',
      skills: [
        BASIC_ATTACK_SKILL,
        { id: 'esma', name: '艾斯麻', en: 'Esma', desc: '凝聚念動靈魂彈重創目標並附加免傷' },
        { id: 'estin', name: '艾斯提', en: 'Estin', desc: '小型魔法衝擊推開敵人並造成風屬傷害' },
        { id: 'estun', name: '艾斯敦', en: 'Estun', desc: '中型衝擊波重擊目標並造成短暫暈眩' },
        { id: 'kaizel', name: '凱易哲', en: 'Kaizel', desc: '靈魂復活守護，致死時立即滿血原地復活' },
        { id: 'kaahi', name: '凱阿希', en: 'Kaahi', desc: '每次承受傷害時消耗 SP 自動大量回復 HP' },
        { id: 'kaupe', name: '凱誣僕', en: 'Kaupe', desc: '靈魂庇護，以 100% 機率完全閃避下一次受到的致命打擊' }
      ]
    }
  };

  // ==========================================
  // 2. 伺服器環境與關卡配置清單 (Server Adapter & Stages Config)
  // 自動偵測: 國際原版 (ro-survivors.com) vs 台版 HANS / 傑瑞版 (ro.hans-webgametw.com / ycwin168.com)
  // ==========================================
  const IS_HANS_SERVER = window.location.hostname.includes('hans') || window.location.hostname.includes('webgametw') || window.location.hostname.includes('ycwin168');

  const OFFICIAL_STAGES_CONFIG = [
    { id: 'auto', name: '🔄 自動 (預設最新關卡)', en: '🔄 Auto (Latest Unlocked)', index: -1 },
    { id: 'prontera', name: '1. 普隆德拉原野 (Lv 1–8)', en: '1. Prontera Fields (Lv 1–8)', index: 0 },
    { id: 'sewer', name: '2. 普隆德拉下水道 (Lv 9–12)', en: '2. Prontera Culvert (Lv 9–12)', index: 1 },
    { id: 'sunken', name: '3. 沉船 (Lv 13–15)', en: '3. Sunken Ship (Lv 13–15)', index: 2 },
    { id: 'byalan', name: '4. 柏亞蘭島 (Lv 16–20)', en: '4. Byalan Island (Lv 16–20)', index: 3 },
    { id: 'payon', name: '5. 斐揚森林 (Lv 21–25)', en: '5. Payon Forest (Lv 21–25)', index: 4 },
    { id: 'payon_cave', name: '6. 斐揚洞穴 (Lv 26–30)', en: '6. Payon Cave (Lv 26–30)', index: 5 },
    { id: 'prt_castle', name: '7. 普隆德拉城 (Lv 31–35)', en: '7. Prontera Castle (Lv 31–35)', index: 6 },
    { id: 'geffen', name: '8. 吉芬原野 (Lv 31–34)', en: '8. Geffen Fields (Lv 31–34)', index: 7 },
    { id: 'goblin_camp', name: '9. 哥布靈營地 (Lv 34–37)', en: '9. Goblin Camp (Lv 34–37)', index: 8 },
    { id: 'goblin_throne', name: '10. 哥布靈王座 (Lv 37–40)', en: '10. Goblin Throne (Lv 37–40)', index: 9 },
    { id: 'pyramid', name: '11. 夢羅克金字塔 (Lv 41–50)', en: '11. Morroc Pyramid (Lv 41–50)', index: 10 },
    { id: 'louyang', name: '🏮 洛陽 燈籠節活動 (Lv 26–30)', en: '🏮 Louyang Lantern Festival', index: -1 }
  ];

  const HANS_STAGES_CONFIG = [
    { id: 'auto', name: '🔄 自動 (預設最新關卡)', en: '🔄 Auto (Latest Unlocked)', index: -1, chapter: 0 },
    { id: 'prontera', name: '1. 普隆德拉原野 (Lv 1–8)', en: '1. Prontera Fields (Lv 1–8)', index: 0, chapter: 1 },
    { id: 'sewer', name: '2. 普隆德拉地下水道 (Lv 9–12)', en: '2. Prontera Culvert (Lv 9–12)', index: 1, chapter: 1 },
    { id: 'sunken', name: '3. 失事輪 (Lv 13–15)', en: '3. Sunken Ship (Lv 13–15)', index: 2, chapter: 1 },
    { id: 'byalan', name: '4. 柏伊亞嵐島 (Lv 16–20)', en: '4. Byalan Island (Lv 16–20)', index: 3, chapter: 1 },
    { id: 'payon', name: '5. 斐揚森林 (Lv 21–25)', en: '5. Payon Forest (Lv 21–25)', index: 4, chapter: 1 },
    { id: 'payon_cave', name: '6. 斐揚洞穴 (Lv 26–30)', en: '6. Payon Cave (Lv 26–30)', index: 5, chapter: 1 },
    { id: 'prt_castle', name: '7. 普隆德拉城 (Lv 31–35)', en: '7. Prontera Castle (Lv 31–35)', index: 6, chapter: 1 },
    { id: 'orcs', name: '8. 獸人村 (Lv 31–40)', en: '8. Orc Village (Lv 31–40)', index: 7, chapter: 1 },
    { id: 'pyramid', name: '9. 夢羅克金字塔 (Lv 41–50)', en: '9. Morroc Pyramid (Lv 41–50)', index: 8, chapter: 1 },
    { id: 'maze', name: '10. 迷宮森林 (Lv 51–60)', en: '10. Labyrinth Forest (Lv 51–60)', index: 9, chapter: 1 },
    { id: 'xmas', name: '11. 聖誕節 (Lv 61–65)', en: '11. Lutie Christmas (Lv 61–65)', index: 10, chapter: 1 },
    { id: 'louyang', name: '12. 元宵燈會 (Lv 61–70)', en: '12. Louyang Lanterns (Lv 61–70)', index: 11, chapter: 1 },
    { id: 'c2_gef', name: '13. 吉芬地下迷宮 (Lv 71–76)', en: '13. Geffen Dungeon (Lv 71–76)', index: 12, chapter: 2 },
    { id: 'c2_clock', name: '14. 時計塔地下 (Lv 77–82)', en: '14. Clock Tower B1 (Lv 77–82)', index: 13, chapter: 2 },
    { id: 'c2_abyss', name: '15. 深淵之湖 (Lv 83–88)', en: '15. Abyss Lake (Lv 83–88)', index: 14, chapter: 2 },
    { id: 'c2_glast', name: '16. 克雷斯特漢姆修道院 (Lv 89–94)', en: '16. Glast Heim Abbey (Lv 89–94)', index: 15, chapter: 2 },
    { id: 'c2_nif', name: '17. 尼芙菲姆原野 (Lv 95–99)', en: '17. Niflheim Fields (Lv 95–99)', index: 16, chapter: 2 },
    { id: 'c3_amatsu', name: '18. 天津・百鬼夜行祭 (Lv 95–99)', en: '18. Amatsu Night Parade (Lv 95–99)', index: 17, chapter: 3 },
    { id: 'c3_geffenia', name: '19. 吉芬尼亞・魔界假面舞會 (Lv 95–99)', en: '19. Geffenia Masquerade (Lv 95–99)', index: 18, chapter: 3 },
    { id: 'c3_thor', name: '20. 托爾火山・跨年煙火祭 (Lv 95–99)', en: '20. Thor Volcano Fireworks (Lv 95–99)', index: 19, chapter: 3 },
    { id: 'c3_thanatos', name: '21. 達納托斯之塔・中元鬼門祭 (Lv 95–99)', en: '21. Thanatos Ghost Festival (Lv 95–99)', index: 20, chapter: 3 },
    { id: 'c4_juperos', name: '22. 朱諾遺跡・過載核心 (Lv 96–99)', en: '22. Juperos Overload Core (Lv 96–99)', index: 21, chapter: 4 },
    { id: 'c4_kiel', name: '23. 齊爾的機械工廠 (Lv 96–99)', en: '23. Kiel Robot Factory (Lv 96–99)', index: 22, chapter: 4 },
    { id: 'c4_bio', name: '24. 生體工學研究所 (Lv 96–99)', en: '24. Biolab (Lv 96–99)', index: 23, chapter: 4 },
    { id: 'c4_bio_deep', name: '25. 生體工學研究所・最深處 (Lv 96–99)', en: '25. Biolab Depths (Lv 96–99)', index: 24, chapter: 4 }
  ];

  const STAGES_CONFIG = IS_HANS_SERVER ? HANS_STAGES_CONFIG : OFFICIAL_STAGES_CONFIG;

  const RARITY_NAMES = ['普通', '優良', '稀有', '史詩', '傳說'];
  const RARITY_SCORES = [0, 100, 300, 600, 1200];

  // ==========================================
  // 3. 設定與儲存庫 (Configuration & Storage)
  // ==========================================
  const STORAGE_KEY = 'ro_survivors_helper_v17';

  const defaultConfig = {
    lang: 'zh',               // 介面語言: 'zh' (繁體中文, 預設), 'en' (English)
    enabled: false,           // 總開關 (預設關閉，由玩家手動點擊啟動)
    autoCardSynth: false,
    autoCardSynthBudget: 0,
    autoCardSynthRecipes: [],
    autoSellEnabled: false,
    autoSellQualities: [],
    autoSellKeepStats: [],
    autoSellKeepNames: '',
    autoUpgradeEnabled: false,
    autoUpgradeCount: 200,
    autoUpgradeMoney: 100000,
    autoUpgradeTarget: 10,
    autoPickTimeoutMin: 0,
    autoReloginStuckMin: 0,
    autoSellKeepEnabled: true,
    autoSellProtectRefined: true,
    autoSellProtectCarded: true,
    autoSellKeepNameStat: '',
    autoSellTier: 0,
    autoEnterMap: true,       // 自動進入怪獸地圖
    partyEnabled: false,      // 👥 組隊功能總開關 (求穩整合版)
    autoAcceptPartyCheck: false, // 🤝 組隊自動同意出發 (相容性保留)
    autoReParty: false,          // 👥 場次結束自動退隊並重新組隊 (相容性保留)
    partyRole: 'leader',         // 組隊定位: 'leader' (隊長: 自動邀請勾選好友), 'member' (隊員: 待命自動同意入隊與出發)
    partyInviteFriends: [],      // 👥 隊長模式下目標自動組隊的好友名單 (字串陣列)
    autoSelectLobby: true,    // 自動隨機選擇大廳 (避開額滿大廳)
    autoFestival: false,      // 🏮 優先循環燈籠節活動 (洛陽刷扭蛋)
    autoFestivalGacha: true,  // 🎰 燈籠節活動視窗自動轉扭蛋 (優先 x9，沒有則單抽)
    festivalGachaSkipAnim: true, // ⚡ 燈籠節扭蛋跳過動畫 (秒開秒關)
    targetStage: 'auto',      // 目標關卡 ID ('auto', 'prontera', 'payon_cave', 'louyang', 等)
    targetChapter: 0,         // 🎯 目標章節 (0: 維持當前/自動, 1: 第一章, 2: 第二章, 99: 副本)
    targetLap: -1,            // 🔄 目標周目 (-1: 🚀 自動挑戰最新已解鎖周目, 0: 維持當前不切換, 1~N: 指定固定周目)
    autoFocus: true,          // 自動專注 (Focus ×3 出現率) 核心優先技能
    focusKeywords: '狂擊, 怒爆, Bash, Magnum Break', // 🎯 指定專注技能名單
    autoBanish: true,         // 自動放逐 (Banish) 非優先/不需要技能
    banishOnlyWhenSlotsFull: true, // 🔒 技能槽滿 (4格) 後才放逐 (三導管/純粹流派必備：未滿槽前暫緩放逐節省點數)
    autoRerollCards: true,    // 🎲 無專注卡片時智慧重刷 (優先單張重刷，單張用完則重刷全部)
    autoRerollAllAfterSingle: true, // 🎲 單張重刷用完仍無專注技能時，使用『重刷全部』
    autoRerollDeck: false,    // 🎲 畫面上無專注技能時優先整副重抽 (相容性保留)
    banishProtectedKeywords: '治癒, 快速恢復, 霸體, 心神凝聚, 隱匿, 幸運, 體質, 力量, 敏捷, 智力, HP, ATK, ASPD', // 🛡️ 放逐保護名單 (選擇絕對不放逐誰)
    banishKeywords: '挑釁, 噴沙, 撒菱, 投擲石頭, 製造聖水, 跑步', // 🚫 優先放逐黑名單 (見到必放逐)
    jobSettings: JSON.parse(JSON.stringify(DEFAULT_JOB_SETTINGS)), // 各職業專屬技能配置
    skillsConfigured: false,  // 是否已手動開啟並確認過技能配置彈窗
    itemSettings: {
      focus: ['p_discovery', 'p_greed', 'e_surprise', 'b_plenty', 'g_bulwark'], // 🎒 打寶專注核心名單 (尋寶藥水、貪婪藥水、驚奇秘藥、豐饒祝福、堅壁之神/護甲神祇)
      banish: [] // 🚫 關卡道具放逐名單
    },
    itemsConfigured: false,   // 是否已手動開啟並確認過道具配置彈窗
    neverReplaceDeity: true,  // 🚫 不要替換神祇 (已有神祇時不再更換，防止原有神祇如貪欲之神被覆蓋)
    autoMovement: true,       // 🏃 戰鬥自動走位 (預設開啟，智慧拾取寶箱、磁鐵、卡片、裝備、肉塊與經驗)
    movementMode: 'smart_loot', // 走位模式: 'smart_loot' (智慧拾荒撿寶), 'orbital' (圓周風箏拉打), 'stationary_defense' (定點防守求生)
    kitingRadius: 800,        // 🌀 風箏走位半徑 (像素，推薦 400~800)
    bossKitingRadius: 220,    // 👑 首領戰鬥環繞風箏距離 (像素，推薦 180~280，保持在首領附近安全輸出)
    preferredAffixes: ['targets', 'cooldown', 'damage'], // ✨ 技能升級詞綴偏好優先名單 (+目標, 冷卻縮減, 傷害提升 等)
    skillDeitySettings: {}, // 👑 國際版專屬：各職業核心技能神祇 (Skill Deity) 偏好順位名單
    autoPickCard: true,       // 自動升級選卡
    stealthCardPicker: false, // 🥷 隱藏選卡介面 (背景自動選擇技能/道具)
    autoResume: false,        // 自動解除暫停 (切分頁/ESC 自動繼續，預設關閉)
    backgroundMode: false,    // 🔄 允許縮小視窗與切換分頁 (背景持續運行 60 FPS，預設關閉)
    autoLogin: true,          // 🔑 自動登入與選角色 (維修/斷線/重新整理自動進入遊戲大廳並恢復掛機，預設開啟)
    resumeOnReload: true,     // 🔄 重整/斷線後自動恢復掛機 (若重整前為啟動中，登入後自動繼續掛機)
    charSlot: 1,              // 👤 目標角色編號 (1~15，左上為1往右為2，換行接續)
    autoReloadOnLobbyIdle: false, // 🔄 卡在大廳 4 分鐘無動作自動重整網頁 (預設關閉，開啟需確認排隊風險)
    autoRestart: true,        // 結算畫面自動重開
    autoLootRoll: true,       // 🎁 自動組隊結算分寶 (Auto Loot Roll)
    lootRollMode: 'greed_need_legendary', // 分寶策略: 'greed_need_legendary'(傳奇Need其餘Greed), 'all_greed'(全部Greed), 'all_pass'(全部放棄)
    prioritizeDeity: true,    // 優先選擇神祇 (Deity)
    prioritizeRarity: true,   // 級別最高優先 (傳說>史詩>稀有>優良>普通)
    selectedJob: 'swordsman', // 當前選擇職業
    cardStrategy: 'rarity_first', // 選卡策略: 'rarity_first', 'keyword', 'priority', 'first'
    cardKeywords: '狂擊, 怒爆, 治癒, 火球, 火箭, 暴擊, 攻擊, 攻速, 力量, 敏捷, 體質, 幸運, 智力, Heal, Fire, Magnum, Bash, HP, ATK, ASPD, Critical',
    pickDelayMs: 1450,        // 選卡基礎延遲（毫秒，防反作弊推薦 ≥1300ms）
    targetStageIndex: -1,     // 相容舊版
    levelUpMode: 'instant',   // 升級方式: 'instant'(立即升級), 'accumulate'(累積升級)
    autoOpenBank: true,       // 累積模式下是否自動點擊開啟批次選卡 (按 B)
    bankTriggerMode: 'immediate', // 累積批次開啟排程: 'immediate'(即時), 'interval_30'(每30秒), 'interval_60'(每60秒)
    departureMode: 'normal',   // 🎮 關卡模式 (國際版: 'normal' 正常 data-easy="0" / 'easy' 簡單 data-easy="1")
    departureSpeed: 3,         // ⚡ 出發倍速 (國際版: 1/2/3 data-speed="1/2/3"；台版專屬戰鬥 2x)
    auto2xSpeed: true,        // ⚡ 單人進場自動開啟最高倍速 (台版 2x / 國際版 3x，預設開啟)
    // ⚙️ 官方原生自動輔助功能 (Native Automations)
    nativeAutoSkill: false,    // 國際版原生：自動技能 (按 pk-bar 自動技能)
    nativeAutoChest: false,    // 國際版原生：自動寶箱 (按 pk-bar 自動寶箱)
    hansAutoPick: false,       // 台版 HANS 原生：我很強，自動選 (#fp-auto / #fp-check-auto)
    hansFastFlip: false,       // 台版 HANS 原生：翻牌特效關閉 (#fp-fast / #fp-check)
    hansSaveCards: false,      // 台版 HANS 原生：保存升級選卡 (#sv-check)
    hansSaveChests: false,     // 台版 HANS 原生：保存寶箱 (#sv-check-ch)
    hansCompactDrop: false,    // 台版 HANS 原生：精簡掉落顯示 (#lu-p-compact)
    hansHideGround: false,     // 台版 HANS 原生：隱藏地上掉落物 (#lu-p-hide)
    customDiffEnabled: false, // 是否自訂關卡難度 (出發確認時自動同步)
    difficulty: {
      count: 1.0,             // 敵人數量 (國際版 1.0~3.5 / 台版 HANS 1.0~20.0 即 100%~2000%)
      damage: 1.0,            // 敵人傷害 (國際版 1.0~1.75 / 台版 HANS 1.0~20.0 即 100%~2000%)
      hp: 1.0,                // 敵人生命 (國際版 1.0~2.5 / 台版 HANS 1.0~20.0 即 100%~2000%)
      speed: 1.0,             // 敵人速度 (國際版 1.0~1.75 / 台版 HANS 1.0~20.0 即 100%~2000%)
      events: 1.0,            // 事件數量 (國際版 1.0~2.5 / 台版 HANS 1.0~20.0 即 100%~2000%)
      tier: 1,                // 刷關等級 1~20 (台版 HANS 專屬，國際版無此欄)
      bossUp: false,          // 👑 更強的首領 (國際版 T3 進階詞綴)
      revenge: false,         // 💀 復仇 (國際版 T3 進階詞綴)
      totem: false,           // 🗿 薩滿圖騰 (國際版 T3 進階詞綴)
      caster: false           // 🔮 薩滿施法者 (國際版 T3 進階詞綴)
    },
    hudSettingsOpen: false,   // 展開外掛工具列下方的設定
    stats: {
      runsStarted: 0,
      victories: 0,
      deaths: 0,
      aborted: 0,
      cardsPicked: 0,
      restarts: 0,
      resumes: 0,
      lobbiesPicked: 0,
      festivalsEntered: 0,
      focusedSkills: 0,
      banishedSkills: 0
    }
  };

  function loadConfig() {
    try {
      let saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) saved = localStorage.getItem('ro_survivors_helper_v16');
      if (!saved) saved = localStorage.getItem('ro_survivors_helper_v14');
      if (saved) {
        const parsed = JSON.parse(saved);
        const merged = Object.assign({}, defaultConfig, parsed);
        merged.autoCardSynth = merged.autoCardSynth === true;
        if (!Number.isSafeInteger(merged.autoCardSynthBudget) || merged.autoCardSynthBudget < 1) merged.autoCardSynthBudget = 0;
        merged.autoCardSynthRecipes = Array.isArray(merged.autoCardSynthRecipes)
          ? merged.autoCardSynthRecipes.filter(choice => choice && /^\d+$/.test(choice.id) &&
            typeof choice.name === 'string' && choice.name && typeof choice.result === 'string' && choice.result) : [];
        merged.autoSellEnabled = merged.autoSellEnabled === true;
        merged.autoSellQualities = Array.isArray(merged.autoSellQualities)
          ? [...new Set(merged.autoSellQualities.filter(q => Number.isInteger(q) && q >= 0 && q <= 4))] : [];
        if (!Number.isInteger(merged.autoSellTier) || merged.autoSellTier < 1 || merged.autoSellTier > 11) merged.autoSellTier = 0;

        // 依使用者需求：每次重整網頁時，統計數據 (進圖、通關、失敗、中斷) 自動重置為 0，保持當前會話全新統計
        merged.stats = Object.assign({}, defaultConfig.stats);

        for (const k of ['nativeAutoSkill', 'nativeAutoChest', 'hansAutoPick', 'hansFastFlip', 'hansSaveCards', 'hansSaveChests', 'hansCompactDrop', 'hansHideGround']) {
          if (typeof merged[k] !== 'boolean') merged[k] = false;
        }
        if (typeof merged.partyEnabled !== 'boolean') {
          merged.partyEnabled = Boolean(merged.autoReParty || merged.autoAcceptPartyCheck);
        }
        merged.autoAcceptPartyCheck = merged.partyEnabled;
        merged.autoReParty = merged.partyEnabled;

        // 掛機守護：若開啟自動恢復掛機且前次處於啟動狀態，則在重整或斷線重連後保持啟動
        if (merged.resumeOnReload && merged._runningBeforeReload) {
          merged.enabled = true;
          console.log('[RO Controller] 🔄 偵測到網頁重整前處於掛機中，自動恢復為啟動狀態！');
        } else {
          merged.enabled = false;
        }

        // 若舊版儲存了已移除的 keyword 策略，自動轉移至 rarity_first
        if (merged.cardStrategy === 'keyword') {
          merged.cardStrategy = 'rarity_first';
        }

        // 若舊版儲存了已移除的關卡 (7 關、8 關或 9 關)，自動轉移至 auto
        if (merged.targetStage === 'prt_castle' || merged.targetStage === 'orcs' || merged.targetStage === 'pyramid') {
          merged.targetStage = 'auto';
        }

        // 難度設定防呆補全
        if (!merged.difficulty || typeof merged.difficulty !== 'object') {
          merged.difficulty = Object.assign({}, defaultConfig.difficulty);
        } else {
          merged.difficulty = Object.assign({}, defaultConfig.difficulty, merged.difficulty);
        }
        // 台版 HANS 刷關等級防呆
        if (!Number.isInteger(merged.difficulty.tier) || merged.difficulty.tier < 1 || merged.difficulty.tier > 20) {
          merged.difficulty.tier = 1;
        }
        // 難度各項滑桿範圍防呆 (台版 HANS 支援 1.0~20.0 即 100%~2000%；國際版為 1.0~3.5)
        const maxDiffAllowed = IS_HANS_SERVER ? 20.0 : 3.5;
        for (const k of ['count', 'damage', 'hp', 'speed', 'events']) {
          const v = Number(merged.difficulty[k]);
          merged.difficulty[k] = (Number.isFinite(v) && v >= 1.0 && v <= maxDiffAllowed) ? v : 1.0;
        }
        // 國際版 T3 進階挑戰詞綴防呆
        for (const k of ['bossUp', 'revenge', 'totem', 'caster']) {
          if (typeof merged.difficulty[k] !== 'boolean') {
            merged.difficulty[k] = false;
          }
        }

        if (typeof merged.auto2xSpeed !== 'boolean') {
          merged.auto2xSpeed = true;
        }
        if (typeof merged.autoFestival !== 'boolean') {
          merged.autoFestival = false;
        }
        if (typeof merged.autoFestivalGacha !== 'boolean') {
          merged.autoFestivalGacha = true;
        }
        if (typeof merged.festivalGachaSkipAnim !== 'boolean') {
          merged.festivalGachaSkipAnim = true;
        }
        if (merged.departureMode !== 'normal' && merged.departureMode !== 'easy') {
          merged.departureMode = 'normal';
        }
        const parsedSpeed = parseInt(merged.departureSpeed, 10);
        merged.departureSpeed = (parsedSpeed >= 1 && parsedSpeed <= 3) ? parsedSpeed : 3;
        if (typeof merged.targetChapter !== 'number') {
          merged.targetChapter = 0;
        }
        if (typeof merged.targetLap !== 'number') {
          merged.targetLap = 0;
        }
        if (typeof merged.autoAcceptPartyCheck !== 'boolean') {
          merged.autoAcceptPartyCheck = false;
        }
        if (typeof merged.backgroundMode !== 'boolean' || !merged._bgEscDefaultOffV1) {
          if (!merged._bgEscDefaultOffV1) {
            merged.backgroundMode = false;
            merged.autoResume = false;
            merged._bgEscDefaultOffV1 = true;
          }
        }
        isBackgroundModeActive = !!merged.backgroundMode;
        if (typeof merged.autoLogin !== 'boolean' || !merged._autoLoginDefaultOnV3) {
          if (!merged._autoLoginDefaultOnV3) {
            merged.autoLogin = true;
            merged._autoLoginDefaultOnV3 = true;
          }
        }
        if (typeof merged.resumeOnReload !== 'boolean') {
          merged.resumeOnReload = true;
        }
        merged.charSlot = Math.max(1, Math.min(15, parseInt(merged.charSlot, 10) || 1));
        if (typeof merged.autoReloadOnLobbyIdle !== 'boolean') {
          merged.autoReloadOnLobbyIdle = false;
        }
        if (typeof merged.neverReplaceDeity !== 'boolean') {
          merged.neverReplaceDeity = typeof merged.itemSettings?.neverReplaceDeity === 'boolean'
            ? merged.itemSettings.neverReplaceDeity
            : true;
        }
        if (typeof merged.autoMovement !== 'boolean') {
          merged.autoMovement = true;
        }
        if (!['smart_loot', 'orbital', 'stationary_defense'].includes(merged.movementMode)) {
          merged.movementMode = 'smart_loot';
        }
        if (!merged.kitingRadius || merged.kitingRadius === 180) {
          merged.kitingRadius = 800;
        } else {
          merged.kitingRadius = Math.max(100, Math.min(1200, parseInt(merged.kitingRadius, 10) || 800));
        }
        if (typeof merged.autoReParty !== 'boolean') {
          merged.autoReParty = false;
        }
        if (!['leader', 'member'].includes(merged.partyRole)) {
          merged.partyRole = 'leader';
        }
        if (!Array.isArray(merged.partyInviteFriends)) {
          merged.partyInviteFriends = [];
        }
        // 互斥防呆：若開啟組隊同意且非隊長，自動進入地圖保持關閉
        if (merged.autoAcceptPartyCheck && merged.partyRole === 'member') {
          merged.autoEnterMap = false;
        }

        if (typeof merged.banishOnlyWhenSlotsFull !== 'boolean') {
          merged.banishOnlyWhenSlotsFull = true;
        }
        if (typeof merged.autoRerollCards !== 'boolean') {
          merged.autoRerollCards = true;
        }
        if (typeof merged.autoRerollAllAfterSingle !== 'boolean') {
          merged.autoRerollAllAfterSingle = true;
        }
        merged.autoRerollDeck = false;
        if (typeof merged.autoLootRoll !== 'boolean') {
          merged.autoLootRoll = true;
        }
        if (!['greed_need_legendary', 'all_greed', 'all_pass'].includes(merged.lootRollMode)) {
          merged.lootRollMode = 'greed_need_legendary';
        }

        // 統計數據防呆規格化
        if (!merged.stats || typeof merged.stats !== 'object') {
          merged.stats = Object.assign({}, defaultConfig.stats);
        } else {
          merged.stats.deaths = Number(merged.stats.deaths) || 0;
        }

        // 深度規格化整合 jobSettings，確保所有職業的 focus 與 banish 皆存在且為有效陣列 (防呆避免 TypeError)
        const cleanJobSettings = JSON.parse(JSON.stringify(DEFAULT_JOB_SETTINGS));
        if (parsed.jobSettings && typeof parsed.jobSettings === 'object') {
          for (const [jobKey, jobCfg] of Object.entries(parsed.jobSettings)) {
            if (cleanJobSettings[jobKey] && jobCfg && typeof jobCfg === 'object') {
              cleanJobSettings[jobKey] = {
                focus: Array.isArray(jobCfg.focus) ? jobCfg.focus : [...(cleanJobSettings[jobKey].focus || [])],
                banish: Array.isArray(jobCfg.banish) ? jobCfg.banish : [...(cleanJobSettings[jobKey].banish || [])]
              };
            }
          }
        }
        // 若使用舊版法師預設值，無縫升級為三導管標準箭術配置 (並確保所有非導管技能皆在放逐清單)
        if (cleanJobSettings.mage) {
          const oldMageFocus = JSON.stringify(cleanJobSettings.mage.focus);
          if (oldMageFocus === JSON.stringify(['火箭術', '雷爆術']) || oldMageFocus === JSON.stringify(['火箭術'])) {
            cleanJobSettings.mage.focus = [...DEFAULT_JOB_SETTINGS.mage.focus];
          }
          if (!Array.isArray(cleanJobSettings.mage.banish)) {
            cleanJobSettings.mage.banish = [...DEFAULT_JOB_SETTINGS.mage.banish];
          } else {
            DEFAULT_JOB_SETTINGS.mage.banish.forEach(bSkill => {
              if (!cleanJobSettings.mage.focus.includes(bSkill) && !cleanJobSettings.mage.banish.includes(bSkill)) {
                cleanJobSettings.mage.banish.push(bSkill);
              }
            });
          }
        }
        merged.jobSettings = cleanJobSettings;
        return merged;
      }
    } catch (e) {
      console.warn('[RO Controller] 讀取設定失敗，使用預設值', e);
    }
    const def = Object.assign({}, defaultConfig);
    def.jobSettings = JSON.parse(JSON.stringify(DEFAULT_JOB_SETTINGS));
    return def;
  }

  function saveConfig() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch (e) {
      console.warn('[RO Controller] 儲存設定失敗', e);
    }
  }

  // ==========================================
  // 3.1 選卡與道具選擇歷史紀錄庫 (Pick History Storage)
  // ==========================================
  const STORAGE_KEY_HISTORY = 'ro_survivors_pick_history_v1';

  function loadPickHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_HISTORY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 50);
      }
    } catch (e) {
      console.warn('[RO Controller] 讀取選卡歷史紀錄失敗', e);
    }
    return [];
  }

  function savePickHistory() {
    try {
      localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(pickHistory.slice(0, 50)));
    } catch (e) {
      console.warn('[RO Controller] 儲存選卡歷史紀錄失敗', e);
    }
  }

  let pickHistory = loadPickHistory();
  let currentPickActions = [];

  function recordPickHistory(type, cards, chosenIndex, chosenCard, actionsTaken = []) {
    try {
      if (!chosenCard || !cards || cards.length === 0) return;
      const idInfo = getCardSkillIdentity(chosenCard);
      const candidates = cards.map((c, i) => {
        const cName = c.querySelector('.pk-name')?.textContent?.trim() || `#${i + 1}`;
        const cSub = c.querySelector('.pk-sub')?.textContent?.trim() || '';
        const lines = Array.from(c.querySelectorAll('.pk-lines li'))
          .map(li => li.textContent.trim())
          .filter(Boolean);
        const cDesc = lines.join(' · ') || '';
        const cRarity = getCardRarity(c);
        const cId = getCardSkillIdentity(c);
        const isChosen = (i === chosenIndex);
        return {
          index: i,
          name: cName,
          sub: cSub,
          desc: cDesc,
          lines: lines,
          rarity: cRarity,
          rarityName: RARITY_NAMES[cRarity] || '普通',
          isColdClone: cId ? cId.isColdClone : false,
          originalSkill: cId ? cId.originalSkill : '',
          isChosen: isChosen
        };
      });

      const chosenLines = Array.from(chosenCard.querySelectorAll('.pk-lines li'))
        .map(li => li.textContent.trim())
        .filter(Boolean);
      const chosenDesc = chosenLines.join(' · ') || '';
      const chosenRarity = getCardRarity(chosenCard);
      const record = {
        id: Date.now() + '_' + Math.floor(Math.random() * 1000),
        timestamp: Date.now(),
        timeStr: new Date().toLocaleTimeString('zh-TW', { hour12: false }),
        type: type,
        typeName: type === 'deity' ? '👑 技能神祇' : (type === 'chest' ? '📦 寶箱道具' : (type === 'story' ? '📖 劇情獎勵' : '⭐ 升級技能')),
        totalCandidates: cards.length,
        chosenIndex: chosenIndex,
        chosenName: chosenCard.querySelector('.pk-name')?.textContent?.trim() || `#${chosenIndex + 1}`,
        chosenSub: chosenCard.querySelector('.pk-sub')?.textContent?.trim() || '',
        chosenDesc: chosenDesc,
        chosenLines: chosenLines,
        chosenRarity: chosenRarity,
        chosenRarityName: RARITY_NAMES[chosenRarity] || '普通',
        chosenIsClone: idInfo ? idInfo.isColdClone : false,
        chosenOriginalSkill: idInfo ? idInfo.originalSkill : '',
        candidates: candidates,
        actionsTaken: Array.isArray(actionsTaken) ? [...actionsTaken] : []
      };

      pickHistory.unshift(record);
      if (pickHistory.length > 50) {
        pickHistory = pickHistory.slice(0, 50);
      }
      savePickHistory();
      const histModal = document.getElementById('ro-helper-history-modal');
      if (histModal && histModal.style.display !== 'none') {
        renderHistoryModalContent();
      }
    } catch (e) {
      console.warn('[RO Controller] 記錄選卡歷史例外:', e);
    }
  }

  const config = loadConfig();

    // 取得該職業在遊戲中所有可選技能 (若為二轉進階職業，自動合併一轉基礎技能，且普攻去重置頂)
  function getJobSkills(jobKey) {
    const targetKey = jobKey || config.selectedJob || "swordsman";
    const job = JOB_DATABASE[targetKey];
    if (!job) return [];

    // 若為一轉基礎職業或無 base 定義，直接返回自身 skills
    if (!job.base || !JOB_DATABASE[job.base]) {
      return [...(job.skills || [])];
    }

    // 若為二轉進階職業，整合一轉基礎職業技能
    const baseJob = JOB_DATABASE[job.base];
    const combined = [];
    const seenNames = new Set();

    // 1. 保證普通攻擊排在第 1 位
    combined.push(BASIC_ATTACK_SKILL);
    seenNames.add("普通攻擊");
    seenNames.add("Basic Attack");

    // 2. 加入當前二轉進階職業的技能 (排除重複普攻)
    (job.skills || []).forEach(s => {
      if (s.id !== "basic_attack" && !seenNames.has(s.name)) {
        seenNames.add(s.name);
        combined.push(s);
      }
    });

    // 3. 加入一轉基礎職業的技能 (例如法師的火箭/冰箭/雷擊等)
    (baseJob.skills || []).forEach(s => {
      if (s.id !== "basic_attack" && !seenNames.has(s.name)) {
        seenNames.add(s.name);
        combined.push(s);
      }
    });

    return combined;
  }

  // 安全取得並規格化指定職業的技能配置 (確保 focus 與 banish 恆為 Array，防呆防爆)
  function getJobConfig(jobKey) {
    if (!config.jobSettings || typeof config.jobSettings !== 'object') {
      config.jobSettings = JSON.parse(JSON.stringify(DEFAULT_JOB_SETTINGS));
    }
    const def = DEFAULT_JOB_SETTINGS[jobKey] || { focus: [], banish: [] };
    if (!config.jobSettings[jobKey] || typeof config.jobSettings[jobKey] !== 'object') {
      config.jobSettings[jobKey] = JSON.parse(JSON.stringify(def));
    }
    const cur = config.jobSettings[jobKey];
    if (!Array.isArray(cur.focus)) {
      cur.focus = Array.isArray(def.focus) ? [...def.focus] : [];
    }
    if (!Array.isArray(cur.banish)) {
      cur.banish = Array.isArray(def.banish) ? [...def.banish] : [];
    }
    return cur;
  }

  // ==========================================
  // 4. 狀態機與計時器 (State & Timers)
  // ==========================================
  let isPickingCard = false;
  let isWalkingToNpc = false;
  let walkingSince = 0;
  let hansCaptainStep = null;
  let isSelectingLobby = false;
  let hasBanishedInThisPick = false;
  let pickerRetryTimer = null;
  let pickedActionAttempts = new Set();
  let cardPickerOpenedAt = 0; // 選卡介面開啟時間戳記 (看門狗防呆防卡死)
  let currentGameState = 'UNKNOWN';
  let lastKnownGameState = 'UNKNOWN';
  let lobbyEnteredAt = 0;              // 返回大廳的時間戳記 (用於結算後冷卻等待)
  let wasInParty = false;              // 記錄上局是否處於組隊狀態 (防剛回大廳瞬間單人搶進)
  let originalLeaderName = '';         // 記錄上一局或剛進大廳時的原隊長名稱 (隊員模式下用於偵測隊長退隊)
  const LOBBY_POST_RUN_COOLDOWN_MS = 15000; // 結算回大廳後之隊友同步安全緩衝期 (放寬至 15 秒)
  let partyLeaveTriggered = false;     // 本次返回大廳後是否已觸發過退隊重組
  let partyLeftAt = 0;                 // 退出隊伍的時間戳記 (退隊後伺服器狀態重置緩衝)
  let partyAllReadyAt = 0;             // 全員入隊且就緒的時間戳記 (出發前連線穩定緩衝)
  let lastInviteSentAt = 0;            // 上次向好友發送組隊邀請的時間戳記 (防狂點)
  let isLeavingParty = false;          // 是否正在執行退隊中

  // 🛡️ 組隊階梯式守護與防死迴圈逾時保護常數 (Two-Phase Party Scheme Guards)
  const SCHEME_A_WAIT_MEMBERS_TIMEOUT_MS = 60000;     // 方案 A：原生隊伍等待隊友最長時間 (60 秒)
  const SCHEME_A_NO_REPARTY_SOLO_TIMEOUT_MS = 120000; // 未勾選重組時：等待滿 120 秒後自行單人出發
  const REPARTY_LEADER_POST_LEAVE_COOLDOWN_MS = 10000;// 方案 B：隊長退出隊伍後等待 10 秒才開始重新發送邀請
  const PARTY_LEADER_INVITE_TIMEOUT_MS = 20000;       // 隊長邀請單一好友逾時 (20秒未入隊則略過)
  const PARTY_LEADER_WAIT_READY_TIMEOUT_MS = 60000;   // 隊長等隊友同頻道廣場就緒逾時 (60秒)
  const PARTY_MEMBER_WAIT_INVITE_TIMEOUT_MS = 90000;  // 隊員無隊伍待命逾時 (90秒後自動單人出發)
  const PARTY_MEMBER_WAIT_START_TIMEOUT_MS = 130000;  // 隊員在隊伍中等隊長出發逾時 (130秒後自動退隊出發)

  let memberWaitPartySince = 0;        // 隊員端無隊伍待命開始時間
  let memberPartyIdleSince = 0;        // 隊員端在隊伍中等隊長出發開始時間
  let leaderWaitReadySince = 0;        // 隊長端等待隊友就緒開始時間
  let friendInviteStats = {};          // 隊長發送邀請次數與時間戳記: { [friendName]: { count, firstSentAt } }
  let friendInviteSkipped = new Set(); // 本輪大廳已逾時略過的好友清單
  let festivalNavPhase = 0; // 0: 待命, 1: 走向遠征隊長座標, 2: 從隊長走向節慶主持人
  let navStepCount = 0;
  let statusTextEl = null;
  let statsEl = null;
  let stateBadgeEl = null;
  let jobSkillsContainer = null;
  let activeToastEl = null;
  let toastTimer = null;

  /**
   * 遊戲內懸浮半透明通知 Toast
   */
  function showToast(msg, durationMs = 2500) {
    try {
      if (!document.body) return;
      if (!activeToastEl) {
        activeToastEl = document.createElement('div');
        activeToastEl.id = 'ro-helper-toast';
        activeToastEl.style.cssText = `
          position: fixed;
          top: 24px;
          left: 50%;
          transform: translateX(-50%);
          background: rgba(15, 23, 42, 0.94);
          color: #f8fafc;
          border: 1px solid #38bdf8;
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.6), 0 0 12px rgba(56, 189, 248, 0.4);
          padding: 8px 18px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 600;
          z-index: 999999;
          pointer-events: none;
          transition: opacity 0.25s ease, transform 0.25s ease;
          text-align: center;
          letter-spacing: 0.5px;
        `;
        document.body.appendChild(activeToastEl);
      }
      activeToastEl.textContent = msg;
      activeToastEl.style.opacity = '1';
      activeToastEl.style.transform = 'translateX(-50%) translateY(0)';

      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (activeToastEl) {
          activeToastEl.style.opacity = '0';
          activeToastEl.style.transform = 'translateX(-50%) translateY(-10px)';
        }
      }, durationMs);
    } catch (e) {
      console.warn('[RO Controller] showToast 例外:', e);
    }
  }

  function updateStatus(text) {
    if (statusTextEl && statusTextEl.textContent !== text) {
      statusTextEl.textContent = text;
      statusTextEl.closest('.ro-h-status-box')?.setAttribute('title', text);
    }
  }

  function updateStateBadge(state) {
    if (!stateBadgeEl) return;
    const stateMap = {
      SPLASH: '標題畫面',
      CHAR_SELECT: '角色選擇',
      LOBBY: '普隆德拉大廳',
      LOBBY_PICKER: '🌐 選擇分流',
      STAGES_WINDOW: '關卡清單',
      FESTIVAL_WINDOW: '🏮 燈籠節活動',
      NPC_DIALOG: '出發確認',
      WIKI_WINDOW: '圖書館 (Wiki)',
      IN_COMBAT: '戰鬥中',
      CARD_PICKER: '⭐ 升級選卡中',
      PAUSED: '⏸️ 遊戲暫停中',
      STORY: '劇情對話',
      GAME_OVER: '戰鬥結算',
      UNKNOWN: '未知狀態'
    };
    stateBadgeEl.textContent = stateMap[state] || state;
  }

  function resetAllStats() {
    config.stats = {
      runsStarted: 0,
      victories: 0,
      deaths: 0,
      aborted: 0,
      cardsPicked: 0,
      restarts: 0,
      resumes: 0,
      lobbiesPicked: 0,
      festivalsEntered: 0,
      focusedSkills: 0,
      banishedSkills: 0
    };
    lastBattleWon = null;
    saveConfig();
    updateUIStats();
    showToast(t('stats_reset_toast') || '統計數據已重設為 0', 2000);
  }

  function updateUIStats() {
    if (statsEl) {
      const isEn = config.lang === 'en';
      const runs = config.stats.runsStarted || 0;
      const wins = config.stats.victories || 0;
      const deaths = config.stats.deaths || 0;
      const aborts = config.stats.aborted || 0;
      const deathColor = deaths > 0 ? '#f87171' : '#cbd5e1';
      const abortColor = aborts > 0 ? '#fbbf24' : '#cbd5e1';

      statsEl.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
          <div>
            <span>${t('stats_runs')}: <b>${runs}</b></span> | <span style="color: #34d399;">${t('stats_victories')}: <b>${wins}</b></span> | <span style="color: ${deathColor};">${t('stats_deaths')}: <b>${deaths}</b></span> | <span style="color: ${abortColor};" title="${isEn ? 'Manual Exit / Disconnected' : '手動放棄 / ESC退出 / 斷線'}">${t('stats_aborted')}: <b>${aborts}</b></span>
          </div>
          <button id="ro-h-stats-reset-btn" class="ro-h-stats-reset-btn" title="${t('stats_reset_tooltip') || '點擊清除並重設所有統計數據'}">${t('stats_reset_btn') || '🧹 重設'}</button>
        </div>
      `;
      const resetBtn = document.getElementById('ro-h-stats-reset-btn');
      if (resetBtn) {
        resetBtn.onclick = (e) => {
          e.stopPropagation();
          resetAllStats();
        };
      }
    }
  }

  function isVisible(idOrEl) {
    const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    if (!el) return false;
    return !el.classList.contains('hidden');
  }

  // 鍵盤移動與 NPC 識別控制函式
  const ALL_MOVE_KEYS = [
    { key: 'w', code: 'KeyW' },
    { key: 'a', code: 'KeyA' },
    { key: 's', code: 'KeyS' },
    { key: 'd', code: 'KeyD' }
  ];
  // pressMoveKeys 每次呼叫都獨佔鍵盤控制權：啟動時先取消前一筆尚未到期的放鍵計時器，
  // 避免舊計時器事後觸發 keyup / callback，誤放掉新按下的鍵或把 isWalkingToNpc 清掉 (逾時計時器競態)。
  let moveKeyTimer = null;
  let moveKeyToken = 0;
  // 按鍵持續時間與看門狗逾時必須一致：看門狗門檻需大於最長持續時間，
  // 否則會在 pressMoveKeys 自己的放鍵計時器到期前就搶先放鍵，白白打斷正常走位。
  const NPC_WALK_MAX_HOLD_MS = 1500;
  const NPC_WALK_WATCHDOG_MS = NPC_WALK_MAX_HOLD_MS + 400;

  function releaseAllMovementKeys() {
    if (moveKeyTimer) { clearTimeout(moveKeyTimer); moveKeyTimer = null; }
    moveKeyToken++;
    for (const k of ALL_MOVE_KEYS) {
      window.dispatchEvent(new KeyboardEvent('keyup', { key: k.key, code: k.code, bubbles: true }));
    }
    isWalkingToNpc = false;
    hansCaptainStep = null;
  }

  function pressMoveKeys(keys, durationMs, callback) {
    if (moveKeyTimer) {
      // 前一筆按鍵尚未放開就被新的一筆取代：先放掉舊鍵，計時器歸零後再接手，
      // 確保舊計時器之後絕不會再對目前這筆按鍵動手。
      clearTimeout(moveKeyTimer);
      moveKeyTimer = null;
      for (const k of ALL_MOVE_KEYS) {
        window.dispatchEvent(new KeyboardEvent('keyup', { key: k.key, code: k.code, bubbles: true }));
      }
    }
    const token = ++moveKeyToken;
    for (const k of keys) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: k.key, code: k.code, bubbles: true }));
    }
    moveKeyTimer = setTimeout(() => {
      if (token !== moveKeyToken) return; // 已被更新的一筆按鍵取代，交由新計時器負責
      moveKeyTimer = null;
      for (const k of keys) {
        window.dispatchEvent(new KeyboardEvent('keyup', { key: k.key, code: k.code, bubbles: true }));
      }
      if (callback) callback();
    }, durationMs);
  }

  function walkToHansCaptain(label) {
    return walkToHansNpc(label, '🏰 大廳：走向遠征隊長...');
  }

  function walkToHansNpc(label, status) {
    const stage = document.getElementById('stage');
    const bounds = stage?.getBoundingClientRect();
    const target = label?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height || !target?.width || !target.height) return false;
    updateStatus(status);
    const now = performance.now();
    const previous = hansCaptainStep?.status === status ? hansCaptainStep : null;
    if (isWalkingToNpc) {
      if (now - walkingSince > NPC_WALK_WATCHDOG_MS) { isWalkingToNpc = false; releaseAllMovementKeys(); }
      else return true;
    }
    // 賣完裝備後卡在商人面前：原生尋路逾時未移動就放棄等待，改方向鍵走
    if (now < (previous?.pathUntil || 0) && now - (previous?.lastPath || 0) < 1900) return true;

    // The captain label ends above his head. The player label starts near their feet.
    const player = document.querySelector('#lobby-labels .lobby-name.self')?.getBoundingClientRect();
    const x = target.left + target.width / 2;
    const y = target.bottom + Math.min(190, bounds.height * 0.15);
    const dx = x - (player?.width ? player.left + player.width / 2 : bounds.left + bounds.width / 2);
    const dy = y - (player?.height ? player.top : bounds.top + bounds.height * 0.55);
    const distance = Math.hypot(dx, dy);
    const stalled = previous && previous.distance - distance < 8 ? previous.stalled + 1 : 0;
    const lastPath = previous?.lastPath ?? -Infinity;
    // 靠鍵盤走向隊長，不點地（會誤點到人）

    const horizontal = dx < 0 ? { key: 'a', code: 'KeyA' } : { key: 'd', code: 'KeyD' };
    const vertical = dy < 0 ? { key: 'w', code: 'KeyW' } : { key: 's', code: 'KeyS' };
    const SOUTH = { key: 's', code: 'KeyS' };
    const NORTH = { key: 'w', code: 'KeyW' };
    const EAST = { key: 'd', code: 'KeyD' };
    const WEST = { key: 'a', code: 'KeyA' };
    const SIDE_PULSE_MS = 300;
    const SIDE_PULSES = 3;
    const PROBE_PULSES = 2;
    const keys = [];
    let detour = null;
    if (Math.abs(dx) >= 45) keys.push(horizontal);
    if (Math.abs(dy) >= 72) keys.push(vertical);
    if (!keys.length) keys.push(Math.abs(dx) > Math.abs(dy) ? horizontal : vertical);
    let duration = Math.min(NPC_WALK_MAX_HOLD_MS, Math.max(400, Math.round(distance * 3)));

    if (stalled || previous?.detour) {
      // 卡住時改走固定方向的側向繞路：先鎖定前進軸向（擋住進度的那一軸）與一個
      // 固定側向，撐過幾次側移脈衝 (即使距離暫時變大) 再往前探測，而不是每次都
      // 朝著目標方向重新計算，導致在障礙物邊緣原地來回打轉。
      const obstacleAxis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      const prev = previous?.detour;
      if (prev) {
        detour = { ...prev, tries: prev.tries + 1 };
        if (detour.phase === 'side' && detour.tries >= SIDE_PULSES) {
          detour = { ...detour, phase: 'probe', tries: 0, refDistance: distance };
        } else if (detour.phase === 'probe' && detour.tries >= PROBE_PULSES) {
          const progressed = detour.refDistance - distance > 10;
          if (progressed) {
            detour = { ...detour, stuckCycles: 0, phase: 'resume', tries: 0, refDistance: distance };
          } else {
            const stuckCycles = detour.stuckCycles + 1;
            const dir = stuckCycles >= 2 ? (detour.dir.key === 's' ? NORTH : detour.dir.key === 'w' ? SOUTH : detour.dir.key === 'd' ? WEST : EAST) : detour.dir;
            detour = { ...detour, dir, stuckCycles: stuckCycles >= 2 ? 0 : stuckCycles, phase: 'side', tries: 0, refDistance: distance };
          }
        }
      } else {
        detour = {
          axis: obstacleAxis,
          dir: obstacleAxis === 'horizontal' ? SOUTH : EAST,
          phase: 'side',
          tries: 1,
          stuckCycles: 0,
          refDistance: distance
        };
      }
      if (detour.phase === 'resume') {
        detour = null; // 已繞過障礙並接近目標，回復一般導航邏輯
      } else {
        const forwardKey = detour.axis === 'horizontal' ? horizontal : vertical;
        const stepKey = detour.phase === 'side' ? detour.dir : forwardKey;
        keys.splice(0, keys.length, stepKey);
        duration = SIDE_PULSE_MS;
      }
    }
    // 接近目標時避免用最長的 1500ms 按鍵脈衝，以免衝過頭或鎖死按鍵。
    if (distance < 160) duration = Math.min(duration, 350);
    hansCaptainStep = { status, distance, stalled, lastPath, detour };
    isWalkingToNpc = true; walkingSince = now;
    pressMoveKeys(keys, duration, () => { isWalkingToNpc = false; });
    return true;
  }

  function isCaptainPrompt(text) {
    if (!text) return false;
    const t = text.toLowerCase();
    // 關鍵修復：加入 '船長'，支援台版官方互動對話「和船長說話」
    const match = t.includes('隊長') || t.includes('船長') || t.includes('captain') || t.includes('capitán') || t.includes('capitan') || t.includes('capitão') || t.includes('capitao') || t.includes('遠征') || t.includes('出征') || t.includes('expedition');
    const exclude = t.includes('圖書館') || t.includes('書庫') || t.includes('bibliotec') || t.includes('librar') || t.includes('主持人') || t.includes('使者') || t.includes('燈籠') || t.includes('anfitriona') || t.includes('festival') || t.includes('造型') || t.includes('stylist') || t.includes('鐵匠') || t.includes('herrero') || t.includes('smith') || t.includes('郵') || t.includes('correo') || t.includes('postman') || t.includes('司儀') || t.includes('坐騎') || t.includes('卡普拉') || t.includes('拍賣') || t.includes('轉生') || t.includes('回收');
    return match && !exclude;
  }

  function isFestivalPrompt(text) {
    if (!text) return false;
    const t = text.toLowerCase();
    const match = t.includes('主持人') || t.includes('節慶') || t.includes('使者') || t.includes('燈籠') || t.includes('anfitriona') || t.includes('festival') || t.includes('hostess') || t.includes('anfitriã') || t.includes('anfitria');
    const exclude = t.includes('隊長') || t.includes('船長') || t.includes('captain') || t.includes('capitán') || t.includes('capitan') || t.includes('圖書館') || t.includes('書庫') || t.includes('bibliotec') || t.includes('librar') || t.includes('造型') || t.includes('stylist') || t.includes('鐵匠') || t.includes('herrero') || t.includes('smith') || t.includes('郵') || t.includes('correo') || t.includes('postman') || t.includes('司儀') || t.includes('坐騎') || t.includes('卡普拉');
    return match && !exclude;
  }

  function isLibrarianPrompt(text) {
    if (!text) return false;
    const t = text.toLowerCase();
    return t.includes('圖書館') || t.includes('書庫') || t.includes('bibliotec') || t.includes('librar');
  }

  /**
   * 智慧 NPC 視覺標籤搜尋器 (自遊戲 DOM #lobby-labels 讀取投影座標)
   */
  function findNpcLabel(type) {
    const labels = Array.from(document.querySelectorAll('#lobby-labels .lobby-name.npc'));
    if (labels.length === 0) return null;

    if (type === 'festival') {
      if (IS_HANS_SERVER) return null; // 台版無獨立燈籠節 NPC (洛陽已整併至常規遠征)
      return labels.find(el => isFestivalPrompt(el.textContent)) || null;
    }
    if (type === 'captain') {
      return labels.find(el => isCaptainPrompt(el.textContent) || el.textContent.includes('遠征隊長') || el.textContent.includes('船長')) || null;
    }
    return null;
  }

  /**
   * 觸發遊戲原生 3D 空間點擊與 A* 避障尋路
   */
  function clickOnNpc(npcLabel) {
    if (!npcLabel) return false;
    const rect = npcLabel.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;

    // NPC 身體與腳底位於頭頂名字標籤下方約 30~45 像素
    const clientX = rect.left + rect.width / 2;
    const clientY = Math.min(window.innerHeight - 10, rect.bottom + 35);

    // 1. 桌面端 mouse 事件 (向最上層渲染畫布 canvas:last-child 派發 pointerdown 喚醒 ZM.go -> moveTo)
    const canvases = Array.from(document.querySelectorAll('#stage canvas, canvas'));
    const targetCanvas = canvases[canvases.length - 1] || document.getElementById('stage');
    if (targetCanvas) {
      targetCanvas.dispatchEvent(new PointerEvent('pointerdown', {
        clientX,
        clientY,
        button: 0,
        buttons: 1,
        pointerType: 'mouse',
        bubbles: true,
        cancelable: true
      }));
      window.dispatchEvent(new PointerEvent('pointerup', {
        clientX,
        clientY,
        button: 0,
        buttons: 0,
        pointerType: 'mouse',
        bubbles: true,
        cancelable: true
      }));
    }

    // 2. 觸控端 touch 事件 (向 #stage 派發 pointerdown 並向 window 派發 pointerup 喚醒原生 world3d.pickGround -> moveTo)
    const stage = document.getElementById('stage');
    if (stage) {
      stage.dispatchEvent(new PointerEvent('pointerdown', {
        clientX,
        clientY,
        button: 0,
        buttons: 1,
        pointerType: 'touch',
        bubbles: true,
        cancelable: true
      }));
      window.dispatchEvent(new PointerEvent('pointerup', {
        clientX,
        clientY,
        button: 0,
        buttons: 0,
        pointerType: 'touch',
        bubbles: true,
        cancelable: true
      }));
    }

    return true;
  }

  function detectGameState() {
    // 1. 選卡畫面 (最高優先權)
    if (isVisible('picker')) return 'CARD_PICKER';

    // 2. 暫停畫面
    if (isVisible('pause')) return 'PAUSED';

    // 3. 結算畫面
    if (isVisible('gameover')) return 'GAME_OVER';

    // 4. 劇情對話
    if (isVisible('story')) return 'STORY';

    // 5. 燈籠節活動視窗 (支援 #festival 或 .fe-splash)
    const feModalEl = document.querySelector('.fe-splash:not(.hidden)') || document.getElementById('festival');
    if (feModalEl && !feModalEl.classList.contains('hidden') && feModalEl.offsetWidth > 0) return 'FESTIVAL_WINDOW';
    if (isVisible('festival')) return 'FESTIVAL_WINDOW';

    // 5.1 圖書館 (Wiki) 視窗
    if (isVisible('wiki')) return 'WIKI_WINDOW';    // 6. 關卡選擇
    if (isVisible('stages')) return 'STAGES_WINDOW';

    // 6.5 全域 NPC 對話框/劇情彈窗偵測 (無論是否帶有 in-lobby 類名)
    const activeNpcDialog = document.querySelector('#npc-dialog:not(.hidden), .npc-window:not(.hidden), .ro-window.npc-window:not(.hidden)');
    if (activeNpcDialog && activeNpcDialog.offsetWidth > 0) {
      if (document.querySelector('#npc-dialog .lb-pick') || document.querySelector('#npc-dialog [data-lb]')) {
        return 'LOBBY_PICKER';
      }
      return 'NPC_DIALOG';
    }

    // 7. 大廳 (包含大廳內 NPC 對話框與分流選擇)
    if (document.body.classList.contains('in-lobby')) {
      return 'LOBBY';
    }

    // 8. 戰鬥中
    if (isVisible('hud') && !document.body.classList.contains('in-lobby')) return 'IN_COMBAT';

    // 9. 選角與標題畫面
    if (isVisible('charselect')) return 'CHAR_SELECT';
    const splashEl = document.getElementById('splash');
    const spPlay = document.getElementById('sp-play');
    if (splashEl && !splashEl.classList.contains('hidden') && spPlay && spPlay.offsetWidth > 0) return 'SPLASH';

    return 'UNKNOWN';
  }

  // ==========================================
  // 5. 智慧分析技能與道具的「級別/品質」
  // ==========================================
  function getCardRarity(cardEl) {
    if (!cardEl) return 0;

    const badge = (cardEl.querySelector('.pk-badge')?.textContent || '').trim().toLowerCase();
    if (badge.includes('傳說') || badge.includes('legend')) return 4;
    if (badge.includes('史詩') || badge.includes('epic') || badge.includes('épic')) return 3;
    if (badge.includes('稀有') || badge.includes('rare') || badge.includes('raro') || badge.includes('rara')) return 2;
    if (badge.includes('優良') || badge.includes('uncommon') || badge.includes('poco común')) return 1;
    if (badge.includes('普通') || badge.includes('common') || badge.includes('común')) return 0;

    const fullText = (cardEl.textContent || '').toLowerCase();
    if (fullText.includes('傳說') || fullText.includes('legend')) return 4;
    if (fullText.includes('史詩') || fullText.includes('epic') || fullText.includes('épic')) return 3;
    if (fullText.includes('稀有') || fullText.includes('rare') || fullText.includes('raro') || fullText.includes('rara')) return 2;
    if (fullText.includes('優良') || fullText.includes('uncommon') || fullText.includes('poco común')) return 1;

    const slot = cardEl.closest('.pk-slot');
    if (slot) {
      const qColor = (slot.style.getPropertyValue('--q') || '').trim().toLowerCase();
      if (qColor.includes('ffa500') || qColor.includes('orange')) return 4;
      if (qColor.includes('9f44f5') || qColor.includes('purple')) return 3;
      if (qColor.includes('2f7bff') || qColor.includes('blue')) return 2;
      if (qColor.includes('3ddc5a') || qColor.includes('green')) return 1;
      if (qColor.includes('f2f2f2') || qColor.includes('9aa6c4')) return 0;
    }

    return 0;
  }

  // ==========================================
  // 6. 特殊特權 (Perks: Focus, Banish, Reroll) 按鈕尋找器
  // ==========================================
  function getCardActionButtons(card) {
    if (!card) return [];
    const cardIdx = card.getAttribute('data-i');
    if (cardIdx !== null && cardIdx !== undefined) {
      const actBtns = Array.from(document.querySelectorAll(`.pk-act[data-act^="${cardIdx}:"]`));
      if (actBtns.length > 0) return actBtns;
    }
    const pop = card.closest('.pk-pop') || card.parentElement;
    if (pop) {
      const actBtns = Array.from(pop.querySelectorAll('.pk-act'));
      if (actBtns.length > 0) return actBtns;
    }
    const slot = card.closest('.pk-slot');
    if (slot) {
      const actBtns = Array.from(slot.querySelectorAll('.pk-act'));
      if (actBtns.length > 0) return actBtns;
    }
    return [];
  }

  function isFocusActButton(btn) {
    if (!btn) return false;
    const text = (btn.textContent || '').toLowerCase();
    const title = (btn.title || '').toLowerCase();

    // 排除放逐與重抽
    if (text.includes('banish') || text.includes('放逐') || text.includes('desterrar') || text.includes('banir') ||
        title.includes('banish') || title.includes('放逐') || title.includes('desterrar') || title.includes('banir') ||
        title.includes('不再出現') || title.includes('no volverá')) {
      return false;
    }
    if (text.includes('reroll') || text.includes('重抽') || text.includes('重洗') ||
        title.includes('reroll') || title.includes('重抽')) {
      return false;
    }

    // 命中專注
    if (text.includes('focus') || text.includes('專注') || text.includes('concentrar') || text.includes('enfocar') || text.includes('focar') ||
        title.includes('focus') || title.includes('專注') || title.includes('prioridad') || title.includes('優先') || title.includes('priority') || title.includes('prioridade')) {
      return true;
    }

    return false;
  }

  function isBanishActButton(btn) {
    if (!btn) return false;
    const text = (btn.textContent || '').toLowerCase();
    const title = (btn.title || '').toLowerCase();

    // 排除專注與重抽
    if (text.includes('focus') || text.includes('專注') || text.includes('concentrar') || text.includes('enfocar') || text.includes('focar') ||
        title.includes('focus') || title.includes('專注') || title.includes('prioridad') || title.includes('優先') || title.includes('priority')) {
      return false;
    }
    if (text.includes('reroll') || text.includes('重抽') || text.includes('重洗') ||
        title.includes('reroll') || title.includes('重抽')) {
      return false;
    }

    // 命中放逐
    if (text.includes('banish') || text.includes('放逐') || text.includes('desterrar') || text.includes('banir') ||
        title.includes('banish') || title.includes('放逐') || title.includes('desterrar') || title.includes('banir') ||
        title.includes('no volverá') || title.includes('不再出現') || title.includes('não voltará')) {
      return true;
    }

    return false;
  }

  function findFocusButton(card, attemptedSet = null) {
    const cardName = card ? (card.querySelector('.pk-name')?.textContent?.trim() || '') : '';
    const btns = getCardActionButtons(card);
    for (const btn of btns) {
      const actId = btn.getAttribute('data-act');
      const actKey = actId ? `${actId}_${cardName}` : null;
      if (attemptedSet && actKey && attemptedSet.has(actKey)) continue;
      if (isFocusActButton(btn) && !btn.disabled && !btn.classList.contains('disabled')) {
        const small = btn.querySelector('small');
        if (small && small.textContent.trim() === '0') continue;
        return btn;
      }
    }
    // 備用語意回退：若該卡有 2 個特權按鈕，在非 reroll 情況下，第一個通常為 Focus
    if (btns.length === 2 && !btns[0].disabled && !btns[0].classList.contains('disabled')) {
      const actId = btns[0].getAttribute('data-act');
      const actKey = actId ? `${actId}_${cardName}` : null;
      if (!attemptedSet || !actKey || !attemptedSet.has(actKey)) {
        if (!isBanishActButton(btns[0])) {
          const small = btns[0].querySelector('small');
          if (!small || small.textContent.trim() !== '0') return btns[0];
        }
      }
    }
    return null;
  }

  function findBanishButton(card, attemptedSet = null) {
    const cardName = card ? (card.querySelector('.pk-name')?.textContent?.trim() || '') : '';
    const btns = getCardActionButtons(card);
    for (const btn of btns) {
      const actId = btn.getAttribute('data-act');
      const actKey = actId ? `${actId}_${cardName}` : null;
      if (attemptedSet && actKey && attemptedSet.has(actKey)) continue;
      // 嚴格檢驗：必須明確是放逐按鈕 (isBanishActButton)，且絕不能是重抽按鈕！
      if (isBanishActButton(btn) && !btn.disabled && !btn.classList.contains('disabled')) {
        const small = btn.querySelector('small');
        if (small && small.textContent.trim() === '0') continue;
        return btn;
      }
    }
    return null;
  }

  function findRerollDeckButton(attemptedSet = null, deckSig = '') {
    const bar = document.getElementById('pk-bar');
    if (!bar || bar.classList.contains('hidden')) return null;
    const btns = bar.querySelectorAll('.pk-act');
    for (const btn of btns) {
      const actId = btn.getAttribute('data-act') || 'reroll_deck';
      const actKey = deckSig ? `${actId}_${deckSig}` : actId;
      if (attemptedSet && attemptedSet.has(actKey)) continue;
      const text = (btn.textContent || '').toLowerCase();
      const title = (btn.title || '').toLowerCase();
      if ((text.includes('reroll') || text.includes('重抽') || text.includes('重刷') || text.includes('重洗') ||
           title.includes('reroll') || title.includes('重抽') || title.includes('重刷') || title.includes('cambia todas') || title.includes('otras nuevas')) &&
          !btn.disabled && !btn.classList.contains('disabled')) {
        const small = btn.querySelector('small');
        if (small && small.textContent.trim() === '0') continue;
        return btn;
      }
    }
    return null;
  }

  function findRerollCardButton(card, attemptedSet = null) {
    const cardName = card ? (card.querySelector('.pk-name')?.textContent?.trim() || '') : '';
    const btns = getCardActionButtons(card);
    for (const btn of btns) {
      const actId = btn.getAttribute('data-act');
      const actKey = actId ? `${actId}_${cardName}` : null;
      if (attemptedSet && actKey && attemptedSet.has(actKey)) continue;
      const text = (btn.textContent || '').toLowerCase();
      const title = (btn.title || '').toLowerCase();
      if ((text.includes('reroll') || text.includes('重抽') || text.includes('重刷') ||
           title.includes('reroll') || title.includes('重抽') || title.includes('重刷') || title.includes('volver a tirar') || title.includes('otra mejora')) &&
          !btn.disabled && !btn.classList.contains('disabled')) {
        const small = btn.querySelector('small');
        if (small && small.textContent.trim() === '0') continue;
        return btn;
      }
    }
    return null;
  }

  /**
   * 確實派發特權按鈕點擊事件 (Focus + PointerDown/Up + MouseDown/Up + Click + Direct onclick)
   * 確保穿透遊戲內部事件處理並百分之百執行特權動作
   */
  function triggerActionButton(btn) {
    if (!btn) return;
    try { btn.focus(); } catch (e) {}
    try {
      btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
      btn.click();
    } catch (e) {
      console.warn('[RO Controller] 派發按鈕點擊事件失敗:', e);
    }
    // 直接調用原生綁定的 onclick 事件函式作為最終保底
    if (typeof btn.onclick === 'function') {
      try {
        btn.onclick(new MouseEvent('click', { bubbles: true, cancelable: true }));
      } catch (e) {}
    }
  }

  // ==========================================
  // 7. 核心自動化邏輯 (Automation Handlers)
  // ==========================================

  /**
   * 自動隨機選擇大廳 (避開滿員大廳，防止卡住)
   */
  function handleLobbyPicker() {
    if (!config.autoSelectLobby || isSelectingLobby) return;

    const dialog = document.getElementById('npc-dialog');
    if (!dialog || dialog.classList.contains('hidden')) return;

    const lobbyBtns = Array.from(dialog.querySelectorAll('[data-lb]'));
    if (lobbyBtns.length === 0) return;

    isSelectingLobby = true;
    updateStatus('🌐 偵測到大廳選擇！正在挑選可用分流...');

    setTimeout(() => {
      try {
        const availableBtns = lobbyBtns.filter(btn => {
          return !btn.classList.contains('full') &&
                 !btn.disabled &&
                 !btn.classList.contains('disabled');
        });

        let targetBtn = null;
        if (availableBtns.length > 0) {
          const randomIndex = Math.floor(Math.random() * availableBtns.length);
          targetBtn = availableBtns[randomIndex];
          const name = targetBtn.querySelector('b')?.textContent || `Lobby #${targetBtn.dataset.lb}`;
          updateStatus(`🌐 隨機進入大廳: [${name}] (共 ${availableBtns.length} 個可用)`);
          console.log(`[RO Controller] 隨機選擇非滿員大廳: [${name}] (data-lb: ${targetBtn.dataset.lb})`);
        } else {
          console.warn('[RO Controller] 所有大廳皆顯示已滿，嘗試點擊單人大廳或備用按鈕');
          const soloBtn = Array.from(dialog.querySelectorAll('#npc-options button')).find(b =>
            (b.textContent || '').toLowerCase().includes('solo') ||
            (b.textContent || '').toLowerCase().includes('單人')
          );
          targetBtn = soloBtn || lobbyBtns[0];
          updateStatus('🌐 大廳皆滿員，進入單人/備用大廳...');
        }

        if (targetBtn) {
          targetBtn.click();
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
          config.stats.lobbiesPicked = (config.stats.lobbiesPicked || 0) + 1;
          saveConfig();
          updateUIStats();
        }
      } catch (err) {
        console.error('[RO Controller] 選擇大廳發生例外:', err);
      } finally {
        setTimeout(() => {
          isSelectingLobby = false;
        }, 1200);
      }
    }, 450);
  }

  /**
   * 遊戲暫停自動恢復
   */
  function handlePause() {
    if (!config.autoResume) return;
    const pauseEl = document.getElementById('pause');
    if (pauseEl && !pauseEl.classList.contains('hidden')) {
      const resumeBtn = document.getElementById('btn-resume');
      if (resumeBtn && !resumeBtn.classList.contains('hidden')) {
        updateStatus('⏸️ 偵測到遊戲暫停，自動點擊繼續...');
        resumeBtn.click();
        config.stats.resumes++;
        saveConfig();
        updateUIStats();
      }
    }
  }

  /**
   * 切換控制中心啟動/待命狀態並即時更新懸浮面板 UI
   */
  function setControllerEnabled(enabled) {
    config.enabled = !!enabled;
    sale = { phase: 'ready' };
    config._runningBeforeReload = config.enabled;
    const toggleBtn = document.getElementById('ro-h-toggle-btn');
    if (toggleBtn) {
      toggleBtn.className = `ro-h-btn-main ${config.enabled ? 'ro-h-btn-stop' : 'ro-h-btn-start'}`;
      toggleBtn.textContent = config.enabled ? (typeof t === 'function' ? t('btn_stop') : '🛑 停止運作') : (typeof t === 'function' ? t('btn_start') : '▶️ 啟動運作');
    }
    if (!config.enabled) {
      releaseAllMovementKeys();
      festivalNavPhase = 0;
      navStepCount = 0;
    }
    updateStatus(config.enabled ? (typeof t === 'function' ? t('status_running') : '控制中心運作中...') : (typeof t === 'function' ? t('status_standby') : '待命中 (未啟動)'));
    saveConfig();
  }
  const setHelperEnabled = setControllerEnabled;

  let lastLoginActionAt = 0;
  let lastMaintRetryAt = 0;

  /**
   * 標題、斷線重連與選角畫面自動登入處理
   * 角色編號計算：從左上第一排第一格為1，往右為2到底，換至第二排第一列，完全吻合 DOM 順序 slots[charSlot - 1]
   */
  function handleSplashAndLogin(state) {
    if (!config.autoLogin) return false;

    // 若已經在遊戲大廳中，且沒有斷線對話框，不執行登入流程
    if (document.body.classList.contains('in-lobby') && !document.querySelector('#npc-dialog.over-splash')) {
      return false;
    }

    const now = performance.now();

    // 1. 斷線、維護或閒置對話框處理 (#npc-dialog)
    const dialog = document.getElementById('npc-dialog');
    if (dialog && !dialog.classList.contains('hidden') && dialog.offsetWidth > 0) {
      const dialogText = (dialog.textContent || '').toLowerCase();

      // ⚠️ 關鍵防呆：若為正常「連線伺服器中 (Conectando...)」或「排隊中」，絕不可點擊取消！
      const isConnecting = dialogText.includes('conectando') ||
                           dialogText.includes('lo seguimos intentando') ||
                           dialogText.includes('intentando') ||
                           dialogText.includes('connecting') ||
                           dialogText.includes('espera');
      if (isConnecting) {
        updateStatus('🌐 正在連線伺服器中，請稍候...');
        return true; // 保持連線等待，絕不可誤點 Cancelar 造成斷線回退！
      }

      // 僅針對真正的維護、斷線、閒置或錯誤彈窗執行自動確認關閉 (涵蓋國際版英文、西班牙文、繁簡中文)
      const isOverSplash = dialog.classList.contains('over-splash');
      const isDisconnectOrMaint = isOverSplash ||
        dialogText.includes('mantenimiento') ||
        dialogText.includes('sin conexión') ||
        dialogText.includes('desconectado') ||
        dialogText.includes('ausente') ||
        dialogText.includes('error') ||
        dialogText.includes('disconnected') ||
        dialogText.includes('maintenance') ||
        dialogText.includes('timeout') ||
        dialogText.includes('session expired') ||
        dialogText.includes('connection lost') ||
        dialogText.includes('connection closed') ||
        dialogText.includes('server restart') ||
        dialogText.includes('reconnect') ||
        dialogText.includes('reinicio') ||
        dialogText.includes('斷線') ||
        dialogText.includes('維護') ||
        dialogText.includes('連線中斷');

      if (isDisconnectOrMaint) {
        if (now - lastLoginActionAt > 1500) {
          lastLoginActionAt = now;
          // ⚠️ 嚴格限定只點擊確認性質按鈕 (Aceptar / Vale / OK)，絕對禁止誤點 Cancelar！
          const confirmBtn = dialog.querySelector('#npc-options button.primary') ||
                             Array.from(dialog.querySelectorAll('button')).find(b => {
                               const bt = (b.textContent || '').toLowerCase();
                               return bt.includes('aceptar') || bt.includes('vale') || bt.includes('ok') || bt.includes('確定');
                             });
          if (confirmBtn) {
            updateStatus('⚠️ 偵測到斷線/伺服器通知，自動確認關閉...');
            confirmBtn.click();
            return true;
          }
        }
      }
    }

    // 2. 維修重試按鈕處理 (.sp-maint-retry)
    const maintRetryBtn = document.querySelector('.sp-maint-retry');
    if (maintRetryBtn && maintRetryBtn.offsetWidth > 0 && !maintRetryBtn.disabled) {
      if (now - lastMaintRetryAt > 4000) {
        lastMaintRetryAt = now;
        lastLoginActionAt = now;
        updateStatus('🔧 伺服器維護中，嘗試點擊重試連線...');
        maintRetryBtn.click();
        return true;
      }
      return true;
    }

    // 3. 角色選擇畫面處理 (#charselect)
    const charSelect = document.getElementById('charselect');
    const isCharSelectVisible = (charSelect && !charSelect.classList.contains('hidden') && charSelect.offsetWidth > 0) || state === 'CHAR_SELECT';
    if (isCharSelectVisible) {
      const slots = Array.from(document.querySelectorAll('#slots .slot'));
      if (slots.length > 0) {
        const targetSlotNum = Math.max(1, Math.min(15, parseInt(config.charSlot, 10) || 1));
        const targetIndex = targetSlotNum - 1;

        let chosenSlot = slots[targetIndex];
        let chosenIndex = targetIndex;

        // 若指定角色槽位為空，防呆尋找第一個有角色的槽位
        if (!chosenSlot || chosenSlot.classList.contains('empty')) {
          const firstNonEmptyIndex = slots.findIndex(s => !s.classList.contains('empty'));
          if (firstNonEmptyIndex !== -1) {
            chosenSlot = slots[firstNonEmptyIndex];
            chosenIndex = firstNonEmptyIndex;
          }
        }

        // 槽位尚未選中時先點擊選中角色
        if (chosenSlot && !chosenSlot.classList.contains('selected')) {
          if (now - lastLoginActionAt > 1000) {
            lastLoginActionAt = now;
            updateStatus(`👤 自動選擇角色槽位 #${chosenIndex + 1}...`);
            chosenSlot.click();
            return true;
          }
          return true;
        }

        // 點擊進入遊戲按鈕 (#btn-play)
        const btnPlay = document.getElementById('btn-play');
        if (btnPlay && !btnPlay.disabled && btnPlay.offsetWidth > 0) {
          if (now - lastLoginActionAt > 1200) {
            lastLoginActionAt = now;
            updateStatus(`🎮 角色 #${chosenIndex + 1} 就緒，進入普隆德拉...`);
            btnPlay.click();
            // 進入遊戲大廳後自動啟動進行後續運作
            setHelperEnabled(true);
            showToast(`🎉 自動登入成功！已啟動運作 (角色 #${chosenIndex + 1})`, 3000);
            return true;
          }
          return true;
        }
      }
      return true;
    }

    // 4. 標題畫面登入按鈕處理 (#splash / #sp-play)
    const splash = document.getElementById('splash');
    const spPlay = document.getElementById('sp-play');
    const spLoginPane = document.getElementById('sp-login');
    const spRegisterPane = document.getElementById('sp-register');
    const isLoginOrRegisterActive = (spLoginPane && !spLoginPane.classList.contains('hidden')) ||
                                    (spRegisterPane && !spRegisterPane.classList.contains('hidden')) ||
                                    (document.activeElement && document.activeElement.tagName === 'INPUT');

    // ⚠️ 使用者正在手動輸入帳號密碼或停留在登入/註冊分頁時，絕對不自動點擊開始！
    if (isLoginOrRegisterActive) {
      return false;
    }

    const isSplashVisible = (splash && !splash.classList.contains('hidden') && splash.offsetWidth > 0) || state === 'SPLASH';
    // 必須等到資源載入完畢 (具備 ready class 且非 maintenance)
    const isPlayReady = spPlay && spPlay.offsetWidth > 0 && !spPlay.disabled && spPlay.classList.contains('ready') && !spPlay.classList.contains('maint');
    if (isSplashVisible && isPlayReady) {
      if (now - lastLoginActionAt > 1500) {
        lastLoginActionAt = now;
        updateStatus('🎮 標題畫面：點擊開始遊戲...');
        spPlay.click();
        return true;
      }
      return true;
    }

    return false;
  }

  // ==========================================
  // 🔄 大廳閒置/卡死 4 分鐘超時自動重整 (Lobby Idle 4min Auto Reload)
  // 當處於啟動狀態且在普隆德拉大廳超過 4 分鐘未進圖或動作，自動執行 location.reload() (F5)
  // ==========================================
  const LOBBY_IDLE_TIMEOUT_MS = 4 * 60 * 1000; // 4 分鐘 (240,000 ms)
  let lobbyIdleStartAt = 0;

  /**
   * 檢查是否卡在大廳超過 4 分鐘無動作，若超時則自動執行網頁重整 (F5)
   */
  function checkLobbyIdleTimeout() {
    if (!config.enabled || !config.autoReloadOnLobbyIdle) {
      lobbyIdleStartAt = 0;
      return false;
    }

    const now = performance.now();
    if (!lobbyIdleStartAt) {
      lobbyIdleStartAt = now;
      return false;
    }

    const elapsed = now - lobbyIdleStartAt;
    if (elapsed >= LOBBY_IDLE_TIMEOUT_MS) {
      console.warn(`[RO Controller] ⚠️ 卡在大廳超過 4 分鐘 (${Math.round(elapsed / 1000)} 秒) 未進圖，執行自動重整網頁 (F5)...`);
      updateStatus('⚠️ 大廳超時 4 分鐘無動作，正在重整網頁 (F5)...');
      showToast('⚠️ 大廳卡死逾 4 分鐘，正在重新整理網頁...', 3000);
      lobbyIdleStartAt = now + 60000; // 防連鎖重複呼叫
      setTimeout(() => {
        if (typeof setEnabled === 'function') { setEnabled(false); setTimeout(() => setEnabled(true), 1000); } else { location.reload(); }
      }, 500);
      return true;
    }

    return false;
  }

  // ==========================================
  // 🤝 組隊自動出發確認處理 (Party Ready Check / 跟車模式)
  // 當隊長在隊伍中點選「出發」時，隊員端會彈出 #npc-dialog，
  // 標題通常為「Grupo」或「隊伍」，內文包含「quiere salir con el grupo」或「想與隊伍出發」，
  // 選項包含「No」(拒絕) 與「¡Listo!」(就緒/同意，包含 class .primary)。
  // 開啟 autoAcceptPartyCheck 時，自動偵測並點擊同意出發。
  // ==========================================
  function handlePartyCheck() {
    if (!config.partyEnabled && !config.autoAcceptPartyCheck) return false;
    const dialog = document.getElementById('npc-dialog');
    if (!dialog || dialog.classList.contains('hidden')) return false;

    const npcName = (document.getElementById('npc-name')?.textContent || '').toLowerCase().trim();
    const npcText = (document.getElementById('npc-text')?.textContent || '').toLowerCase().trim();
    const dialogFullText = (dialog.textContent || '').toLowerCase();
    const optionsBtns = Array.from(dialog.querySelectorAll('#npc-options button'));

    // 1. 優先檢查：隊長在不同分流頻道，跟隨隊長切換分流 (Ir al canal / 跟隨隊長)
    // 遊戲原生邏輯：v && Ce(d("Grupo"), d("El líder del grupo está en el canal {c}. ¿Vas con él?", {c: v}), [{label: d("Quedarme")}, {label: d("Ir al canal {c}"), primary: !0, run: () => this.hop(v)}])
    const isHopWithLeader = dialogFullText.includes('líder del grupo está en el canal') ||
                            dialogFullText.includes('vas con él') ||
                            (dialogFullText.includes('canal') && dialogFullText.includes('líder')) ||
                            (dialogFullText.includes('分流') && dialogFullText.includes('隊長'));
    if (isHopWithLeader) {
      const hopBtn = dialog.querySelector('#npc-options button.primary') ||
                     optionsBtns.find(b => {
                       const t = (b.textContent || '').toLowerCase();
                       return t.includes('ir al canal') || t.includes('canal') || t.includes('前往') || t.includes('跟隨');
                     });
      if (hopBtn) {
        wasInParty = true;
        updateStatus('🤝 偵測到隊長在不同分流，自動跟隨切換至隊長頻道...');
        console.log('[RO Controller] 🤝 跟隨隊長切換大廳分流 (Party Hop Channel)');
        hopBtn.click();
        hopBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        hopBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
        return true;
      }
    }

    const isPartyTitle = npcName.includes('隊伍') || npcName.includes('組隊') || npcName.includes('grupo') || npcName.includes('party');

    // 2. 隊伍邀請 / 跨分流組隊邀請確認 (Aceptar / 接受入隊)
    // 支援多語言：中文 (邀請你加入隊伍/邀請加入/組隊邀請)、英文 (invites you to their party/invite)、西文 (te invita a su grupo)
    const isPartyInvite = dialogFullText.includes('invit') ||
                          dialogFullText.includes('邀請') ||
                          dialogFullText.includes('convid') ||
                          dialogFullText.includes('te invita') ||
                          dialogFullText.includes('a su grupo') ||
                          (isPartyTitle && (dialogFullText.includes('加入') || dialogFullText.includes('join')));

    if (isPartyInvite) {
      const acceptBtn = dialog.querySelector('#npc-options button.primary') ||
                        optionsBtns.find(b => {
                          const t = (b.textContent || '').toLowerCase();
                          return t.includes('aceptar') || t.includes('接受') || t.includes('同意') ||
                                 t.includes('accept') || t.includes('agree') || t.includes('join') ||
                                 t.includes('sim') || t.includes('yes');
                        }) ||
                        (optionsBtns.length === 2 ? optionsBtns[1] : null);

      if (acceptBtn) {
        wasInParty = true;
        partyLeaveTriggered = true; // 關鍵！標記已處於新隊伍，避免剛入隊又被自身退隊重組腳本退掉
        try {
          const m = dialogFullText.match(/<b>(.*?)<\/b>/i) || dialog.innerHTML.match(/<b>(.*?)<\/b>/i);
          if (m && m[1]) {
            const inviter = m[1].replace(/<[^>]+>/g, '').trim();
            if (inviter) originalLeaderName = inviter;
          }
        } catch (e) {}
        if (gameOverRestartTimer) {
          clearTimeout(gameOverRestartTimer);
          gameOverRestartTimer = null;
        }
        updateStatus('🤝 偵測到隊長隊伍邀請，自動點擊同意加入...');
        console.log('[RO Controller] 🤝 自動同意隊伍邀請 (Accept Party Invite)');
        acceptBtn.click();
        acceptBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        acceptBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));

        // 若此時在結算畫面，立即加速重開進入大廳與隊長會合
        if (isVisible('gameover')) {
          const curBtn = document.getElementById('btn-restart');
          if (curBtn && !curBtn.disabled) {
            curBtn.click();
            curBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
            curBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
          }
        }
        return true;
      }
    }

    // 3. 隊伍出發準備確認 (Party Ready Check -> ¡Listo! / 就緒 / 出發)
    const isPartyReadyText = dialogFullText.includes('quiere salir con el grupo') || dialogFullText.includes('salir con el grupo') ||
                             dialogFullText.includes('quiere salir') || dialogFullText.includes('head out') || dialogFullText.includes('ready to go') ||
                             dialogFullText.includes('想與隊伍出發') || dialogFullText.includes('隊伍出發') ||
                             dialogFullText.includes('準備出發') || dialogFullText.includes('出發') ||
                             dialogFullText.includes('partir con el grupo') ||
                             (isPartyTitle && (dialogFullText.includes('listo') || dialogFullText.includes('就緒') || dialogFullText.includes('ready')));

    if (isPartyTitle && isPartyReadyText) {
      wasInParty = true;
      // 尋找確認/同意按鈕 (通常具有 .primary 樣式，標籤為 ¡Listo!, 就緒, 準備, 出發, Yes, Ready 等)
      const primaryBtn = dialog.querySelector('#npc-options button.primary') ||
                         optionsBtns.find(btn => {
                           const t = (btn.textContent || '').toLowerCase();
                           return t.includes('listo') || t.includes('就緒') || t.includes('準備') ||
                                  t.includes('出發') || t.includes('ready') || t.includes('si') ||
                                  t.includes('sí') || t.includes('yes') || t.includes('ok');
                         }) ||
                         (optionsBtns.length === 2 ? optionsBtns[1] : null);

      if (primaryBtn) {
        updateStatus('🤝 偵測到隊長發起出發確認，自動點擊同意 (¡Listo!/就緒)...');
        console.log('[RO Controller] 🤝 觸發組隊自動同意出發 (Party Ready Check)');
        primaryBtn.click();
        primaryBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        primaryBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
        return true;
      }
    }
    return false;
  }

  // ==========================================
  // 🤝 組隊隊員狀態與廣場就緒嚴格檢查 (Party Readiness Guard)
  // 分析 #party-frame，確認當前是否在組隊中、是否為隊長、以及所有隊友是否皆在同一分流廣場就緒
  // 若隊友處於 .off (離線/載入中)、.pf-hop (在其他分流頻道)、或不在廣場/在隊伍遊戲中，
  // 隊長端絕對禁止開啟關卡或出發，等待隊友全數返回大廳當前頻道！
  // ==========================================
  function checkPartyReadiness() {
    const partyFrame = document.getElementById('party-frame');
    const isFrameVisible = partyFrame && !partyFrame.classList.contains('hidden') && partyFrame.style.display !== 'none';
    const rows = partyFrame ? Array.from(partyFrame.querySelectorAll('.pf-row')) : [];

    // 關鍵保護：若使用者完全未開啟組隊功能，且遊戲畫面上沒有 >1 人的實體隊伍，強制判定為單人模式
    if (!config.partyEnabled && !config.autoReParty) {
      if (!isFrameVisible || rows.length <= 1) {
        wasInParty = false;
        return {
          inParty: false,
          isLeader: false,
          ready: true,
          memberCount: rows.length,
          reason: '單人模式 (未開啟組隊)'
        };
      }
    }

    const timeSinceLobby = lobbyEnteredAt > 0 ? (performance.now() - lobbyEnteredAt) : 999999;

    // 1. 若畫面上有隊伍面板且成員大於 1 人，記錄處於組隊狀態
    if (isFrameVisible && rows.length > 1) {
      wasInParty = true;
    } else {
      // 隊伍面板不存在或只有自己一人在隊伍框中 (無隊伍或單人模式)
      // 關鍵保護：必須在開啟組隊功能的前提下，若上一局為組隊，或設定為隊長且有勾選隊友，才在緩衝期內等待隊伍同步！
      const isConfiguredParty = (config.partyEnabled || config.autoReParty) && (wasInParty || (config.partyRole === 'leader' && (config.partyInviteFriends?.length || 0) > 0));
      const partyWaitLimit = config.autoReParty ? SCHEME_A_WAIT_MEMBERS_TIMEOUT_MS : SCHEME_A_NO_REPARTY_SOLO_TIMEOUT_MS;
      if (isConfiguredParty && timeSinceLobby < partyWaitLimit) {
        const sec = Math.max(1, Math.ceil((partyWaitLimit - timeSinceLobby) / 1000));
        return {
          inParty: true,
          isLeader: config.partyRole === 'leader',
          ready: false,
          memberCount: rows.length,
          reason: `隊伍資料同步與成員載入中 (${sec}s)...`
        };
      }
      // 超過緩衝期，或本來就不是組隊狀態：徹底解除 wasInParty 標記，確認為單人模式！
      wasInParty = false;
      return {
        inParty: false,
        isLeader: false,
        ready: true,
        memberCount: rows.length,
        reason: '單人模式'
      };
    }

    // 檢查是否為隊長
    const myRow = partyFrame.querySelector('.pf-row.me');
    const isLeader = partyFrame.classList.contains('leader') ||
                     (myRow && Boolean(myRow.querySelector('.pf-lead')));

    // 取得所有隊友 (排除自己)
    const teammateRows = Array.from(partyFrame.querySelectorAll('.pf-row:not(.me)'));
    if (teammateRows.length === 0) {
      return {
        inParty: true,
        isLeader,
        ready: true,
        memberCount: rows.length,
        reason: '無其他隊友'
      };
    }

    // 隊員端：記錄持有 .pf-lead 的隊友為原隊長名稱
    if (!isLeader) {
      const leadRow = partyFrame.querySelector('.pf-row:not(.me):has(.pf-lead)') ||
                      partyFrame.querySelector('.pf-row:not(.me) .pf-lead')?.closest('.pf-row');
      if (leadRow) {
        const leadName = (leadRow.querySelector('.pf-name b')?.textContent ||
                          leadRow.querySelector('.pf-name')?.childNodes[0]?.textContent || '').trim();
        if (leadName) {
          originalLeaderName = leadName;
        }
      }
    }

    const notReadyList = [];
    for (const row of teammateRows) {
      const name = row.querySelector('.pf-name b')?.textContent?.trim() ||
                   row.querySelector('.pf-name')?.childNodes[0]?.textContent?.trim() ||
                   '隊友';
      const isOff = row.classList.contains('off');
      const hasHopBtn = Boolean(row.querySelector('.pf-hop'));
      const whereEl = row.querySelector('.pf-where');
      const whereText = (whereEl?.textContent || '').trim();
      const whereLower = whereText.toLowerCase();

      // 檢查是否不在同頻道廣場 (離線、載入中、在其他頻道、Fuera de la plaza、En la partida del grupo)
      const isNotInPlaza = isOff ||
                           hasHopBtn ||
                           whereLower.includes('fuera') ||
                           whereLower.includes('partida') ||
                           whereLower.includes('不在廣場') ||
                           whereLower.includes('遊戲中') ||
                           whereLower.includes('載入');

      if (isNotInPlaza) {
        let statusDesc = whereText;
        if (hasHopBtn) {
          statusDesc = `在其他頻道 (${whereText.replace(/Ir/i, '').trim()})`;
        } else if (whereLower.includes('fuera') || whereLower.includes('不在廣場')) {
          statusDesc = '不在廣場';
        } else if (whereLower.includes('partida') || whereLower.includes('遊戲中')) {
          statusDesc = '在隊伍遊戲中';
        } else if (isOff) {
          statusDesc = '離線/載入中';
        }
        notReadyList.push(`${name} [${statusDesc}]`);
      }
    }

    if (notReadyList.length > 0) {
      return {
        inParty: true,
        isLeader,
        ready: false,
        memberCount: rows.length,
        reason: notReadyList.join(', ')
      };
    }

    return {
      inParty: true,
      isLeader,
      ready: true,
      memberCount: rows.length,
      reason: '全員在廣場就緒'
    };
  }

  // ==========================================
  // 👥 好友管理與自動退隊重組 (Friends & Auto Re-Party)
  // ==========================================

  /**
   * 讀取遊戲內當前好友清單 (自 #fr-body 取得所有好友資料)
   */
  function getGameFriendsList() {
    const frBody = document.getElementById('fr-body');
    if (!frBody) return [];
    const rows = Array.from(frBody.querySelectorAll('.fr-row:not(.ask)'));
    return rows.map(row => {
      const name = (row.querySelector('[data-name]')?.dataset.name ||
                    row.querySelector('.fr-name')?.textContent?.replace('▾', '').trim() ||
                    row.querySelector('b')?.textContent?.trim() || '').trim();
      const isOn = row.classList.contains('on');
      const whereEl = row.querySelector('.fr-where');
      const where = (whereEl?.textContent || '').trim() || (isOn ? '在線' : '離線');
      const hasInviteBtn = Boolean(row.querySelector('button[data-act="invite"]'));
      const inParty = where.includes('En grupo') || where.includes('隊伍中') || where.includes('grupo');
      return { name, isOn, where, hasInviteBtn, inParty, rowEl: row };
    }).filter(f => Boolean(f.name));
  }

  /**
   * 觸發遊戲原生好友介面更新快取
   */
  function refreshFriendsList() {
    const btn = document.getElementById('lobby-friends');
    if (btn) {
      btn.click();
      setTimeout(() => {
        const closeBtn = document.getElementById('fr-close');
        if (closeBtn && isVisible('friends')) {
          closeBtn.click();
        }
      }, 150);
    }
  }

  /**
   * 向指定好友發送組隊邀請 (DOM 行內按鈕或選單邀請)
   */
  function inviteFriend(friendName) {
    if (!friendName) return false;
    const cleanTarget = friendName.trim().toLowerCase();

    // 1. 優先檢查 #fr-body 內的好友列表
    const frBody = document.getElementById('fr-body');
    if (frBody) {
      const rows = Array.from(frBody.querySelectorAll('.fr-row:not(.ask)'));
      for (const row of rows) {
        const name = (row.querySelector('[data-name]')?.dataset.name ||
                      row.querySelector('.fr-name')?.textContent?.replace('▾', '').trim() ||
                      row.querySelector('b')?.textContent?.trim() || '').trim().toLowerCase();
        if (name === cleanTarget) {
          // 情況 A：存在行內直接邀請按鈕 [data-act="invite"] (跨分流/跨大廳遠程邀請)
          const inviteBtn = row.querySelector('button[data-act="invite"]');
          if (inviteBtn && !inviteBtn.disabled) {
            console.log(`[RO Controller] 💌 點擊好友行內邀請按鈕: ${friendName}`);
            inviteBtn.click();
            inviteBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
            inviteBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
            return true;
          }

          // 情況 B：點擊好友名字按鈕展開 player-menu 選單進行邀請
          const nameBtn = row.querySelector('.fr-name[data-act="menu"]');
          if (nameBtn) {
            nameBtn.click();
            setTimeout(() => {
              const playerMenu = document.getElementById('player-menu');
              if (playerMenu) {
                const menuInviteBtn = Array.from(playerMenu.querySelectorAll('button')).find(b => {
                  const t = (b.textContent || '').toLowerCase();
                  return t.includes('invitar') || t.includes('邀請') || t.includes('invite');
                });
                if (menuInviteBtn && !menuInviteBtn.disabled) {
                  console.log(`[RO Controller] 💌 點擊選單邀請按鈕: ${friendName}`);
                  menuInviteBtn.click();
                  menuInviteBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
                  menuInviteBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
                } else {
                  // 若無邀請按鈕（如對方已入隊或忙碌），點擊關閉選單
                  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
                }
              }
            }, 120);
            return true;
          }
        }
      }
    }

    // 2. 若好友視窗尚未渲染，點擊打開好友視窗後重試
    const friendsBtn = document.getElementById('lobby-friends');
    if (friendsBtn && !isVisible('friends')) {
      friendsBtn.click();
      setTimeout(() => {
        inviteFriend(friendName);
        setTimeout(() => {
          const closeBtn = document.getElementById('fr-close');
          if (closeBtn && isVisible('friends')) closeBtn.click();
        }, 400);
      }, 200);
      return true;
    }

    return false;
  }

  /**
   * 自動退出當前隊伍 (Leave Party)
   */
  function leaveParty() {
    if (isLeavingParty) return false;
    const partyFrame = document.getElementById('party-frame');
    if (!partyFrame || partyFrame.classList.contains('hidden') || partyFrame.style.display === 'none') {
      return false;
    }
    const leaveBtn = partyFrame.querySelector('button.pf-leave[data-leave="1"]') ||
                     partyFrame.querySelector('button[data-leave]') ||
                     partyFrame.querySelector('.pf-leave');
    if (leaveBtn) {
      isLeavingParty = true;
      console.log('[RO Controller] 🚪 點擊退出隊伍按鈕 (Leave Party)');
      leaveBtn.click();
      leaveBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      leaveBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));

      // 檢查並確認彈窗 (Salir)
      setTimeout(() => {
        try {
          const dialog = document.getElementById('npc-dialog');
          if (dialog && !dialog.classList.contains('hidden')) {
            const dialogText = (dialog.textContent || '').toLowerCase();
            if (dialogText.includes('salir') || dialogText.includes('grupo') || dialogText.includes('隊伍')) {
              const confirmBtn = dialog.querySelector('#npc-options button.primary') ||
                                 Array.from(dialog.querySelectorAll('#npc-options button')).find(b => {
                                   const t = (b.textContent || '').toLowerCase();
                                   return t.includes('salir') || t.includes('離開') || t.includes('退出') || t.includes('si') || t.includes('sí') || t.includes('yes');
                                 });
              if (confirmBtn) {
                console.log('[RO Controller] 🚪 確認退出隊伍對話框 (Confirm Leave Party)');
                confirmBtn.click();
                confirmBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
                confirmBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
              }
            }
          }
        } finally {
          setTimeout(() => {
            isLeavingParty = false;
          }, 800);
        }
      }, 180);
      return true;
    }
    return false;
  }

  /**
   * 手動或自動解除所有組隊狀態，立即回歸單人模式 (Reset to Solo)
   */
  /**
   * 清除組隊內部狀態與殘留資料 (Clear Party State)
   * 當使用者開啟/關閉組隊功能、切換隊長隊員身分、或場次結束時呼叫
   */
  function clearPartyState(leaveCurrentParty = true) {
    wasInParty = false;
    originalLeaderName = '';
    isLeavingParty = false;
    partyLeaveTriggered = false;
    partyLeftAt = 0;
    partyAllReadyAt = 0;
    lastInviteSentAt = 0;
    memberWaitPartySince = 0;
    memberPartyIdleSince = 0;
    leaderWaitReadySince = 0;
    friendInviteStats = {};
    friendInviteSkipped.clear();

    if (leaveCurrentParty) {
      leaveParty();
    }
    console.log('[RO Controller] 🧹 已清空組隊暫存狀態 (Clear Party State)');
  }

  function resetToSolo() {
    clearPartyState(true);

    config.partyEnabled = false;
    config.partyRole = 'leader';
    config.autoEnterMap = true;
    config.autoAcceptPartyCheck = false;
    config.autoReParty = false;

    saveConfig();

    const enterCb = document.getElementById('ro-h-auto-enter');
    const partyEnabledCb = document.getElementById('ro-h-party-enabled');
    const partySub = document.getElementById('ro-h-party-sub');
    const partyRoleSel = document.getElementById('ro-h-party-role');
    const leaderFriendsBox = document.getElementById('ro-h-leader-friends-box');
    const memberInfoBox = document.getElementById('ro-h-member-info-box');

    if (enterCb) enterCb.checked = true;
    if (partyEnabledCb) partyEnabledCb.checked = false;
    if (partySub) partySub.style.display = 'none';
    if (partyRoleSel) partyRoleSel.value = 'leader';
    if (leaderFriendsBox) leaderFriendsBox.style.display = 'none';
    if (memberInfoBox) memberInfoBox.style.display = 'none';

    updateStatus('🚶 已重設為單人模式 (自動進入地圖已開啟)');
    showToast('🚶 已解除組隊狀態，回歸單人模式！', 2500);
  }

  /**
   * 👥 組隊核心流程管理器 (Party Flow Manager) - 簡潔穩定求穩版
   *
   * 核心原則：
   * 1. 隊員 (Member)：
   *    - 在大廳一律原地待命等待隊長邀請，絕對不自行尋路進圖或開啟 NPC！
   *    - 不執行任何逾時強制轉單人自救邏輯，始終維持待命！
   *    - 若在隊伍中，等待隊長帶隊進場；若隊長退隊或只剩自己，跟隨退隊回到無隊伍待命。
   * 2. 隊長 (Leader)：
   *    - 剛回大廳給予 2.5 秒緩衝期讓遊戲渲染完畢。
   *    - 檢查勾選名單：名單上有任何成員未在隊伍時，每隔 3.0 秒發送邀請，原地持續等待。
   *    - 名單全員入隊後，檢查是否全員在同頻道廣場就緒 (checkPartyReadiness)；就緒後穩定期 2.0 秒，然後出發進圖 (handleEnterMap)。
   *    - 不執行超時放生單人進圖邏輯，徹底求穩！
   * 3. 結束一場遊戲時：
   *    - 不論隊長或隊員，回到大廳時均自動離開舊隊伍 (leaveParty)，清空狀態重新開始。
   */
  function handlePartyFlow() {
    if (!config.partyEnabled && !config.autoReParty) return false;
    const state = detectGameState();
    if (state !== 'LOBBY' && state !== 'FESTIVAL_WINDOW' && state !== 'STAGES_WINDOW' && state !== 'NPC_DIALOG') return false;

    // ──────────────────────────────────────────
    // 1. 隊員模式 (Member)
    // ──────────────────────────────────────────
    if (config.partyRole === 'member') {
      releaseAllMovementKeys();
      // 確保隊員絕對不自行尋路進圖
      config.autoEnterMap = false;

      const partyFrame = document.getElementById('party-frame');
      const isPartyVisible = partyFrame && !partyFrame.classList.contains('hidden') && partyFrame.style.display !== 'none';
      const rows = isPartyVisible ? Array.from(partyFrame.querySelectorAll('.pf-row')) : [];
      const myRow = partyFrame?.querySelector('.pf-row.me');
      const amILeader = Boolean(myRow?.querySelector('.pf-lead')) || Boolean(partyFrame?.classList.contains('leader'));

      if (isPartyVisible && rows.length > 0) {
        // 在隊伍中
        const memberNames = rows.map(r => (r.querySelector('.pf-name b')?.textContent || r.querySelector('.pf-name')?.childNodes[0]?.textContent || '').trim().toLowerCase());
        const origLeadClean = (originalLeaderName || '').trim().toLowerCase();

        // 隊長退隊判定：原隊長已消失、或自己莫名被移交成隊長、或隊伍只剩下自己 1 人
        const leaderLeft = (origLeadClean && !memberNames.includes(origLeadClean)) || amILeader || rows.length <= 1;
        if (leaderLeft) {
          console.log('[RO Controller] 🚪 偵測到隊長已退隊，隊員跟隨退出隊伍待命...');
          updateStatus('🚪 [隊員跟隨] 隊長已退隊，跟隨退出隊伍等待下一輪邀請...');
          leaveParty();
          wasInParty = false;
          return true;
        }

        // 隊長在隊伍中，隊員原地待命等待隊長出發
        updateStatus(`🤝 [隊員就緒] 已在隊伍中 (${rows.length}人)，等待隊長啟程出發...`);
        return true;
      } else {
        // 不在隊伍中：一直等待隊長邀請，不做任何其他動作！
        updateStatus('🤝 [隊員待命] 原地待命中，等待隊長發起組隊邀請...');
        return true;
      }
    }

    // ──────────────────────────────────────────
    // 2. 隊長模式 (Leader)
    // ──────────────────────────────────────────
    if (config.partyRole === 'leader') {
      const targetFriends = config.partyInviteFriends || [];
      if (targetFriends.length === 0) {
        // 若未勾選任何成員，回歸正常單人進圖
        return false;
      }

      const timeSinceLobby = lobbyEnteredAt > 0 ? (performance.now() - lobbyEnteredAt) : 0;
      // 剛回大廳前 2.5 秒，預留給遊戲建立連線與渲染
      if (timeSinceLobby < 2500) {
        const sec = Math.max(1, Math.ceil((2500 - timeSinceLobby) / 1000));
        updateStatus(`🏰 返回大廳，等待隊友同步 (${sec} 秒)...`);
        return true;
      }

      // 檢查目前隊伍名單
      const partyFrame = document.getElementById('party-frame');
      const isPartyVisible = partyFrame && !partyFrame.classList.contains('hidden') && partyFrame.style.display !== 'none';
      const memberRows = isPartyVisible ? Array.from(partyFrame.querySelectorAll('.pf-row')) : [];
      const currentMemberNames = memberRows.map(r => {
        return (r.querySelector('.pf-name b')?.textContent ||
                r.querySelector('.pf-name')?.childNodes[0]?.textContent || '').trim().toLowerCase();
      }).filter(Boolean);

      // 找出尚未入隊的勾選成員
      const pendingFriends = targetFriends.filter(name => {
        const clean = name.trim().toLowerCase();
        return !currentMemberNames.includes(clean);
      });

      if (pendingFriends.length > 0) {
        partyAllReadyAt = 0;
        releaseAllMovementKeys();

        const nextFriend = pendingFriends[0];
        // 每隔 3.0 秒向尚未入隊的好友發送邀請
        if (performance.now() - lastInviteSentAt > 3000) {
          lastInviteSentAt = performance.now();
          updateStatus(`💌 [隊長邀請] 正在邀請隊友 [${nextFriend}] 入隊...`);
          showToast(`💌 正在邀請隊友 ${nextFriend}...`, 2000);
          inviteFriend(nextFriend);
        } else {
          updateStatus(`⏳ [隊長待命] 等待隊友 [${pendingFriends.join(', ')}] 入隊...`);
        }
        return true;
      }

      // 勾選好友皆已在隊伍中！檢查全員在同頻道廣場就緒
      const readiness = checkPartyReadiness();
      if (!readiness.ready) {
        partyAllReadyAt = 0;
        releaseAllMovementKeys();
        updateStatus(`⏳ [隊長待命] 隊員已入隊，等待同頻道廣場就緒... ${readiness.reason}`);
        return true;
      }

      // 全員就緒！給予 2.0 秒穩定期防抖
      if (!partyAllReadyAt) {
        partyAllReadyAt = performance.now();
      }
      const readyElapsed = performance.now() - partyAllReadyAt;
      if (readyElapsed < 2000) {
        releaseAllMovementKeys();
        const sec = Math.max(1, Math.ceil((2000 - readyElapsed) / 1000));
        updateStatus(`✨ [隊長就緒] 全員已在廣場就緒！同步緩衝中 (${sec} 秒)...`);
        return true;
      }

      // 全員到齊且在廣場就緒，允許進入出發進圖流程 (handleEnterMap)
      return false;
    }

    return false;
  }
  const handleAutoReParty = handlePartyFlow;

  // ==========================================
  // 🎰 燈籠節活動視窗自動轉扭蛋與動畫跳過 (Festival Auto Gacha)
  // 優先點擊 x9 (data-n="9")，若無則點擊單抽 (data-n="1")，並自動點擊關閉結果視窗
  // ==========================================
  let lastGachaActionAt = 0;

  function handleFestivalGacha() {
    if (!config.autoFestivalGacha) return false;
    const feModal = document.querySelector('.fe-splash') || document.getElementById('festival');
    if (!feModal || feModal.classList.contains('hidden') || feModal.offsetWidth === 0) {
      if (document.body.classList.contains('ro-skip-fe-anim')) {
        document.body.classList.remove('ro-skip-fe-anim');
      }
      return false;
    }

    // 動態掛載/解除跳過動畫類名 (自動扭蛋開啟時一律同步極速跳過動畫)
    const shouldSkipAnim = config.autoFestivalGacha && (config.festivalGachaSkipAnim !== false);
    if (shouldSkipAnim && !document.body.classList.contains('ro-skip-fe-anim')) {
      document.body.classList.add('ro-skip-fe-anim');
    } else if (!shouldSkipAnim && document.body.classList.contains('ro-skip-fe-anim')) {
      document.body.classList.remove('ro-skip-fe-anim');
    }

    const now = performance.now();

    // 1. 若當前處於抽獎結果結算畫面 (#fe-reveal 或 .fe-reveal)，自動點擊關閉
    const feReveal = document.getElementById('fe-reveal') || feModal.querySelector('.fe-reveal');
    if (feReveal && !feReveal.classList.contains('hidden') && feReveal.offsetWidth > 0) {
      if (now - lastGachaActionAt > 150) {
        lastGachaActionAt = now;
        updateStatus('🎰 燈籠節扭蛋開箱完成，關閉展示...');
        feReveal.click();
        const tapEl = feReveal.querySelector('.fe-tap');
        if (tapEl) tapEl.click();
        return true;
      }
      return true;
    }

    // 2. 檢查是否有切換到「扭蛋」分頁 (data-fe="gacha")
    const gachaTabBtn = feModal.querySelector('button[data-fe="gacha"]');
    if (gachaTabBtn && !gachaTabBtn.classList.contains('active')) {
      if (now - lastGachaActionAt > 300) {
        lastGachaActionAt = now;
        updateStatus('🏮 切換至燈籠節【扭蛋】分頁...');
        gachaTabBtn.click();
        return true;
      }
      return true;
    }

    // 3. 掃描所有扭蛋球按鈕 (.gc-ball-btns button)
    // 依順序掃描：節慶扭蛋、白素貞扭蛋、蛇王扭蛋
    // 3. 掃描所有可用扭蛋球按鈕 (.gc-ball-btns button 或 button[data-open])
    // 依順序掃描：節慶扭蛋、白素貞扭蛋、蛇王扭蛋
    const allBtns = Array.from(feModal.querySelectorAll('.gc-ball-btns button, button[data-open]')).filter(btn => !btn.disabled && !btn.classList.contains('hidden') && btn.offsetWidth > 0);
    if (allBtns.length === 0) return false;

    // 優先策略：有 x9 (data-n="9") 就點 x9，沒有則點單個 (data-n="1")
    const btnX9 = allBtns.find(btn => btn.getAttribute('data-n') === '9');
    const targetBtn = btnX9 || allBtns.find(btn => btn.getAttribute('data-n') === '1') || allBtns[0];

    if (targetBtn && (now - lastGachaActionAt > 200)) {
      lastGachaActionAt = now;
      const ballContainer = targetBtn.closest('.gc-ball');
      const ballName = ballContainer?.querySelector('b')?.textContent?.trim() || '扭蛋';
      const drawCount = targetBtn.getAttribute('data-n') || '1';
      updateStatus(`🎰 自動抽取 [${ballName}] ×${drawCount}...`);
      targetBtn.click();
      return true;
    }

    return false;
  }

  // HANS card recipes are selected by both their game ID and exact input/output.
  let cardSynthesis = { phase: 'done' };
  let cardSynthesisMessage = '';
  const synthesisTitle = '卡片合成師';

  function parseSynthesisRecipe(row) {
    const id = row.dataset.id;
    const name = row.querySelector('.cand-info b')?.textContent.trim();
    const description = row.querySelector('.cand-info small')?.innerText.trim() || '';
    const details = /^擁有\s+([\d,]+)\s*／\s*需要\s+([\d,]+)\s*→\s*(.+?)\s*·.+·\s*每張\s+([\d,]+)\s*點$/.exec(description);
    if (!/^\d+$/.test(id || '') || !name || !details) return null;
    const [owned, need, cost] = [details[1], details[2], details[4]].map(text => Number(text.replaceAll(',', '')));
    if (![owned, need, cost].every(Number.isSafeInteger) || owned < 0 || need < 2 || cost <= 0) return null;
    const button = row.querySelector('button[data-one]');
    if (button?.dataset.one !== id || button.innerText.trim() !== '合成 1 張') return null;
    return { id, name, result: details[3], owned, need, cost, button };
  }

  function isChosenSynthesis(recipe) {
    return config.autoCardSynthRecipes.some(choice =>
      choice.id === recipe.id && choice.name === recipe.name && choice.result === recipe.result);
  }

  function showSynthesisStatus(message) {
    cardSynthesisMessage = message;
    const output = document.querySelector('#ro-synth output');
    if (output) output.textContent = message;
  }

  function renderChosenSynthesis() {
    const list = document.getElementById('ro-synth-recipes');
    if (!list) return;
    list.replaceChildren();
    for (const choice of config.autoCardSynthRecipes) {
      const line = document.createElement('div');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '移除';
      remove.addEventListener('click', () => {
        config.autoCardSynthRecipes = config.autoCardSynthRecipes.filter(item => item.id !== choice.id);
        saveConfig();
        renderChosenSynthesis();
      });
      line.append(choice.name + ' → ' + choice.result + ' ', remove);
      list.append(line);
    }
  }

  function syncSynthesisPicker() {
    const window = document.getElementById('cardsynth');
    if (!saleElementVisible(window) || window.querySelector('.ro-title')?.innerText.trim() !== synthesisTitle) return;
    for (const row of window.querySelectorAll('.sy-row[data-id]')) {
      const recipe = parseSynthesisRecipe(row);
      if (!recipe) continue;
      let add = row.querySelector('.ro-synth-add');
      if (!add) {
        add = document.createElement('button');
        add.type = 'button';
        add.className = 'ro-btn small ro-synth-add';
        add.onclick = () => {
          if (isChosenSynthesis(recipe)) {
            config.autoCardSynthRecipes = config.autoCardSynthRecipes.filter(choice => choice.id !== recipe.id);
          } else {
            config.autoCardSynthRecipes = config.autoCardSynthRecipes.filter(choice => choice.id !== recipe.id);
            config.autoCardSynthRecipes.push({ id: recipe.id, name: recipe.name, result: recipe.result });
          }
          saveConfig();
          renderChosenSynthesis();
          syncSynthesisPicker();
        };
        recipe.button.parentElement.append(add);
      }
      const selected = isChosenSynthesis(recipe);
      const label = selected ? '取消自動合成' : '加入自動合成';
      if (add.textContent !== label) add.textContent = label;
      add.setAttribute('aria-pressed', String(selected));
    }
  }

  function synthesisReceipt(window) {
    const points = window.querySelector('#sy-kafra')?.innerText.trim() || '';
    const total = /累計合成\s*([\d,]+)\s*張/.exec(window.innerText);
    if (!/^\d[\d,]*$/.test(points) || !total) return null;
    return { points: Number(points.replaceAll(',', '')), total: Number(total[1].replaceAll(',', '')) };
  }

  function finishCardSynthesis(message) {
    const window = document.getElementById('cardsynth');
    if (cardSynthesis.ownsWindow && saleElementVisible(window) &&
        window.querySelector('.ro-title')?.innerText.trim() === synthesisTitle) {
      window.querySelector('#sy-close')?.click();
    }
    cardSynthesis = { phase: 'done' };
    showSynthesisStatus(message);
    return true;
  }

  function tickCardSynthesis() {
    if (cardSynthesis.phase === 'done') return false;
    const enabled = config.autoCardSynth;
    const configured = config.autoCardSynthBudget > 0 && config.autoCardSynthRecipes.length > 0;
    const window = document.getElementById('cardsynth');
    const dialog = document.getElementById('npc-dialog');
    const open = saleElementVisible(window);
    const now = Date.now();
    if (cardSynthesis.phase === 'ready') {
      if (!enabled || !configured) {
        if (enabled) showSynthesisStatus('請選配方並設定點數上限');
        cardSynthesis = { phase: 'done' };
        return false;
      }
      if (open) {
        showSynthesisStatus('等待手動開啟的合成視窗關閉');
        return true;
      }
      cardSynthesis = { phase: 'walk', started: now, spent: 0, count: 0 };
    }
    if (cardSynthesis.phase === 'awaiting') {
      const action = cardSynthesis.action;
      if (saleElementVisible(dialog)) {
        const title = dialog.querySelector('#npc-name')?.innerText.trim();
        const offer = dialog.querySelector('#npc-text')?.innerText || '';
        const confirm = dialog.querySelector('#npc-options button.primary');
        const digits = String(action.recipe.cost);
        const prices = [...offer.matchAll(/([\d,]+)\s*(?:卡普拉點數|點)(?!數)/g)].map(match => match[1].replaceAll(',', ''));
        if (action.confirmed || !enabled || !isChosenSynthesis(action.recipe) ||
            cardSynthesis.spent + action.recipe.cost > config.autoCardSynthBudget ||
            title !== synthesisTitle || !offer.includes(action.recipe.result) ||
            prices.length !== 1 || prices[0] !== digits ||
            !saleElementVisible(confirm) || confirm.disabled || !/^(合成|確認合成|確定合成)$/.test(confirm.innerText.trim()) ||
            !open || synthesisReceipt(window)?.points !== action.before.points) {
          showSynthesisStatus('合成確認無法核對，請檢查遊戲對話');
          return true;
        }
        action.confirmed = true;
        confirm.click();
        return true;
      }
      if (now - action.started > 12000) return finishCardSynthesis('無法核對合成結果，已結束本次合成');
      const receipt = open ? synthesisReceipt(window) : null;
      if (!receipt || receipt.total !== action.before.total + 1 ||
          receipt.points !== action.before.points - action.recipe.cost) return true;
      cardSynthesis.spent += action.recipe.cost;
      cardSynthesis.count++;
      cardSynthesis.phase = 'select';
    }
    if (!enabled || !configured) return finishCardSynthesis('本次合成已結束');
    if (cardSynthesis.phase === 'walk' || cardSynthesis.phase === 'opening') {
      if (now - cardSynthesis.started > 40000) return finishCardSynthesis('未能開啟卡片合成師，本次略過');
      if (!open) {
        if (cardSynthesis.phase === 'opening') return true;
        const prompt = document.getElementById('lobby-prompt');
        if (saleElementVisible(prompt) && /^和卡片合成師(?:交談|說話)/.test(prompt.innerText.trim())) {
          releaseAllMovementKeys();
          cardSynthesis.phase = 'opening';
          prompt.click();
        } else {
          const label = [...document.querySelectorAll('#lobby-labels .lobby-name.npc')]
            .find(npc => npc.textContent.trim() === synthesisTitle);
          if (label) walkToHansNpc(label, '🏰 大廳：走向卡片合成師...');
          showSynthesisStatus('前往卡片合成師…');
        }
        return true;
      }
      if (cardSynthesis.phase !== 'opening' || window.querySelector('.ro-title')?.innerText.trim() !== synthesisTitle) {
        return finishCardSynthesis('合成視窗不符，本次略過');
      }
      cardSynthesis.ownsWindow = true;
      cardSynthesis.phase = 'select';
    }
    if (!open || window.querySelector('.ro-title')?.innerText.trim() !== synthesisTitle) {
      return finishCardSynthesis('合成視窗已關閉');
    }
    const before = synthesisReceipt(window);
    if (!before) return finishCardSynthesis('無法讀取合成點數');
    const available = Math.min(before.points, config.autoCardSynthBudget - cardSynthesis.spent);
    const recipe = [...window.querySelectorAll('.sy-row[data-id]')].map(parseSynthesisRecipe)
      .find(recipe => recipe && isChosenSynthesis(recipe) && recipe.need <= recipe.owned && recipe.cost <= available &&
        saleElementVisible(recipe.button) && !recipe.button.disabled);
    if (!recipe) {
      return finishCardSynthesis(cardSynthesis.count
        ? '已合成 ' + cardSynthesis.count + ' 張，花費 ' + cardSynthesis.spent.toLocaleString('en-US') + ' 點'
        : '已選配方的材料不足、超過預算或目前未顯示');
    }
    cardSynthesis.phase = 'awaiting';
    cardSynthesis.action = { recipe, before, started: now, confirmed: false };
    showSynthesisStatus('合成 ' + recipe.result + '，核對結果中…');
    recipe.button.click();
    return true;
  }


  // HANS merchant automation.
  const sellNames = ['普通', '優良', '稀有', '史詩', '傳說'];
  let sale = { phase: 'ready' };
  const merchantName = /^(裝備|礦石)商人$/;
  const saleElementVisible = el => Boolean(el?.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');

  function showSaleStatus(message) {
    const output = document.querySelector('#ro-sale output');
    if (output) output.textContent = message;
  }

  function skipMerchantSale(reason) {
    const { phase, shop } = sale;
    sale = { phase: 'done' };
    showSaleStatus('本次略過販賣：' + reason);
    if (phase === 'confirm') {
      const dialog = document.getElementById('npc-dialog');
      const cancel = [...(dialog?.querySelectorAll('#npc-options button') || [])]
        .find(button => button.innerText.trim() === '取消');
      const offer = dialog?.querySelector('#npc-text')?.innerText || '';
      if (saleElementVisible(dialog) && merchantName.test(dialog.querySelector('#npc-name')?.innerText.trim()) &&
          offer.includes('賣給我如何？') && saleElementVisible(cancel) && !cancel.disabled) cancel.click();
    }
    if (saleElementVisible(shop)) shop.querySelector('#shop-close')?.click();
    return true;
  }

  function applySaleSettings(event) {
    const panel = event.currentTarget;
    config.autoSellEnabled = panel.querySelector('#ro-sale-on').checked;
    config.autoSellQualities = [...panel.querySelectorAll('[data-quality]:checked')].map(input => Number(input.dataset.quality));
    config.autoSellTier = Number(panel.querySelector('#ro-sale-tier').value);
    config.autoSellKeepStats = [...panel.querySelectorAll('[data-keep-stat]:checked')].map(i => i.dataset.keepStat);
    config.autoSellKeepEnabled = panel.querySelector('#ro-keep-enabled')?.checked !== false;
    config.autoSellKeepNameStat = panel.querySelector('#ro-keep-name-stat')?.value || '';
    config.autoSellKeepNames = panel.querySelector('#ro-sale-keep-names')?.value || '';
    config.autoUpgradeEnabled = panel.querySelector('#ro-upgrade-on')?.checked || false;
    config.autoUpgradeCount = Number(panel.querySelector('#ro-upgrade-count')?.value) || 200;
    config.autoUpgradeMoney = Number(panel.querySelector('#ro-upgrade-money')?.value) || 100000;
    config.autoUpgradeTarget = Number(panel.querySelector('#ro-upgrade-target')?.value) || 10;
    config.autoPickTimeoutMin = Number(panel.querySelector('#ro-pick-timeout')?.value) || 0;
    saveConfig();
    if (sale.phase === 'sent') return; // Keep verifying an already submitted transaction.
    if (['opening', 'scan', 'confirm'].includes(sale.phase)) {
      skipMerchantSale('販賣設定已變更，下次回到大廳時套用');
      return;
    }
    sale = { phase: 'ready' };
    showSaleStatus(config.autoSellEnabled ? '自動賣裝已開啟' : '自動賣裝已關閉');
  }


  const KEEP_EQUIP_CATALOG = {"武器": ["長劍|swordsman", "圓月刀|merchant,swordsman,thief", "圓月刀|merchant,swordsman,thief", "厚刃劍|swordsman", "厚刃劍|merchant,swordsman,thief", "擊刺長劍|swordsman,thief", "擊刺長劍|merchant,swordsman,thief", "彎刀|merchant,swordsman,thief", "武士刀|swordsman", "日本刀|merchant,swordsman,thief", "獸人刀|swordsman", "圓柄馬刀|merchant,swordsman,thief", "騎兵之劍|swordsman", "騎兵之劍|merchant,swordsman,thief", "海東劍|merchant,swordsman,thief", "水靈之刀|swordsman", "火靈之劍|swordsman", "狂擊之劍|merchant,swordsman,thief", "烈陽之劍|merchant,swordsman,thief", "石中劍|merchant,swordsman,thief", "弒神者|swordsman", "魔刀 吞神|merchant,swordsman,thief", "聖劍 渾沌|merchant,swordsman,thief", "尋礦之劍|merchant,swordsman,thief", "星塵劍|merchant,swordsman,thief", "雙手劍|swordsman", "亞爾特劍|swordsman", "雙手巨劍|swordsman", "雙手重劍|swordsman", "十字巨劍|swordsman", "名刀 不知火|swordsman", "秘刀 十六夜月|swordsman", "龍牙劍|swordsman", "巨大雙手劍|swordsman", "亞藍斯之劍|swordsman", "阿特羅斯的巨劍|swordsman", "龍牙劍|swordsman", "太九連|swordsman", "血靈魔劍|swordsman", "湛紫魔劍|swordsman", "死亡引導者|swordsman", "勇士十字巨劍|swordsman", "克拉斯拿雅劍|swordsman", "短劍|thief,ninja", "短劍|archer,mage,merchant,ninja,swordsman,thief", "笨拙短劍|archer,mage,merchant,ninja,swordsman,thief", "笨拙短劍|archer,mage,merchant,ninja,swordsman,thief", "德克短劍|thief", "德克短劍|archer,mage,merchant,ninja,swordsman,thief", "大駒短劍|archer,mage,merchant,ninja,swordsman,thief", "雙刃短劍|archer,mage,merchant,ninja,swordsman,thief", "雙刃短劍|archer,mage,merchant,ninja,swordsman,thief", "長柄短劍|archer,mage,merchant,ninja,swordsman,thief", "長柄短劍|archer,mage,merchant,ninja,swordsman,thief", "大馬士革短劍|thief,ninja", "戰鬥短劍|thief,ninja", "廚刀|archer,mage,merchant,ninja,swordsman,thief", "破甲短錐|archer,mage,merchant,ninja,swordsman,thief", "華麗短劍|archer,mage,merchant,ninja,swordsman,thief", "妖短劍 泣神怨|archer,mage,merchant,ninja,swordsman,thief", "除靈短劍|archer,mage,merchant,ninja,swordsman,thief", "月靈短劍|thief,ninja", "無影之牙|archer,mage,merchant,ninja,swordsman,thief", "金幣短劍|archer,mage,merchant,ninja,swordsman,thief", "詛咒的短劍|archer,mage,merchant,ninja,swordsman,thief", "神聖大駒短劍|archer,mage,merchant,ninja,swordsman,thief", "拳刃|thief", "拳刃|assassin", "拳刃|thief", "秘刃 闇嘯|assassin", "冰靈拳刃|assassin", "火靈拳刃|thief", "風靈拳刃|assassin", "骸靈拳刃|assassin", "刺殺拳刃|thief", "洛奇的指甲|assassin", "邪惡拳刃|assassin", "多變拳刃|assassin", "血拳刃|thief", "野獸的指甲|assassin", "茵博斯拳刃|assassin", "鑽孔機拳刃|assassin", "血淚拳刃|assassin", "精製血拳刃|assassin", "精製邪惡拳刃|assassin", "冰靈拳刃|assassin", "刺藤拳刃|assassin", "屠殺的拳刃|assassin", "英勇的屠殺的拳刃|assassin", "勇士血拳刃|assassin", "勇士秘刃 闇嘯|assassin", "迅捷拳刃|assassin", "克裡希納拳刃|assassin", "恰克蘭拳刃|assassin", "斧|merchant", "斧|merchant,swordsman", "獸人斧|merchant", "切削之斧|merchant,swordsman", "血腥戰斧|merchant,swordsman", "希爾之斧|merchant,swordsman", "金斧頭|merchant,swordsman", "獸人斧|merchant,swordsman", "勇士切削之斧|merchant,swordsman", "貝伽勒巨斧|merchant,swordsman", "精製獸人斧|merchant,swordsman", "巨斧|merchant", "鐵鎚|merchant", "毀滅之斧|merchant", "克萊伊特斧|merchant", "暗靈之斧|merchant", "智天使之斧|merchant", "斬首之斧|merchant", "超重雙手斧|merchant", "肉搏斧|merchant", "心破壞斧|merchant", "狂暴颶風斧|merchant", "聖天斧|merchant", "鈽鐳石鎚|merchant", "巨人斧|merchant", "急凍戰斧|merchant", "長戟|swordsman", "長戟|swordsman", "長矛|swordsman", "步兵長矛|swordsman", "步兵長矛|swordsman", "騎士長矛|swordsman", "魔力之矛|swordsman", "邪靈之矛|swordsman", "鐮戟|swordsman", "長角槍|swordsman", "戰鬥鉤槍|swordsman", "狩獵長矛|swordsman", "突襲隊長的長矛|swordsman", "勇士長矛|swordsman", "彎刃長矛|swordsman", "雙刃長戟|swordsman", "德瑞尹長戟|swordsman", "死神之鐮|swordsman", "風靈之矛|swordsman", "龍戚弩斯長矛|swordsman", "聖光之戟|swordsman", "火靈之矛|swordsman", "靈魂之杖|mage", "大巫師之杖|mage", "加野矛|swordsman", "馬背長矛|swordsman", "妖怪的槍|swordsman", "爾休披斯槍|swordsman", "樞機長槍|swordsman", "木錘|acolyte,merchant", "木錘|acolyte,merchant,swordsman", "鐵錘|acolyte,merchant", "鐵錘|acolyte,merchant,swordsman", "流星錘|acolyte,merchant", "日星錘|acolyte,merchant", "尖刃鐵錘|acolyte,merchant", "鏈錘|acolyte,merchant", "鏈錘|acolyte,merchant", "闇盲之錘|acolyte,merchant", "黃金之錘|acolyte", "秘銀長錘|acolyte", "魔錘 安魂曲|acolyte,merchant", "秘錘 冷月|acolyte,merchant", "聖十字審判|acolyte,merchant", "高爾夫球桿|acolyte,merchant", "昏迷之錘|acolyte,merchant", "黃金之錘|acolyte,merchant", "納米西斯錘|acolyte,merchant", "鬥士的日星錘|acolyte,merchant", "露娜平底鍋|acolyte,merchant", "勇士日星錘|acolyte,merchant", "熟練者之錘|acolyte,merchant", "書|sage,priest", "聖言之書|sage,priest,star_gladiator", "智慧石碑|sage,priest,star_gladiator", "水靈之書|sage,priest", "地靈之書|sage,priest,star_gladiator", "火靈之書|sage,priest", "風靈之書|sage,priest,star_gladiator", "預言錄|sage,priest", "日記本|sage,priest", "天龍的遺產|sage,priest,star_gladiator", "賢者的日記|sage,priest,star_gladiator", "精裝之書|sage,priest,star_gladiator", "前章之書|sage,priest,star_gladiator", "大百科全書|sage,priest,star_gladiator", "死神的名簿|sage,priest,star_gladiator", "水靈之書|sage,priest,star_gladiator", "魔法經典|sage,priest,star_gladiator", "古老魔法書|sage,priest,star_gladiator", "孫子兵法|sage,priest,star_gladiator", "英勇的孫子兵法|sage,priest,star_gladiator", "勇士智慧石碑|sage,priest,star_gladiator", "勇士啟示錄|sage,priest,star_gladiator", "祈禱者之書|sage,priest,star_gladiator", "亡者之書|sage,priest,star_gladiator", "精製大百科全書|sage,priest,star_gladiator", "手杖|mage,acolyte", "手杖|acolyte,mage", "橡木魔杖|mage,acolyte", "智慧魔杖|mage,acolyte", "言靈魔杖|mage,acolyte", "巫杖 魂咬|mage,acolyte", "聖杖 英靈|mage,acolyte", "骷髏魔杖|mage,acolyte", "羽翼之杖|mage", "催眠師的魔杖|mage,acolyte", "里奇的骷髏魔杖|mage,acolyte", "銳利波之杖|mage,acolyte", "紳士的權杖|mage,acolyte", "水晶魔杖|mage,acolyte", "驅魔聖杖|mage,acolyte", "魔法師的魔杖|mage,acolyte", "黑暗的荊棘骷髏杖|mage,acolyte", "銷魂杖|mage,acolyte", "勇士言靈魔杖|mage,acolyte", "黑暗之杖|mage,acolyte", "枯木魔杖|mage,acolyte", "暴風雪法杖|mage,acolyte", "波爾多之杖|mage", "弓|archer", "弓|archer,thief", "坎普茲弓|archer", "克羅伊特弓|archer,thief", "十字弓|archer", "亞伯雷弓|archer,thief", "角弓|archer,thief", "獵人之弓|archer", "盜賊之弓|archer,thief", "熾天使之弓|archer,thief", "十字機弩|archer,thief", "貝利斯塔強弩|archer", "露娜弓|archer,thief", "天龍之翼|archer,thief", "吟遊詩人的弓|archer,thief", "燃燒之弓|archer,thief", "冰凍之弓|archer,thief", "大地之弓|archer,thief", "疾風之弓|archer,thief", "獸人弓箭手之弓|archer", "雙發神弓|archer,thief", "伊克希恩的羽翼|archer,thief", "豬籠草之精弓|archer,thief", "詛咒琴弓|archer,thief", "勇士獵人之弓|archer,thief", "邪惡之弓|archer,thief", "獵鷹閃電弓|archer,thief", "虎爪拳套|taekwon", "虎爪拳套|monk", "鋼鐵拳套|monk", "月夜的鋼鐵拳套|taekwon", "賀勒拳套|monk", "賀勒拳套|taekwon", "升龍拳套|monk", "煙火的升龍拳套|taekwon", "龍爪拳套|monk", "龍爪拳套|monk", "月夜的鷹爪拳套|monk", "鷹爪拳套|monk", "風靈拳套|monk", "假面舞會的秘拳套 閃光|monk", "卡崙的指甲|monk", "秘拳套 閃光|monk", "精製風靈拳套|taekwon", "岩漿拳套|monk", "冰柱拳套|monk", "雷電拳套|monk", "大地拳套|monk", "連擊的套甲|taekwon", "斗士的戰鬥升龍拳套|taekwon", "勇氣的戰鬥升龍拳套|taekwon", "三角幼獅獸之角拳套|taekwon", "勇士龍爪拳套|taekwon", "勇士升龍拳套|taekwon", "武僧拳套|monk", "精製升龍拳套|monk", "黃龍拳套|monk", "P.拳套 I|taekwon", "戰神龍爪拳套|monk", "閃爍拳套|monk", "TE攻城昇龍拳套|taekwon", "塔諾斯拳套|monk", "鋼爪拳套|taekwon", "緋紅色拳套|taekwon", "幻影連擊的套甲|monk", "燃燒指虎-OS|monk", "阿修羅繃帶拳套|taekwon", "庇佑拳套|taekwon", "皇室拳套|monk", "小提琴|bard", "曼陀林|bard", "魯特琴|bard", "吉他|bard", "豎琴|bard", "焚鶴琴|bard", "電子吉他|bard", "熱情的吉他|bard", "孤獨的吉他|bard", "大地的吉他|bard", "涼風的吉他|bard", "琵琶|bard", "低音吉他|bard", "狂暴吉他|bard", "戰場的吉他|bard", "勇氣的戰場的吉他|bard", "大提琴|bard", "豬籠草之豎琴|bard", "勇士吉他|bard", "著魔的吉他|bard", "P.弦樂器Ⅰ|bard", "繩鞭|bard", "鋼鐵鞭子|bard", "流星鞭子|bard", "幸運鞭子|bard", "細刃鞭子|bard", "毒鞭 薔薇|bard", "秘鞭 眷戀|bard", "火燄鞭子|bard", "冰劍鞭子|bard", "大地鞭子|bard", "跳繩|bard", "利刃之鞭|bard", "女王的鞭子|bard", "電鰻鞭|bard", "海洋魔女之腳鞭|bard", "紅蘿蔔鞭|bard", "戰鬥細刃鞭子|bard", "勇氣的戰鬥細刃鞭子|bard", "豬籠草之莖鞭|bard", "鐵球鞭錘|bard", "勇士細刃鞭子|bard", "破壞之杖|mage", "神聖十字之杖|mage", "勇士毀滅魔杖|mage", "月夜的破壞之杖|mage", "克羅納斯魔杖|mage", "女神之杖|mage", "赤火焰魔杖|mage", "天龍短劍|ninja", "卡卡普劍|archer,mage,merchant,ninja,swordsman,thief", "考爾德短刀|archer,mage,merchant,ninja,swordsman,thief", "天使翅膀短劍|archer,mage,merchant,ninja,swordsman,thief", "黑龍短劍|archer,mage,merchant,ninja,swordsman,thief", "破刃劍|ninja", "破刃劍|archer,mage,merchant,ninja,swordsman,thief", "古錠劍|archer,mage,merchant,ninja,swordsman,thief", "阿修羅|ninja", "利劍|archer,mage,merchant,ninja,swordsman,thief", "白骨劍|archer,mage,merchant,ninja,swordsman,thief", "月光短劍|archer,mage,merchant,ninja,swordsman,thief", "解剖刀|archer,mage,merchant,ninja,swordsman,thief", "天龍短劍|archer,mage,merchant,ninja,swordsman,thief", "沙漠的黃昏|archer,mage,merchant,ninja,swordsman,thief", "沙漠風暴|archer,mage,merchant,ninja,swordsman,thief", "刺針短劍|thief", "毒鋸短劍|archer,mage,merchant,ninja,swordsman,thief", "六輪發手槍|gunslinger", "鮮紅閃電手槍|gunslinger", "加立遜手槍|gunslinger", "加立遜手槍|gunslinger", "黃金勒克斯手槍|gunslinger", "荒野的無法者|gunslinger", "破壞性的左輪手槍|gunslinger", "精製荒野的無法者|gunslinger", "勇士左輪手槍|gunslinger", "P.左輪手槍Ⅰ|gunslinger", "P.左輪手槍Ⅱ|gunslinger", "布林其來福槍|gunslinger", "風暴來福槍|gunslinger", "昏暗來福槍|gunslinger", "羅林史頓霰彈槍|gunslinger", "黑玫瑰霰彈槍|gunslinger", "守門霰彈槍|gunslinger", "破壞者榴彈槍|gunslinger", "月夜的長身來福槍|gunslinger", "長身來福槍|gunslinger", "短卡賓|gunslinger", "假面舞會的短卡賓|gunslinger", "短口創DD|gunslinger", "煙火的THUNDER-P|gunslinger", "雷霆手槍|gunslinger", "操作桿來福槍|gunslinger", "快速的布林其來福槍|gunslinger", "敏銳的霰彈槍|gunslinger", "精製操作桿來福槍|gunslinger", "勇士來福槍|gunslinger", "勇士霰彈槍|gunslinger", "假面舞會的霰彈槍|gunslinger", "煙火的霰彈槍|gunslinger", "風魔翼飛鏢|ninja", "風魔輪飛鏢|ninja", "風魔輪飛鏢|ninja", "風魔熱火飛鏢|ninja", "風魔飛鏢 明淨|ninja", "戰鬥風魔翼飛鏢|ninja", "英勇的戰鬥風魔翼飛鏢|ninja", "勇士風魔飛鏢|ninja", "風魔烈焰手裡劍|ninja", "精製風魔輪飛鏢|ninja", "P.風魔飛鏢Ⅰ|ninja", "風魔飛鏢之殘影|ninja", "風魔飛鏢試驗品|ninja", "風魔飛鏢之飄花|ninja", "風魔飛鏢之暴雪|ninja", "風魔飛鏢之暴雨|ninja", "威力風魔飛鏢|ninja", "TE攻城風魔飛鏢|ninja", "白金半月劍|merchant,swordsman,thief", "夜勝魔的雙子銳劍(藍)|merchant,swordsman,thief", "夜勝魔的雙子銳劍(紅)|merchant,swordsman,thief", "紅蓮劍|merchant,swordsman,thief", "智慧之錘|acolyte,merchant", "紅手提包|acolyte,merchant", "伊拉皮斯特拳套|taekwon"], "盾牌": ["鐵盾|", "鐵盾|", "圓盾|", "圓盾|", "鋼盾|", "鏡盾|", "謊言紀錄本|", "聖耀之盾|", "大天使之盾|", "石製圓盾|", "巴基力亞鋼盾|", "天使之保護|", "白金鋼盾|", "刺針盾牌|", "強硬鋼盾|", "驅魔寶典|", "暗影之盾|", "歲月痕跡圓盾|", "火焰噴射盾|", "帝國黃金盾|"], "head_mid": ["太陽眼鏡|", "眼鏡|", "泳鏡|", "獨眼龍眼罩|", "小眼鏡|", "時髦眼罩|", "笑臉面具|", "舞會面具|", "精靈耳|", "蝴蝶面具|", "望遠鏡|", "歌劇之魂面具|", "惡魔翅膀耳飾|", "天使翅膀耳飾|", "鐘怪假面|", "無表情的假面|", "黑色眼罩|", "伊夫利特之耳|", "3D眼鏡|"], "head_top": ["婚禮頭紗|", "花朵頭飾|", "紫蝶髮帶|", "紫蝶髮帶|", "髮箍|", "方頭巾|", "貓耳髮圈|", "兔耳髮箍|", "漁夫帽|", "漁夫帽|", "無邊帽|", "后冠|", "王冠|", "聖誕帽|", "紅蝶髮帶|", "紳士帽|", "黃金帽|", "回憶帽|", "牛仔帽|", "粉紗髮圈|", "神聖之帽|", "魔法帽|", "天使之翼|", "惡魔髮圈|", "山羊頭盔|", "獸角頭飾|", "尖角髮圈|", "殭屍帽|", "停止標誌頭飾|", "亡者髮箍|", "護士帽|acolyte", "火線頭飾|", "草帽|", "光環|", "耳罩|", "鹿角頭飾|", "蘋果頭飾|", "海盜頭巾|", "糞便帽|", "葬禮帽|", "星星髮夾|", "觸角頭飾|", "獸人頭盔|", "首領冠冕|", "小丑帽|", "花冠|", "學士帽|", "卡浩之角|", "骨頭頭盔|", "海盜船長帽|", "太陽神頭盔|", "蛋糕帽|", "天使頭盔|", "蠟燭頭飾|", "熊貓帽|", "礦坑安全帽|", "燈泡髮圈|", "波利帽|", "小惡魔帽|", "丸子頭飾|", "魔術師帽|", "妖道帽|", "時尚太陽眼鏡|", "上弦月髮夾|", "人面獅身帽|", "小熊帽|", "派對帽|", "變身樹葉|", "惡魔女僕的角|", "狐狸面具|", "惡魔侍者的角|", "討厭的狸貓|", "巨大的金鈴鐺|", "修女的帽子|", "老虎面具|", "向日葵髮夾|", "啤酒企鵝之帽|", "時尚防寒帽|", "艾斯恩魔女假面|", "魔術無邊帽|", "菲力卡的頭箍|", "天使之吻|", "摩菲斯的頭巾|", "茉莉雅娜的頭盔|", "哥夫內的頭具|", "獅子面具|", "路易士聖誕帽|", "傀儡娃娃頭飾|", "上弦月頭具|", "歌舞伎面具|", "鳳冠|", "骨製頭盔|", "人面獅身帽|", "內人假面|", "羽毛貝雷帽|", "巴基力頭具|", "獅子假面|", "白色髮帶|", "天使羽翼|", "少女禮帽|", "衛星髮夾|", "月夜貓帽子|", "神聖遊行者帽|", "夢想升空竹蜻蜓|", "下垂的九尾狐|", "鳳冠|", "睡蓮王冠|", "龍的骷髏|", "拉麵帽子|", "蓮花帽子|", "妖君帽|", "判官帽|", "聖誕波利帽|", "鈴鐺髮帶|", "雙絨球聖誕帽|", "龍骨頭具|", "伊夫利特面具|", "新娘花冠|", "雪白髮帶|", "玉兔頭飾|", "黑暗騎士面具|", "雷神之力。|", "虎王娃娃帽子|", "降靈師的頭巾|", "寶寶龍帽子|", "土人魔角|", "藏鏡人帽|", "紅色指揮帽|", "紅色翅膀帽子|", "雪人帽|", "魯道夫的聖誕帽|", "黑暗巴西里昂冠|", "無常帽|", "黑無常帽|", "魔女南瓜帽|"], "head_low": ["小丑鼻子|", "金屬口罩|", "香菸|", "煙斗|", "草葉|", "整人面具|", "鋼鐵面具|", "哥布靈面具|", "貓貓鈴鐺|", "刺客口罩|", "憤怒的嘴|", "魯道夫麋鹿鼻|", "忍者的卷軸|", "小鬼棒棒糖|", "鮮紅玫瑰|", "嘴咬甜甜圈|", "聖誕老人鬍子|", "汶巴拉之魂|"], "護甲": ["棉襯衫|", "棉襯衫|", "皮製外套|", "皮製外套|", "冒險衣|", "冒險衣|", "大衣|", "大衣|", "長大衣|", "毛皮大衣|", "鋼鐵鎖子甲|", "鋼鐵鎖子甲|", "鋼鐵鎧甲|", "鋼鐵鎧甲|", "秘衣 美德|", "秘衣 惡德|", "西裝外套|", "絲質外袍|", "絲質外袍|", "聖職之袍|acolyte", "天衣 月舞|", "木製鎧甲|swordsman,merchant", "緊身便衣|", "緊身便衣|", "秘銀之衣|mage", "魔法外套|", "盜賊之衣|", "盜賊之衣|thief,ninja", "忍服 血櫻|thief,ninja", "結婚禮服|", "秘銀金屬鎧甲|", "火鱗鎧甲|", "奧丁的祝福|", "哥夫內的鎧甲|", "天使的守護|", "天使禮服|", "隕石鋼鐵鎧甲|", "歐羅萊昂的制服|", "神聖的衣裳|", "狙擊服|", "魔王的外袍|", "魔王的鎧甲|", "變色龍鎧甲|", "中東衣|", "那迦鱗片鎧甲|", "暴躁龍內衣|", "骷髏鎧甲|", "烏勒鎧甲|", "納福風衣|"], "鞋子": ["輕便鞋|", "長靴|", "戰士長靴|", "戰士長靴|swordsman,archer,thief,merchant,taekwon,gunslinger", "玻璃鞋|", "腳鍊|", "重靴|", "傅里哥長靴|", "迪塔樂長靴|", "哥夫內軍靴|", "天使的轉生|", "巴基力的長靴|", "高級輕便鞋|", "變形長靴|", "防水長靴|", "黑色皮革長靴|", "陰暗步行長靴|", "抗魔鞋|", "魔王的長靴|", "海灘鞋|", "生命樹枝鞋|", "強化長靴|", "烏勒戰靴|", "納福戰靴|"], "garment": ["連帽披肩|", "披肩|", "披肩|", "斗篷|", "伯爵斗篷|", "抗魔斗篷|", "生存斗篷|", "邪骸戰士的斗篷|", "薄紗圍巾|", "老鷹之翅膀|", "摩菲斯披肩|", "茉莉雅娜斗篷|", "哥夫內肩飾|", "天使的溫氣|", "巴基力的斗篷|", "龍鱗外套|", "龍的呼吸|", "騎乘之徽章|", "魔王的表皮披肩|", "魔王的斗篷|", "夜勝魔的火焰斗篷|", "三角狂獅獸之外皮|", "海灘斗篷|", "釣客圍巾|", "暴躁龍斗篷|", "代行刑者皮膚披肩|", "烏勒斗篷|", "沙巴赫披風|", "納福披風|"], "acc": ["力量戒指|", "智力耳環|", "項鍊|", "手套|", "敏捷別針|", "髮夾|", "念珠|", "骷髏戒指|", "金戒指|", "銀戒指|", "花戒指|", "鑽石戒指|", "永恆戒指|", "防禦戒指|", "暴擊戒指|", "智慧手套|", "黑狐頸鏈|", "神射手套|", "怪盜戒指|", "力量戒指|", "皮帶|", "新娘婚戒|", "聖誕金戒|", "聖誕銀戒|", "辟邪香包|", "驅魔香包|", "月光戒指|", "尼羅玫瑰|", "摩菲斯戒指|", "摩菲斯臂環|", "火忍西怒畢的腰帶|", "圍巾|", "希望之燈|", "國王戒指|", "神明戒指|", "火焰之王戒指|", "共鳴戒指|", "下級精靈的戒指|", "火的戒指|", "封印的紅色綢緞|", "中國結|", "瘋兔別針|", "巫蠱之手|", "赤焰小惡魔魔戒|", "死亡之扣環|", "天使之戒|", "黑貓墜子|", "詛咒之星|", "亞麻手套|", "龍騎兵之戒|", "鈽鐳耳環|", "鈽鐳別針|", "自爆器|", "烏勒印鑑|", "納福魔戒|", "普隆德拉巡邏徽章|"]};

  // ==========================================
  // 11. 啟動程序 (Bootstrap)
  // ==========================================
  function init() {
    console.log(`%c[RO Controller v${SCRIPT_VERSION}] 控制中心載入成功 (預設待命未啟動)！`, 'color: #10b981; font-weight: bold;');

    const startControllerUI = () => {
      createFloatingPanel();
      // 首次載入或未確認過技能時，自動彈出技能專注與放逐設定視窗供玩家即時勾選
      if (!config.skillsConfigured) {
        setTimeout(openSkillsModal, 500);
      }
    };

    if (document.body) {
      startControllerUI();
    } else {
      window.addEventListener('DOMContentLoaded', startControllerUI);
    }

    setInterval(mainLoop, 320);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modal = document.getElementById('ro-helper-skills-modal');
      if (modal && modal.style.display !== 'none') {
        closeSkillsModal();
      }
      const itemsModal = document.getElementById('ro-helper-items-modal');
      if (itemsModal && itemsModal.style.display !== 'none') {
        closeItemsModal();
      }
      const diffModal = document.getElementById('ro-helper-difficulty-modal');
      if (diffModal && diffModal.style.display !== 'none') {
        closeDifficultyModal();
      }
      const histModal = document.getElementById('ro-helper-history-modal');
      if (histModal && histModal.style.display !== 'none') {
        closeHistoryModal();
      }
    }
  });

  init();

})();
