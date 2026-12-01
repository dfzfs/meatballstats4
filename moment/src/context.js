// What a small moment call (a turn, three options) is told about the story when it goes out through a connection
// profile — that road carries no chat and no preset, so everything is handed over here. Pure text work: no page.
//   1. 📘 설정집 of 미트볼 4 when there is one (whole, never cut) + the persona — the card and lorebook are then left out
//      (the book was built from them; sending both would say everything twice)
//   2. else the card's own fields (description · personality · scenario), the persona, and the lorebook entries the
//      recent chat brings in
//   3. the newest replies, WHOLE: older ones are dropped first when the total gets too long; nothing is cut mid-word.
export const CHAT_BUDGET = 40000;
// hidden blocks other tools keep in the text never go out: Meatball 4's record line, our own block and marks, comments
export const cleanMes = (text) => String(text ?? '')
    .replace(/\s*<meatball4>[\s\S]*?(?:<\/meatball4>|$)/g, '')
    .replace(/\s*<moment\b[\s\S]*?(?:<\/moment\s*>|$)/gi, '')
    .replace(/[ \t]*\[\[!\]\]/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\n{3,}/g, '\n\n').trim();
// a text longer than `max`: its last paragraphs that fit (cut between paragraphs; one giant paragraph: between sentences,
// else between words — never inside a word). -> the kept tail, with «…» in front when something was left out
export function tailWhole(text, max) {
    const t = String(text ?? '').trim();
    if (t.length <= max) return t;
    const from = t.length - max, rest = t.slice(from);
    let at = rest.search(/\n\s*\n/);                                       // the next paragraph break
    if (at < 0 || at > max * 0.6) { const s = /[.!?。…」』”"]\s+/.exec(rest); at = s && s.index < max * 0.6 ? s.index + s[0].length - 1 : rest.search(/\s/); }
    if (at < 0) return `…${rest}`;                                         // (one endless word: nothing to do)
    return `… ${rest.slice(at).trim()}`;
}
// msgs: [{ who, text }] oldest first -> the newest ones that fit `budget` characters, each whole
export function pickMessages(msgs, budget = CHAT_BUDGET) {
    const out = [];
    let left = budget;
    for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i], t = cleanMes(m.text);
        if (!t) continue;
        if (t.length <= left) { out.unshift({ who: m.who, text: t }); left -= t.length; continue; }
        if (!out.length) out.unshift({ who: m.who, text: tailWhole(t, budget) });   // the newest alone is longer than everything allowed
        break;
    }
    return out;
}
const sec = (title, body) => { const t = String(body ?? '').trim(); return t ? `[${title}]\n${t}` : ''; };
// card: { description, personality, scenario } · -> the system message
export function buildContext({ book = '', card = {}, persona = '', world = '', user = 'User', messages = [], budget = CHAT_BUDGET } = {}) {
    const b = String(book ?? '').trim();
    const who = sec(`${user} (the user character)`, persona);
    const parts = b
        ? [sec('설정집 — the setting book of this story: characters, world, rules. Follow it.', b), who]
        : [sec('Character', card.description), sec('Personality', card.personality), sec('Scenario', card.scenario), who, sec('World and lore (entries that apply now)', world)];
    const last = pickMessages(messages, budget).map((m) => `${m.who}: ${m.text}`).join('\n\n');
    return ['You continue a small moment inside an ongoing story. Stay true to the characters and to what has happened.', ...parts.filter(Boolean), sec('The story so far — latest part', last)].filter(Boolean).join('\n\n');
}
// the card's fields from whatever the application offers: its helper first, then the character object itself (v2 cards keep them under data)
export function cardFields(fields = {}, ch = null) {
    const pick = (k) => String(fields?.[k] ?? '').trim() || String(ch?.[k] ?? '').trim() || String(ch?.data?.[k] ?? '').trim();
    return { description: pick('description'), personality: pick('personality'), scenario: pick('scenario') };
}
// ── is the answer whole? ──
const ENDS = /[.!?…~。！？♡♥)）"”'’」』\]>*ㅋㅎㅠㅜ^;:]$/;
// a line that stops mid-sentence: no closing mark at all, or a dangling Korean particle / connective («…너도 같이», «그리고»)
export const looksCut = (line) => { const t = String(line ?? '').trim(); return !!t && !ENDS.test(t); };
// raw: the model's answer · mo: parseMoment(raw) -> { ok, mo, why }
//   closed block -> ok as it is.   unclosed (the answer ran out): the last thing written is suspect —
//   a last option that looks cut is dropped (the rest is whole); a spoken line that looks cut, or no line at all -> not ok (ask again)
export function wholeAnswer(raw, mo) {
    const closed = /<\/moment\s*>/i.test(String(raw ?? ''));
    if (!mo) return { ok: false, mo: null, why: /<moment\b/i.test(String(raw ?? '')) ? 'cut' : 'none' };
    if (closed) return { ok: true, mo, why: '' };
    const lastLine = String(raw).trim().split('\n').map((x) => x.trim()).filter(Boolean).at(-1) ?? '';
    const isOpt = /^(?:option\s*)?\d\s*[:：.)]/i.test(lastLine), isTag = /^(mood|you|warm|end|gift)\s*[:：]/i.test(lastLine);
    if (isTag) return { ok: true, mo, why: '' };                           // the lines and options were finished; only the closing tag is missing
    if (isOpt) {
        if (!looksCut(lastLine)) return { ok: true, mo, why: '' };
        const options = mo.options.slice(0, -1);
        return mo.said?.length || options.length ? { ok: true, mo: { ...mo, options }, why: 'dropped-option' } : { ok: false, mo: null, why: 'cut' };
    }
    return looksCut(lastLine) ? { ok: false, mo: null, why: 'cut' } : { ok: true, mo, why: '' };
}
export const BUDGET = 8192, BUDGET_RETRY = 16384;
