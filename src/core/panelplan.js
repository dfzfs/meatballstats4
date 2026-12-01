// What the edge panel is made of (4.22), worked out from the apps that are switched on and the person's own
// arrangement. Pure: no DOM. Every switched-on app is on the rail (grouped 상태 · 지시 · 재미) and, unfolded, has either
// a section of its own or one row in its group; an app that is off appears nowhere.
//   ids:  'scene' 'me' 'people' 'todo' 'bag'   the five built-in sections
//         'a:<app>'                             an app shown as its own section
//         'g:state' 'g:direct' 'g:fun'          a group's rows (the apps of that group that have no section of their own)
// cfg.panel: { order: [ids], hide: { id: true }, full: { app: true | false } }
export const CORE = ['scene', 'me', 'people', 'todo', 'bag'];
export const GROUPS = [['state', '상태'], ['direct', '지시'], ['fun', '재미']];
// apps with something to glance at or one tap to do: a section of their own unless the person says otherwise
export const FULL_DEFAULT = ['director', 'dice', 'fortune', 'twist', 'memo', 'choices'];
export const isFull = (app, panel = {}) => (typeof panel?.full?.[app] === 'boolean' ? panel.full[app] : FULL_DEFAULT.includes(app));
export const hidden = (id, panel = {}) => panel?.hide?.[id] === true;
// apps: [{ id, group }] the switched-on apps in shop order (group: 'state' | 'direct' | 'fun'; anything else counts as 'fun')
// -> { rail: [{ id, name, apps: [appId] }], order: [id], rows: { 'g:state': [appId], … } }
export function plan(apps = [], panel = {}) {
    const G = Object.fromEntries(GROUPS.map(([g]) => [g, []]));
    for (const a of apps) (G[a.group] ?? G.fun).push(a.id);
    const rail = GROUPS.map(([id, name]) => ({ id, name, apps: G[id] })).filter((g) => g.apps.length);
    const full = apps.filter((a) => isFull(a.id, panel)).map((a) => `a:${a.id}`);
    const rows = Object.fromEntries(GROUPS.map(([g]) => [`g:${g}`, G[g].filter((id) => !isFull(id, panel) && !hidden(`a:${id}`, panel))]));
    const base = [...CORE, ...full, ...GROUPS.map(([g]) => `g:${g}`)], have = new Set(base);
    const saved = (Array.isArray(panel?.order) ? panel.order : []).filter((id) => have.has(id));
    // something new (an app just switched on) takes its usual place: right after the entry that precedes it by default
    const order = [...saved];
    for (const id of base) { if (order.includes(id)) continue; const before = base.slice(0, base.indexOf(id)).reverse().find((x) => order.includes(x)); order.splice(before ? order.indexOf(before) + 1 : 0, 0, id); }
    return { rail, order, rows, all: order, shown: order.filter((id) => !hidden(id, panel) && (id[0] !== 'g' || rows[id].length)) };
}
// the settings screen: move one entry up or down -> the new saved order
export function move(order, id, by) {
    const L = [...order], i = L.indexOf(id), j = i + by;
    if (i < 0 || j < 0 || j >= L.length) return L;
    [L[i], L[j]] = [L[j], L[i]];
    return L;
}

// ── 4.24 「화면 꾸미기」: how each entry shows, in one word, and ready-made looks ──
// an entry's look: core section 'card' | 'hide' · app 'card' | 'row' | 'hide' · group 'open' | 'fold' | 'hide'
export function viewOf(id, panel = {}) {
    if (hidden(id, panel)) return 'hide';
    if (id.startsWith('g:')) { const v = panel?.sec?.[id]; return v === true ? 'open' : 'fold'; }
    if (id.startsWith('a:')) return isFull(id.slice(2), panel) ? 'card' : 'row';
    return 'card';
}
// -> a new panel settings object with that entry set to `v` (pure; the caller saves)
export function setView(panel = {}, id, v) {
    const P = { ...panel, hide: { ...(panel.hide ?? {}) }, full: { ...(panel.full ?? {}) }, sec: { ...(panel.sec ?? {}) } };
    P.hide[id] = v === 'hide';
    if (v === 'hide') return P;
    if (id.startsWith('a:')) { const app = id.slice(2); P.full[app] = v === 'card'; if (v === 'row') delete P.hide[id]; }
    if (id.startsWith('g:')) P.sec[id] = v === 'open';
    return P;
}
// ready-made looks. Each says, for every switched-on app, card · row · hidden; the five core sections shown or hidden;
// the group lists open or folded; and what an empty card does. Applying one forgets the person's own order and corners.
export const LOOKS = [
    { id: 'tidy', name: '깔끔하게', hint: '기본: 꼭 쓰는 것만 카드로, 나머지는 접힌 목록', core: CORE, cards: FULL_DEFAULT, groups: 'fold', quiet: 'line' },
    { id: 'all', name: '다 보이게', hint: '켠 앱을 전부 카드로', core: CORE, cards: '*', groups: 'fold', quiet: 'line' },
    { id: 'min', name: '최소', hint: '시간·장소와 나만. 앱은 「앱」 단추로', core: ['scene', 'me'], cards: [], groups: 'hide', quiet: 'hide' },
    { id: 'story', name: '이야기 중심', hint: '장면 · 사람 · 할 일 · 지시 · 선택지', core: ['scene', 'people', 'todo'], cards: ['director', 'choices', 'memo'], groups: 'fold', quiet: 'hide' },
    { id: 'game', name: '게임처럼', hint: '나 · 가방 · 주사위 · 점집 · 이야기 장치를 앞으로', core: ['me', 'bag', 'scene', 'people'], cards: ['dice', 'fortune', 'twist', 'director'], groups: 'fold', quiet: 'line', first: ['me', 'bag', 'a:dice', 'a:fortune', 'a:twist'] },
];
// -> the panel settings with a look applied (pure). apps: the switched-on app ids.
export function applyLook(panel = {}, lookId, apps = []) {
    const L = LOOKS.find((x) => x.id === lookId) ?? LOOKS[0];
    const hide = {}, full = {}, sec = { ...(panel.sec ?? {}) };
    for (const id of CORE) if (!L.core.includes(id)) hide[id] = true;
    for (const a of apps) full[a] = L.cards === '*' || L.cards.includes(a);
    for (const [g] of GROUPS) { if (L.groups === 'hide') hide[`g:${g}`] = true; else sec[`g:${g}`] = L.groups === 'open'; }
    const out = { ...panel, hide, full, sec, quiet: L.quiet, look: L.id };
    delete out.at;
    if (L.first) out.order = [...L.first, ...CORE.filter((x) => !L.first.includes(x))]; else delete out.order;
    return out;
}
