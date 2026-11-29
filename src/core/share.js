// 「요약 확장이랑 같이 쓰기」: handing what Meatball has recorded to a memory extension without changing it.
// Two ways, done together, because extensions differ in which one they read:
//   1. one line through the extension's own "remember this" slash command (found by its shape, never by name);
//   2. small record messages placed in the chat after the reply they belong to (a memory extension reads the chat).
// Record messages never go to the main model (index.js takes them out of the prompt) and Meatball itself skips them.
import { isRecord, isReply, fingerprint, hasTail } from './text.js';
import { dayKo } from './clock.js';

// Only what a summary should not miss: when, where, who came or went, how two people stand, promises.
const KEEP = [['date', 'Date'], ['loc', 'Place'], ['npc', 'Person'], ['gone', 'Left the story'], ['role', 'Position'], ['tie', 'Relationship'], ['promise', 'Promise'], ['done', 'Promise settled']];
export const RECORD_NAME = 'Record', RECORD_HEAD = '[Record] ';
const linesOf = (e) => [...(e?.L ?? []), ...(e?.fixed ?? [])];
const clean = (v) => String(v ?? '').replace(/^\s*!\s*/, '').replace(/\s+/g, ' ').replace(/\|/g, '/').trim();

// One reply's record line ('' when nothing important was recorded for it). The time of day rides along with a date.
export function recordText(e) {
    const L = linesOf(e), parts = [];
    for (const [k, label] of KEEP) {
        const vs = [...new Set(L.filter((l) => l[0] === k).map((l) => clean(l[1])).filter(Boolean))];
        if (!vs.length) continue;
        parts.push(`${label}: ${(k === 'date' || k === 'loc' ? vs.slice(-1) : vs.slice(0, 4)).join('; ')}`);
        if (k === 'date') { const t = clean(L.filter((l) => l[0] === 'time').at(-1)?.[1]).replace(/^[+\-][^,]*,?\s*/, ''); if (t) parts.push(`Time: ${t}`); }
    }
    // a change of place alone is not worth a message: the place rides along when something else is recorded
    if (!L.some((l) => l[0] !== 'loc' && KEEP.some(([k]) => k === l[0]) && clean(l[1]))) return '';
    return `${RECORD_HEAD}${parts.join(' | ')}`.slice(0, 400);
}

// Puts a record message after every reply that has something to record (never after the newest message: the last
// reply must stay last so it can still be rerolled). Changes `chat` in place. -> how many were added or rewritten.
export function placeRecords(chat, log, make = (text) => ({ name: RECORD_NAME, is_user: false, is_system: false, mes: text, extra: { mb4_record: true } })) {
    const byMsg = new Map(log.map((e) => [chat[e.i], e]));
    let n = 0;
    for (let i = chat.length - 2; i >= 0; i--) {
        const e = byMsg.get(chat[i]);
        if (!e || !isReply(chat[i])) continue;
        const text = recordText(e), next = chat[i + 1];
        if (isRecord(next)) { if (!text) { chat.splice(i + 1, 1); n++; } else if (next.mes !== text) { next.mes = text; n++; } continue; }
        if (text) { chat.splice(i + 1, 0, make(text)); n++; }
    }
    return n;
}
// Takes every record message out again. -> how many were removed.
export function removeRecords(chat) {
    let n = 0;
    for (let i = chat.length - 1; i >= 0; i--) if (isRecord(chat[i])) { chat.splice(i, 1); n++; }
    return n;
}
export const countRecords = (chat) => chat.filter(isRecord).length;
// What the prompt builder is given: the same list without record messages (they are for the memory extension only).
export function dropRecords(list) {
    if (!Array.isArray(list)) return 0;
    return removeRecords(list);
}

// The story calendar as one line: every reply where the in-story date changed, oldest first ('' when none is known).
export function calendarLine(log = [], { max = 40, room = 900 } = {}) {
    const pts = [];
    for (const e of log) {
        const d = clean(linesOf(e).filter((l) => l[0] === 'date').at(-1)?.[1]);
        if (d && d !== pts.at(-1)?.[1]) pts.push([e.i, d]);
    }
    if (!pts.length) return '';
    let use = pts.length > max ? [pts[0], ...pts.slice(-(max - 1))] : pts;   // a long story keeps its first date and the newest ones
    const head = 'Story calendar kept by the tracker (message number → in-story date; date events by it and count the days between from these): ';
    const body = () => use.map(([i, d]) => `#${i} ${d}`).join('; ');
    while (use.length > 2 && head.length + body().length > room) use = [use[0], ...use.slice(2)];
    return `${head}${body()}.`;
}
// The line for the "remember" command: the calendar, then the newest people, ties and promises (kept short: an
// extension may send what it was told to remember with every reply).
export function rememberLine(log = [], room = 1500) {
    const cal = calendarLine(log), rest = [];
    const newest = (k, n) => [...new Set(log.flatMap((e) => linesOf(e).filter((l) => l[0] === k).map((l) => clean(l[1]))).filter(Boolean))].slice(-n);
    const add = (label, vs) => { if (vs.length) rest.push(`${label}: ${vs.join('; ')}.`); };
    add('People', newest('npc', 8)); add('Relationships', newest('tie', 6)); add('Promises made', newest('promise', 6)); add('Promises settled', newest('done', 4));
    let out = [cal, rest.length ? `Also recorded by the tracker — ${rest.join(' ')}` : ''].filter(Boolean).join(' ');
    while (out.length > room && rest.length) { rest.pop(); out = [cal, rest.length ? `Also recorded by the tracker — ${rest.join(' ')}` : ''].filter(Boolean).join(' '); }
    return out.slice(0, room);
}

// Slash commands that take a line to remember: "<something>-remember". commands: { name: … } or a list of names.
export const rememberCommands = (commands) => (Array.isArray(commands) ? commands : Object.keys(commands ?? {})).filter((k) => /^[a-z0-9]+-remember$/i.test(k));
// A line safe to hand to a slash command (no pipes, macros or line breaks that would end or change the command).
export const forCommand = (line) => String(line ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').replace(/\{\{|\}\}/g, '').trim();

// ── 「답 끝에 기록 한 줄」: the words hung on the end of a reply (src/core/text.js withTail) ──
// First a one-line status bar, the shape memory extensions already look for in a reply ("[ 📅 date · 🕗 time · 📍 place ]"),
// then what else was recorded: people, ties, promises. Written by code from the record: no model call.
const TOD_KO = { dawn: '새벽', morning: '아침', noon: '낮', afternoon: '오후', evening: '저녁', night: '밤', midnight: '한밤중' };
const TAIL_KEEP = [['npc', '👤 인물'], ['gone', '🚪 떠남'], ['role', '🏷 자리'], ['tie', '🤝 관계'], ['promise', '📌 약속'], ['done', '✅ 지킨 약속']];
const plain = (v) => clean(v).replace(/>/g, '→').replace(/</g, '←').replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
// Could this record need a line at all? (a cheap look, before the story clock is worked out)
export const tailWorth = (e) => linesOf(e).some((l) => (l[0] === 'date' || l[0] === 'time' || TAIL_KEEP.some(([k]) => k === l[0])) && clean(l[1]));
// now / before: 🧭 scene's state after and before this reply (null when that app is off) · start: the calendar's first day
export function tailText(e, { now = null, before = null, start = '' } = {}) {
    const L = linesOf(e);
    const rest = TAIL_KEEP.map(([k, label]) => { const vs = [...new Set(L.filter((l) => l[0] === k).map((l) => plain(l[1])).filter(Boolean))].slice(0, 4); return vs.length ? `${label}: ${vs.join('; ')}` : ''; }).filter(Boolean);
    const named = plain(L.filter((l) => l[0] === 'date').at(-1)?.[1]);
    const moved = !!now && !!before && (now.day !== before.day || (now.date ?? '') !== (before.date ?? ''));
    if (!rest.length && !named && !moved) return '';   // time of day or place alone: not worth a line
    // the date the story named, when it names a day ("November 6, 1525") — a loose one ("November", "mid December") gives way
    // to the day the story clock has counted, so the memory extension is never handed a month alone
    const exact = (d) => /\d/.test(String(d ?? '').replace(/\d{3,}/g, ''));
    const counted = now ? dayKo(now, now.day, start) : '';
    const date = now ? plain((exact(now.date) ? now.date : counted || now.date) || (now.day > 1 ? `${now.day}일 차` : '')) : named;
    const tod = now?.tod ? TOD_KO[now.tod] ?? '' : '';
    const place = plain(String(now?.loc ?? L.filter((l) => l[0] === 'loc').at(-1)?.[1] ?? '').split('>').map((x) => x.trim()).filter(Boolean).slice(-2).join(' ')).slice(0, 40);
    const bar = [date ? `📅 ${date}` : '', tod ? `🕗 ${tod}` : '', place ? `📍 ${place}` : ''].filter(Boolean);
    return [bar.length ? `[ ${bar.join(' · ')} ]` : '', ...rest].filter(Boolean).join('\n').slice(0, 500);
}

// Which replies get their line now. A reply's text is changed ONCE, right after it was read, and never again — a memory
// extension that already summarised a reply must not find it changed later.
//   mode 'new': the newest few replies that were read and never decided on · 'old': decide on everything read so far
//   without writing anything (the switch was just turned on, or old replies were read in bulk) · 'all': the person
//   asked for the old replies too (before a first summary): every read reply that has no line yet
// words: Map(index -> text | '') from the engine · done: { fingerprint: 1 } kept with the chat (changed in place)
// -> { put: [{ i, text }], marked: how many were newly decided }
export function tailPlan({ chat = [], words = new Map(), done = {}, mode = 'new', recent = 8, skipLast = false }) {
    const put = [];
    let marked = 0;
    for (let i = mode === 'new' ? Math.max(0, chat.length - recent) : 0; i < chat.length; i++) {
        const m = chat[i], text = words.get(i);
        if (!isReply(m) || text == null) continue;            // not a reply, or not read yet
        if (skipLast && i === chat.length - 1) continue;      // being written right now
        const fp = fingerprint(m);
        if (hasTail(m.mes)) { if (!done[fp]) { done[fp] = 1; marked++; } continue; }   // already has its line: left as it is
        if (mode !== 'all' && done[fp]) continue;
        if (!done[fp]) { done[fp] = 1; marked++; }
        if (mode !== 'old' && text) put.push({ i, text });
    }
    return { put, marked };
}
