// Text helpers shared by the core and the apps. Knows nothing about the host application.

// Story text only: reasoning blocks and markup are not part of what was written.
export function cleanText(s) {
    return body(s)
        .replace(/<(think|thinking|reasoning|details)\b[\s\S]*?<\/\1>/gi, '')
        .replace(/<\/?[a-z][^>]*>/gi, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

// 「답 끝에 기록 한 줄」: a short block Meatball writes at the end of a reply so that a memory extension, which reads
// the chat text, sees the date, the place, new people and promises (src/core/share.js builds the words). It is taken
// out again exactly, so the reply's own text (and its fingerprint) never changes.
export const TAIL_OPEN = '<meatball4>', TAIL_CLOSE = '</meatball4>';
const TAIL = /(?:\n\n)?<meatball4>[\s\S]*?<\/meatball4>/g;
export const hasTail = (mes) => typeof mes === 'string' && mes.includes(TAIL_OPEN);
export const body = (mes) => { const t = String(mes ?? ''); return t.includes(TAIL_OPEN) ? t.replace(TAIL, '') : t; };
export const tailOf = (mes) => (String(mes ?? '').match(/<meatball4>\n?([\s\S]*?)\n?<\/meatball4>/)?.[1] ?? '');
export const withTail = (mes, text) => (text ? `${body(mes)}\n\n${TAIL_OPEN}\n${text}\n${TAIL_CLOSE}` : body(mes));
// What the prompt builder is given: the same list with those blocks taken out of copies (the chat itself is untouched).
export function tailsOut(list) {
    if (!Array.isArray(list)) return 0;
    let n = 0;
    for (let i = 0; i < list.length; i++) if (hasTail(list[i]?.mes)) { list[i] = { ...list[i], mes: body(list[i].mes) }; n++; }
    return n;
}

function fnv(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
}
export const hash = fnv;
// A short id that stays the same for the same words (case, quotes and spacing ignored): prefix + 5 letters.
export const shortId = (prefix, s) => `${prefix}${fnv(String(s ?? '').toLowerCase().replace(/[“”"'‘’「」『』]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 5)}`;

// A reply is identified by what it says, never by its position or swipe number. Swiping back to an old
// version finds its old record; editing a reply makes it a new one; other tools may reorder the chat freely.
// (The line Meatball itself hangs on the end of a reply for a memory extension is not part of what the reply says.)
// The answer is remembered per message object for as long as its words and name stay the same (hashing a whole chat
// again for every label and every sum was the slowest thing in a long chat).
const FP = new WeakMap();
export const fingerprint = (m) => {
    if (m && typeof m === 'object') { const c = FP.get(m); if (c && c.mes === m.mes && c.name === m.name) return c.fp; }
    const t = body(m?.mes), fp = `${fnv(String(m?.name ?? ''))}.${fnv(t)}.${t.length}`;
    if (m && typeof m === 'object') FP.set(m, { mes: m.mes, name: m.name, fp });
    return fp;
};

// Messages that are part of the story. System notices and hidden messages are skipped.
// A record message Meatball placed for a memory extension (src/core/share.js): never a reply, never read, never counted.
export const isRecord = (m) => !!m?.extra?.mb4_record;
export const isReply = (m) => !!m && !m.is_user && !m.is_system && !isRecord(m) && !!body(m.mes).trim();
export const isUserTurn = (m) => !!m && !!m.is_user && !m.is_system;
// A message the person hid (eye button, /hide): SillyTavern only sets is_system on it. Its own notices
// (narrator, comment, help…) carry extra.type or the system name, so those stay out.
export const isHidden = (m) => !!m && !!m.is_system && !m.extra?.type && m.name !== 'SillyTavern System';
// A reply that is part of the story, shown or hidden: what the ledger adds up (hiding never resets a state).
export const isStory = (m) => !!m && !m.is_user && !isRecord(m) && (!m.is_system || isHidden(m)) && !!String(m.mes ?? '').trim();

const norm = (x) => String(x ?? '').toLowerCase().replace(/[“”"'‘’「」『』*_.,!?;:…]/g, '').replace(/\s+/g, ' ').trim();
// Is the quote really in the text? Exact, or any 20-letter window of it (models trim and re-space quotes).
export function quoteOk(q, text, min = 8) {
    const a = norm(q), b = norm(text);
    if (a.length < min) return false;
    if (b.includes(a)) return true;
    for (let i = 0; i + 20 <= a.length; i += 5) if (b.includes(a.slice(i, i + 20))) return true;
    return false;
}
export const nameInText = (name, text) => { const n = norm(name); return n.length > 0 && norm(text).includes(n); };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clip = (s, n) => { const t = String(s ?? '').trim(); return t.length > n ? t.slice(0, n) : t; };
export const sentences = (text) => String(text ?? '').replace(/([.!?。…])\s+/g, '$1\n').split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 3);
