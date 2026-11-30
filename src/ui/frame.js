// What is visible in the chat itself: a slim status strip above the input box, and small labels under each
// reply showing what was written down for it. Fetched with the first app that is switched on, removed with the last.
// Message text is never touched: labels are our own element next to it.
import { cfg } from '../st/host.js';
import { esc } from '../core/text.js';

let E = null, watcher = null, timer = null;
const later = () => { clearTimeout(timer); timer = setTimeout(draw, 120); };
const open = (view) => document.dispatchEvent(new CustomEvent('mb4:open', { detail: { view } }));

function strip() {
    let el = document.getElementById('mb4-hud');
    const on = cfg().hud !== false && !E.paused();
    if (!on) { el?.remove(); return; }
    const pills = [];
    const S = E.states();
    for (const app of E.reg.list()) {
        if (!app.hud) continue;
        try { let n = 0; for (const t of app.hud(S[app.id], E.envOf(app.id)) ?? []) if (t) pills.push(`<button class="mb4-h" data-view="app:${app.id}" data-pk="${app.id}:${n++}">${esc(t)}</button>`); } catch (e) { /* optional */ }
    }
    const html = `<button class="mb4-h mb4-h-home" data-view="home" aria-label="미트볼 열기">😼</button>${pills.join('')}${E.busy ? '<span class="mb4-h mb4-h-busy">읽는 중…</span>' : ''}`;
    if (!el) {
        const anchor = document.getElementById('form_sheld') ?? document.getElementById('send_form');
        if (!anchor?.parentElement) return;
        el = document.createElement('div');
        el.id = 'mb4-hud';
        // 😼 pressed long (or right-clicked): the whole note that goes with the next reply, at a glance
        let lp = 0, was = false;
        el.addEventListener('click', (e) => { if (was) { was = false; return; } const b = e.target.closest('[data-view]'); if (b) open(b.dataset.view); });
        el.addEventListener('pointerdown', (e) => { const h = e.target.closest('.mb4-h-home'); clearTimeout(lp); if (h) lp = setTimeout(() => { was = true; glance(h); }, 480); });
        for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, () => clearTimeout(lp));
        el.addEventListener('contextmenu', (e) => { const h = e.target.closest('.mb4-h-home'); if (h) { e.preventDefault(); clearTimeout(lp); glance(h); } });
        anchor.parentElement.insertBefore(el, anchor);
    }
    if (el.dataset.h !== html) {
        // a pill whose words changed since the last drawing blinks once (never on the first drawing or a chat switch)
        const before = el.dataset.h ? new Map([...el.querySelectorAll('[data-pk]')].map((b) => [b.dataset.pk, b.textContent])) : null;
        el.innerHTML = html; el.dataset.h = html;
        if (before && el.dataset.chat === chatKey()) for (const b of el.querySelectorAll('[data-pk]')) if (before.get(b.dataset.pk) !== b.textContent) b.classList.add('mb4-h-new');
        el.dataset.chat = chatKey();
    }
}
const chatKey = () => { try { return String(globalThis.SillyTavern?.getContext?.().getCurrentChatId?.() ?? ''); } catch (e) { return ''; } };

function labels() {
    const chat = document.getElementById('chat');
    if (!chat) return;
    const on = cfg().chips !== false;
    const byIndex = on ? new Map(E.log().map((e) => [e.i, e])) : new Map();
    for (const mes of chat.querySelectorAll('.mes[mesid]')) {
        const entry = byIndex.get(Number(mes.getAttribute('mesid')));
        let box = mes.querySelector(':scope .mb4-msg');
        const chips = entry ? E.chips(entry) : [];
        const html = chips.map((c, n) => `<span class="mb4-mc${c.hold ? ' mb4-mc-hold' : ''}${chips.length > 5 && n >= 4 && !c.hold ? ' mb4-mc-x' : ''}" role="button" data-n="${n}">${esc(c.text)}</span>`).join('') + (chips.length > 5 ? `<span class="mb4-mc mb4-mc-more" role="button">+${chips.length - 4}</span>` : '') + (entry?.fail ? '<span class="mb4-mc mb4-mc-warn">⚠ 못 읽음</span>' : '');
        if (!html) { box?.remove(); continue; }
        if (!box) {
            const host = mes.querySelector('.mes_block') ?? mes;
            box = document.createElement('div');
            box.className = 'mb4-msg';
            box.addEventListener('click', (e) => {
                e.stopPropagation();
                if (e.target.closest('.mb4-mc-more')) { box.classList.toggle('mb4-msg-open'); return; }
                const chip = e.target.closest('.mb4-mc[data-n]'), i = Number(mes.getAttribute('mesid'));
                if (chip) pop(chip, i, +chip.dataset.n); else pop(e.target.closest('.mb4-mc') ?? box, i, -1);
            });
            host.append(box);
        }
        if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; }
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

function glance(anchor) {
    closePop();
    let n = { state: '', now: '', by: {}, held: [] };
    try { if (!E.paused()) n = E.note(); } catch (e) { /* shown as empty */ }
    const chars = (n.state + n.now).length, name = (id) => { const a = E.reg.get(id); return `${a?.icon ?? ''} ${a?.name ?? id}`; };
    const rows = Object.entries(n.by ?? {}).map(([id, x]) => [id, [...x.state, ...x.now].join('').length]).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
    const el = document.createElement('div');
    el.id = 'mb4-pop'; el.className = 'mb4-pop mb4-pop-wide';
    el.innerHTML = `<div class="mb4-pop-h"><b>다음 답에 AI에게 가는 쪽지</b><small>${E.paused() ? '멈춤 중이라 아무것도 안 가요' : chars ? `${chars}자 · 약 ${Math.ceil(chars / 4)}토큰` : '지금은 보낼 게 없어요'}</small></div>
        ${rows.length ? `<div class="mb4-pop-rows">${rows.map(([id, c]) => `<span><i>${esc(name(id))}</i><b>${c}</b></span>`).join('')}</div>` : ''}
        ${(n.held ?? []).length ? `<div class="mb4-pop-note">⏳ 다음 답으로 밀림: ${n.held.map((id) => esc(name(id))).join(', ')}</div>` : ''}
        ${chars ? `<pre>${esc([n.state, n.now].filter(Boolean).join('\n\n'))}</pre>` : ''}`;
    document.body.append(el);
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth || 340, h = el.offsetHeight || 300;
    el.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    el.style.top = `${Math.max(8, r.top - h - 8)}px`;
    const away = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !el.contains(e.target)) closePop(); };
    const t = setTimeout(() => { document.addEventListener('click', away); document.addEventListener('keydown', away); }, 0);
    popOff = () => { clearTimeout(t); document.removeEventListener('click', away); document.removeEventListener('keydown', away); };
    popEl = el;
}

export function draw() {
    if (!E) return;
    try { strip(); labels(); } catch (e) { console.warn('[meatball] strip', e); }
    // 🌐 screen translation of the strip and the labels (never the reply text itself); fetched only when picked
    const m = cfg().tr?.mode;
    if (m === 'free' || m === 'ai') import('../st/tr.js').then((T) => { const h = document.getElementById('mb4-hud'); if (h) T.apply(h, E); document.querySelectorAll('.mb4-msg').forEach((b) => T.apply(b, E)); }).catch(() => {});
}

export function mount(engine) {
    E = engine;
    if (!watcher) {
        document.addEventListener('mb4:update', later);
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
    watcher?.disconnect(); watcher = null;
    clearTimeout(timer); closePop();
    document.getElementById('mb4-hud')?.remove();
    document.querySelectorAll('.mb4-msg').forEach((el) => el.remove());
    E = null;
}
