// 💌 연인의 손길 — the note the lover left (4.22). Not a sticky note any more: a small ink card with a soft pink fill,
// top-right of the page for a few seconds, then it steps aside and a dot stays on the panel's 「사람」 until it is read.
//   「답장」  -> 「미트볼 순간」 opens a text reply to that person when it is installed; else the 연락 window
//   「나중에」 -> the card goes, the dot stays        ✕ -> read: the dot goes too (the note itself stays in the touch app)
// Read from the touch app's own saved data; nothing is sent anywhere, no model call.
import { saveChat } from '../st/host.js';
import { esc } from '../core/text.js';
import { li } from './lico.js';

export const STAY_MS = 9000;
let el = null, timer = 0, shownKey = '';
const noteOf = (E) => { try { if (!E?.reg?.has('touch')) return null; const n = E.envOf('touch').store?.note; return n?.text ? n : null; } catch (e) { return null; } };
const keyOf = (n) => `${n.who}|${n.text}|${n.at ?? ''}`;
// «밥 챙겨 먹어. — 도윤» -> the words alone (the card's first line already says whose note it is)
export const wordsOf = (n) => String(n?.text ?? '').replace(new RegExp(`\\s*[—–-]\\s*${String(n?.who ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`), '').trim() || String(n?.text ?? '');
export function ago(at, now = Date.now()) {
    const m = Number.isFinite(at) ? Math.floor((now - at) / 60000) : -1;
    return m < 0 ? '아까' : m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : '며칠 전';
}
// the note still waiting to be read (null when there is none)
export const pending = (E) => { const n = noteOf(E); return n && !n.read ? n : null; };
export function cardHtml(n, now = Date.now()) {
    return `<span class="mb4-lnote-a" aria-hidden="true">${li('heart', 13)}</span>
        <div class="mb4-lnote-t"><small>${esc(n.who)}의 쪽지 · ${ago(n.at, now)}</small><p>${esc(wordsOf(n))}</p>
        <div class="mb4-lnote-b"><button class="mb4-pillbtn on" data-ln="reply">${li('reply', 11)} 답장</button><button class="mb4-pillbtn" data-ln="later">나중에</button></div></div>
        <button class="mb4-lnote-x" data-ln="x" aria-label="닫기">${li('x', 12)}</button>`;
}
export function close() { clearTimeout(timer); timer = 0; el?.remove(); el = null; }
function markRead(E, n) { n.read = true; saveChat(); try { E.touch(); } catch (e) { /* drawn with the next change */ } document.dispatchEvent(new CustomEvent('mb4:update')); }
// force: the person tapped the row in 「사람」 (show it again, and keep it until they answer)
export function show(E, force = false) {
    const n = pending(E);
    if (!n) { close(); return false; }
    const key = keyOf(n);
    if (!force && (key === shownKey || n.shown)) return false;
    shownKey = key;
    if (!n.shown) { n.shown = true; saveChat(); }
    close();
    el = document.createElement('div');
    el.id = 'mb4-lnote'; el.className = `mb4-ui mb4-lnote${document.body.classList.contains('mb4-edge-left') ? ' mb4-left' : ''}`; el.setAttribute('role', 'status');
    el.innerHTML = cardHtml(n);
    el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ln]'); if (!b) return;
        e.stopPropagation();
        const what = b.dataset.ln;
        close();
        if (what === 'later') return;
        markRead(E, n);
        if (what === 'reply') {
            // 「미트볼 순간」 answers by opening a text reply (and calls preventDefault); nobody answering -> the 연락 window
            const ev = new CustomEvent('mb4:talk', { detail: { who: n.who, type: 'text' }, cancelable: true });
            if (document.dispatchEvent(ev)) document.dispatchEvent(new CustomEvent('mb4:open', { detail: { view: E.reg.has('contacts') ? 'app:contacts' : 'app:touch' } }));
        }
    });
    document.body.append(el);
    if (!force) { timer = setTimeout(close, STAY_MS); timer?.unref?.(); }
    return true;
}
