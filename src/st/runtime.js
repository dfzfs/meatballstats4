// Wires the engine to the chat application: events, the reader queue, the prompt slots and app loading.
// Loaded only when the master switch is on. Listeners exist only while at least one app is on.
import { Engine } from '../core/engine.js';
import { tailPlan } from '../core/share.js';
import { checkDef, API } from '../core/registry.js';
import { ctx, cfg, saveCfg, store, saveChat, holdSaves, names, cardKey, hasChat, toast, KEY, VERSION } from './host.js';
import { fingerprint, isReply, body, hasTail, withTail } from '../core/text.js';
import { BUILTIN } from '../apps/catalog.js';
import { hideDrawn } from './tailhide.js';
import * as PF from '../ui/pfaces.js';

const IN_CHAT = 1, SYSTEM = 0;
const SLOT = { state: { key: `${KEY}_state`, depth: 1 }, now: { key: `${KEY}_now`, depth: 0 } };
// Token ceilings, not targets: a model that thinks before it answers spends its thinking from the same budget, and with
// 500 a tap call came back cut off after one line two times in three (measured live). The prompts set the length.
// No length caps of our own: every call gets the same roomy ceiling (8192 — what most connections accept as their
// largest), and the prompts only suggest how long to write.
const AFTER_REPLY = 2500, GAP = 4000, TIMEOUT = 120000, ROOM = 8192;

const Q = { timer: null, lastCall: 0, generating: false, calls: [], fails: 0, notBefore: 0, cont: null, told: false };
// Is the main reply being written right now? The application does not always say when a generation ended (one that
// failed before it began — no connection — ends without a word), so the flag is believed only while the stop button shows.
const stopShown = () => { try { const el = document.getElementById('mes_stop'); return !el || getComputedStyle(el).display !== 'none'; } catch (e) { return true; } };
function writing() {
    if (!Q.generating) return false;
    if (Date.now() - (Q.genAt ?? 0) < 5000 || stopShown()) return true;
    Q.generating = false; Q.gen = '';
    return false;
}
const PER_MINUTE = 6, WAIT_LIMIT = 60000, COOL = 600000;
const limited = (msg) => /429|too many requests|rate.?limit|quota|overloaded/i.test(String(msg));
// Every model call Meatball makes goes through here: the chosen connection profile, or the main connection.
async function model(prompt, max, temperature) {
    const c = ctx(), pid = cfg().profile;
    const call = pid && c.ConnectionManagerRequestService
        ? c.ConnectionManagerRequestService.sendRequest(pid, prompt, max, { stream: false, extractData: true, includePreset: false, includeInstruct: false }, { temperature })
        : c.generateRaw({ prompt, responseLength: max });
    let timer = null;
    try {
        const r = await Promise.race([call, new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), TIMEOUT); })]);
        return typeof r === 'string' ? r : (r?.content ?? '');
    } finally { clearTimeout(timer); }
}
const EXT = new Map();        // apps that arrived from separately installed extensions: id -> def
const MODS = new Map();       // built-in app modules imported so far: id -> def
const STYLES = new Map();     // id -> <style> of an app that brought its own CSS
let listening = false;

// ───── 📘 sources for the setting book: everything picked is read whole, nothing is cut ─────
async function wiMod() { try { return await import('/scripts/world-info.js'); } catch (e) { return null; } }
async function linkedBooks() {
    const c = ctx(), ch = c.characters?.[c.characterId] ?? {}, wi = await wiMod();
    const on = new Set([c.chatMetadata?.world_info, ch.data?.extensions?.world].filter(Boolean));
    for (const n of wi?.selected_world_info ?? []) on.add(n);
    const file = ch.avatar && String(ch.avatar).replace(/\.[^.]+$/, '');
    for (const x of wi?.world_info?.charLore ?? []) if (x?.name === file) for (const n of x.extraBooks ?? []) on.add(n);
    return { on, all: [...new Set([...(wi?.world_names ?? []), ...on])] };
}
const loreText = (e) => `[LORE${e.constant ? ' ALWAYS' : ''} ${(e.key ?? []).join(', ') || e.comment || ''}]\n${String(e.content ?? '')}`;
function chatPart(kind) {
    const c = ctx(), ch = c.characters?.[c.characterId] ?? {}, chat = (c.chat ?? []).filter((m) => !m.is_system && !m.extra?.mb4_record);
    const cards = c.groupId ? (c.groups ?? []).find((g) => g.id === c.groupId)?.members?.map((av) => c.characters?.find((x) => x.avatar === av)).filter(Boolean) ?? [] : [ch];
    if (kind === 'card') return cards.map((x) => { const t = [x.description, x.personality, x.scenario, x.mes_example].filter(Boolean).join('\n'); return t ? `[CARD ${x.name ?? ''}]\n${t}` : ''; }).filter(Boolean).join('\n\n');
    if (kind === 'persona') { const t = c.powerUserSettings?.persona_description ?? ''; return t ? `[USER ${c.name1 ?? ''}]\n${t}` : ''; }
    if (kind === 'first') { const t = chat[0]?.mes ?? ch.first_mes ?? ''; return t ? `[FIRST MESSAGE]\n${t}` : ''; }
    if (kind === 'recent') { const r = chat.slice(Math.max(1, chat.length - 6)); return r.length ? `[RECENT CHAT]\n${r.map((m) => `${m.name}: ${body(m.mes)}`).join('\n')}` : ''; }
    return '';
}
const SRC_BASE = [['card', '🃏 캐릭터 카드'], ['persona', '🙋 내 페르소나'], ['first', '💬 첫 메시지'], ['recent', '🕰 최근 대화 6개']];
// for the picking screen: [{ id, label, size, on, linked, n?, items?: [{ id: 'wx:book:uid', title, keys, always, size, on }] }]
// saved = the ids switched on, plus 'wx:…' for single entries taken out (null = the defaults)
async function sourceList(saved = null) {
    const c = ctx(), { on, all } = await linkedBooks(), out = [];
    for (const [id, label] of SRC_BASE) { const t = chatPart(id); out.push({ id, label, size: t.length, on: saved ? saved.includes(id) : !!t, linked: true }); }
    const skip = new Set((saved ?? []).filter((x) => x.startsWith('wx:')));
    for (const name of all) {
        let size = 0; const items = [];
        try {
            const wb = await c.loadWorldInfo?.(name);
            for (const e of Object.values(wb?.entries ?? {})) {
                if (e.disable) continue;
                const t = loreText(e), xid = `wx:${name}:${e.uid}`;
                items.push({ id: xid, title: e.comment || (e.key ?? []).join(', ') || `#${e.uid}`, keys: (e.key ?? []).join(', '), always: !!e.constant, size: t.length, on: !skip.has(xid) });
                size += t.length;
            }
        } catch (e) { /* could not be read */ }
        out.push({ id: `wi:${name}`, label: `📚 ${name}`, size, n: items.length, items, on: saved ? saved.includes(`wi:${name}`) : on.has(name), linked: on.has(name) });
    }
    return out;
}
// the text of everything picked, whole: -> { text, chars }
async function sources(saved = null) {
    const c = ctx(), want = saved ? new Set(saved) : new Set([...SRC_BASE.map((x) => x[0]), ...[...(await linkedBooks()).on].map((n) => `wi:${n}`)]);
    const L = [], lore = [];
    for (const [id] of SRC_BASE) if (want.has(id)) { const t = chatPart(id); if (t) L.push(t); }
    for (const id of want) {
        if (!id.startsWith('wi:')) continue;
        const name = id.slice(3);
        try { const wb = await c.loadWorldInfo?.(name); for (const e of Object.values(wb?.entries ?? {})) { if (e.disable || want.has(`wx:${name}:${e.uid}`)) continue; lore.push({ on: !!e.constant, t: loreText(e) }); } } catch (e) { /* no such book */ }
    }
    lore.sort((x, y) => y.on - x.on);   // always-on (world) entries first
    const text = [...L, ...lore.map((x) => x.t)].join('\n\n');
    return { text, chars: text.length };
}

const host = {
    sourceList, sources,
    chat: () => ctx().chat ?? [],
    store, cfg, saveChat, saveCfg, names, cardKey, toast,
    put(slot, text) { const s = SLOT[slot]; try { ctx().setExtensionPrompt(s.key, text || '', IN_CHAT, s.depth, false, SYSTEM); } catch (e) { console.warn('[meatball] could not place the note', e); } },
    changed() { try { document.dispatchEvent(new CustomEvent('mb4:update')); } catch (e) { /* no page */ } },
    gen: () => Q.gen ?? '',
    // 📌 고정 명단 starts from these in a new chat: the card's own character, or every member of the group
    cast() {
        try {
            const c = ctx();
            if (c.groupId) { const g = (c.groups ?? []).find((x) => x.id === c.groupId); const L = (g?.members ?? []).map((av) => (c.characters ?? []).find((ch) => ch.avatar === av)?.name).filter(Boolean); if (L.length) return L; }
            return c.name2 ? [c.name2] : [];
        } catch (e) { return []; }
    },
    classify: (prompt) => model(prompt, ROOM, 0.2),
    // a tap call that only needs a few lines gets a smaller ceiling (still roomy for a model that thinks first)
    ask: (prompt, max) => model(prompt, cfg().tapRoom !== 'big' && Number(max) > 0 && Number(max) <= 600 ? 4096 : ROOM, 0.9),
    // the application's own world info (lorebooks) that the recent chat would bring in: a dry run, nothing changes
    async lore(budget = 6000) {
        try {
            const c = ctx();
            if (typeof c.getWorldInfoPrompt !== 'function') return '';
            const recent = (c.chat ?? []).filter((m) => !m.is_system && !m.extra?.mb4_record).slice(-8).map((m) => body(m.mes)).reverse();
            const r = await c.getWorldInfoPrompt(recent, budget, true);
            return String(r?.worldInfoString ?? [r?.worldInfoBefore, r?.worldInfoAfter].filter(Boolean).join('\n') ?? '').trim();
        } catch (e) { return ''; }
    },
};
export const engine = new Engine(host);

// ── 「답 끝에 기록 한 줄」 (part of ⚙️ 설정 › 함께 쓰기 › 요약 확장이랑 같이 쓰기): after a reply was read, Meatball hangs a short block on its end so a
// memory extension sees the date, new people and promises. The model never writes it and never sees it: one regex
// script (installed and removed here, never by the person) hides it on screen and in the prompt; the stored text keeps it.
const RX_ID = 'mb4-tail-hide', RECENT = 8;
export const tailsWanted = () => !!cfg().on && !!cfg().share;
// The hiding rule stays once the switch has ever been on: lines already in chats must stay hidden.
export function tailRegex(on = !!cfg().share || !!cfg().tailRx) {
    try {
        const list = (ctx().extensionSettings.regex ??= []), at = list.findIndex((r) => r?.id === RX_ID);
        if (on && at < 0) list.push({ id: RX_ID, scriptName: '미트볼 — 답 끝 기록 한 줄 숨기기 (자동)', findRegex: '/\\s*<meatball4>[\\s\\S]*?<\\/meatball4>/g', replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: true, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
        else if (!on && at >= 0) list.splice(at, 1);
        else return false;
        if (on) cfg().tailRx = true;
        saveCfg();
        return true;
    } catch (e) { console.warn('[meatball] could not set the hiding rule', e); return false; }
}
const setText = (m, text) => { m.mes = text; if (Array.isArray(m.swipes) && Number.isInteger(m.swipe_id) && m.swipes[m.swipe_id] != null) m.swipes[m.swipe_id] = text; };
// A reply gets its line once, right after it was read, and is never touched again (see core/share.js tailPlan).
// mode: 'new' (the newest replies) · 'old' (decide on what is read without writing) · 'all' (the person asked: old replies too)
// -> how many replies were changed
export function syncTails({ mode = 'new' } = {}) {
    const c = ctx(), chat = c.chat ?? [];
    if (!hasChat() || !chat.length || !tailsWanted() || engine.paused()) return 0;
    const st = store(true);
    let words = new Map();
    try { words = engine.tails(); } catch (e) { return 0; }
    const { put, marked } = tailPlan({ chat, words, done: (st.tl ??= {}), mode, recent: RECENT, skipLast: writing() });
    for (const { i, text } of put) { setText(chat[i], withTail(chat[i].mes, text)); try { c.updateMessageBlock?.(i, chat[i]); } catch (e) { /* drawn again with the chat */ } }
    if (put.length) unshow();
    if (put.length || marked) saveChat();
    return put.length;
}
// How many old replies could still get a line (read, something to say, no line yet): for the button's label.
export function tailTodo() {
    try { const chat = ctx().chat ?? [], words = engine.tails(); let n = 0; chat.forEach((m, i) => { if (isReply(m) && words.get(i) && !hasTail(m.mes)) n++; }); return n; } catch (e) { return 0; }
}
export const tailCount = () => (ctx().chat ?? []).filter((m) => hasTail(m?.mes)).length;
// Takes every line out of this chat (asked for by the person, with the switch off). -> how many replies were changed
export function clearTails() {
    const c = ctx(), chat = c.chat ?? [];
    let n = 0;
    chat.forEach((m, i) => {
        if (!m || m.is_user) return;
        if (Array.isArray(m.swipes)) m.swipes = m.swipes.map((t) => (hasTail(t) ? body(t) : t));
        if (hasTail(m.mes)) { m.mes = body(m.mes); n++; try { c.updateMessageBlock?.(i, m); } catch (e) { /* drawn again with the chat */ } }
    });
    if (n) saveChat();
    return n;
}
// the drawn copy never shows the block, with or without the regex rule (src/st/tailhide.js); looked at after every draw
let unshowT = null, unshowOn = false;
export function unshow(now = false) {
    if (now) { try { return hideDrawn(ctx().chat ?? []); } catch (e) { return 0; } }
    clearTimeout(unshowT); unshowT = setTimeout(() => unshow(true), 40); unshowT?.unref?.();
    return 0;
}
function watchDrawn() {
    if (unshowOn) return;
    const es = ctx().eventSource, E = ctx().event_types ?? {}, late = () => { unshow(); setTimeout(() => unshow(true), 600)?.unref?.(); };
    for (const ev of [E.CHARACTER_MESSAGE_RENDERED, E.MESSAGE_UPDATED, E.MESSAGE_SWIPED, E.MESSAGE_EDITED, E.MORE_MESSAGES_LOADED, E.CHAT_CHANGED]) if (ev) es?.on?.(ev, late);
    unshowOn = true;
}
host.afterRead = (o) => syncTails({ mode: o?.old ? 'old' : 'new' });
// our saves wait while a reply is being written and for a moment after the application saved it (see host.saveChat)
holdSaves(() => writing() || Date.now() - (Q.savedAt ?? 0) < 2500);

// ── reader queue: one call at a time, never while the main reply is being written ──
export function kick(delay = AFTER_REPLY) { clearTimeout(Q.timer); Q.timer = setTimeout(tick, delay); Q.timer?.unref?.(); }
async function tick() {
    if (!cfg().on || !hasChat() || writing() || engine.busy || !engine.reg.keys().length) return;
    try { syncTails(); } catch (e) { console.warn('[meatball] record lines', e); }
    const now = Date.now();
    Q.calls = Q.calls.filter((t) => now - t < 60000);
    // spaced out, never more than a few a minute, and patient after the connection said no
    const wait = Math.max(Q.lastCall + GAP - now, Q.notBefore - now, Q.calls.length >= PER_MINUTE ? Q.calls[0] + 60000 - now : 0);
    if (wait > 0) return kick(wait + 50);
    Q.lastCall = now;
    // «읽는 간격» (2 or 3): wait until that many replies have gathered, then read them together in ONE call.
    const every = Math.max(1, Math.min(3, Number(cfg().every) || 1));
    let calls = 0;
    if (every > 1) {
        const tail = engine.tail(every);
        if (tail.length < every) return;
        calls = (await engine.fill({ batch: every, only: new Set(tail.map((j) => j.fp)), src: 'gap' })).calls;
    } else calls = await engine.read({ max: 1 });
    // nothing new to read: the greeting, once per chat (it sets the date, the place and who is there)
    if (!calls) calls = await engine.opening();
    if (!calls) return;
    Q.calls.push(Date.now());
    const st = engine.stats.status;
    if (st.startsWith('error')) {
        Q.fails++;
        Q.notBefore = Date.now() + (Q.fails >= 3 ? COOL : limited(st) ? WAIT_LIMIT : GAP * 2 * Q.fails);
        if (Q.fails >= 3 && !Q.told) { Q.told = true; toast('답을 읽는 AI에 연결이 안 돼요. 10분 쉬었다가 다시 해 볼게요. 설정에서 연결을 확인해 주세요.', 'warning'); }
    } else { Q.fails = 0; Q.told = false; }
    kick(GAP);   // maybe one more reply is waiting
}

// ── events (attached only while an app is on) ──
const quiet = (type, opts, dry) => !!dry || type === 'quiet' || type === 'impersonate' || !!opts?.quiet_prompt;
// Secrets, directions and notes set in an earlier Meatball come along by themselves the first time a chat is opened
// (reply records still wait for 「이어 가기」). Done once per chat; nothing old is changed.
const CARRY_V = 4;   // 4: v3 records translated again (the person's dates set before the first reply)
// The third generation's lore sheet: this chat's own, else the one set for the character, else the lorebook entry.
async function v3Lore(md) {
    const c = ctx(), s3 = md.meatball_status3;
    if (s3?.lore) return String(s3.lore);
    const key = c.groupId ? `group:${c.groupId}` : c.characters?.[c.characterId]?.avatar || '';
    const byChar = c.extensionSettings?.meatball_status3?.loreByChar?.[key];
    if (byChar) return String(byChar);
    try {
        const book = c.characters?.[c.characterId]?.data?.extensions?.world;
        if (book && c.loadWorldInfo) {
            const data = await c.loadWorldInfo(book);
            const e = Object.values(data?.entries ?? {}).find((x) => /미트볼\s*(설계도|설정집)|meatball\s*(blueprint|lore)/i.test(`${x.comment ?? ''} ${String(x.content ?? '').slice(0, 40)}`));
            if (e) return String(e.content ?? '');
        }
    } catch (e) { /* no lorebook */ }
    return '';
}
const nothingOld = new Set();   // chats already looked at with nothing to carry (this session): the lorebook is not read again
async function carry() {
    try {
        const md = ctx().chatMetadata ?? {}, id = ctx().getCurrentChatId?.() ?? '';
        const st0 = store(false);
        if ((st0?.carried ?? 0) >= CARRY_V || nothingOld.has(id)) return;
        const M = await import('./migrate.js');
        const has = ['meatball_status3', 'meatball_director', 'meatlite', 'statussim'].some((k) => md[k] && typeof md[k] === 'object');
        const apps = has ? M.settingsOnly(md, ctx().chat ?? [], names().user) : {};
        const lore = M.loreSecrets(await v3Lore(md));
        if ((ctx().getCurrentChatId?.() ?? '') !== id) return;   // the chat was switched while the lorebook was read: never write into the next one
        if (lore.length) apps.secrets = { ...(apps.secrets ?? {}), list: [...(apps.secrets?.list ?? []), ...lore] };
        if (!has && !lore.length) { nothingOld.add(id); return; }
        // secrets are added to what is already here (never replacing it); everything else fills only empty places
        const sec = apps.secrets?.list ?? []; delete apps.secrets;
        if (Object.keys(apps).length) engine.adopt({}, apps);
        if (sec.length) {
            const st = store(true), cur = ((st.apps ??= {}).secrets ??= {});
            cur.list = Array.isArray(cur.list) ? cur.list.filter((x) => x && (x.v || x.t)) : [];
            for (const x of sec) if (!cur.list.some((y) => (y.id && y.id === x.id) || String(y.v ?? y.t ?? '').trim() === x.v.trim())) cur.list.push(x);
            cur.list = cur.list.slice(0, 20);
        }
        // records carried from v3 by an older, wrong translation (dates, money) are translated again
        if (md.meatball_status3 && typeof md.meatball_status3 === 'object') {
            const st = store(true), fresh = M.collect({ meatball_status3: md.meatball_status3 }, ctx().chat ?? [], names().user).records;
            for (const [fp, rec] of Object.entries(st.ev ?? {})) if (rec?.src === 'v3' && fresh[fp]) st.ev[fp] = fresh[fp];
        }
        store(true).carried = CARRY_V; saveChat(); engine.touch();
        if (sec.length) toast(`옛 미트볼의 비밀 ${sec.length}개를 가져왔어요.`);
    } catch (e) { console.warn('[meatball] could not carry earlier settings', e); }
}
const H = {
    chat: () => { engine.clear(); engine.onChat(); carry().finally(() => { engine.touch(); engine.refresh(); host.changed(); try { syncTails({ mode: 'old' }); } catch (e) { /* next time */ } }); kick(); },
    reply: () => {
        Q.savedAt = Date.now();
        // the application may say "generation ended" before or after the reply arrives (streaming: before), so the
        // kind of generation that made this reply is kept until the reply has been counted
        const live = Q.gen;
        Q.gen = live || Q.made || '';
        engine.onReply();
        Q.made = '';
        if (Q.gen !== live) { Q.gen = live; engine.touch(); engine.refresh(); }
        const c = Q.cont; Q.cont = null;
        // the reply was extended: keep what was recorded for it, read only what was added
        if (c) engine.continued(c.fp, c.len).catch(() => {}).finally(() => { host.changed(); kick(); });
        else { host.changed(); kick(); }
    },
    edit: () => { engine.onChat(); kick(); },
    genStart: (type, opts, dry) => {
        if (quiet(type, opts, dry)) return;
        Q.generating = true; Q.genAt = Date.now();
        kick(6000);   // if this generation never really starts, the queue looks again by itself
        Q.gen = Q.made = String(type || 'normal');
        const last = [...(ctx().chat ?? [])].reverse().find(isReply);
        // the reply is about to be extended: its block comes off first (new text must join the story, not the block)
        if (type === 'continue' && last && hasTail(last.mes)) { setText(last, body(last.mes)); try { ctx().updateMessageBlock?.(ctx().chat.indexOf(last), last); } catch (e) { /* redrawn anyway */ } }
        Q.cont = type === 'continue' && last ? { fp: fingerprint(last), len: body(last.mes).length } : null;
    },
    genEnd: () => { Q.generating = false; Q.gen = ''; Q.savedAt = Date.now(); kick(); },
    // the person's message has just joined the chat (it is not there yet when the generation starts): lines that
    // depend on what they wrote are worked out now, before the prompt is put together
    userSent: () => { engine.touch(); engine.refresh(); },
    beforeSend: (type, opts, dry) => { if (!quiet(type, opts, dry)) { Q.gen = String(type || 'normal'); engine.touch(); engine.refresh(); } },
};
function wiring() {
    const E = ctx().event_types;
    return [
        [E.CHAT_CHANGED, H.chat], [E.MESSAGE_RECEIVED, H.reply],
        [E.MESSAGE_SWIPED, H.edit], [E.MESSAGE_DELETED, H.edit], [E.MESSAGE_EDITED, H.edit],
        [E.GENERATION_STARTED, H.genStart], [E.GENERATION_ENDED, H.genEnd], [E.GENERATION_STOPPED, H.genEnd],
        [E.GENERATION_AFTER_COMMANDS, H.beforeSend], [E.MESSAGE_SENT, H.userSent],
    ].filter(([ev]) => ev);
}
function listen(on) {
    if (on === listening) return;
    const es = ctx().eventSource;
    for (const [ev, fn] of wiring()) on ? es.on(ev, fn) : es.removeListener(ev, fn);
    listening = on;
    if (!on) { clearTimeout(Q.timer); engine.clear(); Object.assign(Q, { fails: 0, notBefore: 0, cont: null, told: false, calls: [] }); }
}
export const budgets = { read: ROOM, askMin: ROOM, askMax: ROOM };
export const listenerCount = () => (listening ? wiring().length : 0);

// ── apps ──
const appCfg = (id) => ((cfg().apps ??= {})[id] ??= {});
export const isOn = (id) => (EXT.has(id) ? appCfg(id).on !== false : appCfg(id).on === true);
// apps from outside that are not one of Meatball's own (a moved app that was downloaded is listed with Meatball's own)
export const externals = () => [...EXT.values()].filter((d) => !BUILTIN.some((a) => a.id === d.id));
// ── 4.28 앱스토어: apps that moved out of Meatball into their own extensions (meatball4-*) ──
// `ext` in the catalog names the extension folder (= its repository on GitHub). Downloading it is SillyTavern's own
// «install extension»; it starts on the next page load. Removing it is SillyTavern's «delete extension» (reloads).
export const REPO_BASE = 'https://github.com/dfzfs/';
export const extOf = (id) => BUILTIN.find((a) => a.id === id)?.ext ?? '';
export const installed = (id) => EXT.has(id);
// downloaded but not running yet (the page has not been reloaded since): kept for this page only
const FETCHED = new Set();
export const fetched = (folder) => FETCHED.has(folder);
// moved apps that are switched on but not downloaded: what the 앱스토어 offers to fetch in one go
export const missing = () => BUILTIN.filter((a) => a.ext && appCfg(a.id).on === true && !EXT.has(a.id) && !FETCHED.has(a.ext));
async function stExt() { try { return await import('/scripts/extensions.js'); } catch (e) { return null; } }
// -> true when SillyTavern installed it (the app starts after a reload)
export async function fetchApp(folder) {
    const M = await stExt();
    if (!M?.installExtension || !folder) return false;
    let ok = false;
    try { ok = await M.installExtension(`${REPO_BASE}${folder}`, false); } catch (e) { console.warn('[meatball] install', folder, e); ok = false; }
    if (ok) { FETCHED.add(folder); for (const a of BUILTIN) if (a.ext === folder) appCfg(a.id).on = true; saveCfg(); }
    return !!ok;
}
// SillyTavern deletes the folder and reloads the page. The app's records stay in the chats (a later download picks them up).
export async function dropApp(folder) {
    const M = await stExt();
    if (!M?.deleteExtension || !folder) return false;
    for (const a of BUILTIN) if (a.ext === folder) appCfg(a.id).on = false;
    saveCfg();
    await M.deleteExtension(folder);
    return true;
}
export const active = () => engine.reg.list();
export const loadedBuiltins = () => [...MODS.keys()];
export const queueState = () => ({ fails: Q.fails, waitMs: Math.max(0, Q.notBefore - Date.now()), lastMinute: Q.calls.length });

function style(def, on) {
    STYLES.get(def.id)?.remove(); STYLES.delete(def.id);
    if (!on || !def.css) return;
    const el = document.createElement('style');
    el.dataset.mb4App = def.id; el.textContent = String(def.css);
    document.head.append(el); STYLES.set(def.id, el);
}
function plug(def) {
    const why = engine.add(def);
    if (why) { console.warn(`[meatball] app "${def?.id}" was not added: ${why}`); return why; }
    style(def, true);
    try { def.onEnable?.(engine.envOf(def.id)); } catch (e) { console.warn(`[meatball] ${def.id} onEnable`, e); }
    return '';
}
function unplug(id) {
    const def = engine.reg.get(id);
    if (!def) return;
    try { def.onDisable?.(engine.envOf(id)); } catch (e) { console.warn(`[meatball] ${id} onDisable`, e); }
    style(def, false);
    engine.remove(id);
}
async function loadBuiltin(id) {
    const a = BUILTIN.find((x) => x.id === id);
    if (!a) return null;
    if (a.ext) return EXT.get(id) ?? null;   // 4.28: its code comes with its own extension (meatball4-*), when downloaded
    if (!MODS.has(id)) MODS.set(id, (await import(`../apps/${id}.js`)).default);   // the only place a built-in app's code is fetched
    return MODS.get(id);
}
// Switch one app on or off. Returns '' or a reason code.
export async function setApp(id, on) {
    appCfg(id).on = !!on; saveCfg();
    let why = '';
    if (on && !engine.reg.has(id)) {
        const def = EXT.get(id) ?? await loadBuiltin(id).catch((e) => { console.warn(`[meatball] could not load ${id}`, e); return null; });
        why = def ? plug(def) : extOf(id) ? 'not-installed' : 'load-failed';
    } else if (!on) unplug(id);
    settle();
    return why;
}
// The strip above the input box and the labels under replies: fetched with the first app, removed with the last.
let frame = null;
async function chrome(on) {
    try {
        if (on) { frame ??= await import('../ui/frame.js'); frame.mount(engine); }
        else frame?.unmount();
    } catch (e) { console.warn('[meatball] status strip failed', e); }
}
export const redrawFrame = () => frame?.draw();
export const togglePanel = async () => { frame ??= await import('../ui/frame.js'); return frame.togglePanel(); };
function settle() {
    listen(cfg().on && engine.reg.size > 0);
    chrome(cfg().on);   // the panel is the way to the apps, so it is there even before the first app is switched on
    if (engine.reg.size) { engine.touch(); engine.refresh(); kick(); } else engine.clear();
    host.changed();
}

// Separately installed apps join through a global queue, so the order extensions load in does not matter:
//   (globalThis.MeatballApps ??= []).push(def)
export const WHY_KO = {
    'needs-newer-core': '이 앱은 더 새 미트볼이 필요해요. 미트볼을 업데이트해 주세요.',
    'too-old': '이 앱은 너무 옛 방식이에요. 앱을 업데이트해 주세요.',
    'id-taken': '같은 이름의 앱이 이미 있어요.',
};
function accept(def) {
    const why = checkDef(def);
    if (why) { console.warn(`[meatball] outside app refused (${why})`, def?.id); if (WHY_KO[why]) toast(`${def?.name ?? def?.id}: ${WHY_KO[why]}`, 'warning'); return; }
    if (EXT.has(def.id) || BUILTIN.some((a) => a.id === def.id && !a.ext)) { console.warn('[meatball] outside app refused (id-taken)', def.id); return; }
    EXT.set(def.id, def);
    if (isOn(def.id)) { const w = plug(def); if (w.startsWith('key-taken')) toast(`${def.name ?? def.id}: 다른 앱이 이미 같은 것을 읽고 있어서 켜지 못했어요.`, 'warning'); }
    settle();
}
function openQueue() {
    const waiting = globalThis.MeatballApps;
    globalThis.MeatballApps = Object.freeze({ push: (...defs) => { defs.forEach(accept); return EXT.size; } });
    if (Array.isArray(waiting)) waiting.forEach(accept);
}

// What other code may read. Copies only; nothing here can change Meatball's data.
function publish() {
    globalThis.Meatball = Object.freeze({
        api: API, version: VERSION,
        ready: () => hasChat(),
        paused: () => engine.paused(),
        has: (id) => engine.reg.has(id),
        state: (id) => engine.state(id),
        conpack: () => cfg().conpack === true,
        // 4.27 🙂 얼굴 set for this person on this card: { e, img } or null (a copy)
        face: (name) => { try { const p = PF.get(name); return p ? { ...p } : null; } catch (e) { return null; } },
    });
}

const MOVED_IN = ['map', 'life', 'mind', 'choices', 'contacts', 'fortune', 'music', 'twist', 'news'];
export async function boot() {
    publish();
    // these were separately installed apps (on unless switched off); now built in. Whoever already used Meatball keeps them as they were, once.
    // 4.24: things moved out of 💰 지갑 into 🎒 가방 — whoever had the wallet on gets the bag on too, once
    if (appCfg('wallet').on === true && appCfg('bag').on === undefined) { appCfg('bag').on = true; saveCfg(); }
    if (!cfg().merged) { if (cfg().asked) for (const id of MOVED_IN) if (appCfg(id).on === undefined) appCfg(id).on = true; cfg().merged = 1; saveCfg(); }
    for (const a of BUILTIN) if (appCfg(a.id).on === true) { const def = await loadBuiltin(a.id).catch(() => null); if (def) plug(def); }
    for (const def of EXT.values()) if (isOn(def.id) && !engine.reg.has(def.id)) plug(def);   // switched back on after a master-off
    openQueue();
    tailRegex();
    watchDrawn(); unshow();
    settle();
    if (hasChat()) carry().finally(() => { engine.touch(); engine.refresh(); host.changed(); try { syncTails({ mode: 'old' }); } catch (e) { /* next time */ } });
}
// Master switch off: nothing listens, nothing is in the prompt.
export function shutdown() { for (const a of active()) unplug(a.id); listen(false); chrome(false); host.changed(); }
