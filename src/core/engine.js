// The engine: one reader per turn, one shared ledger, one note. It talks to the outside only through `host`,
// so the same code runs inside the chat application and in plain node tests.
//
// host = {
//   chat(): message[]                      current chat
//   store(create?): object|null            this chat's saved data  { v, ev: { fingerprint: record }, apps: { id: {} } }
//   cfg(): object                          saved settings          { apps: { id: { on, cfg } }, ... }
//   saveChat(), saveCfg()
//   names(): { user, char }
//   classify(prompt): Promise<string>      the ONLY model call the engine ever makes
//   gen?(): string                         kind of generation being prepared (optional)
//   put(slot, text)                        slot = 'state' | 'now'; '' removes it
//   changed()                              something visible changed (redraw)
// }
import { Registry } from './registry.js';
import { buildClassifierPrompt, askedKeys, turnText } from './prompt.js';
import { parseAnswer, brokenKind, validate } from './parse.js';
import { fold, pending, prune, unread } from './ledger.js';
import { compose } from './note.js';
import { meter } from './meter.js';
import { cleanText, fingerprint, isReply, isUserTurn, isRecord, body } from './text.js';
import { tailText, tailWorth } from './share.js';
import { dayStart } from './report.js';
import { gate, rosterRule, knownIn, onRoster, PERSON_KEYS, ROSTER_START } from './roster.js';

export const STORE_V = 1;
// Lines the reader wrote that were not kept, kept beside the record for the "how it was judged" view (small: 6 at most).
const dropNote = (dropped) => dropped.slice(0, 6).map((d) => [String(d.raw ?? '').slice(0, 80), d.why]);
const MAX_TRIES = 2;
const sigOf = (reg, states, envOf, turn = null) => askedKeys(reg, states, envOf, turn).map((k) => k.id).sort().join(',');

export class Engine {
    constructor(host) {
        this.host = host;
        this.reg = new Registry();
        this.rev = 0;                 // bumped on every change; the ledger is re-folded only when it moved
        this.cache = { rev: -1, key: '', S: {} };
        this.lastPut = { state: '', now: '' };
        this.busy = false;
        this.folding = false;
        this.side = { win: [], held: [] };   // who spoke and who waited in the note the newest reply was written from
        this.sent = { held: [], win: [] };   // the same for the note that is out now
        this.stats = { calls: 0, kept: 0, dropped: 0, lastPrompt: '', lastAnswer: '', lastDropped: [], status: '' };
    }

    // ── apps ──
    add(def) { const why = this.reg.add(def); if (!why) this.touch(); return why; }
    remove(id) { const ok = this.reg.remove(id); if (ok) this.touch(); return ok; }
    touch() { this.rev++; }

    // What an app sees: its own saved data and a few read-only facts. Never another app's data.
    envOf = (id) => {
        const h = this.host, st = h.store(false), cfg = h.cfg();
        const chat = h.chat();
        const { last, lastAny } = this.ends(chat);
        return {
            store: st ? ((st.apps ??= {})[id] ??= {}) : {},
            cfg: ((cfg.apps ??= {})[id] ??= {}).cfg ??= {},
            // this app's saved data for the character (or group) on screen: follows them into every chat
            card: (() => { const key = h.cardKey?.(); return key ? (((cfg.cards ??= {})[key] ??= {})[id] ??= {}) : {}; })(),
            ...h.names(),
            last,
            // 「요약 확장이랑 같이 쓰기」: a memory extension already tells the main model who people are, where things
            // stand and what day it is — apps keep recording, but leave those lines out of the note
            share: !!cfg.share,
            // 📌 고정 명단: the names that are tracked (null = the roster is switched off: everyone the story names joins)
            roster: this._known ? null : this.roster(),
            onRoster: (name) => this.onRoster(name),
            cast: { on: this.rosterOn(), names: () => this.roster() ?? [], known: () => this.known(), set: (list) => this.setRoster(list), add: (n) => this.rosterAdd(n), toggle: (on) => { h.cfg().roster = !!on; h.saveCfg(); this.touch(); this.refresh(); h.changed(); } },
            // this app's «for this reply only» lines waited their turn in the reply that just arrived: nothing of it was sent,
            // so nothing is spent (see note.js `side`)
            held: this.side.held.includes(id),
            // the newest reply slot even while it is still empty (a reroll being written): index or -1
            lastAny,
            // the kind of generation being prepared ('normal', 'swipe', 'regenerate', 'continue', … or '' when none)
            gen: h.gen?.() ?? '',
            // is the newest message the person's own (a reply to it is about to be written)?
            pending: chat.length > 0 && isUserTurn(chat.at(-1)),
            // the newest story replies (an out-of-character answer set aside by `aside` is not one of them)
            recent: (n = 3) => chat.filter((m) => isReply(m) && !st?.ev?.[fingerprint(m)]?.aside).slice(-n).map((m) => cleanText(m.mes)),
            // the newest reply is not part of the story (an out-of-character answer): the reader never reads it
            aside: (why = 'aside') => this.aside(why),
            lastUser: () => { const m = [...chat].reverse().find(isUserTurn); return m ? cleanText(m.mes) : ''; },
            // read-only copy of another app's ledger state (null when that app is off, or while the ledger is being rebuilt)
            peek: (other) => (this.folding || other === id || !this.reg.has(other) ? null : this.state(other)),
            // read-only copy of another app's own saved data for this chat (null when that app is off)
            // a hand correction on the newest reply, as if the person had made it (same checks; gone if that reply is swiped away)
            fix: (k, v, at) => this.fix(k, v, at),
            peekStore: (other) => { if (other === id || !this.reg.has(other)) return null; try { return JSON.parse(JSON.stringify(st?.apps?.[other] ?? {})); } catch (e) { return null; } },
        };
    };

    // Where the chat ends: the newest reply and the newest reply slot. Walked once and remembered until the chat's end moves.
    ends(chat = this.host.chat()) {
        const m = chat.at(-1), c = this._ends;
        if (c && c.chat === chat && c.len === chat.length && c.m === m && c.mes === m?.mes && c.sys === m?.is_system) return c;
        let last = -1, lastAny = -1;
        for (let i = chat.length - 1; i >= 0; i--) if (isReply(chat[i])) { last = i; break; }
        for (let i = chat.length - 1; i >= 0; i--) { const x = chat[i]; if (isRecord(x)) continue; if (x && !x.is_user && !x.is_system) { lastAny = i; break; } if (x?.is_user) break; }
        return (this._ends = { chat, len: chat.length, m, mes: m?.mes, sys: m?.is_system, last, lastAny });
    }
    // Index of the newest reply in the chat (-1 when there is none).
    lastReply() { return this.ends().last; }

    // ── 📌 고정 명단 (src/core/roster.js) ──
    rosterOn() { return this.host.cfg().roster !== false; }
    mains() { let L = []; try { L = this.host.cast?.() ?? []; } catch (e) { L = []; } if (!L.length) { const c = this.host.names().char; if (c) L = [c]; } return [...new Set(L.map((n) => String(n ?? '').trim()).filter(Boolean))]; }
    // the names on the roster (null = switched off). A chat without one gets its first roster here: everyone already
    // known when the chat has records (nothing vanishes), else only the card's own character(s).
    roster() {
        if (!this.rosterOn()) return null;
        const st = this.host.store(false);
        if (Array.isArray(st?.roster?.names)) return st.roster.names;
        if (this._seeding) return [];
        this._seeding = true;
        let names = [];
        try {
            const old = !!st && (Object.values(st.ev ?? {}).some((r) => r?.L?.length) || Object.keys(st.fix ?? {}).length > 0);
            const lock = st?.apps?.people?.lock;
            names = lock?.on && Array.isArray(lock.names) ? [...lock.names] : old ? this.known() : [];
            if (lock?.on) lock.on = false;   // 4.21's «인물 고정» became this roster
            // 4.25 a first roster holds at most ROSTER_START people: the card's own character(s) first, then whoever
            // the records met first. Anyone else is offered later as «명단 밖» (one tap adds) — never pulled in by itself.
            const mains = this.mains().slice(0, ROSTER_START);
            for (const n of mains) if (!onRoster(names, n)) names.push(n);
            const main = (n) => mains.some((m) => onRoster([m], n));
            let room = ROSTER_START - names.filter(main).length;
            names = names.filter((n) => main(n) || room-- > 0);   // (the order they were met is kept)
            if (st) { st.roster = { v: 1, names, seed: old ? 'known' : 'card' }; this.host.saveChat(); }
        } finally { this._seeding = false; }
        return names;
    }
    aliasMap() { return this.host.store(false)?.apps?.people?.alias ?? {}; }
    allow(note = false) { const names = this.roster(); return names ? gate(names, { user: this.host.names().user, alias: this.aliasMap(), out: note ? (n) => this.noteOutside(n) : null }) : null; }
    onRoster(name) { const names = this.roster(); return !names || onRoster(names, name, { user: this.host.names().user, alias: this.aliasMap() }); }
    // everyone the chat's records name, hidden ones too (one extra walk; only for the roster screen and the first roster)
    known() {
        const st = this.host.store(false), was = this.folding;
        this.folding = true; this._known = true;
        try { return knownIn(fold({ chat: this.host.chat(), records: st?.ev ?? {}, fixes: st?.fix ?? {}, reg: this.reg, envOf: this.envOf, plain: true }), this.host.names().user); }
        catch (e) { return []; } finally { this.folding = was; this._known = false; }
    }
    setRoster(list) {
        const st = this.host.store(true), names = [...new Set((list ?? []).map((n) => String(n ?? '').trim().slice(0, 40)).filter(Boolean))];
        st.roster = { v: 1, names, seed: st.roster?.seed ?? 'hand' };
        this.touch(); this.host.saveChat(); this.refresh(); this.host.changed();
        return names;
    }
    // 4.24 who the reader said is present but is not on the roster: kept in memory only (this session, this chat; never
    // saved), newest first, offered on the 사람 card as «명단 밖» until added or waved off
    noteOutside(name) {
        const t = String(name ?? '').trim();
        if (!t || t.length > 40) return;
        if ((this.host.store(false)?.roster?.no ?? []).some((x) => String(x).toLowerCase() === t.toLowerCase())) return;
        this._out = (this._out ?? []).filter((x) => x !== t); this._out.unshift(t); this._out.length = Math.min(this._out.length, 6);
    }
    outside() { const names = this.roster(); if (!names) return []; return (this._out ?? []).filter((n) => !onRoster(names, n, { user: this.host.names().user, alias: this.aliasMap() })).slice(0, 4); }
    rosterNo(name) { const st = this.host.store(true); st.roster ??= { v: 1, names: this.roster() ?? [], seed: 'hand' }; st.roster.no = [...new Set([...(st.roster.no ?? []), String(name)])].slice(-30); this._out = (this._out ?? []).filter((x) => x !== name); this.host.saveChat(); this.host.changed(); }
    rosterAdd(name) { const cur = this.roster(); if (!cur) return false; if (onRoster(cur, name)) return true; this.setRoster([...cur, name]); return true; }

    // ── ledger ──
    states() {
        const chat = this.host.chat(), st = this.host.store(false);
        const key = `${chat.length}:${chat.length ? fingerprint(chat.at(-1)) : ''}`;
        if (this.cache.rev === this.rev && this.cache.key === key) return this.cache.S;
        let S = {};
        this.folding = true;
        try { S = fold({ chat, records: st?.ev ?? {}, fixes: st?.fix ?? {}, reg: this.reg, envOf: this.envOf, allow: this.allow() }); } finally { this.folding = false; }
        this.cache = { rev: this.rev, key, S };
        return S;
    }
    state(id) { const s = this.states()[id]; return s == null ? null : structuredClone(s); }

    // A correction made by hand: one line in the same form the reader writes, attached to the newest reply.
    // It is counted after that reply's own lines, and disappears with the reply if it is swiped away or deleted.
    // a correction, on the last reply (or on reply `at`, which must be a reply still in the chat)
    fix(k, v, at = null) {
        const i = Number.isInteger(at) && isReply(this.host.chat()[at]) ? at : this.lastReply(), app = this.reg.ownerOf(k);
        if (i < 0 || !app) return false;
        try { if (app.check && app.check({ k, v: String(v), q: '' }, { ...this.envOf(app.id), text: '' }) === false) return false; } catch (e) { return false; }
        const st = this.host.store(true), fp = fingerprint(this.host.chat()[i]);
        ((st.fix ??= {})[fp] ??= []).push([k, String(v)]);
        this.touch(); this.host.saveChat(); this.refresh(); this.host.changed();
        return true;
    }
    // The newest reply is set aside: it gets an empty record (so the reader passes it by) marked with why.
    // A record that already holds lines is left alone. «다시 읽기» on that reply still reads it on request.
    aside(why = 'aside') {
        const i = this.lastReply(), m = this.host.chat()[i];
        if (!m) return false;
        const st = this.host.store(true), fp = fingerprint(m);
        if ((st.ev ??= {})[fp]?.L?.length) return false;
        st.ev[fp] = { t: Date.now(), L: [], src: String(why), aside: true };
        this.touch(); this.host.saveChat();
        return true;
    }
    // Take back every hand-made correction on one reply.
    // drop the corrections on reply i (only the line [k, v] when given)
    unfix(i, k = null, v = null) {
        const st = this.host.store(false), m = this.host.chat()[i];
        if (!st?.fix || !m) return;
        const fp = fingerprint(m);
        if (k == null) delete st.fix[fp];
        else if (st.fix[fp]) { st.fix[fp] = st.fix[fp].filter(([a, b]) => !(a === k && (v == null || b === v))); if (!st.fix[fp].length) delete st.fix[fp]; }
        this.touch(); this.host.saveChat(); this.refresh(); this.host.changed();
    }
    // One line the reader wrote for reply i is taken out by hand (it was read wrong). -> was it there?
    cut(i, k, v) {
        const st = this.host.store(false), m = this.host.chat()[i];
        const rec = m && st?.ev?.[fingerprint(m)];
        const at = rec?.L?.findIndex((l) => l[0] === k && String(l[1]) === String(v)) ?? -1;
        if (at < 0) return false;
        rec.L = rec.L.filter((_l, n) => n !== at);
        this.touch(); this.host.saveChat(); this.refresh(); this.host.changed();
        return true;
    }
    // A line that was kept aside (too big to take on trust) is answered: yes = it counts from now on, no = it is thrown away.
    settle(i, k, v, yes) {
        const st = this.host.store(false), m = this.host.chat()[i];
        const rec = m && st?.ev?.[fingerprint(m)];
        const at = rec?.H?.findIndex((l) => l[0] === k && String(l[1]) === String(v)) ?? -1;
        if (at < 0) return false;
        const [line] = rec.H.splice(at, 1);
        if (!rec.H.length) delete rec.H;
        if (yes) rec.L = [...(rec.L ?? []), line];
        this.touch(); this.host.saveChat(); this.refresh(); this.host.changed();
        return true;
    }
    // One recorded line of reply i gets another value: the old line goes (a reader's line is cut, a hand-made one is
    // taken back) and the new one is added as a hand-made correction on that reply. false = the app refused the value.
    amend(i, k, v, to, fixed = false) {
        const app = this.reg.ownerOf(k);
        if (!app || !isReply(this.host.chat()[i])) return false;
        try { if (app.check && app.check({ k, v: String(to), q: '' }, { ...this.envOf(app.id), text: '' }) === false) return false; } catch (e) { return false; }
        if (fixed) this.unfix(i, k, v); else this.cut(i, k, v);
        return this.fix(k, to, i);
    }
    // 4.24: the newest reply that was read (looking back a few replies only) and its lines, hand fixes included:
    // { i, fp, L } | null. The panel marks what that reply changed (a small number or a red dot on the rail).
    lastRead(back = 6) {
        const st = this.host.store(false), chat = this.host.chat(), allow = this.allow();
        for (let i = chat.length - 1, n = 0; i >= 0 && n < back; i--) {
            const m = chat[i];
            if (!isReply(m)) continue;
            n++;
            const fp = fingerprint(m), rec = st?.ev?.[fp], fx = st?.fix?.[fp] ?? [];
            if (!rec && !fx.length) continue;
            const L = [];
            for (const l of [...(rec?.L ?? []), ...fx]) { let v = l[1]; if (allow) { try { v = allow(l[0], l[1]); } catch (e) { v = l[1]; } } if (v != null) L.push([l[0], v]); }
            return { i, fp, L };
        }
        return null;
    }
    // What was recorded for each reply still in the chat, oldest first: [{ i, fp, L, fixed, fail, D (dropped: [raw, why]), ks, src, cont }]
    // 📌 고정 명단: lines about people who are not on the roster are left out here too (they stay in the data). A «with»
    // line that lost a name is shown shorter; its line keeps the words as recorded in `.raw`, so it can still be cut or changed.
    log() {
        const st = this.host.store(false), out = [], allow = this.allow();
        const seen = (L) => { if (!allow || !L.length) return L; const o = []; for (const l of L) { let v = l[1]; try { v = allow(l[0], l[1]); } catch (e) { v = l[1]; } if (v == null) continue; if (v === l[1]) { o.push(l); continue; } const x = [l[0], v, ...l.slice(2)]; x.raw = l[1]; o.push(x); } return o; };
        this.host.chat().forEach((m, i) => {
            if (!isReply(m)) return;
            const fp = fingerprint(m), rec = st?.ev?.[fp];
            out.push({ i, fp, read: !!rec, L: seen(rec?.L ?? []), H: seen(rec?.H ?? []), fixed: seen(st?.fix?.[fp] ?? []), fail: rec?.fail ?? '', D: rec?.D ?? [], ks: rec?.ks ?? '', src: rec?.src ?? '', cont: !!rec?.cont });
        });
        return out;
    }
    // 「답 끝에 기록 한 줄」: the words for reply i, from what was recorded for it and the story clock at that point.
    // '' = nothing worth a line · null = not read yet (leave the reply as it is)
    tailFor(i) { const t = this.tails().get(i); return t === undefined ? null : t; }
    // The same for every reply at once, in ONE walk through the chat: Map(index -> words). Unread replies are left out.
    tails() {
        const chat = this.host.chat(), st = this.host.store(false), out = new Map();
        if (!st?.ev) return out;
        const scene = this.reg.has('scene'), snap = (S) => (S ? { day: S.day, date: S.date, tod: S.tod, loc: S.loc, cal: S.cal, hrs: S.hrs, vague: S.vague, fz: S.fz } : null);
        let before = null;
        const one = (i, now) => {
            const m = chat[i];
            if (!isReply(m)) return;
            const fp = fingerprint(m), rec = st.ev[fp];
            if (!rec) return;
            const e = { L: rec.L ?? [], fixed: st.fix?.[fp] ?? [] };
            out.set(i, tailWorth(e) ? tailText(e, { now, before, start: st.apps?.calendar?.start ?? '' }) : '');
        };
        this.folding = true;
        try {
            if (scene) { before = snap(this.reg.get('scene').start?.(this.envOf('scene'))); fold({ chat, records: st.ev, fixes: st.fix ?? {}, reg: this.reg, envOf: this.envOf, allow: this.allow(), each: (i, S) => { const now = snap(S.scene); one(i, now); before = now; } }); }
            else chat.forEach((m, i) => one(i, null));
        } catch (x) { /* nothing to hang this time */ } finally { this.folding = false; }
        return out;
    }
    // 📋 오늘 현황 (on request only): the states as they stood when the story's current day began, in two walks.
    // -> { from (first message of the day), before (states then; the apps' starting states when the whole chat is one day), day }
    dayBegin() {
        const chat = this.host.chat(), st = this.host.store(false), args = { chat, records: st?.ev ?? {}, fixes: st?.fix ?? {}, reg: this.reg, envOf: this.envOf, allow: this.allow() };
        if (!this.reg.has('scene') || !st?.ev) return { from: 0, before: null, day: null };
        const days = [];
        this.folding = true;
        try {
            fold({ ...args, each: (i, S) => { days[i] = S.scene?.day ?? null; } });
            const from = dayStart(Array.from(days, (d) => d ?? null)), day = days.findLast((d) => typeof d === 'number') ?? null;
            return { from, before: fold({ ...args, upto: from }), day };
        } catch (x) { return { from: 0, before: null, day: null }; } finally { this.folding = false; }
    }
    // Short labels for one reply's lines, written by the apps that own them (shown under the reply).
    chips(entry) {
        const out = [], envs = {};
        // lines waiting for a yes or no come first, marked ❓
        for (const l of entry.H ?? []) {
            const [k, v, q] = l, app = this.reg.ownerOf(k);
            let c = '';
            try { c = app?.chip ? String(app.chip({ k, v, q: q ?? '' }, (envs[app.id] ??= this.envOf(app.id))) ?? '') : ''; } catch (e) { c = ''; }
            out.push({ app: app?.id ?? '', text: `❓ ${c || `${k}: ${v}`}`.slice(0, 44), k, v: String(l.raw ?? v), hold: true });
        }
        let n = -1;
        for (const l of [...entry.L, ...entry.fixed]) {
            const [k, v, q] = l;
            n++;
            const app = this.reg.ownerOf(k);
            if (!app?.chip) continue;
            try { const c = app.chip({ k, v, q: q ?? '' }, (envs[app.id] ??= this.envOf(app.id))); if (c) out.push({ app: app.id, text: String(c).slice(0, 40), k, v: String(l.raw ?? v), fixed: n >= entry.L.length }); } catch (e) { /* optional */ }
        }
        return out;
    }

    // ── token meter (what each app adds to the reader's prompt and to the note) ──
    meter() { return meter({ reg: this.reg, states: this.states(), envOf: this.envOf }); }

    // ── note ──
    // «이번 답에만» is shared: of the apps that drift into the story by themselves, `sideMax` speak per reply (1 unless set; 0 = all)
    note() {
        if (!this.reg.size) return { state: '', now: '', by: {}, held: [], win: [] };
        const c = this.host.cfg(), g = this.host.gen?.() ?? '';
        const side = { max: c.sideMax == null ? 1 : Math.max(0, Number(c.sideMax) || 0), win: this.side.win, held: this.side.held, again: g === 'swipe' || g === 'regenerate' };
        return compose({ reg: this.reg, states: this.states(), envOf: this.envOf, muted: (id) => !!c?.apps?.[id]?.mute, side });
    }
    // Puts the note where the next reply will see it. A slot is touched only when its text really changed,
    // so with nothing to say the outgoing prompt is never touched at all.
    refresh() {
        let n = { state: '', now: '' };
        try { if (!this.paused()) n = this.note(); } catch (e) { console.warn('[meatball] note failed', e); }
        this.sent = { held: n.held ?? [], win: n.win ?? [] };
        for (const slot of ['state', 'now']) {
            if (this.lastPut[slot] === n[slot]) continue;
            this.host.put(slot, n[slot]);
            this.lastPut[slot] = n[slot];
        }
        return n;
    }
    paused() { const st = this.host.store(false), c = this.host.cfg(); return !!c.paused || !!st?.off; }

    // ── reader ──
    // Reads the newest unread replies, one call each, at most `max`. Returns how many calls were made.
    async read({ max = 2, force = null } = {}) {
        if (this.busy || this.paused()) return 0;
        if (!this.reg.keys().length) { this.stats.status = 'no-keys'; return 0; }   // nobody asked for anything: no call
        const st = this.host.store(true);
        st.ev ??= {};
        this.roster();   // (a new chat gets its roster before the first reading)
        const list = force ? [force] : pending({ chat: this.host.chat(), records: st.ev, max }).reverse();
        let calls = 0;
        this.busy = true;
        try {
            for (const job of list) {
                const upto = job.i;
                const states = fold({ chat: this.host.chat(), records: st.ev, fixes: st.fix ?? {}, reg: this.reg, envOf: this.envOf, allow: this.allow(), upto });
                const turn = { text: turnText({ reply: job.reply, user: job.user }), at: job.i, read: Object.keys(st.ev).length, force: !!force };
                const prompt = this.withBrief(buildClassifierPrompt({ reg: this.reg, states, envOf: this.envOf, reply: job.reply, user: job.user, turn, roster: this.roster(), out: this.outLang() }));
                const ks = sigOf(this.reg, states, this.envOf, turn);   // the keys really asked this time (conditional ones only when due)
                if (!prompt) break;
                let answer = '';
                calls++; this.stats.calls++; this.stats.lastPrompt = prompt;
                let threw = false;
                try { answer = await this.host.classify(prompt); } catch (e) { answer = ''; threw = true; this.stats.status = `error: ${e?.message ?? e}`; }
                this.stats.lastAnswer = String(answer ?? '');
                if (this.host.store(false) !== st) break;                    // the chat was switched while waiting
                if (threw) break;                                            // the connection failed: the reply stays unread, the queue decides when to try again
                const cur = this.host.chat()[job.i];
                if (!cur || fingerprint(cur) !== job.fp) continue;           // the reply was swiped or edited meanwhile: its answer is stale
                const broken = brokenKind(answer);
                if (broken) {
                    // an unusable answer is tried once more on the next turn of the queue, then the reply is left unread
                    const tries = ((st.tries ??= {})[job.fp] = (st.tries[job.fp] ?? 0) + 1);
                    if ((tries >= MAX_TRIES || force) && !job.merge) { st.ev[job.fp] = { t: Date.now(), L: [], fail: broken }; delete st.tries[job.fp]; }
                    this.stats.status = `unusable answer (${broken})`;
                    continue;
                }
                const text = [job.user, job.reply].join('\n');
                const { kept, dropped, held } = validate(parseAnswer(answer), { reg: this.reg, text, reply: job.reply, envOf: this.envOf, states, allow: this.allow(true), skipped: (n) => { this.stats.rosterSkipped = (this.stats.rosterSkipped ?? 0) + n; } });
                // a reply that was extended ("continue"): the new lines join what was already recorded for its first part
                st.ev[job.fp] = { t: Date.now(), L: job.merge ? [...(st.ev[job.fp]?.L ?? []), ...kept] : kept, ks, ...(dropped.length ? { D: dropNote(dropped) } : {}), ...(held.length ? { H: held.map((l) => [...l]) } : {}) };
                this.stats.kept += kept.length; this.stats.dropped += dropped.length; this.stats.lastDropped = dropped.slice(0, 12);
                this.stats.status = 'ok';
            }
        } finally { this.busy = false; }
        if (calls) { prune(st.ev, this.host.chat(), 400, st); this.touch(); this.host.saveChat(); this.refresh(); this.host.changed(); try { this.host.afterRead?.(); } catch (e) { /* optional */ } }
        return calls;
    }
    // The chat's opening message (the greeting) is older than the first reply that gets read, so the queue never reaches it —
    // and it is usually the one that names the date, the place and who is there. Read it once, by itself. -> calls made
    async opening() {
        const chat = this.host.chat(), st = this.host.store(false);
        if (this.busy || this.paused() || !st || st.opened || !this.reg.keys().length) return 0;
        const i = chat.findIndex(isReply);
        if (i < 0 || i > 1 || i === this.lastReply()) return 0;        // not a greeting, or still the newest reply (the queue reads that one)
        const m = chat[i], fp = fingerprint(m);
        st.opened = 1;
        if (st.ev?.[fp]) return 0;
        return this.read({ force: { i, fp, reply: body(m.mes), user: '' } });
    }
    // Read one reply again on request (the person saw it was read wrong).
    async reread(i) {
        const chat = this.host.chat(), m = chat[i];
        if (!isReply(m)) return 0;
        let user = '';
        for (let j = i - 1; j >= 0; j--) { if (isUserTurn(chat[j])) { user = chat[j].mes ?? ''; break; } if (isReply(chat[j])) break; }
        if (this.busy || this.paused()) return 0;                       // nothing would be read now: the old record stays
        const st = this.host.store(true), fp = fingerprint(m), old = (st.ev ??= {})[fp];
        delete st.ev[fp];
        let n = 0;
        try { n = await this.read({ force: { i, fp, reply: body(m.mes), user } }); }
        finally {
            // a failed or unusable answer never costs what was recorded before
            if (old && (!st.ev[fp] || st.ev[fp].fail)) { st.ev[fp] = old; if (this.host.store(false) === st) { this.touch(); this.host.saveChat(); this.refresh(); this.host.changed(); } }
        }
        return n;
    }

    // The newest reply was extended, not replaced: its record and hand-made corrections move to the longer text.
    // Only the added part is read, and only when it is long enough to matter. -> calls made (0 or 1)
    async continued(oldFp, oldLen, minAdded = 400) {
        const i = this.lastReply(), st = this.host.store(false), m = this.host.chat()[i];
        if (!st?.ev?.[oldFp] || !m) return 0;
        const fp = fingerprint(m);
        if (fp === oldFp || st.ev[fp]) return 0;
        st.ev[fp] = { ...st.ev[oldFp], t: Date.now(), cont: true };
        if (st.fix?.[oldFp]) { st.fix[fp] = st.fix[oldFp]; delete st.fix[oldFp]; }
        this.touch(); this.host.saveChat(); this.refresh(); this.host.changed();
        const added = body(m.mes).slice(oldLen);
        // 4.25 a talk from 「미트볼 순간」 written into the reply (it marks the reply): even a short one is read — that is
        // where a gift changes hands and a mood turns
        const fromTalk = !!m.extra?.mbm?.done && !!m.extra?.mbm?.note;
        if (cleanText(added).length < (fromTalk ? Math.min(minAdded, 80) : minAdded) || !this.reg.keys().length) return 0;
        return this.read({ force: { i, fp, reply: added, user: '', merge: true } });
    }

    // ── reading a whole chat on request ──
    // Is there anything to ask the reader right now? (conditional keys count only while their condition holds)
    asking() { try { return askedKeys(this.reg, this.states(), this.envOf).length > 0; } catch (e) { return this.reg.keys().length > 0; } }
    unreadCount() { return this.asking() ? unread({ chat: this.host.chat(), records: this.host.store(false)?.ev ?? {} }).length : 0; }
    // Reads every reply that has no record yet, oldest first, `batch` replies per call.
    // onStep({ done, total, calls }) after each call; ctl.stop = true ends it after the call in flight.
    // The newest run of replies that have no record yet (newest first), at most `max`.
    tail(max = 3) { return pending({ chat: this.host.chat(), records: this.host.store(false)?.ev ?? {}, max }); }
    // only (optional): a Set of reply fingerprints — read just those (used by «읽는 간격»: the newest few, together).
    async fill({ batch = 3, onStep = () => {}, ctl = {}, gap = 0, only = null, src = 'fill' } = {}) {
        if (this.busy || this.paused() || !this.reg.keys().length) return { done: 0, total: 0, calls: 0 };
        const st = this.host.store(true);
        st.ev ??= {};
        const all = unread({ chat: this.host.chat(), records: st.ev }).filter((j) => !only || only.has(j.fp));
        let done = 0, calls = 0;
        this.busy = true;
        try {
            for (let at = 0; at < all.length && !ctl.stop; at += batch) {
                const jobs = all.slice(at, at + batch).filter((j) => { const m = this.host.chat()[j.i]; return m && fingerprint(m) === j.fp; });
                if (!jobs.length) continue;
                const states = fold({ chat: this.host.chat(), records: st.ev, fixes: st.fix ?? {}, reg: this.reg, envOf: this.envOf, allow: this.allow(), upto: jobs[0].i });
                const turn = { text: turnText({ jobs }), at: jobs[0].i, read: Object.keys(st.ev).length, force: false };
                const prompt = this.withBrief(buildClassifierPrompt({ reg: this.reg, states, envOf: this.envOf, jobs, turn, roster: this.roster(), out: this.outLang() }));
                const ks = sigOf(this.reg, states, this.envOf, turn);
                if (!prompt) break;
                let answer = '';
                calls++; this.stats.calls++; this.stats.lastPrompt = prompt;
                let threw = false;
                try { answer = await this.host.classify(prompt); } catch (e) { answer = ''; threw = true; this.stats.status = `error: ${e?.message ?? e}`; }
                this.stats.lastAnswer = String(answer ?? '');
                if (this.host.store(false) !== st) break;                    // the chat was switched while waiting
                if (threw) break;                                            // the connection failed: these replies stay unread and are tried again later
                const broken = brokenKind(answer);
                const text = jobs.map((j) => `${j.user}\n${j.reply}`).join('\n');
                const { kept, dropped, held } = broken ? { kept: [], dropped: [], held: [] } : validate(parseAnswer(answer), { reg: this.reg, text, reply: jobs.map((j) => j.reply).join('\n'), envOf: this.envOf, states, allow: this.allow(true), skipped: (n) => { this.stats.rosterSkipped = (this.stats.rosterSkipped ?? 0) + n; } });
                for (const j of jobs) {
                    // a line without a number can only belong to a call that read one reply
                    const L = kept.filter((l) => (l.n == null ? jobs.length === 1 : l.n === j.i)).map((l) => [...l]);
                    const D = dropped.filter((d) => (d.n == null ? jobs.length === 1 : d.n === j.i));
                    const H = held.filter((l) => (l.n == null ? jobs.length === 1 : l.n === j.i)).map((l) => [...l]);
                    st.ev[j.fp] = broken ? { t: Date.now(), L: [], fail: broken } : { t: Date.now(), L, ks, src, ...(D.length ? { D: dropNote(D) } : {}), ...(H.length ? { H } : {}) };
                }
                this.stats.kept += kept.length; this.stats.dropped += dropped.length; this.stats.lastDropped = dropped.slice(0, 12);
                this.stats.status = broken ? `unusable answer (${broken})` : 'ok';
                done += jobs.length;
                this.touch();
                if (calls % 10 === 0) this.host.saveChat();                   // a long catch-up saves now and then, not after every call
                try { onStep({ done, total: all.length, calls }); } catch (e) { /* progress display is optional */ }
                if (gap) await new Promise((r) => setTimeout(r, gap));
            }
        } finally { this.busy = false; }
        if (calls) this.host.saveChat();
        this.touch(); this.refresh(); this.host.changed();
        if (calls) { try { this.host.afterRead?.({ old: !only }); } catch (e) { /* optional */ } }   // replies read in bulk are old ones: no line is hung on them
        return { done, total: all.length, calls };
    }
    // Records brought in from somewhere else (an earlier generation's data): never overwrite what is already here.
    adopt(records = {}, appData = {}) {
        const st = this.host.store(true);
        st.ev ??= {}; st.apps ??= {};
        let n = 0;
        for (const [fp, rec] of Object.entries(records)) if (!st.ev[fp] && Array.isArray(rec?.L)) { st.ev[fp] = rec; n++; }
        // values the person already set here win — but an empty one (an app screen opened once leaves [] or '') does not
        const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
        for (const [id, data] of Object.entries(appData)) {
            const cur = st.apps[id] ?? {}, out = { ...data };
            for (const [k, v] of Object.entries(cur)) if (!empty(v) || !(k in data)) out[k] = v;
            st.apps[id] = out;
        }
        this.touch(); this.host.saveChat(); this.refresh(); this.host.changed();
        return n;
    }
    // A model call the person asked for by tapping (a text reply, a headline…). Never made on its own.
    // What apps want every Meatball model call to know (📘 the setting book): kind = 'ask' (a tap call) | 'read' (the reader)
    // 📝 기록할 말 (settings): '' = the language of the story
    outLang() { let c = null; try { c = this.host.cfg(); } catch (e) { c = null; } return c?.rlang ? { lang: c.rlang, names: !!c.rnames } : null; }
    withBrief(prompt) { if (!prompt) return prompt; const ref = this.brief('read'); return ref ? `${ref}\n\n${prompt}` : prompt; }
    brief(kind) { const L = []; for (const a of this.reg.list()) { if (!a.brief) continue; try { const t = a.brief(this.envOf(a.id), kind); if (t) L.push(String(t)); } catch (e) { /* optional */ } } return L.join('\n\n'); }
    async ask(prompt, max = 400) {
        if (this.paused()) return '';
        { const ref = this.brief('ask'); if (ref) prompt = `${prompt}\n\n${ref}`; }
        this.stats.taps = (this.stats.taps ?? 0) + 1;
        try {
            const out = String(await this.host.ask(prompt, max) ?? '').trim();
            // a proxy or the API sometimes sends its error as if it were the answer («[upstream 524] … error code: 524»): never shown as a message
            if (/^\[?\s*upstream\s*\d{3}\b|^error code:?\s*\d{3}\b|^(?:proxy[\s-]?error|upstream (?:error|timeout)|bad gateway|gateway time-?out|service unavailable)\b/i.test(out) || /\berror code:?\s*5\d\d\b/i.test(out.slice(0, 120))) { this.stats.status = `error: ${out.slice(0, 80)}`; this.host.toast?.('AI 연결이 실패했어요 (중계 서버 시간 초과). 잠시 뒤 다시 눌러 주세요.', 'warning'); return ''; }
            return out;
        } catch (e) { this.stats.status = `error: ${e?.message ?? e}`; return ''; }
    }

    // A new reply arrived: one-time things are spent, then the note is rebuilt.
    onReply() {
        let dirty = false;
        this.side = { win: [...this.sent.win], held: [...this.sent.held] };
        for (const app of this.reg.list()) { try { if (app.onReply?.(this.envOf(app.id))) dirty = true; } catch (e) { /* optional hook */ } }
        if (dirty) this.host.saveChat();
        this.touch(); this.refresh();
    }
    // The chat on screen changed (switched, swiped, deleted, edited).
    onChat() { this._out = []; this.touch(); this.refresh(); this.host.changed(); }
    // Everything off: leave no trace in the prompt.
    clear() { for (const slot of ['state', 'now']) if (this.lastPut[slot]) { this.host.put(slot, ''); this.lastPut[slot] = ''; } }
}
