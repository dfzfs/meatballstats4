// Pure: what Meatball 4 keeps (read-only copies of its app states) turned into a small picture, and what changed between two.
// State shapes (Meatball 4.12): wallet { cash, items[] } · todo { open[{ what }] } · bonds { pairs{ a, b, lvl, moves[], tie } }
// heart { d{ "A>B": { a, t } } } (affection / trust, 0-100) · life { food, rest, clean, social } (0-100) · stats { v{ key }, max{ key }, tags[{ name }] }
export const LIFE = { food: '허기', rest: '졸림', clean: '청결', social: '사람' };
const STAT = { hp: '체력', energy: '기운', hunger: '배고픔', mood: '기분', stress: '스트레스', mana: '마나' };
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const fmt = (n) => Number(n).toLocaleString('ko-KR');
const sign = (n) => (n > 0 ? `+${fmt(n)}` : fmt(n));

// -> { label: 0-100 } for the needs (🧸) and the gauges the person tracks (❤️), as percent of their maximum
export function gauges(life, stats) {
    const out = {};
    if (life && typeof life === 'object') for (const [k, name] of Object.entries(LIFE)) if (num(life[k])) out[name] = Math.round(life[k]);
    if (stats?.v && typeof stats.v === 'object') for (const [k, v] of Object.entries(stats.v)) { const max = num(stats.max?.[k]) && stats.max[k] > 0 ? stats.max[k] : 100; if (num(v)) out[STAT[k] ?? k] = Math.round((v / max) * 100); }
    return out;
}
const pairs = (b) => Object.values(b?.pairs ?? {}).filter((p) => p && p.a && p.b);
const other = (p, me) => (p.a === me ? p.b : p.b === me ? p.a : '');
// s: { wallet, todo, bonds, heart, life, stats } (any may be missing) -> a snapshot
export function snapshot(s, me) {
    const w = s.wallet, t = s.todo;
    const heart = {};
    for (const [k, d] of Object.entries(s.heart?.d ?? {})) { const [a, b] = k.split('>'); if (b === me && a && num(d?.a)) heart[a] = { a: d.a, t: num(d.t) ? d.t : 0 }; }
    return {
        cash: num(w?.cash) ? w.cash : null,
        items: [...(s.bag?.items ?? w?.items ?? [])].map(String),
        todo: (t?.open ?? []).map((x) => String(x?.what ?? '')),
        ties: Object.fromEntries(pairs(s.bonds).filter((p) => other(p, me)).map((p) => [other(p, me), { lvl: p.lvl ?? 0, moves: (p.moves ?? []).length, tie: p.tie ?? '' }])),
        heart, gauges: gauges(s.life, s.stats), tags: (s.stats?.tags ?? []).map((x) => String(x?.name ?? '')).filter(Boolean),
    };
}
// -> [{ label, value, tone: 'up'|'down'|'gold' }], at most 6 rows
export function diff(a, b) {
    if (!a || !b) return [];
    const out = [];
    if (a.cash != null && b.cash != null && a.cash !== b.cash) out.push({ label: '💰 돈', value: sign(b.cash - a.cash), tone: b.cash > a.cash ? 'up' : 'down' });
    for (const x of b.items.filter((x) => !a.items.includes(x))) out.push({ label: '🎁 받은 것', value: x, tone: 'gold' });
    for (const x of a.items.filter((x) => !b.items.includes(x))) out.push({ label: '📦 건넨 것', value: x, tone: 'down' });
    for (const x of b.todo.filter((x) => !a.todo.includes(x))) out.push({ label: '📌 새 약속', value: x.replace(/^[^=]*=/, '').slice(0, 40), tone: 'gold' });
    for (const [who, h] of Object.entries(b.heart ?? {})) {
        const o = a.heart?.[who];
        if (!o) continue;
        const da = Math.round(h.a - o.a), dt = Math.round(h.t - o.t);
        if (da || dt) out.push({ label: `💗 ${who}`, value: [da && `애정 ${sign(da)}`, dt && `신뢰 ${sign(dt)}`].filter(Boolean).join(' · '), tone: da + dt >= 0 ? 'up' : 'down' });
    }
    for (const [who, t] of Object.entries(b.ties)) {
        if (out.some((r) => r.label === `💗 ${who}`)) continue;            // the numbers already say it
        const o = a.ties[who];
        if (!o) { out.push({ label: `💞 ${who}`, value: '새 인연', tone: 'up' }); continue; }
        if (t.lvl !== o.lvl) out.push({ label: `💞 ${who}`, value: t.lvl > o.lvl ? '한 걸음 가까워짐' : '조금 멀어짐', tone: t.lvl > o.lvl ? 'up' : 'down' });
        else if (t.moves > o.moves) out.push({ label: `💞 ${who}`, value: '마음이 움직임', tone: 'up' });
    }
    for (const [k, v] of Object.entries(b.gauges ?? {})) { const d = Math.round(v - (a.gauges?.[k] ?? v)); if (Math.abs(d) >= 3) out.push({ label: k, value: sign(d), tone: d > 0 ? 'up' : 'down' }); }
    for (const x of (b.tags ?? []).filter((x) => !(a.tags ?? []).includes(x))) out.push({ label: '🩹 상태', value: x, tone: 'gold' });
    return out.slice(0, 6);
}
// 0.12 전달: the changes of one moment as one short line under the reply it continued («이 대화로: −3,000 · 🎁 꽃 · 💗 미나 애정 +2»).
// rows: diff() · kind: 'talk' | 'text' | 'call' | 'choice' | … -> '' when nothing changed
const LEAD = { text: '이 문자로', call: '이 통화로', choice: '이 선택으로', roll: '이 선택으로' };
export function noteLine(rows, kind = 'talk', max = 4) {
    const bits = (rows ?? []).slice(0, max).map((r) => {
        const l = String(r.label ?? ''), v = String(r.value ?? '');
        if (l === '💰 돈') return v;
        if (l === '🎁 받은 것') return `🎁 ${v}`;
        if (l === '📦 건넨 것') return `📦 ${v}`;
        if (l === '📌 새 약속') return `📌 ${v.slice(0, 16)}`;
        return `${l} ${v}`.trim();
    }).filter(Boolean);
    if (!bits.length) return '';
    return `${LEAD[kind] ?? '이 대화로'}: ${bits.join(' · ')}${(rows?.length ?? 0) > max ? ' …' : ''}`;
}
