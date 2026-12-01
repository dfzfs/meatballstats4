// 4.25 「모서리형」 as two parts (pure: no DOM). The corner layout used to put every card in the four corners; now:
//   하는 곳 (dock)   — a row of round icons at the top of one side. A tap opens that app's window right under the row,
//                     always in the same place and at the same size. The same icon again puts it away.
//   보는 곳 (glance) — one-line rows at the top of the other side: numbers to read without a tap (when · 나 · 지갑 ·
//                     함께 · 약속). A tap on a row opens its window in the dock's slot.
// Only switched-on apps appear. Nothing is shown at the two bottom corners (the input row stays free).
// cfg.panel: { dock: [appId] (the person's own row; missing = the default), glance: [rowId] (same), fs: 0.9..1.3, win: 'm' | 'l' }

// the default icon row: the things one does, in this order, whichever of them are switched on (at most DOCK_MAX)
export const DOCK_DEFAULT = ['people', 'map', 'bag', 'dice', 'director', 'contacts', 'choices'];
export const DOCK_MAX = 8;
// the glance rows, in order: [id, name, the apps any of which makes the row worth showing]
export const GLANCE = [
    ['when', '시간·장소', ['scene']],
    ['me', '나', ['life', 'stats']],
    ['cash', '지갑', ['wallet']],
    ['with', '함께', ['scene']],
    ['todo', '약속', ['todo', 'schedule']],
];
export const GLANCE_IDS = GLANCE.map(([id]) => id);
// where a tap on a glance row leads (the window address); `on` = the switched-on app ids
export function glanceView(id, on = []) {
    const has = (a) => on.includes(a);
    if (id === 'when') return 'app:scene';
    if (id === 'me') return has('life') ? 'app:life' : has('stats') ? 'app:stats' : 'mascot';
    if (id === 'cash') return 'app:wallet';
    if (id === 'with') return has('people') ? 'app:people' : 'app:scene';
    if (id === 'todo') return has('todo') ? 'app:todo' : 'app:schedule';
    return 'home';
}
// an icon's window address
export const iconView = (app) => (app === 'bag' ? 'bag' : `app:${app}`);
// on: switched-on app ids (shop order). -> the icon row, in order
export function dockApps(on = [], panel = {}) {
    const mine = Array.isArray(panel?.dock) ? panel.dock : null;
    const list = (mine ?? DOCK_DEFAULT).filter((a, i, L) => on.includes(a) && L.indexOf(a) === i);
    return list.slice(0, DOCK_MAX);
}
// -> the glance rows to show, in order
export function glanceRows(on = [], panel = {}) {
    const mine = Array.isArray(panel?.glance) ? panel.glance : null;
    return GLANCE.filter(([id, , needs]) => (mine ? mine.includes(id) : true) && needs.some((a) => on.includes(a))).map(([id]) => id);
}
// is this app on the icon row?
export const inDock = (app, on = [], panel = {}) => dockApps(on, panel).includes(app);
// -> new panel settings with the app put on the row (at the end) or taken off it (pure; the caller saves)
export function toggleDock(panel = {}, app, on = []) {
    const cur = dockApps(on, panel), has = cur.includes(app);
    if (!has && cur.length >= DOCK_MAX) return { ...panel, dock: cur };
    return { ...panel, dock: has ? cur.filter((x) => x !== app) : [...cur, app] };
}
// -> one entry of the row moved by `by` places (pure)
export function moveDock(panel = {}, app, by, on = []) {
    const L = [...dockApps(on, panel)], i = L.indexOf(app), j = i + by;
    if (i < 0 || j < 0 || j >= L.length) return { ...panel, dock: L };
    [L[i], L[j]] = [L[j], L[i]];
    return { ...panel, dock: L };
}
export function toggleGlance(panel = {}, id, on = []) {
    const cur = Array.isArray(panel?.glance) ? panel.glance : GLANCE_IDS;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : GLANCE_IDS.filter((x) => x === id || cur.includes(x));
    return { ...panel, glance: next };
}
// ── sizes ──
// the text size the person picked (the whole of Meatball): a factor
export const FS = [[0.9, '작게'], [1, '보통'], [1.15, '크게'], [1.3, '아주 크게']];
export const fsOf = (panel = {}) => (FS.some(([k]) => k === panel?.fs) ? panel.fs : 1);
// the window slot: width and height for a side with `gap` px free, a screen `H` tall, the row ending at `top`.
// Always the same for the same screen (whatever is open), so windows open «착착» in one place.
export const SLOT = { m: { w: 380, h: 0.62 }, l: { w: 480, h: 0.8 } };
export function slotSize(gap, H, top, size = 'm', edge = 12) {
    const S = SLOT[size] ?? SLOT.m, room = Math.max(0, H - top - edge);
    const w = Math.max(220, Math.min(S.w, gap - edge * 2));
    const h = Math.max(Math.min(room, 260), Math.min(room, Math.round(H * S.h)));
    return { w, h };
}
// which side holds what: both sides free -> dock on the left, glance on the right (cfg.panel.flip swaps them);
// one side free -> both on that side, the glance rows first
export function sidesOf(wide, panel = {}) {
    if (!wide) return null;
    const both = wide.L && wide.R;
    if (both) return panel?.flip ? { dock: 'r', glance: 'l' } : { dock: 'l', glance: 'r' };
    const s = wide.L ? 'l' : 'r';
    return { dock: s, glance: s };
}
