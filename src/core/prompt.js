// Builds the ONE classifier prompt of a turn from the active apps. No keys -> no prompt -> no call.
import { cleanText } from './text.js';
import { rosterRule, PERSON_KEYS } from './roster.js';

const BASE_RULES = [
    'Only what the text states. If unsure, leave the line out.',
    'Flashbacks, dreams, plans and wishes are not facts. In <user>, requests, questions and bracketed directions are not facts; a plain statement of what happened is.',
    'Write names exactly as the text does.',
    'A key marked (quote) ends with  | "a short exact quote from the text"  as proof; without one the line is thrown away.',
    'Use only the keys listed under [KEYS]. One change per line. No comments, no other text.',
    'Report the state at the end of the text.',
    'If [CURRENT STATE] has nothing for a key and the text makes it clear (place, who is present, time of day, clothes), record it anyway: the first reading sets the scene.',
    'If nothing changed: <mb>none</mb>',
];

// 📝 기록할 말: the reader writes the free text of its lines in this language, whatever language the story is in —
// so a Japanese story can fill a Korean status screen in the ONE reading call, with no translation call after it.
// What code reads stays as the key gives it (key names, the fixed words a key offers, ids, numbers, time forms), and a
// quote stays word for word (it is checked against the text). Names follow the text unless names are moved too.
export const OUT_LANGS = { ko: 'Korean', ja: 'Japanese', 'zh-CN': 'Simplified Chinese', 'zh-TW': 'Traditional Chinese', en: 'English', es: 'Spanish', fr: 'French', de: 'German', ru: 'Russian', vi: 'Vietnamese', th: 'Thai', id: 'Indonesian' };
export function langRules(out) {
    const L = OUT_LANGS[out?.lang];
    if (!L) return [];
    return [
        `Write every value in natural ${L}, even when [NEW TEXT] is in another language: places, moods, clothes, things, descriptions, the gist. Keep exactly as [KEYS] gives them: key names, the fixed words a key offers (like closer|back, morning, hurt, none), ids, numbers and time forms (+3h, 2d).`,
        `A quote after | stays word for word in the language of [NEW TEXT]; never translate a quote.`,
        out.names
            ? `Write names in ${L} too. Once a name is in [CURRENT STATE], copy that spelling exactly; never write the same person or place two ways.`
            : `Names of people stay exactly as [NEW TEXT] writes them (not translated).`,
    ];
}

// parts: { reg, states, envOf(appId), reply, user }  ->  prompt string ('' when there is nothing to ask)
// jobs (optional): several replies read in one call, each numbered: [{ i, reply, user }]. Every answer line then starts with #i.
// A key with `when(state, env)` (optional) is listed only while it returns true: its app has nothing to ask about otherwise.
// turn (optional, NEXT-3 technique 2/4): { text, at, read, force } — the text about to be read, the index of the reply,
// how many replies were already read in this chat, and «read again» (every key asked). A `when` that needs the text
// and does not get it must answer true (fail open): the meter and the screens call this without a turn.
export const askedKeys = (reg, states = {}, envOf = () => ({}), turn = null) => reg.keys().filter((k) => { if (typeof k.when !== 'function') return true; try { return !!k.when(states[k.app], turn ? { ...envOf(k.app), ...turn } : envOf(k.app)); } catch (e) { return true; } });
// Rules that travel with their key (technique 3): sent only in turns where that key is asked.
export function keyRules(k, env) { try { const r = typeof k.rules === 'function' ? k.rules(env) : k.rules; return (r ?? []).map(String).filter(Boolean); } catch (e) { return []; } }
export const turnText = ({ reply = '', user = '', jobs = null }) => (Array.isArray(jobs) && jobs.length ? jobs.map((j) => [j.user, j.reply].filter(Boolean).join('\n')).join('\n') : [user, reply].filter(Boolean).join('\n'));
export function buildClassifierPrompt({ reg, states = {}, envOf = () => ({}), reply = '', user = '', jobs = null, turn = null, roster = null, out = null }) {
    const keys = askedKeys(reg, states, envOf, turn);
    if (!keys.length) return '';
    const state = [], rules = [...BASE_RULES];
    const asking = new Set(keys.map((k) => k.app));
    for (const app of reg.list()) {
        if (!asking.has(app.id)) continue;
        try { for (const l of app.stateLines?.(states[app.id], envOf(app.id)) ?? []) if (l) state.push(String(l)); } catch (e) { /* an app's state line is optional */ }
        try { for (const r of (typeof app.rules === 'function' ? app.rules(envOf(app.id)) : app.rules) ?? []) rules.push(String(r)); } catch (e) { /* an app's extra rules are optional */ }
    }
    for (const k of [...keys.filter((x) => typeof x.when !== 'function'), ...keys.filter((x) => typeof x.when === 'function')]) for (const r of keyRules(k, envOf(k.app))) if (!rules.includes(r)) rules.push(r);
    // 📌 고정 명단: the reader is told once whom to track (instead of the list of known people), so nobody else costs a line
    if (Array.isArray(roster) && keys.some((k) => PERSON_KEYS.has(k.id))) { let user = ''; try { user = envOf(keys[0].app)?.user ?? ''; } catch (e) { user = ''; } rules.push(rosterRule(roster, user)); }
    const lr = langRules(out);
    if (lr.length && out.names) rules.splice(rules.indexOf(BASE_RULES[2]), 1);   // names are moved into the language: the «as the text does» line would fight it
    for (const r of lr) rules.push(r);
    const one = (u, r) => [u ? `<user>\n${cleanText(u)}\n</user>` : '', cleanText(r)].filter(Boolean).join('\n\n');
    const many = Array.isArray(jobs) && jobs.length > 1;
    const text = many ? jobs.map((j) => `«#${j.i}»\n${one(j.user, j.reply)}`).join('\n\n') : one(jobs?.[0]?.user ?? user, jobs?.[0]?.reply ?? reply);
    if (many) rules.push(`[NEW TEXT] holds ${jobs.length} replies in story order, each under its number «#n». Start every line with the number of the reply it comes from: #${jobs[0].i} key: value. Report each reply separately, in order; [CURRENT STATE] is the state before the first of them.`);
    // Order (4.11): what stays the same from reply to reply comes first — the role, the rules, the keys that are always
    // asked — and what changes every time comes last (the keys asked only now, the state, the new text). A connection
    // that remembers the start of a prompt (prompt caching) then pays for the changing tail only. The output form is
    // said once more at the very end, where a small model looks last.
    const steady = keys.filter((k) => typeof k.when !== 'function'), due = keys.filter((k) => typeof k.when === 'function');
    const line = (k) => `${k.line}${k.quote ? '   (quote)' : ''}`;
    return [
        '[ROLE]\nYou are a story clerk. From [NEW TEXT], write what changed in the current state, and what the state is still missing.',
        `[RULES]\n${rules.map((r, i) => `${i + 1}. ${r}`).join('\n')}`,
        `[KEYS] one per line\n${[...steady, ...due].map(line).join('\n')}`,
        `[CURRENT STATE]\n${state.length ? state.join('\n') : '(nothing recorded yet)'}`,
        `[NEW TEXT]\n${text}`,
        many ? `[OUTPUT] only lines of the keys under [KEYS], nothing else\n<mb>\n#${jobs[0].i} key: value\n</mb>` : '[OUTPUT] only lines of the keys under [KEYS], nothing else\n<mb>\nkey: value\n</mb>',
    ].join('\n\n');
}
