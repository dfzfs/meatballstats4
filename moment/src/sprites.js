// Expression pictures. Reads the chat application's own sprite folder for the card on screen (nothing new to set up):
//   joy.png                 -> the card's character, mood «joy»
//   Mira_smile2.webp        -> the person «Mira», mood «smile» (several people and numbered variants in one folder)
// Loaded once per card, on request. No folder, no pictures: everything here answers «none».
const ctx = () => globalThis.SillyTavern.getContext();
const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s._-]+/g, '');
const cache = new Map();   // card -> { people: { key: { mood: [path] } }, plain: { mood: [path] } }
const GROUPS = [['smile', 'joy', 'happy', 'amusement', 'laugh'], ['laugh', 'joy', 'amusement', 'excitement', 'smile'], ['cry', 'sadness', 'grief', 'sad'], ['embarrassed', 'embarrassment', 'shy', 'nervousness'],
    ['angry', 'anger', 'annoyed', 'annoyance'], ['annoyed', 'annoyance', 'disapproval', 'angry'], ['scared', 'fear', 'nervousness'], ['surprised', 'surprise'], ['thinking', 'curiosity', 'confusion'], ['love', 'aroused', 'desire', 'caring'], ['pain', 'cry', 'sadness']];

export const cardName = () => { const c = ctx(), ch = c.characters?.[c.characterId]; return c.groupId || !ch ? '' : String(ch.name ?? '').trim(); };
export async function load(card = cardName()) {
    if (!card || cache.has(card)) return cache.get(card) ?? null;
    const set = { people: {}, plain: {} };
    cache.set(card, set);
    try {
        const r = await fetch(`/api/sprites/get?name=${encodeURIComponent(card)}`, { headers: ctx().getRequestHeaders() });
        for (const s of (r.ok ? await r.json() : []) ?? []) {
            const m = /^(?:(.+?)[_ -])?([a-z]+?)[_ -]?(\d*)$/i.exec(String(s?.label ?? ''));
            if (!m || !s.path) continue;
            const mood = m[2].toLowerCase(), box = m[1] ? (set.people[norm(m[1])] ??= {}) : set.plain;
            (box[mood] ??= []).push(s.path);
        }
    } catch (e) { /* no pictures */ }
    return set;
}
function boxFor(card, who, strict = false) {
    const set = cache.get(card);
    if (!set) return null;
    const n = norm(who), keys = Object.keys(set.people);
    const k = keys.find((x) => x === n) ?? (n.length >= 2 ? keys.find((x) => x.includes(n) || n.includes(x)) : null);
    if (k) return set.people[k];
    // pictures without a name belong to the card's own character (with several people speaking: only to that exact name)
    if (strict) return Object.keys(set.plain).length && n && (norm(card).includes(n) || n.includes(norm(card))) && who !== ctx().name1 ? set.plain : null;
    return Object.keys(set.plain).length && (!n || norm(card).includes(n) || n.includes(norm(card)) || !keys.length) && who !== ctx().name1 ? set.plain : null;
}
// -> '' | path of a picture for this person in this mood (the nearest mood there is; `seed` picks among variants)
export function pick(who, mood = 'neutral', seed = 0, card = cardName(), strict = false) {
    const box = boxFor(card ?? cardName(), who, strict);
    if (!box) return '';
    const m = String(mood || 'neutral').toLowerCase();
    const list = box[m] ?? GROUPS.filter((g) => g[0] === m || g.includes(m)).flatMap((g) => g).map((x) => box[x]).find(Boolean) ?? box.neutral ?? Object.values(box)[0];
    return list?.length ? list[Math.abs(seed) % list.length] : '';
}
// The moods there are pictures for (this person, or everybody in the folder): what the story may choose from.
export function moods(who = '', card = cardName()) {
    const set = cache.get(card);
    if (!set) return [];
    const box = who ? boxFor(card, who) : null;
    const all = box ? Object.keys(box) : [...new Set([...Object.values(set.people).flatMap((b) => Object.keys(b)), ...Object.keys(set.plain)])];
    return all.sort().slice(0, 24);
}
