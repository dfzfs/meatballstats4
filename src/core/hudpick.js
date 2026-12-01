// Pure: what the game screen (src/ui/hud.js) shows in each panel, and what changed since the last reading.
// Same rules as 「미트볼 순간」's src/diff.js (money, got · gave, new promise, affection, ties, needs and gauges ±3),
// kept here so Meatball does not depend on the other extension. No DOM, no model call.
import { tileOf } from '../ui/board.js';

const num = (v) => typeof v === 'number' && Number.isFinite(v);
const fmt = (n) => Number(n).toLocaleString('ko-KR');
const sign = (n) => (n > 0 ? `+${fmt(n)}` : `−${fmt(Math.abs(n))}`);
const room = (loc) => String(loc ?? '').split('>').map((x) => x.trim()).filter(Boolean).at(-1) ?? '';
export const NEEDS = [['food', '허기', '🍞'], ['rest', '졸림', '😴'], ['clean', '청결', '🫧'], ['social', '사람', '🫂']];
const pairs = (b) => Object.values(b?.pairs ?? {}).filter((p) => p && p.a && p.b);
const other = (p, me) => (p.a === me ? p.b : p.b === me ? p.a : '');
const promise = (what) => String(what ?? '').replace(/^[^=]*=/, '').trim();

// which drawing the place gets: the map's own kind for where we are, else the name of the room
export function placeTile(scene, map) {
    const P = map?.cur ? map.P?.[map.cur] : null;
    if (P) return tileOf(P.kind, P.name ?? '');
    const t = tileOf('', room(scene?.loc));
    return t !== 'place' ? t : tileOf('', String(scene?.loc ?? ''));   // the room says nothing: the bigger places may
}
export const dots = (a) => (num(a) ? Math.max(0, Math.min(5, Math.round(a / 20))) : null);

// ── 4.20: the four-corner game screen ──
// a bag holds names: anything else (an object without a name, an empty word, one stray latin letter or sign) is left out
export function cleanItems(items) {
    const out = [];
    for (const it of Array.isArray(items) ? items : []) {
        const n = (typeof it === 'string' ? it : typeof it === 'number' ? String(it) : typeof it?.name === 'string' ? it.name : '').trim();
        if (!n || /^\[object .*\]$/.test(n) || /^(undefined|null|NaN)$/.test(n) || /^[\x00-\x7f]$/.test(n) || !/[\p{L}\p{N}]/u.test(n)) continue;
        out.push(n);
    }
    return out;
}
// the hotbar: newest first, each with how many there are
export function slots(wallet, max = 6) {
    const all = cleanItems(wallet?.items).reverse(), qty = wallet?.qty ?? {};
    const list = all.slice(0, max).map((name) => { const n = Number(qty[name.toLowerCase()]); return { name, n: Number.isFinite(n) && n > 1 ? Math.round(n) : 1 }; });
    return { list, more: Math.max(0, all.length - list.length) };
}
// hunger as five small pictures: how many are still full (0..5)
export const pips = (v) => (num(v) ? Math.max(0, Math.min(5, Math.round(v / 20))) : 0);
// the quest note: the most pressing open promises first (late, then the nearest day, then the newest), each with a D-day tag
export function quests(todo, next = '') {
    const day = num(todo?.clock?.day) ? todo.clock.day : null;
    const list = (todo?.open ?? []).filter((p) => p && promise(p.what)).map((p, n) => {
        const left = day != null && num(p.due) ? p.due - day : null;
        return { what: promise(p.what), left, late: left != null && left < 0, tag: left == null ? '' : left < 0 ? '지남' : left === 0 ? 'D-day' : `D-${left}`, n };
    }).sort((a, b) => ((a.left ?? 1e9) - (b.left ?? 1e9)) || (b.n - a.n));
    if (next) list.push({ what: String(next), left: null, late: false, tag: '📆', n: -1 });
    return list;
}
// one small picture for the weather words (Korean or English); '' when there are none
const WEATHER = [['⛈️', /thunder|storm|번개|천둥|폭풍|뇌우/i], ['❄️', /snow|sleet|blizzard|눈(?!부)|진눈/i], ['🌧️', /rain|drizzle|shower|비|소나기|장마/i], ['🌫️', /fog|mist|haze|안개|연무/i], ['🍃', /wind|breez|gale|바람/i], ['☁️', /cloud|overcast|gr[ae]y|흐림|흐린|구름/i], ['☀️', /sun|clear|fine|bright|맑|화창|쾌청|햇/i], ['🌙', /moon|star|달|별/i]];
export const weatherIcon = (text) => { const t = String(text ?? '').trim(); return t ? WEATHER.find(([, re]) => re.test(t))?.[0] ?? '⛅' : ''; };
export const TOD_ICON = { dawn: '🌅', morning: '🌤️', noon: '☀️', afternoon: '🌞', evening: '🌇', night: '🌙', midnight: '🌌' };

// s: { scene, map, wallet, cash, life, lifeOn, stats, bars, heart, bonds, todo } (any may be missing)
// x: { me, date, next } (strings worked out by the caller with the apps' own helpers)
export function pick(s, x = {}) {
    const me = x.me ?? '', sc = s.scene, out = {};
    if (sc) {
        out.place = { name: room(sc.loc) || '어딘가', full: String(sc.loc ?? ''), tile: placeTile(sc, s.map), date: x.date ?? '', tod: sc.tod ?? '', weather: sc.weather ?? '' };
        const tie = Object.fromEntries(pairs(s.bonds).filter((p) => other(p, me)).map((p) => [other(p, me), p.tie ?? '']));
        out.people = (sc.with ?? []).filter((n) => n && n !== me).slice(0, 5).map((name) => {
            const h = s.heart?.d?.[`${name}>${me}`];
            return { name, dots: h?.hist?.length ? dots(h.a) : null, heart: h?.hist?.length && num(h.a) ? Math.round(h.a) : null, tie: tie[name] ?? '' };
        });
    }
    const needs = s.life ? NEEDS.filter(([k]) => (!s.lifeOn || s.lifeOn.includes(k)) && num(s.life[k])).map(([k, name, icon]) => ({ k, name, icon, v: Math.round(s.life[k]) })).sort((a, b) => a.v - b.v).slice(0, 4) : [];
    const bars = s.stats ? (s.bars ?? []).slice(0, 3).map((b) => { const max = num(s.stats.max?.[b.key]) && s.stats.max[b.key] > 0 ? s.stats.max[b.key] : b.max || 100, v = num(s.stats.v?.[b.key]) ? s.stats.v[b.key] : max; return { k: b.key, name: b.name ?? b.key, icon: b.icon ?? '', v, pct: Math.round((v / max) * 100) }; }) : [];
    const cash = num(s.cash) ? s.cash : num(s.wallet?.cash) ? s.wallet.cash : null;
    if (s.wallet || s.life || s.stats) out.me = { cash: s.wallet ? cash : null, needs, bars };
    if (s.todo || x.next) out.quests = quests(s.todo, x.next);
    if (s.bag || s.wallet?.items) out.slots = slots(s.bag ?? s.wallet);
    if (s.todo || x.next) out.todo = { open: (s.todo?.open ?? []).slice(-4).map((p) => ({ what: promise(p.what), late: p.due != null && num(s.todo?.clock?.day) && p.due < s.todo.clock.day })), next: x.next ?? '' };
    if (s.bag || s.wallet?.items) out.bag = cleanItems((s.bag ?? s.wallet).items).slice(-8).reverse();
    return out;
}

// -> a small comparable picture of the parts that can «fly up»
export function snapshot(s, me) {
    const heart = {}, ties = {};
    for (const [k, d] of Object.entries(s.heart?.d ?? {})) { const [a, b] = k.split('>'); if (b === me && a && num(d?.a)) heart[a] = Math.round(d.a); }
    for (const p of pairs(s.bonds)) { const o = other(p, me); if (o) ties[o] = p.lvl ?? 0; }
    const gauges = {};
    if (s.life) for (const [k, name, icon] of NEEDS) if (num(s.life[k])) gauges[k] = { v: Math.round(s.life[k]), name, icon };
    if (s.stats?.v) for (const b of s.bars ?? []) { const max = num(s.stats.max?.[b.key]) && s.stats.max[b.key] > 0 ? s.stats.max[b.key] : b.max || 100; if (num(s.stats.v[b.key])) gauges[`s:${b.key}`] = { v: Math.round((s.stats.v[b.key] / max) * 100), name: b.name ?? b.key, icon: b.icon ?? '' }; }
    const cash = num(s.cash) ? s.cash : num(s.wallet?.cash) ? s.wallet.cash : null;
    return { cash, items: (s.bag?.items ?? s.wallet?.items ?? []).map(String), todo: (s.todo?.open ?? []).map((p) => promise(p.what)), heart, ties, gauges };
}
// -> at most 4 [{ slot: 'me'|'people'|'todo'|'bag', who?, text, tone: 'up'|'down' }], the most telling first
export function changes(a, b, max = 4) {
    if (!a || !b) return [];
    const out = [];
    if (a.cash != null && b.cash != null && a.cash !== b.cash) out.push({ slot: 'me', text: sign(b.cash - a.cash), tone: b.cash > a.cash ? 'up' : 'down' });
    for (const x of b.items.filter((x) => !a.items.includes(x))) out.push({ slot: 'bag', text: `🎁 ${x}`, tone: 'up' });
    for (const x of a.items.filter((x) => !b.items.includes(x))) out.push({ slot: 'bag', text: `📦 ${x}`, tone: 'down' });
    for (const [who, v] of Object.entries(b.heart)) { const o = a.heart[who]; if (o != null && o !== v) out.push({ slot: 'people', who, text: `${v > o ? '+' : '−'}${Math.abs(v - o)} 💗`, tone: v > o ? 'up' : 'down' }); }
    for (const [who, l] of Object.entries(b.ties)) {
        if (out.some((c) => c.who === who)) continue;
        const o = a.ties[who];
        if (o == null) out.push({ slot: 'people', who, text: '💞 새 인연', tone: 'up' });
        else if (o !== l) out.push({ slot: 'people', who, text: l > o ? '💞 가까워짐' : '💞 멀어짐', tone: l > o ? 'up' : 'down' });
    }
    for (const x of b.todo.filter((x) => !a.todo.includes(x))) out.push({ slot: 'todo', text: `📌 ${x.slice(0, 18)}`, tone: 'up' });
    for (const [k, g] of Object.entries(b.gauges)) { const o = a.gauges[k]; if (!o) continue; const d = g.v - o.v; if (Math.abs(d) >= 3) out.push({ slot: 'me', text: `${g.icon || g.name} ${d > 0 ? '+' : '−'}${Math.abs(d)}`, tone: d > 0 ? 'up' : 'down' }); }
    return out.slice(0, max);
}
// the mascot's face for a set of changes: more good than bad -> happy, more bad -> sad, else nothing
export function moodOf(list) {
    const up = list.filter((c) => c.tone === 'up').length, down = list.length - up;
    return up > down ? 'happy' : down > up ? 'sad' : up ? 'happy' : '';
}
export const isNight = (tod) => tod === 'night' || tod === 'midnight';

// ── 4.21: the edge panel ──
// every need and gauge of 「나」 as one list, the most pressing (lowest) first: [{ k, name, icon, v, pct }]
export function vitals(me) {
    if (!me) return [];
    return [...(me.needs ?? []).map((n) => ({ ...n, pct: n.v })), ...(me.bars ?? [])].map((b) => ({ ...b, pct: Math.max(0, Math.min(100, Math.round(b.pct))) })).sort((a, b) => a.pct - b.pct);
}
// which sections the panel has: only what the switched-on apps can fill, in the panel's own order
export const SECTIONS = ['scene', 'me', 'people', 'todo', 'bag'];
export function sections(P = {}) {
    const out = [];
    if (P.place) out.push('scene');
    if (P.me) out.push('me');
    if (P.place) out.push('people');
    if (P.quests) out.push('todo');
    if (P.slots) out.push('bag');
    return out;
}
// the small dot on a rail icon: 'bad' (something is low or late) · 'acc' (someone is waiting for an answer) · ''
export function alerts(P = {}, wait = null) {
    const low = vitals(P.me).some((b) => b.pct <= 25);
    return { scene: '', me: low ? 'bad' : '', people: wait?.who ? 'acc' : '', todo: (P.quests ?? []).some((q) => q.late) ? 'bad' : (P.quests ?? []).some((q) => q.left === 0) ? 'acc' : '', bag: '' };
}
