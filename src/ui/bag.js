// 🎒 가방 (4.22): its own window — an inventory grid, four square slots a row, dashed empty ones up to a soft capacity.
// A tap on a slot opens a detail strip under the grid (name · where it came from · 건네기 / 쓰기 / 아이콘 바꾸기 / 버리기).
// The things themselves are the 🎒 가방 app's records (got · lost); this screen only shows and corrects them. No model call.
import { esc } from '../core/text.js';
import { cleanItems } from '../core/hudpick.js';
import { li } from './lico.js';
import * as big from './bigico.js';

export const ROW = 4, SOFT = 12;
let picked = '', picking = false, query = '';
// the panel says which thing was tapped before it opens this window
export function select(name) { picked = String(name ?? ''); picking = false; query = ''; }
export const capacity = (n) => Math.max(SOFT, Math.ceil((n + 1) / ROW) * ROW);
const SUGGEST = ['package', 'key', 'gift', 'book', 'mail', 'shirt', 'gem', 'sword', 'pill', 'coffee', 'croissant', 'smartphone', 'banknote', 'flower-2', 'flask-conical', 'sparkles'];
// -> [{ name, n, from }] newest first
export function inventory(W) {
    const qty = W?.qty ?? {}, gift = W?.gift ?? {};
    return cleanItems(W?.items).reverse().map((name) => { const q = Number(qty[name.toLowerCase()]); return { name, n: Number.isFinite(q) && q > 1 ? Math.round(q) : 1, from: String(gift[name.toLowerCase()] ?? '') }; });
}
const eul = (w) => { const c = String(w).trim().slice(-1).charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? '을' : '를'; };
// one slot (also used by the panel's 가방 section)
export const slotHtml = (it, px = 20, cls = '') => `<button class="mb4-inv-s${cls ? ` ${cls}` : ''}" data-item="${esc(it.name)}" title="${esc(it.name)}${it.n > 1 ? ` ×${it.n}` : ''}" aria-label="${esc(it.name)}${it.n > 1 ? ` ${it.n}개` : ''}">${big.thing(it.name, px)}${it.n > 1 ? `<i>${it.n}</i>` : ''}</button>`;
export const emptySlot = '<span class="mb4-inv-s empty" aria-hidden="true"></span>';

// ctx: { state(): bag state | null, fix(k, v) -> bool, toast(msg), redraw(), hasChat, on (가방 switched on) }
export function draw(body, ctx) {
    const W = ctx.state();
    if (!W) { body.innerHTML = `<div class="mb4-empty"><div class="mb4-empty-ico">${li('backpack', 22)}</div><b>${ctx.hasChat ? '가방 앱을 켜면 생겨요' : '채팅을 열면 볼 수 있어요'}</b>${ctx.hasChat ? '<small>물건은 🎒 가방 앱이 세요. 앱 목록에서 켜 주세요.</small>' : ''}</div>`; return; }
    const inv = inventory(W), cap = capacity(inv.length);
    if (!inv.some((x) => x.name === picked)) { picked = ''; picking = false; }
    const cur = inv.find((x) => x.name === picked);
    const note = cur ? [cur.from ? `${cur.from}에게 받음` : '', cur.n > 1 ? `${cur.n}개` : ''].filter(Boolean) : [];
    const results = picking ? (query ? big.search(query, 48) : SUGGEST) : [];
    body.innerHTML = `<div class="mb4-bag">
        <div class="mb4-bag-h"><b>${inv.length}</b><small>/ ${cap}칸</small></div>
        <div class="mb4-inv" role="list">${inv.map((it) => slotHtml(it, 22, it.name === picked ? 'on' : '')).join('')}${emptySlot.repeat(Math.max(0, cap - inv.length))}</div>
        ${cur ? `<div class="mb4-inv-d" data-detail>
            <div class="mb4-inv-dh"><span class="mb4-inv-s big">${big.thing(cur.name, 24)}</span><div class="mb4-inv-dt"><b>${esc(cur.name)}</b>${note.length ? `<small>「${esc(note.join(' · '))}」</small>` : '<small>가지고 있어요</small>'}</div></div>
            <div class="mb4-pills"><button class="mb4-pillbtn" data-b="give">${li('gift', 12)} 건네기</button><button class="mb4-pillbtn" data-b="use">${li('check', 12)} 쓰기</button><button class="mb4-pillbtn${picking ? ' on' : ''}" data-b="icon">${li('square-pen', 12)} 아이콘 바꾸기</button><button class="mb4-pillbtn bad" data-b="drop">${li('trash-2', 12)} 버리기</button></div>
            ${picking ? `<div class="mb4-icopick" data-picker><input class="mb4-input" data-q type="search" maxlength="30" placeholder="아이콘 찾기 (예: 열쇠, 편지, sword)" value="${esc(query)}" aria-label="아이콘 찾기">
                <div class="mb4-icogrid">${results.map((n) => `<button class="mb4-inv-s sm${big.pickOf(cur.name) === n ? ' on' : ''}" data-ico="${esc(n)}" title="${esc(n)}" aria-label="${esc(n)}">${big.big(n, 16)}</button>`).join('') || '<small>맞는 그림이 없어요. 다른 말로 찾아 보세요.</small>'}</div>
                <div class="mb4-icopick-f"><small>${big.ready() ? `${query ? `${results.length}개` : '자주 쓰는 그림'} · 고르면 「${esc(cur.name)}」에 계속 써요` : '그림을 불러오는 중…'}</small>${big.pickOf(cur.name) ? '<button class="mb4-linkbtn" data-ico="">자동으로 되돌리기</button>' : ''}</div></div>` : ''}
        </div>` : inv.length ? '<p class="mb4-none mb4-inv-hint">칸을 누르면 아래에 자세히 나와요</p>' : '<p class="mb4-none mb4-inv-hint">가방이 비어 있어요. 이야기에서 물건을 얻으면 여기 생겨요.</p>'}
        <div class="mb4-inv-add"><input class="mb4-input" data-add maxlength="60" placeholder="물건 이름 ×2" aria-label="넣을 물건"><button class="mb4-pillbtn" data-b="add">${li('plus', 12)} 넣기</button></div>
    </div>`;
    const redraw = () => ctx.redraw();
    body.querySelectorAll('.mb4-inv > [data-item]').forEach((b) => b.addEventListener('click', () => { picked = picked === b.dataset.item ? '' : b.dataset.item; picking = false; query = ''; redraw(); }));
    const add = () => { const t = String(body.querySelector('[data-add]')?.value ?? '').trim(); if (!t) { ctx.toast('물건 이름을 적어 주세요.'); return; } if (ctx.fix('got', t)) { picked = ''; } };
    body.querySelector('[data-add]')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    const q = body.querySelector('[data-q]');
    if (q) {
        let t = 0;
        q.addEventListener('input', () => { query = q.value.trim(); clearTimeout(t); t = setTimeout(() => { redraw(); const again = document.querySelector('#mb4-win [data-q]'); if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) { /* type=search */ } } }, 180); });
        q.addEventListener('keydown', (e) => e.stopPropagation());
    }
    body.querySelectorAll('[data-picker] [data-ico]').forEach((b) => b.addEventListener('click', () => { big.setPick(cur.name, b.dataset.ico); picking = false; query = ''; redraw(); }));
    body.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => {
        const what = b.dataset.b;
        if (what === 'add') { add(); return; }
        if (!cur) return;
        if (what === 'icon') { picking = !picking; query = ''; if (picking && !big.ready()) big.load().then(redraw); redraw(); return; }
        if (what === 'use') { if (ctx.fix('lost', cur.name)) ctx.toast(`${cur.name}${eul(cur.name)} 하나 썼어요.`); return; }
        if (what === 'drop') { if (ctx.fix('lost', cur.n > 1 ? `${cur.name} ×${cur.n}` : cur.name)) { ctx.toast(`${cur.name}${eul(cur.name)} 버렸어요.`); picked = ''; } return; }
        if (what === 'give') {
            // 「미트볼 순간」 answers (a talk card with this thing ready to hand over); nobody answering -> the words go to the input box
            const ev = new CustomEvent('mb4:give', { detail: { item: cur.name }, cancelable: true });
            if (document.dispatchEvent(ev)) { const box = document.getElementById('send_textarea'); if (box) { box.value = `${box.value ? `${box.value} ` : ''}(${cur.name}${eul(cur.name)} 건넨다)`; box.dispatchEvent(new Event('input', { bubbles: true })); box.focus(); ctx.toast('입력창에 적어 뒀어요. 보내면 건네요.'); } }
        }
    }));
}
