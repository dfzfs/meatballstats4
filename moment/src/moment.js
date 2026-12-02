// The wiring: listens to the chat, arms the rule, runs a moment from its first line to the message that ends it.
// Imported only while the master switch is on. shutdown() takes everything back out.
import { cfg, conpack, saveCfg } from './cfg.js';
import { ruleText, TYPES, parseMoment, hasMoment, stripMoment, buildRule, buildTurnPrompt, buildTranscript, AFTER, CONT, castOf, findQuotes, rollVerdict, HOOK, cutAtHook, STICKERS, REACT, buildOptionsPrompt, isMixed, splitMixed, MUST, paraAt, asMe, meName } from './parse.js';
import * as sheet from './sheet.js';
import * as hud from './hud.js';
import * as sprites from './sprites.js';
import { svg } from './ico.js';
import { buildContext, cardFields, wholeAnswer, BUDGET, BUDGET_RETRY } from './context.js';

const RULE = 'mbm_rule', ONCE = 'mbm_once', IN_CHAT = 1, SYSTEM = 0;
const ctx = () => globalThis.SillyTavern.getContext();
const put = (key, text) => { try { ctx().setExtensionPrompt(key, text || '', IN_CHAT, 0, false, SYSTEM); } catch (e) { console.warn('[meatball-moment] prompt slot', e); } };
const types = () => TYPES.filter((t) => cfg()[t]);
const popup = () => ctx().Popup ?? globalThis.Popup;
async function ask(title, text, value) { try { const r = await popup()?.show?.input?.(title, text, value); return r == null || r === false ? '' : String(r).trim(); } catch (e) { return ''; } }
async function confirmGone(n) { try { const P = popup(); if (!P?.show?.confirm) return true; return !!(await P.show.confirm('여기서 끼어들까요?', n > 0 ? `뒤 ${n.toLocaleString('ko-KR')}자가 지워져요.` : '')); } catch (e) { return false; } }
const toast = (m, kind = 'info') => { try { globalThis.toastr?.[kind]?.(m, '미트볼 순간'); } catch (e) { /* optional */ } };

// While a reply is still streaming its block is half written; a display-only rule hides it on screen (never in the prompt,
// never in the saved text). Installed while the extension is on, removed when it is switched off.
const RX_ID = 'mbm-block-hide';
function hideRule(on) {
    try {
        const c = ctx(), list = (c.extensionSettings.regex ??= []), at = list.findIndex((r) => r?.id === RX_ID);
        if (on && at < 0) list.push({ id: RX_ID, scriptName: '미트볼 순간 — 쓰는 중 블록 숨기기 (자동)', findRegex: '/\\s*<moment\\b[\\s\\S]*?(?:<\\/moment\\s*>|$)/gi', replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: true, promptOnly: false, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
        else if (!on && at >= 0) list.splice(at, 1);
        else return;
        c.saveSettingsDebounced();
    } catch (e) { console.warn('[meatball-moment] hiding rule', e); }
}

// 「표시만」: the ❗ marks stay in the saved text (that is how they are found again), but never reach the model:
// a prompt-only rule takes them out. Installed while 「표시만」 is picked, removed otherwise.
const HOOK_RX = 'mbm-hook-clean';
function hookRule(on) {
    try {
        const c = ctx(), list = (c.extensionSettings.regex ??= []), at = list.findIndex((r) => r?.id === HOOK_RX);
        if (on && at < 0) list.push({ id: HOOK_RX, scriptName: '미트볼 순간 — ❗ 표시는 AI에게 안 보내기 (자동)', findRegex: '/[ \\t]*\\[\\[!\\]\\]/g', replaceString: '', trimStrings: [], placement: [2], disabled: false, markdownOnly: false, promptOnly: true, runOnEdit: true, substituteRegex: 0, minDepth: null, maxDepth: null });
        else if (!on && at >= 0) list.splice(at, 1);
        else return;
        c.saveSettingsDebounced();
    } catch (e) { console.warn('[meatball-moment] mark rule', e); }
}
const marking = () => cfg().freq === 'mark';

const S = { live: false, parked: null, gen: false, react: '', note: '', redo: -1, active: null, cool: 0, lastPut: '', once: false, open: -1, listening: false, busy: false, redraw: -1 };

// The small calls of a moment (a turn, three options). With a connection profile chosen in the settings they go to
// that model, with the card and the last few replies handed over by hand (that road does not carry the chat).
// Without one: the main connection, as before. The story itself (continuing the reply) is always the main model.
// 0.16 — what that hand-made context holds (src/context.js): 미트볼 4's 📘 설정집 when there is one (whole) + the persona;
// else the card's fields + persona + the lorebook entries the recent chat brings in; then the newest replies, whole.
// The call itself is this extension's own prompt: through a profile, includePreset and includeInstruct are off (nothing
// of the main preset goes); without a profile it is the application's quiet prompt on the main connection.
export const bookNow = () => { try { const b = globalThis.MeatballPack?.lore?.(); return b && typeof b === 'object' ? { on: !!b.on, text: String(b.text ?? '').trim() } : { on: false, text: '' }; } catch (e) { return { on: false, text: '' }; } };
export async function storySoFar() {
    const c = ctx(), user = c.name1 || 'User', book = bookNow().text;
    const f = (() => { try { return c.getCharacterCardFields?.() ?? {}; } catch (e) { return {}; } })();
    const ch = (() => { try { return c.groupId ? null : c.characters?.[c.characterId] ?? null; } catch (e) { return null; } })();
    const persona = String(f.persona ?? '').trim() || String(c.powerUserSettings?.persona_description ?? '').trim();
    const messages = (c.chat ?? []).filter((m) => m && !m.is_system && !m.extra?.mb4_record).map((m) => ({ who: m.is_user ? user : (m.name || c.name2 || 'Story'), text: m.mes }));
    let world = '';
    if (!book && typeof c.getWorldInfoPrompt === 'function') {
        // a dry run of the application's own lorebook scan over the recent chat (nothing changes, nothing is sent by it)
        try { const recent = messages.slice(-8).map((m) => m.text).reverse(); const r = await c.getWorldInfoPrompt(recent, 12000, true); world = String(r?.worldInfoString ?? [r?.worldInfoBefore, r?.worldInfoAfter].filter(Boolean).join('\n') ?? '').trim(); } catch (e) { world = ''; }
    }
    return buildContext({ book, card: cardFields(f, ch), persona, world, user, messages });
}
// the preset's own answer length when it is the larger one (a reasoning model spends most of a small budget on thinking)
const budget = (retry) => { let own = 0; try { own = Number(ctx().chatCompletionSettings?.openai_max_tokens) || 0; } catch (e) { own = 0; } return Math.min(32768, Math.max(retry ? BUDGET_RETRY : BUDGET, retry ? own * 2 : own)); };
async function quiet(prompt, retry = false) {
    const c = ctx(), pid = cfg().profile, sub = (t) => { try { return c.substituteParams ? c.substituteParams(t) : t; } catch (e) { return t; } };
    if (pid && c.ConnectionManagerRequestService && (c.extensionSettings?.connectionManager?.profiles ?? []).some((p) => p.id === pid)) {
        const r = await c.ConnectionManagerRequestService.sendRequest(pid, [{ role: 'system', content: sub(await storySoFar()) }, { role: 'user', content: sub(prompt) }], budget(retry), { stream: false, extractData: true, includePreset: false, includeInstruct: false });
        return String((typeof r === 'string' ? r : r?.content) ?? '');
    }
    return String(await c.generateQuietPrompt({ quietPrompt: prompt, removeReasoning: true, ...(retry ? { responseLength: budget(true) } : {}) }) ?? '');
}
// One small call whose answer must be whole. An answer that ran out (no closing tag and a half sentence, or nothing but
// the opening tag — a thinking model that used its budget up) is asked for ONCE more with twice the room; a last option
// that is still cut is dropped by itself. -> { mo, raw, why: '' | 'cut' | 'none' }   (never a half sentence)
export async function askWhole(prompt, call = quiet) {
    let raw = '', res = { ok: false, mo: null, why: 'none' };
    for (const retry of [false, true]) {
        try { raw = await call(prompt, retry); } catch (e) { console.warn('[meatball-moment] call failed', e); raw = ''; }
        res = wholeAnswer(raw, parseMoment(raw));
        if (res.ok || (res.why === 'none' && raw.trim())) break;          // whole — or plain words without a block (read as one line below)
    }
    return { mo: res.ok ? res.mo : null, raw, why: res.ok ? '' : res.why };
}
const FAIL = { cut: '모델이 생각하느라 답을 다 못 썼어요 — 다시 받기를 눌러 주세요.', none: '답을 받지 못했어요. 다시 보내 주세요.' };

// The rule is in the prompt only while it can matter: a kind is on, no moment is running, no cool-down.
function arm() {
    if (!S.live) return;   // stopped: nothing may come back (a picture list still loading calls this late)
    const want = !S.active && S.cool <= 0 && ctx().getCurrentChatId?.() != null ? (cfg().must ? `${buildRule({ types: types(), freq: 'often', lang: cfg().lang, moods: sprites.moods() })}\n\n${MUST}` : buildRule({ types: types(), freq: cfg().freq, lang: cfg().lang, moods: sprites.moods() })) : '';
    if (want !== S.lastPut) { put(RULE, want); S.lastPut = want; }
}
// After a moment, the rule rests this many replies (the continuation itself counts as one). With 📣 on it never rests longer.
const coolAfter = () => (cfg().must ? 1 : Math.max(1, Number(cfg().cool) || 0));
function once(text) { put(ONCE, text); S.once = !!text; }
// What the reply about to be written follows: the transcript (or choice) the person just gave, or a moment they left to the story.
function beforeGen(type, opts, dry) {
    // a token count or another extension's quiet call (dry run, quiet prompt) writes no reply: nothing here changes
    if (dry || type === 'quiet' || opts?.quiet_prompt) return;
    S.gen = true; S.genAt = Date.now(); sheet.react(null);
    // A card left open while the person wrote on in the main box: that moment is over, and the rule must be back in this prompt.
    if (S.active && !S.busy && type !== 'continue' && type !== 'impersonate') { S.active = null; sheet.close(); arm(); }
    if (type !== 'continue' && type !== 'impersonate') S.parked = null;   // (a talk put away is over once the story moves on)
    if (!S.active) sheet.pill(null);                                  // a new reply is coming: the old line under the last one goes
    if (type === 'continue') { once(S.note); return; }                 // the reply being continued gets its moment handed over
    if (S.react && type === 'normal') { once(S.react); S.react = ''; return; }   // a sticker was tapped: the next reply opens with it
    S.react = '';
    const chat = ctx().chat;
    let i = chat.length - 1, a = chat[i];
    if ((type === 'swipe' || type === 'regenerate') && isStory(a)) a = chat[--i];
    const t = a?.is_user ? a.extra?.mbm_after : null;
    once(type === 'impersonate' ? '' : t ? AFTER[t.type]?.(t.who) ?? '' : '');
}

// 0.16: «제한 없음» (max 0) — an exchange ends only when the person ends it or the other person naturally does
export const maxTurns = () => { const n = Number(cfg().max); return n > 0 ? n : Infinity; };
const lastIndex = () => ctx().chat.length - 1;
const isStory = (m) => m && !m.is_user && !m.is_system;

// A story reply arrived: take the block out of its text (the line stays as prose) and remember the moment on the message.
function onReceived(id) {
    const c = ctx(), m = c.chat[id];
    if (!isStory(m)) return;
    if (S.once) once('');
    hud.dropCard();
    if (S.note) { S.note = ''; S.redo = id; } else S.redo = -1;
    if (S.cool > 0) S.cool--;
    if (hasMoment(m.mes)) {
        const mo = parseMoment(m.mes);
        m.mes = stripMoment(m.mes) || '…';
        S.redraw = id;   // 0.18 the text on screen still holds the block: drawn again once it is rendered
        if (Array.isArray(m.swipes) && Number.isInteger(m.swipe_id) && m.swipes[m.swipe_id] != null) m.swipes[m.swipe_id] = m.mes;
        if (mo && types().includes(mo.type)) { (m.extra ??= {}).mbm = { ...mo, done: false }; S.open = id; }
    }
    arm();
}
// the moment block still shows in a drawn message: as an element (<moment>), as escaped text, or as its bare field lines
export const blockShown = (box) => !!box && (!!box.querySelector?.('moment') || /<moment/i.test(box.textContent ?? '') || /\bmood:\s*\S+?\s*you:\s*\S/i.test(box.textContent ?? ''));
function onRendered(id) {
    const c = ctx(), m = c.chat[id];
    if (!isStory(m)) return;
    // 0.18 SillyTavern draws <moment> as an element (its text shows, the tag does not), so the old «does the text say
    // <moment» check missed it and the block's lines stayed on screen. Now: always once after the block was taken out,
    // and whenever a block is still visible on screen.
    if (S.redraw === id || blockShown(document.querySelector(`#chat .mes[mesid="${id}"] .mes_text`))) { S.redraw = -1; try { c.updateMessageBlock(id, m); } catch (e) { /* shown as it is */ } }
    if (S.open === id) { S.open = -1; if (cfg().ask) pill(); else start(id); }
    else pill();
    marks();
}
// The newest reply's moment, if it is still waiting for an answer.
function waiting() {
    const c = ctx(), i = lastIndex(), m = c.chat[i];
    return isStory(m) && m.extra?.mbm && !m.extra.mbm.done ? { i, mo: m.extra.mbm } : null;
}
const ASK = {
    talk: (w) => [`${w}이(가) 말을 걸어요`, '대화하기', 'talk'], text: (w) => [`${w}의 문자`, '답장하기', 'text'], call: (w) => [`${w}에게서 전화가 와요`, '받기', 'call'],
    choice: () => ['정할 일이 있어요', '내가 정하기', 'choice'], roll: () => ['해 볼 일이 있어요', '어떻게 할지 정하기', 'roll'],
};
// ── with Meatball 4's game screen: a face tapped there opens a talk; a text or call waiting rings on that face ──
let toldWait = '';
function tellWaiting(w) {
    const d = w && (w.mo.type === 'text' || w.mo.type === 'call') ? { who: castOf(w.mo, w.mo.who)[0] || w.mo.who || '', type: w.mo.type } : { who: '', type: '' };
    const key = `${d.who}|${d.type}`;
    if (key === toldWait) return;
    toldWait = key;
    try { document.dispatchEvent(new CustomEvent('mbm:waiting', { detail: d })); } catch (e) { /* no page */ }
}
function onTalk(e) {
    const who = String(e.detail?.who ?? '').trim();
    if (!who) return;
    e.preventDefault();                                   // answered here: Meatball 4 does not open its phone
    if (S.active || S.busy) { if (S.active) draw(); return; }   // a moment is already open: it is shown, nothing else
    const type = ['talk', 'text', 'call'].includes(e.detail?.type) ? e.detail.type : 'talk';
    startByHand(type, who);
}
// 미트볼 4's bag: «건네기» -> the open talk gets that thing ready to hand over; no talk open -> one is opened with whoever is here
function onGive(e) {
    const item = String(e.detail?.item ?? '').trim();
    if (!item || !cfg().gift || S.busy) return;
    if (!S.active) { const who = hookWho(); if (!who) return; startByHand('talk', who); }
    if (!S.active || !['talk', 'call'].includes(S.active.type)) return;
    e.preventDefault();
    S.active.giving = item; draw();
}
function onOpen() { if (unpark()) return; const w = !S.active && waiting(); if (w) start(w.i); }
function onHudReady() { toldWait = '\u0000'; tellWaiting(!S.active && waiting()); }
function bridge(on) {
    for (const [ev, f] of [['mb4:talk', onTalk], ['mb4:give', onGive], ['mbm:open', onOpen], ['mb4:hud-ready', onHudReady], ['mb4:conpack', onPack]]) { document.removeEventListener(ev, f); if (on) document.addEventListener(ev, f); }
    if (!on) tellWaiting(null);
}

// ── the ONE quiet row under the newest reply (0.16): equal small chips — [변화 n ▸] (미트볼 4's own) [끼어들기] [반응 ▾] —
// and, when it applies, a waiting moment's two buttons, «뒷부분만 다시 쓰기», or the small 📣 notice. ──
function pill() {
    const w = !S.active && waiting();
    tellWaiting(w);
    if (w) {
        const [label, go1, ico] = (ASK[w.mo.type] ?? ASK.talk)(castOf(w.mo, w.mo.who).join(', ') || '누군가');
        sheet.pill({ label, icon: ico, buttons: [[go1, () => start(w.i), true], ['그냥 진행', () => leaveAt(w.i)]] });
        sheet.react(null);
        return;
    }
    const m = ctx().chat[S.redo], last = ctx().chat[lastIndex()];
    const canCut = !S.active && !marking() && isStory(last) && findQuotes(last.mes).length > 0;
    const buttons = [];
    if (!S.active && S.redo === lastIndex() && m?.extra?.mbm?.note) buttons.push(['뒷부분만 다시 쓰기', redo, false, 'undo']);
    // 📣 on, yet nobody stopped to talk to me: one small muted line in the same row (no box of its own)
    const missed = !S.active && cfg().must && isStory(last) && !last.extra?.mbm && canCut && !buttons.length;
    if (canCut && (cfg().cut || missed)) buttons.push(['끼어들기', cutIn, false, 'cut']);
    sheet.pill(buttons.length || missed ? { quiet: true, notice: missed ? '이번 답에선 아무도 말을 안 걸었어요' : '', buttons } : null);
    stickers();
}

function avatarOf(who, strict = false) {
    try {
        const c = ctx(), n = String(who ?? '').trim();
        if (!n) return '';
        const ch = c.characters.find((x) => x.name === n) ?? c.characters.find((x) => x.name && (x.name.includes(n) || n.includes(x.name)) && c.characters[c.characterId] === x);
        if (strict) return ch?.avatar ? c.getThumbnailUrl('avatar', ch.avatar) : '';
        const one = !ch && !c.groupId && c.characterId != null && n !== c.name1 ? c.characters[c.characterId] : null;
        const hit = ch ?? one;
        return hit?.avatar ? c.getThumbnailUrl('avatar', hit.avatar) : '';
    } catch (e) { return ''; }
}
// What the window shows: the other person's face in the mood of their newest line (an expression picture when the
// card's folder has one, else the card's own picture), and the person's own face when there is a picture of it.
// The person's own picture: an expression picture under their name in the card's folder, else their persona picture.
function myFace(mood = 'neutral') {
    const c = ctx(), pic = sprites.pick(c.name1, mood || 'neutral', 0) || pface(c.name1)?.img;
    if (pic) return pic;
    // the picture tags in the page are lazy-loaded placeholders, so build the address from the selected persona's file name
    try { const id = document.querySelector('#user_avatar_block .avatar-container.selected')?.dataset?.avatarId; return id ? c.getThumbnailUrl('persona', id) : ''; } catch (e) { return ''; }
}
// Several people: each face is looked up by that person's own name only (never someone else's picture); one person: as before.
// 0.20 미트볼 4's 🙂 얼굴 (0.21: after the person's own assets); someone with a face set there never borrows the
// card's own picture (the card's character is someone else) — with no picture at all, the card shows that emoji.
export const pface = (who) => { try { const p = globalThis.Meatball?.face?.(who); return p && typeof p === 'object' ? p : null; } catch (e) { return null; } };
function faceFor(a, who, mood, seed) {
    const many = (a.cast?.length ?? 0) > 1, n = who || a.who, p = pface(n);
    // 0.21: an expression picture (asset) made for this person always comes first; the 🙂 얼굴 picture only stands in
    // where there is none, and someone with a 🙂 얼굴 never borrows the card's own pictures
    return sprites.pick(n, mood || 'neutral', seed, undefined, many || !!p) || p?.img || avatarOf(n, many || !!p);
}
const view = () => {
    const a = S.active;
    if (!a) return null;
    const c = ctx(), mood = a.mood || 'neutral';
    const gifts = cfg().gift && !a.watch && !a.as && (a.type === 'talk' || a.type === 'call') ? hud.items() : [];
    return { ...a, rule: { all: String(cfg().rule ?? ''), mine: String(cfg().rules?.[a.who] ?? '') }, whoEdit: !!a.hook && !a.log.length, meter: cfg().warm && !a.watch && !['choice', 'roll'].includes(a.type) ? a.warm : null, max: Number(cfg().max) > 0 ? Number(cfg().max) : 0, bookHint: bookHint(), busy: S.busy, user: a.as || c.name1, mood, items: gifts, face: faceFor(a, a.who, mood, a.log.length), myFace: a.as ? faceFor(a, a.as, a.myMood) : myFace(a.myMood),
        faceOf: (m, i) => (m.me ? (a.as ? faceFor(a, a.as, a.myMood, i) : myFace(a.myMood)) : faceFor(a, m.who, m.mood, i)), faceBy: (who, m, i) => faceFor(a, who, m, i) };
};
// 미트볼 4 and its 📘 설정집 app are on, but no book was built yet: say so once (building it is the person's own tap, one AI call)
function bookHint() { const b = bookNow(); return b.on && !b.text && !cfg().bookHinted; }
function openBook() { cfg().bookHinted = true; ctx().saveSettingsDebounced(); try { document.dispatchEvent(new CustomEvent('mb4:open', { detail: { view: 'app:lore' } })); } catch (e) { /* no page */ } draw(); }
function skipBook() { cfg().bookHinted = true; ctx().saveSettingsDebounced(); draw(); }
const draw = () => sheet.draw(view(), handlers);

// a talk put away with «잠깐 접기» comes back as it was (the lines said, the gift, the mood), never rebuilt from the block
function unpark(id = null) {
    const a = S.parked;
    if (!a || S.active || (id != null && a.mesId !== id)) return false;
    S.parked = null; S.active = a;
    arm(); sheet.pill(null); sheet.react(null); tellWaiting(null); draw();
    return true;
}
function start(id) {
    if (!S.live || unpark(id)) return;
    const m = ctx().chat[id], mo = m?.extra?.mbm;
    if (!mo || mo.done || S.active) return;
    const pick = mo.type === 'choice' || mo.type === 'roll', who = mo.who || (pick ? '' : '누군가');
    const said = mo.said?.length ? mo.said : (mo.lines ?? []).map((text) => ({ who, text, mood: mo.mood || '' }));
    S.active = { type: mo.type, who, cast: pick ? [] : castOf(mo, who), mesId: id, turn: 0, skip: said.length, gift: '', giving: '', ended: false, warm: 2, warm0: 2,
        mood: mo.mood || '', myMood: mo.you || '',
        hook: !!mo.hook, question: pick ? said.map((x) => x.text).join(' ') : '', log: pick ? [] : said.map((x) => ({ me: false, who: x.who || who, text: x.text, mood: x.mood || mo.mood || '' })), options: [...(mo.options ?? [])] };
    arm(); sheet.pill(null); sheet.react(null); tellWaiting(null); marks(); hud.snap(); draw();
}
// Opened by hand: the person speaks (or texts) first.
// 0.21 🎭 opt: { cast: [names], as: a character the person speaks as ('' = themselves), watch: only watching }
export function startByHand(type, who, opt = {}) {
    if (!S.live || S.active || !who) return;
    S.parked = null;
    const as = String(opt.as ?? '').trim(), watch = !!opt.watch;
    const cast = [...new Set([who, ...(opt.cast ?? [])].map((x) => String(x ?? '').trim()).filter((x) => x && x !== as))];
    if (!cast.length) return;
    who = cast[0];
    S.active = { type, who, cast, ...(as && !watch ? { as } : {}), ...(watch ? { watch: true } : {}), mesId: lastIndex(), turn: 0, skip: 0, gift: '', giving: '', ended: false, warm: 2, warm0: 2, question: '', mood: '', myMood: '', log: [], options: [], byHand: true };
    arm(); sheet.pill(null); sheet.react(null); hud.snap(); draw();
}

async function say(text, kind = 'say', opt = {}) {
    const a = S.active, t = String(text ?? '').trim();
    const talky = a && (a.type === 'talk' || a.type === 'text' || a.type === 'call');
    const askOnly = !t && !a?.giving && talky && (a.watch || (a.log.length && a.log[a.log.length - 1].me));   // (👀 관전: every call is «what next»)   // nothing new typed: just ask for the answer
    if (!a || S.busy || (!t && !a.giving && !askOnly)) return;
    if (a.watch && t) return;                                       // (watching: nothing of mine goes in)
    if (a.type === 'choice') { await finish(t); return; }
    if (a.type === 'roll') { await roll(t); return; }
    const give = a.giving; a.giving = '';
    if (kind === 'say' && isMixed(t)) kind = 'mix';
    if (!askOnly) a.log.push({ me: true, text: t, ...(kind === 'act' || kind === 'think' || kind === 'mix' ? { kind } : {}), ...(give ? { give } : {}) });
    if (opt.hold && talky) { draw(); return; }                       // «넣기»: kept in the talk, no call
    a.options = []; a.turn++;
    S.busy = true; draw();
    const got = await askWhole(buildTurnPrompt(a, { max: Number(cfg().max) || 0, lang: cfg().lang, moods: sprites.moods(a.cast?.length > 1 ? '' : a.who), warm: !!cfg().warm, rule: rulesFor(a), opts: cfg().opts !== false, crowd: !!cfg().crowd, present: present() }));
    const raw = got.raw;
    if (S.active !== a) return;                                   // closed or the chat changed while waiting (a newer talk keeps its own «busy»)
    S.busy = false;
    // (an answer without a block at all: its words are the line, whole — nothing is cut to a length)
    const mo = got.mo ?? (raw.trim() && !hasMoment(raw) ? { said: [{ who: a.who, text: raw.trim().split('\n').map((x) => x.trim()).filter(Boolean).join(' '), mood: '' }], options: [], end: false, gift: '', mood: '', you: '' } : null);
    if (!mo || !mo.said?.length) { if (!askOnly) a.log.pop(); a.turn--; a.giving = give; a.options = a.lastOptions ?? []; toast(FAIL[got.why] ?? FAIL.none, 'warning'); draw(); return; }
    if (mo.you) a.myMood = mo.you;
    if (cfg().warm && mo.warm) a.warm = Math.max(0, Math.min(5, a.warm + mo.warm));
    for (const x of mo.said) {
        const w = x.who || a.who, mood = x.mood || mo.mood || a.mood;
        a.log.push({ me: false, who: w, text: x.text, mood, ...(a.type !== 'text' && isMixed(x.text) ? { kind: 'mix' } : {}) });
        if (!a.cast.includes(w)) a.cast.push(w);
        a.mood = mood;
    }
    a.options = mo.options; a.lastOptions = mo.options;
    if (mo.gift) a.gift = mo.gift;
    if (mo.end || a.turn >= maxTurns()) { a.ended = true; a.options = []; }
    draw();
}
// 🎲 The die is thrown here, in code (never by the model and never by Meatball 4's dice), shown for a moment, then the story writes the outcome.
async function roll(what) {
    const a = S.active;
    if (!a || a.rolled || !what) return;
    const n = 1 + Math.floor(Math.random() * 20);
    a.rolled = { n, verdict: rollVerdict(n), what };
    draw();
    await new Promise((r) => setTimeout(r, 1200));
    if (S.active === a) await finish(what);
}
// who is there now (미트볼 4's 🧭 장면 «with»), for 👥 단톡처럼: copies only
function present() { try { const m = globalThis.Meatball; const w = m?.ready?.() && m.has?.('scene') ? m.state('scene')?.with : null; return Array.isArray(w) ? w.slice(0, 12) : []; } catch (e) { return []; } }
// A message from the person, added to the chat the same way the send button does it.
async function pushUser(text, after) {
    const c = ctx(), E = c.event_types;
    const m = { name: c.name1, is_user: true, is_system: false, send_date: c.humanizedDateTime?.() ?? new Date().toISOString(), mes: text, extra: { mbm_said: true, mbm_after: after } };
    c.chat.push(m);
    const id = c.chat.length - 1;
    await c.eventSource.emit(E.MESSAGE_SENT, id);
    c.addOneMessage(m);
    await c.eventSource.emit(E.USER_MESSAGE_RENDERED, id);
    await c.saveChat();
}
const go = () => { try { Promise.resolve(ctx().generate('normal')).catch((e) => console.warn('[meatball-moment] generate', e)); } catch (e) { console.warn('[meatball-moment] generate', e); } };
function markDone(a, leave = false) { const m = ctx().chat[a.mesId]; if (m?.extra?.mbm) { m.extra.mbm.done = true; if (leave) m.extra.mbm.leave = true; } }

// Continue the reply the moment belongs to, with `note` telling the story what happened. When the chat does not end
// on a story reply (opened by hand right after the person's own message), it goes in the old way: as one message.
async function resume(a, note, fallback) {
    const c = ctx(), m = c.chat[lastIndex()];
    S.cool = coolAfter();
    arm();
    if (isStory(m)) {
        const x = ((m.extra ??= {}).mbm ??= { type: a.type, who: a.who, lines: [], options: [] });
        x.done = true; x.note = note; x.cut = m.mes.length;
        if (Array.isArray(a.log) && a.log.length) x.log = a.log.map((l) => ({ ...(l.me ? { me: true } : { who: l.who || a.who }), text: l.text, ...(l.kind ? { kind: l.kind } : {}), ...(l.give ? { give: l.give } : {}) }));
        S.note = note;
        const id = c.getCurrentChatId?.();
        await c.saveChat();
        if (ctx().getCurrentChatId?.() !== id) return;   // the chat was switched while saving: never continue another chat's reply
        try { Promise.resolve(c.generate('continue')).catch((e) => console.warn('[meatball-moment] continue', e)); } catch (e) { console.warn('[meatball-moment] continue', e); }
        return;
    }
    if (!fallback) return;
    await pushUser(fallback, { type: a.type, who: a.who });
    go();
}
// The moment is over: the story writes it into the same reply and carries on.
async function finish(choice = '') {
    const a = S.active;
    if (!a || S.busy) return;
    const pick = a.type === 'choice' || a.type === 'roll', said = pick ? !!choice : a.watch ? a.log.length > 0 : a.log.some((m) => m.me);
    S.active = null; markDone(a); sheet.close();
    if (!said) { pill(); arm(); return; }
    const user = meName(a, ctx().name1);
    a.warmNet = cfg().warm && !a.watch ? (a.warm ?? 0) - (a.warm0 ?? 0) : 0;
    if (!a.as && !a.watch) hud.settleAfter(a);                       // (💗 호감 · gifts are the person's own character's)
    if (a.warmNet && !a.ended && !pick) toast(`분위기: ${a.warmNet > 0 ? '좋아짐 ↑' : '나빠짐 ↓'}`);
    if (a.type === 'roll') { const r = a.rolled ?? { n: 0, verdict: 'fail' }; await resume(a, CONT.roll(choice, r.verdict), `🎲 ${r.n} · ${choice}`); return; }
    await resume(a, a.type === 'choice' ? CONT.choice(choice) : CONT.said(a, user), a.type === 'choice' ? choice : buildTranscript(a, user));
}
// «소설에 맡기기» / «그냥 진행»: the story writes the answer itself, in the same reply.
async function leave() {
    const a = S.active;
    if (!a || S.busy) return;
    if (a.log.some((m) => m.me) || (a.watch && a.log.length)) { await finish(); return; }      // something was already said: keep it
    S.active = null; markDone(a, true); sheet.close();
    if (a.byHand) { arm(); pill(); return; }
    await resume(a, CONT.leave(), '');
}
async function leaveAt(i) {
    const m = ctx().chat[i], mo = m?.extra?.mbm;
    if (!mo || mo.done || S.active) return;
    mo.done = true; mo.leave = true; sheet.pill(null);
    await resume({ type: mo.type, who: mo.who }, CONT.leave(), '');
}
// Only the part written after the moment is thrown away and written again; the reply's first part and the moment stay.
async function redo() {
    const c = ctx(), i = lastIndex(), m = c.chat[i], x = m?.extra?.mbm;
    if (!isStory(m) || !x?.note || !Number.isInteger(x.cut) || S.active) return;
    m.mes = m.mes.slice(0, x.cut);
    if (Array.isArray(m.swipes) && Number.isInteger(m.swipe_id) && m.swipes[m.swipe_id] != null) m.swipes[m.swipe_id] = m.mes;
    try { c.updateMessageBlock(i, m); } catch (e) { /* redrawn by the continue */ }
    sheet.pill(null);
    S.note = x.note; S.cool = coolAfter(); arm();
    const id = c.getCurrentChatId?.();
    await c.saveChat();
    if (ctx().getCurrentChatId?.() !== id) return;
    try { Promise.resolve(c.generate('continue')).catch(() => {}); } catch (e) { /* shown by the application */ }
}
// 💬 from a ❗ mark: the name in the card is a chip that can be changed before the first line
async function rename() {
    const a = S.active;
    if (!a || S.busy) return;
    const r = await ask('누구에게 말할까요?', '', a.who);
    if (!r || S.active !== a) return;
    a.who = r; a.cast = [r]; draw();
}
// 「선택지 받기」: one call for three things to say (only when the person asks)
async function suggest() {
    const a = S.active;
    if (!a || S.busy) return;
    S.busy = true; draw();
    const { mo, why } = await askWhole(asMe(a, buildOptionsPrompt(a, { lang: cfg().lang, rule: rulesFor(a) })));
    if (S.active !== a) return;
    S.busy = false;
    if (mo?.options?.length) { a.options = mo.options; a.lastOptions = mo.options; } else toast(why === 'cut' ? FAIL.cut : '선택지를 받지 못했어요.', 'warning');
    draw();
}
function hide() { if (S.busy) return; S.parked = S.active; S.active = null; sheet.close(); arm(); pill(); }   // (kept: 🪄 순간 열기 or the waiting line brings it back)
// ✏️ any line of the running talk can be changed or taken out (mine or theirs); nothing is sent until the next turn
function editLine(i, text) { const a = S.active, m = a?.log[i], t = String(text ?? '').trim(); if (!m || S.busy) return; if (!t) { delLine(i); return; } m.text = t; if (m.me) { if (isMixed(t)) m.kind = 'mix'; else if (m.kind === 'mix') delete m.kind; } draw(); }
function delLine(i) { const a = S.active; if (!a?.log[i] || S.busy) return; a.log.splice(i, 1); draw(); }
// 📝 0.19 the person's own directions for talks (saved with the settings): one for every talk, one per person
const rulesFor = (a) => ruleText({ all: cfg().rule, mine: cfg().rules?.[a?.who ?? ''], who: a?.who });
function setRule(scope, text) {
    const c = cfg(), t = String(text ?? '').trim().slice(0, 600), who = S.active?.who ?? '';
    if (scope === 'all') { if (t) c.rule = t; else delete c.rule; }
    else if (who) { c.rules = { ...(c.rules ?? {}) }; if (t) c.rules[who] = t; else delete c.rules[who]; }
    saveCfg(); toast(t ? '지시를 저장했어요. 다음 턴부터 따라요.' : '지시를 지웠어요.'); draw();
}
const handlers = { rule: setRule, openBook, skipBook, edit: editLine, del: delLine, say, rename, suggest, finish: () => finish(), leave, hide, give: (item) => { if (S.active && !S.busy) { S.active.giving = item || ''; draw(); } } };

// ✂ A finished reply: pick a quoted line and step in right after it. No model call until the person's first line.
function cutTargets(i) {
    const m = ctx().chat[i], raw = findQuotes(m?.mes), shown = m?.extra?.display_text, disp = shown ? findQuotes(shown) : null;
    return { m, raw, disp: disp && disp.length === raw.length ? disp : null, translated: !!shown };
}
function unmark(i) { try { const c = ctx(); c.updateMessageBlock(i, c.chat[i]); } catch (e) { /* redrawn on the next render */ } }
// Underline the quoted lines in the reply itself; -> false when they cannot be matched to the saved text (then a list is used)
function markInText(i, raw) {
    const box = document.querySelector(`#chat .mes[mesid="${i}"] .mes_text`);
    if (!box) return false;
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), nodes = [], used = new Map();
    while (walk.nextNode()) nodes.push(walk.currentNode);
    let n = 0;
    for (const node of nodes) {
        const qs = findQuotes(node.nodeValue);
        if (!qs.length) continue;
        const frag = document.createDocumentFragment();
        let at = 0;
        for (const q of qs) {
            const from = used.get(q.text) ?? 0, k = raw.findIndex((r, j) => j >= from && r.text === q.text);
            if (k < 0) continue;
            used.set(q.text, k + 1);
            frag.append(node.nodeValue.slice(at, q.start));
            const sp = document.createElement('span'); sp.className = 'mbm-pickable'; sp.textContent = node.nodeValue.slice(q.start, q.end); sp.tabIndex = 0;
            sp.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); unmark(i); cutAt(i, k); });
            frag.append(sp); at = q.end; n++;
        }
        if (!at) continue;
        frag.append(node.nodeValue.slice(at));
        node.replaceWith(frag);
    }
    if (!n) return false;
    sheet.pill({ label: '끼어들 대사를 눌러 주세요', icon: 'cut', buttons: [['취소', () => { unmark(i); pill(); }]] });
    return true;
}
function cutIn() {
    const i = lastIndex(), m = ctx().chat[i];
    if (!isStory(m) || S.active) return;
    const { raw, disp, translated } = cutTargets(i);
    if (!raw.length) { toast('이 답에서 따옴표 대사를 찾지 못했어요.'); return; }
    sheet.pill(null);
    if (!translated && markInText(i, raw)) return;
    sheet.pickList({ title: '어느 대사 다음에 끼어들까요?', items: raw.map((q, k) => disp?.[k]?.text ?? q.text), onPick: (k) => cutAt(i, k), onCancel: pill });
}
async function cutAt(i, k) {
    const c = ctx(), { m, raw, disp } = cutTargets(i), q = raw[k];
    if (!S.live || writing() || !q || S.active || i !== lastIndex()) return;   // (stopped, or a reply still being written: nothing is cut)
    const gone = m.mes.length - q.end;
    let who = String(c.name2 ?? '').trim();
    try {
        const P = c.Popup ?? globalThis.Popup;
        if (P?.show?.input) {
            const r = await P.show.input('여기서 끼어들까요?', `${gone > 0 ? `이 대사 뒤의 ${gone.toLocaleString('ko-KR')}자는 지워져요. ` : ''}이 대사를 한 사람은?`, who);
            if (r == null || r === false) { pill(); return; }
            who = String(r).trim() || who;
        }
    } catch (e) { console.warn('[meatball-moment] asking who', e); }
    if (!who) who = '누군가';
    m.mes = m.mes.slice(0, q.end);
    if (Array.isArray(m.swipes) && Number.isInteger(m.swipe_id) && m.swipes[m.swipe_id] != null) m.swipes[m.swipe_id] = m.mes;
    if (m.extra?.display_text) { const d = disp?.[k]; if (d) m.extra.display_text = m.extra.display_text.slice(0, d.end); else delete m.extra.display_text; }
    const line = cfg().lang === 'ko' && disp?.[k]?.text ? disp[k].text : q.text;      // the card shows the line as the screen shows it
    (m.extra ??= {}).mbm = { type: 'talk', who, lines: [line], said: [{ who, text: line, mood: '' }], options: [], end: false, gift: '', mood: '', you: '', done: false, cutIn: true };
    try { c.updateMessageBlock(i, m); } catch (e) { /* shown as it is */ }
    const id = c.getCurrentChatId?.();
    await c.saveChat();
    if (ctx().getCurrentChatId?.() === id) start(i);
}

// ── ❗ marks on screen: buttons in the newest reply, gone from older ones. The saved text is not touched. ──
const markRe = /\[\[!\]\]/g;
function marks(all = true) {
    hud.notes();
    const on = marking() && cfg().on, last = lastIndex(), chat = ctx().chat;
    for (const b of document.querySelectorAll('#chat .mbm-hook')) { const id = Number(b.closest('.mes')?.getAttribute('mesid')); if (!on || id !== last || S.active) b.replaceWith(document.createTextNode('')); }
    // while text changes under us (streaming, a translator) only the newest reply is looked at; on a redraw, all of them
    for (const box of document.querySelectorAll(all ? '#chat .mes .mes_text' : '#chat .mes.last_mes .mes_text')) {
        if (!box.textContent.includes(HOOK)) continue;
        const id = Number(box.closest('.mes')?.getAttribute('mesid')), live = on && id === last && isStory(chat[id]) && !S.active && !writing();   // (not on a reply still being written)
        const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), nodes = [];
        while (walk.nextNode()) if (walk.currentNode.nodeValue.includes(HOOK)) nodes.push(walk.currentNode);
        let k = box.querySelectorAll('.mbm-hook').length;
        for (const node of nodes) {
            const parts = node.nodeValue.split(markRe), frag = document.createDocumentFragment();
            parts.forEach((t, j) => {
                frag.append(j < parts.length - 1 ? t.replace(/[ \t]+$/, '') : t);
                if (j < parts.length - 1 && live) { const b = document.createElement('button'); b.type = 'button'; b.className = 'mbm-hook'; b.textContent = '❗'; b.dataset.k = String(k++); b.setAttribute('aria-label', '여기서 끼어들기'); frag.append(b); }
            });
            node.replaceWith(frag);
        }
    }
}
let markObs = null, markT = 0;
function watchMarks(on) {
    markObs?.disconnect(); markObs = null;
    const chat = document.getElementById('chat');
    if (on && chat && typeof MutationObserver !== 'undefined') {
        // another extension (a translator) may redraw the reply's text later: look again after it
        markObs = new MutationObserver(() => { clearTimeout(markT); markT = setTimeout(() => marks(false), 150); });
        markObs.observe(chat, { childList: true, subtree: true, characterData: true });
    }
    marks();
}
function onHookClick(e) {
    const b = e.target.closest?.('.mbm-hook');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (S.active || S.busy) return;
    document.querySelector('.mbm-hookpick')?.remove();
    const i = lastIndex(), k = Number(b.dataset.k), box = document.createElement('span');
    box.className = 'mbm mbm-hookpick';
    const btn = (t, f, main) => { const x = document.createElement('button'); x.type = 'button'; x.className = main ? 'mbm-btn mbm-btn-main' : 'mbm-btn'; x.textContent = t; x.addEventListener('click', (ev) => { ev.stopPropagation(); f(); }); return x; };
    const close = () => box.remove();
    box.append(btn('💬 말하기', () => { close(); hookTalk(i, k); }, true), btn('반응만', () => { box.replaceChildren(sheet.stickers(reactList(), (w) => { close(); hookReact(i, k, w); }, async () => { const w = await ask('반응', '한 낱말로 적어 주세요', ''); close(); if (w) hookReact(i, k, w); }), btn('취소', close)); }), btn('취소', close));
    b.after(box);
}
// cut the newest reply at its k-th mark (the screen's translation too); -> false when cancelled or not found
async function cutAtMark(i, k) {
    const c = ctx(), m = c.chat[i];
    if (!S.live || writing() || !isStory(m) || i !== lastIndex()) return false;
    const r = cutAtHook(m.mes, k);
    if (!r) { toast('그 자리를 찾지 못했어요.', 'warning'); return false; }
    if (!(await confirmGone(r.gone))) return false;
    m.mes = r.text || '…';
    if (Array.isArray(m.swipes) && Number.isInteger(m.swipe_id) && m.swipes[m.swipe_id] != null) m.swipes[m.swipe_id] = m.mes;
    if (m.extra?.display_text) { const d = cutAtHook(m.extra.display_text, k); if (d) m.extra.display_text = d.text; else delete m.extra.display_text; }
    (m.extra ??= {}).mbm = { type: 'talk', who: '', lines: [], said: [], options: [], end: false, gift: '', mood: '', you: '', done: false, hook: true, cut: m.mes.length };
    try { c.updateMessageBlock(i, m); } catch (e) { /* shown as it is */ }
    await c.saveChat();
    return true;
}
// who is spoken to by default: the one person Meatball 4 has in the scene, else the card's name
function hookWho() {
    try { const mb = globalThis.Meatball, w = mb?.ready?.() && mb.has('scene') ? mb.state('scene')?.with : null, me = ctx().name1, others = (w ?? []).filter((n) => n && n !== me); if (others.length === 1) return others[0]; } catch (e) { /* no Meatball */ }
    return String(ctx().name2 ?? '').trim() || '누군가';
}
async function hookTalk(i, k) {
    if (!(await cutAtMark(i, k))) return;
    const m = ctx().chat[i];
    m.extra.mbm.who = hookWho();
    start(i);
}
async function hookReact(i, k, words) {
    if (!(await cutAtMark(i, k))) return;
    const m = ctx().chat[i]; m.extra.mbm.done = true;
    await resume({ type: 'talk', who: '' }, CONT.react(words), '');
}
// ── the sticker line under the newest reply (hidden while a card is open) ──
// without 🐱 미트볼 콘팩 there are no 미트볼콘 pictures: the line keeps only «…» (one word, typed)
// 0.16: every reaction has a caption; the 미트볼콘 picture beside it only with 🐱 미트볼 콘팩 (without it: words only)
export const stickerList = () => (conpack() ? STICKERS : []);
export const reactList = () => STICKERS.map(([pic, label, words]) => ({ pic: conpack() ? pic : '', label, words }));
function onPack() { try { stickers(); } catch (e) { /* drawn with the next reply */ } }
function stickers() {
    const last = ctx().chat[lastIndex()];
    if (!cfg().react || S.active || !isStory(last) || waiting()) { sheet.react(null); return; }
    sheet.react({ list: reactList(), onPick: tapReact, onMore: async () => { const w = await ask('반응', '한 낱말로 적어 주세요', ''); if (w) tapReact(w); } });
}
function tapReact(words) {
    if (S.active || S.busy || writing() || !words) return;   // (never a second generation on top of a running one)
    S.react = REACT(words);
    sheet.react(null);
    try { Promise.resolve(ctx().generate('normal')).catch((e) => console.warn('[meatball-moment] generate', e)); } catch (e) { console.warn('[meatball-moment] generate', e); }
}

function onChat() { S.parked = null; S.gen = false; sprites.load().then(arm); hud.refresh(); S.note = ''; S.redo = -1; S.active = null; S.busy = false; S.cool = 0; S.open = -1; if (S.once) once(''); S.react = ''; sheet.close(); arm(); pill(); setTimeout(marks, 300); }
function onSwipe() { S.parked = null; if (S.active && !S.busy) { S.active = null; sheet.close(); } arm(); pill(); setTimeout(marks, 50); }

const genDone = () => { S.gen = false; setTimeout(marks, 50); setTimeout(apart, 0); };
// 0.20 the part written after a moment starts its own paragraph (only the newest reply, only when it was continued after one)
function apart() {
    try {
        const c = ctx(), i = lastIndex(), m = c.chat[i], x = m?.extra?.mbm;
        if (!isStory(m) || !x?.note || !Number.isInteger(x.cut)) return;
        const r = paraAt(m.mes, x.cut);
        if (r.mes === m.mes) return;
        m.mes = r.mes; x.cut = r.cut;
        if (Array.isArray(m.swipes) && Number.isInteger(m.swipe_id) && m.swipes[m.swipe_id] != null) m.swipes[m.swipe_id] = m.mes;
        try { c.updateMessageBlock(i, m); } catch (e) { /* drawn next time */ }
        Promise.resolve(c.saveChat()).catch(() => {});
    } catch (e) { /* left as it is */ }
}
// a reply is being written right now. The application does not always say a generation ended (one that failed before it
// began ends without a word), so the flag is believed only while its stop button shows (as 미트볼's own queue does)
function writing() {
    if (!S.gen) return false;
    if (Date.now() - (S.genAt ?? 0) < 5000) return true;
    try { const el = document.getElementById('mes_stop'); if (el && getComputedStyle(el).display !== 'none') return true; } catch (e) { return true; }
    S.gen = false; return false;
}
const L = [];
function listen(on) {
    const { eventSource, event_types: E } = ctx();
    if (on === S.listening) return;
    S.listening = on;
    if (!on) { for (const [e, f] of L.splice(0)) eventSource.removeListener(e, f); return; }
    for (const [e, f] of [[E.MESSAGE_RECEIVED, onReceived], [E.CHARACTER_MESSAGE_RENDERED, onRendered], [E.CHAT_CHANGED, onChat], [E.MESSAGE_SWIPED, onSwipe], [E.MESSAGE_DELETED, onSwipe], [E.MESSAGE_UPDATED, () => setTimeout(marks, 50)], [E.GENERATION_AFTER_COMMANDS, beforeGen], [E.GENERATION_ENDED, genDone], [E.GENERATION_STOPPED, genDone]]) { if (!e) continue; eventSource.on(e, f); L.push([e, f]); }
}

// 💬 «지난 대화»: every talk held in this chat, read again (kept with the reply it was written into; nothing is sent)
function pastTalks() {
    const c = ctx(), esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const TYPE = { talk: ['talk', '대화'], text: ['text', '문자'], call: ['call', '통화'] };
    // a line as it was: speech plain, an action slanted, a thought muted in parentheses (mine and theirs alike; text messages stay plain)
    const line = (l, x) => (l.kind === 'act' ? `<i class="mbm-act">${esc(l.text)}</i>` : l.kind === 'think' ? `<span class="mbm-think">(${esc(l.text)})</span>`
        : x.type !== 'text' && (l.kind === 'mix' || isMixed(l.text)) ? splitMixed(l.text).map((p) => (p.k === 'act' ? `<i class="mbm-act">${esc(p.t)}</i>` : p.k === 'think' ? `<span class="mbm-think">(${esc(p.t)})</span>` : esc(p.t))).join(' ') : esc(l.text));
    const rows = c.chat.map((m, i) => ({ i, x: m?.extra?.mbm })).filter((r) => Array.isArray(r.x?.log) && r.x.log.length).reverse();
    const html = rows.length ? rows.map(({ i, x }) => `<div class="mbm-past"><div class="mbm-past-h"><span class="mbm-kind">${svg((TYPE[x.type] ?? TYPE.talk)[0], 12)}${(TYPE[x.type] ?? TYPE.talk)[1]}</span>${x.who ? `<b>${esc(x.who)}</b>` : ''}<small>답 #${i}</small></div>${x.log.map((l) => `<p class="${l.me ? 'mbm-h-me' : ''}"><b>${l.me ? '나' : esc(l.who || x.who)}</b> ${l.give ? `<span class="mbm-gift">${svg('gift', 11)}${esc(l.give)}</span> ` : ''}${line(l, x)}</p>`).join('')}</div>`).join('')
        : '<p class="mbm-hint">아직 다시 볼 대화가 없어요. 이제부터 하는 대화는 여기에 모여요.</p>';
    const P = popup();
    try { P?.show?.text?.('지난 대화', `<div class="mbm mbm-pasts">${html}</div>`); } catch (e) { console.warn('[meatball-moment] past talks', e); }
}
function menu(on) {
    document.getElementById('mbm-launch')?.remove(); document.getElementById('mbm-past')?.remove(); document.getElementById('mbm-must')?.remove();
    if (!on) return;
    const box = document.getElementById('extensionsMenu');
    if (!box) return;
    box.insertAdjacentHTML('beforeend', '<div id="mbm-launch" class="list-group-item flex-container flexGap5 interactable" tabindex="0"><span>🎮</span><span>순간 열기</span></div>');
    document.getElementById('mbm-launch').addEventListener('click', () => {
        if (S.active) { draw(); return; }        // a talk is already open: show it (asking «누구와?» would orphan it)
        if (unpark()) return;
        const w = waiting();
        if (w) { start(w.i); return; }
        sheet.ask({ names: hud.names(), fallback: ctx().name2 || '', onPick: startByHand });
    });
    box.insertAdjacentHTML('beforeend', '<div id="mbm-past" class="list-group-item flex-container flexGap5 interactable" tabindex="0"><span>💬</span><span>지난 대화</span></div>');
    document.getElementById('mbm-past').addEventListener('click', pastTalks);
    const mustText = () => `꼭 말 걸게 하기: ${cfg().must ? '켜짐 ✓' : '꺼짐'}`;
    box.insertAdjacentHTML('beforeend', `<div id="mbm-must" class="list-group-item flex-container flexGap5 interactable" tabindex="0" title="켜 두면 다음 답들마다 누군가 나한테 말을 걸고 멈춰요"><span>📣</span><span>${mustText()}</span></div>`);
    document.getElementById('mbm-must').addEventListener('click', (e) => { e.stopPropagation(); cfg().must = !cfg().must; ctx().saveSettingsDebounced(); S.lastPut = null; arm(); document.querySelector('#mbm-must span:last-child').textContent = mustText(); toast(cfg().must ? '이제 다음 답들마다 누군가 말을 걸어요. 다시 누르면 꺼져요.' : '꼭 말 걸게 하기를 껐어요.'); });
}

export { pastTalks };
export function boot() { S.live = true; bridge(true); sprites.load().then(arm); hideRule(true); hookRule(marking()); document.addEventListener('click', onHookClick, true); watchMarks(marking()); sheet.mount(); listen(true); menu(true); hud.mount(cfg().hud, cfg().note); arm(); pill(); }
export function settingsChanged() { if (!S.live) return; hud.mount(cfg().hud, cfg().note); hookRule(marking()); watchMarks(marking()); arm(); pill(); }
export function shutdown() { S.live = false; S.parked = null; S.gen = false; if (document.querySelector('#chat .mbm-pickable')) unmark(lastIndex()); bridge(false); hideRule(false); hookRule(false); watchMarks(false); document.removeEventListener('click', onHookClick, true); document.querySelector('.mbm-hookpick')?.remove(); sheet.react(null); listen(false); menu(false); S.active = null; S.busy = false; S.cool = 0; if (S.lastPut) { put(RULE, ''); S.lastPut = ''; } if (S.once) once(''); sheet.unmount(); hud.mount(false); }
