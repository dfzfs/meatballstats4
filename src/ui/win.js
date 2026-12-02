// 🪟 The mini window (4.21): a small window beside the edge panel for what needs more room — the app list and market,
// settings, each app's own screen, the bag, 오늘 현황. It is not a dialog: the chat stays usable and keeps scrolling
// behind it. One at a time; a click outside it or Esc puts it away. On a narrow screen it opens inside the drawer.
// (Until 4.20 this was «the phone»; every screen the phone had is here, the phone's shell is gone.)
import { ctx, cfg, saveCfg, store, saveChat, hasChat, profiles, names, toast, VERSION } from '../st/host.js';
import { BUILTIN, PRESETS, COST, SHELVES, SHARED, entryOf, homeOf } from '../apps/catalog.js';
import { suggest } from '../core/suggest.js';
import * as HG from '../core/home.js';
import { esc } from '../core/text.js';
import { removeRecords, countRecords } from '../core/share.js';
import * as kit from './kit.js';
import { paint, FONTS, fontMode, THEMES } from '../st/look.js';
import { fresh as mapFresh } from './mapfocus.js';
import { li, APP_LI } from './lico.js';
import { swap as swapEmoji } from './deemoji.js';
import * as bagMod from './bag.js';
import * as mascMod from './mascotwin.js';
import * as PF from './pfaces.js';
import * as panelMod from './panel.js';
import * as bundle from '../st/bundle.js';
import { trCfg, CATS as TR_CATS, ENGINES as TR_ENGINES, LANGS as TR_LANGS } from '../core/tr.js';
import { dayKo, startMs, dayOn, dayDate, utc } from '../core/clock.js';

let R = null;                 // the runtime (engine + app switches)
let fixDraw = 0;              // several corrections in one tap: one redraw
let undo = null;              // 💾 what a restore replaced (this session only)
let root = null, view = 'home', timer = null, cssReady = null;
const $ = (sel) => root.querySelector(sel);
const meta = (id) => BUILTIN.find((a) => a.id === id) ?? R.externals().find((a) => a.id === id) ?? R.engine.reg.get(id);
const badge = (cost) => `<span class="mb4-badge ${cost ?? 'low'}">${COST[cost] ?? COST.low}</span>`;
const lineOn = () => cfg().icons !== 'emoji';
const icon = (a, cls = '') => `<span class="mb4-app-ico ${cls}" style="--c:${esc(a?.color ?? '#8d99ae')}">${lineOn() && (APP_LI[a?.id] || a?.id === 'conpack') ? li(APP_LI[a.id] ?? 'cat', 18) : esc(a?.icon ?? '📦')}</span>`;
const appLi = (id, px) => (lineOn() && APP_LI[id] ? li(APP_LI[id], px) : esc(meta(id)?.icon ?? ''));

function css() {
    return (cssReady ??= new Promise((ok) => {
        if (document.getElementById('mb4-win-css')) { ok(); return; }
        const l = Object.assign(document.createElement('link'), { id: 'mb4-win-css', rel: 'stylesheet', href: new URL(`../../win.css?v=${VERSION}`, import.meta.url).href });
        l.onload = l.onerror = () => ok();
        document.head.append(l);
        setTimeout(ok, 1500);   // never wait for a stylesheet for ever
    }));
}
// 4.23 — where the window lives: attached to where it was opened from (src/ui/panel.js decides):
//   'corner' the section's card grown in place · 'panel' flush against the panel's inner edge · 'drawer' inside the
//   drawer in place of the panel · 'float' (only while the panel is hidden) the small free window of 4.21
const NARROW = 760;
let mode = 'float';
export const where = () => mode;
export const isOpen = () => !!root?.classList.contains('mb4-open');
function seatWin(to) {
    const was = mode;
    try { mode = panelMod.attach(root, to) || 'float'; } catch (e) { mode = 'float'; if (root.parentElement !== document.body) document.body.append(root); }
    root.dataset.where = mode;
    root.classList.toggle('mb4-float', mode === 'float');
    if (mode === 'float') root.classList.toggle('mb4-left', cfg().side === 'left');
    const x = $('[data-close]');
    // attached: «접기» puts the cards / the panel back; floating: ✕
    const [ico, label] = mode === 'corner' ? ['minimize-2', '접기'] : mode === 'panel' ? [root.classList.contains('mb4-left') ? 'panel-left-close' : 'panel-right-close', '창 접기'] : ['x', '닫기'];
    if (x.dataset.i !== ico) { x.innerHTML = li(ico, 14); x.dataset.i = ico; }
    x.setAttribute('aria-label', label); x.title = label;
    return was !== mode;
}
// 📌 in the title bar: shown in the corner layout on an app's own window; filled = it is on the icon row
function pinBtn() {
    const b = root?.querySelector('[data-pin]'); if (!b) return;
    let app = '', on = false;
    try { app = mode === 'corner' ? panelMod.pinApp(view) : ''; on = app ? panelMod.pinned(app) : false; } catch (e) { app = ''; }
    b.hidden = !app;
    if (!app) return;
    const ico = on ? 'pin-off' : 'pin', label = on ? '모서리 아이콘 줄에서 빼기' : '모서리 아이콘 줄에 띄우기';
    if (b.dataset.i !== ico) { b.innerHTML = li(ico, 14); b.dataset.i = ico; }
    b.classList.toggle('on', on); b.setAttribute('aria-label', label); b.title = label; b.setAttribute('aria-pressed', String(on));
}
export async function open(runtime, to = '') {
    R = runtime;
    await css();
    if (!root) build();
    paint();
    const fresh = !isOpen();
    try { document.dispatchEvent(new CustomEvent('mb4:win', { detail: { open: true } })); } catch (e) { /* no page */ }
    if (window.innerWidth < NARROW) await new Promise((ok) => setTimeout(ok, 0));   // the drawer comes out first
    const dest = !cfg().asked ? 'ask' : route(to || 'home');
    if (dest === 'app:map' && (fresh || view !== 'app:map')) mapFresh();   // 4.24 the map starts on 「전체」 each time it is opened
    root.classList.add('mb4-open');
    const moved = seatWin(dest);
    if (fresh || moved) { root.classList.remove('mb4-win-in'); void root.offsetWidth; root.classList.add('mb4-win-in'); }   // a short slide (transform only)
    listenAway(true);
    entry = dest;
    go(dest);
}
export function close() {
    if (!root || !isOpen()) return;
    root.classList.remove('mb4-open', 'mb4-win-in'); listenAway(false);
    try { panelMod.attach(null); } catch (e) { /* the panel is gone */ }
    mode = 'float';
    try { document.dispatchEvent(new CustomEvent('mb4:win', { detail: { open: false } })); } catch (e) { /* no page */ }
}
// the same address again puts the window away (the foot buttons work as switches)
export async function toggle(runtime, to = '') { if (isOpen() && route(to || 'home') === view) { close(); return; } return open(runtime, to); }
// not a dialog. Attached (4.23) it stays open while the chat is used. Floating (panel hidden): a click anywhere else closes it — except the panel (its buttons lead here), our own small menus, and
// the chat's input row (so a map or a list can stay in view while typing). Esc closes it unless the person is typing.
const KEEP = '#mb4-win, #mb4-panel, #mb4-handle, #mb4-corners, #mb4-pmenu, .mb4-pop, #mb4-launch, #form_sheld, #send_form, .popup, dialog, #toast-container';
let awayOn = false;
function onAway(e) {
    if (!isOpen()) return;
    // Esc closes only the top layer: never the window while SillyTavern's own dialog or one of our small pops/menus is up
    if (e.type === 'keydown') { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open], .mb4-pop, #mb4-pmenu') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')) { if (menuOpen()) closeMenu(); else close(); } return; }
    const t = e.target;
    if (mode !== 'float') return;                        // attached windows stay until «접기» · Esc (the chat is used beside them)
    if (!t?.isConnected || t.closest?.(KEEP)) return;   // (an element redrawn away under the finger is not «outside»)
    close();
}
function listenAway(on) {
    if (on === awayOn) return; awayOn = on;
    for (const ev of ['click', 'keydown']) { document.removeEventListener(ev, onAway); if (on) document.addEventListener(ev, onAway); }
}
// what the person had unfolded on a screen stays unfolded when the screen is drawn again: [summary words, nth with those words]
const foldKey = (d, seen) => { const t = (d.querySelector(':scope > summary')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40); const n = seen.get(t) ?? 0; seen.set(t, n + 1); return `${t}#${n}`; };
function unfolded(body) { const seen = new Map(), out = new Set(); for (const d of body.querySelectorAll('details')) { const k = foldKey(d, seen); if (d.open) out.add(k); } return out; }
function unfold(body, keys) { if (!keys.size) return; const seen = new Map(); for (const d of body.querySelectorAll('details')) if (keys.has(foldKey(d, seen))) d.open = true; }


let stale = false;
const typing = () => !!root && root.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
function build() {
    root = document.createElement('div');
    root.id = 'mb4-win';
    root.className = 'mb4-ui mb4-win';
    root.setAttribute('role', 'region'); root.setAttribute('aria-label', '미트볼 창');
    root.innerHTML = `<div class="mb4-top"><button class="mb4-ico" data-back aria-label="뒤로">${li('arrow-left', 14)}</button><span class="mb4-title"></span><button class="mb4-ico mb4-pin" data-pin hidden></button><button class="mb4-ico" data-more aria-label="더 보기" hidden>${li('ellipsis', 14)}</button><button class="mb4-ico" data-close aria-label="닫기">${li('x', 14)}</button></div><div class="mb4-body"></div><div class="mb4-menu"><div class="mb4-menu-box"></div></div>`;
    document.body.append(root);
    // the window itself never scrolls (only .mb4-body does): if anything pushes it, put it straight back
    root.addEventListener('scroll', () => { if (root.scrollTop || root.scrollLeft) root.scrollTo(0, 0); });
    $('[data-close]').addEventListener('click', (e) => { e.stopPropagation(); close(); });
    $('[data-back]').addEventListener('click', back);
    document.addEventListener('mb4:win-close', () => close());
    $('[data-more]').addEventListener('click', () => openMenu());
    // 4.25 📌 put this app on the corner's icon row, or take it off (corner layout only)
    $('[data-pin]').addEventListener('click', (e) => { e.stopPropagation(); const app = panelMod.pinApp(view); if (!app) return; const on = panelMod.pinToggle(app); toast(on ? '모서리 아이콘 줄에 띄웠어요.' : '모서리 아이콘 줄에서 뺐어요. 「앱」에서 언제든 열 수 있어요.'); pinBtn(); });
    $('.mb4-menu').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeMenu(); });
    $('.mb4-body').addEventListener('click', (e) => {
        const c = e.target.closest('[data-catch]');
        if (c && root.contains(c)) { e.stopPropagation(); onCatch(c.dataset.catch); return; }
        const b = e.target.closest('[data-go]'); if (b && root.contains(b)) { if (b.dataset.fname) PF.setFocus(b.dataset.fname); go(b.dataset.go); }
    });
    // The ledger changed: redraw, unless the person is typing in this view.
    document.addEventListener('mb4:update', () => {
        if (!root.classList.contains('mb4-open')) return;
        clearTimeout(timer);
        // the ⋯ menu is open: a background redraw would shut it under the finger — wait until it is closed
        timer = setTimeout(() => { if (menuOpen()) { pendingDraw = true; return; } if (typing()) { stale = true; return; } draw(true); }, 150);
    });
    // the screen was left as it was while the person typed: once they leave the box, it catches up
    root.addEventListener('focusout', () => { if (!stale) return; setTimeout(() => { if (!stale || typing() || !root.classList.contains('mb4-open')) return; if (menuOpen()) { pendingDraw = true; stale = false; return; } draw(true); }, 200); });
}
// An app that lives inside a shelf entry is always shown on that entry's page (alone, or as one of its inner tabs).
// Every app opens by itself. Older addresses ('page:<entry>' or 'page:<entry>:<app>') lead to that app.
const route = (v) => { const t = String(v); if (t.startsWith('set:')) { setTab = t.slice(4); return 'set'; } if (!t.startsWith('page:')) return t;   // (set:look — 설정 opened at one tab)
    const [, eid, tab] = t.split(':'), e = entryOf(eid), id = tab && tab !== 'all' ? tab : e?.apps.find((x) => R.isOn(x)) ?? e?.apps[0]; return id ? `app:${id}` : 'home'; };
let setTab = 'basic';   // 4.27.1 the 설정 tab on show
let facesFrom = 'set';   // 🙂 얼굴 opens from the settings, a person's card or the panel: ‹ goes back there
function go(v) { const to = route(v), same = to === view; if (to === 'faces' && view !== 'faces') facesFrom = view; view = to; draw(same); if (!same) $('.mb4-body').scrollTop = 0; }
// ‹ : the app's own step back first (a chat room back to the list), then the page's main app, then home
let backHook = null, entry = '';   // entry: the screen this window was opened at
function back() {
    if (backHook) { try { if (backHook() === true) return; } catch (e) { /* fall through */ } }
    if (mode === 'drawer' && (view === 'home' || view === 'ask' || view === entry)) { close(); return; }   // ‹ back to the panel
    if (view === 'faces') { go(facesFrom || 'set'); return; }
    if (view === 'tr') { go('set:tr'); return; }
    if (view === 'pset') { go('set:look'); return; }
    if (view === 'market') { go('home'); return; }
    if (view.startsWith('app:') && cameFrom.startsWith('folder:')) { const to = cameFrom; cameFrom = 'home'; go(to); return; }
    go('home');
}
// ⋯ : what the open app hides (its own extra buttons), then the other parts of the same page
let menuItems = [], pageParts = [];
let pendingDraw = false;
export const menuOpen = () => !!root?.querySelector('.mb4-menu.on');
function closeMenu() { $('.mb4-menu').classList.remove('on'); if (pendingDraw) { pendingDraw = false; clearTimeout(timer); timer = setTimeout(() => draw(true), 0); } }
function openMenu(list = null) {
    const it = (x, i) => (x.sec != null ? `<div class="mb4-menu-sec">${esc(x.sec)}</div>` : `<button class="mb4-menu-it${x.cur ? ' cur' : ''}" data-mi="${i}" ${x.disabled ? 'disabled' : ''}><i>${x.icon ?? ''}</i><span>${esc(x.label)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.off ? '<b class="mb4-dotoff">꺼짐</b>' : x.cur ? '<b class="mb4-dotoff">✓</b>' : ''}</button>`);
    const all = Array.isArray(list) ? list : [...menuItems, ...(pageParts.length ? [{ sec: '같은 곳의 다른 기능' }, ...pageParts] : [])];
    const box = $('.mb4-menu-box');
    box.innerHTML = all.map(it).join('');
    box.querySelectorAll('[data-mi]').forEach((b) => b.addEventListener('click', () => { const x = all[+b.dataset.mi]; closeMenu(); try { x.act?.(); } catch (e) { console.warn('[meatball] menu', e); } }));
    if (lineOn()) { try { swapEmoji(box); } catch (e) { /* the emoji stay */ } }
    $('.mb4-menu').classList.add('on');
}

const VIEWS = { ask: ['처음 질문', drawAsk], home: ['앱', drawHome], market: ['앱스토어', drawMarket], set: ['설정', drawSet], tr: ['번역 · 용어집', drawTr], bag: ['가방', drawBag], today: ['오늘 현황', drawToday], mascot: ['마스코트', drawMascot], pset: ['화면 꾸미기', drawPset], moment: ['미트볼 순간', drawMoment], faces: ['얼굴', drawFaces] };
function draw(keepScroll = false) {
    try { kit.setFaces(R.engine?.reg?.has('people') ? store()?.apps?.people?.faces : null); } catch (e) { kit.setFaces(null); }
    const body = $('.mb4-body'), top = body.scrollTop;
    const isApp = view.startsWith('app:'), isPage = view.startsWith('page:');
    const ent = isPage ? entryInfo(entryOf(view.split(':')[1])) : null;
    stale = false;
    backHook = null; menuItems = []; pageParts = []; pageTitle = ''; pendingDraw = false; closeMenu();
    const [title, fn] = view.startsWith('folder:') ? ['📁', drawFolder] : isPage ? [`${ent?.icon ?? ''} ${ent?.name ?? ''}`, drawPage] : isApp ? [`${meta(view.slice(4))?.icon ?? ''} ${meta(view.slice(4))?.name ?? ''}`, drawApp] : VIEWS[view] ?? VIEWS.home;
    const home = view === 'home' || view === 'ask';
    root.classList.toggle('mb4-at-home', home);
    $('.mb4-title').textContent = title;
    const open0 = keepScroll ? unfolded(body) : new Set();
    try { fn(body); } catch (e) { console.warn('[meatball] view failed', e); body.innerHTML = kit.empty('⚠', '화면을 그리지 못했어요', '닫았다가 다시 열어 주세요'); }
    if (keepScroll) unfold(body, open0);
    else { body.classList.remove('mb4-in'); void body.offsetWidth; body.classList.add('mb4-in'); }   // a new screen eases in; the same screen drawn again does not move
    if (pageTitle) { $('.mb4-title').textContent = pageTitle; pageTitle = ''; }
    $('[data-more]').hidden = !(menuItems.length || pageParts.length);
    pinBtn();
    if (lineOn()) { try { swapEmoji(root); } catch (e) { /* the emoji stay */ } }   // one icon language in every window (src/ui/deemoji.js)
    if (keepScroll) body.scrollTop = top;
    // 🌐 screen translation: only when an engine is picked (with «끔» its code is never fetched)
    if (trOn()) import('../st/tr.js').then((T) => { T.apply(body, R.engine); T.apply($('.mb4-title'), R.engine); }).catch((e) => console.warn('[meatball] translation', e));
}
let pageTitle = '';
const trOn = () => { const m = cfg().tr?.mode; return m === 'free' || m === 'ai'; };
// ── first question ──
function drawAsk(body) {
    body.innerHTML = `<div class="mb4-ask-h"><div class="mb4-ask-logo">😼</div><h3>어떤 롤플을 해요?</h3><p>하나만 골라 주세요. 거기 맞는 앱만 켜져요.<br>나중에 🛍 앱스토어에서 언제든 바꿀 수 있어요.</p></div>
        ${PRESETS.map((p) => `<button class="mb4-pick" data-preset="${p.id}"><span class="mb4-pick-ico">${p.icon}</span><span class="mb4-pick-t"><b>${p.name}</b><small>${p.desc}</small><span class="mb4-pick-apps">${p.apps.map((id) => `<i title="${esc(meta(id).name)}">${meta(id).icon}</i>`).join('')}</span></span></button>`).join('')}
        <button class="mb4-btn ghost wide" data-preset="">직접 고를게요 (🛍 앱스토어에서 하나씩 켜요)</button>`;
    body.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', async () => {
        const p = PRESETS.find((x) => x.id === b.dataset.preset);
        body.querySelectorAll('[data-preset]').forEach((x) => { x.disabled = true; });
        cfg().asked = true; saveCfg();
        for (const a of BUILTIN) if (R.isOn(a.id) && !p?.apps.includes(a.id) && p) await R.setApp(a.id, false);
        for (const id of p?.apps ?? []) await R.setApp(id, true);
        go(p && !(R.missing?.() ?? []).length ? 'home' : 'market');   // 4.28: picked apps that must be downloaded first are offered there
    }));
}

// ── home: the apps that are switched on ──
// What an entry looks like on a shelf: its own words, or its single app's.
const entryInfo = (e) => (e ? (e.apps.length === 1 ? { ...meta(e.apps[0]), ...e } : e) : null);
// One live line per entry, from what its switched-on apps would show in the status strip (no model call).
function liveLine(e, S) {
    const E = R.engine, out = [];
    for (const id of e.apps) { const app = E.reg.get(id); if (!app?.hud) continue; try { for (const t of app.hud(S[id], E.envOf(id)) ?? []) if (t) out.push(String(t)); } catch (x) { /* optional */ } }
    return out.slice(0, 4).join(' · ');
}
const TIPS = [
    '홈의 「정리」를 누르면 아이콘을 옮기고 폴더를 만들 수 있어요.',
    '앱 화면 오른쪽 위 ⋯ 에 고치기 · AI에게 가리기 · 지우기가 있어요.',
    '⚙️ 설정의 「읽는 간격」을 3답마다로 두면 AI 부르는 횟수가 3분의 1로 줄어요.',
    '🧭 장면에서 「요약을 AI에게도 알려 주기」를 켜면 긴 이야기에서 앞일을 덜 잊어요.',
    '틀리게 읽은 답은 📒 기록에서 그 답만 다시 읽혀요.',
    '🎲 주사위 · 🎯 선택지 · 🔮 점집은 「오늘의 운」을 함께 써요. 점괘를 뽑으면 주사위에도 닿아요.',
    '📌 약속에 「내일」 「3일 뒤」라고 적혀 있으면 기한을 코드가 셈해요.',
    '📝 메모는 여러 장 쓸 수 있고, 「이 장면에서만」은 장소가 바뀌면 저절로 쉬어요.',
    '🌀 이야기 장치의 「예고된 사건」은 정한 답 수 뒤에 터지고, 그 전에 조짐이 먼저 보여요.',
    '💗 호감은 💞 관계가 적은 것을 받아 셈해요. 켜도 AI에 더 묻지 않아요.',
    '📖 설정집은 그 말이 나온 답에만 골라서 보내요. 길게 적어도 부담이 늘지 않아요.',
    '⚙️ 설정의 「💾 백업」으로 이 채팅의 미트볼 기록을 파일로 남겨 둘 수 있어요.',
];
// 💌 what the lover left on the home screen (read from the touch app; nothing here is sent anywhere)
function loveNote() {
    if (!R.engine.reg.has('touch')) return '';
    const n = R.engine.envOf('touch').store?.note;
    if (!n?.text) return '';
    const words = String(n.text).replace(new RegExp(`\\s*[—–-]\\s*${String(n.who ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`), '').trim() || n.text;
    return `<div class="mb4-lnote mb4-lnote-in"><span class="mb4-lnote-a" aria-hidden="true">${li('heart', 13)}</span><div class="mb4-lnote-t"><small>${esc(n.who ?? '')}의 쪽지</small><p>${esc(words)}</p></div><button class="mb4-lnote-x" data-unnote aria-label="쪽지 떼기" title="떼기">${li('x', 12)}</button></div>`;
}
// ── home: a grid of small icons — apps and folders — arranged by the person, like a phone's own home screen (src/core/home.js) ──
let arranging = false, cameFrom = 'home';
const knownApps = () => [...BUILTIN.map((a) => a.id), ...R.externals().map((a) => a.id)];
// three tabs (상태 · 지시 · 재미), each its own grid: { <shelfId>: { order, folders } }
let shelfId = '';
const shelves = () => HG.tidyShelves(cfg().home, SHELVES, knownApps(), (id) => homeOf(id)?.shelf.id ?? '');
const saveShelves = (all) => { cfg().home = all; saveCfg(); draw(true); };
const curShelf = () => { shelfId = SHELVES.some((x) => x.id === shelfId) ? shelfId : SHELVES.some((x) => x.id === cfg().shelf) ? cfg().shelf : SHELVES[0].id; return shelfId; };
// 🔴 a line goes to the main model now · 🟡 records are handed to the memory extension · grey = hidden from the AI
function marks() {
    const share = !!cfg().share;
    let sending = new Set();
    try { if (hasChat() && !R.engine.paused()) sending = new Set(Object.keys(R.engine.note().by ?? {})); } catch (e) { /* the dots are optional */ }
    const of = (ids) => `${ids.some((id) => sending.has(id)) ? ' mb4-send' : ''}${share && ids.some((id) => SHARED.includes(id)) ? ' mb4-hand' : ''}${ids.length && ids.every((id) => appSet(id).mute) ? ' mb4-hid' : ''}`;
    const say = (id) => [meta(id)?.name ?? id, sending.has(id) ? '지금 AI에게 보내요' : '', share && SHARED.includes(id) ? '요약 확장에도 넘겨요' : '', appSet(id).mute ? 'AI에게 가려 둠' : ''].filter(Boolean).join(' · ');
    return { share, of, say };
}
const appCell = (id, M) => `<button class="mb4-cell${M.of([id])}" data-cell="a:${esc(id)}" title="${esc(M.say(id))}">${icon(meta(id))}<span class="mb4-cell-n">${esc(meta(id)?.name ?? id)}</span></button>`;
function folderCell(fid, f, M) {
    const on = f.apps.filter((id) => R.isOn(id));
    if (!on.length) return '';
    if (on.length === 1 && !arranging) return appCell(on[0], M);   // a folder with one app got: just that app (the folder shows again while arranging)
    return `<button class="mb4-cell mb4-cell-f${M.of(on)}" data-cell="f:${esc(fid)}" title="${esc(on.map((id) => meta(id)?.name ?? id).join(' · '))}"><span class="mb4-app-ico mb4-folder">${on.slice(0, 4).map((id) => `<i>${appLi(id, 11) || '📦'}</i>`).join('')}</span><span class="mb4-cell-n">${esc(f.name)}</span></button>`;
}
const legend = (M) => `<p class="mb4-sharekey"><span><span class="mb4-dot"></span> AI에게 가요${M.share ? ' <span class="mb4-dot y"></span> 요약 확장에도 가요' : ''} <span class="mb4-dot g"></span> 흑백은 가려 둔 앱</span><button class="mb4-link" data-arrange>${arranging ? '✔ 정리 끝' : '정리'}</button></p>${arranging ? '<div class="mb4-banner">아이콘을 누르면 옮기거나 폴더에 넣을 수 있어요. (정리를 켜지 않아도 아이콘을 길게 누르면 돼요)</div>' : ''}`;
let held = false;
function wireGrid(body) {
    body.querySelector('[data-arrange]')?.addEventListener('click', (e) => { e.stopPropagation(); arranging = !arranging; draw(true); });
    // a long press on an icon (or a right click) is 「정리」 for that icon: the same menu, without switching the mode on first
    body.querySelectorAll('[data-cell]').forEach((b) => {
        let t = 0, at = null;
        const off = () => { clearTimeout(t); t = 0; };
        b.addEventListener('pointerdown', (e) => { held = false; at = { x: e.clientX, y: e.clientY }; off(); t = setTimeout(() => { t = 0; held = true; b.classList.add('mb4-cell-held'); try { navigator.vibrate?.(12); } catch (x) { /* no motor */ } cellMenu(b.dataset.cell); setTimeout(() => b.classList.remove('mb4-cell-held'), 300); }, 480); });
        b.addEventListener('pointermove', (e) => { if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) > 10) off(); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, off);
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (held) return; off(); cellMenu(b.dataset.cell); });   // (a long press already opened it)
    });
    body.querySelectorAll('[data-cell]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = b.dataset.cell;
        if (held) { held = false; return; }   // the press that opened the menu is not also a tap
        if (arranging) { cellMenu(key); return; }
        cameFrom = view;
        go(HG.isFolder(key) ? `folder:${HG.idOf(key)}` : `app:${HG.idOf(key)}`);
    }));
}
function drawHome(body) {
    const E = R.engine, chat = hasChat(), all = shelves(), sid = curShelf(), L = all[sid], M = marks();
    const cells = L.order.map((key) => (HG.isFolder(key) ? folderCell(HG.idOf(key), L.folders[HG.idOf(key)], M) : R.isOn(HG.idOf(key)) ? appCell(HG.idOf(key), M) : '')).join('');
    const nOn = (X) => [...X.order.filter((k) => !HG.isFolder(k)).map(HG.idOf), ...Object.values(X.folders).flatMap((f) => f.apps)].filter((id) => R.isOn(id)).length;
    const keys = E.reg.keys().length, every = Math.max(1, Number(cfg().every) || 1);
    const notGot = BUILTIN.filter((a) => !R.isOn(a.id)).length + R.externals().filter((a) => !R.isOn(a.id)).length;
    // an app that is off while the story keeps talking about its subject (words counted by code; see core/suggest.js)
    let sug = null;
    try { sug = chat && cfg().tips !== false ? suggest((R.engine.host.chat() ?? []).filter((m) => m && !m.is_user && !m.is_system).slice(-6).map((m) => String(m.mes ?? '')), (id) => R.isOn(id), cfg().noSug ?? {}) : null; } catch (e) { sug = null; }
    body.innerHTML = `${E.paused() ? '<div class="mb4-banner">⏸ 멈춤 중이에요. AI에 아무것도 보내지 않아요.</div>' : ''}
        ${chat ? catchUp() : ''}
        ${chat ? loveNote() : ''}
        <div class="mb4-shelves" role="tablist">${SHELVES.map((sh) => `<button class="mb4-shelf${sh.id === sid ? ' on' : ''}" data-shelf="${sh.id}" role="tab"><span>${sh.icon}</span><b>${sh.name}</b><small>${nOn(all[sh.id])}</small></button>`).join('')}</div>
        ${legend(M)}
        <div class="mb4-grid">${cells || `<p class="mb4-grid-none">이 탭에 받은 앱이 없어요. 아래 🛍 앱스토어에서 받을 수 있어요.</p>`}</div>
        ${cfg().tips === false ? '' : sug ? `<p class="mb4-tip mb4-sug">💡 요즘 답에 ${esc(sug.what)}가 자주 나와요. ${meta(sug.id)?.icon ?? ''} <b>${esc(meta(sug.id)?.name ?? sug.id)}</b>${iga(meta(sug.id)?.name ?? '')} 꺼져 있어요. <button class="mb4-link" data-sug-on="${esc(sug.id)}">켜기</button> · <button class="mb4-link" data-sug-no="${esc(sug.id)}">그만 보기</button></p>` : `<p class="mb4-tip">💡 ${esc(TIPS[(Math.floor(Date.now() / 3.6e6)) % TIPS.length])}</p>`}
        <div class="mb4-dockrow">
            <button class="mb4-dockbtn" data-go="market"><span>${li('store', 16)}</span><b>앱스토어</b><small>${notGot ? `안 켠 앱 ${notGot}개` : '앱 켜기 · 내려받기'}</small></button>
            <button class="mb4-dockbtn" data-go="set"><span>${li('settings', 16)}</span><b>설정</b><small>${keys ? `${every > 1 ? `${every}답마다` : '답마다'} 읽기 1번` : 'AI 호출 없음'}</small></button>
        </div>`;
    body.querySelectorAll('[data-shelf]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); shelfId = b.dataset.shelf; cfg().shelf = shelfId; saveCfg(); draw(true); }));
    body.querySelector('[data-sug-on]')?.addEventListener('click', async (e) => { e.stopPropagation(); const id = e.currentTarget.dataset.sugOn; await R.setApp(id, true); toast(`${meta(id)?.name ?? id}${iga(meta(id)?.name ?? '')} 켜졌어요.`); draw(true); });
    body.querySelector('[data-sug-no]')?.addEventListener('click', (e) => { e.stopPropagation(); (cfg().noSug ??= {})[e.currentTarget.dataset.sugNo] = true; saveCfg(); draw(true); });
    body.querySelectorAll('[data-stop]').forEach((el) => el.addEventListener('click', (e) => e.stopPropagation()));
    body.querySelector('[data-unnote]')?.addEventListener('click', (e) => { e.stopPropagation(); const T = R.engine.envOf('touch').store; T.note = null; saveChat(); draw(true); });
    wireGrid(body);
}
// 📁 one folder, opened: its apps as the same small icons
function drawFolder(body) {
    const fid = view.slice(7), all = shelves(), sid = HG.shelfOf(all, `f:${fid}`), f = all[sid]?.folders[fid], M = marks();
    if (!f) { go('home'); return; }
    pageTitle = `📁 ${f.name}`;
    const on = f.apps.filter((id) => R.isOn(id));
    body.innerHTML = `${legend(M)}${on.length ? `<div class="mb4-grid">${on.map((id) => appCell(id, M)).join('')}</div>` : kit.empty('📁', '이 폴더에 받은 앱이 없어요', '🛍 앱스토어에서 받으면 여기 생겨요')}`;
    menuItems = [{ sec: `📁 ${f.name}` },
        { icon: '✏️', label: '폴더 이름 바꾸기', act: () => askName('폴더 이름', f.name, (t) => { const X = shelves(); if (HG.rename(X[sid], fid, t)) saveShelves(X); }) },
        { icon: '🗂', label: '폴더 풀기', sub: '안의 앱은 홈으로 나와요', act: () => { const X = shelves(); if (HG.dissolve(X[sid], fid)) { cfg().home = X; saveCfg(); go('home'); } } }];
    wireGrid(body);
}
// 정리: what can be done with one icon (no dragging — a menu)
function cellMenu(key) {
    const all = shelves(), sid = HG.shelfOf(all, key), L = all[sid], id = HG.idOf(key), folder = HG.isFolder(key);
    if (!L) return;
    const shown = (k) => (String(k).startsWith('f:') ? L.folders[HG.idOf(k)]?.apps.some((x) => R.isOn(x)) : R.isOn(String(k).startsWith('a:') ? HG.idOf(k) : k));
    const edit = (fn) => () => { const X = shelves(); if (fn(X[sid], X) !== false) saveShelves(X); };
    const inF = folder ? '' : HG.folderOf(L, id);
    const name = folder ? `📁 ${L.folders[id]?.name ?? ''}` : `${meta(id)?.icon ?? ''} ${meta(id)?.name ?? id}`;
    const items = [{ sec: name }, { icon: '◀', label: '앞으로 한 칸', act: edit((X) => HG.move(X, key, -1, shown)) }, { icon: '▶', label: '뒤로 한 칸', act: edit((X) => HG.move(X, key, 1, shown)) }];
    if (folder) items.push(
        { icon: '✏️', label: '폴더 이름 바꾸기', act: () => askName('폴더 이름', L.folders[id]?.name ?? '', (t) => edit((X) => HG.rename(X, id, t))()) },
        { icon: '🗂', label: '폴더 풀기', sub: '안의 앱은 홈으로 나와요', act: edit((X) => HG.dissolve(X, id)) });
    else {
        if (inF) items.push({ icon: '📤', label: '폴더에서 꺼내기', act: edit((X) => HG.takeOut(X, id)) });
        const others = Object.entries(L.folders).filter(([fid]) => fid !== inF);
        items.push({ sec: '폴더에 넣기' },
            ...others.map(([fid, f]) => ({ icon: '📁', label: f.name, act: edit((X) => HG.putIn(X, id, fid)) })),
            { icon: '➕', label: '새 폴더 만들기', act: () => askName('새 폴더 이름', '새 폴더', (t) => edit((X, A) => { HG.newFolder(X, id, t, HG.freeFolderId(A)); })()) });
    }
    items.push({ sec: '다른 탭으로 옮기기' }, ...SHELVES.filter((sh) => sh.id !== sid).map((sh) => ({ icon: sh.icon, label: sh.name, act: edit((X, A) => HG.toShelf(A, key, sh.id)) })));
    openMenu(items);
}
// a name, typed in the menu box
function askName(title, value, done) {
    const box = $('.mb4-menu-box');
    box.innerHTML = `<div class="mb4-menu-sec">${esc(title)}</div><div class="mb4-menu-ask"><input class="mb4-input" maxlength="20" value="${esc(value)}"><button class="mb4-btn sm" data-ok>확인</button></div>`;
    const input = box.querySelector('input'), ok = () => { const t = input.value.trim(); closeMenu(); if (t) done(t); };
    box.querySelector('[data-ok]').addEventListener('click', ok);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
    $('.mb4-menu').classList.add('on');
    setTimeout(() => { input.focus(); input.select(); }, 30);
}
// Every [data-app] checkbox switches that app on or off.
function wireSwitches(box) {
    box.querySelectorAll('input[data-app]').forEach((b) => b.addEventListener('change', async () => {
        b.disabled = true;
        const why = await R.setApp(b.dataset.app, b.checked);
        if (why) toast(why.startsWith('key-taken') ? '다른 앱이 이미 같은 것을 읽고 있어서 켜지 못했어요.' : '켜지 못했어요. 새로 고친 뒤 다시 해 보세요.', 'warning');
        draw(true);
    }));
}

// ── catching up: carry on from an earlier Meatball, and read replies that were never read ──
const FILL = { on: false, done: 0, total: 0, calls: 0, ctl: null };
const OLD_KEYS = [['meatball_status3', '상태창 3'], ['meatlite', '미트볼폰'], ['statussim', '상태창']];
function catchUp() {
    const E = R.engine, st = store(false), md = ctx().chatMetadata ?? {};
    const old = st?.adopted ? [] : OLD_KEYS.filter(([k]) => md[k] && typeof md[k] === 'object').map(([, n]) => n);
    const left = E.unreadCount();
    let html = '';
    if (old.length) html += `<div class="mb4-card mb4-catch"><b>📦 옛 미트볼 기록이 있어요</b><small>${old.join(' · ')}의 기록을 그대로 이어받아요. AI를 부르지 않고, 옛 기록은 건드리지 않아요.</small><div class="mb4-btnrow"><button class="mb4-btn" data-catch="adopt">이어 가기</button><button class="mb4-btn ghost" data-catch="skip">새로 시작</button></div></div>`;
    if (FILL.on) html += `<div class="mb4-card mb4-catch"><b>📖 옛 답을 읽는 중… ${FILL.done} / ${FILL.total}</b>${kit.bar(FILL.total ? FILL.done / FILL.total * 100 : 0)}<small>AI ${FILL.calls}번 불렀어요. 닫아도 계속 읽어요.</small><div class="mb4-btnrow"><button class="mb4-btn ghost" data-catch="stop">멈추기</button></div></div>`;
    else if (left > Math.max(1, Number(cfg().every) || 1)) html += `<div class="mb4-card mb4-catch"><b>📖 아직 안 읽은 답 ${left}개</b><small>한 번에 읽으면 처음부터 지금까지의 상태가 채워져요. AI를 약 ${Math.ceil(left / 3)}번 불러요 (답 3개씩 묶어 읽기).</small><div class="mb4-btnrow"><button class="mb4-btn" data-catch="fill">한 번에 읽기</button></div></div>`;
    return html;
}
async function onCatch(what) {
    const E = R.engine;
    if (what === 'skip') { store(true).adopted = true; saveChat(); draw(true); }
    else if (what === 'stop') { if (FILL.ctl) FILL.ctl.stop = true; }
    else if (what === 'adopt') {
        const M = await import('../st/migrate.js');
        const got = M.collect(ctx().chatMetadata, ctx().chat ?? [], names().user);
        const n = E.adopt(got.records, got.apps);
        store(true).adopted = true; saveChat();
        toast(n ? `답 ${n}개의 기록을 이어받았어요.` : '이어받을 기록이 없었어요. 「한 번에 읽기」로 채울 수 있어요.');
        R.redrawFrame(); draw(true);
    } else if (what === 'fill' && !FILL.on) {
        Object.assign(FILL, { on: true, done: 0, total: E.unreadCount(), calls: 0, ctl: {} });
        draw(true);
        let r = null;
        try { r = await E.fill({ batch: 3, ctl: FILL.ctl, gap: 1500, onStep: (p) => { Object.assign(FILL, p); if (root.classList.contains('mb4-open') && view === 'home') draw(true); } }); }
        catch (e) { console.warn('[meatball] fill', e); }
        finally { FILL.on = false; }   // a failure never leaves 「읽는 중…」 up for good
        toast(r ? `답 ${r.done}개를 읽었어요 (AI ${r.calls}번).` : '읽다가 멈췄어요. 다시 눌러 주세요.', r ? 'info' : 'warning');
        R.redrawFrame(); draw(true);
    }
}

// ── market ──
// 🐱 미트볼 콘팩: not an app (nothing is read, nothing is sent) — the mascot's faces on 「나」 and, in 「미트볼 순간」,
// the 미트볼콘 reaction stickers. Without it: a plain cat drawn in one line, and no stickers.
export const PACK = { id: 'conpack', icon: '🐱', name: '미트볼 콘팩', color: '#f2a65a', cost: 'zero', desc: '「나」 자리에 미트볼 얼굴(표정이 바뀌어요)이 나오고, 「미트볼 순간」에 미트볼콘 반응 스티커가 생겨요. 지우면 고양이 선 그림만 남고 스티커는 안 나와요.' };
export function setConpack(on) {
    cfg().conpack = !!on; saveCfg();
    try { document.dispatchEvent(new CustomEvent('mb4:conpack', { detail: { on: !!on } })); } catch (e) { /* no page */ }
    R?.redrawFrame?.();
    toast(on ? '🐱 미트볼 콘팩을 받았어요.' : '미트볼 콘팩을 지웠어요.');
}
const packItem = () => { const on = cfg().conpack === true; return `<div class="mb4-item${on ? ' on' : ''}">${icon(PACK)}<div class="mb4-item-t"><b>${PACK.icon} ${esc(PACK.name)}</b>${badge('zero')}<small>${esc(PACK.desc)}</small></div><button class="mb4-get${on ? ' on' : ''}" data-pack data-on="${on ? 0 : 1}">${on ? '지우기' : '받기'}</button></div>`; };
// ── 가방: everything carried, as a grid (the panel shows only the newest few) ──
function drawBag(body) {
    const E = R.engine, on = hasChat() && E.reg.has('bag');
    const ctxB = {
        hasChat: hasChat(), on,
        state: () => (on ? E.state('bag') ?? E.reg.get('bag').start?.(E.envOf('bag')) : null),
        fix: (k, v) => { const ok = E.fix(k, v); if (!ok) toast(E.lastReply() < 0 ? 'AI 답이 하나는 있어야 넣고 뺄 수 있어요.' : '그 값은 넣을 수 없어요.', 'warning'); else { clearTimeout(fixDraw); fixDraw = setTimeout(() => draw(true), 0); } return ok; },
        toast, redraw: () => draw(true),
    };
    bagMod.draw(body, ctxB);
}
// ── 🎮 미트볼 순간's settings (moment/index.js draws them; only when it was got from 🛍 앱스토어) ──
// 4.27.2: they live in ⚙️ 설정 → 🎮 순간 (an old «moment» link lands there)
function drawMoment() { go('set:moment'); }
// 🎮 순간 tab: on/off at the top (what 🛍 앱스토어 used to do), then its own settings
function momentCard() {
    const B = bundle.MOMENT, sep = bundle.separate(), on = !sep && bundle.wanted();
    return `${kit.card(`${B.icon} ${esc(B.name)}`, `<label class="mb4-sw"><span><b>미트볼 순간 쓰기</b><small>${esc(B.desc)}</small></span><input type="checkbox" data-moment ${on ? 'checked' : ''} ${sep ? 'disabled' : ''}><i></i></label>
        ${sep ? kit.hint('따로 깐 「미트볼 순간」 확장이 있어서 그쪽이 돌고 있어요. 실리태번 확장 관리에서 그 확장을 지우고 새로 고치면 여기서 켤 수 있어요(설정은 그대로예요).') : on ? '' : kit.hint('끄면 AI에 아무것도 보내지 않아요. 켜면 아래에 설정이 나와요.')}`)}
        ${on ? '<div data-momentset></div>' : ''}`;
}
function wireMoment(body) {
    body.querySelector('[data-moment]')?.addEventListener('change', async (e) => {
        const b = e.currentTarget, on = b.checked;
        b.disabled = true;
        const why = await bundle.setMoment(on);
        if (why === 'separate') toast('따로 깐 「미트볼 순간」 확장이 있어요. 확장 관리에서 지운 뒤 새로 고쳐 주세요.', 'warning');
        else if (why) toast('미트볼 순간을 켜지 못했어요. 새로 고친 뒤 다시 해 보세요.', 'warning');
        else toast(on ? '🎮 미트볼 순간을 켰어요. 아래에서 무엇이 뜰지 고를 수 있어요.' : '미트볼 순간을 껐어요. AI에 아무것도 보내지 않아요.');
        draw(true);
    });
    const box = body.querySelector('[data-momentset]');
    if (box) bundle.drawSettings(box, kit).catch((e) => { console.warn('[meatball] moment settings', e); box.innerHTML = kit.empty('⚠', '지금은 열 수 없어요'); });
}
// ── 4.27 🙂 얼굴 (src/ui/pfaces.js): an emoji or a small picture per person on this card. No recording app needed. ──
let faceOpen = '';
function faceNames() {
    const E = R.engine, more = [];
    try { const n = names(); if (n.char) more.push(n.char); if (n.user) more.push(n.user); } catch (e) { /* no chat */ }
    try { more.push(...(E?.roster?.() ?? [])); } catch (e) { /* no roster */ }
    try { more.push(...(E?.reg?.has('scene') ? E.state('scene')?.with ?? [] : [])); } catch (e) { /* no scene */ }
    try { if (E?.reg?.has('people')) more.push(...Object.values(E.state('people')?.list ?? {}).filter((p) => p && !p.gone).map((p) => p.name)); } catch (e) { /* no people */ }
    return PF.names(more);
}
function drawFaces(body) {
    const want = PF.takeFocus();
    if (want) faceOpen = want;
    const list = faceNames();
    if (faceOpen && !list.includes(faceOpen)) list.unshift(faceOpen);
    const big = (n) => { const p = PF.get(n); return p?.img ? `<img src="${esc(p.img)}" alt="" width="36" height="36">` : esc(p?.e || kit.face(n)); };
    const row = (n) => {
        const p = PF.get(n), open = n === faceOpen;
        return `<details class="mb4-card mb4-fc" data-pf="${esc(n)}" ${open ? 'open' : ''}><summary><span class="mb4-fc-face">${big(n)}</span><b>${esc(n)}</b><small>${p?.img ? '그림' : p?.e ? '이모지' : '아직 안 정함'}</small></summary>
            <div class="mb4-chips">${kit.FACE_PICKS.map((e) => `<button class="mb4-opt${p?.e === e ? ' on' : ''}" data-pfe="${esc(e)}" aria-label="${esc(e)}">${e}</button>`).join('')}</div>
            <div class="mb4-btnrow"><input class="mb4-input mb4-short" data-pfin maxlength="8" placeholder="다른 이모지" aria-label="${esc(n)} 이모지 직접 넣기"><button class="mb4-btn ghost sm" data-pfset>넣기</button></div>
            <div class="mb4-btnrow"><label class="mb4-btn ghost sm">${li('upload', 12)} 그림 올리기<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-pfup hidden></label>${p?.img ? '<button class="mb4-btn ghost sm" data-pfnoimg>그림 지우기</button>' : ''}${p?.e ? '<button class="mb4-btn ghost sm" data-pfnoe>이모지 지우기</button>' : ''}</div>
        </details>`;
    };
    body.innerHTML = `<p class="mb4-lead">사람마다 얼굴을 정해요. 인물 기록 앱을 안 켜도 되고, AI를 부르지 않아요. 이 카드에서만 써요.</p>
        <div class="mb4-btnrow"><input class="mb4-input" data-pfnew maxlength="40" placeholder="이름 더하기" aria-label="얼굴을 정할 이름"><button class="mb4-btn sm" data-pfadd>더하기</button></div>
        ${list.length ? list.map(row).join('') : kit.empty('🙂', '아직 아무도 없어요', '위에 이름을 넣어 주세요')}
        ${kit.hint('그림은 작게(96px) 줄여서 설정에 넣어요. 그림이 있으면 그림이, 없으면 이모지가 나와요. 🎮 미트볼 순간에서는 표정 그림이 없는 사람에게 이걸 보여 줘요.')}`;
    const nameOf = (el) => el.closest('[data-pf]')?.dataset.pf ?? '';
    const done = (ok, bad = '넣을 수 없어요.') => { if (!ok) toast(bad, 'warning'); draw(true); try { R.redrawFrame?.(); } catch (e) { /* the panel redraws later */ } };
    body.querySelectorAll('[data-pf]').forEach((d) => d.addEventListener('toggle', () => { if (d.open) faceOpen = d.dataset.pf; else if (faceOpen === d.dataset.pf) faceOpen = ''; }));
    body.querySelectorAll('[data-pfe]').forEach((b) => b.addEventListener('click', () => { const n = nameOf(b); faceOpen = n; done(PF.set(n, { e: b.dataset.pfe })); }));
    body.querySelectorAll('[data-pfset]').forEach((b) => b.addEventListener('click', () => { const n = nameOf(b), t = String(b.closest('.mb4-btnrow').querySelector('[data-pfin]')?.value ?? '').trim(); faceOpen = n; if (!t) { toast('이모지를 넣어 주세요.'); return; } done(PF.set(n, { e: t }), '글자 말고 이모지를 넣어 주세요.'); }));
    body.querySelectorAll('[data-pfnoimg]').forEach((b) => b.addEventListener('click', () => { faceOpen = nameOf(b); done(PF.set(faceOpen, { img: '' })); }));
    body.querySelectorAll('[data-pfnoe]').forEach((b) => b.addEventListener('click', () => { faceOpen = nameOf(b); done(PF.set(faceOpen, { e: '' })); }));
    body.querySelectorAll('[data-pfup]').forEach((inp) => inp.addEventListener('change', async () => {
        const n = nameOf(inp), f = inp.files?.[0];
        if (!f) return;
        faceOpen = n;
        try { done(PF.set(n, { img: await mascMod.shrink(f, PF.SIZE) }), '그림이 너무 커요. 다른 그림으로 해 주세요.'); }
        catch (e) { toast(e?.message === 'big' ? '8MB보다 작은 그림을 골라 주세요.' : '그림을 읽지 못했어요.', 'warning'); }
    }));
    body.querySelector('[data-pfadd]')?.addEventListener('click', () => { const t = String(body.querySelector('[data-pfnew]')?.value ?? '').trim().slice(0, 40); if (!t) return; faceOpen = t; draw(true); });
}
// ── 🐱 마스코트 (src/ui/mascotwin.js) ──
function drawMascot(body) {
    mascMod.draw(body, { P: panelMod, pack: { on: cfg().conpack === true, set: setConpack }, toast, redraw: () => { R.redrawFrame?.(); draw(true); } });
}
// ── 4.25 🎨 화면 꾸미기: where things sit and how big. No «looks», no list of every entry: a few plain choices, and every
//    app's own window has a 📌 to put it on the corner's icon row. Every change redraws the screen at once.
function drawPset(body) {
    const c = cfg(), P = c.panel, on = panelMod.appsOn(R.engine).map((a) => a.id), DK = panelMod.DK;
    // 4.26 phones have the side panel only (the corner layout is for a PC): no choice, and no corner options, on a narrow screen
    const phone = panelMod.narrow(), corner = !phone && P.layout === 'corner', row = DK.dockApps(on, P), rest = on.filter((a) => !row.includes(a));
    const name = (id) => meta(id)?.name ?? id;
    const seg = (key, list, cur) => `<div class="mb4-seg" role="group">${list.map(([k, t]) => `<button class="${String(cur) === String(k) ? 'on' : ''}" data-${key}="${k}" aria-pressed="${String(cur) === String(k)}">${t}</button>`).join('')}</div>`;
    const chip = (id, i) => `<span class="mb4-dkchip">${appLi(id, 13)}<b>${esc(name(id))}</b><button class="mb4-icobtn" data-mv="${esc(id)}" data-by="-1" aria-label="${esc(name(id))} 앞으로" ${i === 0 ? 'disabled' : ''}>${li('arrow-left', 12)}</button><button class="mb4-icobtn" data-mv="${esc(id)}" data-by="1" aria-label="${esc(name(id))} 뒤로" ${i === row.length - 1 ? 'disabled' : ''}>${li('arrow-right', 12)}</button><button class="mb4-icobtn" data-pin="${esc(id)}" aria-label="${esc(name(id))} 빼기">${li('x', 12)}</button></span>`;
    const gl = DK.glanceRows(on, { ...P, glance: undefined }), glOn = DK.glanceRows(on, P);
    body.innerHTML = `<p class="mb4-lead">화면에 뭘 어떻게 띄울지 골라요. 고르면 바로 바뀌어요.</p>
        <section class="mb4-card"><h5 class="mb4-card-h">${li('layout-grid', 13)} 배치</h5>${phone ? kit.hint('휴대폰에서는 가장자리 패널만 써요. 모서리형은 PC 화면에서만 골라요.') : `${seg('lay', [['panel', '가장자리 패널'], ['corner', '모서리형']], corner ? 'corner' : 'panel')}
            ${kit.hint(corner ? '모서리형: 한쪽 위에 아이콘 줄(누르면 그 아래 같은 자리 · 같은 크기로 창이 떠요), 다른 쪽 위에 한눈에 보는 수치. 아래 두 모서리는 비워 둬요.' : '가장자리 패널: 화면 끝에 붙는 패널이에요. 카드 머리의 아이콘을 누르면 그 창이 열려요.')}`}</section>
        ${corner ? `<section class="mb4-card" data-dockset><h5 class="mb4-card-h">${li('circle-dot', 13)} 아이콘 줄 (하는 곳)</h5>
            <div class="mb4-dkchips">${row.map(chip).join('') || '<small>비어 있어요</small>'}</div>
            ${rest.length ? `<label class="mb4-label">더 띄우기</label><div class="mb4-chips">${rest.map((id) => `<button class="mb4-btn ghost sm" data-pin="${esc(id)}" ${row.length >= DK.DOCK_MAX ? 'disabled' : ''}>${appLi(id, 12)} ${esc(name(id))}</button>`).join('')}</div>` : ''}
            ${kit.hint(`켠 앱만 나와요. 최대 ${DK.DOCK_MAX}개. 앱 창 위의 📌로도 넣고 뺄 수 있어요.`)}</section>
        <section class="mb4-card"><h5 class="mb4-card-h">${li('eye', 13)} 한눈에 (보는 곳)</h5>
            <div class="mb4-chips">${gl.map((id) => `<button class="mb4-btn ${glOn.includes(id) ? '' : 'ghost '}sm" data-gl="${id}" aria-pressed="${glOn.includes(id)}">${esc(DK.GLANCE.find((g) => g[0] === id)[1])}</button>`).join('') || '<small>켠 앱 중에 보여 줄 수치가 없어요</small>'}</div>
            ${kit.hint('누르지 않아도 보이는 줄이에요. 바뀌면 빨간 숫자가 붙어요.')}
            <label class="mb4-label">자리</label>${seg('flip', [['0', '아이콘 왼쪽 · 수치 오른쪽'], ['1', '반대로']], P.flip ? '1' : '0')}
            <label class="mb4-label">창 크기</label>${seg('wsize', [['m', '보통'], ['l', '크게']], P.win === 'l' ? 'l' : 'm')}</section>` : `
        <section class="mb4-card"><h5 class="mb4-card-h">${li('panel-right', 13)} 패널</h5>
            <label class="mb4-label">접힌 줄</label>${seg('railk', [['lab', '아이콘 + 이름'], ['icon', '아이콘만']], P.rail === 'icon' ? 'icon' : 'lab')}
            <label class="mb4-label">간격</label>${seg('dense', [['0', '보통'], ['1', '촘촘하게']], P.dense === true ? '1' : '0')}
            <label class="mb4-label">빈 카드</label>${seg('quiet', [['line', '한 줄로'], ['hide', '숨기기']], P.quiet === 'hide' ? 'hide' : 'line')}</section>`}
        <section class="mb4-card"><h5 class="mb4-card-h">${li('palette', 13)} 테마</h5>${seg('theme', THEMES, THEMES.some(([k]) => k === P.theme) ? P.theme : 'clean')}
            ${kit.hint('깔끔: 지금 모양 · 사탕: 비치는 유리 · 게임형: 픽셀 테두리와 쨍한 색 · 미니멀: 테두리 없이 정보는 적게. 색은 실리태번 테마를 따라가요.')}</section>
        <section class="mb4-card"><h5 class="mb4-card-h">${li('type', 13)} 글자 크기</h5>${seg('fs', DK.FS, DK.fsOf(P))}
            ${kit.hint('미트볼의 패널 · 창 · 카드 글자가 모두 함께 바뀌어요.')}</section>
        <button class="mb4-btn ghost wide" data-preset-reset>처음 모양으로 되돌리기</button>`;
    const done = (np) => { if (np) c.panel = np; saveCfg(); paint(); R.redrawFrame?.(); try { panelMod.draw(R.engine); } catch (e) { /* the next draw */ } document.dispatchEvent(new CustomEvent('mb4:settings')); draw(true); };
    const P0 = () => cfg().panel;
    body.querySelectorAll('[data-lay]').forEach((b) => b.addEventListener('click', () => done({ ...P0(), layout: b.dataset.lay })));
    body.querySelectorAll('[data-pin]').forEach((b) => b.addEventListener('click', () => done(DK.toggleDock(P0(), b.dataset.pin, on))));
    body.querySelectorAll('[data-mv]').forEach((b) => b.addEventListener('click', () => done(DK.moveDock(P0(), b.dataset.mv, +b.dataset.by, on))));
    body.querySelectorAll('[data-gl]').forEach((b) => b.addEventListener('click', () => done(DK.toggleGlance(P0(), b.dataset.gl, on))));
    body.querySelectorAll('[data-flip]').forEach((b) => b.addEventListener('click', () => done({ ...P0(), flip: b.dataset.flip === '1' })));
    body.querySelectorAll('[data-wsize]').forEach((b) => b.addEventListener('click', () => done({ ...P0(), win: b.dataset.wsize })));
    body.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => { const np = { ...P0() }; if (b.dataset.theme === 'clean') delete np.theme; else np.theme = b.dataset.theme; done(np); }));
    body.querySelectorAll('[data-fs]').forEach((b) => b.addEventListener('click', () => done({ ...P0(), fs: +b.dataset.fs })));
    body.querySelectorAll('[data-quiet]').forEach((b) => b.addEventListener('click', () => done({ ...P0(), quiet: b.dataset.quiet })));
    body.querySelectorAll('[data-railk]').forEach((b) => b.addEventListener('click', () => { const np = { ...P0() }; if (b.dataset.railk === 'icon') np.rail = 'icon'; else delete np.rail; done(np); }));
    body.querySelectorAll('[data-dense]').forEach((b) => b.addEventListener('click', () => done({ ...P0(), dense: b.dataset.dense === '1' })));
    body.querySelector('[data-preset-reset]').addEventListener('click', () => { const np = { ...P0() }; for (const k of ['order', 'hide', 'full', 'at', 'quiet', 'look', 'dense', 'rail', 'dock', 'glance', 'flip', 'win', 'fs', 'theme']) delete np[k]; np.sec = Object.fromEntries(Object.entries(np.sec ?? {}).filter(([k]) => !k.startsWith('g:') && !k.startsWith('a:'))); done(np); });
}
// ── 📋 오늘 현황 (worked out from the records already kept; no model call) ──
function drawToday(body) {
    body.innerHTML = '<div class="mb4-today"></div>';
    const box = body.firstElementChild;
    Promise.all([import('./report.js'), import('./panel.js')]).then(([M, Pn]) => { if (view === 'today' && box.isConnected) box.innerHTML = M.html(R.engine, (S) => Pn.gather(S, R.engine)); }).catch((e) => { console.warn('[meatball] report', e); box.innerHTML = kit.empty('⚠', '지금은 셈할 수 없어요'); });
}
function drawMarket(body) {
    // 4.28: an app with `ext` lives in its own extension. Not downloaded: 「내려받기」 (SillyTavern installs it; it starts after
    // a reload). Downloaded: switched on and off like any other app, and 🗑 takes the extension away again.
    const item = (a, on, ext) => {
        const far = !ext && a.ext && !R.installed?.(a.id), got = !ext && a.ext && R.fetched?.(a.ext) && !R.installed?.(a.id);
        const btn = got ? '<button class="mb4-get on" data-reload>새로 고침</button>'
            : far ? `<button class="mb4-get" data-fetch="${esc(a.ext)}">내려받기</button>`
            : `<button class="mb4-get${on ? ' on' : ''}" data-app="${a.id}" data-on="${on ? 0 : 1}">${on ? '끄기' : '켜기'}</button>`;
        const drop = !ext && a.ext && R.installed?.(a.id) ? `<button class="mb4-x" data-drop="${esc(a.ext)}" title="실리태번에서 지우기" aria-label="${esc(a.name)} 지우기">🗑</button>` : '';
        return `<div class="mb4-item${on ? ' on' : ''}">${icon(a)}
        <div class="mb4-item-t"><b>${esc(a.name ?? a.id)}</b>${badge(a.cost)}${ext ? '<span class="mb4-badge">따로 깐 앱</span>' : a.ext && !R.installed?.(a.id) ? '<span class="mb4-badge">내려받는 앱</span>' : ''}<small>${esc(a.desc ?? '')}${got ? ' · 받았어요. 새로 고치면 켜져요.' : ''}</small></div>${btn}${drop}</div>`;
    };
    const ext = R.externals(), nOn = R.active().length, keys = R.engine.reg.keys().length;
    const miss = (R.missing?.() ?? []), missFolders = [...new Set(miss.map((a) => a.ext))];
    body.innerHTML = `<div class="mb4-market-h"><b>켠 앱 ${nOn}개</b><span>${keys ? '답마다 AI 읽기 1번' : 'AI 추가 호출 없음'}</span></div>
        <p class="mb4-lead">켠 앱만 홈에 생기고 일해요. 끄면 패널에서 사라지고 AI에 아무것도 보내지 않아요. 적어 둔 내용은 남아 있어서, 다시 켜면 이어져요.<br>「내려받는 앱」은 미트볼에 들어 있지 않아요. 내려받아야 컴퓨터에 깔려요.</p>
        ${miss.length ? `<div class="mb4-card mb4-catch"><b>📦 켜 두었는데 아직 안 받은 앱 ${miss.length}개</b><small>${miss.map((a) => `${a.icon} ${esc(a.name)}`).join(' · ')}</small><small>4.28부터 따로 내려받는 앱이 됐어요. 적어 둔 내용은 그대로예요.</small><div class="mb4-btnrow"><button class="mb4-btn" data-fetch-all="${esc(missFolders.join(','))}">한 번에 내려받기</button></div></div>` : ''}
        <div class="mb4-legend">${badge('zero')}AI를 더 안 불러요 ${badge('low')}답마다 조금 써요 ${badge('tap')}</div>
        <h5 class="mb4-sec">🎁 꾸미기 팩 <small>AI와 상관없어요</small></h5><div class="mb4-list">${packItem()}</div>
        ${SHELVES.map((g) => `<h5 class="mb4-sec">${g.icon} ${g.name} <small>${g.hint}</small></h5><div class="mb4-list">${g.entries.flatMap((e) => e.apps).map((id) => item(meta(id), R.isOn(id), false)).join('')}</div>`).join('')}
        <h5 class="mb4-sec">🧩 따로 깐 앱</h5>
        ${ext.length ? `<div class="mb4-list">${ext.map((a) => item(a, R.isOn(a.id), true)).join('')}</div>` : kit.hint('아직 없어요. 따로 만든 앱을 실리태번 확장으로 설치하면 여기 나타나요.')}
        <button class="mb4-btn ghost wide" data-go="ask">처음 질문으로 한 번에 고르기</button>`;
    body.querySelector('[data-pack]')?.addEventListener('click', (e) => { setConpack(e.currentTarget.dataset.on === '1'); draw(true); });
    body.querySelectorAll('[data-app]').forEach((b) => b.addEventListener('click', async () => {
        b.disabled = true;
        const why = await R.setApp(b.dataset.app, b.dataset.on === '1');
        if (why) toast(why.startsWith('key-taken') ? '다른 앱이 이미 같은 것을 읽고 있어서 켜지 못했어요.' : why === 'not-installed' ? '먼저 내려받아야 해요.' : '앱을 켜지 못했어요. 새로 고친 뒤 다시 해 보세요.', 'warning');
        else toast(b.dataset.on === '1' ? `${meta(b.dataset.app)?.icon ?? ''} ${meta(b.dataset.app)?.name ?? ''}${iga(meta(b.dataset.app)?.name ?? '')} 켜졌어요. 홈에 생겼어요.` : '껐어요. 홈에서 사라졌어요.');
        draw(true);
    }));
    const fetchAll = async (folders, b) => {
        if (b) b.disabled = true;
        let ok = 0;
        for (const f of folders) if (await R.fetchApp(f)) ok++;
        if (ok) toast(`${ok}개 받았어요. 새로 고치면 켜져요.`);
        else toast('내려받지 못했어요. 인터넷 연결을 확인하고 다시 해 보세요.', 'warning');
        draw(true);
    };
    body.querySelectorAll('[data-fetch]').forEach((b) => b.addEventListener('click', () => fetchAll([b.dataset.fetch], b)));
    body.querySelector('[data-fetch-all]')?.addEventListener('click', (e) => fetchAll(e.currentTarget.dataset.fetchAll.split(',').filter(Boolean), e.currentTarget));
    body.querySelectorAll('[data-reload]').forEach((b) => b.addEventListener('click', () => location.reload()));
    body.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', async () => {
        const names = BUILTIN.filter((a) => a.ext === b.dataset.drop).map((a) => a.name).join(' · ');
        if (!confirm(`「${names}」을(를) 실리태번에서 지울까요? 페이지가 새로 고쳐져요. 적어 둔 내용은 채팅에 남아요.`)) return;
        b.disabled = true;
        if (!(await R.dropApp(b.dataset.drop))) { toast('지우지 못했어요. 실리태번 확장 관리에서 지워 주세요.', 'warning'); b.disabled = false; }
    }));
}

// ── one app ──
function drawApp(body) { const id = view.slice(4); if (!meta(id)) { go('home'); return; } body.innerHTML = '<div class="mb4-page"></div>'; appTab(body.firstElementChild, id); }
function mountApp(body, id) {
    const def = R.engine.reg.get(id), E = R.engine;
    if (!def) { body.innerHTML = ''; return; }
    if (!hasChat()) { body.innerHTML = kit.empty(def.icon ?? '📦', '채팅을 열면 쓸 수 있어요'); return; }
    if (!def.render) { body.innerHTML = kit.empty(def.icon ?? '📦', '이 앱은 화면 없이 뒤에서 일해요'); return; }
    store(true);
    const env = E.envOf(id);
    const api = {
        env, store: env.store, cfg: env.cfg, kit,
        state: () => E.state(id),
        // is the chat this screen was drawn for still the one open? (a tap call may come back after the chat was switched)
        same: () => { try { return hasChat() && store(false)?.apps?.[id] === env.store; } catch (e) { return false; } },
        save: () => { saveChat(); saveCfg(); E.touch(); E.refresh(); R.redrawFrame(); },
        fix: (k, v, at) => { const ok = E.fix(k, v, at); if (!ok) toast(E.lastReply() < 0 ? 'AI 답이 하나는 있어야 고칠 수 있어요.' : '그 값은 넣을 수 없어요.', 'warning'); else { clearTimeout(fixDraw); fixDraw = setTimeout(() => draw(true), 0); } return ok; },
        redraw: () => draw(true), toast, close,
        // the phone's ⋯ menu: [{ icon, label, sub?, act, disabled?, cur? } | { sec: '제목' }] (only while this app is shown)
        menu: (items) => { menuItems = Array.isArray(items) ? items : []; $('[data-more]').hidden = !(menuItems.length || pageParts.length); },
        // ‹ goes here first; return true when it stepped back inside the app
        onBack: (fn) => { backHook = typeof fn === 'function' ? fn : null; },
        title: (t) => { pageTitle = String(t ?? ''); $('.mb4-title').textContent = pageTitle || $('.mb4-title').textContent; },
        go: (v) => go(v), isOn: (other) => R.isOn(other), here: () => view,
        // a model call the person asked for by tapping (one call; '' when paused or failed)
        ask: (prompt, max) => E.ask(prompt, max),
        // 📘 what a setting book can be built from: list(saved) for the picking screen, read(saved) -> { text, chars } (whole, never cut)
        sources: { list: async (saved) => (await E.host?.sourceList?.(saved)) ?? [], read: async (saved) => (await E.host?.sources?.(saved)) ?? { text: '', chars: 0 } },
        // the application's lorebook text the recent chat brings in ('' when none); for an app's own prompt
        lore: async (budget) => (await E.host?.lore?.(budget)) ?? '',
        // what Meatball currently knows, as the English lines it would send (for an app's own prompt)
        facts: () => { const n = E.note(); return [n.state, n.now].filter(Boolean).join('\n'); },
        // put words into the chat's input box (never sends them)
        // make a new version of the last reply (as the reroll arrow would); false when there is none to press
        regen: () => { const b = document.querySelector('#chat .last_mes .swipe_right'); if (b) { b.click(); return true; } try { ctx().executeSlashCommandsWithOptions?.('/regenerate'); return true; } catch (e) { return false; } },
        // a one-shot direction for the next reply, through 🎬 지시 (its «다음 답 한 번»): true when it was set. 지시 is off -> false. No model call.
        direct: (text) => { if (!E.reg.has('director')) return false; const d = (store(true).apps.director ??= {}); d.once = String(text ?? '').slice(0, 1200); saveChat(); E.touch(); E.refresh(); R.redrawFrame(); return true; },
        say: (text) => { const box = document.getElementById('send_textarea'); if (!box) return false; box.value = box.value ? `${box.value} ${text}` : text; box.dispatchEvent(new Event('input', { bubbles: true })); box.focus(); return true; },
        core: { log: () => E.log(), chips: (e) => E.chips(e), reread: (i) => E.reread(i), unfix: (i, k, v) => E.unfix(i, k, v), settle: (i, k, v, yes) => E.settle(i, k, v, yes), chat: () => E.host.chat(),
            // a read-only summary for self-check and reports (no secrets: the reader's prompt is not included)
            status: () => ({ ...E.stats, lastPrompt: undefined, lastAnswer: undefined, promptChars: E.stats.lastPrompt?.length ?? 0, apps: E.reg.list().map((a) => a.id), keys: E.reg.keys().map((k) => k.id), paused: E.paused(), unread: E.unreadCount(), version: VERSION, gen: '',
                // note lines another app held back or changed on the way out (shown in the self-check)
                share: !!cfg().share,
                // how much other extensions put into the prompt (characters) — a big number usually means a memory extension
                otherNote: (() => { try { return Object.entries(ctx().extensionPrompts ?? {}).filter(([k]) => !/^meatball/i.test(k)).reduce((n, [, v]) => n + String(v?.value ?? '').length, 0); } catch (e) { return 0; } })(),
                // how long the note to the main model is now, and which apps make it long: [[app, chars], …] biggest first
                ...(() => { try { const n = E.note(); return { noteChars: (n.state + n.now).length, noteBy: Object.entries(n.by ?? {}).map(([a, x]) => [a, [...x.state, ...x.now].join('').length]).sort((p, q) => q[1] - p[1]) }; } catch (e) { return { noteChars: 0, noteBy: [] }; } })(),
                screened: (() => { try { return (E.note().screened ?? []).map((x) => ({ app: x.app, by: x.by, held: !x.to, line: x.to ?? '' })); } catch (e) { return []; } })() }),
            ownerOf: (k) => E.reg.ownerOf(k)?.id ?? '' },
        ...(id === 'helper' ? { helper: {
            appsOn: () => E.reg.list().filter((a) => a.id !== 'helper').map((a) => ({ id: a.id, name: meta(a.id)?.name ?? a.name ?? a.id, icon: meta(a.id)?.icon ?? a.icon ?? '', desc: meta(a.id)?.desc ?? a.desc ?? '' })),
            keys: () => E.reg.keys().map((k) => ({ id: k.id, line: k.line, app: k.app })),
            chip: (k, v) => { const a = E.reg.ownerOf(k); try { return a?.chip ? String(a.chip({ k, v, q: '' }, E.envOf(a.id)) ?? '') : ''; } catch (e) { return ''; } },
            fix: (k, v) => E.fix(k, v),
            storeOf: (other) => (E.reg.has(other) ? E.envOf(other).store : null),
            cardOf: (other) => (E.reg.has(other) ? E.envOf(other).card : null),
        } } : {}),
    };
    body.innerHTML = `<div class="mb4-app mb4-app-${esc(id)}"></div>`;
    try { def.render(body.firstElementChild, api); }
    catch (e) { console.warn(`[meatball] ${id} render`, e); body.innerHTML = kit.empty('⚠', `${def.name ?? id} 앱에서 오류가 났어요`, '앱을 업데이트하거나 🛍 앱스토어에서 지워 주세요'); }
}

// ── one shelf entry: a single app, or several apps as inner tabs with a «한눈에» front page ──
const FEEL_KO = { attraction: '끌림', desire: '욕망', lingering: '미련', 'love-hate': '애증', 'forbidden pull': '금지된 끌림', resentment: '원망', bond: '정' };
const COST_WORD = { zero: '켜도 AI를 더 부르지 않아요.', tap: '켜 두기만 하면 0이에요. 단추를 누를 때만 AI를 한 번 불러요.', low: '켜면 답을 읽을 때 물어보는 항목이 조금 늘어요. 따로 더 부르지는 않아요.' };
let bondsMod = null;
const EDITING = new Set();   // apps whose 「✏️ 고치기」 is pressed (until the phone is reloaded)
function drawPage(body) {
    const [, eid, tabRaw] = view.split(':'), e0 = entryOf(eid);
    if (!e0) { go('home'); return; }
    // only the apps that were got from 🛍 앱스토어 exist on the phone: the rest of the entry is not shown at all
    const e = { ...e0, apps: e0.apps.filter((id) => R.isOn(id)) };
    if (!e.apps.length) { body.innerHTML = `${kit.empty(e0.icon ?? meta(e0.apps[0])?.icon ?? '📦', '아직 받은 앱이 없어요', '🛍 앱스토어에서 받으면 여기 생겨요')}<button class="mb4-btn wide" data-go="market">🛍 앱스토어 열기</button>`; return; }
    const multi = e.apps.length > 1;
    const tab = multi ? (e.apps.includes(tabRaw) ? tabRaw : e.front ? 'all' : e.apps[0]) : e.apps[0];
    // a page of several apps that is not a «한눈에» page: no tab row — the first app fills the page, the rest are in ⋯
    if (multi && !e.front) {
        pageParts = e.apps.filter((id) => id !== e.apps[0] || tab !== e.apps[0]).map((id) => ({ icon: meta(id)?.icon ?? '', label: meta(id)?.name ?? id, off: !R.isOn(id), cur: id === tab, act: () => go(`page:${e.id}${id === e.apps[0] ? '' : `:${id}`}`) }));
        if (tab !== e.apps[0]) pageTitle = `${meta(tab)?.icon ?? ''} ${meta(tab)?.name ?? tab}`;
        body.innerHTML = '<div class="mb4-page"></div>';
        appTab(body.lastElementChild, tab, true);
        wireSwitches(body);
        return;
    }
    const tabs = multi ? `<div class="mb4-tabs">${[...(e.front ? [['all', '한눈에', '✨']] : []), ...e.apps.map((id) => [id, meta(id)?.tab ?? meta(id)?.name ?? id, appLi(id, 13)])].map(([id, name, ic]) => `<button class="mb4-tab${id === tab ? ' on' : ''}${id !== 'all' && !R.isOn(id) ? ' off' : ''}" data-go="page:${e.id}${id === 'all' ? '' : `:${id}`}">${ic} ${esc(name)}</button>`).join('')}</div>` : '';
    body.innerHTML = `${tabs}<div class="mb4-page"></div>`;
    const box = body.lastElementChild;
    if (tab === 'all') (e.id === 'cast' ? castOverview : overview)(box, e); else appTab(box, tab, multi);
    wireSwitches(body);
}
// ⋯ › this app: 고치기 · AI에게 가리기 · AI에게 가는 글 보기 · 지우기 (the same four for every app)
const noteLines = (id) => { try { const by = R.engine.note().by?.[id]; return { state: by?.state ?? [], now: by?.now ?? [], wait: by?.wait ?? [] }; } catch (e) { return { state: [], now: [], wait: [] }; } };
const appSet = (id) => ((cfg().apps ??= {})[id] ??= {});
function appMenu(id) {
    const E = R.engine, a = meta(id) ?? E.reg.get(id) ?? {}, name = a.name ?? id, editing = EDITING.has(id), muted = !!appSet(id).mute;
    const sends = typeof E.reg.get(id)?.note === 'function', L = noteLines(id), n = L.state.length + L.now.length;
    return [{ sec: `${a.icon ?? ''} ${name}` },
        { icon: editing ? '✔' : '✏️', label: editing ? '다 고쳤어요' : '고치기', sub: '적힌 내용을 직접 고쳐요', act: () => { if (EDITING.has(id)) EDITING.delete(id); else EDITING.add(id); draw(true); if (EDITING.has(id)) setTimeout(() => $('.mb4-body .mb4-edcard')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60); } },
        ...(sends ? [
            { icon: muted ? '👁' : '🙈', label: muted ? 'AI에게 다시 보내기' : 'AI에게 가리기', sub: muted ? '지금은 가려 둬서 AI에게 안 가요' : '기록은 계속하고, AI에게만 안 보내요', act: () => { appSet(id).mute = !muted; saveCfg(); E.touch(); E.refresh(); R.redrawFrame(); toast(muted ? `「${name}」을(를) 다시 AI에게 보내요.` : `「${name}」은(는) 이제 AI에게 안 보내요. 기록은 계속해요.`); draw(true); } },
            { icon: '📄', label: 'AI에게 가는 글 보기', sub: muted ? '가려 둠 · 안 가요' : E.paused() ? '멈춤 중 · 안 가요' : n ? `지금 ${n}줄 가요` : '지금은 보낼 게 없어요', act: () => showNote(id) },
        ] : [{ icon: '🍃', label: 'AI에게 보내는 글이 없는 앱이에요', disabled: true }]),
        { icon: '🗑', label: `「${name}」 끄기`, sub: '🛍 앱스토어에서 다시 켤 수 있어요', act: async () => { await R.setApp(id, false); draw(true); } }];
}
// 📄 exactly what this app adds to the next prompt, as it will be sent
function showNote(id) {
    const E = R.engine, a = meta(id) ?? E.reg.get(id) ?? {}, L = noteLines(id), muted = !!appSet(id).mute;
    const part = (title, list) => (list.length ? `<div class="mb4-menu-sec">${title}</div><pre class="mb4-pre mb4-notepre">${esc(list.map((l) => `- ${l}`).join('\n'))}</pre>` : '');
    const none = muted ? '가려 둬서 AI에게 가지 않아요.' : E.paused() ? '멈춤 중이라 아무것도 가지 않아요.' : !hasChat() ? '채팅을 열면 보여요.' : '지금은 보낼 게 없어요. 보낼 일이 생겼을 때만 보내요.';
    const box = $('.mb4-menu-box');
    box.innerHTML = `<div class="mb4-menu-sec"><b>${a.icon ?? ''} ${esc(a.name ?? id)}</b> — 다음 답에 AI에게 가는 글</div>
        ${L.state.length + L.now.length + L.wait.length && !muted ? part('늘 참고하라고 보내는 줄', L.state) + part('이번 답에만 보내는 줄', L.now) + part('⏳ 차례를 기다리는 줄 (다른 앱이 이번 답에 먼저 말해요 · 다음 답으로 밀림)', L.wait) : `<div class="mb4-menu-sec">${none}</div>`}
        <button class="mb4-menu-it" data-x><i>✕</i><span>닫기</span></button>`;
    box.querySelector('[data-x]').addEventListener('click', () => closeMenu());
    if (lineOn()) { try { swapEmoji(box); } catch (e) { /* the emoji stay */ } }
    $('.mb4-menu').classList.add('on');
}
// 이 / 가 after a Korean word (가 after a vowel or a non-Korean letter)
const iga = (w) => { const c = String(w).trim().slice(-1).charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? '이' : '가'; };
function appTab(box, id, multi) {
    const a = meta(id);
    if (!R.engine.reg.has(id)) {
        box.innerHTML = `<div class="mb4-offcard">${icon(a)}<b>${esc(a?.name ?? id)}</b>${badge(a?.cost)}<p>${esc(a?.desc ?? '')}</p><button class="mb4-btn wide" data-turn>받기</button>${kit.hint(COST_WORD[a?.cost] ?? COST_WORD.low)}</div>`;
        box.querySelector('[data-turn]').addEventListener('click', async (ev) => { ev.target.disabled = true; const why = await R.setApp(id, true); if (why) toast('켜지 못했어요. 새로 고친 뒤 다시 해 보세요.', 'warning'); draw(true); });
        return;
    }
    const editing = EDITING.has(id);
    // nothing sits under an app's screen: 고치기 · AI에게 가리기 · 지우기 are all in ⋯ (top right)
    box.innerHTML = '<div></div>';
    mountApp(box.firstElementChild, id);
    // an app that leans on another one that is off says so, with a way to switch it on
    const miss = (a?.needs ?? []).filter(([nid]) => !R.isOn(nid));
    if (miss.length) {
        box.insertAdjacentHTML('afterbegin', `<div class="mb4-tip mb4-needs">${miss.map(([nid, why]) => `<div><span>⚠ ${meta(nid)?.icon ?? ''} ${esc(meta(nid)?.name ?? nid)}${iga(meta(nid)?.name ?? nid)} 없어요 — ${esc(why)}</span><button class="mb4-btn sm" data-needon="${esc(nid)}">받기</button></div>`).join('')}</div>`);
        box.querySelectorAll('[data-needon]').forEach((b) => b.addEventListener('click', async () => { b.disabled = true; const why = await R.setApp(b.dataset.needon, true); if (why) toast('받지 못했어요. 새로 고친 뒤 다시 해 보세요.', 'warning'); draw(true); }));
    }
    menuItems = [...menuItems, ...appMenu(id)];
    $('[data-more]').hidden = false;
    // one 「✏️ 고치기」 for the whole app: every edit box of this app shows, already open; pressed again, they all go away
    const app = box.firstElementChild;
    app.classList.toggle('mb4-editing', editing);
    if (editing) { app.querySelectorAll('details.mb4-edcard').forEach((d) => { d.open = true; }); if (!app.querySelector('.mb4-edcard')) app.insertAdjacentHTML('beforeend', kit.hint('이 앱은 위 화면에서 바로 고쳐요.')); }
}
const offRow = (off) => (off.length ? `<div class="mb4-offrow"><small>꺼져 있어요 · 누르면 켜요</small>${off.map((id) => `<label class="mb4-offchip"><input type="checkbox" data-app="${id}"><span>${meta(id)?.icon ?? ''} ${esc(meta(id)?.name ?? id)}</span></label>`).join('')}</div>` : '');
// Front page of a several-app entry: what each switched-on part has to show, each a door to its own tab.
function overview(box, e) {
    const E = R.engine, chat = hasChat(), S = chat ? E.states() : {};
    const on = e.apps.filter((id) => E.reg.has(id)), off = e.apps.filter((id) => !E.reg.has(id));
    const cards = !chat ? kit.empty(e.icon, '채팅을 열면 보여요') : on.map((id) => {
        const a = E.reg.get(id); let html = '';
        try { html = a.widget?.(S[id], E.envOf(id)) ?? ''; } catch (x) { html = ''; }
        return `<section class="mb4-card mb4-widget" data-go="page:${e.id}:${id}"><h5 class="mb4-card-h">${appLi(id, 14)} ${esc(meta(id)?.name ?? id)}<span class="mb4-chev">›</span></h5>${html || kit.hint('아직 적힌 게 없어요.')}</section>`;
    }).join('');
    const line = chat && on.length ? liveLine(e, S) : '';
    box.innerHTML = `${line ? `<div class="mb4-hero"><small>지금</small><div class="mb4-sum-t">${esc(line)}</div></div>` : ''}${cards}${!on.length && chat ? kit.empty(e.icon, '켜 둔 게 없어요', '아래에서 골라 켜 보세요') : ''}${offRow(off)}`;
}
// 👥 People, one card per person: who they are, what they wear, where things stand with me, what is kept from
// whom, and their last inner voice — gathered from five apps, each of which may be off (its lines simply are not there).
function castOverview(box, e) {
    const E = R.engine;
    if (!hasChat()) { box.innerHTML = kit.empty('👥', '채팅을 열면 보여요'); return; }
    const st = (id) => (E.reg.has(id) ? E.state(id) : null);
    const P = st('people'), L = st('look'), B = st('bonds'), SC = st('scene'), HT = st('heart'), me = names().user;
    if (B && !bondsMod) import('../apps/bonds.js').then((m) => { bondsMod = m; if (view.startsWith('page:cast')) draw(true); }).catch(() => { bondsMod = {}; });
    const here = new Set(SC?.with ?? []), pairs = Object.values(B?.pairs ?? {});
    const sec = E.reg.has('secrets') ? (Array.isArray(E.envOf('secrets').store.list) ? E.envOf('secrets').store.list : []) : [];
    const minds = E.reg.has('mind') ? (Array.isArray(E.envOf('mind').store.list) ? E.envOf('mind').store.list : []) : [];
    const all = new Set([...here, ...Object.keys(P?.list ?? {}), ...Object.keys(L?.who ?? {}), ...pairs.flatMap((x) => [x.a, x.b])]);
    const isMe = (n) => !n || n === me || /^(?:\{\{user\}\}|user|you|me|나|너|주인공)$/i.test(String(n).trim()) || (me && String(n).trim().toLowerCase() === String(me).trim().toLowerCase());
    for (const n of [...all]) if (isMe(n)) all.delete(n);
    const gone = (n) => !!P?.list?.[n]?.gone;
    const near = kit.closeness(B, HT, me);
    const order = [...all].sort((a, b) => (here.has(b) - here.has(a)) || (gone(a) - gone(b)) || (near(b) - near(a)) || ((P?.list?.[b]?.i ?? 0) - (P?.list?.[a]?.i ?? 0)));
    const off = e.apps.filter((id) => !E.reg.has(id));
    const row = (ic, label, html, tab) => (html ? `<div class="mb4-pf-row" data-go="page:cast:${tab}"><span class="mb4-pf-k">${ic} ${label}</span><span class="mb4-pf-v">${html}</span></div>` : '');
    const seedsOf = (n) => { const x = P?.seeds?.[n]; return (Array.isArray(x) ? x : x ? [x] : []).map((y) => (typeof y === 'string' ? y : y?.v)).filter(Boolean); };
    const one = (n, isMe = false) => {
        const p = P?.list?.[n], l = L?.who?.[n];
        const pair = isMe ? null : pairs.find((x) => (x.a === n && x.b === me) || (x.b === n && x.a === me));
        const others = isMe ? [] : pairs.filter((x) => (x.a === n || x.b === n) && x !== pair).slice(0, 3);
        let stage = ''; try { stage = pair && bondsMod?.stageOf ? bondsMod.stageOf(pair)?.ko ?? '' : ''; } catch (x) { stage = ''; }
        const feels = pair ? [...new Set(Object.values(pair.feel ?? {}).map((f) => FEEL_KO[f?.t]).filter(Boolean))] : [];
        const role = P?.roles?.[n]?.v ?? '', callsMe = P?.calls?.[`${n}>${me}`]?.v, iCall = P?.calls?.[`${me}>${n}`]?.v;
        const nSec = sec.filter((x) => String(x?.who ?? '').split(/\s*[-&,]\s*/).some((w) => w.trim() && w.trim().toLowerCase() === String(n).toLowerCase())).length;   // secrets this person keeps
        const mind = minds.filter((m) => m?.who === n).at(-1);
        const pills = [here.has(n) ? kit.pill('지금 같이', 'good') : '', gone(n) ? kit.pill('떠남', 'bad') : '', stage ? kit.pill(stage, 'love') : '', l?.body ? kit.pill('🩹', 'bad') : ''].join('');
        const body = [
            row('👥', '소개', [p?.about ? esc(p.about) : '', role ? `<small>${esc(role)}</small>` : '', p?.seen?.length ? `<small>다른 이름: ${p.seen.map(esc).join(', ')}</small>` : '', seedsOf(n).length ? `<small>${seedsOf(n).slice(-3).map(esc).join(' · ')}</small>` : ''].filter(Boolean).join('<br>'), 'people'),
            row('🗣', '부르는 말', [callsMe ? `나를 「${esc(callsMe)}」` : '', iCall ? `내가 「${esc(iCall)}」` : ''].filter(Boolean).join(' · '), 'people'),
            row('👕', '차림새', [l?.wear ? esc(l.wear) : '', l?.body ? `<small>🩹 ${esc(l.body)}</small>` : '', l?.marks?.length ? `<small>✒ ${l.marks.map(esc).join(', ')}</small>` : '', l?.carry?.length ? `<small>🎒 ${l.carry.map(esc).join(', ')}</small>` : '', l?.pos ? `<small>🪑 ${esc(l.pos)}</small>` : ''].filter(Boolean).join('<br>'), 'look'),
            row('💞', '나와', pair ? [[stage, pair.tie ? esc(pair.tie) : '', feels.join(' · ')].filter(Boolean).join(' · ') || '아직 서먹해요', pair.moves?.length ? `<small>함께한 일 ${pair.moves.length}번${pair.refuse?.length ? ` · 거절 ${pair.refuse.length}번` : ''}</small>` : ''].filter(Boolean).join('<br>') : '', 'bonds'),
            row('💗', '호감', (() => { const d = HT?.d?.[`${n}>${me}`]; return d && d.hist?.length ? `애정 <b>${d.a}</b> · 신뢰 <b>${d.t}</b>${d.j >= 30 ? ' · 🔥 질투' : ''}` : ''; })(), 'heart'),
            row('🔗', '다른 사람과', others.map((x) => `${esc(x.a === n ? x.b : x.a)}${x.tie ? ` <small>${esc(x.tie)}</small>` : ''}`).join(' · '), 'bonds'),
            row('🔒', '비밀', nSec ? `얽힌 비밀 ${nSec}개` : '', 'secrets'),
            row('💭', '속마음', mind ? `<q>${esc(String(mind.text).slice(0, 120))}</q>` : '', 'mind'),
        ].join('');
        return `<details class="mb4-pf${gone(n) ? ' gone' : ''}" ${here.has(n) || isMe ? 'open' : ''}><summary><span class="mb4-face">${kit.face(n)}</span><span class="mb4-pf-n"><b data-trc="name">${esc(n)}</b><small>${isMe ? '나' : esc(role || String(p?.about ?? '').slice(0, 30))}</small></span><span class="mb4-pf-p">${pills}</span></summary>
            ${body || kit.hint('아직 적힌 게 없어요.')}
            ${!isMe && E.reg.has('mind') ? `<div class="mb4-btnrow"><button class="mb4-btn ghost sm" data-mind="${esc(n)}">💭 속마음 들여다보기</button></div>` : ''}</details>`;
    };
    const inScene = order.filter((n) => here.has(n)), rest = order.filter((n) => !here.has(n));
    box.innerHTML = `${offRow(off)}
        ${me && L?.who?.[me] ? one(me, true) : ''}
        ${inScene.length ? `<h5 class="mb4-sec">지금 같이 있는 사람 <small>${inScene.length}명</small></h5>${inScene.map((n) => one(n)).join('')}` : ''}
        ${rest.length ? `<h5 class="mb4-sec">그 밖의 사람 <small>${rest.length}명 · 가까운 순</small></h5>${(() => { const at = Number(E.reg.has('heart') ? E.envOf('heart').store.showAt : 0) || kit.SHOW_AT, sp = kit.byHeart(rest, HT, me, [], at); return sp ? kit.foldUnder(sp.shown.map((n) => one(n)), sp.rest.map((n) => one(n)), at) : kit.foldRest(rest.map((n) => one(n))); })()}` : ''}
        ${order.length ? kit.hint('줄을 누르면 그 탭으로 가요. 꺼 둔 기능의 줄은 나오지 않아요.') : kit.empty('👥', '아직 만난 사람이 없어요', '이야기가 진행되면 사람마다 한 장씩 생겨요')}`;
    box.querySelectorAll('[data-mind]').forEach((b) => b.addEventListener('click', (ev) => { ev.stopPropagation(); const ms = E.envOf('mind').store; ms.mode = 'cast'; ms.who = b.dataset.mind; saveChat(); go('page:cast:mind'); }));
}

// ── settings ──
function drawSet(body) {
    const c = cfg(), st = store(false), E = R.engine, n = E.note(), s = E.stats;
    const keys = E.reg.keys(), lastI = E.lastReply(), chars = (n.state + n.now).length;
    const P = c.panel;
    const seg = (name, list, cur) => `<div class="mb4-seg">${list.map(([v, n]) => `<button class="${cur === v ? 'on' : ''}" data-${name}="${v}">${n}</button>`).join('')}</div>`;
    const sw = (attr, on, label, sub = '', dis = false) => `<label class="mb4-sw"><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" ${attr} ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><i></i></label>`;
    // 4.27.1: one page per kind of setting (the tabs on top), not one long page
    const SEC = {
        basic: `        ${kit.card('쉬기', `${sw('data-c="paused"', c.paused, '⏸ 전체 멈춤', '모든 채팅에서 읽기 · 쪽지를 쉬어요')}${sw('data-s="off"', st?.off, '🔌 이 채팅에서만 끄기', '', !hasChat())}`)}
        ${kit.card('함께 쓰기', `${sw('data-c="share"', c.share, '🤝 요약 확장이랑 같이 쓰기', '요약 확장을 쓸 때만 켜 주세요')}
            ${kit.hint('켜면 요약 확장이 이미 해 주는 말(인물 · 관계 · 지난 흐름)은 미트볼이 AI에게 다시 보내지 않아요. 그리고 새로 오는 답마다 미트볼이 적은 날짜 · 새 인물 · 약속을 요약 확장이 읽을 수 있게 넘겨줘요. 지난 답은 건드리지 않아요.')}
            ${hasChat() ? (() => {
                const todo = c.share ? R.tailTodo() : 0, left = !c.share ? R.tailCount() : 0, have = c.share ? countRecords(ctx().chat ?? []) : 0;
                return `${todo ? `<button class="mb4-btn ghost wide" data-tailall>📎 지난 답 ${todo}개에도 넘기기</button>${kit.hint('요약 확장을 이 채팅에서 처음 돌리기 전에만 눌러 주세요. 순서: ① 미트볼이 지난 답을 다 읽게 하기 ② 이 단추 ③ 요약 돌리기. 이미 요약한 채팅에서는 누르지 마세요.')}` : ''}
                    ${left ? `<button class="mb4-btn ghost wide" data-tailclear>🧹 이 채팅에 남은 줄 ${left}개 지우기</button>` : ''}
                    ${have ? `<button class="mb4-btn ghost wide" data-sharerecoff>🧹 옛 Record 메시지 ${have}개 지우기</button>` : ''}`;
            })() : ''}`)}
        ${kit.card('💾 백업', `<div class="mb4-btnrow"><button class="mb4-btn ghost" data-bak="chat" ${st ? '' : 'disabled'}>이 채팅 기록 받기</button><button class="mb4-btn ghost" data-bak="all">설정 전부 받기</button></div>
            <div class="mb4-btnrow"><label class="mb4-btn ghost" style="flex:1;text-align:center">📂 파일로 되살리기<input type="file" accept=".json,application/json" data-restore hidden></label></div>${undo ? `<div class="mb4-btnrow"><button class="mb4-btn ghost" style="flex:1" data-undo>↩ 되살리기 전으로 (${undo.kind === 'chat' ? '채팅 기록' : '설정'})</button></div>` : ''}
            ${sw('data-c="tips"', c.tips !== false, '💡 첫 화면 팁 보기')}
            ${kit.hint('받은 파일은 이 기기에 저장돼요. 되살리기는 파일 종류(채팅 기록 · 설정)를 보고 알맞은 곳에 넣어요. 채팅 기록은 지금 연 채팅에 들어가요.')}`)}
        ${kit.card('', `<button class="mb4-btn ghost wide" data-go="ask">처음 질문 다시 보기</button>
            <button class="mb4-btn ghost wide" data-wipe ${st ? '' : 'disabled'}>🗑 이 채팅의 미트볼 기록 지우기</button>
            ${kit.hint(`대화 글은 건드리지 않아요. 미트볼 ${VERSION}`)}`)}`,
        look: `        ${kit.card('패널', `${sw('data-pshow', P.show !== false, '패널 보이기', '🪄 메뉴의 「😼 미트볼」로도 켜고 꺼요')}
            <label class="mb4-label">위치</label>${seg('pside', [['right', '오른쪽'], ['left', '왼쪽']], c.side === 'left' ? 'left' : 'right')}
            <label class="mb4-label">펼쳤을 때</label>${seg('pmode', [['over', '덮기'], ['push', '밀기']], P.mode === 'push' ? 'push' : 'over')}
            ${kit.hint('덮기: 채팅 위에 살짝 얹혀요. 밀기: 채팅 칸이 옆으로 비켜요. 접으면 가장자리에 아이콘 줄만 남아요.')}
            ${panelMod.narrow() ? '' : `<label class="mb4-label">배치</label>${seg('playout', [['panel', '패널'], ['corner', '모서리 게임형']], P.layout === 'corner' ? 'corner' : 'panel')}
            ${kit.hint('모서리 게임형은 PC의 넓은 화면에서만 돼요. 채팅 옆에 자리가 모자라면 저절로 패널로 보여요. 휴대폰에서는 늘 가장자리 패널이에요.')}`}
            <label class="mb4-label">글꼴</label>${seg('pfont', FONTS, fontMode())}
            ${kit.hint('박다현체(온글잎)가 컴퓨터에 깔려 있거나 테마가 불러오면 그 글꼴로, 아니면 글꼴 공개 주소에서 받아 써요. 그것도 안 되면 테마 글꼴로 보여요.')}
            <label class="mb4-label">아이콘</label><div class="mb4-seg">${[['pic', '선 아이콘'], ['emoji', '이모지']].map(([v, n]) => `<button class="${(c.icons === 'emoji' ? 'emoji' : 'pic') === v ? 'on' : ''}" data-icons="${v}">${n}</button>`).join('')}</div>
            ${sw('data-c="chips"', c.chips !== false, '답 밑 「변화 n ▸」 딱지', '그 답에서 적은 것을 한 줄로 보여요')}
            <button class="mb4-btn wide" data-go="pset">🎨 화면 꾸미기 (배치 · 아이콘 줄 · 글자 크기)</button>
            <button class="mb4-btn ghost wide" data-go="faces">🙂 인물 얼굴 (이모지 · 그림)</button>`)}
            <button class="mb4-btn ghost wide" data-go="mascot">🐱 마스코트</button>`,
        people: `        ${kit.card('사람', `${sw('data-c="roster"', c.roster !== false, '고정 명단', '명단에 있는 사람만 읽고 · 적고 · 보여 줘요. 끄면 예전처럼 새 이름이 저절로 늘어요')}<button class="mb4-btn ghost wide" data-go="app:people">명단 고치기 (인물 창)</button>`)}
            ${kit.card('🙂 인물 얼굴', `${(() => { const ns = PF.names().slice(0, 12); return ns.length ? `<div class="mb4-chips">${ns.map((x) => `<button class="mb4-chipbtn mb4-pfchip" data-go="faces" data-fname="${esc(x)}"><span class="mb4-face">${kit.faceIn(x)}</span>${esc(x)}</button>`).join('')}</div>` : ''; })()}
                <button class="mb4-btn wide" data-go="faces">🙂 얼굴 정하기 (이모지 · 그림)</button>
                ${kit.hint('👥 인물 앱의 각 사람 「✏️ 직접 고치기 · 얼굴」에서도 정할 수 있어요. 같은 얼굴이에요.')}`)}`,
        ai: `        ${kit.card('답을 읽는 AI', `<select class="mb4-input" data-profile><option value="">본편과 같은 연결</option>${profiles().map((p) => `<option value="${esc(p.id)}" ${p.id === c.profile ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
            ${kit.hint(`빠르고 싼 모델의 연결 프로필을 고르면 좋아요. ${keys.length ? `지금은 답마다 1번 읽어요 (읽는 항목 ${keys.length}개).` : '지금 켠 앱은 답을 읽을 필요가 없어서 AI를 부르지 않아요.'}`)}
            <label class="mb4-label">📝 상태창에 적을 말<select class="mb4-input" data-rlang><option value="">본문과 같은 말</option>${Object.entries(TR_LANGS).map(([v, l]) => `<option value="${esc(v)}" ${v === c.rlang ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
            ${c.rlang ? sw('data-c="rnames"', !!c.rnames, '이름도 이 말로', '끄면 사람 이름은 본문 표기 그대로예요. 켜면 처음 적은 표기를 계속 따라가요') : ''}
            ${kit.hint(c.rlang ? '답을 읽는 AI가 처음부터 이 말로 적어요. 번역 호출이 따로 들지 않아요. 바꾸기 전에 적힌 기록은 그대로고, 다음에 바뀌는 것부터 이 말로 적혀요. 증거 인용은 본문 그대로 둬요.' : '본문이 다른 나라 말이어도 상태창은 원하는 말로 받고 싶으면 골라 주세요. 화면 번역 없이 읽는 호출 1번으로 끝나요.')}
            <label class="mb4-label">🪙 누를 때 부르는 짧은 호출 (속마음 · 음악 같은 것)</label><div class="mb4-seg">${[['', '아껴서 (4096)'], ['big', '넉넉히 (8192)']].map(([v, n]) => `<button class="${(c.tapRoom ?? '') === v ? 'on' : ''}" data-taproom="${v}">${n}</button>`).join('')}</div>
            ${kit.hint('생각을 길게 하는 모델에서 답이 중간에 잘리면 「넉넉히」로 바꿔 주세요.')}
            <label class="mb4-label">🍃 읽는 간격</label><div class="mb4-seg">${[[1, '답마다'], [2, '2답마다'], [3, '3답마다']].map(([v, n]) => `<button class="${(Math.max(1, Number(c.every) || 1)) === v ? 'on' : ''}" data-every="${v}">${n}</button>`).join('')}</div>
            ${kit.hint('2 · 3으로 두면 답을 모았다가 한 번에 읽어서, AI를 부르는 횟수가 절반 · 3분의 1로 줄어요. 놓치는 건 없고, 상태가 그만큼 늦게 따라와요.')}
            <button class="mb4-btn wide" data-reread ${keys.length && lastI >= 0 ? '' : 'disabled'}>🔄 마지막 답 다시 읽기 (AI 1회)</button>
            ${kit.hint(`이번에 읽은 횟수 ${s.calls} · 받은 줄 ${s.kept} · 버린 줄 ${s.dropped}${s.status ? ` · ${s.status}` : ''}`)}`)}
        <details class="mb4-card"><summary>📝 지금 AI에 보내는 쪽지 <small>${chars}자 · 약 ${Math.ceil(chars / 4)}토큰</small></summary>
            <pre class="mb4-pre">${esc([n.state, n.now].filter(Boolean).join('\n\n') || '(아무것도 안 보내요)')}</pre>
            ${(n.held ?? []).length ? `<p class="mb4-hint">⏳ 다음 답으로 밀린 앱: ${n.held.map((id) => `${meta(id)?.icon ?? ''} ${esc(meta(id)?.name ?? id)}`).join(', ')}</p>` : ''}
            <label class="mb4-label">🌀 저절로 끼어드는 앱 (이야기 장치 · 운명 · 연인의 손길)이 한 답에</label><div class="mb4-seg">${[[1, '하나만'], [2, '둘까지'], [0, '제한 없음']].map(([v, w]) => `<button class="${(c.sideMax == null ? 1 : Number(c.sideMax)) === v ? 'on' : ''}" data-sidemax="${v}">${w}</button>`).join('')}</div>
            ${kit.hint('여러 앱이 같은 답에 한꺼번에 끼어들면 AI가 다 못 지켜요. 밀린 줄은 사라지지 않고 다음 답에 가요.')}
            ${Object.entries(n.by).map(([id, x]) => `<div class="mb4-row"><span class="mb4-row-v">${meta(id)?.icon ?? ''} ${esc(meta(id)?.name ?? id)}</span><small>${x.state.length + x.now.length}줄</small></div>`).join('')}</details>
        ${(() => { const M = E.meter(), tok = (c) => Math.ceil(c / 4); return `<details class="mb4-card"><summary>📏 토큰 미터 <small>읽기 고정 ${M.reader.fixed}자 · 쪽지 ${M.note.total}자</small></summary>
            <div class="mb4-row"><span class="mb4-row-k">답 읽기 (답마다 1번)</span><span class="mb4-row-v">${M.reader.total}자 · 약 ${tok(M.reader.total)}토큰 <small>(답 글 빼고)</small></span></div>
            <div class="mb4-row"><span class="mb4-row-k">본편 쪽지</span><span class="mb4-row-v">${M.note.total}자 · 약 ${tok(M.note.total)}토큰</span></div>
            ${M.apps.map((a) => `<div class="mb4-row"><span class="mb4-row-k">${meta(a.id)?.icon ?? ''} ${esc(meta(a.id)?.name ?? a.id)}</span><span class="mb4-row-v"><small>키 ${a.keys} · 읽기 +${a.reader.keys + a.reader.rules + a.reader.state} · 쪽지 +${a.note}</small></span></div>`).join('')}
            ${kit.hint(`읽기 고정 부분(역할 · 규칙 · 키)은 ${M.reader.fixed}자, 지금 상태 줄까지 ${M.reader.total}자예요. 쪽지는 이번 답에 실제로 가는 글이에요.`)}</details>`; })()}
        <details class="mb4-card"><summary>🔍 마지막으로 답을 읽은 내용</summary>
            <pre class="mb4-pre">${esc(s.lastAnswer || '(아직 없어요)')}</pre>
            ${s.lastDropped.length ? kit.hint(`버린 줄: ${s.lastDropped.map((d) => `${d.raw} (${d.why})`).join(' · ')}`) : ''}</details>`,
        tr: `        ${trCard()}`,
        moment: momentCard(),
        more: `        ${doctorCard()}`,
    };
    const TABS = [['basic', '⏯ 기본'], ['look', '🎨 화면'], ['people', '👥 인물'], ['ai', '🤖 읽는 AI'], ['tr', '🌐 번역'], ['moment', '🎮 순간'], ['more', '🩺 점검'] ];
    if (!SEC[setTab]) setTab = 'basic';
    body.innerHTML = `<div class="mb4-settabs" role="tablist">${TABS.map(([k, t]) => `<button role="tab" class="mb4-chipbtn${k === setTab ? ' on' : ''}" aria-selected="${k === setTab}" data-settab="${k}">${t}</button>`).join('')}</div>${SEC[setTab]}`;
    body.querySelectorAll('[data-settab]').forEach((b) => b.addEventListener('click', () => { setTab = b.dataset.settab; draw(); }));
    // switched back on: replies written while paused are read the usual way (one at a time, newest first)
    const refresh = () => { E.touch(); E.refresh(); R.redrawFrame(); R.kick?.(); draw(true); };
    body.querySelectorAll('[data-c]').forEach((el) => el.addEventListener('change', async () => {
        c[el.dataset.c] = el.checked; saveCfg();
        // the switch was turned on: from the next reply on, a line is hung on its end. What was read before is left alone.
        if (el.dataset.c === 'share' && el.checked) {
            const rule = R.tailRegex(true);
            if (hasChat()) R.syncTails({ mode: 'old' });
            toast('같이 쓰기를 켰어요. 다음 답부터 기록을 넘겨요.');
            if (rule && hasChat()) { try { const C = ctx(); await C.saveChat(); await C.reloadCurrentChat(); } catch (e) { /* shown the next time the chat is drawn */ } }
        } else if (el.dataset.c === 'share') toast('같이 쓰기를 껐어요. 이미 넘긴 줄은 그대로 둬요.');
        refresh();
    }));
    body.querySelector('[data-s]')?.addEventListener('change', (e) => { store(true).off = e.target.checked; saveChat(); refresh(); });
    // the panel's own settings: saved, then everything around the chat is drawn again (the panel never goes away on a change)
    const panelSet = (fn) => { fn(); saveCfg(); paint(); R.redrawFrame?.(); document.dispatchEvent(new CustomEvent('mb4:settings')); root.classList.toggle('mb4-left', c.side === 'left'); draw(true); };
    body.querySelector('[data-pshow]')?.addEventListener('change', (e) => panelSet(() => { P.show = e.target.checked; }));
    body.querySelectorAll('[data-pside]').forEach((b) => b.addEventListener('click', () => panelSet(() => { c.side = b.dataset.pside === 'left' ? 'left' : 'right'; })));
    body.querySelectorAll('[data-pmode]').forEach((b) => b.addEventListener('click', () => panelSet(() => { P.mode = b.dataset.pmode === 'push' ? 'push' : 'over'; })));
    body.querySelectorAll('[data-playout]').forEach((b) => b.addEventListener('click', () => panelSet(() => { P.layout = b.dataset.playout === 'corner' ? 'corner' : 'panel'; })));
    body.querySelectorAll('[data-pfont]').forEach((b) => b.addEventListener('click', () => panelSet(() => { c.font = b.dataset.pfont === 'theme' ? 'theme' : 'pdh'; })));
    body.querySelectorAll('[data-taproom]').forEach((b) => b.addEventListener('click', () => { c.tapRoom = b.dataset.taproom; saveCfg(); draw(true); }));
    body.querySelectorAll('[data-icons]').forEach((b) => b.addEventListener('click', () => { c.icons = b.dataset.icons === 'emoji' ? 'emoji' : 'pic'; saveCfg(); document.dispatchEvent(new CustomEvent('mb4:icons')); draw(true); }));
    body.querySelector('[data-profile]')?.addEventListener('change', (e) => { c.profile = e.target.value; saveCfg(); });
    body.querySelector('[data-rlang]')?.addEventListener('change', (e) => { c.rlang = e.target.value; saveCfg(); draw(true); });
    // the chat was changed underneath the chat application: save it, then let it draw the chat again
    const redrawChat = async () => { const C = ctx(); await C.saveChat(); await C.reloadCurrentChat(); };
    body.querySelector('[data-tailall]')?.addEventListener('click', (ev) => { ev.currentTarget.disabled = true; const n = R.syncTails({ mode: 'all' }); toast(n ? `지난 답 ${n}개에 기록을 넘겼어요. 이제 요약을 돌려 주세요.` : '넘길 게 없어요.'); draw(true); });
    body.querySelector('[data-tailclear]')?.addEventListener('click', (ev) => { ev.currentTarget.disabled = true; const n = R.clearTails(); toast(`${n}개 답에서 줄을 지웠어요.`); draw(true); });
    body.querySelector('[data-sharerecoff]')?.addEventListener('click', async (ev) => {
        ev.currentTarget.disabled = true;
        const n = removeRecords(ctx().chat);
        if (n) await redrawChat();
        toast(`Record 메시지 ${n}개를 지웠어요.`);
        draw(true);
    });
    body.querySelectorAll('[data-sidemax]').forEach((b) => b.addEventListener('click', () => { c.sideMax = +b.dataset.sidemax; saveCfg(); R.engine.touch(); R.engine.refresh(); draw(true); }));
    body.querySelectorAll('[data-every]').forEach((b) => b.addEventListener('click', () => { c.every = +b.dataset.every; saveCfg(); R.kick?.(); draw(true); }));
    wireTrCard(body);
    wireDoctor(body);
    wireMoment(body);
    const download = (name, data) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
    const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    body.querySelectorAll('[data-bak]').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.bak === 'chat') { const s2 = store(false); if (s2) download(`meatball-chat-${stamp()}.json`, { kind: 'meatball4-chat', v: VERSION, chat: ctx().getCurrentChatId?.() ?? '', data: s2 }); }
        else download(`meatball-settings-${stamp()}.json`, { kind: 'meatball4-settings', v: VERSION, data: c });
    }));
    body.querySelector('[data-restore]')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        try {
            const j = JSON.parse(await f.text());
            if (j?.kind === 'meatball4-chat' && j.data && typeof j.data === 'object') { if (!hasChat()) { toast('채팅을 먼저 열어 주세요.', 'warning'); return; } undo = { kind: 'chat', chat: ctx().getCurrentChatId?.() ?? '', data: structuredClone(ctx().chatMetadata.meatball4 ?? null) }; ctx().chatMetadata.meatball4 = j.data; saveChat(); toast('이 채팅에 기록을 되살렸어요. 「되살리기 전으로」로 되돌릴 수 있어요.'); }
            else if (j?.kind === 'meatball4-settings' && j.data && typeof j.data === 'object') { undo = { kind: 'cfg', data: structuredClone(c) }; const keepOn = c.on; Object.assign(c, j.data, { on: keepOn }); saveCfg(); toast('설정을 되살렸어요. 새로 고침하면 앱 켜짐도 맞춰져요.'); }
            else { toast('미트볼 백업 파일이 아니에요.', 'warning'); return; }
            refresh();
        } catch (x) { toast('파일을 읽지 못했어요.', 'warning'); }
    });
    body.querySelector('[data-undo]')?.addEventListener('click', () => {
        if (!undo) return;
        if (undo.kind === 'chat') { if ((ctx().getCurrentChatId?.() ?? '') !== undo.chat) { toast('되살렸던 그 채팅을 열고 눌러 주세요.', 'warning'); return; } if (undo.data) ctx().chatMetadata.meatball4 = undo.data; else delete ctx().chatMetadata.meatball4; saveChat(); }
        else { for (const k of Object.keys(c)) delete c[k]; Object.assign(c, undo.data); saveCfg(); }
        undo = null; toast('되살리기 전으로 돌렸어요.'); refresh();
    });
    body.querySelector('[data-reread]')?.addEventListener('click', async (e) => { e.target.disabled = true; e.target.textContent = '읽는 중…'; await E.reread(lastI); draw(true); });
    body.querySelector('[data-wipe]')?.addEventListener('click', (e) => {
        if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = '한 번 더 누르면 지워요'; return; }
        const s2 = store(false); if (s2) { s2.ev = {}; s2.fix = {}; s2.apps = {}; delete s2.tries; saveChat(); }
        toast('이 채팅의 미트볼 기록을 지웠어요.'); refresh();
    });
}

// ── 🌐 screen translation (core feature, off by default) ──
function trCard() {
    const t = trCfg(cfg()), on = t.mode !== 'off';
    const opt = (list, cur) => Object.entries(list).map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
    return kit.card('🌐 화면 번역', `<label class="mb4-label">번역 방식<select class="mb4-input" data-tr="mode">${opt(TR_ENGINES, t.mode)}</select></label>
        ${on ? `<label class="mb4-label">어떤 말로<select class="mb4-input" data-tr="lang">${opt(TR_LANGS, t.lang)}</select></label>
        ${t.mode === 'ai' ? `<label class="mb4-label">번역할 AI 연결<select class="mb4-input" data-tr="profile"><option value="">답을 읽는 AI와 같은 연결</option>${profiles().map((p) => `<option value="${esc(p.id)}" ${p.id === t.profile ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
        ${TR_CATS.map((x) => `<label class="mb4-sw"><span><b>${esc(x.label)}</b><small>${esc(x.sub)}</small></span><input type="checkbox" data-trcat="${x.c}" ${t.cats[x.c] ? 'checked' : ''}><i></i></label>`).join('')}` : ''}
        <button class="mb4-btn ghost wide" data-go="tr">📘 용어집 · 번역 목록</button>
        ${kit.hint(on ? (t.mode === 'free' ? '미트볼 창 · 패널 · 답 밑 딱지에 보이는 글만 옮겨요. 실리태번 기본 번역을 써서 AI를 부르지 않아요. 저장된 기록과 본편 글은 그대로예요.' : '고른 AI 연결로 옮겨요. 새로 나온 말만 모아서 한 번에 보내요.') : '끄면 번역 코드를 아예 불러오지 않아요.')}`);
}
function wireTrCard(body) {
    const t = trCfg(cfg());
    body.querySelectorAll('[data-tr]').forEach((el) => el.addEventListener('change', () => { t[el.dataset.tr] = el.value; saveCfg(); R.redrawFrame(); draw(true); }));
    body.querySelectorAll('[data-trcat]').forEach((el) => el.addEventListener('change', () => { t.cats[el.dataset.trcat] = el.checked; saveCfg(); R.redrawFrame(); draw(true); }));
}
function drawTr(body) {
    const t = trCfg(cfg());
    body.innerHTML = '<div class="mb4-notr">불러오는 중…</div>';
    import('../st/tr.js').then((T) => {
        if (view !== 'tr') return;
        const G = T.glossLists(), on = t.mode !== 'off', chat = hasChat();
        const D = on && chat ? T.current().dict.entries().reverse() : [], st = on && chat ? T.current().stats : null;
        const CAT = Object.fromEntries(TR_CATS.map((x) => [x.c, x.label]));
        const gRow = (g, where, i) => `<div class="mb4-row"><span class="mb4-row-v"><b>${esc(g.from)}</b> → ${esc(g.to)} <small>${where === 'all' ? '모든 채팅' : '이 채팅'}</small></span><button class="mb4-x" data-gdel="${where}|${i}" aria-label="지우기">✕</button></div>`;
        body.innerHTML = `<div class="mb4-notr">
            ${kit.card('📘 용어집 · 표기 고정', `${[...G.chat.map((g, i) => gRow(g, 'chat', i)), ...G.all.map((g, i) => gRow(g, 'all', i))].join('') || kit.hint('아직 없어요.')}
                <div class="mb4-btnrow"><input class="mb4-input" data-gf="from" maxlength="60" placeholder="원래 말 (예: Harbor)"><input class="mb4-input" data-gf="to" maxlength="60" placeholder="고정할 말 (예: 항구)"></div>
                <div class="mb4-btnrow"><select class="mb4-input" data-gf="where"><option value="chat">이 채팅</option><option value="all">모든 채팅</option></select><button class="mb4-btn" data-gadd ${chat ? '' : 'disabled'}>＋ 넣기</button></div>
                ${kit.hint('용어집에 있는 말은 번역기에 보내지 않고 바로 바꿔요. 영어 낱말은 통째로만 바꿔요 (Leo는 Leon 안에서 안 바뀜). 같은 말이면 이 채팅 것이 먼저예요.')}`)}
            ${on ? kit.card(`🌐 번역 목록 <small>${TR_ENGINES[t.mode]} · ${D.length}개${st?.calls ? ` · 최근 ${st.ms}ms` : ''}</small>`, `
                ${st?.lastError ? `<p class="mb4-hint">⚠ ${esc(st.lastError)}</p>` : ''}
                <div class="mb4-btnrow"><button class="mb4-btn ghost sm" data-redo="">🔄 전부 다시</button>${TR_CATS.map((x) => `<button class="mb4-btn ghost sm" data-redo="${x.c}">🔄 ${esc(x.label)}</button>`).join('')}</div>
                ${D.slice(0, 120).map(([s, e]) => `<details class="mb4-tr-item"><summary><b>${esc(s.slice(0, 40))}</b> → ${esc(e.t === s ? '(원문 그대로)' : e.t.slice(0, 40))} <small>${esc(CAT[e.c] ?? e.c)}${e.k ? ' · ✋ 직접 고침' : ''}</small></summary>
                    <input class="mb4-input" data-tfix="${esc(s)}" value="${esc(e.t === s ? '' : e.t)}" placeholder="비우면 원문 그대로">
                    <div class="mb4-btnrow"><button class="mb4-btn sm" data-tact="fix" data-v="${esc(s)}">이대로 (✋ 고정)</button><button class="mb4-btn ghost sm" data-tact="again" data-v="${esc(s)}">이것만 다시</button><button class="mb4-btn ghost sm" data-tact="gloss" data-v="${esc(s)}">용어집에 고정</button><button class="mb4-btn ghost sm" data-tact="keep" data-v="${esc(s)}">원문 그대로</button><button class="mb4-btn ghost sm" data-tact="del" data-v="${esc(s)}">지우기</button></div></details>`).join('') || kit.hint(chat ? '아직 없어요. 새로 나온 말이 생기면 모아서 한 번에 번역해요.' : '채팅을 열면 보여요.')}
                ${D.length > 120 ? kit.hint('최근 120개만 보여요.') : ''}
                <div class="mb4-btnrow"><button class="mb4-btn ghost sm" data-tidy>🧹 화면에 없는 번역 정리</button><button class="mb4-btn ghost sm" data-clear>🗑 번역 전체 삭제</button></div>
                ${kit.hint('✋ 직접 고친 번역은 「전부 다시」 · 「전체 삭제」 · 「정리」에서 빠져요. 하나씩 「이것만 다시」는 돼요.')}`) : kit.hint('화면 번역이 꺼져 있어요. ⚙️ 설정의 「🌐 화면 번역」에서 켤 수 있어요. 용어집은 꺼져 있어도 저장돼요.')}
        </div>`;
        const re = () => draw(true);
        body.querySelector('[data-gadd]')?.addEventListener('click', () => { if (T.addGloss(kit.val(body, '[data-gf="from"]'), kit.val(body, '[data-gf="to"]'), kit.val(body, '[data-gf="where"]'))) re(); });
        body.querySelectorAll('[data-gdel]').forEach((b) => b.addEventListener('click', () => { const [w, i] = b.dataset.gdel.split('|'); T.delGloss(w, Number(i)); re(); }));
        body.querySelectorAll('[data-redo]').forEach((b) => b.addEventListener('click', () => { const n = T.redo({ cat: b.dataset.redo || null }); toast(n ? `${n}개 다시 번역해요` : '다시 번역할 게 없어요'); re(); }));
        body.querySelectorAll('[data-tact]').forEach((b) => b.addEventListener('click', () => {
            const s = b.dataset.v, inp = [...body.querySelectorAll('[data-tfix]')].find((x) => x.dataset.tfix === s), v = String(inp?.value ?? '').trim();
            const e = T.current().dict.get(s);
            if (b.dataset.tact === 'fix') T.setOne(s, v || s);
            else if (b.dataset.tact === 'again') T.redo({ src: s });
            else if (b.dataset.tact === 'gloss') { if (T.addGloss(s, v || e?.t || s, 'chat')) T.dropOne(s); }
            else if (b.dataset.tact === 'keep') T.setOne(s, s);
            else if (b.dataset.tact === 'del') T.dropOne(s);
            re();
        }));
        body.querySelector('[data-tidy]')?.addEventListener('click', () => { toast(`안 쓰는 번역 ${T.tidy()}개를 지웠어요`); re(); });
        body.querySelector('[data-clear]')?.addEventListener('click', (e) => { if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = '한 번 더 누르면 지워요'; return; } toast(`번역 ${T.clearAll()}개를 지웠어요 (직접 고친 건 남김)`); re(); });
    }).catch((e) => { console.warn('[meatball] translation screen', e); body.innerHTML = kit.empty('⚠', '번역 화면을 열지 못했어요'); });
}

// ── 🩺 self-check and 📋 copyable report (all three generations had both) ──
function checks() {
    const E = R.engine, s = E.stats, c = cfg(), st = store(false), out = [];
    const add = (lv, t, sub = '') => out.push({ lv, t, sub });
    add(c.on ? 'ok' : 'bad', c.on ? '미트볼이 켜져 있어요' : '미트볼이 꺼져 있어요');
    if (c.paused) add('bad', '전체 멈춤 중이에요', '⚙️ 맨 위에서 풀 수 있어요');
    if (st?.off) add('bad', '이 채팅에서 꺼 두었어요');
    add(R.active().length ? 'ok' : 'mid', `켠 앱 ${R.active().length}개`, R.active().map((a) => a.name ?? a.id).join(' · '));
    const keys = E.reg.keys().length;
    add('ok', keys ? `답마다 읽는 항목 ${keys}개` : '답을 읽을 필요가 없어요 (AI 안 부름)');
    if (keys) add(c.profile ? 'ok' : 'mid', c.profile ? '읽는 AI: 따로 고른 연결' : '읽는 AI: 본편과 같은 연결', c.profile ? '' : '빠르고 싼 연결을 고르면 좋아요');
    if (String(s.status).startsWith('error')) add('bad', '마지막 읽기가 실패했어요', String(s.status).slice(0, 160));
    else if (s.status) add('ok', `마지막 읽기: ${s.status}`);
    const q = R.queueState?.(); if (q?.waitMs > 0) add('mid', `쉬는 중 · ${Math.ceil(q.waitMs / 1000)}초 뒤 다시`, `연달아 실패 ${q.fails}번`);
    const left = hasChat() ? E.unreadCount() : 0; if (left > 1) add('mid', `안 읽은 답 ${left}개`, '홈의 「한 번에 읽기」로 채울 수 있어요');
    if (s.dropped) add(s.dropped > s.kept ? 'mid' : 'ok', `받은 줄 ${s.kept} · 버린 줄 ${s.dropped}`, s.lastDropped?.slice(0, 3).map((d) => d.why).join(' · ') ?? '');
    const t = trCfg(c); add('ok', `화면 번역: ${TR_ENGINES[t.mode]}`);
    return out;
}
function report() {
    const E = R.engine, s = E.stats, c = cfg();
    const mask = (x) => String(x ?? '').replace(/(sk-|key[=:]\s*|token[=:]\s*|Bearer\s+)[A-Za-z0-9._-]{6,}/gi, '$1***').replace(/https?:\/\/[^\s)]+/g, '(주소)');
    const n = E.note();
    const guard = (t) => String(t ?? '').split('\n').map((l) => (/Guarded \[/.test(l) ? '(지키는 비밀 — 가림)' : l)).join('\n');
    return [`미트볼 ${VERSION} 오류 보고`, `앱: ${R.active().map((a) => a.id).join(', ') || '없음'}`, `읽는 항목: ${E.reg.keys().map((k) => k.id).join(', ')}`,
        `상태: ${s.status || '-'} · 읽기 ${s.calls} · 받음 ${s.kept} · 버림 ${s.dropped}`, `멈춤: ${!!c.paused} · 번역: ${trCfg(c).mode}`,
        '— 점검 —', ...checks().map((x) => `[${x.lv}] ${x.t}${x.sub ? ` (${x.sub})` : ''}`),
        '— 버린 줄 —', ...(s.lastDropped ?? []).map((d) => `${d.raw} (${d.why})`),
        '— 마지막 읽은 답 —', guard(s.lastAnswer || '-'),
        '— 쪽지 —', guard([n.state, n.now].filter(Boolean).join('\n') || '-')].map(mask).join('\n');
}
function doctorCard() {
    const ic = { ok: '✅', mid: '🟡', bad: '⛔' };
    return `<details class="mb4-card"><summary>🩺 자가 진단 · 📋 오류 보고</summary>
        ${checks().map((x) => `<div class="mb4-row"><span class="mb4-row-k">${ic[x.lv]} ${esc(x.t)}</span>${x.sub ? `<span class="mb4-row-v"><small>${esc(x.sub)}</small></span>` : ''}</div>`).join('')}
        <button class="mb4-btn wide" data-report>📋 오류 보고 복사</button>
        ${kit.hint('키 · 주소는 저절로 가려요. 지키는 비밀 글은 넣지 않아요.')}</details>`;
}
function wireDoctor(body) {
    body.querySelector('[data-report]')?.addEventListener('click', async () => {
        const t = report();
        try { await navigator.clipboard.writeText(t); toast('복사했어요. 그대로 붙여 넣어 보내 주세요.'); }
        catch (e) { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); try { document.execCommand('copy'); toast('복사했어요.'); } catch (e2) { toast('복사하지 못했어요.', 'warning'); } a.remove(); }
    });
}
