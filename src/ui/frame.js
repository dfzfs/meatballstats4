// What is visible around the chat: the edge panel (src/ui/panel.js), and small labels under each reply showing what
// was written down for it. Mounted while the master switch is on.
// Message text is never touched: labels are our own element next to it.
import { cfg } from '../st/host.js';
import { esc } from '../core/text.js';
import { chipHtml } from './ico.js';
import { chipThing } from './bigico.js';
import { watchTheme } from '../st/look.js';
const unwatchTheme = () => watchTheme(false);

let E = null, watcher = null, timer = null, panel = null, panelLoading = null;
const later = () => { clearTimeout(timer); timer = setTimeout(draw, 120); };
const open = (view) => document.dispatchEvent(new CustomEvent('mb4:open', { detail: { view } }));
const chatKey = () => { try { return String(globalThis.SillyTavern?.getContext?.().getCurrentChatId?.() ?? ''); } catch (e) { return ''; } };

function labels() {
    const chat = document.getElementById('chat');
    if (!chat) return;
    const on = cfg().chips !== false;
    const byIndex = on ? new Map(E.log().map((e) => [e.i, e])) : new Map();
    const mesList = [...chat.querySelectorAll('.mes[mesid]')];
    for (const mes of mesList) {
        const entry = byIndex.get(Number(mes.getAttribute('mesid')));
        let box = mes.querySelector(':scope .mb4-msg');
        const chips = entry ? E.chips(entry) : [];
        // one small line «변화 n ▸»; a tap unfolds the labels. A label that waits for a yes · no (❓) and «못 읽음» stay in view.
        const html = (chips.length ? `<span class="mb4-mc mb4-mc-sum" role="button" aria-label="변화 ${chips.length}개 펼치기">변화 ${chips.length} <i aria-hidden="true">▸</i></span>` : '') + chips.map((c, n) => `<span class="mb4-mc${c.hold ? ' mb4-mc-hold' : ''}" role="button" data-n="${n}">${(cfg().icons !== 'emoji' && chipThing(c.text)) || chipHtml(c.text, c.app, E.reg.get(c.app)?.icon)}</span>`).join('') + (entry?.fail ? '<span class="mb4-mc mb4-mc-warn">⚠ 못 읽음</span>' : '');
        if (!html) { box?.remove(); continue; }
        if (!box) {
            const host = mes.querySelector('.mes_block') ?? mes;
            box = document.createElement('div');
            box.className = 'mb4-msg';
            box.addEventListener('click', (e) => {
                e.stopPropagation();
                if (e.target.closest('.mb4-mc-sum')) { box.classList.toggle('mb4-msg-show'); return; }
                const chip = e.target.closest('.mb4-mc[data-n]'), i = Number(mes.getAttribute('mesid'));
                if (chip) pop(chip, i, +chip.dataset.n); else pop(e.target.closest('.mb4-mc') ?? box, i, -1);
            });
            // 「미트볼 순간」 keeps ONE row of small chips under the newest reply: our label joins it there (first in the line)
            const row = host.querySelector(':scope > .mbm-acts');
            if (row) row.prepend(box); else host.append(box);
        }
        if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; }
        box.dataset.n = String(chips.length);
    }
}

// ── a label was tapped: fix it right there (take the line out · change its value · read the reply again · open 📒) ──
let popEl = null, popOff = null;
export function closePop() { popEl?.remove(); popEl = null; popOff?.(); popOff = null; }
function pop(anchor, i, n) {
    closePop();
    const entry = E?.log().find((e) => e.i === i);
    if (!entry) { open('app:record'); return; }
    const c = n >= 0 ? E.chips(entry)[n] : null;
    const el = document.createElement('div');
    el.id = 'mb4-pop'; el.className = 'mb4-pop'; el.setAttribute('role', 'menu');
    el.innerHTML = `${c?.hold ? `<div class="mb4-pop-h"><b>${esc(c.text)}</b><small>값이 크게 뛰어서 아직 세지 않았어요. 맞나요?</small></div>
        <button data-p="yes">✔ 맞아요, 세 주세요</button>
        <button data-p="no">✕ 아니에요, 버려요</button>` : c ? `<div class="mb4-pop-h"><b>${esc(c.text)}</b><small>${c.fixed ? '손으로 고친 줄' : '이 답에서 읽은 줄'}</small></div>
        <button data-p="cut">✂ 이 줄 빼기</button>
        <button data-p="edit">✏️ 값 고치기</button>
        <div class="mb4-pop-ed" hidden><input value="${esc(c.v)}" maxlength="300" aria-label="새 값"><button data-p="save">저장</button><small>모양은 그대로 두고 내용만 바꿔 주세요.</small></div>` : `<div class="mb4-pop-h"><b>#${i} 답</b><small>${entry.fail ? '읽지 못한 답' : '이 답의 기록'}</small></div>`}
        <button data-p="again">🔄 이 답 다시 읽기 <small>AI 1번</small></button>
        <button data-p="book">📒 기록에서 보기</button>`;
    document.body.append(el);
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth || 220, h = el.offsetHeight || 180;
    el.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    el.style.top = `${r.bottom + h + 12 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
    const say = (t) => { try { globalThis.toastr?.info?.(t, '미트볼'); } catch (e) { /* optional */ } };
    el.addEventListener('click', async (e) => {
        e.stopPropagation();
        const b = e.target.closest('[data-p]'); if (!b) return;
        const what = b.dataset.p;
        if (what === 'edit') { const ed = el.querySelector('.mb4-pop-ed'); ed.hidden = !ed.hidden; if (!ed.hidden) ed.querySelector('input').focus(); return; }
        if ((what === 'yes' || what === 'no') && c) { E.settle(i, c.k, c.v, what === 'yes'); closePop(); return; }
        if (what === 'cut' && c) { c.fixed ? E.unfix(i, c.k, c.v) : E.cut(i, c.k, c.v); closePop(); return; }
        if (what === 'save' && c) {
            const to = el.querySelector('.mb4-pop-ed input').value.trim();
            if (!to || to === c.v) { closePop(); return; }
            if (!E.amend(i, c.k, c.v, to, c.fixed)) { say('그 값은 넣을 수 없어요.'); return; }
            closePop(); return;
        }
        if (what === 'again') { b.disabled = true; b.firstChild.textContent = '읽는 중… '; try { await E.reread(i); } catch (x) { /* shown as ⚠ */ } closePop(); return; }
        if (what === 'book') { closePop(); open('app:record'); }
    });
    el.querySelector('.mb4-pop-ed input')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.querySelector('[data-p="save"]').click(); });
    const away = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !el.contains(e.target)) closePop(); };
    const t = setTimeout(() => { document.addEventListener('click', away); document.addEventListener('keydown', away); }, 0);
    popOff = () => { clearTimeout(t); document.removeEventListener('click', away); document.removeEventListener('keydown', away); };
    popEl = el;
}

// 🧷 the edge panel (src/ui/panel.js): fetched once, then drawn again on every change. It stays on the screen through
// setting changes, chat switches and a pause; only 「패널 숨기기」 (or the master switch) takes it away.
function edge() {
    if (panel) { panel.draw(E); return; }
    panelLoading ??= import('./panel.js').then((m) => { panel = m; if (E) panel.draw(E); }).catch((e) => { panelLoading = null; console.warn('[meatball] panel', e); });
}
// 🪄 「😼 미트볼」: on the screen <-> away (a narrow screen: the drawer out <-> in)
export async function togglePanel() {
    if (!panel) { try { panel = await import('./panel.js'); } catch (e) { return false; } }
    if (!E) return false;
    if (!panel.shown()) { panel.show(true); panel.setOpen(true); return true; }
    if (panel.narrow()) { panel.setOpen(!panel.isOpen()); return true; }
    panel.show(false); return false;
}
export function draw() {
    if (!E) return;
    // each part on its own: a hiccup in one never takes the others off the screen
    for (const part of [labels, edge]) { try { part(); } catch (e) { console.warn('[meatball] chat screen', part.name, e); } }
    // 🌐 screen translation of the strip and the labels (never the reply text itself); fetched only when picked
    const m = cfg().tr?.mode;
    if (m === 'free' || m === 'ai') import('../st/tr.js').then((T) => { for (const h of document.querySelectorAll('#mb4-panel .mb4-pscroll, #mb4-corners')) T.apply(h, E); document.querySelectorAll('.mb4-msg').forEach((b) => T.apply(b, E)); }).catch(() => {});
}

export function mount(engine) {
    E = engine;
    if (!watcher) {
        document.addEventListener('mb4:update', later);
        document.addEventListener('mb4:icons', later);
        document.addEventListener('mb4:settings', later);
        watchTheme(true, later);   // the SillyTavern theme changed: colours are painted again, then the panel is drawn again
        const chat = document.getElementById('chat');
        if (chat && typeof MutationObserver !== 'undefined') {
            // other tools and the application itself add, remove and re-render messages: redraw our labels after them
            watcher = new MutationObserver((list) => { if (list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && !n.classList?.contains('mb4-msg')))) later(); });
            watcher.observe(chat, { childList: true });
        } else watcher = { disconnect() {} };
    }
    draw();
}
export function unmount() {
    document.removeEventListener('mb4:update', later);
    document.removeEventListener('mb4:icons', later);
    document.removeEventListener('mb4:settings', later);
    panel?.unmount();
    watcher?.disconnect(); watcher = null;
    clearTimeout(timer); closePop();
    document.getElementById('mb4-hud')?.remove(); unwatchTheme();
    document.querySelectorAll('.mb4-msg').forEach((el) => el.remove());
    E = null;
}
