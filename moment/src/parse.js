// Pure text work: reading a <moment> block, building the prompts and the transcript. No page, no chat application.
export const TYPES = ['talk', 'text', 'choice', 'call', 'roll'];
const BLOCK = /<moment\b([^>]*)>([\s\S]*?)(?:<\/moment\s*>|$)/i;
// 0.18 a line wrapped in ONE pair of quote marks loses them; a line with several quoted parts keeps all of them
// ("A." *nods* (thinks) "B." used to lose its first and last mark only, and showed as  A." … "B.  ). A mark left
// alone at one end (no partner anywhere) is dropped.
const PAIR = { '"': '"', '“': '”', '「': '」', '『': '』', "'": "'" };
export const unq = (s) => {
    let t = String(s ?? '').trim();
    const o = t[0], c = PAIR[o];
    if (c && t.length > 1 && t.endsWith(c) && t.indexOf(c, 1) === t.length - 1 && !(o === c && t.slice(1, -1).includes(o))) return t.slice(1, -1).trim();
    if (c && t.indexOf(c, 1) < 0) t = t.slice(1).trim();
    const e = t.at(-1), op = Object.keys(PAIR).find((k) => PAIR[k] === e);
    if (op && t.length && (op === e ? t.split(e).length - 1 === 1 : !t.includes(op))) t = t.slice(0, -1).trim();
    return t;
};

const MOODWORD = /^[a-z]{3,14}$/;
// "line: NAME | what they say | mood" (several people), or just "line: what they say" (the block's `who`)
function lineOf(body, who) {
    const p = body.split('|').map((x) => x.trim());
    if (p.length >= 3) return { who: unq(p[0]) || who, text: unq(p[1]), mood: (p[2].match(/[a-z]+/i)?.[0] ?? '').toLowerCase() };
    if (p.length === 2) return MOODWORD.test(p[1].toLowerCase()) && !MOODWORD.test(p[0]) && p[0].length > 14
        ? { who, text: unq(p[0]), mood: p[1].toLowerCase() } : { who: unq(p[0]) || who, text: unq(p[1]), mood: '' };
    return { who, text: unq(body), mood: '' };
}
// -> null | { type, who, lines: [string], said: [{ who, text, mood }], options: [string], end, gift, mood, you }
export function parseMoment(text) {
    const m = BLOCK.exec(String(text ?? ''));
    if (!m) return null;
    // a value in double quotes may hold an apostrophe (who="Jo'anne"); single quotes, or a broken quote, as before
    const attr = (n) => { const r = new RegExp(`${n}\\s*=\\s*(?:["“]([^"”>]*)["”]|'([^'>]*)'|["'“”]?([^"'“”>]*))`, 'i').exec(m[1]); return (r?.[1] ?? r?.[2] ?? r?.[3] ?? '').trim(); };
    let type = attr('type').toLowerCase();
    if (!TYPES.includes(type)) type = 'talk';
    const who = attr('who');
    const out = { type, who, lines: [], said: [], options: [], end: false, gift: '', mood: '', you: '', warm: 0 };
    for (const raw of m[2].split('\n')) {
        const l = raw.trim();
        if (!l) continue;
        let x;
        if ((x = /^line\s*[:：]\s*(.+)$/i.exec(l))) out.said.push(lineOf(x[1], who));
        else if ((x = /^(?:option\s*)?(\d)\s*[:：.)]\s*(.+)$/i.exec(l))) out.options.push(unq(x[2]));
        else if (out.options.length && !/^[a-z]+\s*[:：]/i.test(l)) out.options[out.options.length - 1] += ` ${l}`;   // an option that wrapped onto a second line
        else if ((x = /^mood\s*[:：]\s*([a-z]+)/i.exec(l))) out.mood = x[1].toLowerCase();
        else if ((x = /^you\s*[:：]\s*([a-z]+)/i.exec(l))) out.you = x[1].toLowerCase();
        else if ((x = /^warm\s*[:：]\s*([+\-−]?)\s*(\d)/i.exec(l))) out.warm = +x[2] === 0 ? 0 : /[-−]/.test(x[1]) ? -1 : 1;
        else if ((x = /^end\s*[:：]\s*(\S+)/i.exec(l))) out.end = /^(y|yes|true)/i.test(x[1]);
        else if ((x = /^gift\s*[:：]\s*(.*)$/i.exec(l))) { const g = unq(x[1]); if (g && !/^(none|no|n\/a|-|없음)$/i.test(g)) out.gift = g; }
        else if (!out.options.length && out.said.length) out.said[out.said.length - 1].text += ` ${l}`;
        else if (!out.said.length) out.said.push({ who, text: unq(l), mood: '' });
    }
    out.said = out.said.filter((x) => x.text);                       // (0.16: nothing is cut off here — every line and option the model wrote is kept whole)
    for (const x of out.said) if (!x.mood) x.mood = out.mood;
    if (!out.mood && out.said.length) out.mood = out.said[out.said.length - 1].mood;
    if (!out.who && type !== 'choice' && type !== 'roll') out.who = out.said.find((x) => x.who)?.who ?? '';
    out.lines = out.said.map((x) => x.text);
    out.options = out.options.filter(Boolean);
    out.open = !/<\/moment\s*>/i.test(String(text ?? ''));           // the block was never closed: the answer may have run out (see context.wholeAnswer)
    if (!out.lines.length && !out.options.length) return null;
    return out;
}
// The people speaking in a block, in the order they first speak.
export const castOf = (mo, fallback = '') => [...new Set([...(mo?.said ?? []).map((x) => x.who), fallback].map((x) => String(x ?? '').trim()).filter(Boolean))];
export const hasMoment = (text) => /<moment\b/i.test(String(text ?? ''));
export const stripMoment = (text) => String(text ?? '').replace(/\s*<moment\b[\s\S]*?(?:<\/moment\s*>|$)/gi, '').trimEnd();   // (every block, not only the first)

// What stays in the story text once the block is taken out: the line itself, so the chat reads whole.
export function proseFor(mo) {
    if (!mo?.lines?.length) return '';
    if (mo.type === 'talk' || mo.type === 'call') return mo.lines.map((l) => `"${l}"`).join(' ');
    if (mo.type === 'text') return mo.lines.map((l) => `[${mo.who || '?'}] ${l}`).join('\n');
    return '';
}

const KIND = {
    talk: 'talk: another character speaks directly to {{user}} and waits for an answer',
    text: 'text: a text message for {{user}} arrives on their phone',
    choice: 'choice: {{user}} faces a decision that changes what happens next',
    call: 'call: {{user}}\'s phone rings and {{user}} would pick up (write the caller\'s first words)',
    roll: 'roll: {{user}} attempts something that could fail',
};
const FREQ = {
    rare: 'Use a block only at moments that matter: an emotional turn, a request, an invitation, a confrontation, a real fork. Most replies have none.',
    often: 'Use a block whenever such a point occurs.',
};
// The standing rule sent with every story reply while the extension is armed. -> '' when no kind is on
const LANG = { story: 'in the language of the story', en: 'in English, whatever language the story itself is written in', ja: 'in Japanese (日本語), whatever language the story itself is written in', ko: 'in Korean (한국어), whatever language the story itself is written in' };
const MOODS = ['neutral', 'smile', 'laugh', 'embarrassed', 'surprised', 'thinking', 'annoyed', 'angry', 'cry', 'scared'];
const moodLine = (moods) => `mood: NAME's expression right now, one word from: ${(moods?.length ? moods : MOODS).join(', ')}`;
const youLine = (moods) => `you: {{user}}'s own expression while hearing this, one word from: ${(moods?.length ? moods : MOODS).join(', ')}`;
export function buildRule({ types = TYPES, freq = 'rare', lang = 'story', moods = [] } = {}) {
    const on = TYPES.filter((t) => types.includes(t));
    if (!on.length) return '';
    if (freq === 'mark') return MARK_RULE;                            // 「표시만」: the reply is written in full, with places to step in marked
    const what = [on.some((t) => t === 'talk' || t === 'call') && 'the line NAME just said to {{user}} (talk' + (on.includes('call') ? ', call' : '') + ')', on.includes('text') && 'the message text (text)',
        on.includes('choice') && 'the decision in one sentence (choice)', on.includes('roll') && 'what {{user}} is about to attempt, in one sentence (roll)'].filter(Boolean).join(', ');
    return [
        '[Interactive moment — this overrides any instruction to write {{user}}\'s words or decisions]',
        'Write the story as usual. But when this reply reaches a point where {{user}} has to answer or decide —',
        ...on.map((t) => `- ${KIND[t]}`),
        '— write that line (or the message, or the situation) in the prose as usual, and stop the reply right after it. Do not write {{user}}\'s answer, reaction or decision. End the reply with this block and nothing after it:',
        `<moment type="${on.join('|')}" who="NAME">`,
        `line: ${what}`,
        `1: something {{user}} could say or do${on.includes('roll') ? ' (roll: a way to attempt it)' : ''}`,
        '2: the same, with a different attitude',
        '3: the same, with another attitude',
        moodLine(moods),
        youLine(moods),
        '</moment>',
        `who = the character's name exactly as the story writes it (empty for choice${on.includes('roll') ? ' and roll' : ''}). If two or more characters speak to {{user}} in a row, give each their own "line: NAME | what they say | mood" in the order they speak. Options: first person, one short, complete sentence each (never cut a sentence off), each a different attitude (warm, teasing, blunt, evasive…). Inside the block, write the line and the options ${LANG[lang] ?? LANG.story}. At most one block per reply.`,
        FREQ[freq] ?? FREQ.rare,
    ].join('\n');
}
const how = (a) => (a.type === 'text' ? 'by text message' : a.type === 'call' ? 'over the phone' : 'face to face');
const nameOf = (a, m) => m.who || a.who;
const castList = (a) => (a.cast?.length ? a.cast : [a.who]).filter(Boolean);
// my lines: said aloud (as before), done ((does)) or only thought ((thinks, unspoken))
const TAG = { act: ' (does)', think: ' (thinks, unspoken)', mix: ' (speech; *between asterisks* = what they do, (in parentheses) = unspoken thought)' };
// one line that mixes speech with *action* and (thought)
export const isMixed = (t) => /\*[^*\n]+\*|[(（][^)）\n]+[)）]/.test(String(t ?? ''));
export const lineOfLog = (a, m, me = '{{user}}') => `${m.me ? `${me}${TAG[m.kind] ?? ''}` : `${nameOf(a, m)}${a.type !== 'text' && (m.kind === 'mix' || isMixed(m.text)) ? TAG.mix : ''}`}: ${m.give ? `(hands over: ${m.give}) ` : ''}${m.text}`;
const said = (a) => a.log.map((m) => lineOfLog(a, m)).join('\n');
// how the other person's line may be written, by the kind of exchange (0.16)
export const STYLE = {
    talk: 'Besides speech, the line may carry a brief *action between asterisks* and, now and then, an (unspoken thought in parentheses) — only where it comes naturally, never in every line, and never more action than speech.',
    call: 'It is a phone call: only what can be heard. An (unspoken thought in parentheses) is allowed now and then; between asterisks only sounds heard over the line (*a sigh*, *a pause*, *noise in the background*) — nothing that would have to be seen.',
    text: 'Text messages are plain text: no asterisks, no actions, no thoughts in parentheses.',
};
const INNER = (who, many) => `A thought in parentheses is ${many ? 'the speaker' : who}'s own inner voice: {{user}} cannot hear it, and it is never an answer to {{user}}'s thoughts.`;
const thinks = (a) => a.log.some((m) => m.me && (m.kind === 'think' || (m.kind === 'mix' && /[(（]/.test(m.text))));
const kinds = (a) => a.log.some((m) => (m.me && (m.kind === 'act' || m.kind === 'think' || m.kind === 'mix')) || (!m.me && a.type !== 'text' && isMixed(m.text)));
// One turn of a live exchange: only the other person's next line and new options.
// max: 0 (or less) = no limit — the exchange ends only when the person ends it or the other person naturally does
// 0.19 📝 the person's own directions for talks: for everyone, and for this one person -> one block of lines ('' = none)
export function ruleText({ all = '', mine = '', who = '' } = {}) {
    const a = String(all ?? '').trim(), m = String(mine ?? '').trim();
    return [a ? `- In every exchange: ${a}` : '', m ? `- For how ${who || 'this person'} talks and acts (not how {{user}} talks): ${m}` : ''].filter(Boolean).join('\n');
}
function turnPrompt(a, { max = 0, lang = 'story', moods = [], warm = false, rule = '', opts = true, crowd = false, present = [] } = {}) {
    // 👥 단톡처럼 (0.20): anyone else who is there may cut in — face to face: the people in the scene; by text: a group chat
    const open = !!crowd && a.type !== 'call';
    const text = a.type === 'text', last = max > 0 && a.turn >= max - 1, cast = castList(a), many = cast.length > 1 || open;
    const others = [...new Set((present ?? []).map((x) => String(x ?? '').trim()).filter((x) => x && !cast.includes(x)))].slice(0, 8);
    const whoSays = open
        ? `whoever would speak next — ${cast.join(', ')}, or anyone else ${text ? 'in this group chat' : 'who is there'}${others.length ? ` (${text ? 'also in the chat' : 'present'}: ${others.join(', ')})` : ''} who would naturally cut in. One to three speakers this turn, each as "line: NAME | text | mood"; they may answer each other, not only {{user}}. Bring in only people the story would have there`
        : many ? 'whoever would answer (one or two of them at most), each as "line: NAME | text | mood"' : `${a.who}'s next reply to {{user}}'s last line`;
    const shape = text ? (many ? '1 to 3 short text messages per speaker, one per "line:", in texting style' : '1 to 3 short text messages, one per "line:", in texting style') : many ? '1 to 3 sentences of speech per person' : '1 to 3 sentences of speech in one "line:"';
    const lineT = many ? `line: ${cast[0]} | … | mood` : 'line: …';
    return [
        `[Pause the novel. This is a live ${open && text ? 'group chat' : 'exchange'} between {{user}} and ${cast.join(', ')}, ${how(a)}, at this point of the story.${open ? ` Others ${text ? 'in the chat' : 'who are there'} may join in freely.` : ''}]`,
        `Exchange so far:\n${said(a)}`,
        ...(String(rule ?? '').trim() ? [`{{user}}'s directions for this exchange (follow them, without mentioning them):\n${String(rule).trim()}`] : []),
        `Write ONLY ${whoSays}, in character and consistent with the story so far: ${shape}. ${STYLE[a.type] ?? STYLE.talk} No narration outside the line, nothing said or done by {{user}}.`,
        ...(text ? [] : [INNER(a.who, many)]),
        ...(thinks(a) ? [`${many ? cast.join(' and ') : a.who} cannot hear {{user}}'s thoughts; ${many ? 'they' : a.who} may notice only what would show on {{user}}'s face or body.`] : []),
        opts ? `Then offer three new things {{user}} could answer: first person, one short, complete sentence each (never cut a sentence off), each a different attitude. Write the reply and the options ${LANG[lang] ?? LANG.story}.` : `Write the reply ${LANG[lang] ?? LANG.story}. Offer no options for {{user}}.`,
        last ? 'This is the last turn: let the reply close the exchange naturally and write "end: yes".' : 'If the exchange has reached a natural end (a goodbye, someone leaves, the matter is settled), write "end: yes"; otherwise "end: no".',
        `If ${many ? 'one of them' : a.who} hands over an object or sends money in this reply, add "gift: <what>"; otherwise leave that line out.`,
        ...(warm ? [`Also judge how {{user}}'s last line landed with ${many ? 'them' : a.who}: "warm: +1" (it pleased or touched them), "warm: 0" (no change) or "warm: -1" (it put them off).`] : []),
        `Output exactly this and nothing else:\n<moment type="${a.type}" who="${a.who}">\n${lineT}\n${opts ? '1: …\n2: …\n3: …\n' : ''}${many ? '' : `${moodLine(moods).replace('NAME', a.who)}\n`}${youLine(moods)}\n${warm ? 'warm: 0\n' : ''}end: no\n</moment>`,
    ].join('\n\n');
}
// 0.21 🎭 인물끼리: the person may speak as one of the story's characters (a.as) — every «{{user}}» in what is sent for
// the exchange then names that character — or only watch (a.watch): the characters talk among themselves.
export const asMe = (a, text) => (a?.as ? String(text).replaceAll('{{user}}', a.as) : String(text));
export const meName = (a, user) => a?.as || user;
export function buildTurnPrompt(a, o = {}) {
    if (a?.watch) return watchPrompt(a, o);
    return asMe(a, turnPrompt(a, o)) + (a?.as ? `\n\n(Here the person is playing ${a.as}: never write ${a.as}'s lines.)` : '');
}
// 👀 관전: nobody waits for the person; each call writes the next stretch of the characters' own exchange
function watchPrompt(a, { lang = 'story', rule = '', crowd = false, present = [] } = {}) {
    const cast = castList(a), text = a.type === 'text';
    const others = [...new Set((present ?? []).map((x) => String(x ?? '').trim()).filter((x) => x && !cast.includes(x)))].slice(0, 8);
    return [
        `[Pause the novel. This is a live ${text ? 'group chat' : 'exchange'} between ${cast.join(', ')}, ${how(a)}, at this point of the story. {{user}} is not taking part; {{user}} only watches${text ? ' the chat' : ' from outside the scene'}, and nobody speaks to {{user}}.]`,
        `Exchange so far:\n${a.log.length ? said(a) : '(it is about to begin)'}`,
        ...(String(rule ?? '').trim() ? [`Directions for this exchange (follow them, without mentioning them):\n${String(rule).trim()}`] : []),
        `Write ONLY the next 2 to 5 lines of it, in character and consistent with the story so far, each as "line: NAME | text | mood", the speakers taking turns as they naturally would${crowd ? `; anyone else ${text ? 'in the chat' : 'who is there'}${others.length ? ` (${others.join(', ')})` : ''} may cut in` : ''}. ${STYLE[a.type] ?? STYLE.talk} No narration outside the lines, nothing said or done by {{user}}.`,
        ...(text ? [] : ['A thought in parentheses is the speaker\'s own inner voice: the others cannot hear it.']),
        `Write the lines ${LANG[lang] ?? LANG.story}.`,
        'If the exchange has reached a natural end (a goodbye, someone leaves, the matter is settled), write "end: yes"; otherwise "end: no".',
        `Output exactly this and nothing else:\n<moment type="${a.type}" who="${a.who}">\nline: ${cast[0]} | … | mood\nline: ${cast[1] ?? cast[0]} | … | mood\nend: no\n</moment>`,
    ].join('\n\n');
}
// Starting an exchange by hand: {{user}} spoke (or texted) first.
export const buildOpenNote = (a) => `${a.type === 'text' ? `{{user}} sends ${a.who} a text message.` : `{{user}} turns to ${a.who} and speaks.`}`;

// «말 *행동* (속마음)» -> [{ k: 'say' | 'act' | 'think', t }] in the order written (mine and theirs alike)
export function splitMixed(text) {
    const out = [];
    for (const part of String(text ?? '').split(/(\*[^*\n]+\*|[(（][^)）\n]+[)）])/)) {
        const t = part.trim();
        if (!t) continue;
        if (/^\*/.test(t)) out.push({ k: 'act', t: t.slice(1, -1).trim() });
        else if (/^[(（]/.test(t)) out.push({ k: 'think', t: t.slice(1, -1).trim() });
        else out.push({ k: 'say', t });
    }
    return out.filter((x) => x.t);
}
// for the chat: speech in quotes, an action between asterisks, a thought in parentheses — so nothing thought reads as said
const mixedOut = (text) => (isMixed(text) ? splitMixed(text).map((x) => (x.k === 'act' ? `*${x.t}*` : x.k === 'think' ? `(${x.t})` : `"${x.t}"`)).join(' ') : `"${text}"`);
// The whole exchange as one message for the chat (the first line is already in the story text when the story opened it).
export function buildTranscript(a, user) {
    const head = `[${a.type === 'text' ? '문자' : a.type === 'call' ? '통화' : '대화'} · ${castList(a).join(', ')}]`;
    const body = a.log.slice(a.skip ?? 0).map((m) => `${m.me ? user : nameOf(a, m)}: ${m.give ? `(🎁 ${m.give}) ` : ''}${m.me && m.kind === 'act' ? `*${m.text}*` : m.me && m.kind === 'think' ? `(${m.text})` : a.type === 'text' ? m.text : mixedOut(m.text)}`);
    if (a.gift) body.push(`(${a.who} → ${user}: ${a.gift})`);
    return [head, ...body].join('\n');
}
// 0.20 what the story wrote after a moment always opens a new paragraph: a continue is glued straight onto the text
// (the asked line and the answer to it read as one person's paragraph otherwise). -> { mes, cut } (the same when nothing follows)
export function paraAt(mes, cut) {
    const s = String(mes ?? ''), at = Number.isInteger(cut) ? Math.max(0, Math.min(cut, s.length)) : -1;
    if (at <= 0) return { mes: s, cut };
    const head = s.slice(0, at).trimEnd(), tail = s.slice(at).replace(/^[ \t]*\n?[ \t]*\n?\s*/, '').trimStart();
    if (!tail || !head) return { mes: s, cut };
    return { mes: `${head}\n\n${tail}`, cut: head.length };
}
// A die for «roll»: 11 and up works, 8 to 10 barely, 7 and under fails.
export const rollVerdict = (n) => (n >= 11 ? 'success' : n >= 8 ? 'close' : 'fail');
const OUTCOME = { success: 'succeeds', close: 'barely works, at a cost', fail: 'fails' };
// The moment is over: the SAME reply is continued. The exchange is handed over here and the story writes it in as prose,
// so nothing is added to the chat as a separate message.
const NOBLOCK = 'Do not end this continuation with a moment block.';
const HEAD = '[Continue the same reply from exactly where its text stops, starting on a new paragraph.]';
function saidCont(a, user) {
    const gave = a.log.filter((m) => m.me && m.give).map((m) => `({{user}} gave ${a.who}: ${m.give})`);
    const first = a.skip ? a.log[a.skip - 1]?.text : '';
    return [
        HEAD,
        `Right at that point, this exchange took place between {{user}} and ${castList(a).join(', ')}, ${how(a)}:`,
        a.log.map((m) => lineOfLog(a, m, user)).join('\n') + (a.gift ? `\n(${a.who} gave ${user}: ${a.gift})` : '') + (gave.length ? `\n${gave.join('\n')}` : ''),
        `First write this exchange into the novel as prose, in the novel's own language and voice: every line in order, faithful in meaning and tone (translate where needed), with only light beats between the lines.${first ? ` The lines up to "${first}" are already in the text; do not repeat them.` : ''} Do not add lines that were not said and do not change what was agreed. Then carry the story on from there as usual.`,
        ...(kinds(a) ? ['In the lines above, text *between asterisks* is something done and text (in parentheses) is an unspoken thought of the one whose line it is. Render actions as narration and thoughts as that person\'s inner voice — never as speech, and nobody hears or answers another\'s thoughts.'] : []),
        'Start a new paragraph (a blank line) every time the speaker changes: a line of {{user}} never shares a paragraph with another person\'s line.',
        ...(a.warmNet ? [`Over this exchange ${castList(a).join(' and ')} ${a.warmNet > 0 ? 'warmed to' : 'cooled toward'} {{user}}; let that show in what follows, without stating it outright.`] : []),
        NOBLOCK,
    ].join('\n');
}
function watchCont(a) {
    return [
        HEAD,
        `Right at that point, this exchange took place between ${castList(a).join(', ')}, ${how(a)}; {{user}} was not part of it:`,
        a.log.map((m) => lineOfLog(a, m)).join('\n'),
        'First write this exchange into the novel as prose, in the novel\'s own language and voice: every line in order, faithful in meaning and tone (translate where needed), with only light beats between the lines. Do not add lines that were not said. Then carry the story on from there as usual.',
        'Start a new paragraph (a blank line) every time the speaker changes.',
        NOBLOCK,
    ].join('\n');
}
export const CONT = {
    said: (a, user) => (a?.watch ? watchCont(a) : asMe(a, saidCont(a, user))),
    choice: (what) => `${HEAD}\n{{user}} decides: "${what}"\nWrite {{user}} doing exactly that, in the novel's own language and voice, then carry the story on as usual. ${NOBLOCK}`,
    roll: (what, verdict) => `${HEAD}\n{{user}} tries: "${what}"\nThe attempt ${OUTCOME[verdict] ?? OUTCOME.fail}. Write that outcome; do not reverse it. Use the novel's own language and voice, then carry the story on as usual. ${NOBLOCK}`,
    leave: () => `${HEAD}\nWrite {{user}}'s own answer or decision yourself, in the novel's usual voice, and carry the story on. ${NOBLOCK}`,
};
// Quoted lines in a reply: "…", “…”, 「…」, 『…』 -> [{ start, end, text }] (end is just past the closing mark; text without marks)
export function findQuotes(text) {
    const s = String(text ?? ''), out = [], re = /"([^"\n]{2,400}?)"|“([^”\n]{2,400}?)”|「([^」\n]{2,400}?)」|『([^』\n]{2,400}?)』/g;
    let m;
    while ((m = re.exec(s))) { const t = (m[1] ?? m[2] ?? m[3] ?? m[4]).trim(); if (t) out.push({ start: m.index, end: m.index + m[0].length, text: t }); }
    return out;
}
export const AFTER = {
    talk: (who) => `The exchange in the last message between {{user}} and ${who} already happened, word for word. Do not repeat, rewrite or summarise its lines. Continue the novel from the moment right after its last line.`,
    text: (who) => `The text messages in the last message between {{user}} and ${who} were already sent and read, word for word. Do not repeat or rewrite them. Continue the novel from right after the last one.`,
    choice: () => 'The last message is the decision {{user}} just made. Write {{user}} carrying it out in the novel\'s usual voice and continue from there.',
    leave: () => 'For this reply only: write {{user}}\'s own answer or decision yourself, in the novel\'s usual voice, and carry the scene on. Do not end this reply with a moment block.',
};
AFTER.call = AFTER.talk; AFTER.roll = AFTER.choice;

// ── ❗ places to step in (「표시만」): the reply is written in full; the person may step in at a mark, or just read on ──
export const HOOK = '[[!]]';
export const MARK_RULE = [
    '[Interjection points — do not stop for them]',
    'Write the reply in full, as usual, including {{user}}\'s part.',
    `While writing: when another character directly asks {{user}} something, invites {{user}}, hands {{user}} something, or leaves {{user}} a real choice, put the token ${HOOK} at the very end of that paragraph.`,
    'At most 3 per reply, only where a different answer from {{user}} would change what follows, never on the last paragraph. The token is not part of the story: never mention it, and write on as if it were not there.',
].join('\n');
const HOOK_RE = /[ \t]*\[\[!\]\]/g;
export const stripHooks = (text) => String(text ?? '').replace(HOOK_RE, '');
export const countHooks = (text) => (String(text ?? '').match(HOOK_RE) ?? []).length;
// Cut a text right where its k-th mark (0-based) is, dropping that mark and every earlier one.
// -> null when there is no k-th mark | { text, gone } (gone = characters thrown away after the mark)
export function cutAtHook(text, k) {
    const s = String(text ?? ''), re = new RegExp(HOOK_RE.source, 'g');
    let m, n = -1;
    while ((m = re.exec(s))) if (++n === k) return { text: stripHooks(s.slice(0, m.index)).trimEnd(), gone: s.length - (m.index + m[0].length) };
    return null;
}

// ── reaction stickers: one tap, no typing, no extra call (the reaction is the next reply's opening) ──
// [picture (img/meatcon), caption, what it means to the story]. The caption is always shown; the picture only with 🐱 미트볼 콘팩.
export const STICKERS = [['heart', '하트', 'pleased, warm'], ['roll', '웃음', 'laughing, delighted'], ['gasp', '놀람', 'startled'], ['sulk', '삐짐', 'sulky, pouting'], ['sad', '서운', 'hurt, quiet'], ['pray', '기도', 'pleading, hopeful'], ['proud', '흥', 'unimpressed, a little cold'], ['tongue', '장난', 'playful, teasing']];
const reactBody = (words, open) => `{{user}}'s reaction to what just happened: ${String(words).trim()}. It is shown, not explained.\n${open} {{user}} reacting that way in the novel's own voice — a look, a gesture, at most one short line — and let the others notice or miss it as they would. Then carry the story on. Keep the reaction brief.`;
export const REACT = (words) => reactBody(words, 'Open the next reply with');
CONT.react = (words) => `${HEAD}\n${reactBody(words, 'Continue with')} ${NOBLOCK}`;
// 「선택지 받기」 before the person's first line: only three things to say, nothing else.
export const buildOptionsPrompt = (a, { lang = 'story', rule = '' } = {}) => [
    `[Pause the novel. {{user}} is about to speak to ${a.who}, face to face, at this point of the story.]`,
    ...(String(rule ?? '').trim() ? [`{{user}}'s directions for this exchange (follow them):\n${String(rule).trim()}`] : []),
    `Offer three things {{user}} could say now: first person, one short, complete sentence each (never cut a sentence off), each a different attitude. Write them ${LANG[lang] ?? LANG.story}.`,
    `Output exactly this and nothing else:\n<moment type="talk" who="${a.who}">\n1: …\n2: …\n3: …\n</moment>`,
].join('\n\n');

// 📣 «꼭 말 걸게 하기»: while it is on, every reply has to bring someone to {{user}} and stop there
export const MUST = [
    '[Required in this reply — this overrides any instruction about reply length or about continuing the scene on your own]',
    'Within the first few paragraphs, another character must turn to {{user}} and speak to them directly (a question, an invitation, an offer or a demand that fits the scene).',
    'Stop the reply right there and end it with the <moment type="talk" who="NAME"> block exactly as described above, with nothing after it.',
    'Do not write {{user}}\'s answer, reaction or decision, and do not move the scene past that line. A reply that does not end with this block is wrong.',
].join('\n');
