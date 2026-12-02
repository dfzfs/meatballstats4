// Offline test harness: the engine and the apps run in plain node, against a fake chat application.
// No SillyTavern, no model calls. The "reader" answers come from fixtures (answers recorded as text).
// Every name and line in the fixtures is made up for testing.
import { JSDOM } from 'jsdom';

const ROOT = new URL('../src/', import.meta.url).href;
// 4.28: apps installed on their own (meatball4-*) live in folders next to this one. The tests still drive them
// together with the core, so check those folders out beside meatballstats4 before running the tests.
export const HOMES = {"look": "meatball4-cast", "secrets": "meatball4-cast", "mind": "meatball4-cast", "schedule": "meatball4-plan", "calendar": "meatball4-plan", "map": "meatball4-map", "stats": "meatball4-stats", "life": "meatball4-life", "director": "meatball4-director", "echo": "meatball4-echo", "guard": "meatball4-guard", "memo": "meatball4-memo", "choices": "meatball4-choices", "custom": "meatball4-custom", "dice": "meatball4-dice", "contacts": "meatball4-contacts", "group": "meatball4-contacts", "touch": "meatball4-contacts", "fortune": "meatball4-fortune", "fate": "meatball4-fortune", "music": "meatball4-music", "twist": "meatball4-twist", "hypno": "meatball4-twist", "album": "meatball4-album", "news": "meatball4-news"};
const MAP_UI = ['citymap', 'mapgeo', 'elev'];
const SIB = new URL('../../', import.meta.url).href;
export const src = (p) => {
    const m = /^apps\/([a-z]+)\.js$/.exec(p), u = /^ui\/([a-z]+)\.js$/.exec(p);
    if (m && HOMES[m[1]]) return `${SIB}${HOMES[m[1]]}/${m[1]}.js`;
    if (u && MAP_UI.includes(u[1])) return `${SIB}meatball4-map/ui/${u[1]}.js`;
    return `${ROOT}${p}`;
};

// A tiny page, so app screens can be drawn and clicked (jsdom).
export function page() {
    const dom = new JSDOM('<!doctype html><html><head></head><body><div id="chat"></div><textarea id="send_textarea"></textarea></body></html>', { pretendToBeVisual: true });
    const g = globalThis;
    for (const k of ['window', 'document', 'Node', 'HTMLElement', 'Event', 'CustomEvent', 'MutationObserver', 'getComputedStyle', 'CSS']) {
        try { Object.defineProperty(g, k, { value: dom.window[k] ?? (k === 'CSS' ? { escape: (s) => String(s).replace(/["\\]/g, '\\$&') } : undefined), configurable: true, writable: true }); } catch (e) { /* read-only in this node */ }
    }
    // jsdom has no layout: scrolling is a no-op here
    dom.window.Element.prototype.scrollIntoView ??= function () {};
    if (!g.CSS?.escape) g.CSS = { escape: (s) => String(s).replace(/["\\]/g, '\\$&') };
    return dom;
}

// A chat: [{ user: '...' } | { reply: '...' }] -> SillyTavern-shaped messages
export const chatOf = (list, char = '도윤') => list.map((m) => (m.user != null ? { is_user: true, name: '하루', mes: m.user } : { is_user: false, name: char, mes: m.reply }));

// Builds an engine with the named apps switched on. Returns helpers to read replies and look at the result.
export async function setup({ apps = [], chat = [], user = '하루', char = '도윤', answers = [] } = {}) {
    const { Engine } = await import(src('core/engine.js'));
    const { fingerprint } = await import(src('core/text.js'));
    const md = { ev: {}, apps: {} }, cfg = { apps: {} }, put = { state: '', now: '' };
    let gen = '';
    const queue = [...answers];
    const host = {
        chat: () => chat, store: () => md, cfg: () => cfg, saveChat() {}, saveCfg() {}, cardKey: () => 'c:test',
        names: () => ({ user, char }), gen: () => gen, toast() {}, changed() {},
        put(slot, text) { put[slot] = text; },
        // the reader: the next recorded answer (or «none»)
        classify: async () => queue.shift() ?? '<mb>none</mb>',
        ask: async () => queue.shift() ?? '',
    };
    const E = new Engine(host);
    try { (await import(src('ui/pfaces.js'))).useHost(host); } catch (e) { /* no faces here */ }
    for (const id of apps) { const why = E.add((await import(src(`apps/${id}.js`))).default); if (why) throw new Error(`${id}: ${why}`); }
    return {
        E, md, cfg, put, chat, fingerprint,
        setGen: (g) => { gen = g; },
        // record lines for one reply by hand: [[key, value, quote?], ...]
        record: (i, L) => { md.ev[fingerprint(chat[i])] = { t: 0, L }; E.touch(); },
        // a new reply arrives: what the runtime does (one-time things spent, the reader asked)
        async arrive(text) { chat.push({ is_user: false, name: char, mes: text }); E.onReply(); return E.read({ max: 1 }); },
        say(text) { chat.push({ is_user: true, name: user, mes: text }); E.touch(); E.refresh(); },
        state: (id) => E.state(id),
        note: () => E.note(),
    };
}

// The api an app screen gets from the phone (enough of it for drawing and clicking).
export async function apiFor(E, id, { draw = () => {} } = {}) {
    const env = E.envOf(id), kit = await import(src('ui/kit.js'));
    return {
        env, store: env.store, cfg: env.cfg, kit,
        state: () => E.state(id), save: () => { E.touch(); E.refresh(); }, redraw: draw,
        fix: (k, v, at) => E.fix(k, v, at), toast() {}, close() {}, menu() {}, onBack() {}, title() {}, go() {}, here: () => `app:${id}`,
        isOn: (other) => E.reg.has(other), ask: async () => '', lore: async () => '', facts: () => '', regen: () => false, say: () => true, direct: (text) => { if (!E.reg.has('director')) return false; (E.host.store(true).apps.director ??= {}).once = String(text); E.touch(); return true; },
        core: { log: () => E.log(), chips: (e) => E.chips(e), reread: async () => 0, unfix: (i, k, v) => E.unfix(i, k, v), settle: (i, k, v, yes) => E.settle(i, k, v, yes), chat: () => E.host.chat(), status: () => ({ apps: [], keys: [], calls: 0, kept: 0, dropped: 0, unread: 0 }), ownerOf: (k) => E.reg.ownerOf(k)?.id ?? '' },
        helper: { appsOn: () => [], keys: () => [], chip: () => '', fix: (k, v) => E.fix(k, v), storeOf: () => null, cardOf: () => null },
    };
}
