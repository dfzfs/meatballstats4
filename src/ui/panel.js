// 🧷 The edge panel (4.21): one surface flush against a screen edge, from the top corner to the bottom corner.
//   folded   — a 44px rail: one line icon per section the switched-on apps can fill, a dot where something needs a look
//   unfolded — ~184px: 시간·장소 · 나 · 사람 · 할 일 · 가방, each foldable, and a foot row (지도 · 기록 · 앱 · 설정 · ⋯)
//   narrow screens — no rail: a small tab on the edge slides the same panel over the chat as a drawer
//   「모서리 게임형」 (wide screens only) — the same sections as four corner cards; no room beside the chat -> the panel
// Bigger things (지도, 가방, 기록, 앱, 설정) open in the mini window (src/ui/win.js) beside the panel.
// Drawn only on mb4:update, chat changes, a setting change, a theme change and (throttled) a resize. No timers that
// poll, no blur, no model call. Each section's DOM is replaced only when its words changed.
import { cfg, saveCfg, saveChat, ctx, VERSION, toast } from '../st/host.js';
import { esc } from '../core/text.js';
import { TOD_KO } from './kit.js';
import { dayKo } from '../core/clock.js';
import { pick, snapshot, changes, moodOf, isNight, NEEDS, vitals, sections, alerts } from '../core/hudpick.js';
import { picTag, IMG, itemId } from './ico.js';
import { li, ITEM_LI, weatherLi, TOD_LI, APP_LI } from './lico.js';
import { plan, CORE, GROUPS, isFull, move as moveEntry } from '../core/panelplan.js';
import * as PLAN from '../core/panelplan.js';
import * as DK from '../core/dockplan.js';
export { DK };
export { PLAN };
export { moveEntry };
export const isFullNow = (app) => isFull(app, cfg().panel);
import { homeOf, SHELVES } from '../apps/catalog.js';
import * as PA from './papps.js';
import * as big from './bigico.js';
import * as LN from './lovenote.js';
import * as PF from './pfaces.js';
import { ask as askMap } from './mapfocus.js';

// RAIL: the folded strip — 60px with a short name under each icon (4.24 default), 44px with icons only («아이콘만»)
export const RAIL_ICON = 44, RAIL_LABEL = 60;
export let RAIL = RAIL_LABEL;
export const WIDE = 184, NARROW = 760, SIDE_MIN = 168, CORNER_MAX = 212, EDGE = 12, GAP = 10, CHAT_MIN = 320;
const STAT_DEFAULT = [{ key: 'hp', name: '체력', icon: '❤️', max: 100 }, { key: 'energy', name: '기운', icon: '⚡', max: 100 }];
const SEC = { scene: ['clock', '시간·장소'], me: ['user', '나'], people: ['users', '사람'], todo: ['list-todo', '할 일'], bag: ['backpack', '가방'] };
const GROUP_KO = Object.fromEntries(GROUPS);
const appName = (id) => E?.reg?.get(id)?.name ?? id;
// the switched-on apps in shop order, each with the group it belongs to (an app from outside counts as 재미)
const SHOP = SHELVES.flatMap((sh) => sh.entries.flatMap((e) => e.apps));
const shopAt = (id) => { const i = SHOP.indexOf(id); return i < 0 ? 999 : i; };
export const appsOn = (engine = E) => (engine?.reg?.list?.() ?? []).map((a) => ({ id: a.id, group: homeOf(a.id)?.shelf.id ?? 'fun' })).sort((a, b) => shopAt(a.id) - shopAt(b.id));
export const planNow = (engine = E) => plan(appsOn(engine), P_());
// [line icon html, title] of any panel entry: a built-in section, an app's own section, a group of rows
const secHead = (id) => (SEC[id] ? [li(SEC[id][0], 12), SEC[id][1]] : id.startsWith('a:') ? [PA.appIcon(E, id.slice(2), 12), appName(id.slice(2))] : [li('layout-grid', 12), `${GROUP_KO[id.slice(2)] ?? ''} 앱`]);
const fmt = (n) => Number(n).toLocaleString('ko-KR');
const open = (view) => document.dispatchEvent(new CustomEvent('mb4:open', { detail: { view } }));
const chatKey = () => { try { return String(ctx().getCurrentChatId?.() ?? ''); } catch (e) { return ''; } };
const P_ = () => cfg().panel;
const railIconOnly = () => P_()?.rail === 'icon';
export const conpack = () => cfg().conpack === true;

let E = null, cashOf = null, resizeT = 0, moodT = 0, mood = '', moodUntil = 0, watching = false, ro = null;
let prev = null, prevKey = '', prevChat = '', prevI = -1, lastPick = null, drawerOpen = false;
const more = new Set();   // sections whose «나머지» the person unfolded (this session)
// 「미트볼 순간」: a text or call waiting for an answer -> 「답장」 on that person and a dot on the rail
let wait = { who: '', type: '' }, heard = false;
function onWait(e) { const d = e.detail ?? {}; wait = { who: String(d.who ?? ''), type: String(d.type ?? '') }; if (E) draw(E); }
const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s._-]+/g, '');
const waits = (name) => !!wait.who && norm(wait.who) === norm(name);

// ── faces: the card's expression pictures (neutral), else the card's own picture, else the first letter ──
let faces = { card: '', people: {}, plain: '', busy: false };
function loadFaces() {
    let card = '', avatar = '';
    try { const c = ctx(), ch = c.characters?.[c.characterId]; if (!c.groupId && ch) { card = String(ch.name ?? ''); avatar = ch.avatar ?? ''; } } catch (e) { /* no card */ }
    if (faces.card === card || faces.busy) return;
    faces = { card, people: {}, plain: '', avatar: avatar ? `/thumbnail?type=avatar&file=${encodeURIComponent(avatar)}` : '', busy: !!card };
    if (!card || typeof fetch !== 'function') { faces.busy = false; return; }
    fetch(`/api/sprites/get?name=${encodeURIComponent(card)}`, { headers: ctx().getRequestHeaders?.() ?? {} }).then((r) => (r.ok ? r.json() : [])).then((list) => {
        const best = (old, m, path) => (!old || m === 'neutral' ? path : old);
        for (const s of list ?? []) {
            const m = /^(?:(.+?)[_ -])?([a-z]+?)[_ -]?(\d*)$/i.exec(String(s?.label ?? ''));
            if (!m || !s.path) continue;
            const md = m[2].toLowerCase();
            if (m[1]) faces.people[norm(m[1])] = best(faces.people[norm(m[1])], md, s.path); else faces.plain = best(faces.plain, md, s.path);
        }
    }).catch(() => {}).finally(() => { faces.busy = false; if (E) draw(E); });
}
function faceSrc(name) {
    const n = norm(name), keys = Object.keys(faces.people);
    const k = keys.find((x) => x === n) ?? (n.length >= 2 ? keys.find((x) => x.includes(n) || n.includes(x)) : null);
    if (k) return faces.people[k];
    const isCard = n && faces.card && (norm(faces.card).includes(n) || n.includes(norm(faces.card)));
    return isCard ? faces.plain || faces.avatar || '' : '';
}
const letter = (name) => [...String(name ?? '?').trim()][0] ?? '?';
// 4.27 🙂 얼굴: their asset, else the picture set for them; with no picture at all, the emoji set for them before the letter
const pf = (name) => { try { return PF.get(name); } catch (e) { return null; } };
const face = (name, px, tap = false) => {
    const p = pf(name), src = faceSrc(name) || p?.img;   // 4.27.4: an asset made for them first, the 🙂 얼굴 picture where there is none
    const inner = src ? picTag(src, px, p?.e || letter(name)) : p?.e ? `<span class="mb4-ava-emo" style="font-size:${Math.round(px * 0.7)}px">${esc(p.e)}</span>` : esc(letter(name));
    return tap ? `<button class="mb4-ava mb4-ava-btn" style="--s:${px}px" data-view="faces" data-fname="${esc(name)}" title="${esc(name)} 얼굴 정하기" aria-label="${esc(name)} 얼굴 정하기">${inner}</button>` : `<span class="mb4-ava" style="--s:${px}px">${inner}</span>`;
};
// 「나」: the mascot's face with its mood when 🐱 미트볼 콘팩 is installed, else a plain cat drawn in one line
export const moodNow = () => (mood && Date.now() < moodUntil ? mood : isNight(lastPick?.place?.tod) ? 'sleep' : 'idle');
// 4.22: the person's own pictures (마스코트 창 › 내 그림 올리기) come before the pack; with neither, the cat line icon.
export const PACK_FACES = [['idle', '평소'], ['happy', '기쁨'], ['party', '신남'], ['sad', '시무룩'], ['sleep', '잠'], ['surprise', '놀람'], ['think', '생각']];
export const MOODS = [['idle', '평소'], ['happy', '기쁨'], ['sad', '시무룩'], ['sleep', '잠']];
export const mascotCfg = () => { const c = cfg(); c.mascot = c.mascot && typeof c.mascot === 'object' ? c.mascot : {}; c.mascot.pics = c.mascot.pics && typeof c.mascot.pics === 'object' ? c.mascot.pics : {}; return c.mascot; };
// -> { kind: 'mine' | 'pack' | 'cat', src }
export function mascotPic(mood = moodNow()) {
    const M = mascotCfg(), mine = M.pics[mood] || M.pics.idle;
    if (typeof mine === 'string' && mine.startsWith('data:image/')) return { kind: 'mine', src: mine };
    if (conpack()) { const f = mood === 'idle' && PACK_FACES.some(([k]) => k === M.idle) ? M.idle : mood; return { kind: 'pack', src: `${IMG}mascot_${f}.webp?v=${VERSION}` }; }
    return { kind: 'cat', src: '' };
}
export const mascot = (px, mood = moodNow()) => { const m = mascotPic(mood); return m.kind === 'cat'
    ? `<span class="mb4-ava mb4-ava-cat" style="--s:${px}px">${li('cat', Math.round(px * 0.62))}</span>`
    : `<span class="mb4-ava mb4-ava-${m.kind === 'mine' ? 'mine' : 'pack'}" style="--s:${px}px" data-mood="${mood}">${picTag(m.src, px, '', 'mb4-mascot')}</span>`; };

// ── what the apps know, read with their own helpers ──
// S given (📋 오늘 현황 asks for an earlier moment): exactly those states. Not given: the live ones, and an app that
// is switched on but has nothing folded yet shows its starting values (so its bars are never missing).
export function gather(S, engine = E) {
    const G = engine, live = S === undefined;
    if (live) S = G.states() ?? {};
    const has = (id) => G.reg.has(id), s = {}, x = { me: ctx().name1 ?? '' };
    const begin = (id) => { try { return G.reg.get(id)?.start?.(G.envOf(id)) ?? undefined; } catch (e) { return undefined; } };
    for (const id of ['scene', 'map', 'wallet', 'bag', 'life', 'stats', 'heart', 'bonds', 'todo']) if (has(id)) s[id] = S[id] ?? (live ? begin(id) : undefined);
    if (s.wallet && cashOf) { try { s.cash = cashOf(s.wallet, G.envOf('wallet')); } catch (e) { /* the plain count */ } }
    if (s.life) { let off = {}; try { off = G.envOf('life').cfg?.off ?? {}; } catch (e) { /* all on */ } s.lifeOn = NEEDS.map(([k]) => k).filter((k) => off[k] !== true); }
    if (s.stats) { let b = null; try { b = G.envOf('stats').store?.bars; } catch (e) { /* the usual two */ } s.bars = Array.isArray(b) && b.length ? b : STAT_DEFAULT; }
    if (s.scene) { try { x.date = s.scene.date || dayKo(s.scene, s.scene.day, G.envOf('scene').peekStore?.('calendar')?.start); } catch (e) { x.date = ''; } }
    if (has('schedule')) { try { x.next = String(G.reg.get('schedule').hud(S.schedule, G.envOf('schedule'))?.[0] ?? '').replace(/^📆\s*/, ''); } catch (e) { x.next = ''; } }
    return { s, x };
}

// ── the sections (each -> the inside of its body; '' = nothing to show, the section is left out) ──
const tone = (pct) => (pct <= 25 ? ' bad' : pct <= 50 ? ' mid' : '');
const bar = (b) => `<div class="mb4-bar${tone(b.pct)}" title="${esc(`${b.name} ${Math.round(b.v)}`)}"><span class="mb4-bar-n">${esc(b.name)}</span><span class="mb4-bar-t" role="img" aria-label="${esc(`${b.name} ${b.pct}%`)}"><i style="width:${b.pct}%"></i></span><span class="mb4-bar-v">${esc(String(Math.round(b.v)))}</span></div>`;
function sScene(P, s) {
    const p = P.place;
    if (!p) return '';
    const tod = p.tod ? TOD_KO[p.tod] ?? p.tod : '', wx = weatherLi(p.weather), spot = p.full ? p.name : '';
    if (!tod && !p.date && !wx && !spot) return '<p class="mb4-none">아직 몰라요</p>';
    const wxWords = String(p.weather ?? '').split(/[,，]/)[0].trim().slice(0, 14);
    return `${tod || p.date ? `<button class="mb4-when" data-view="app:scene" aria-label="때와 곳 열기">${tod ? `<span class="mb4-when-i">${li(TOD_LI[p.tod] ?? 'clock', 16)}</span><b class="mb4-big">${esc(tod)}</b>` : ''}${p.date ? `<small>${esc(p.date)}</small>` : ''}</button>` : ''}
        ${spot ? `<button class="mb4-line" data-view="app:${s.map ? 'map' : 'scene'}"${s.map ? ' data-map="in"' : ''} title="${esc(p.full)}">${li('map-pin', 12)}<span>${esc(spot)}</span></button>` : ''}
        ${wx ? `<div class="mb4-line mb4-dim" title="${esc(p.weather)}">${li(wx, 12)}<span>${esc(wxWords)}</span></div>` : ''}
        ${s.scene?.gist ? `<button class="mb4-gist" data-view="app:scene" title="${esc(s.scene.gist)}">${esc(s.scene.gist)}</button>` : ''}`;
}
function sMe(P, s) {
    const m = P.me;
    if (!m) return '';
    const all = vitals(m), shown = more.has('me') ? all : all.slice(0, 2);
    const cash = m.cash != null && (m.cash !== 0 || (s.wallet?.log?.length ?? 0) > 0) ? m.cash : null;   // never «0» for a purse nothing was written into
    const name = String(P.who ?? '').trim(), app = s.life ? 'life' : s.stats ? 'stats' : 'wallet';
    // neither 생활 nor 수치 is switched on: say so in one small line (bars come from those two apps)
    const hint = !s.life && !s.stats ? `<button class="mb4-ghost" data-view="app:life" title="생활 · 수치 앱을 켜면 허기 · 체력 같은 막대가 여기 보여요">${li('plus', 10)} 막대 켜기</button>` : '';
    return `<div class="mb4-me"><button class="mb4-me-f" data-view="mascot" aria-label="마스코트 고르기" title="마스코트">${mascot(34)}</button><div class="mb4-me-t">${name ? `<button class="mb4-name" data-view="app:${app}" aria-label="${esc(name)} 상태 열기"><b>${esc(name)}</b></button>` : ''}${cash != null ? `<button class="mb4-cash" data-view="app:wallet" aria-label="가진 돈 ${fmt(cash)}">${li('coins', 12)}<span>${fmt(cash)}</span></button>` : ''}</div></div>
        ${shown.length ? `<div class="mb4-bars">${shown.map(bar).join('')}</div>` : hint}
        ${all.length > 2 ? `<button class="mb4-ghost" data-more="me" aria-expanded="${more.has('me')}">${more.has('me') ? '접기' : `+${all.length - 2} 더 보기`}</button>` : ''}`;
}
function sPeople(P) {
    if (!P.place) return '';
    const here = P.people ?? [];
    const list = wait.who && !here.some((m) => waits(m.name)) ? [{ name: wait.who, heart: null, tie: '' }, ...here] : here;
    const note = LN.pending(E);
    const noteRow = note ? `<button class="mb4-noterow" data-note aria-label="${esc(note.who)}의 쪽지 보기">${li('heart', 11)}<span>${esc(note.who)}의 쪽지</span><i class="mb4-ndot acc" aria-hidden="true"></i></button>` : '';
    // 4.24 people the story put in the scene who are not on the fixed roster: not recorded, offered with one tap
    let out = []; try { out = E?.outside?.() ?? []; } catch (e) { out = []; }
    const outRow = out.length ? `<div class="mb4-pout" role="group" aria-label="명단 밖 사람">${li('user-plus', 11)}<small>명단 밖</small>${out.map((n) => `<span class="mb4-pout-n"><button class="mb4-chipbtn" data-radd="${esc(n)}" title="${esc(n)}을(를) 고정 명단에 넣어요. 그때부터 기록해요" aria-label="${esc(n)} 명단에 넣기">${esc(n)} ${li('plus', 10)}</button><button class="mb4-ib mb4-pout-x" data-rno="${esc(n)}" title="다시 묻지 않기" aria-label="${esc(n)} 다시 묻지 않기">${li('x', 10)}</button></span>`).join('')}</div>` : '';
    if (!list.length) return `${noteRow}${out.length ? '' : '<p class="mb4-none">지금은 혼자예요</p>'}${outRow}`;
    return `${noteRow}${outRow}<ul class="mb4-ppl">${list.slice(0, 5).map((m) => {
        const w = waits(m.name);
        return `<li class="mb4-pp${w ? ' wait' : ''}">${face(m.name, 22, true)}<span class="mb4-pp-n" title="${esc([m.name, m.tie].filter(Boolean).join(' · '))}">${esc(m.name)}</span>${m.heart != null ? `<span class="mb4-pp-h" aria-label="호감 ${m.heart}">${li('heart', 10)}${m.heart}</span>` : ''}<button class="mb4-chipbtn${w ? ' on' : ''}" data-who="${esc(m.name)}"${w ? ' data-wait="1"' : ''} aria-label="${esc(m.name)} ${w ? (wait.type === 'call' ? '전화 받기' : '답장하기') : '에게 말 걸기'}">${w ? (wait.type === 'call' ? '받기' : '답장') : '말 걸기'}</button></li>`;
    }).join('')}</ul>`;
}
function sTodo(P) {
    const q = P.quests;
    if (!q) return '';
    if (!q.length) return '<p class="mb4-none">할 일이 없어요</p>';
    const shown = more.has('todo') ? q : q.slice(0, 3);
    return `<ul class="mb4-todo">${shown.map((t) => `<li class="${[t.late ? 'late' : '', t.left === 0 || t.left === 1 ? 'soon' : ''].filter(Boolean).join(' ')}">${t.tag && t.tag !== '📆' ? `<i class="mb4-chip">${esc(t.tag)}</i>` : t.tag ? `<i class="mb4-chip">${li('calendar', 9)}</i>` : ''}<span title="${esc(t.what)}">${esc(t.what)}</span></li>`).join('')}</ul>
        ${q.length > 3 ? `<button class="mb4-ghost" data-more="todo" aria-expanded="${more.has('todo')}">${more.has('todo') ? '접기' : `+${q.length - 3} 더 보기`}</button>` : ''}`;
}
export const itemIcon = (name, px = 14) => big.thing(name, px);
export const BAG_ROW = 4;
function sBag(P) {
    const b = P.slots;
    if (!b) return '';
    const total = b.list.length + b.more, show = b.list.slice(0, total > BAG_ROW * 2 ? BAG_ROW * 2 - 1 : BAG_ROW * 2), rest = total - show.length;
    const cells = show.length + (rest ? 1 : 0), empty = Math.max(0, (cells <= BAG_ROW ? BAG_ROW : BAG_ROW * 2) - cells);
    return `<div class="mb4-inv mb4-inv-p">${show.map((it) => `<button class="mb4-inv-s" data-item="${esc(it.name)}" title="${esc(it.name)}${it.n > 1 ? ` ×${it.n}` : ''}" aria-label="${esc(it.name)}${it.n > 1 ? ` ${it.n}개` : ''}">${itemIcon(it.name, 16)}${it.n > 1 ? `<i>${it.n}</i>` : ''}</button>`).join('')}${rest ? `<button class="mb4-inv-s more" data-view="bag" aria-label="가방에 ${rest}개 더">+${rest}</button>` : ''}${'<span class="mb4-inv-s empty" aria-hidden="true"></span>'.repeat(empty)}</div>${total ? '' : '<p class="mb4-none">비어 있어요</p>'}`;
}
const BUILD = { scene: sScene, me: sMe, people: sPeople, todo: sTodo, bag: sBag };
const count = (id, P) => (id.includes(':') ? '' : id === 'todo' && P.quests?.length ? P.quests.filter((q) => q.n >= 0).length || '' : id === 'people' && P.people?.length ? P.people.length : id === 'bag' && P.slots ? (P.slots.list.length + P.slots.more) || '' : '');
// folded? 4.24: the app-group lists (상태 · 지시 · 재미 앱) start folded to one line; anything the person folded or unfolded stays so
const shut = (id) => { const v = P_().sec?.[id]; return v === false || (v === undefined && id.startsWith('g:')); };
// 4.25 the icon in a card's header opens that card's window (the rest of the header still folds it)
function secView(id) {
    const on = (a) => !!E?.reg?.has(a);
    if (id.startsWith('a:')) return `app:${id.slice(2)}`;
    if (id === 'scene') return on('scene') ? 'app:scene' : '';
    if (id === 'me') return DK.glanceView('me', ['life', 'stats'].filter(on));
    if (id === 'people') return on('people') ? 'app:people' : on('scene') ? 'app:scene' : '';
    if (id === 'todo') return on('todo') ? 'app:todo' : on('schedule') ? 'app:schedule' : '';
    if (id === 'bag') return 'bag';
    return '';
}
// every entry of the plan that has something to show, in the person's order: { id: html }
let lastPlan = null;
function sectionsHtml(P, s) {
    const out = {}, CH = changed(), have = new Set(sections(P)), L = (lastPlan = planNow()), S = (() => { try { return E.states() ?? {}; } catch (e) { return {}; } })();
    for (const id of L.shown) {
        let body = '';
        try {
            if (CORE.includes(id)) body = have.has(id) ? BUILD[id](P, s) || '' : '';
            else if (id.startsWith('a:')) body = E.reg.has(id.slice(2)) ? PA.sectionBody(E, id.slice(2), S) : '';
            else body = L.rows[id].map((app) => PA.rowHtml(E, app, appName(app), S)).join('');
        } catch (e) { body = ''; console.warn('[meatball] panel section', id, e); }
        if (!body) continue;
        if (P_().quiet === 'hide' && body.includes(PA.QUIET)) continue;   // 4.24 「빈 카드: 숨기기」
        const n = id.startsWith('g:') ? L.rows[id].length : count(id, P), [ico, title] = secHead(id);
        const c = CH[id];
        const sv = secView(id);
        out[id] = `<button class="mb4-sh" data-fold="${id}" aria-expanded="${!shut(id)}"${c ? ` title="방금 바뀜${c.t ? `: ${esc(c.t)}` : ''}"` : ''}>${sv ? `<span class="mb4-sh-i" data-view="${esc(sv)}" title="${esc(title)} 창 열기">${ico}</span>` : ico}<b>${esc(title)}</b>${n !== '' ? `<small>${n}</small>` : ''}${c ? chgMark(c).replace('mb4-chg', 'mb4-chg in') : ''}${id === 'people' && LN.pending(E) ? '<i class="mb4-hdot" aria-label="쪽지가 있어요"></i>' : ''}<span class="mb4-chev">${li('chevron-down', 12)}</span></button><div class="mb4-sb${id.startsWith('g:') ? ' mb4-rows' : ''}">${body}</div>`;
    }
    return out;
}
function fill(box, ids, html) {
    for (const id of ids) {
        let sec = box.querySelector(`:scope > [data-sec="${id}"]`);
        if (!html[id]) { sec?.remove(); continue; }
        if (!sec) { sec = document.querySelector(`.mb4-sec[data-sec="${id}"]`) ?? document.createElement('section'); sec.className = 'mb4-sec'; sec.dataset.sec = id; }
        if (sec.dataset.h !== html[id] && !(sec.contains(document.activeElement) && document.activeElement?.matches?.('input') && document.activeElement.value)) { sec.innerHTML = html[id]; sec.dataset.h = html[id]; }
        // a quiet card is one line already (its header and its action): folding it would only hide the action
        const quiet = html[id].includes(PA.QUIET);
        sec.classList.toggle('shut', shut(id) && !quiet); sec.classList.toggle('mb4-quiet', quiet);
        box.append(sec);   // also keeps the order of `ids`
    }
    for (const sec of [...box.querySelectorAll(':scope > .mb4-sec')]) if (!ids.includes(sec.dataset.sec) || !html[sec.dataset.sec]) sec.remove();
}

// ── where things sit ──
const rectOf = (el) => { const r = el.getBoundingClientRect(); return r.width ? { left: r.left, right: r.right, width: r.width } : { left: el.offsetLeft, right: el.offsetLeft + el.offsetWidth, width: el.offsetWidth }; };
const sheld = () => document.getElementById('sheld');
export const narrow = () => window.innerWidth < NARROW;
// the chat column as it sits without us (our own push taken back first)
let saved = null;
function unseat() { const sh = sheld(); if (sh && saved) { sh.style.marginLeft = saved.ml; sh.style.marginRight = saved.mr; sh.style.width = saved.w; sh.style.maxWidth = saved.mw; } saved = null; }
// free space beside the chat for the corner cards: { L, R } (0 = no room on that side) or null
export function room() {
    const sh = sheld();
    if (!sh) return null;
    const r = rectOf(sh), W = window.innerWidth, L = r.left, R = W - r.right;
    const l = L >= SIDE_MIN, rr = R >= SIDE_MIN;
    return l || rr ? { L: l ? L : 0, R: rr ? R : 0 } : null;
}
// -> 'drawer' (narrow screens) · 'corner' (asked for, and there is room beside the chat) · 'panel'
export function layoutNow() {
    if (narrow()) return 'drawer';
    if (P_().layout === 'corner') { unseat(); if (room()) return 'corner'; }
    return 'panel';
}
// make `need` px free on our side of the chat: the chat column moves over, and narrows only if it must.
// Only our own inline styles are touched, and they are put back exactly. -> false when it is too tight (then we lie on top)
function seat(need, left) {
    unseat();
    const sh = sheld();
    if (!sh || need <= 0) return true;
    const r = rectOf(sh), W = window.innerWidth, free = left ? r.left : W - r.right;
    if (free >= need) return true;
    const space = W - need, w = Math.min(r.width, space);
    if (w < CHAT_MIN) return false;
    saved = { ml: sh.style.marginLeft, mr: sh.style.marginRight, w: sh.style.width, mw: sh.style.maxWidth };
    const pad = Math.max(0, Math.round((space - w) / 2));
    sh.style.width = `${w}px`; sh.style.maxWidth = `${w}px`;
    sh.style.marginLeft = `${left ? need + pad : pad}px`; sh.style.marginRight = 'auto';
    return true;
}

// ── ⋯ : the rest, in one small list (「미트볼 순간」's own 🪄 entries are pressed for the person) ──
let menuEl = null, menuOff = null;
export function closeMenu() { menuEl?.remove(); menuEl = null; menuOff?.(); menuOff = null; }
const theirs = (id) => { const el = document.getElementById(id); return el ? { id, label: (el.textContent ?? '').trim() } : null; };
function moreMenu(anchor) {
    if (menuEl) { closeMenu(); return; }
    const rows = [
        ...[['mbm-launch', 'gamepad-2'], ['mbm-past', 'history'], ['mbm-must', 'megaphone']].map(([id, ico]) => { const t = theirs(id); return t ? { ico, label: t.label.replace(/^\p{Extended_Pictographic}️?\s*/u, ''), press: id } : null; }).filter(Boolean),
        ...(layoutNow() === 'corner' ? [{ ico: 'book-open', label: '기록', view: E?.reg?.has('record') ? 'app:record' : 'today' }, { ico: 'palette', label: '화면 꾸미기', view: 'pset' }, { ico: 'settings', label: '설정', view: 'set' }] : []),
        { ico: 'clipboard-list', label: '오늘 현황', view: 'today' }, { ico: 'store', label: '앱스토어', view: 'market' },
        { ico: E?.paused?.() ? 'play' : 'pause', label: cfg().paused ? '멈춤 풀기' : '전체 멈춤', act: 'pause' },
        { ico: 'eye-off', label: '패널 숨기기', act: 'hide' },
    ];
    const el = document.createElement('div');
    el.id = 'mb4-pmenu'; el.className = 'mb4-ui mb4-pmenu'; el.setAttribute('role', 'menu');
    el.innerHTML = rows.map((r) => `<button role="menuitem" ${r.press ? `data-press="${r.press}"` : r.view ? `data-view="${r.view}"` : `data-m="${r.act}"`}>${li(r.ico, 13)}<span>${esc(r.label)}</span></button>`).join('');
    document.body.append(el);
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth || 150, h = el.offsetHeight || rows.length * 28, left = cfg().side === 'left';
    if (anchor.closest('#mb4-corners')) {
        // 4.25 the corner's 「더」: a small list dropping down under the button, on the button's own side (never over the icons)
        const onLeft = r.left < window.innerWidth / 2;
        el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, onLeft ? r.left : r.right - w))}px`;
        el.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom + 6))}px`;
    } else {
        el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, left ? r.right + 6 : r.left - w - 6))}px`;
        el.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom - h))}px`;
    }
    el.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        e.stopPropagation(); closeMenu();
        if (b.dataset.press) { document.getElementById(b.dataset.press)?.click(); return; }
        if (b.dataset.view) { open(b.dataset.view); return; }
        if (b.dataset.m === 'hide') { show(false); toast('패널을 숨겼어요. 🪄 메뉴의 「😼 미트볼」로 다시 열어요.'); return; }
        if (b.dataset.m === 'pause') { cfg().paused = !cfg().paused; saveCfg(); try { E?.touch(); E?.refresh(); } catch (x) { /* next reply */ } document.dispatchEvent(new CustomEvent('mb4:update')); }
    });
    const away = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !el.contains(e.target)) closeMenu(); };
    const t = setTimeout(() => { document.addEventListener('click', away); document.addEventListener('keydown', away); }, 0);
    menuOff = () => { clearTimeout(t); document.removeEventListener('click', away); document.removeEventListener('keydown', away); };
    menuEl = el;
}
function talk(who) {
    // 「미트볼 순간」 answers by opening a talk card (and calls preventDefault); nobody answering -> the people page
    const ev = new CustomEvent('mb4:talk', { detail: { who }, cancelable: true });
    if (document.dispatchEvent(ev)) open('app:people');
}

// ── folding ──
export function setOpen(on) {
    if (narrow()) drawerOpen = !!on; else { P_().open = !!on; saveCfg(); }
    if (E) draw(E); else place();
}
export const isOpen = () => (narrow() ? drawerOpen : !!P_().open);
// on the screen at all (🪄 「😼 미트볼」 switches this)
export function show(on) { P_().show = !!on; saveCfg(); if (on && narrow()) drawerOpen = true; if (E) draw(E); }
export const shown = () => P_().show !== false;
function reveal(id) {
    if (P_().sec?.[id] === false) { P_().sec = { ...(P_().sec ?? {}), [id]: true }; saveCfg(); }
    setOpen(true);
    const sec = document.querySelector(`#mb4-panel .mb4-sec[data-sec="${id}"]`);
    try { const sc = sec?.closest('.mb4-pscroll'); if (sc && sec) { const a = sec.offsetTop - sc.offsetTop; if (a < sc.scrollTop || a + sec.offsetHeight > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, a - 4); } } catch (e) { /* no layout here */ }   // (never scrollIntoView: that may move the page itself)
    sec?.classList.add('mb4-flash'); setTimeout(() => sec?.classList.remove('mb4-flash'), 700);
}
const inWin = (e) => (e.composedPath?.() ?? []).some((n) => n?.id === 'mb4-win') || !!e.target?.closest?.('#mb4-win');
function onClick(e) {
    // the window docked inside the panel or the corners has its own handlers: a tap in it is never a panel tap
    // (the path is fixed when the tap began, so it holds even when the window redrew the button away under the finger)
    if (inWin(e)) return;
    const who = e.target.closest('[data-who]');
    if (who) {
        e.stopPropagation();
        if (who.dataset.wait) { document.dispatchEvent(new CustomEvent('mbm:open', { detail: { who: who.dataset.who } })); return; }
        talk(who.dataset.who); return;
    }
    const ra = e.target.closest('[data-radd]'), rn = e.target.closest('[data-rno]');
    if (ra || rn) { e.stopPropagation(); try { if (ra) { E.rosterAdd(ra.dataset.radd); toast(`${ra.dataset.radd}: 고정 명단에 넣었어요. 이제 기록해요.`); } else E.rosterNo(rn.dataset.rno); } catch (er) { /* the engine is gone */ } if (E) draw(E); return; }
    const nt = e.target.closest('[data-note]');
    if (nt) { e.stopPropagation(); LN.show(E, true); return; }
    const qk = e.target.closest('[data-q]');
    if (qk) { e.stopPropagation(); doQuick(qk); return; }
    const it = e.target.closest('[data-item]');
    if (it) { e.stopPropagation(); import('./bag.js').then((B) => { B.select(it.dataset.item); open('bag'); }).catch(() => open('bag')); return; }
    const act = e.target.closest('[data-act]');
    if (act) {
        e.stopPropagation();
        const a = act.dataset.act;
        if (a === 'more') moreMenu(act); else if (a === 'expand') setOpen(true); else if (a === 'collapse') setOpen(false); else if (a === 'handle') setOpen(!isOpen());
        return;
    }
    const rail = e.target.closest('[data-rail]');
    if (rail) { e.stopPropagation(); reveal(rail.dataset.rail); seen(rail.dataset.rail); return; }
    const t = e.target.closest('[data-view]');
    if (t) openFrom = t.closest('.mb4-gl') ? 'gl' : t.closest('.mb4-dk') ? 'dk' : '';
    if (t) { e.stopPropagation(); if (t.dataset.map) askMap(t.dataset.map); if (t.dataset.fname) PF.setFocus(t.dataset.fname); open(t.dataset.view); seen(t.dataset.view); return; }   // (the place line: the map opens inside where the story is)
    const m = e.target.closest('[data-more]');
    if (m) { const id = m.dataset.more; if (more.has(id)) more.delete(id); else more.add(id); if (E) draw(E); return; }
    const f = e.target.closest('[data-fold]');
    if (f) seen(f.dataset.fold);
    if (f) { const id = f.dataset.fold, now = !shut(id); P_().sec = { ...(P_().sec ?? {}), [id]: !now }; saveCfg(); f.closest('.mb4-sec')?.classList.toggle('shut', now); f.setAttribute('aria-expanded', String(!now)); }
}

// one tap on the panel (굴리기 · OOC · 메모 더하기): done in code, saved, and everything is drawn again
function doQuick(btn) {
    const what = btn.dataset.q, box = btn.closest('.mb4-sec')?.querySelector(`[data-qin="${what}"]`);
    let r = false;
    try { r = PA.quick(E, what, box?.value ?? ''); } catch (e) { console.warn('[meatball] quick', what, e); }
    if (r === 'full') { toast('메모는 8장까지예요. 메모 앱에서 정리해 주세요.'); return; }
    if (!r) { if (box) { box.focus(); toast('적을 말을 넣어 주세요.'); } return; }
    if (box) box.value = '';
    saveChat(); saveCfg();
    try { E.touch(); E.refresh(); } catch (e) { /* the next reply */ }
    draw(E);
    document.dispatchEvent(new CustomEvent('mb4:update'));
}
function onKey(e) { if (e.key !== 'Enter' || inWin(e)) return; const box = e.target.closest?.('[data-qin]'); if (!box) return; e.preventDefault(); e.stopPropagation(); const b = box.closest('.mb4-sec')?.querySelector(`[data-q="${box.dataset.qin}"]`); if (b) doQuick(b); }
// ── the elements ──
function panelBox() {
    let el = document.getElementById('mb4-panel');
    if (!el) {
        el = document.createElement('aside'); el.id = 'mb4-panel'; el.setAttribute('aria-label', '미트볼');
        el.innerHTML = `<nav class="mb4-rail" aria-label="미트볼 바로가기"></nav>
            <div class="mb4-pbody"><header class="mb4-ph"><b>미트볼</b><span class="mb4-ph-s"></span><button class="mb4-ib" data-act="collapse" aria-label="패널 접기" title="접기"></button></header>
            <div class="mb4-pscroll"></div><footer class="mb4-foot"></footer></div>`;
        el.addEventListener('click', onClick); el.addEventListener('keydown', onKey);
        document.body.append(el);
    }
    return el;
}
function handleBox(on) {
    let el = document.getElementById('mb4-handle');
    if (!on) { el?.remove(); return null; }
    if (!el) {
        el = document.createElement('button'); el.id = 'mb4-handle'; el.className = 'mb4-ui'; el.dataset.act = 'handle'; el.setAttribute('aria-label', '미트볼 패널 열기');
        el.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!isOpen()); });
        document.body.append(el);
    }
    return el;
}
function cornerBox(on) {
    let el = document.getElementById('mb4-corners');
    if (!on) { el?.remove(); return null; }
    if (!el) {
        el = document.createElement('div'); el.id = 'mb4-corners';
        el.innerHTML = '<aside class="mb4-dk" aria-label="미트볼 기능"><nav class="mb4-dkrow"></nav></aside><aside class="mb4-gl" aria-label="미트볼 한눈에"></aside>';
        el.addEventListener('click', onClick); el.addEventListener('keydown', onKey);
        document.body.append(el);
    }
    return el;
}
const footBtn = (view, ico, label) => `<button class="mb4-fb" data-view="${view}" title="${label}" aria-label="${label}">${li(ico, 14)}<small>${label}</small></button>`;
function footHtml() {
    const has = (id) => !!E?.reg?.has(id);
    return `${has('map') ? footBtn('app:map', 'map', '지도') : ''}${footBtn(has('record') ? 'app:record' : 'today', 'book-open', '기록')}${footBtn('home', 'layout-grid', '앱')}${footBtn('set', 'settings', '설정')}<button class="mb4-fb" data-act="more" title="더 보기" aria-label="더 보기">${li('ellipsis', 14)}<small>더</small></button>`;
}
// ── 4.24 «방금 바뀐 것»: what the newest read reply changed, per entry: { id: { n: '+5' | '', t: 'chip · chip' } }.
// One number when one number changed there (돈 −6.5k · 신뢰 +5); else a red dot. Opening that entry puts it away.
const CORE_OF = { scene: 'scene', map: 'scene', wallet: 'me', stats: 'me', life: 'me', custom: 'me', people: 'people', look: 'people', bonds: 'people', heart: 'people', todo: 'todo', schedule: 'todo', calendar: 'todo', bag: 'bag' };
const seenChg = new Map();   // entry id -> the reply (fingerprint) whose marks were looked at
let chgFp = '';
// the signed number a chip ends with: «💰 −6,500» -> -6500 · «신뢰 +5» -> 5 · none -> null
const chipNum = (s) => { const m = String(s ?? '').match(/([+−-])\s?(\d[\d,]*(?:\.\d+)?)\s*$/) ?? String(s ?? '').match(/([+−-])\s?(\d[\d,]*(?:\.\d+)?)/); if (!m) return null; const n = Number(m[2].replace(/,/g, '')); return Number.isFinite(n) && n ? (m[1] === '+' ? n : -n) : null; };
const fmtNum = (v) => { const n = Math.abs(v), t = n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(Math.round(n * 10) / 10); return v ? (v > 0 ? '+' : '−') + t : ''; };
export const shortNum = (s) => { const n = chipNum(s); return n == null ? '' : fmtNum(n); };
export function changed(engine = E) {
    const last = engine?.lastRead?.();
    if (!last) { chgFp = ''; return {}; }
    if (last.fp !== chgFp) { chgFp = last.fp; }
    const by = {};
    const add = (id, chip) => { (by[id] ??= []).push([k0, chip]); };
    let k0 = '';
    for (const [k, v] of last.L) {
        const app = engine.reg.ownerOf?.(k);
        if (!app) continue;
        let chip = '';
        k0 = k;
        try { chip = String(app.chip?.({ k, v: String(v) }) ?? ''); } catch (e) { chip = ''; }
        add(`a:${app.id}`, chip);
        if (CORE_OF[app.id]) add(CORE_OF[app.id], chip);
    }
    const out = {};
    for (const [id, chips] of Object.entries(by)) {
        if (seenChg.get(id) === last.fp) continue;
        // one number there (or the same kind of number more than once, added up: two spends -> one total); else a dot
        const nums = chips.filter(([, c]) => chipNum(c) != null), same = nums.length && nums.every(([k]) => k === nums[0][0]);
        const sum = same ? nums.reduce((a, [, c]) => a + chipNum(c), 0) : 0;
        out[id] = { n: same && nums.length === chips.length ? fmtNum(sum) : nums.length === 1 && chips.length === 1 ? fmtNum(chipNum(nums[0][1])) : '', t: chips.map(([, c]) => c).filter(Boolean).join(' · ') };
    }
    return out;
}
export function seen(id) {
    if (!chgFp || !id) return;
    const ids = [id];
    if (id.startsWith('app:')) { const a = id.slice(4); ids.push(`a:${a}`); if (CORE_OF[a]) ids.push(CORE_OF[a]); }
    if (id.startsWith('a:')) { const a = id.slice(2); if (CORE_OF[a]) ids.push(CORE_OF[a]); }
    if (id === 'bag') ids.push('a:bag');
    let n = 0;
    for (const x of ids) if (seenChg.get(x) !== chgFp) { seenChg.set(x, chgFp); n++; }
    if (n && E) setTimeout(() => { if (E) draw(E); }, 0);   // after the click has done its own work (the header it hit is still in place)
}
// names that do not fit under a 54px icon, said shorter (only on the folded strip)
const RAIL_NAME = { echo: '되풀이', guard: '지킴이', touch: '손길', schedule: '일정', contacts: '연락', fortune: '점집', director: '지시' };
const chgMark = (c) => (c ? `<i class="mb4-chg${c.n ? '' : ' dot'}${c.n.startsWith('−') ? ' down' : ''}" aria-hidden="true">${esc(c.n)}</i>` : '');
const chgSay = (c) => (c ? ` (방금 바뀜${c.t ? `: ${esc(c.t)}` : ''})` : '');
// folded: the five sections first (their dots say what needs a look), then every switched-on app, grouped
// 상태 · 지시 · 재미 with a thin line between the groups. An app that is off is not here. Too many: the rail scrolls.
function railHtml(ids, P) {
    const A = alerts(P, wait), left = cfg().side === 'left', L = lastPlan ?? planNow(), C = changed(), lab = !railIconOnly();
    if (LN.pending(E) && !A.people) A.people = 'acc';
    const dot = (k) => (k ? `<i class="mb4-ndot ${k}" aria-hidden="true"></i>` : '');
    const name = (t) => (lab ? `<small class="mb4-rl">${esc(t)}</small>` : '');
    const short = { scene: '시간', me: '나', people: '사람', todo: '할 일', bag: '가방' };
    const core = ids.filter((id) => SEC[id]);
    return `<button class="mb4-rb" data-act="expand" aria-label="패널 펼치기" title="펼치기">${li(left ? 'chevrons-right' : 'chevrons-left', 14)}</button><span class="mb4-rail-ln"></span>
        ${core.map((id) => `<button class="mb4-rb" data-rail="${id}" aria-label="${SEC[id][1]}${A[id] ? ' (확인할 것 있음)' : ''}${chgSay(C[id])}" title="${SEC[id][1]}${C[id]?.t ? ` · ${esc(C[id].t)}` : ''}">${li(SEC[id][0], lab ? 15 : 14)}${name(short[id])}${A[id] ? dot(A[id]) : chgMark(C[id])}</button>`).join('')}
        ${L.rail.map((g) => `<span class="mb4-rail-ln" data-group="${g.id}" title="${g.name}"></span><div class="mb4-rail-g" role="group" aria-label="${g.name} 앱" data-group="${g.id}">${g.apps.map((id) => { const c = C[`a:${id}`]; return `<button class="mb4-rb mb4-rb-app" data-view="app:${esc(id)}" data-app="${esc(id)}" aria-label="${esc(appName(id))}${chgSay(c)}" title="${esc(appName(id))}${c?.t ? ` · ${esc(c.t)}` : ''}">${PA.appIcon(E, id, lab ? 15 : 14)}${name(RAIL_NAME[id] ?? appName(id))}${chgMark(c)}</button>`; }).join('')}</div>`).join('')}
        <span class="mb4-rail-sp"></span><button class="mb4-rb" data-view="home" aria-label="앱" title="앱">${li('layout-grid', 14)}${name('앱')}</button><button class="mb4-rb" data-act="more" aria-label="더 보기" title="더 보기">${li('ellipsis', 14)}${name('더')}</button>`;
}
const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };

// ── 4.23 the window is attached to where it was opened from ──
//   corner layout : the section's card grows in place into the window (same column, same outer edge, the column's
//                   whole height); the other cards of that column fold to their one-line headers above and below it
//   edge panel    : flush against the panel's inner edge, full height — a second column of the panel
//   drawer        : inside the drawer, in place of the panel's content (‹ leads back)
// The window element is src/ui/win.js's; this file only decides where it sits. `dock` is null while no window is open.
export const WIN_W = 320, WIN_CO = 280;
let dock = null, openFrom = '';   // 4.25 'gl': opened from the glance card (the window sits on that side) · 'dk' · ''
// the window leaves the corner layout: its sheet sizes and classes go
const loose = (el) => { el.classList.remove('mb4-in-corner', 'mb4-dock', 'mb4-in-drawer', 'mb4-sheet'); for (const k of ['width', 'top', 'bottom', 'left', 'right']) el.style[k] = ''; };   // { el, view, sec }
// which panel entry a window address belongs to (the card that grows): -> a section id, or 'foot'
const VIEW_SEC = { bag: 'bag', mascot: 'me', 'app:scene': 'scene', 'app:map': 'scene', 'app:people': 'people', 'app:todo': 'todo', 'app:schedule': 'todo', 'app:life': 'me', 'app:stats': 'me', 'app:wallet': 'me', 'app:bag': 'bag' };
export function secOf(view, L = lastPlan ?? planNow()) {
    const v = String(view ?? '');
    if (v.startsWith('app:')) {
        const id = v.slice(4);
        if (L.shown.includes(`a:${id}`)) return `a:${id}`;
        for (const g of L.shown) if (g.startsWith('g:') && L.rows[g]?.includes(id)) return g;
    }
    return VIEW_SEC[v] ?? 'foot';
}
// called by the window when it opens (and with null when it is put away). -> 'corner' | 'panel' | 'drawer' | 'float'
export function attach(el, view = '') {
    if (!el) { const was = dock; dock = null; if (was) { loose(was.el); if (was.el.parentElement !== document.body) document.body.append(was.el); if (E && shown()) draw(E); } return ''; }
    if (!E || !shown()) { dock = null; loose(el); if (el.parentElement !== document.body) document.body.append(el); return 'float'; }
    // the same window asked for again from elsewhere keeps its side; a new one goes where it was asked from
    const from = openFrom || (dock && dock.view === view ? dock.from : '') || 'dk'; openFrom = '';
    dock = { el, view, sec: secOf(view), from };
    if (narrow()) drawerOpen = true;
    draw(E);
    return dockMode();
}
export const dockMode = () => (!dock ? '' : dock.el.classList.contains('mb4-in-corner') ? 'corner' : dock.el.classList.contains('mb4-in-drawer') ? 'drawer' : dock.el.classList.contains('mb4-dock') ? 'panel' : 'float');
export const docked = () => dock;
// 4.24 how wide a window may be in the corner layout: the free space beside the chat, up to WIN_MAX (never narrower than a card)
export const WIN_MAX = 560, MAP_MIN = 640, MAP_MAX = 960, WIN_MIN_H = 300;
// windows that open as a big sheet over their side (and a little of the chat) instead of growing in their column
export const SHEET = new Set(['app:map']);
export const isSheet = (view) => SHEET.has(String(view ?? '').split('?')[0]);
// Pure: the sizes of the corner layout. -> { cw (a card's width), ww (a window's width), sheet: { w } }
//   gap = free space on that side, other = free space on the other side (0 = none), W = the screen's width
export function cornerSizes(gap, other, W) {
    const cw = Math.max(0, Math.min(CORNER_MAX, gap - EDGE * 2));
    const ww = Math.max(cw, Math.min(WIN_MAX, gap - EDGE * 2));
    const cap = Math.max(cw, Math.min(MAP_MAX, W - EDGE * 2 - (other ? other : 0)));
    return { cw, ww, sheet: Math.min(cap, Math.max(MAP_MIN, gap - EDGE * 2)) };
}
const topLine = () => Math.round((document.getElementById('top-settings-holder') ?? document.getElementById('top-bar'))?.getBoundingClientRect().bottom ?? 0) + 8;
// Some themes put a transform or zoom on the page, which moves "fixed" boxes: after drawing, each column is nudged
// back so its outer edge is exactly EDGE px from the screen's edge (measured, not assumed).
function onScreen(a, left) {
    const r = a.getBoundingClientRect?.();
    if (!r || !r.width) return;
    const W = window.innerWidth, off = left ? EDGE - r.left : r.right - (W - EDGE);
    if (Math.abs(off) > 0.5) { const k = left ? 'left' : 'right', now = parseFloat(a.style[k]) || 0; a.style[k] = `${Math.round(now + off)}px`; }
}
// ── 4.25 「모서리형」: 하는 곳 (icon row + one window slot) and 보는 곳 (one-line numbers) — see src/core/dockplan.js ──
const onIds = () => appsOn().map((a) => a.id);
export const dockNow = () => DK.dockApps(onIds(), P_());
export const glanceNow = () => DK.glanceRows(onIds(), P_());
// is the window open on this icon's address?
const isAt = (view) => !!dock && String(dock.view ?? '').split('?')[0] === view;
// the change mark for an icon or a glance row
const ICON_CHG = { people: ['people', 'a:people'], bag: ['bag', 'a:bag'], map: ['a:map'], wallet: ['a:wallet'] };
const iconChg = (C, app) => (ICON_CHG[app] ?? [`a:${app}`]).map((k) => C[k]).find(Boolean) ?? null;
const GL_CHG = { when: ['scene', 'a:scene'], me: ['a:life', 'a:stats'], cash: ['a:wallet'], with: ['people'], todo: ['todo'] };
const SHORT = { director: '지시', contacts: '연락', schedule: '일정', fortune: '점집', people: '인물', choices: '선택지' };
function dockRowHtml(C) {
    const btn = (view, ico, name, c = null, extra = '') => `<button class="mb4-dki${isAt(view) ? ' on' : ''}" data-view="${esc(view)}"${extra} aria-label="${esc(name)}${chgSay(c)}" aria-pressed="${isAt(view)}" title="${esc(name)}${c?.t ? ` · ${esc(c.t)}` : ''}"><span class="mb4-dki-c">${ico}${chgMark(c)}</span><small>${esc(name)}</small></button>`;
    const apps = dockNow().map((id) => btn(DK.iconView(id), PA.appIcon(E, id, 17), SHORT[id] ?? appName(id), iconChg(C, id), ` data-app="${esc(id)}"`));
    return `${apps.join('')}<button class="mb4-dki" data-view="home" aria-label="앱 (모든 기능)" title="앱 · 모든 기능"><span class="mb4-dki-c">${li('layout-grid', 17)}</span><small>앱</small></button><button class="mb4-dki" data-act="more" aria-label="더 보기" title="기록 · 설정 · 꾸미기"><span class="mb4-dki-c">${li('ellipsis', 17)}</span><small>더</small></button>`;
}
const miniBar = (b) => `<span class="mb4-glb${tone(b.pct)}" title="${esc(`${b.name} ${Math.round(b.v)}`)}"><small>${esc(b.name)}</small><i role="img" aria-label="${esc(`${b.name} ${b.pct}%`)}"><b style="width:${b.pct}%"></b></i><em>${esc(String(Math.round(b.v)))}</em></span>`;
// one glance row -> its inside ('' = nothing to show yet: the row is left out)
function glanceBody(id, P) {
    if (id === 'when') {
        const p = P.place; if (!p) return '';
        const tod = p.tod ? TOD_KO[p.tod] ?? p.tod : '', bits = [tod, p.date, p.full ? p.name : ''].filter(Boolean);
        return bits.length ? `${li(TOD_LI[p.tod] ?? 'clock', 14)}<span class="mb4-glt" title="${esc([tod, p.date, p.full].filter(Boolean).join(' · '))}">${bits.map((x, i) => (i ? `<small>· </small>${esc(x)}` : `<b>${esc(x)}</b>`)).join(' ')}</span>` : '';
    }
    if (id === 'me') {
        const all = vitals(P.me).slice(0, 2);
        return all.length ? `${li('user', 14)}<span class="mb4-glbars">${all.map(miniBar).join('')}</span>` : '';
    }
    if (id === 'cash') {
        const c = P.me?.cash; if (c == null) return '';
        return `${li('coins', 14)}<span class="mb4-glt"><b>${fmt(c)}</b></span>`;
    }
    if (id === 'with') {
        const ppl = (P.people ?? []).slice(0, 3); if (!P.place) return '';
        if (!ppl.length) return `${li('users', 14)}<span class="mb4-glt"><small>지금은 혼자예요</small></span>`;
        const more = (P.people?.length ?? 0) - ppl.length;
        return `${li('users', 14)}<span class="mb4-glfaces">${ppl.map((m) => face(m.name, 20)).join('')}</span><span class="mb4-glt" title="${esc((P.people ?? []).map((m) => m.name).join(', '))}">${esc(ppl[0].name)}${ppl.length > 1 || more > 0 ? `<small> 외 ${ppl.length - 1 + Math.max(0, more)}</small>` : ''}</span>`;
    }
    if (id === 'todo') {
        const q = (P.quests ?? []).filter((x) => x.n >= 0); if (!P.quests) return '';
        if (!q.length) return `${li('list-todo', 14)}<span class="mb4-glt"><small>약속 없음</small></span>`;
        const top = q[0];
        return `${li('list-todo', 14)}<span class="mb4-glt" title="${esc(q.map((x) => x.what).join(' · '))}">${top.tag ? `<i class="mb4-chip${top.late ? ' bad' : ''}">${esc(top.tag)}</i> ` : ''}${esc(top.what)}</span>${q.length > 1 ? `<small class="mb4-gln">+${q.length - 1}</small>` : ''}`;
    }
    return '';
}
// people the story put in the scene who are not on the fixed roster: offered with one tap (never saved until then)
function outHtml() {
    let out = []; try { out = E?.outside?.() ?? []; } catch (e) { out = []; }
    return out.length ? `<div class="mb4-pout mb4-glout" role="group" aria-label="명단 밖 사람">${li('user-plus', 11)}<small>명단 밖</small>${out.map((n) => `<span class="mb4-pout-n"><button class="mb4-chipbtn" data-radd="${esc(n)}" title="${esc(n)}을(를) 고정 명단에 넣어요. 그때부터 기록해요" aria-label="${esc(n)} 명단에 넣기">${esc(n)} ${li('plus', 10)}</button><button class="mb4-ib mb4-pout-x" data-rno="${esc(n)}" title="다시 묻지 않기" aria-label="${esc(n)} 다시 묻지 않기">${li('x', 10)}</button></span>`).join('')}</div>` : '';
}
function glanceHtml(P, C) {
    const on = onIds();
    return glanceNow().map((id) => {
        const body = glanceBody(id, P); if (!body) return '';
        const c = GL_CHG[id].map((k) => C[k]).find(Boolean) ?? null, view = DK.glanceView(id, on), name = DK.GLANCE.find((g) => g[0] === id)[1];
        return `<button class="mb4-glr${isAt(view) ? ' on' : ''}" data-view="${esc(view)}" data-gl="${id}" aria-label="${esc(name)} 열기${chgSay(c)}">${body}${c ? chgMark(c).replace('mb4-chg', 'mb4-chg in') : ''}</button>${id === 'with' ? outHtml() : ''}`;
    }).join('');
}
// a window's address -> the app it belongs to (for the 📌 in its title bar): '' when it is not an app's window
export function pinApp(view) { const v = String(view ?? '').split('?')[0]; const a = v === 'bag' ? 'bag' : v.startsWith('app:') ? v.slice(4) : ''; return a && E?.reg?.has(a) ? a : ''; }
export const pinned = (app) => DK.inDock(app, onIds(), P_());
export function pinToggle(app) { if (!app) return false; cfg().panel = DK.toggleDock(P_(), app, onIds()); saveCfg(); if (E) draw(E); return pinned(app); }
function drawCorners(wide, P) {
    const el = cornerBox(true);
    el.className = 'mb4-ui mb4-corners';
    const top = topLine(), H = window.innerHeight, W = window.innerWidth, C = changed(), sides = DK.sidesOf(wide, P_());
    const dk = el.querySelector('.mb4-dk'), gl = el.querySelector('.mb4-gl'), row = dk.querySelector('.mb4-dkrow');
    const dl = sides.dock === 'l', gL = sides.glance === 'l', same = sides.dock === sides.glance;
    const gap = dl ? wide.L : wide.R, other = dl ? wide.R : wide.L;
    const slot = DK.slotSize(gap, H, top, P_().win === 'l' ? 'l' : 'm', EDGE), cw = Math.max(0, Math.min(CORNER_MAX + 28, (gL ? wide.L : wide.R) - EDGE * 2));
    // 보는 곳
    setHtml(gl, glanceHtml(P, C));
    gl.hidden = !gl.children.length;
    Object.assign(gl.style, { width: `${same ? slot.w : cw}px`, top: `${top}px`, left: gL ? `${EDGE}px` : '', right: gL ? '' : `${EDGE}px` });
    gl.classList.toggle('mb4-left', gL);
    // 하는 곳: the row, then (a window open) the window in its slot
    setHtml(row, dockRowHtml(C));
    // too many icons for one row at full size: a little narrower first (a second row only when even that does not fit)
    row.classList.toggle('tight', row.children.length * 41 + 14 > slot.w);
    const dTop = same && !gl.hidden ? top + (gl.offsetHeight || 0) + GAP : top;
    Object.assign(dk.style, { width: `${slot.w}px`, top: `${dTop}px`, left: dl ? `${EDGE}px` : '', right: dl ? '' : `${EDGE}px` });
    dk.classList.toggle('mb4-left', dl);
    const rowH = row.offsetHeight || 0;
    // 4.25 a window opened from the glance card sits under it, on that side (same width and height as every window)
    const onGl = !!dock && dock.from === 'gl' && !gl.hidden && !same;
    const hostLeft = onGl ? gL : dl, hostGap = onGl ? (gL ? wide.L : wide.R) : gap;
    const sTop = onGl ? top + (gl.offsetHeight || 0) + GAP : dTop + rowH + GAP;
    const slotW = onGl ? DK.slotSize(hostGap, H, top, P_().win === 'l' ? 'l' : 'm', EDGE).w : slot.w;
    const h = Math.max(200, Math.min(slot.h, H - sTop - EDGE));
    if (dock) {
        const sheet = isSheet(dock.view);
        dock.el.classList.remove('mb4-dock', 'mb4-in-drawer'); dock.el.classList.add('mb4-in-corner'); dock.el.classList.toggle('mb4-sheet', sheet); dock.el.classList.toggle('mb4-left', hostLeft);
        if (sheet) {
            // a map: a big sheet under the row (or the glance card), as wide as a map needs (a little over the chat), to the bottom edge
            const S = cornerSizes(hostGap, same ? 0 : (hostLeft ? wide.R : wide.L), W);
            Object.assign(dock.el.style, { width: `${Math.max(slotW, S.sheet)}px`, height: '', top: `${sTop}px`, bottom: `${EDGE}px`, left: hostLeft ? `${EDGE}px` : '', right: hostLeft ? '' : `${EDGE}px` });
            if (dock.el.parentElement !== el) el.append(dock.el);
        } else {
            Object.assign(dock.el.style, { width: `${slotW}px`, height: `${h}px`, top: '', bottom: '', left: '', right: '' });
            if (onGl) { if (dock.el.parentElement !== el) el.append(dock.el); Object.assign(dock.el.style, { position: 'absolute', top: `${sTop}px`, left: hostLeft ? `${EDGE}px` : '', right: hostLeft ? '' : `${EDGE}px` }); }
            else { dock.el.style.position = ''; if (dock.el.parentElement !== dk || dock.el.previousElementSibling !== row) row.after(dock.el); }
        }
    }
    onScreen(dk, dl); if (!gl.hidden) onScreen(gl, gL);
    return Math.max(slot.w, cw) + EDGE * 2;
}
// classes, the push, and where the mini window may sit (--mb4-edge on <body>)
function place(html = null, P = lastPick ?? {}) {
    const lay = layoutNow(), left = cfg().side === 'left', b = document.body;
    b.classList.add('mb4-panel-on', 'mb4-hud-on');   // (mb4-hud-on: what 「미트볼 순간」 looks for to keep its own status cards away)
    let edge = 0;
    if (lay === 'corner') {
        document.getElementById('mb4-panel')?.remove(); handleBox(false);
        edge = drawCorners(room(), P);
        document.getElementById('mb4-corners')?.classList.toggle('mb4-dense', P_().dense === true);
    } else {
        cornerBox(false);
        const el = panelBox(), drawer = lay === 'drawer', on = isOpen();
        RAIL = railIconOnly() ? RAIL_ICON : RAIL_LABEL;
        el.className = `mb4-ui mb4-panel ${left ? 'mb4-left' : 'mb4-right'} ${on ? 'is-open' : 'is-rail'}${railIconOnly() ? '' : ' mb4-rlab'}${drawer ? ' mb4-drawer' : ''}${P_().mode === 'push' && !drawer ? ' mb4-push' : ''}${P_().dense === true ? ' mb4-dense' : ''}`;
        const ids = Object.keys(html ?? {});
        if (html) {
            setHtml(el.querySelector('.mb4-rail'), railHtml(ids, P));
            fill(el.querySelector('.mb4-pscroll'), ids, html);
            el.querySelector('.mb4-pscroll').classList.toggle('mb4-empty', !ids.length);
            if (!ids.length) { if (!el.querySelector('.mb4-pnone')) el.querySelector('.mb4-pscroll').insertAdjacentHTML('beforeend', `<p class="mb4-none mb4-pnone">${chatKey() ? '아래 「앱」에서 쓸 기능을 켜면 여기 보여요.' : '채팅을 열면 여기 보여요.'}</p>`); } else el.querySelector('.mb4-pnone')?.remove();
            setHtml(el.querySelector('.mb4-foot'), footHtml());
            setHtml(el.querySelector('[data-act="collapse"]'), li(drawer ? 'x' : left ? 'chevrons-left' : 'chevrons-right', 14));
            el.querySelector('.mb4-ph-s').textContent = E?.paused?.() ? '멈춤' : E?.busy ? '읽는 중…' : '';
        }
        if (dock) {
            // the window: inside the drawer (in place of the panel's content), or flush against the panel's inner edge
            loose(dock.el); dock.el.classList.toggle('mb4-in-drawer', drawer); dock.el.classList.toggle('mb4-dock', !drawer); dock.el.classList.toggle('mb4-left', left);
            // a map beside the edge panel: wide enough to read (it lies over part of the chat)
            if (!drawer && isSheet(dock.view)) { dock.el.classList.add('mb4-sheet'); dock.el.style.width = `${Math.max(WIN_W, Math.min(MAP_MAX, Math.max(MAP_MIN, Math.round(window.innerWidth * 0.42)), window.innerWidth - (on ? WIDE : RAIL) - 8))}px`; }
            const home = drawer ? el : document.body;
            if (dock.el.parentElement !== home) home.append(dock.el);
        }
        el.classList.toggle('mb4-has-win', !!dock);
        if (drawer) {
            unseat();
            const h = handleBox(true); h.className = `mb4-ui ${left ? 'mb4-left' : 'mb4-right'}${on ? ' is-open' : ''}`;
            setHtml(h, `${li(on ? 'x' : 'cat', 14)}${!on && Object.values(alerts(P, wait)).some(Boolean) ? '<i class="mb4-ndot acc"></i>' : ''}`);
            h.setAttribute('aria-expanded', String(on));
        } else {
            handleBox(false);
            // the rail always keeps its own strip free; unfolded it lies on the chat (덮기) or moves the chat over (밀기)
            // (밀기 with a window attached: the chat makes room for both when it can; else the window lies on the chat)
            const push = P_().mode === 'push', mine = on && push ? WIDE : RAIL, both = dock && push ? (on ? WIDE : RAIL) + WIN_W : 0;
            if (!(both && seat(both, left)) && !seat(mine, left) && mine > RAIL) seat(RAIL, left);
            edge = on ? WIDE : RAIL;
        }
    }
    b.style.setProperty('--mb4-edge', `${edge}px`);
    b.classList.toggle('mb4-edge-left', left);
    return lay;
}

// ── what changed with the newest reply flies up from its section for a moment ──
const FLY = { me: 'me', people: 'people', todo: 'todo', bag: 'bag' };
function fly(list) {
    list.forEach((c, n) => {
        const GLF = { me: '[data-gl="cash"], [data-gl="me"]', people: '[data-gl="with"], .mb4-dki[data-app="people"]', todo: '[data-gl="todo"]', bag: '.mb4-dki[data-app="bag"]' };
        const host = document.querySelector(`.mb4-sec[data-sec="${FLY[c.slot] ?? 'me'}"]`) ?? document.querySelector(`#mb4-corners :is(${GLF[c.slot] ?? GLF.me})`) ?? document.querySelector('#mb4-panel .mb4-rail') ?? document.getElementById('mb4-handle');
        if (!host || host.closest('.is-rail') || host.closest('.mb4-drawer:not(.is-open)')) return;
        const chip = document.createElement('span');
        chip.className = `mb4-fly ${c.tone}`; chip.textContent = c.text.replace(/\p{Extended_Pictographic}️?\s*/gu, '').trim() || c.text; chip.style.animationDelay = `${n * 0.15}s`;
        host.append(chip);
        chip.addEventListener('animationend', () => chip.remove());
        setTimeout(() => chip.remove(), 2400 + n * 150);   // a hidden tab never ends its animation
    });
}
function watchChanges(s, me) {
    const snap = snapshot(s, me), chat = chatKey(), e = E.log().at(-1);
    const key = e ? `${e.i}|${JSON.stringify(e.L)}|${JSON.stringify(e.fixed ?? [])}` : '', i = e?.i ?? -1;
    // only the newest reply: not right after a chat switch, not when an older reply was read again
    if (prev && chat === prevChat && key !== prevKey && i >= prevI) {
        const list = changes(prev, snap);
        if (list.length) {
            const m = moodOf(list);
            if (m) { mood = m; moodUntil = Date.now() + 6000; clearTimeout(moodT); moodT = setTimeout(() => { if (E) draw(E); }, 6100); }
            (globalThis.requestAnimationFrame ?? setTimeout)(() => fly(list));
        }
    }
    if (chat !== prevChat || key !== prevKey) { prev = snap; prevKey = key; prevChat = chat; prevI = i; }
    else prev = snap;
}

export function draw(engine) {
    E = engine;
    if (!E) return;
    if (!shown()) { clear(); return; }
    if (!cashOf && E.reg.has('wallet')) import('../apps/wallet.js').then((m) => { cashOf = m.cashOf; if (E) draw(E); }).catch(() => {});
    if (!watching) {
        watching = true;
        window.addEventListener('resize', onLayout);
        // the chat column changed its width without the window changing (a theme slider, a pinned drawer)
        try { const sh = sheld(); if (sh && typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(onLayout); ro.observe(sh); } } catch (e) { ro = null; }
        document.addEventListener('mb4:win', onWin);
        document.addEventListener('click', onAway);
        window.addEventListener('scroll', straighten, true);
    }
    if (!heard) { heard = true; document.addEventListener('mbm:waiting', onWait); setTimeout(() => document.dispatchEvent(new CustomEvent('mb4:hud-ready')), 0); }
    let s = {}, x = {}, html = {}, P = {};
    try {
        loadFaces();
        if (chatKey()) { ({ s, x } = gather()); P = pick(s, x); P.who = x.me; }
        lastPick = P;
        html = sectionsHtml(P, s);
    } catch (e) { console.warn('[meatball] panel', e); html = null; }   // what was on the screen stays there
    try { place(html, P); } catch (e) { console.warn('[meatball] panel layout', e); }
    try { if (chatKey()) watchChanges(s, x.me); } catch (e) { /* nothing flies this time */ }
    try { if (chatKey()) LN.show(E); else LN.close(); } catch (e) { /* the row in 사람 still leads to it */ }
}
// The page itself must never stay scrolled sideways: SillyTavern keeps <body> from scrolling, but a focus or a
// scroll-into-view inside something wide can still nudge it — and then its centred dialogs are cut off at one side.
// Only <html> and <body> are looked at, only their sideways offset, and only while the panel is on the screen.
function straighten(e) {
    const t = e?.target;
    if (t && t !== document && t !== window && t !== document.documentElement && t !== document.body) return;
    for (const el of [document.documentElement, document.body]) if (el && el.scrollLeft) el.scrollLeft = 0;
}
function onLayout() { if (resizeT) return; resizeT = setTimeout(() => { resizeT = 0; if (E) draw(E); }, 150); }
// the mini window opened on a narrow screen: it lives inside the drawer, so the drawer comes out
function onWin(e) { if (e.detail?.open && narrow() && !drawerOpen) { drawerOpen = true; if (E) draw(E); } }
// a tap beside the open drawer puts it away (the chat is underneath)
function onAway(e) {
    if (!drawerOpen || !narrow()) return;
    const t = e.target;
    if (t && !t.isConnected) return;   // a button that redrew itself on this tap («+N 더 보기»): it was inside
    if (t?.closest?.('#mb4-panel, #mb4-handle, #mb4-pmenu, #mb4-win, .mb4-pop, #extensionsMenu, #mb4-launch')) return;
    drawerOpen = false; if (dock) document.dispatchEvent(new CustomEvent('mb4:win-close')); if (E) draw(E);
}
function clear() {
    // a window docked in the panel goes with it (left floating it would keep the docked kind and never close by a tap beside it)
    if (dock) { const el = dock.el; dock = null; loose(el); if (el.isConnected && el.parentElement !== document.body) document.body.append(el); document.dispatchEvent(new CustomEvent('mb4:win-close')); }
    for (const id of ['mb4-panel', 'mb4-handle', 'mb4-corners']) document.getElementById(id)?.remove();
    closeMenu(); unseat(); LN.close();
    document.body.classList.remove('mb4-panel-on', 'mb4-hud-on', 'mb4-edge-left'); document.body.style.removeProperty('--mb4-edge');
}
export function unmount() {
    clear();
    if (watching) { window.removeEventListener('resize', onLayout); ro?.disconnect(); ro = null; clearTimeout(resizeT); resizeT = 0; document.removeEventListener('mb4:win', onWin); document.removeEventListener('click', onAway); window.removeEventListener('scroll', straighten, true); watching = false; }
    if (heard) { document.removeEventListener('mbm:waiting', onWait); heard = false; wait = { who: '', type: '' }; }
    clearTimeout(moodT); prev = null; prevKey = ''; prevChat = ''; prevI = -1; mood = ''; E = null; drawerOpen = false;
}
