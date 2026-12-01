// 🎒 가방 (4.24): what the user's character carries, as its own app. Until 4.23 the wallet counted money AND things;
// now 💰 지갑 is money only and this app owns the 「got · lost」 lines (old records fold here by themselves: a line
// belongs to whichever app asks for its key). Its screen is the inventory grid of src/ui/bag.js. No model call of its own.
import { clip } from '../core/text.js';
import { esc } from '../ui/kit.js';
import * as BAG from '../ui/bag.js';

// "brass key ×2 | from Mara" -> { name, n, from }
export function itemOf(v) {
    const [head, rest] = String(v).split('|').map((x) => x.trim());
    // a Latin «x» counts only after a space («key x2»), so «Box 2» or «Xbox 360» stay names; «×» may sit right on the name
    const m = head.match(/^(.*?)(?:\s+x\s*(\d+)|\s*×\s*(\d+)|\s*\((\d+)\))\s*$/i);
    const from = (rest ?? '').match(/^(?:from|by|gift from)\s+(.+)$/i)?.[1] ?? '';
    return { name: clip(m ? m[1] : head, 60), n: Math.max(1, Math.min(999, +(m?.[2] ?? m?.[3] ?? m?.[4] ?? 1))), from: clip(from, 40), counted: !!m };
}
// The groups (second generation): gifts and keepsakes · food · clothes · the rest. Words only.
const FOOD = /bread|cake|apple|meat|fish|soup|tea|coffee|wine|ale|beer|milk|cheese|egg|rice|candy|snack|lunch|meal|food|빵|떡|사과|고기|생선|국|차|커피|술|맥주|우유|치즈|달걀|계란|밥|사탕|과자|도시락|음식/i;
const WEAR = /coat|cloak|dress|shirt|scarf|hat|boots|shoes|ring|necklace|earring|gloves|jacket|belt|ribbon|코트|망토|드레스|셔츠|목도리|모자|부츠|신발|반지|목걸이|귀걸이|장갑|재킷|허리띠|리본|옷/i;
export const kindOf = (it) => (it.from ? 'gift' : FOOD.test(it.name) ? 'food' : WEAR.test(it.name) ? 'wear' : 'etc');
// Which thing is meant: the same name first; else a name that holds it as whole words ("ring" is not in "earring"),
// the closest in length. Names without spaces between words (Korean) match as a part.
export function findItem(items, name) {
    const t = String(name).toLowerCase().trim(), low = items.map((x) => x.toLowerCase());
    const exact = low.indexOf(t);
    if (exact >= 0 || !t) return exact;
    const latin = (s) => /^[\x00-\x7f]+$/.test(s);
    const inside = (a, b) => (latin(a) && latin(b) ? new RegExp(`(^|[^a-z0-9])${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(a) : a.includes(b));
    let best = -1;
    low.forEach((x, i) => { if ((inside(x, t) || inside(t, x)) && (best < 0 || Math.abs(x.length - t.length) < Math.abs(low[best].length - t.length))) best = i; });
    return best;
}
const label = (S, x) => `${x}${(S.qty?.[x.toLowerCase()] ?? 1) > 1 ? ` ×${S.qty[x.toLowerCase()]}` : ''}`;
export const listOf = (S, n = 15) => (S?.items ?? []).slice(-n).map((x) => label(S, x)).join(', ');

export default {
    api: 1,
    id: 'bag',
    name: '가방',
    icon: '🎒',
    color: '#c08552',
    cost: 'low',
    desc: '가진 물건을 코드가 세어서, 잃은 물건이 다시 나오거나 없는 물건을 꺼내 쓰지 않게 해요.',
    keys: [
        { id: 'got', line: 'got: thing kept (×2 for several; | from Name if given)' },
        { id: 'lost', line: 'lost: thing used up, given, sold, broken or taken' },
    ],
    rules: (env) => [`got and lost are only about ${env.user || 'the user character'}'s own belongings, not money.`],
    // a list of names (other apps read it so); counts and givers sit beside it
    start: (env) => ({ items: [...(env.store.startItems ?? env.peekStore?.('wallet')?.startItems ?? [])], qty: {}, gift: {} }),
    check: ({ v }) => String(v).length <= 80,
    reduce(S, { k, v }) {
        if (k === 'got') {
            const it = itemOf(v), key = it.name.toLowerCase(), have = S.items.find((x) => x.toLowerCase() === key);
            // the same thing named again is the same thing (a reader often repeats it); only an explicit count adds more
            if (have) { if (it.counted) S.qty[have.toLowerCase()] = (S.qty[have.toLowerCase()] ?? 1) + it.n; }
            else { S.items.push(it.name); if (it.n > 1) S.qty[key] = it.n; }
            if (it.from) S.gift[key] = it.from;
            if (S.items.length > 60) { const gone = String(S.items.shift()).toLowerCase(); delete S.qty[gone]; delete S.gift[gone]; }   // (its count goes with it)
        } else if (k === 'lost') {
            const it = itemOf(v), at = findItem(S.items, it.name);
            if (at < 0) return;
            const key = S.items[at].toLowerCase(), left = (S.qty[key] ?? 1) - it.n;
            if (left > 0) S.qty[key] = left; else { S.items.splice(at, 1); delete S.qty[key]; delete S.gift[key]; }
        }
    },
    stateLines: (S) => [`belongings: ${S.items.length ? listOf(S, 60) : '(none recorded)'}`],
    note(S, env) {
        const who = env.user || 'The user character';
        return { state: S.items.length ? [`${who} carries: ${listOf(S)}. Nothing else is carried.`] : [], now: [] };
    },
    hud: (S) => (S.items.length ? [`🎒 ${S.items.length}`] : []),
    chip: ({ k, v }) => (k === 'got' ? `🎒 +${itemOf(v).name}` : `🎒 −${itemOf(v).name}`),
    widget: (S) => (S.items.length ? `<small>${esc(listOf(S, 6))}</small>` : '<small>비어 있어요</small>'),
    // the inventory grid, the same screen as the panel's 가방 window
    render(el, api) {
        BAG.draw(el, { hasChat: true, on: true, state: () => api.state(), fix: (k, v) => api.fix(k, v), toast: (t) => api.toast(t), redraw: () => api.redraw() });
    },
};
