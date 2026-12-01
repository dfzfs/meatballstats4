// One icon language in every window (4.22): the old app screens were written with emoji in their buttons, headings and
// tabs. After a screen is drawn, a leading emoji there is swapped for the line icon of the same meaning (Lucide, the
// panel's own set). Only where it is chrome — never inside story text, a person's chosen face, or an input.
// An emoji with no drawing here simply stays. Switched off with 설정 › 아이콘 › 이모지.
import { li, has } from './lico.js';

export const EMOJI_LI = {
    '✏️': 'pencil', '✏': 'pencil', '🗑': 'trash-2', '🗑️': 'trash-2', '↩': 'undo-2', '↩️': 'undo-2', '🔄': 'refresh-cw', '🪄': 'wand-sparkles', '📍': 'map-pin', '📌': 'pin',
    '🎲': 'dices', '💬': 'message-circle', '📞': 'phone', '📅': 'calendar', '📆': 'calendar-clock', '🧭': 'compass', '👥': 'users', '👤': 'user', '🙋': 'user',
    '💰': 'wallet', '👜': 'backpack', '🎒': 'backpack', '🎁': 'gift', '📝': 'notebook-pen', '📒': 'notebook', '📖': 'book-open', '📘': 'scroll-text', '📜': 'scroll-text',
    '🔒': 'lock', '💗': 'heart', '💞': 'heart-handshake', '💭': 'brain', '❤️': 'activity', '🧸': 'utensils', '😼': 'cat', '🎬': 'clapperboard', '🔁': 'repeat',
    '🛡': 'shield', '🛡️': 'shield', '🎯': 'list-checks', '🧩': 'puzzle', '🃏': 'sparkles', '💫': 'eye-off', '🔮': 'wand-sparkles', '🎵': 'music', '🌀': 'shuffle',
    '🏆': 'images', '💌': 'hand', '📰': 'newspaper', '🗺': 'map', '🗺️': 'map', '⚙️': 'settings', '⚙': 'settings', '🔍': 'search', '＋': 'plus', '➕': 'plus', '✨': 'sparkles',
    '💡': 'lightbulb', '⏸': 'pause', '⏸️': 'pause', '🔌': 'power', '🤝': 'heart-handshake', '💾': 'save', '📂': 'folder-open', '📁': 'folder', '🧹': 'brush', '📎': 'paperclip',
    '🌐': 'languages', '📏': 'ruler', '🔀': 'shuffle', '⚠': 'triangle-exclamation-point', '⚠️': 'triangle-exclamation-point', '👋': 'hand', '👁': 'eye', '👁️': 'eye', '🎖': 'award', '🎖️': 'award',
    '🌱': 'sprout', '🧾': 'receipt', '💸': 'banknote', '⛏': 'pickaxe', '⛏️': 'pickaxe', '📱': 'smartphone', '✉': 'mail', '✉️': 'mail', '🕰': 'clock', '🕰️': 'clock', '⏰': 'alarm-clock',
    '🍀': 'clover', '✔': 'check', '✔️': 'check', '✕': 'x', '📋': 'clipboard-list', '🛍': 'store', '🛍️': 'store', '🎡': 'ferris-wheel', '👕': 'shirt', '📊': 'activity', '🔗': 'link',
    '✍': 'pen', '✍️': 'pen', '🎨': 'palette', '📚': 'library', '⭐': 'star', '📣': 'megaphone', '🧪': 'flask-conical', '🔥': 'flame', '🏠': 'house', '🚪': 'door-open', '🎮': 'gamepad-2',
    '🕊': 'feather', '🗣': 'message-circle', '🗣️': 'message-circle', '🏷': 'tag', '🏷️': 'tag', '🤖': 'bot', '🙈': 'eye-off', '⏳': 'hourglass', '😳': 'smile', '🔤': 'type', '📓': 'notebook',
};
// where a leading emoji is chrome
export const WHERE = '.mb4-btn, .mb4-card-h, summary, .mb4-tab, h5.mb4-sec, .mb4-row-k, .mb4-menu-it > i, .mb4-menu-sec, .mb4-empty-ico, .mb4-title, .mb4-label, .mb4-sw b, .mb4-market-h b, .mb4-item-t > b, .mb4-cell-n, .mb4-shelf, .mb4-pillbtn, .mb4-get';
const LEAD = /^(\s*)(\p{Extended_Pictographic}️?|＋|✕)(\s*)/u;
export function swap(root, px = 13) {
    if (!root?.querySelectorAll) return 0;
    let n = 0;
    const els = [...root.querySelectorAll(WHERE)];
    if (root.matches?.(WHERE)) els.push(root);
    for (const el of els) {
        const t = [...el.childNodes].find((c) => c.nodeType === 3 && c.nodeValue.trim()) ?? null, first = [...el.childNodes].find((c) => c.nodeType !== 3 || c.nodeValue.trim());
        if (!t || t !== first) continue;                               // (the element starts with something else: a picture, a face)
        const m = LEAD.exec(t.nodeValue);
        const name = m && EMOJI_LI[m[2]];
        if (!name || !has(name)) continue;
        const holder = document.createElement('span');
        holder.className = 'mb4-de'; holder.setAttribute('aria-hidden', 'true'); holder.innerHTML = li(name, el.matches('.mb4-empty-ico') ? 22 : px);
        t.nodeValue = t.nodeValue.slice(m[0].length);
        el.insertBefore(holder, t);
        if (t.nodeValue) t.nodeValue = ` ${t.nodeValue}`;
        n++;
    }
    return n;
}
