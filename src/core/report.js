// Pure: 📋 오늘 현황 — what the story's current day changed, worked out from what the ledger already holds
// (snapshots from core/hudpick.js, the wallet's money log, the todo app's closed promises). No DOM, no model call.
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const promise = (what) => String(what ?? '').replace(/^[^=]*=/, '').trim();

// days[i] = the scene's day after message i (null = not known there). -> the first message of the newest day.
// Unknown days between today's messages count as today; no known day at all -> 0 (the whole chat).
export function dayStart(days) {
    let k = days.length - 1;
    while (k >= 0 && !num(days[k])) k--;
    if (k < 0) return 0;
    const d = days[k];
    let start = k;
    for (let i = k - 1; i >= 0; i--) { if (days[i] === d) start = i; else if (num(days[i])) break; }   // unknowns between two of today's messages are today
    return start;
}

// before / now: hudpick.snapshot() at the start of the day and now · log: the wallet's [{ d, why, i }]
// closed: the todo app's [{ what, st, end }] · from: dayStart() · day: the scene's day now (for closed promises)
// -> { money: { in, out, rows[{ d, why }] }, got[], gave[], added[], closed[{ what, st }], people[{ who, text, tone }], low[{ name, icon, v }], empty }
export function today({ before, now, log = [], closed = [], from = 0, day = null }) {
    const b = before ?? { items: [], todo: [], heart: {}, ties: {}, gauges: {} }, n = now ?? b;
    const rows = (Array.isArray(log) ? log : []).filter((l) => l && num(l.d) && l.d !== 0 && (l.i == null || l.i >= from));
    const money = { in: rows.filter((l) => l.d > 0).reduce((a, l) => a + l.d, 0), out: rows.filter((l) => l.d < 0).reduce((a, l) => a - l.d, 0), rows: rows.slice(-8).reverse().map((l) => ({ d: l.d, why: String(l.why ?? '') })) };
    const got = n.items.filter((x) => !b.items.includes(x)), gave = b.items.filter((x) => !n.items.includes(x));
    const added = n.todo.filter((x) => !b.todo.includes(x)).map(promise);
    const shut = (Array.isArray(closed) ? closed : []).filter((c) => c && (day == null || c.end === day)).slice(-6).map((c) => ({ what: promise(c.what), st: String(c.st ?? '') }));
    const people = [];
    for (const [who, v] of Object.entries(n.heart ?? {})) { const o = b.heart?.[who]; if (o != null && o !== v) people.push({ who, text: `${v > o ? '+' : '−'}${Math.abs(v - o)} 💗`, tone: v > o ? 'up' : 'down' }); }
    for (const [who, l] of Object.entries(n.ties ?? {})) {
        if (people.some((p) => p.who === who)) continue;
        const o = b.ties?.[who];
        if (o == null) people.push({ who, text: '새 인연', tone: 'up' });
        else if (o !== l) people.push({ who, text: l > o ? '가까워짐' : '멀어짐', tone: l > o ? 'up' : 'down' });
    }
    const low = Object.entries(n.gauges ?? {}).filter(([k, g]) => !k.startsWith('s:') && num(g?.v) && g.v <= 30).map(([, g]) => ({ name: g.name, icon: g.icon ?? '', v: g.v })).sort((x, y) => x.v - y.v);
    const empty = !rows.length && !got.length && !gave.length && !added.length && !shut.length && !people.length && !low.length;
    return { money, got, gave, added, closed: shut, people, low, empty };
}
