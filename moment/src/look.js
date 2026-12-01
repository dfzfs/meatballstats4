// Pure: which of the Meatball mascot pictures stands in for a mood (used when a face has no picture of its own).
const MAP = { neutral: 'mascot_idle', smile: 'meatcon/heart', laugh: 'mascot_happy', embarrassed: 'meatcon/sulk', surprised: 'mascot_surprise', thinking: 'mascot_think',
    annoyed: 'meatcon/proud', angry: 'meatcon/proud', cry: 'meatcon/sad', scared: 'meatcon/blanket', love: 'meatcon/heart', aroused: 'meatcon/heart', pain: 'mascot_sad' };
const ALIAS = { joy: 'laugh', happy: 'laugh', amusement: 'laugh', embarrassment: 'embarrassed', shy: 'embarrassed', surprise: 'surprised', curiosity: 'thinking',
    annoyance: 'annoyed', anger: 'angry', sadness: 'cry', sad: 'cry', fear: 'scared' };
export const mascotFor = (mood) => { const k = String(mood ?? '').toLowerCase().trim(); return `${MAP[ALIAS[k] ?? k] ?? MAP.neutral}.webp`; };
// icon words used by the cards (files are 미트볼's img/icons/icon_<word>.png)
export const ICON_OF = { '💰': 'cash', '🎁': 'gift', '📌': 'todo', '💞': 'heart', '💗': 'heart', '✨': 'talk' };
