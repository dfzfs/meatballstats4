// The note sent with the next reply: every active app adds its lines, the core wraps them. No lines = empty string.
export const STATE_HEAD = '[Story notes — background facts kept by a clerk. Use them silently. Never quote, list or mention them.]';
export const NOW_HEAD = '[For this reply only]';

// -> { state: string, now: string, by: { appId: { state: [...], now: [...] } }, screened?: [{ app, by, line, to? }] }  (screened only while a screening app is on)
// An app may screen every OTHER app's lines (optional `screen(line, fromId, state, env)`): false = the line is held back,
// a string = the line goes out as that string instead (a word taken out), anything else = untouched.
// With no screening app on, nothing is looked at twice.
// muted(id): the person hid this app from the main model (「AI에게 가리기」) — it keeps recording, its lines stay home.
// side (optional): { max, win, held, again } — apps that mark themselves `side: true` (things that drift into the story
// by themselves: a device, a fate card, a prank) share the «for this reply only» block: at most `max` of them speak in
// one reply (0 = no limit). The others are held: their lines wait for a later reply, and the app is told (env.held)
// so it does not spend what was not sent. Who goes first: on a reroll the app that spoke in the reply being rewritten
// (`win`), otherwise the ones that were held last time (`held`), otherwise the order the apps were switched on.
// -> also { held: [appId], win: [appId] }
export function compose({ reg, states = {}, envOf = () => ({}), muted = () => false, side = null }) {
    const state = [], now = [], by = {}, screened = [], sides = [];
    const screens = reg.list().filter((a) => typeof a.screen === 'function');
    // -> the line to send ('' = held back)
    const pass = (line, from) => {
        let cur = line;
        for (const s of screens) {
            if (s.id === from) continue;
            let r = true;
            try { r = s.screen(cur, from, states[s.id], envOf(s.id)); } catch (e) { r = true; }
            if (r === false) { screened.push({ app: from, by: s.id, line }); return ''; }
            if (typeof r === 'string' && r.trim() && r !== cur) { screened.push({ app: from, by: s.id, line: cur, to: r.trim() }); cur = r.trim(); }
        }
        return cur;
    };
    const lines = (list, from) => (list ?? []).map((x) => String(x ?? '').trim()).filter(Boolean).map((x) => (screens.length ? pass(x, from) : x)).filter(Boolean);
    for (const app of reg.list()) {
        if (!app.note || muted(app.id)) continue;
        let n = null;
        try { n = app.note(states[app.id], envOf(app.id)); } catch (e) { n = null; }
        if (!n) continue;
        const s = lines(n.state, app.id), w = lines(n.now, app.id);
        if (s.length || w.length) by[app.id] = { state: s, now: w };
        state.push(...s);
        if (app.side && w.length) sides.push({ id: app.id, w, at: now.length }); else now.push(...w);
    }
    // the ambient apps: the ones that may speak, in their own places; the rest wait
    const max = Number(side?.max ?? 0), held = [], win = [];
    const first = side?.again ? new Set(side?.win ?? []) : new Set(side?.held ?? []);
    const order = [...sides].sort((a, b) => first.has(b.id) - first.has(a.id));
    const speak = new Set((max > 0 ? order.slice(0, max) : order).map((x) => x.id));
    let shift = 0;
    for (const x of sides) {
        if (!speak.has(x.id)) { held.push(x.id); by[x.id].wait = by[x.id].now; by[x.id].now = []; if (!by[x.id].state.length && !by[x.id].wait.length) delete by[x.id]; continue; }
        now.splice(x.at + shift, 0, ...x.w); shift += x.w.length; win.push(x.id);
    }
    return {
        state: state.length ? `${STATE_HEAD}\n${state.map((l) => `- ${l}`).join('\n')}` : '',
        now: now.length ? `${NOW_HEAD}\n${now.map((l) => `- ${l}`).join('\n')}` : '',
        by, held, win, ...(screens.length ? { screened } : {}),
    };
}
