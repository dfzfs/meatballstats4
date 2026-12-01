// Meatball — entry point. Kept tiny on purpose: with the master switch off, this file and the settings row are
// all that runs. The engine (src/st/runtime.js) and the mini window (src/ui/win.js) are imported only when needed.
import { ctx, cfg, saveCfg, toast, store, cardKey } from './src/st/host.js';
import { paint, unpaint } from './src/st/look.js';
import { tailsOut, fingerprint } from './src/core/text.js';

// Record messages (placed in the chat for a memory extension, src/core/share.js) never reach the main model: the
// prompt builder hands its message list here first. Kept in this file so it works even while the rest is not loaded.
globalThis.mb4KeepRecordsHome = (chat) => { if (Array.isArray(chat)) for (let i = chat.length - 1; i >= 0; i--) if (chat[i]?.extra?.mb4_record) chat.splice(i, 1); tailsOut(chat); };
// (the line hung on the end of a reply for a memory extension is taken out of the copies the same way)

// 🐱 미트볼 콘팩 (the mascot's faces and the reaction stickers), readable by other extensions without importing anything:
//   globalThis.MeatballPack.conpack() -> true | false      ·      document event 'mb4:conpack' { on } when it changes
// (the same value is saved as extension_settings.meatball4.conpack). Set here so it is there even while Meatball is switched off.
//   globalThis.MeatballPack.feel(who, 'closer' | 'back' | 'same') -> Promise<boolean>   (4.25) a talk · gift · money moved 💗 호감
//   globalThis.MeatballPack.lore() -> { on, text, at }   (4.22) 📘 설정집 of the chat on screen, read-only: `on` = Meatball and the
//   설정집 app are switched on · `text` = the book ('' when not built yet, or when off) · `at` = when it was built (ms; 0 = unknown)
globalThis.MeatballPack = Object.freeze({
    conpack: () => { try { return cfg().conpack === true; } catch (e) { return false; } },
    lore: () => {
        try {
            const c = cfg(), on = c.on === true && c.apps?.lore?.on === true;
            if (!on) return { on: false, text: '', at: 0 };
            const st = store(false)?.apps?.lore, key = cardKey(), card = key ? c.cards?.[key]?.lore : null;
            const text = String(st?.book ?? card?.book ?? '').trim();
            return { on: true, text, at: Number(st?.book != null ? st?.bookAt : card?.bookAt) || 0 };
        } catch (e) { return { on: false, text: '', at: 0 }; }
    },
    // 4.25 another extension (「미트볼 순간」) says how a talk, a gift or money went: `who` warmed to the person ('closer'),
    // cooled ('back') or neither ('same'). Written as one hand-made 💞 line on the newest reply, so 💗 호감 counts it the
    // usual way (closer: affection +4 · trust +2; back: −3 · −1). -> Promise<true | false> (false: Meatball, 💞 관계 or
    // 💗 호감 is off, or no reply yet). Only when Meatball is already running: it never loads anything for this.
    feel: async (who, word = 'closer') => {
        try {
            const w = String(who ?? '').trim(), m = String(word);
            if (!w || !['closer', 'back', 'same'].includes(m) || cfg().on !== true || !runtime) return false;
            const E = runtime.engine, user = String(ctx().name1 ?? '').trim(), chat = ctx().getCurrentChatId?.();
            if (!E.reg.has('bonds') || !E.reg.has('heart') || !user || w === user) return false;
            // wait until the newest reply is read through (a continued reply is read again for its new part), then
            // count it only when the reader did not already write how `who` moved toward the person in that reply
            const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
            let rec = null, fp = '';
            for (let n = 0; n < 15; n++) {
                const msg = ctx().chat?.[E.lastReply()], st = store(false);
                fp = msg ? fingerprint(msg) : ''; rec = fp ? st?.ev?.[fp] : null;
                if (rec && !rec.cont && !E.busy) break;
                await sleep(4000);
            }
            const lhs = `${w}>${user}`.toLowerCase(), said = (L) => (L ?? []).some((l) => l?.[0] === 'move' && String(l[1]).split('=')[0].trim().toLowerCase() === lhs);
            if (ctx().getCurrentChatId?.() !== chat) return false;   // the chat was switched while waiting: not this chat's reply
            if (said(rec?.L) || said(store(false)?.fix?.[fp])) return false;
            return E.fix('move', `${w}>${user}=${m}`);
        } catch (e) { return false; }
    },
});

let runtime = null, win = null;
// 🎮 미트볼 순간 (moment/, 4.26): started a moment after the page is ready, so a separate 「미트볼 순간」 extension still
// installed is seen first and left to run on its own
const syncMoment = () => import('./src/st/bundle.js').then((B) => B.sync()).catch((e) => console.warn('[meatball] moment', e));
const loadRuntime = async () => (runtime ??= await import('./src/st/runtime.js'));
const loadWin = async () => (win ??= await import('./src/ui/win.js'));

async function power(on) {
    cfg().on = !!on; saveCfg();
    if (on) { paint(); await (await loadRuntime()).boot(); }
    else { runtime?.shutdown(); win?.close(); unpaint(); }
    syncMoment();
    document.getElementById('mb4-launch')?.classList.toggle('mb4-off', !on);
}
const off = () => { if (cfg().on) return false; toast('미트볼이 꺼져 있어요. 확장 설정에서 켜 주세요.'); return true; };
// a mini window beside the panel (the same address again closes it)
async function openWin(view = '', again = 'toggle') {
    if (off()) return;
    const W = await loadWin(), R = await loadRuntime(), to = typeof view === 'string' ? view : '';
    if (again === 'toggle') W.toggle(R, to); else W.open(R, to);
}
// 🪄 「😼 미트볼」: the panel on the screen <-> away. The very first time: the question «어떤 롤플을 해요?»
async function togglePanel() {
    if (off()) return;
    if (!cfg().asked) { openWin('ask', 'open'); return; }
    const on = await (await loadRuntime()).togglePanel();
    if (!on) win?.close();
}
// The panel, the labels under replies and the apps ask for a window this way.
document.addEventListener('mb4:open', (e) => openWin(e.detail?.view ?? ''));

function mountSettings() {
    const box = document.getElementById('extensions_settings2') ?? document.getElementById('extensions_settings');
    if (!box || document.getElementById('mb4-settings')) return;
    box.insertAdjacentHTML('beforeend', `<div id="mb4-settings" class="extension_settings"><div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header"><b>😼 미트볼</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
        <div class="inline-drawer-content">
            <label class="checkbox_label"><input type="checkbox" id="mb4-on"><span>미트볼 켜기</span></label>
            <div class="menu_button menu_button_icon" id="mb4-open-set"><span>😼 미트볼 설정 열기</span></div>
            <small>앱 고르기와 나머지 설정은 화면 가장자리 패널의 「앱」 · 「설정」에 있어요. 끄면 AI에 아무것도 보내지 않아요.</small>
        </div></div></div>`);
    const box2 = document.getElementById('mb4-on');
    box2.checked = cfg().on;
    box2.addEventListener('change', () => power(box2.checked));
    document.getElementById('mb4-open-set').addEventListener('click', () => openWin(cfg().asked ? 'set' : 'ask', 'open'));
}
function mountLauncher() {
    const menu = document.getElementById('extensionsMenu');
    if (!menu || document.getElementById('mb4-launch')) return;
    menu.insertAdjacentHTML('beforeend', '<div id="mb4-launch" class="list-group-item flex-container flexGap5 interactable" tabindex="0"><span>😼</span><span>미트볼</span></div>');
    const el = document.getElementById('mb4-launch');
    el.classList.toggle('mb4-off', !cfg().on);
    el.addEventListener('click', () => togglePanel());
}

(async function init() {
    try {
        const { eventSource, event_types: E } = ctx();
        let done = false;
        const ready = async () => {
            if (done) return;
            done = true;
            mountSettings(); mountLauncher();
            if (!cfg().on) return;
            paint();
            await (await loadRuntime()).boot();
            setTimeout(syncMoment, 800);   // after Meatball is up (it reads globalThis.Meatball once when it starts)
            if (!cfg().asked) toast('🪄 메뉴의 「😼 미트볼」을 눌러 쓸 기능을 골라 주세요.');
        };
        eventSource.on(E.APP_READY, ready);
    } catch (e) { console.error('[meatball] could not start', e); }
})();
