// Built into Meatball 4 (was a separately installed app). Fetched only when switched on.
import { nowBy } from '../core/plan.js';
import { tick as clockTick, newClock } from '../core/clock.js';
import { geoPrompt, parseGeo, geoText, matcher } from '../ui/mapgeo.js';
import * as big from '../ui/bigico.js';
import { li } from '../ui/lico.js';
import * as CM from '../ui/citymap.js';
import { take as takeFocus } from '../ui/mapfocus.js';
//
// 🗺 Map (4.23, drawn again from nothing): two levels, switched by 「전체」 / 「<여기> 안」.
//   전체 — a flat street grid: every place is a badge on its own block (it keeps that block for ever; new places take
//          the nearest free block where they belong and the grid grows — src/ui/citymap.js), districts are tinted
//          groups of blocks, far places leave at the edge on a dashed way with the vehicle and the time, a numbered legend.
//   안   — the building as a floor plan: floors side by side, rooms as coloured zones, a star where I am.
// Drawing only: opening or looking at the map never calls a model (only the 「지리 분석」 button does, once, when pressed).
// It WATCHES what 🧭 Scene records (loc · with · time), so its history is folded from the chat like every other
// record: swipe, delete or edit a reply and the map follows.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, Math.max(1, n - 1))}…` : t; };
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const R = (v) => Math.round(v * 100) / 100;
const segs = (loc) => String(loc ?? '').split('>').map((x) => x.trim()).filter(Boolean);
const pairKey = (a, b) => [a, b].sort().join('|');
const MAX_PLACES = 80;

// ───── kinds of place (second generation's list) ─────
const PLACE_KINDS = { home: '🏠', shop: '🛒', food: '🍜', bath: '🛁', work: '💼', street: '🛣️', school: '🏫', other: '📍' };
const KIND_KO = { home: '집', shop: '가게', food: '먹는 곳', bath: '씻는 곳', work: '일터', street: '길 · 바깥', school: '학교', other: '그 밖' };
const KIND_RE = [
    ['bath', /bath|spa|shower|hot spring|sauna|목욕|욕실|온천|사우나/i],
    ['school', /school|academy|library|classroom|college|university|campus|학교|학원|도서관|교실|대학/i],
    ['food', /cafe|café|coffee|restaurant|diner|inn\b|tavern|pub\b|bar\b|bakery|kitchen|canteen|식당|카페|주점|술집|빵집|부엌|주방/i],
    ['shop', /shop|store|market|mall|boutique|stall|pharmacy|가게|상점|시장|마트|편의점|약국/i],
    ['work', /office|company|guild|workshop|studio|factory|station house|headquarters|hospital|clinic|회사|사무|공방|공장|병원|본부/i],
    ['home', /home|house|apartment|flat\b|cottage|cabin|dorm|bedroom|living room|mansion|집|아파트|자취방|기숙사|침실|거실|저택/i],
    ['street', /street|road|alley|avenue|square|plaza|bridge|park\b|harbor|harbour|pier|dock|forest|field|beach|path|gate|거리|골목|광장|다리|공원|항구|숲|들판|해변|길/i],
];
const guessKind = (name) => KIND_RE.find(([, re]) => re.test(name))?.[0] ?? 'other';

// ───── story time (the same counting 🧭 Scene uses, so "today" means the same day) ─────
function tick(S, k, v, i) { clockTick(S, k, v, i); }

// ───── which station a "big place > smaller place > room" line means ─────
// three or more parts: the second is the station, the first its district, the rest a room inside.
// two parts: "station > room" when the first is already a station, else "district > station".
function stationOf(S, loc) {
    const p = segs(loc);
    if (!p.length) return null;
    if (p.length === 1) return { name: p[0], area: S.P[norm(p[0])]?.area ?? '', room: '' };
    if (p.length === 2 && S.P[norm(p[0])]) return { name: p[0], area: S.P[norm(p[0])].area ?? '', room: p[1] };
    return { name: p[1], area: p[0], room: p.slice(2).join(' › ') };
}

const names = (v) => String(v).split(/[,，、]/).map((x) => x.trim()).filter((x) => x && x.length <= 40);
function sawAt(S, who, key, i, carried = false) {
    if (!key || !who) return;
    const old = S.seen[who];
    if (old?.at === key) { old.day = S.day; old.i = i; return; }
    S.seen[who] = { at: key, day: S.day, i, ...(carried && old ? { was: { at: old.at, day: old.day, i: old.i } } : {}) };
    const P = S.P[key]; if (P) P.ppl[who] = (P.ppl[who] ?? 0) + 1;
}
// someone who was only carried along by a move in this same reply, and then turns out not to be here
function unsee(S, who, i) {
    const s = S.seen[who];
    if (!s || s.i !== i || !s.was) return;
    const P = S.P[s.at]; if (P?.ppl[who]) { P.ppl[who] -= 1; if (!P.ppl[who]) delete P.ppl[who]; }
    S.seen[who] = s.was;
}

// the map is full: the least visited place, longest ago, makes room (never where we are now)
function evict(S) {
    const out = Object.entries(S.P).filter(([k]) => k !== S.cur).sort((a, b) => (a[1].n - b[1].n) || ((a[1].i ?? 0) - (b[1].i ?? 0)))[0]?.[0];
    if (!out) return;
    delete S.P[out];
    for (const e of Object.keys(S.E)) if (e.split('|').includes(out)) delete S.E[e];
    S.route.list = S.route.list.filter((k) => k !== out);
    for (const [who, x] of Object.entries(S.seen)) if (x.at === out) delete S.seen[who];
}
function reduce(S, { k, v, i }) {
    if (k === 'time' || k === 'date') { tick(S, k, v, i); return; }
    if (k === 'mood') { const P = S.P[S.cur]; if (P) P.mood = clip(v, 40); return; }
    if (k === 'loc') {
        const st = stationOf(S, v); if (!st) return;
        const key = norm(st.name);
        let P = S.P[key];
        if (!P) { if (Object.keys(S.P).length >= MAX_PLACES) evict(S); P = S.P[key] = { name: clip(st.name, 60), area: clip(st.area, 60), n: 0, first: S.day, last: S.day, i, rooms: {}, ppl: {} }; }
        if (st.area && !P.area) P.area = clip(st.area, 60);
        if (S.cur !== key) {
            P.n += 1;
            if (S.cur && S.P[S.cur]) { const e = pairKey(S.cur, key); S.E[e] = (S.E[e] ?? 0) + 1; }
            if (S.route.day !== S.day) S.route = { day: S.day, list: S.cur ? [S.cur] : [] };
            if (S.route.list.at(-1) !== key) S.route.list.push(key);
            if (S.route.list.length > 12) S.route.list.shift();
            S.cur = key;
            for (const n of S.with) sawAt(S, n, key, i, true);   // whoever is with you came along
        }
        P.last = S.day; P.i = i;
        S.room = clip(st.room, 60);
        if (S.room) { P.rooms[S.room] = (P.rooms[S.room] ?? 0) + 1; const ks = Object.keys(P.rooms); if (ks.length > 40) delete P.rooms[ks[0]]; }
        return;
    }
    if (k === 'with') {
        const t = String(v).trim(), before = S.with;
        if (/^=?\s*\(?\s*(?:none|nobody|no one|alone|empty|-)?\s*\)?\s*$/i.test(t)) S.with = [];
        else if (t.startsWith('=')) S.with = names(t.slice(1)).filter((n) => !/^\(?(?:none|nobody|no one)\)?$/i.test(n)).slice(0, 12);
        else {
            S.with = [...S.with];
            for (const part of t.split(/\s*[;/]\s*|\s+(?=[+-])/)) {
                const n = part.slice(1).trim();
                if (part.startsWith('+') && n && !S.with.includes(n)) S.with.push(n);
                if (part.startsWith('-')) S.with = S.with.filter((x) => x !== n);
            }
        }
        for (const n of before) if (!S.with.includes(n)) unsee(S, n, i);
        for (const n of S.with) sawAt(S, n, S.cur, i);
    }
}

// the shortest way over joined places: -> [from, …, to] ([] when there is none)
function route(adj, from, to) {
    if (!from || !to || from === to || !adj.has(from)) return [];
    const prev = new Map([[from, null]]), q = [from];
    while (q.length) { const c = q.shift(); if (c === to) break; for (const n of adj.get(c) ?? []) if (!prev.has(n)) { prev.set(n, c); q.push(n); } }
    if (!prev.has(to)) return [];
    const out = []; for (let c = to; c; c = prev.get(c)) out.unshift(c); return out;
}

// ═════ what the screen shows, worked out from the record + what the person set by hand ═════
// st (this chat): kind{} note{} photo{} hide[] pins[]|null links[] cuts[] extra[] geo{} grid{} (the blocks: src/ui/citymap.js) far[]
function model(S, env, st) {
    const hide = new Set(st.hide ?? []), cuts = new Set(st.cuts ?? []);
    const all = Object.entries(S.P).map(([key, p]) => ({ key, name: p.name, area: p.area, visits: p.n, first: p.first, last: p.last, i: p.i, rooms: Object.keys(p.rooms), roomN: p.rooms, ppl: p.ppl, mood: p.mood ?? '' }));
    for (const n of st.extra ?? []) if (!S.P[norm(n)]) all.push({ key: norm(n), name: n, area: st.extraArea?.[norm(n)] ?? '', visits: 0, first: 0, last: 0, i: -1, rooms: [], roomN: {}, ppl: {} });
    const places = all.filter((p) => !hide.has(p.key) || p.key === S.cur);
    const byKey = new Map(places.map((p) => [p.key, p]));
    const link = (a, b) => { const A = byKey.get(a), B = byKey.get(b); if (A && B && A !== B && !cuts.has(pairKey(a, b))) { if (!(A.near ??= []).includes(B.name)) A.near.push(B.name); if (!(B.near ??= []).includes(A.name)) B.near.push(A.name); } };
    for (const e of Object.keys(S.E)) { const [a, b] = e.split('|'); link(a, b); }
    for (const e of st.links ?? []) { const [a, b] = e.split('|'); link(a, b); }
    // "near" lines 🧭 Scene recorded: "Place — beside: Place" joins two stations when both are on the map
    const near = env.peek?.('scene')?.near ?? {};
    for (const [a, b] of Object.entries(near)) { const A = norm(a), B = [...byKey.keys()].find((k) => k !== A && k.length >= 3 && norm(b).includes(k)); if (byKey.has(A) && B) link(A, B); }
    for (const p of places) { p.near ??= []; p.kind = PLACE_KINDS[st.kind?.[p.key]] ? st.kind[p.key] : guessKind(p.name); }
    // people: here now = whoever 🧭 Scene says is present; elsewhere = where each was last seen
    const gone = env.peek?.('people')?.list ?? {}, face = env.face ?? (() => '🙂');
    const inC = env.kit?.inCast ? env.kit.inCast(env) : () => true, me0 = String(env.user ?? '').trim();
    const pinOK = (n) => (n === me0 || inC(n)) && (!Array.isArray(st.pins) || st.pins.includes(n));
    const me = String(env.user ?? '').trim();
    const at = new Map(), everyone = new Set([...(me ? [me] : []), ...S.with, ...Object.keys(S.seen)]);
    const push = (key, x) => { if (byKey.has(key)) (at.get(key) ?? at.set(key, []).get(key)).push(x); };
    if (me && S.cur && pinOK(me)) push(S.cur, { e: face(me), name: me, why: '나 · 지금 여기', now: true, me: true });
    for (const n of S.with) if (n !== me && pinOK(n)) push(S.cur, { e: face(n), name: n, why: '지금 같이 있어요', now: true });
    for (const [n, s] of Object.entries(S.seen)) if (n !== me && !S.with.includes(n) && !gone[n]?.gone && pinOK(n)) push(s.at, { e: face(n), name: n, why: '마지막으로 본 곳', now: false });
    return { places, byKey, at, everyone: [...everyone].filter((n) => !gone[n]?.gone && (n === me0 || inC(n))), hidden: all.filter((p) => hide.has(p.key) && p.key !== S.cur), near };
}
// the whole picture the screen is drawn from: the record + the geography look + the blocks (st.grid grows here, never reshuffles)
// -> { M, G, find, cur, fresh (the grid changed and should be saved), adj, howOf(a, b), far: [..], grid, B }
function scene(S, env, st) {
    const M = model(S, env, st), G = st.geo ?? null, find = G ? matcher(G) : null;
    if (G) {
        // its zones become the districts, its places join (dashed until visited), its ways join places
        const recOf = new Map();
        for (const p of M.places) { const g = find(p.name); if (g && !recOf.has(g.name)) recOf.set(g.name, p); if (g && !p.area) p.area = g.zone; if (g && PLACE_KINDS[g.kind] && !st.kind?.[p.key]) p.kind = g.kind; }
        for (const g of G.places) if (!recOf.has(g.name)) { const p = { key: norm(g.name), name: g.name, area: g.zone, visits: 0, first: 0, last: 0, i: 1e9, rooms: [], roomN: {}, ppl: {}, near: [], kind: PLACE_KINDS[g.kind] ? g.kind : guessKind(g.name), mood: '', heard: true }; if (!M.byKey.has(p.key) && !(st.hide ?? []).includes(p.key)) { M.places.push(p); M.byKey.set(p.key, p); recOf.set(g.name, p); } }
        for (const l of G.links) { const A = recOf.get(find(l.a)?.name), B = recOf.get(find(l.b)?.name); if (A && B && A !== B && !(st.cuts ?? []).includes(pairKey(A.key, B.key))) { if (!A.near.includes(B.name)) A.near.push(B.name); if (!B.near.includes(A.name)) B.near.push(A.name); } }
    }
    const zoneNote = new Map((G?.zones ?? []).map((z) => [norm(z.name), z.note ?? '']));
    const hows = (p) => (G?.links ?? []).filter((l) => { const a = norm(find(l.a)?.name ?? l.a), b = norm(find(l.b)?.name ?? l.b), g = norm(find(p.name)?.name ?? p.name); return a === g || b === g; }).map((l) => CM.transportOf(l.how));
    for (const p of M.places) {
        const g = G ? find(p.name) : null;
        p.gx = g?.x ?? null; p.gy = g?.y ?? null; p.gnote = g?.note ?? '';
        p.tree = CM.treeOf(p.roomN, g?.floors ?? [], st.tree?.[p.key]); p.inside = p.tree.campus || p.tree.yard.length > 0;
        p.terrain = CM.terrainOf(p.name);
        // far: said by hand, or every known way there is by ship · train · plane, or its district is noted as far away
        const H = hows(p);
        p.far = p.key !== S.cur && ((st.far ?? []).includes(p.key) || (!(st.near ?? []).includes(p.key) && ((!p.visits && H.length > 0 && H.every((t) => t.far)) || FAR_RE.test(zoneNote.get(norm(p.area)) ?? '') || FAR_RE.test(p.gnote))));
    }
    // a far place that already has a block keeps it (nothing ever moves); the place the story is in is never «far»
    const grid = st.grid && st.grid.v === 1 ? st.grid : CM.newGrid(), before = JSON.stringify(grid);
    for (const p of M.places) if (grid.at[p.key]) p.far = false;
    const order = M.places;   // as first met: the record's own order, then what was put in by hand, then what was only heard of
    const keyOfName = new Map(M.places.map((p) => [p.name, p.key]));
    CM.assign(grid, order.map((p) => ({ key: p.key, area: p.area, gx: p.gx, gy: p.gy, near: p.near.map((n) => keyOfName.get(n)).filter(Boolean), far: p.far })));
    // where the middle of everything on the grid is on the geography square (a far place's direction is measured from it)
    const on = M.places.filter((p) => !p.far && p.gx != null), mx = on.length ? on.reduce((a, p) => a + p.gx, 0) / on.length : 4.5, my = on.length ? on.reduce((a, p) => a + p.gy, 0) / on.length : 4.5;
    for (const p of M.places) if (p.far) p.side = CM.farSide(grid, p.key, p.gx != null ? [p.gx - mx, p.gy - my] : null);
    st.grid = grid;
    const adj = new Map(M.places.map((p) => [p.name, new Set()])), byNm = new Map(M.places.map((p) => [norm(p.name), p.name]));
    for (const p of M.places) for (const q of p.near) { const b = byNm.get(norm(q)); if (b && b !== p.name) { adj.get(p.name).add(b); adj.get(b).add(p.name); } }
    const howOf = (a, b) => linkHow(G, find, a, b);
    return { M, G, find, cur: M.byKey.get(S.cur) ?? null, fresh: JSON.stringify(grid) !== before, adj, howOf, grid, compass: M.places.some((p) => p.gx != null) };
}
const FAR_RE = /먼 |멀리|멀다|바다 건너|다른 (?:마을|도시|나라|섬)|외딴|\bfar\b|far away|overseas|another (?:town|city|island)/i;

const TOD_KO = { dawn: '새벽', morning: '아침', noon: '낮', afternoon: '오후', evening: '저녁', night: '밤', midnight: '한밤' };
const btn = (text, act, v = '', cls = 'sm ghost') => `<button class="mb4-btn ${cls}" data-act="${act}" data-v="${esc(v)}">${text}</button>`;
const okPhoto = (u) => /^(https?:\/\/|\/|data:image\/)/i.test(String(u ?? '').trim());
const pIcon = (p, px = 16) => big.place(p.name, p.kind === 'other' ? '' : p.kind, px);
const faceEl = (x, cls = '') => `<span class="mbc-face${x.me ? ' me' : ''}${x.now === false ? ' was' : ''}${cls ? ` ${cls}` : ''}" title="${esc(`${x.name} · ${x.why ?? ''}`)}">${esc(x.e ?? '')}</span>`;
const faces = (list, max = 3) => (list.length ? `<span class="mbc-faces">${list.slice(0, max).map((x) => faceEl(x)).join('')}${list.length > max ? `<small>+${list.length - max}</small>` : ''}</span>` : '');
const trip = (how) => { const t = CM.transportOf(how); return { ...t, html: `<span class="mbc-trip" title="${esc(how || t.label)}">${li(t.icon, 11)}${t.time ? `<small>${esc(t.time)}</small>` : ''}</span>` }; };
// promises (📌 할 일) and plans (📆 일정) that name this place
function ties(env, p) {
    const k = p.key, hit = (t) => { const n = norm(t); return k.length >= 2 && n.includes(k); };
    const plan = (env.plan ?? []).filter((x) => x.where && (norm(x.where) === k || hit(x.where)));
    const todo = (env.peek?.('todo')?.open ?? []).filter((x) => hit(x.what)).slice(0, 3);
    return { plan, todo };
}

// ── 전체: a flat street grid. Streets are the gaps between blocks; a place is a soft badge on its own block. ──
const MED_RE = /병원|의원|약국|보건|진료|의무실|요양|hospital|clinic|pharmacy|infirmary/i;
const TERR_KO = { coast: '바다', river: '강', water: '물가', forest: '숲', park: '공원', hill: '언덕', plaza: '광장' };
// 4.25 확대 steps, the ready-made map frames, a small stable tilt per place, and what a zoomed block shows of its inside
export const ZOOMS = [1, 1.5, 2, 3];
export const SHAPES = [['auto', '자동'], ['grid', '바둑판 도시'], ['coast', '바닷가 마을'], ['river', '강 낀 도시'], ['village', '시골 마을'], ['island', '섬']];
// an empty block is not a grey hole: a quiet bit of town (houses, trees, a lawn, a small square), the same every time
const LOT = ['house', 'tree', 'house', 'lawn', 'house', 'plaza', 'tree'];
const jit = (key) => { let h = 0; for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) | 0; return ((Math.abs(h) % 7) - 3) * 0.6; };
function peek(p, u) {
    const T = p.tree; if (!T) return '';
    const names = T.campus ? T.buildings.map((b) => b.name) : (T.yard ?? []).flatMap((f) => f.rooms.map((r) => r.name));
    const n = u >= 160 ? 6 : 3, list = names.slice(0, n);
    return `<span class="mbc-peek" data-act="inside" data-v="${esc(p.name)}" title="${esc(p.name)} 안으로">${list.length ? list.map((x) => `<i data-trc="place">${esc(clip(x, 7))}</i>`).join('') : `<i class="dim">${li('door-open', 10)} 안</i>`}${names.length > n ? `<i class="dim">+${names.length - n}</i>` : ''}</span>`;
}
function overview(V, S, st, ui, env, width) {
    const { M, grid, cur } = V, onGrid = M.places.filter((p) => grid.at[p.key] && !p.far), far = M.places.filter((p) => p.far);
    const B = CM.bounds(grid, onGrid.map((p) => p.key)), GAPPX = 8;
    const sideW = (far.some((p) => p.side === 'e') ? 50 : 0) + (far.some((p) => p.side === 'w') ? 50 : 0);
    const T = CM.terrain(onGrid.map((p) => ({ key: p.key, name: p.name, note: p.gnote })), grid, B, far.filter((p) => /ship/.test(CM.transportOf([...(V.adj.get(p.name) ?? [])].map((n) => V.howOf(n, p.name)).join(' ')).icon)).map((p) => p.side));
    // 4.25 지도 모양 (a ready-made frame the person picked): it sets the sea, the river and the ground; 「자동」 reads the names
    const shape = SHAPES.some(([k]) => k === st.shape) ? st.shape : 'auto';
    if (shape === 'grid' || shape === 'village' || shape === 'island') { T.coast = ''; if (shape !== 'village') T.river = null; }
    if (shape === 'coast' && !T.coast) T.coast = 's';
    if (shape === 'river' && !T.river && B.rows > 1) T.river = { axis: 'row', at: Math.floor(B.rows / 2) };
    const coastPad = T.coast === 'e' || T.coast === 'w' ? 16 : 0;
    // 4.24 a row or a column with no place in it is drawn as a wide road (a third of a block), not a line of empty
    // blocks; nothing moves on the stored grid. While 「배치 고치기」 is on every block stays, so a badge can be dropped there.
    const usedC = new Set(onGrid.map((p) => grid.at[p.key][0])), usedR = new Set(onGrid.map((p) => grid.at[p.key][1]));
    const LANE = 0.3, thin = (used, n) => !ui.arr && !used.has(n);
    const colT = Array.from({ length: B.cols }, (_, i) => (thin(usedC, B.c0 + i) ? LANE : 1)), rowT = Array.from({ length: B.rows }, (_, i) => (thin(usedR, B.r0 + i) ? LANE : 1));
    const span = (T0) => T0.reduce((a, b) => a + b, 0);
    // 4.25 확대: the blocks grow by the zoom (the map scrolls); from about 110px a block shows what is inside it
    const Z = ZOOMS.includes(ui.zoom) ? ui.zoom : 1;
    const u = Math.round(Math.max(24, Math.min(84, Math.floor((width - sideW - 20 - coastPad - GAPPX * (B.cols - 1)) / span(colT)))) * Z);
    const peekOn = u >= 110;
    const track = (T0) => T0.map((k) => (k === 1 ? 'var(--u)' : `calc(var(--u) * ${LANE})`)).join(' ');
    const offset = (T0, at) => Math.round(T0.slice(0, at).reduce((a, k) => a + k * u + GAPPX, 0));   // px from the grid's start to track `at`
    const big = u >= 56;   // blocks big enough for every name under its badge
    const cell = (c, r) => `grid-column:${c - B.c0 + 1};grid-row:${r - B.r0 + 1}`;
    const people = (p) => M.at.get(p.key) ?? [];
    // districts: the blocks around each one's places (its box on the grid), tinted, with its name once
    const areas = [...new Set(onGrid.map((p) => p.area || ''))];
    const boxOf = new Map(areas.map((a) => { const L = onGrid.filter((p) => (p.area || '') === a).map((p) => grid.at[p.key]); return [a, { c0: Math.min(...L.map((x) => x[0])), c1: Math.max(...L.map((x) => x[0])), r0: Math.min(...L.map((x) => x[1])), r1: Math.max(...L.map((x) => x[1])) }]; }));
    const tintAt = (c, r) => areas.findIndex((a) => { const b = boxOf.get(a); return c >= b.c0 && c <= b.c1 && r >= b.r0 && r <= b.r1; });
    const placed = new Map(onGrid.map((p) => [`${grid.at[p.key][0]},${grid.at[p.key][1]}`, p]));
    let blocks = '';
    for (let r = B.r0; r < B.r0 + B.rows; r++) for (let c = B.c0; c < B.c0 + B.cols; c++) {
        const p = placed.get(`${c},${r}`), d = tintAt(c, r), at = ` data-c="${c}" data-r="${r}"`;
        if (!p) { if (colT[c - B.c0] === 1 && rowT[r - B.r0] === 1) blocks += `<i class="mbc-b${d >= 0 ? ` d${d % 4}` : ''}${ui.arr ? '' : ` e-${LOT[Math.abs(c * 7 + r * 13) % LOT.length]}`}" style="${cell(c, r)}"${at}></i>`; continue; }
        const here = p.key === S.cur, ppl = people(p), isNew = !p.visits, sel = ui.sel && norm(ui.sel) === p.key, tk = T.cells[p.key] ?? '';
        const label = big || here || ppl.length || st.note?.[p.key] || sel;
        blocks += `<button class="mbc-b mbc-pl k-${MED_RE.test(p.name) ? 'med' : p.kind}${d >= 0 ? ` d${d % 4}` : ''}${tk ? ` t-${tk}` : ''}${here ? ' here' : ''}${isNew ? ' new' : ''}${sel ? ' sel' : ''}${grid.at[p.key][3] ? ' moved' : ''}" style="${cell(c, r)};--j:${jit(p.key)}deg"${at} data-act="mapsel" data-v="${esc(p.name)}" data-drag="${esc(p.key)}" data-no="${grid.at[p.key][2]}" title="${esc(p.name)}" aria-label="${esc(`${grid.at[p.key][2]}번 ${p.name}${here ? ' · 지금 여기' : ''}${isNew ? ' · 아직 안 가 본 곳' : ''}`)}">
            <span class="mbc-badge">${pIcon(p, Math.round(u * (big ? 0.3 : 0.42)))}${faces(ppl, 2)}</span><i class="mbc-no">${grid.at[p.key][2]}</i>${here ? `<i class="mbc-star" title="여기">${li('star', 10)}</i>` : ''}${isNew ? `<i class="mbc-spark" title="새로 알게 된 곳">${li('sparkles', 9)}</i>` : ''}${label ? `<span class="mbc-lb" data-trc="place">${esc(big ? p.name : clip(p.name, 8))}</span>` : ''}${peekOn ? peek(p, u) : ''}</button>`;
    }
    const labels = areas.filter(Boolean).map((a) => { const b = boxOf.get(a); return `<span class="mbc-dl d${areas.indexOf(a) % 4}" style="grid-column:${b.c0 - B.c0 + 1} / span ${b.c1 - b.c0 + 1};grid-row:${b.r0 - B.r0 + 1}" data-trc="place">${esc(clip(a, 12))}</span>`; }).join('');
    // terrain: the sea along one side (a soft wavy coast), a river along one street with a bridge at every crossing
    const wave = (n) => { let d = 'M0 0 L0 6'; for (let i = 0; i < n; i++) d += ` q 5 -5 10 0 t 10 0`; return `${d} L${n * 20} 0 Z`; };
    const coast = T.coast ? `<i class="mbc-coast s-${T.coast}" data-terrain="coast" aria-hidden="true"><svg viewBox="0 0 400 8" preserveAspectRatio="none"><path d="${wave(20)}"/></svg></i>` : '';
    // (where the river runs is measured on the tracks as drawn; its bridges line up with the streets only while no track is narrowed)
    const even = T.river && (T.river.axis === 'row' ? colT : rowT).every((k) => k === 1);
    const river = T.river ? `<i class="mbc-river ${T.river.axis}${even ? '' : ' plain'}" data-terrain="river" style="--at:${T.river.at};--atpx:${offset(T.river.axis === 'row' ? rowT : colT, T.river.at)}px" aria-hidden="true"></i>` : '';
    // far places: off the grid, at the edge they leave by — a dashed way, the vehicle, the time
    const farChip = (p) => { const from = cur && V.adj.get(cur.name)?.has(p.name) ? cur.name : [...(V.adj.get(p.name) ?? [])][0] ?? ''; const t = trip(from ? V.howOf(from, p.name) : ''); const ppl = people(p);
        return `<button class="mbc-far${!p.visits ? ' new' : ''}${ui.sel && norm(ui.sel) === p.key ? ' sel' : ''}" data-act="mapsel" data-v="${esc(p.name)}" data-side="${p.side}" title="${esc(p.name)}"><span class="mbc-far-i">${li(t.icon, 12)}</span><span class="mbc-far-t"><b data-trc="place">${esc(clip(p.name, 9))}</b>${t.time ? `<small>${esc(t.time)}</small>` : ''}</span>${faces(ppl, 1)}</button>`; };
    const side = (s) => { const L = far.filter((p) => p.side === s); return L.length ? `<div class="mbc-edge mbc-edge-${s}">${L.slice(0, 3).map(farChip).join('')}${L.length > 3 ? `<span class="mbc-more">+${L.length - 3}</span>` : ''}</div>` : ''; };
    // the legend: number · icon · name · who is there (the map itself names only where I am, where people are, what I noted)
    const rows = [...onGrid].sort((a, b) => grid.at[a.key][2] - grid.at[b.key][2]), LEG = 10, shown = ui.legend ? rows : rows.slice(0, LEG);
    const legend = `<ol class="mbc-legend">${shown.map((p) => `<li><button class="mbc-lg${p.key === S.cur ? ' here' : ''}${!p.visits ? ' new' : ''}" data-act="mapsel" data-v="${esc(p.name)}"><i class="mbc-no">${grid.at[p.key][2]}</i>${pIcon(p, 12)}<span data-trc="place">${esc(clip(p.name, 14))}</span>${faces(people(p), 3)}</button></li>`).join('')}${rows.length > LEG ? `<li><button class="mbc-lg mbc-lgmore" data-act="legend">${ui.legend ? '접기' : `+${rows.length - LEG}곳 더`}</button></li>` : ''}</ol>`;
    return `<div class="mbc-wrap${ui.arr ? ' mbc-arr' : ''} sh-${shape}" data-cols="${B.cols}" data-rows="${B.rows}" data-zoom="${Z}" data-grid="main">${side('n')}<div class="mbc-mid">${side('w')}<div class="mbc-scroll"><div class="mbc-grid${T.coast ? ` coast-${T.coast}` : ''}${big ? ' big' : ''}${peekOn ? ' peek' : ''}" style="--u:${u}px;grid-template-columns:${track(colT)};grid-template-rows:${track(rowT)}">${coast}${river}${blocks}${labels}</div></div>${side('e')}</div>${side('s')}${V.compass ? `<span class="mbc-n" title="위쪽이 북쪽이에요" aria-label="위쪽이 북쪽">N</span>` : ''}</div>${ui.arr ? `<p class="mbc-arrhint">${li('hand', 11)} 배지를 끌어서 다른 칸에 놓으세요. 놓은 자리는 그대로 남아요.</p>` : ''}${legend}`;
}

// ── 안: a complex first (its buildings as blocks with paths between them), then a building as a floor plan ──
const roomBtn = (r, o) => `<button class="mbc-rm ty-${r.type}${o.mine ? ' here' : ''}${r.seen ? '' : ' faint'}${o.wide ? ' wide' : ''}${o.sel ? ' sel' : ''}" data-act="room" data-v="${esc(r.words || r.name)}" data-drag="${esc(r.name)}" data-fl="${esc(o.fl)}" title="${esc(r.name)}${r.seen ? '' : ' · 아직 안 가 본 곳'}">${r.facility ? li(r.icon, 13) : big.place(r.name, '', 13)}<span data-trc="place">${esc(clip(r.name, 9))}</span>${o.mine ? `<i class="mbc-star" title="여기">${li('star', 10)}</i>` : ''}${r.seen ? '' : `<i class="mbc-lock">${li('lock', 9)}</i>`}${faces(o.ppl ?? [], 2)}</button>`;
function floorsHtml(floors, o) {
    // three floors or more: tabs (one floor at a time); one or two: side by side
    const tabs = floors.length >= 3, curK = tabs ? (floors.some((f) => f.k === o.tab) ? o.tab : o.at?.k ?? floors.at(-1).k) : null;
    const floor = (f) => {
        const flKey = `${o.pkey}|${o.b}|${f.k}`, rooms = CM.ordered(f.rooms, o.order?.[flKey] ?? []), cols = CM.colsFor(rooms.length), top = rooms.length >= 3 ? Math.max(...rooms.map((r) => r.n)) : 0;
        return `<section class="mbc-fl${o.at && o.at.k === f.k ? ' cur' : ''}" data-k="${f.k}">${f.label && !tabs ? `<h6>${li('layers', 10)}${esc(f.label)}</h6>` : ''}<div class="mbc-rooms" style="--n:${cols}">${rooms.map((r) => { const mine = !!o.at && o.at.k === f.k && norm(o.at.name) === norm(r.name); return roomBtn(r, { mine, ppl: mine ? o.here : [], wide: top > 1 && r.n === top && cols > 1, sel: o.sel && o.sel === norm(r.words || r.name), fl: flKey }); }).join('')}</div></section>`;
    };
    return `${tabs ? `<div class="mbc-ftabs" role="tablist">${floors.map((f) => `<button role="tab" class="${f.k === curK ? 'on' : ''}${o.at && o.at.k === f.k ? ' me' : ''}" aria-selected="${f.k === curK}" data-act="floor" data-v="${f.k}">${esc(f.label || '1층')}</button>`).join('')}</div>` : ''}<div class="mbc-plan${o.arr ? ' mbc-arr' : ''}" data-floors="${floors.length}">${(tabs ? floors.filter((f) => f.k === curK) : floors).map(floor).join('')}</div>`;
}
function plan(V, S, st, ui, p, env) {
    const isHere = p.key === S.cur, T = p.tree, at = isHere ? CM.whereInTree(T, S.room) : null, here = (V.M.at.get(p.key) ?? []).filter((x) => x.now);
    const base = { pkey: p.key, order: st.rorder, sel: norm(ui.room ?? ''), arr: ui.arr, here, tab: ui.floor };
    const none = `<p class="mbc-none">${li('door-open', 12)} 아직 안쪽을 본 적이 없어요. 안으로 들어가면 방이 하나씩 생겨요.</p>`;
    let h = '';
    const B = T.campus ? T.buildings.find((b) => norm(b.name) === norm(ui.bld ?? '')) : null;
    if (T.campus && !B) {
        // the complex: every building is a labelled block on a small grid of paths (stable and draggable like the map), the gate · yard under it
        const sub = ((st.sub ??= {})[p.key] ??= CM.newGrid());
        CM.assign(sub, T.buildings.map((b) => ({ key: norm(b.name), area: '', gx: null, gy: null, near: [] })));
        const Bx = CM.bounds(sub, T.buildings.map((b) => norm(b.name)), 0);
        const cells = T.buildings.map((b) => { const [c, r] = sub.at[norm(b.name)], mine = at && norm(at.b) === norm(b.name); return `<button class="mbc-bd${mine ? ' here' : ''}" style="grid-column:${c - Bx.c0 + 1};grid-row:${r - Bx.r0 + 1}" data-c="${c}" data-r="${r}" data-act="bld" data-v="${esc(b.name)}" data-drag="${esc(norm(b.name))}" title="${esc(b.name)}">${li('building', 16)}<b data-trc="place">${esc(clip(b.name, 8))}</b><small>${b.floors.length ? `${b.floors.length}개 층` : '안은 아직'}</small>${mine ? `<i class="mbc-star" title="여기">${li('star', 10)}</i>${faces(here, 2)}` : ''}</button>`; }).join('');
        let empty = '';
        for (let r = Bx.r0; r < Bx.r0 + Bx.rows; r++) for (let c = Bx.c0; c < Bx.c0 + Bx.cols; c++) if (!T.buildings.some((b) => sub.at[norm(b.name)][0] === c && sub.at[norm(b.name)][1] === r)) empty += `<i class="mbc-bd0" style="grid-column:${c - Bx.c0 + 1};grid-row:${r - Bx.r0 + 1}" data-c="${c}" data-r="${r}"></i>`;
        h += `<div class="mbc-campus${ui.arr ? ' mbc-arr' : ''}" data-grid="sub" data-buildings="${T.buildings.length}" style="grid-template-columns:repeat(${Bx.cols},minmax(0,168px))">${empty}${cells}</div>`;
        if (T.yard.length) h += `<h6 class="mbc-h">${li('trees', 11)} 마당 · 바깥</h6>${floorsHtml(T.yard, { ...base, b: '', at: at && !at.b ? at : null })}`;
    } else {
        const floors = B ? B.floors : T.yard;
        h += floors.length ? floorsHtml(floors, { ...base, b: B?.name ?? '', at: at && norm(at.b ?? '') === norm(B?.name ?? '') ? at : null }) : none;
    }
    // from here: the places joined to this one, how long, who is there, what is planned there
    const reach = [...(V.adj.get(p.name) ?? [])].map((n) => V.M.byKey.get(norm(n))).filter(Boolean).slice(0, 6);
    const reachHtml = reach.length ? `<h6 class="mbc-h">${li('route', 11)} 여기서 갈 수 있는 곳</h6><ul class="mbc-reach">${reach.map((q) => { const o = options(V, st, p, q)[0], Tq = ties(env, q); return `<li><button class="mbc-rc${!q.visits ? ' new' : ''}" data-act="mapsel" data-v="${esc(q.name)}">${pIcon(q, 13)}<b data-trc="place">${esc(clip(q.name, 12))}</b>${o ? `<span class="mbc-trip" title="${esc(o.text)}">${li(o.icon, 11)}<small>${esc(CM.transportOf(`${o.total}분`).time)}</small></span>` : ''}${faces(V.M.at.get(q.key) ?? [], 2)}${Tq.plan.length || Tq.todo.length ? `<i class="mbc-tie" title="${esc([...Tq.plan.map((x) => x.what), ...Tq.todo.map((x) => x.what)].join(' · '))}">${li(Tq.plan.length ? 'calendar-clock' : 'pin', 10)}</i>` : ''}</button></li>`; }).join('')}</ul>` : '';
    // the person's own changes to the inside: add a level («B동 2층 휴게실»), rename or remove the picked room
    const picked = ui.room ? `<div class="mb4-btnrow"><input class="mb4-input" data-f="renroom" maxlength="60" value="${esc(ui.room)}" aria-label="새 이름">${btn('이름 바꾸기', 'renroom', ui.room, 'sm')}${btn('지우기', 'delroom', ui.room)}</div>` : '';
    const tools = `<details class="mbc-ed"${ui.inedit ? ' open' : ''}><summary>${li('pencil', 10)} 안쪽 고치기</summary>${picked}<div class="mb4-btnrow"><input class="mb4-input" data-f="newroom" maxlength="60" placeholder="예) B동 2층 휴게실 · 지하 창고">${btn('넣기', 'addroom', p.name, 'sm')}</div><p class="mb4-hint">「동 · 층 · 방」을 이어 쓰면 알아서 나눠요. 방을 누른 뒤 이름을 바꾸거나 지울 수 있어요.</p></details>`;
    return h + reachHtml + tools;
}
function crumbs(V, S, p, ui) {
    const room = ui.room || (p.key === S.cur ? S.room : ''), B = p.tree.campus ? p.tree.buildings.find((b) => norm(b.name) === norm(ui.bld ?? '')) : null;
    const leaf = room ? CM.buildingOf(room).rest || room : '';
    const C = [`<button data-act="lvl" data-v="all">${li('map', 11)}<span data-trc="place">${esc(clip(p.area || '전체', 10))}</span></button>`,
        `<button data-act="bld" data-v="" class="${B || leaf ? '' : 'cur'}">${pIcon(p, 11)}<span data-trc="place">${esc(clip(p.name, 12))}</span></button>`];
    if (B) C.push(`<button data-act="bld" data-v="${esc(B.name)}" class="${leaf ? '' : 'cur'}">${li('building', 11)}<span data-trc="place">${esc(B.name)}</span></button>`);
    if (leaf && (!p.tree.campus || B)) C.push(`<b class="cur" data-trc="place">${esc(clip(leaf, 14))}</b>`);
    return `<nav class="mbc-crumbs" aria-label="어디">${C.join('<i>›</i>')}</nav>`;
}
// how one can get from a to b: the person's own setting, what is known of the way, then guesses from the blocks between
function options(V, st, a, b) {
    if (!a || !b || a === b) return [];
    const steps = CM.stepsBetween(V.grid, a.key, b.key), path = route(V.adj, a.name, b.name);
    return CM.travel({ steps, how: path.length === 2 ? V.howOf(a.name, b.name) : (b.far ? [...(V.adj.get(b.name) ?? [])].map((n) => V.howOf(n, b.name)).find(Boolean) ?? '' : ''), mine: st.trip?.[pairKey(a.key, b.key)] ?? null, station: V.M.places.some((p) => /역$|지하철|정류장|station|subway/i.test(p.name)) });
}

// ── a tapped place: one small strip ──
function detail(V, S, st, p, ui, env) {
    const { M } = V, isHere = p.key === S.cur, here = M.at.get(p.key) ?? [], T = ties(env, p), L = [];
    const path = isHere || !V.cur ? [] : route(V.adj, V.cur.name, p.name);
    const row = (ico, body) => `<div class="mbc-dr"><i>${li(ico, 11)}</i><span>${body}</span></div>`;
    if (here.length) L.push(row('users', here.map((x) => `${faceEl(x)} <b data-trc="name">${esc(x.name)}</b> <small>${esc(x.why)}</small>`).join(' · ')));
    L.push(row('clock', isHere ? `지금 여기${S.room ? ` · <span data-trc="place">${esc(S.room)}</span>` : ''}` : !p.visits ? '아직 안 가 봤어요' : S.day - p.last <= 0 ? '오늘 다녀왔어요' : `${S.day - p.last}일 전에 다녀왔어요`));
    if (path.length > 2) L.push(row('route', `<span data-trc="place">${path.map(esc).join(' → ')}</span>`));
    if (T.plan.length) L.push(row('calendar-clock', `<small>일정대로면 지금</small> ${T.plan.slice(0, 4).map((x) => `${x.who === '*' ? '👥' : esc(env.face?.(x.who) ?? '')} <b>${esc(x.who === '*' ? '다 같이' : x.who)}</b> ${esc(x.what)}`).join(' · ')}`));
    if (T.todo.length) L.push(row('pin', `<small>약속</small> ${T.todo.map((x) => esc(clip(x.what, 40))).join(' · ')}`));
    if (p.mood) L.push(row('cloud', `<small>분위기</small> ${esc(p.mood)}`));
    if (st.note?.[p.key]) L.push(row('notebook-pen', esc(st.note[p.key])));
    const ph = st.photo?.[p.key], photo = okPhoto(ph) ? `<div class="mbx-photo"><img src="${esc(ph)}" alt="${esc(p.name)}" loading="lazy"></div>` : '';
    // 「여기로 가기」: one chip per way of getting there — a tap moves the story's clock on and goes
    const opts = isHere || !V.cur ? [] : options(V, st, V.cur, p), mine = V.cur ? st.trip?.[pairKey(V.cur.key, p.key)] : null;
    const go = opts.length ? `<div class="mbc-go" data-to="${esc(p.name)}"><small>${li('navigation', 10)} 여기로 가기</small>${opts.map((o, n) => `<button class="mbc-opt${n === 0 ? ' best' : ''}" data-act="trip" data-v="${esc(p.name)}" data-m="${n}" title="${esc(`${o.text} — 이야기 시간이 ${o.total}분 흘러요`)}">${li(o.icon, 12)}<span>${esc(o.text)}</span></button>`).join('')}</div>` : '';
    const others = M.places.filter((q) => q.key !== p.key), linked = new Set(p.near.map(norm));
    const edit = ui.edit !== p.key ? '' : `<div class="mbx-edit">
        <p class="mb4-hint">어떤 곳인가요</p><div class="mb4-chips">${Object.keys(PLACE_KINDS).map((k) => `<button class="mb4-btn sm ${p.kind === k ? '' : 'ghost'}" data-act="kind" data-v="${k}">${big.place('', k, 13)} ${KIND_KO[k]}</button>`).join('')}</div>
        ${isHere || !V.cur ? '' : `<p class="mb4-hint">여기까지 가는 길 (지금 있는 곳에서)</p><div class="mb4-btnrow"><select class="mb4-input" data-f="tripmode" aria-label="가는 방법">${Object.entries(CM.MODES).map(([k, m]) => `<option value="${k}"${mine?.mode === k ? ' selected' : ''}>${m[1]}</option>`).join('')}</select><input class="mb4-input" data-f="tripmins" type="number" min="1" max="2880" placeholder="분" value="${mine?.mins ?? ''}" aria-label="걸리는 시간(분)">${btn('정하기', 'tripset', p.name, 'sm')}${mine ? btn('지우기', 'tripclear', p.name) : ''}</div>`}
        <label class="mb4-label">메모<input class="mb4-input" data-act="note" maxlength="120" placeholder="이 장소에 대해 적어 둘 것" value="${esc(st.note?.[p.key] ?? '')}"></label>
        <label class="mb4-label">사진 주소<input class="mb4-input" data-act="photo" maxlength="400" placeholder="https://… 로 시작하는 그림 주소" value="${esc(ph ?? '')}"></label>
        ${others.length ? `<p class="mb4-hint">이어진 곳 (눌러서 잇고 끊어요)</p><div class="mb4-chips">${others.map((q) => `<button class="mb4-btn sm ${linked.has(q.key) ? '' : 'ghost'}" data-act="link" data-v="${esc(q.name)}"><span data-trc="place">${esc(clip(q.name, 16))}</span></button>`).join('')}</div>` : ''}
        <p class="mb4-hint">＋ 이 지역에 장소 직접 넣기 (아직 안 가 본 곳은 흐리게 보여요)</p><div class="mb4-btnrow"><input class="mb4-input" data-f="newplace" maxlength="60" placeholder="장소 이름">${btn('넣기', 'add', p.area ?? '', 'sm')}</div>
        <div class="mb4-btnrow">${isHere || V.grid.at[p.key] ? '' : btn(p.far ? '가까운 곳으로 (칸에 넣기)' : '멀리 있는 곳으로', 'far', p.name)}${isHere ? '' : btn('지도에서 숨기기', 'hide', p.name)}${p.visits || p.heard ? '' : btn('지우기', 'drop', p.name)}${btn('닫기', 'edit', '')}</div>
    </div>`;
    return `<section class="mbc-detail mbx-place" data-key="${esc(p.key)}"><h5>${pIcon(p, 22)}<b data-trc="place">${esc(p.name)}</b><span class="mbc-kind">${esc(KIND_KO[p.kind] ?? '')}</span>${V.grid.at[p.key] ? `<i class="mbc-no">${V.grid.at[p.key][2]}</i>` : ''}</h5>
        ${L.join('')}${photo}${go}
        <div class="mb4-btnrow">${p.inside || isHere ? btn(`${li('door-open', 11)} 들어가기`, 'inside', p.name) : ''}${btn(`${li('pencil', 11)} 고치기`, 'edit', p.name)}</div>${edit}</section>`;
}

function view(S, env, st, ui = {}) {
    const sc = env.peek?.('scene');
    if (!sc) return env.kit.empty('🧭', '「장면」 앱을 켜 주세요', '지도는 장면 앱이 적어 둔 장소를 읽어서 그려요');
    const V = scene(S, env, st), { M, cur } = V;
    ui.fresh = V.fresh; ui.V = V;
    if (!M.places.length) return env.kit.empty('🗺', '아직 지나온 곳이 없어요', '장소가 바뀌면 하나씩 생겨요') + geoTools(st, ui);
    // which place «안» shows: the one asked for, else where the story is now
    const inP = M.byKey.get(norm(ui.inside ?? '')) ?? (ui.level !== 'in' && ui.sel && ui.sel.trim() ? M.byKey.get(norm(ui.sel)) : null) ?? cur;
    const level = ui.level === 'in' && inP ? 'in' : 'all';
    const z = ZOOMS.includes(ui.zoom) ? ui.zoom : 1, zi = ZOOMS.indexOf(z);
    const zoomTools = level === 'all' ? `<span class="mbc-zoom" role="group" aria-label="확대"><button class="mbc-tool" data-act="zoom" data-v="-1" aria-label="작게" ${zi === 0 ? 'disabled' : ''}>${li('minus', 12)}</button><b>${Math.round(z * 100)}%</b><button class="mbc-tool" data-act="zoom" data-v="1" aria-label="크게 (크게 하면 건물 안이 보여요)" title="크게 하면 블록 안에 건물 안이 보여요" ${zi === ZOOMS.length - 1 ? 'disabled' : ''}>${li('plus', 12)}</button></span><select class="mbc-shape" data-act="shape" aria-label="지도 모양" title="지도 모양">${SHAPES.map(([k, t]) => `<option value="${k}"${(st.shape ?? 'auto') === k ? ' selected' : ''}>${t}</option>`).join('')}</select>` : '';
    const tools = `${zoomTools}<button class="mbc-tool${ui.arr ? ' on' : ''}" data-act="arr" aria-pressed="${!!ui.arr}" title="배치 고치기: 켜면 배지 · 건물 · 방을 끌어서 옮겨요">${li('move', 12)}<span>배치 고치기</span></button>${ui.undo ? `<button class="mbc-tool" data-act="undo" title="방금 옮긴 것 되돌리기">${li('undo-2', 12)}<span>되돌리기</span></button>` : ''}${M.everyone.length ? `<button class="mbc-tool" data-act="pinpick" title="지도에 띄울 사람">${li('map-pin', 12)}</button>` : ''}${M.hidden.length ? btn(`숨긴 곳 ${M.hidden.length}`, 'unhide') : ''}`;
    let h = `<div class="mbc-top"><div class="mb4-seg mbc-seg" role="tablist"><button role="tab" class="${level === 'all' ? 'on' : ''}" aria-selected="${level === 'all'}" data-act="lvl" data-v="all">전체</button><button role="tab" class="${level === 'in' ? 'on' : ''}" aria-selected="${level === 'in'}" data-act="lvl" data-v="in"${inP ? '' : ' disabled'}><span data-trc="place">${esc(clip(inP?.name ?? '어딘가', 9))}</span> 안</button></div><span class="mbc-now">${sc.tod ? esc(TOD_KO[sc.tod] ?? '') : ''}</span></div><div class="mbc-tools">${tools}</div>`;
    if (ui.pinpick) h += `<div class="mb4-card"><p class="mb4-hint">지도에 띄울 사람 (꺼 둔 사람은 안 떠요)</p><div class="mb4-chips">${M.everyone.map((n) => `<button class="mb4-btn sm ${!Array.isArray(st.pins) || st.pins.includes(n) ? '' : 'ghost'}" data-act="pin" data-v="${esc(n)}">${esc(env.face?.(n) ?? '')} <span data-trc="name">${esc(n)}</span></button>`).join('')}</div></div>`;
    const sel = ui.sel === '' ? (level === 'all' ? cur : null) : M.byKey.get(norm(ui.sel)) ?? null;
    if (level === 'in') h += crumbs(V, S, inP, ui) + plan(V, S, st, ui, inP, env) + (sel && sel !== inP ? detail(V, S, st, sel, ui, env) : ui.edit === inP.key ? detail(V, S, st, inP, ui, env) : '');
    else h += overview(V, S, st, ui, env, ui.width || 300) + (sel ? detail(V, S, st, sel, ui, env) : '');
    return `<div class="mbc" data-level="${level}">${h}</div>${geoTools(st, ui)}`;
}
const linkHow = (G, find, a, b) => (G?.links ?? []).find((l) => { const A = norm(find(l.a)?.name ?? l.a), B = norm(find(l.b)?.name ?? l.b); return (A === norm(a) && B === norm(b)) || (A === norm(b) && B === norm(a)); })?.how ?? '';
// 🧭 the geography look: ask (one model call), edit its lines, put the last one back
function geoTools(st, ui) {
    const G = st.geo;
    return `<details class="mb4-card"${ui.raw ? ' open' : ''}><summary>🧭 지리 분석 ${G ? `<small>· 구역 ${G.zones.length} · 장소 ${G.places.length} · #${G.at ?? '?'}까지 보고 정리</small>` : '<small>· 지역을 실제 높이 · 방향대로</small>'}</summary>
        <p class="mb4-hint">AI가 이야기 밖(OOC)에서 설정과 지금까지의 이야기를 읽고, 장소의 구역 · 방향 · 높이 · 층 · 이어진 길을 정리해요. 그걸로 지역을 높이순으로 나누고 장소 순서를 잡아요. 아직 안 가 본 곳은 점선 칸으로 넣어요. AI 1회, 이야기에는 아무것도 안 들어가요.</p>
        <div class="mb4-btnrow"><button class="mb4-btn sm" data-act="geo"${ui.busy ? ' disabled' : ''}>${ui.busy ? '정리하는 중…' : G ? '🧭 다시 분석' : '🧭 지리 분석'}</button>${st.geoPrev ? btn('↩ 이전 분석으로', 'geoundo') : ''}${G ? btn('지우기', 'geoclear') : ''}</div>
        ${G ? `<textarea class="mb4-input mbg-raw" data-f="georaw">${esc(geoText(G))}</textarea><div class="mb4-btnrow">${btn('고친 내용 적용', 'geosave', '', 'sm')}</div><p class="mb4-hint">ZONE: 이름 | 높이(0이 제일 위) | 메모 · PLACE: 이름 | 구역 | x,y (0~9, 서→동, 북→남) | 종류 | 층 | 메모 · LINK: 장소 - 장소 | 가는 법</p>` : ''}</details>`;
}

const CSS = `
.mbc{--ink:var(--mb-ink,var(--fg,#2b2523));--paper:var(--mb-surface,var(--card,#fffdf9));--acc:var(--mb-accent,var(--a,#e2876b));--sub2:var(--mb-sub,var(--sub,#777));
--ground:color-mix(in srgb,var(--ink) 9%,var(--paper));--lot:color-mix(in srgb,var(--ink) 5%,var(--paper));--street:var(--paper);
--c-home:color-mix(in srgb,#f0a35e 40%,var(--paper));--c-food:color-mix(in srgb,#f2c94c 48%,var(--paper));--c-shop:color-mix(in srgb,#e88ab4 38%,var(--paper));--c-school:color-mix(in srgb,#a08be0 36%,var(--paper));
--c-work:color-mix(in srgb,#8fa3c8 40%,var(--paper));--c-med:color-mix(in srgb,#f08aa8 42%,var(--paper));--c-bath:color-mix(in srgb,#16a3a8 36%,var(--paper));--c-street:color-mix(in srgb,#2f9a6a 34%,var(--paper));--c-other:color-mix(in srgb,var(--ink) 14%,var(--paper));
--water:color-mix(in srgb,#3f8fd6 30%,var(--paper));--park:color-mix(in srgb,#3aa35f 28%,var(--paper))}
.mbc-top{display:flex;align-items:center;gap:6px;margin:0 0 8px}
.mbc-seg{flex:none;display:inline-flex;width:auto!important;max-width:100%}.mbc-seg>button{flex:0 0 auto!important;white-space:nowrap;padding:3px 9px!important}
.mbc-now{flex:1;min-width:0;font-size:var(--mb-fs-s,10px);color:var(--sub2);text-align:right}
.mbc-wrap{position:relative;display:flex;flex-direction:column;gap:4px;margin:0 0 8px}
.mbc-mid{display:flex;align-items:center;gap:4px;min-width:0}
.mbc-scroll{flex:1;min-width:0;overflow:auto;border:1px solid color-mix(in srgb,var(--ink) 22%,var(--paper));border-radius:12px;background:var(--street);scrollbar-width:thin}
.mbc-grid{position:relative;display:grid;gap:8px;padding:12px 10px 10px;width:max-content;margin:0 auto;background:var(--street)}
.mbc-b{position:relative;display:block;min-width:0;border-radius:5px;background:var(--lot)}
i.mbc-b{opacity:.5}.mbc-b.d0{background:color-mix(in srgb,var(--acc) 12%,var(--lot))}.mbc-b.d1{background:color-mix(in srgb,#4a7bd0 11%,var(--lot))}.mbc-b.d2{background:color-mix(in srgb,#2f9a6a 11%,var(--lot))}.mbc-b.d3{background:color-mix(in srgb,#c9961f 12%,var(--lot))}
.mbc-b.t-coast,.mbc-b.t-water,.mbc-b.t-river{background:radial-gradient(circle at 30% 120%,transparent 46%,color-mix(in srgb,#fff 26%,transparent) 47% 52%,transparent 53%) 0 0/14px 9px,var(--water);border-radius:16px 9px 16px 9px}
.mbc-b.t-park,.mbc-b.t-forest{background:radial-gradient(circle,color-mix(in srgb,#2f8a4f 46%,transparent) 0 2px,transparent 2.6px) 3px 4px/11px 11px,var(--park);border-radius:42% 46% 40% 48%}
.mbc-b.t-forest{background-size:8px 8px}
.mbc-b.t-hill{background:repeating-radial-gradient(ellipse at 50% 60%,transparent 0 5px,color-mix(in srgb,#9a7b4f 34%,transparent) 5px 6px),color-mix(in srgb,#b9a27a 26%,var(--paper));border-radius:46%}
.mbc-b.t-plaza{background:radial-gradient(circle,color-mix(in srgb,var(--ink) 16%,transparent) 0 1px,transparent 1.4px) 0 0/7px 7px,color-mix(in srgb,#e9d9b0 40%,var(--paper))}
.mbc-pl[class*=" t-"] .mbc-badge{width:62%;height:62%}
.mbc-coast{position:absolute;z-index:0;display:block;background:var(--water);pointer-events:none}.mbc-coast svg{position:absolute;display:block;fill:var(--street)}
.mbc-coast.s-e{top:0;bottom:0;right:0;width:16px}.mbc-coast.s-w{top:0;bottom:0;left:0;width:16px}.mbc-coast.s-s{left:0;right:0;bottom:0;height:16px}.mbc-coast.s-n{left:0;right:0;top:0;height:16px}
.mbc-coast.s-s svg{left:0;top:-1px;width:100%;height:7px}.mbc-coast.s-n svg{left:0;bottom:-1px;width:100%;height:7px;transform:scaleY(-1)}
.mbc-coast.s-e svg,.mbc-coast.s-w svg{top:0;left:0;width:1000px;height:7px;transform-origin:0 0}.mbc-coast.s-e svg{transform:rotate(90deg) translateY(-7px)}.mbc-coast.s-w svg{transform:rotate(90deg) scaleY(-1) translateY(9px)}
.mbc-coast.s-e,.mbc-coast.s-w{overflow:hidden}
.mbc-grid.coast-e{padding-right:22px}.mbc-grid.coast-w{padding-left:22px}.mbc-grid.coast-s{padding-bottom:22px}.mbc-grid.coast-n{padding-top:22px}
.mbc-grid.coast-w .mbc-river.row,.mbc-grid.coast-w .mbc-river.col{margin-left:16px}.mbc-grid.coast-n .mbc-river{margin-top:16px}
.mbc-river{position:absolute;z-index:0;display:block;pointer-events:none;border-radius:6px}
.mbc-river.row{left:0;right:0;top:calc(12px + var(--atpx) - 9px);height:10px;background:repeating-linear-gradient(90deg,var(--water) 0 calc(var(--u) + 4px),var(--street) calc(var(--u) + 4px) calc(var(--u) + 8px)) 10px 0/calc(var(--u) + 8px) 100%}
.mbc-river.col{top:0;bottom:0;left:calc(10px + var(--atpx) - 9px);width:10px;background:repeating-linear-gradient(180deg,var(--water) 0 calc(var(--u) + 4px),var(--street) calc(var(--u) + 4px) calc(var(--u) + 8px)) 0 12px/100% calc(var(--u) + 8px)}
.mbc-river.plain{background:var(--water)}
.mbc-b{z-index:1}
button.mbc-pl{display:grid;place-items:center;padding:0;border:0;cursor:pointer;color:var(--ink);overflow:visible}
.mbc-badge{position:relative;display:grid;place-items:center;width:76%;height:76%;border:0;border-radius:32%;background:var(--c-other);color:color-mix(in srgb,var(--ink) 88%,var(--paper))}
.mbc-grid.big button.mbc-pl{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:5px 3px 4px}
.mbc-grid.big .mbc-badge{flex:none;width:56%;height:auto;aspect-ratio:1}
.k-home .mbc-badge{background:var(--c-home)}.k-food .mbc-badge{background:var(--c-food)}.k-shop .mbc-badge{background:var(--c-shop)}.k-school .mbc-badge{background:var(--c-school)}.k-work .mbc-badge{background:var(--c-work)}.k-bath .mbc-badge{background:var(--c-bath)}.k-street .mbc-badge{background:var(--c-street);border-radius:50%}.k-med .mbc-badge{background:var(--c-med)}.t-coast .mbc-badge,.t-water .mbc-badge,.t-river .mbc-badge{background:color-mix(in srgb,#3f8fd6 42%,var(--paper))}.t-park .mbc-badge,.t-forest .mbc-badge{background:color-mix(in srgb,#3aa35f 40%,var(--paper))}
.mbc-pl.new .mbc-badge{opacity:.55}.mbc-pl.new .mbc-lb{color:var(--sub2)}
.mbc-pl.here .mbc-badge{outline:2px solid var(--acc);outline-offset:2px}
.mbc-pl.sel .mbc-badge{box-shadow:0 0 0 2px color-mix(in srgb,var(--ink) 55%,var(--paper))}
.mbc-pl:hover .mbc-badge{filter:brightness(1.04)}
.mbc-no{display:inline-grid;place-items:center;flex:none;min-width:13px;height:13px;padding:0 3px;border:1px solid var(--ink);border-radius:999px;background:var(--paper);color:var(--ink);font-size:8.5px;font-style:normal;font-weight:700;line-height:1;font-variant-numeric:tabular-nums}
.mbc-pl>.mbc-no{position:absolute;left:-4px;top:-4px;z-index:2;min-width:11px;height:11px;padding:0 2px;font-size:7.5px}
.mbc-grid.big .mbc-pl>.mbc-no{left:3px;top:3px;min-width:14px;height:14px;font-size:8.5px;border-color:color-mix(in srgb,var(--ink) 45%,var(--paper))}
.mbc-grid.big .mbc-star,.mbc-grid.big .mbc-spark{right:3px;top:3px}
.mbc-star{position:absolute;right:-3px;top:-4px;z-index:2;display:grid;place-items:center;width:15px;height:15px;border:1px solid var(--ink);border-radius:50%;background:var(--acc);color:var(--paper)}
.mbc-star svg{fill:currentColor}
.mbc-spark{position:absolute;right:-2px;top:-3px;z-index:2;display:grid;place-items:center;width:13px;height:13px;border-radius:50%;background:var(--paper);color:var(--acc)}
.mbc-faces{display:inline-flex;align-items:center;flex:none}.mbc-faces small{margin-left:1px;font-size:8px;color:var(--sub2)}
.mbc-face{display:inline-grid;place-items:center;width:15px;height:15px;margin-left:-4px;border:1px solid var(--ink);border-radius:50%;background:var(--paper);font-size:9px;line-height:1;overflow:hidden}
.mbc-face:first-child{margin-left:0}.mbc-face.me{background:var(--acc)}.mbc-face.was{opacity:.6;border-style:dashed}
.mbc-badge>.mbc-faces{position:absolute;left:calc(100% - 6px);bottom:-1px;z-index:2}.mbc-grid.big .mbc-face{width:17px;height:17px;font-size:10px}
.mbc-lb{position:absolute;left:50%;bottom:-7px;z-index:3;transform:translateX(-50%);max-width:170%;padding:0 4px;border:1px solid var(--ink);border-radius:999px;background:var(--paper);font-size:8.5px;font-weight:700;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.mbc-grid.big .mbc-lb{position:static;transform:none;max-width:100%;padding:0;border:0;background:none;font-size:9.5px;font-weight:600;line-height:1.15;white-space:normal;word-break:keep-all;text-align:center;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.mbc-grid.big .mbc-pl.here .mbc-lb{font-weight:800;text-decoration:underline 2px color-mix(in srgb,var(--acc) 60%,transparent);text-underline-offset:2px}
.mbc-dl{position:relative;z-index:3;align-self:start;justify-self:start;transform:translate(13px,-8px);padding:0 5px;border-radius:999px;background:var(--paper);font-size:8.5px;font-weight:700;color:var(--sub2);white-space:nowrap;pointer-events:none}
.mbc-edge{display:flex;gap:4px;justify-content:center;flex:none}.mbc-edge-w,.mbc-edge-e{flex-direction:column}
.mbc-far{display:flex;align-items:center;gap:3px;max-width:100%;padding:1px 6px 1px 2px;border:1.2px dashed var(--ink);border-radius:999px;background:var(--paper);color:var(--ink);font-size:9px;cursor:pointer}
.mbc-edge-w .mbc-far,.mbc-edge-e .mbc-far{flex-direction:column;padding:3px 2px;border-radius:10px;width:44px}
.mbc-dash{flex:none;width:12px;border-top:1.5px dashed var(--ink)}.mbc-edge-n .mbc-dash,.mbc-edge-s .mbc-dash{display:none}
.mbc-edge-e .mbc-far{position:relative}.mbc-edge-w .mbc-dash,.mbc-edge-e .mbc-dash{width:0;height:0;border:0}
.mbc-edge-n .mbc-far::after,.mbc-edge-s .mbc-far::before{content:'';position:absolute}
.mbc-edge-n,.mbc-edge-s{position:relative}.mbc-edge-n .mbc-far{margin-bottom:6px;position:relative}.mbc-edge-s .mbc-far{margin-top:6px;position:relative}
.mbc-edge-n .mbc-far::after{left:50%;top:100%;height:9px;border-left:1.5px dashed var(--ink)}.mbc-edge-s .mbc-far::before{left:50%;bottom:100%;height:9px;border-left:1.5px dashed var(--ink)}
.mbc-edge-e .mbc-far::before,.mbc-edge-w .mbc-far::after{content:'';position:absolute;top:50%;width:7px;border-top:1.5px dashed var(--ink)}
.mbc-edge-w .mbc-far{position:relative}.mbc-edge-e .mbc-far::before{right:100%}.mbc-edge-w .mbc-far::after{left:100%}
.mbc-far-i{display:grid;place-items:center;flex:none;width:19px;height:19px;border:1.2px solid var(--ink);border-radius:50%;background:color-mix(in srgb,var(--acc) 24%,var(--paper))}
.mbc-far-t{display:flex;flex-direction:column;min-width:0;line-height:1.15;text-align:left}.mbc-far-t b{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:700}.mbc-far-t small{font-size:8px;color:var(--sub2)}
.mbc-edge-w .mbc-far-t,.mbc-edge-e .mbc-far-t{text-align:center;max-width:100%}
.mbc-far.sel{border-style:solid;background:color-mix(in srgb,var(--acc) 18%,var(--paper))}.mbc-far.new{opacity:.75}
.mbc-more{align-self:center;font-size:9px;color:var(--sub2)}
.mbc-n{position:absolute;right:4px;top:4px;z-index:4;display:grid;place-items:center;width:17px;height:17px;border:1.2px solid var(--ink);border-radius:50%;background:var(--paper);font-size:9px;font-weight:800;pointer-events:none}
.mbc-wrap:has(.mbc-edge-n) .mbc-n{top:auto;bottom:4px}
.mbc-legend{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 6px;margin:0 0 10px;padding:0;list-style:none}
.mbc-lg{display:flex;align-items:center;gap:4px;width:100%;min-width:0;padding:2px 3px;border:0;border-radius:6px;background:none;color:var(--ink);font-size:var(--mb-fs-s,10px);text-align:left;cursor:pointer}
.mbc-lg:hover{background:color-mix(in srgb,var(--acc) 14%,transparent)}.mbc-lg>span:not(.mbc-faces){flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.mbc-lg.here{font-weight:700}.mbc-lg.here .mbc-no{background:var(--acc);color:var(--paper)}.mbc-lg.new{color:var(--sub2)}.mbc-lgmore{justify-content:center;color:var(--sub2);text-decoration:underline dashed}
.mbc-crumbs{display:flex;align-items:center;flex-wrap:wrap;gap:3px;margin:0 0 8px;font-size:var(--mb-fs-s,10px)}
.mbc-crumbs i{font-style:normal;color:var(--sub2)}
.mbc-crumbs button,.mbc-crumbs b{display:inline-flex;align-items:center;gap:3px;padding:1px 7px;border:1px solid color-mix(in srgb,var(--ink) 45%,var(--paper));border-radius:999px;background:var(--paper);color:var(--ink);font-weight:600;cursor:pointer}
.mbc-crumbs .cur{background:color-mix(in srgb,var(--acc) 30%,var(--paper));font-weight:700;cursor:default}
.mbc-plan{display:flex;flex-wrap:wrap;align-items:flex-start;gap:6px;margin:0 0 10px;padding:6px;border:1px solid color-mix(in srgb,var(--ink) 22%,var(--paper));border-radius:12px;background:var(--street)}
.mbc-ftabs{display:flex;gap:3px;margin:0 0 -1px;padding:0 8px}
.mbc-ftabs button{padding:2px 9px;border:1px solid color-mix(in srgb,var(--ink) 22%,var(--paper));border-bottom:0;border-radius:8px 8px 0 0;background:var(--ground);color:var(--sub2);font-size:var(--mb-fs-s,10px);font-weight:700;cursor:pointer}
.mbc-ftabs button.on{background:var(--street);color:var(--ink)}.mbc-ftabs button.me::after{content:'';display:inline-block;width:5px;height:5px;margin-left:3px;border-radius:50%;background:var(--acc);vertical-align:middle}
.mbc-campus{display:grid;justify-content:center;gap:10px;margin:0 0 10px;padding:10px;border:1px solid color-mix(in srgb,var(--ink) 22%,var(--paper));border-radius:12px;background:repeating-linear-gradient(90deg,transparent 0 6px,color-mix(in srgb,var(--ink) 7%,transparent) 6px 7px),var(--street)}
.mbc-bd{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-width:0;min-height:62px;padding:6px 3px;border:1px solid color-mix(in srgb,var(--ink) 12%,transparent);border-radius:10px;background:var(--c-work);color:var(--ink);cursor:pointer}
.mbc-bd:nth-of-type(3n+1){background:var(--c-school)}.mbc-bd:nth-of-type(3n+2){background:var(--c-home)}
.mbc-bd b{max-width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:keep-all;text-align:center;line-height:1.15;font-size:var(--mb-fs,12px)}.mbc-bd small{font-size:8.5px;color:var(--sub2)}
.mbc-bd.here{outline:2px solid var(--acc);outline-offset:2px}.mbc-bd>.mbc-star{right:-4px;top:-5px}.mbc-bd>.mbc-faces{position:absolute;right:-3px;bottom:-4px}
.mbc-bd0{display:none;min-height:62px;border:1px dashed color-mix(in srgb,var(--ink) 25%,transparent);border-radius:10px}.mbc-arr .mbc-bd0{display:block}
.mbc-tools{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:0 0 8px}
.mbc-tool{display:inline-flex;align-items:center;gap:3px;padding:1px 7px;border:1px solid color-mix(in srgb,var(--ink) 40%,var(--paper));border-radius:999px;background:var(--paper);color:var(--ink);font-size:var(--mb-fs-s,10px);cursor:pointer}
.mbc-tool.on{background:color-mix(in srgb,var(--acc) 34%,var(--paper));font-weight:700}
.mbc-arr [data-drag]{cursor:grab;touch-action:none}.mbc-arr [data-drag].drag{z-index:9;cursor:grabbing;opacity:.9}
.mbc-wrap.mbc-arr .mbc-b:not(.mbc-pl){outline:1px dashed color-mix(in srgb,var(--ink) 22%,transparent);outline-offset:-2px}
.mbc-arrhint{display:flex;align-items:center;gap:4px;margin:-2px 0 8px;font-size:var(--mb-fs-s,10px);color:var(--sub2)}
.mbc-go{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:6px}.mbc-go>small{display:inline-flex;align-items:center;gap:3px;width:100%;color:var(--sub2);font-size:var(--mb-fs-s,10px)}
.mbc-opt{display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border:1px solid color-mix(in srgb,var(--ink) 40%,var(--paper));border-radius:999px;background:var(--paper);color:var(--ink);font-size:var(--mb-fs-s,10px);font-weight:600;cursor:pointer}
.mbc-opt.best{background:color-mix(in srgb,var(--acc) 30%,var(--paper))}.mbc-opt:hover{filter:brightness(.97)}
.mbc-kind{flex:none;padding:0 6px;border-radius:999px;background:var(--ground);font-size:9px;color:var(--sub2)}
.mbc-ed{margin:0 0 10px;font-size:var(--mb-fs-s,10px)}.mbc-ed>summary{display:inline-flex;align-items:center;gap:3px;min-height:0!important;color:var(--sub2);cursor:pointer;list-style:none}.mbc-ed .mb4-btnrow{margin-top:5px}
.mbc-fl{flex:1 1 124px;min-width:0;padding:4px;border:1px dashed color-mix(in srgb,var(--ink) 26%,var(--paper));border-radius:9px}
.mbc-fl.cur{border-style:solid;border-color:color-mix(in srgb,var(--ink) 50%,var(--paper))}
.mbc-fl h6{display:flex;align-items:center;gap:3px;margin:0 0 4px;font-size:9px;font-weight:700;color:var(--sub2)}.mbc-fl.cur h6{color:var(--ink)}
.mbc-rooms{display:grid;grid-template-columns:repeat(var(--n,2),minmax(0,150px));justify-content:center;gap:4px}
.mbc-rm{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;min-height:44px;padding:4px 2px;border:1px solid color-mix(in srgb,var(--ink) 12%,transparent);border-radius:7px;background:var(--c-other);color:var(--ink);font-size:9px;font-weight:600;cursor:pointer}
.mbc-rm>span:not(.mbc-faces){max-width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:keep-all;text-align:center;line-height:1.15}
.mbc-rm.wide{grid-column:span 2}
.mbc-rm.ty-room{background:var(--c-home)}.mbc-rm.ty-work{background:var(--c-work)}.mbc-rm.ty-kitchen{background:var(--c-food)}.mbc-rm.ty-store{background:var(--c-other)}.mbc-rm.ty-out{background:var(--c-street)}.mbc-rm.ty-wet{background:var(--c-bath)}.mbc-rm.ty-door{background:var(--c-school)}
.mbc-rm.ty-stairs,.mbc-rm.ty-lift{background:var(--paper);border:1px dashed color-mix(in srgb,var(--ink) 40%,transparent);min-height:30px}
.mbc-rm.faint{opacity:.55;border:1px dashed color-mix(in srgb,var(--ink) 40%,transparent)}.mbc-rm.here{outline:2px solid var(--acc);outline-offset:1px}.mbc-rm.sel{box-shadow:0 0 0 2px var(--ink)}
.mbc-rm>.mbc-star{right:-4px;top:-5px}.mbc-lock{position:absolute;right:2px;top:2px;color:var(--sub2)}.mbc-rm>.mbc-faces{position:absolute;right:-3px;bottom:-4px}
.mbc-none{display:flex;align-items:center;gap:5px;margin:0;padding:10px 6px;font-size:var(--mb-fs-s,10px);color:var(--sub2)}
.mbc-h{display:flex;align-items:center;gap:4px;margin:0 0 4px;font-size:var(--mb-fs-s,10px);font-weight:700;color:var(--sub2)}
.mbc-reach{display:flex;flex-direction:column;gap:3px;margin:0 0 10px;padding:0;list-style:none}
.mbc-rc{display:flex;align-items:center;gap:5px;width:100%;min-width:0;padding:4px 6px;border:1px solid color-mix(in srgb,var(--ink) 26%,var(--paper));border-radius:8px;background:var(--paper);color:var(--ink);font-size:var(--mb-fs,12px);text-align:left;cursor:pointer}
.mbc-rc b{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:600}.mbc-rc.new{border-style:dashed}
.mbc-trip{display:inline-flex;align-items:center;gap:2px;flex:none;padding:0 5px;border:1px solid color-mix(in srgb,var(--ink) 20%,transparent);border-radius:999px;background:color-mix(in srgb,var(--acc) 20%,var(--paper))}.mbc-trip small{font-size:9px;color:var(--ink)}
.mbc-tie{display:grid;place-items:center;flex:none;color:var(--sub2)}
.mbc-detail{margin:0 0 10px;padding:7px 9px;border:1px solid color-mix(in srgb,var(--ink) 30%,var(--paper));border-radius:12px;background:var(--paper)}
.mbc-detail h5{display:flex;align-items:center;gap:5px;margin:0 0 5px;font-size:var(--mb-fs,12px)}.mbc-detail h5 b{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.mbc-dr{display:flex;gap:6px;align-items:baseline;margin:2px 0;font-size:var(--mb-fs-s,10px);line-height:1.45}.mbc-dr>i{flex:none;width:12px;color:var(--sub2);transform:translateY(2px)}.mbc-dr>span{flex:1;min-width:0;overflow-wrap:anywhere}
.mbc-detail .mb4-btnrow{margin-top:6px}
.mbx-photo{margin-top:8px;border-radius:10px;overflow:hidden;background:var(--fill)}
.mbx-photo img{display:block;width:100%;max-height:200px;object-fit:cover}
.mbx-edit{margin-top:10px;padding-top:10px;border-top:1px dashed var(--line);display:flex;flex-direction:column;gap:8px}
@media (prefers-reduced-motion:no-preference){.mbc-pl.here .mbc-badge{animation:mbc-here 2.4s ease-in-out infinite}@keyframes mbc-here{50%{outline-offset:4px}}}

.mbc{--street:color-mix(in srgb,var(--ink) 11%,var(--paper))}
.mbc-scroll{background:color-mix(in srgb,var(--ink) 4%,var(--paper))}
.mbc-grid{border-radius:14px}
.mbc-b{box-shadow:0 0 0 2px color-mix(in srgb,var(--paper) 70%,var(--street))}
button.mbc-pl{rotate:var(--j,0deg);transition:rotate .15s}button.mbc-pl:hover{rotate:0deg}
.mbc-arr button.mbc-pl{rotate:0deg}
.sh-village .mbc-scroll{background:color-mix(in srgb,#3aa35f 16%,var(--paper))}.sh-village .mbc-grid{--street:color-mix(in srgb,#c9a96e 34%,var(--paper));background:transparent}.sh-village .mbc-b{border-radius:40% 44% 38% 46%}
.sh-island .mbc-scroll{background:radial-gradient(circle at 30% 120%,transparent 46%,color-mix(in srgb,#fff 22%,transparent) 47% 52%,transparent 53%) 0 0/16px 10px,var(--water)}.sh-island .mbc-grid{margin:18px auto;border-radius:38%/30%;box-shadow:0 0 0 7px color-mix(in srgb,#e9cf8f 55%,var(--paper))}
.sh-grid .mbc-grid{border-radius:6px}
.mbc-peek{display:flex;flex-wrap:wrap;justify-content:center;gap:2px;max-width:96%;margin-top:2px;cursor:zoom-in}
.mbc-peek i{display:inline-block;max-width:100%;padding:0 4px;border:1px solid color-mix(in srgb,var(--ink) 40%,var(--paper));border-radius:5px;background:var(--paper);font-size:8.5px;font-style:normal;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mbc-peek i.dim{color:var(--sub2);border-style:dashed}
.mbc-zoom{display:inline-flex;align-items:center;gap:2px}.mbc-zoom b{min-width:34px;font-size:var(--mb-fs-s,10px);text-align:center}.mbc-zoom .mbc-tool{padding:1px 5px}.mbc-tool:disabled{opacity:.4;cursor:default}
.mbc-shape{height:22px;margin:0;padding:0 4px;border:1px solid color-mix(in srgb,var(--ink) 40%,var(--paper));border-radius:999px;background:var(--paper);color:var(--ink);font-size:var(--mb-fs-s,10px)}
.mbc-detail{padding:12px 14px;border-width:1.5px;box-shadow:2px 2px 0 color-mix(in srgb,var(--ink) 70%,var(--paper))}
.mbc-detail h5{gap:8px;margin:0 0 8px;font-size:calc(15px * var(--mb-k,1))}
.mbc-detail .mbc-dr{font-size:calc(12px * var(--mb-k,1));padding:2px 0}
.mbc-detail .mbx-photo img{max-height:220px}

i.mbc-b.e-house{opacity:.55;background:linear-gradient(135deg,transparent 0 60%,color-mix(in srgb,var(--ink) 5%,transparent) 60%) ,radial-gradient(circle at 50% 50%,transparent 0 0) ,repeating-linear-gradient(90deg,transparent 0 12%,color-mix(in srgb,#d98f62 24%,var(--lot)) 12% 38%,transparent 38% 50%) 0 22%/100% 30% no-repeat,repeating-linear-gradient(90deg,transparent 0 55%,color-mix(in srgb,#8fa3c8 26%,var(--lot)) 55% 85%,transparent 85% 100%) 0 70%/100% 32% no-repeat,var(--lot)}
i.mbc-b.e-tree{opacity:.45;background:radial-gradient(circle,color-mix(in srgb,#2f8a4f 34%,transparent) 0 3px,transparent 3.6px) 4px 5px/19px 17px,color-mix(in srgb,#3aa35f 14%,var(--lot));border-radius:38% 44% 36% 46%}
i.mbc-b.e-lawn{opacity:.45;background:color-mix(in srgb,#3aa35f 18%,var(--lot));border-radius:12px}
i.mbc-b.e-plaza{opacity:.5;background:radial-gradient(circle,color-mix(in srgb,var(--ink) 14%,transparent) 0 1px,transparent 1.4px) 0 0/8px 8px,color-mix(in srgb,#e9d9b0 32%,var(--lot))}
.mbc-grid.peek .mbc-badge{width:40%!important}.mbc-grid.peek .mbc-lb{font-size:12px}.mbc-grid.peek .mbc-peek i{font-size:10.5px;padding:1px 6px}
`;
const ui = { sel: '', edit: '', pinpick: false, add: false, level: 'all' };
const CSS_ESC = (v) => String(v).replace(/["\\]/g, '\\$&');
const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export default {
    api: 1, id: 'map', name: '지도', icon: '🗺', color: '#2f9e7a', cost: 'zero',
    desc: '다녀온 곳을 길과 블록이 있는 지도로 그려요. 누가 어디 있는지, 가는 길, 건물 안(층별 평면도)까지 보여 줘요. 🧭 장면이 적어 둔 걸 읽기만 해요.',
    watch: ['loc', 'with', 'time', 'date', 'mood'],
    start: () => ({ ...newClock(), cur: '', room: '', with: [], P: {}, E: {}, seen: {}, route: { day: 1, list: [] } }),
    reduce,
    widget(S) { const T = S?.route?.day === S?.day ? S.route.list.map((k) => S.P[k]?.name).filter(Boolean).slice(-4) : []; const cur = S?.P?.[S.cur]; return T.length > 1 ? `<div class="mb4-row"><span class="mb4-row-v" data-trc="place">${T.map((n) => esc(clip(n, 14))).join(' → ')}</span></div>` : cur ? `<div class="mb4-row"><span class="mb4-row-k">📍 지금</span><span class="mb4-row-v" data-trc="place">${esc(cur.name)}</span></div>` : ''; },
    widgetTitle: '오늘 다닌 길',
    render(el, api) {
        const st = api.store, env = { peek: api.env.peek, kit: api.kit, face: api.kit.face, user: api.env.user, plan: api.isOn?.('schedule') ? nowBy(api.env.peekStore?.('schedule')?.items, api.state(), api.env.peekStore?.('calendar')?.start ?? '') : [] };
        if (ui.st !== st) Object.assign(ui, { st, sel: '', edit: '', pinpick: false, add: false, busy: false, raw: false, level: 'all', inside: '', room: '', legend: false, bld: '', floor: null, arr: false, undo: null, inedit: false, zoom: 1 });   // another chat: start fresh
        const want = takeFocus(); if (want) { ui.level = want; ui.inside = ''; ui.room = ''; ui.sel = want === 'in' ? ' ' : ''; }   // (the panel's 시간·장소 line: straight inside where the story is)
        const keyOf = (name) => norm(name);
        const save = () => { api.save(); paint(); };
        // 「여기로 가기」: the story's clock moves on by the trip, the move is written down (two hand-made lines on the newest
        // reply, the same ones the reader writes), and the next reply is told once to begin with the arrival. No model call.
        const travelTo = (name, n) => {
            const V = ui.V, S = api.state(), p = V?.M.byKey.get(keyOf(name)), o = p && V.cur ? options(V, st, V.cur, p)[n] ?? options(V, st, V.cur, p)[0] : null;
            if (!p) return;
            if (!o || !api.fix) { if (api.say(`${name}(으)로 간다.`)) api.toast('입력창에 적어 뒀어요. 고쳐서 보내면 돼요.'); return; }
            const lines = CM.tripLines(p.name, p.area, o.total);
            if (!lines.every(([k, v]) => api.fix(k, v))) return;
            const told = api.direct?.(CM.tripNote(p.name, o, api.env.user || '{{user}}')) === true;
            if (!told) api.say?.(`${name}에 도착했다.`);
            ui.sel = ''; ui.edit = '';
            api.toast(`${o.text} — 이야기 시간이 ${o.total}분 흘렀어요.${told ? ' 다음 답은 도착하는 장면으로 시작해요.' : ' 입력창에 한 줄 적어 뒀어요.'}`);
            void S; paint();
        };
        // 「배치 고치기」: a badge · a building · a room is dragged to another block (mouse, or a finger). Only while the switch is on.
        const dragWire = () => {
            if (!ui.arr) return;
            for (const b of el.querySelectorAll('.mbc-arr [data-drag]')) b.addEventListener('pointerdown', (e) => {
                if (e.button > 0) return;
                e.preventDefault();
                const x0 = e.clientX, y0 = e.clientY; let moved = false;
                const mv = (m) => { const dx = m.clientX - x0, dy = m.clientY - y0; if (!moved && Math.hypot(dx, dy) < 5) return; moved = true; b.classList.add('drag'); b.style.transform = `translate(${dx}px,${dy}px)`; };
                const up = (m) => {
                    document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up);
                    b.style.transform = ''; b.classList.remove('drag');
                    if (!moved || m.type === 'pointercancel') return;
                    b.style.pointerEvents = 'none';
                    const under = document.elementFromPoint?.(m.clientX, m.clientY); b.style.pointerEvents = '';
                    drop(b, under);
                };
                document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
            });
        };
        // (also called by the tests: what is dropped where)
        const drop = (b, under) => {
            const room = b.classList.contains('mbc-rm');
            if (room) {
                const to = under?.closest?.('.mbc-rm'), fl = b.dataset.fl; if (!to || to === b || to.dataset.fl !== fl) return false;
                const names = [...b.parentElement.querySelectorAll('.mbc-rm')].map((x) => x.dataset.drag), was = st.rorder?.[fl] ?? null;
                (st.rorder ??= {})[fl] = CM.reorder(names, b.dataset.drag, to.dataset.drag);
                ui.undo = { fl, was }; save(); return true;
            }
            const cell = under?.closest?.('[data-c][data-r]'), host = b.closest('[data-grid]'); if (!cell || !host || !host.contains(cell)) return false;
            const grid = host.dataset.grid === 'sub' ? st.sub?.[ui.V?.M.byKey.get(norm(ui.inside ?? ''))?.key ?? api.state().cur] : st.grid;
            const r = grid && CM.move(grid, b.dataset.drag, Number(cell.dataset.c), Number(cell.dataset.r));
            if (!r) return false;
            ui.undo = { grid, undo: r.undo }; save(); return true;
        };
        ui.drop = drop;
        const paint = () => {
            ui.width = Math.max(180, (el.clientWidth || 300) - 4);
            el.innerHTML = view(api.state(), env, st, ui);
            if (ui.fresh) { ui.fresh = false; try { api.save(); } catch (e) { /* kept for this visit */ } }   // new places got their blocks: remembered, so they never move
            api.kit.acts(el, {
                mapsel: (v) => { ui.sel = v; ui.edit = ''; ui.room = ''; paint(); },
                lvl: (v) => { ui.level = v === 'in' ? 'in' : 'all'; ui.room = ''; ui.bld = ''; ui.floor = null; ui.edit = ''; ui.sel = v === 'in' ? ' ' : ''; if (v !== 'in') ui.inside = ''; paint(); },
                inside: (v) => { ui.level = 'in'; ui.inside = v; ui.sel = ' '; ui.room = ''; ui.edit = ''; ui.bld = ''; ui.floor = null; paint(); },
                room: (v) => { if (ui.arr) return; ui.room = ui.room === v ? '' : v; ui.inedit = !!ui.room && ui.inedit; paint(); },
                bld: (v) => { if (ui.arr) return; ui.bld = v; ui.room = ''; ui.floor = null; paint(); },
                floor: (v) => { ui.floor = Number(v); ui.room = ''; paint(); },
                arr: () => { ui.arr = !ui.arr; paint(); },
                zoom: (v) => { const i = ZOOMS.indexOf(ZOOMS.includes(ui.zoom) ? ui.zoom : 1); ui.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i + Number(v)))]; paint(); },
                shape: (v) => { if (v === 'auto') delete st.shape; else st.shape = v; save(); },
                undo: () => { const u = ui.undo; ui.undo = null; if (!u) return; if (u.grid) CM.unmove(u.grid, u.undo); else if (u.fl) { if (u.was) st.rorder[u.fl] = u.was; else delete st.rorder[u.fl]; } save(); },
                trip: (v, b) => travelTo(v, Number(b?.dataset.m ?? 0)),
                tripset: (v) => { const S = api.state(), k = pairKey(S.cur, keyOf(v)), mins = Math.round(Number(api.kit.val(el, '[data-f="tripmins"]'))), mode = api.kit.val(el, '[data-f="tripmode"]'); if (!(mins > 0) || !CM.MODES[mode]) { api.toast('걸리는 시간을 분으로 적어 주세요.', 'warning'); return; } (st.trip ??= {})[k] = { mode, mins: Math.min(2880, mins) }; save(); },
                tripclear: (v) => { delete st.trip?.[pairKey(api.state().cur, keyOf(v))]; save(); },
                addroom: (v) => { const t = api.kit.val(el, '[data-f="newroom"]').slice(0, 60), k = keyOf(v); if (!t) return; const T = ((st.tree ??= {})[k] ??= {}); T.add = [...new Set([...(T.add ?? []), t])].slice(-40); T.del = (T.del ?? []).filter((x) => norm(x) !== norm(t)); ui.inedit = true; save(); },
                delroom: (v) => { const k = ui.V?.M.byKey.get(norm(ui.inside ?? ''))?.key ?? api.state().cur, T = ((st.tree ??= {})[k] ??= {}); T.add = (T.add ?? []).filter((x) => norm(x) !== norm(v)); T.del = [...new Set([...(T.del ?? []), v])]; ui.room = ''; save(); },
                renroom: (v) => { const to = api.kit.val(el, '[data-f="renroom"]').slice(0, 60); if (!to || to === v) return; const k = ui.V?.M.byKey.get(norm(ui.inside ?? ''))?.key ?? api.state().cur, T = ((st.tree ??= {})[k] ??= {}); if ((T.add ?? []).includes(v)) T.add = T.add.map((x) => (x === v ? to : x)); else (T.ren ??= {})[v] = to; ui.room = ''; save(); },
                legend: () => { ui.legend = !ui.legend; paint(); },
                far: (v) => { const k = keyOf(v), isFar = (st.far ?? []).includes(k) || (!(st.near ?? []).includes(k) && !st.grid?.at?.[k] && el.querySelector(`.mbc-far[data-v="${CSS_ESC(v)}"]`)); st.far = (st.far ?? []).filter((x) => x !== k); st.near = (st.near ?? []).filter((x) => x !== k); (isFar ? st.near : st.far).push(k); save(); },
                edit: (v) => { ui.edit = ui.edit === keyOf(v) ? '' : keyOf(v); if (v && ui.level !== 'in') ui.sel = v; paint(); },
                pinpick: () => { ui.pinpick = !ui.pinpick; paint(); },
                pin: (v) => { const S = api.state(), everyone = [...new Set([...(api.env.user ? [api.env.user] : []), ...S.with, ...Object.keys(S.seen)])]; st.pins = toggle(Array.isArray(st.pins) ? st.pins : everyone, v); save(); },
                pinall: () => { delete st.pins; save(); },
                unhide: () => { st.hide = []; save(); },
                hide: (v) => { st.hide = [...new Set([...(st.hide ?? []), keyOf(v)])]; ui.sel = ''; ui.edit = ''; save(); },
                drop: (v) => { st.extra = (st.extra ?? []).filter((n) => keyOf(n) !== keyOf(v)); ui.sel = ''; ui.edit = ''; save(); },
                kind: (v) => { (st.kind ??= {})[ui.edit] = v; save(); },
                note: (v) => { const t = String(v).trim().slice(0, 120); if (t) (st.note ??= {})[ui.edit] = t; else delete st.note?.[ui.edit]; save(); },
                photo: (v) => { const t = String(v).trim(); if (!t) delete st.photo?.[ui.edit]; else if (okPhoto(t)) (st.photo ??= {})[ui.edit] = t.slice(0, 400); else { api.toast('https:// 로 시작하는 그림 주소를 넣어 주세요.', 'warning'); return; } save(); },
                link: (v) => {
                    const S = api.state(), e = pairKey(ui.edit, keyOf(v));
                    const on = (st.links ?? []).includes(e) || (S.E[e] && !(st.cuts ?? []).includes(e));
                    if (on) { st.links = (st.links ?? []).filter((x) => x !== e); if (S.E[e]) st.cuts = [...new Set([...(st.cuts ?? []), e])]; }
                    else { st.cuts = (st.cuts ?? []).filter((x) => x !== e); if (!S.E[e]) st.links = [...new Set([...(st.links ?? []), e])]; }
                    save();
                },
                add: (v) => {
                    const name = api.kit.val(el, '[data-f="newplace"]').slice(0, 60);
                    if (!name) return;
                    if (api.state().P[keyOf(name)] || (st.extra ?? []).some((n) => keyOf(n) === keyOf(name))) { st.hide = (st.hide ?? []).filter((k) => k !== keyOf(name)); api.toast('이미 지도에 있는 곳이에요.'); }
                    else if ((st.extra ?? []).length >= 30) { api.toast('직접 넣는 곳은 30곳까지예요.', 'warning'); return; }
                    else st.extra = [...(st.extra ?? []), name];
                    if (v && v !== '그 밖') (st.extraArea ??= {})[keyOf(name)] = v;
                    ui.sel = name; ui.edit = ''; save();
                },
                go: (v) => travelTo(v, 0),
                geoclear: () => { st.geoPrev = st.geo; delete st.geo; save(); },
                // 🧭 one model call, out of character: the setting's layout, kept until asked again
                geo: async () => {
                    if (ui.busy) return;
                    ui.busy = true; paint();
                    const S = api.state(), M = model(S, env, st), log = api.core?.log?.() ?? [];
                    const known = M.places.filter((p) => p.visits || (st.extra ?? []).includes(p.name)).map((p) => ({ name: p.name, area: p.area, rooms: p.rooms, visits: p.visits }));
                    const raw = await api.ask(geoPrompt({ known, recent: api.env.recent?.(4)?.join('\n\n') ?? '', facts: api.facts?.() ?? '', lore: await api.lore?.(6000) ?? '', prev: geoText(st.geo) }), 1800);
                    ui.busy = false;
                    const G = parseGeo(raw);
                    if (!G.places.length) { api.toast('지도를 못 받았어요. 다시 눌러 주세요.', 'warning'); paint(); return; }
                    if (st.geo) st.geoPrev = st.geo;
                    st.geo = { ...G, at: log.at(-1)?.i ?? 0, n: log.length };
                    ui.raw = true; api.toast(`🧭 구역 ${G.zones.length}개, 장소 ${G.places.length}곳을 정리했어요.`); save();
                },
                geosave: () => {
                    const G = parseGeo(api.kit.val(el, '[data-f="georaw"]'));
                    if (!G.places.length) { api.toast('PLACE 줄이 하나도 없어요.', 'warning'); return; }
                    st.geoPrev = st.geo; st.geo = { ...G, at: st.geo?.at, n: st.geo?.n }; ui.raw = false; save();
                },
                geoundo: () => { if (!st.geoPrev) return; [st.geo, st.geoPrev] = [st.geoPrev, st.geo]; save(); },
            });
            el.querySelector('[data-f="georaw"]')?.closest('details')?.addEventListener('toggle', (e) => { ui.raw = e.target.open; });
            el.querySelector('.mbc-ed')?.addEventListener('toggle', (e) => { ui.inedit = e.target.open; });
            dragWire();
            // 4.25 ctrl + wheel (a trackpad pinch too) zooms the map, one step per gesture
            el.querySelector('.mbc-scroll')?.addEventListener('wheel', (e) => {
                if (!e.ctrlKey) return;
                e.preventDefault();
                const now = Date.now(); if (now - (ui.wheelAt ?? 0) < 220) return; ui.wheelAt = now;
                const i = ZOOMS.indexOf(ZOOMS.includes(ui.zoom) ? ui.zoom : 1), j = Math.max(0, Math.min(ZOOMS.length - 1, i + (e.deltaY < 0 ? 1 : -1)));
                if (j !== i) { ui.zoom = ZOOMS[j]; paint(); }
            }, { passive: false });
        };
        paint();
    },
    css: CSS + '.mbg-raw{width:100%;min-height:150px;font:12px/1.4 ui-monospace,monospace}',
    _t: { reduce, stationOf, route, view, model, scene, guessKind, options, ui },
};
