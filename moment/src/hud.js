// The status screen and the «what changed» card. Reads Meatball 4 when it is there (read-only copies through
// globalThis.Meatball); without it, nothing shows and nothing listens. No model call here, ever.
import { dock, undock, icon, kindBar } from './sheet.js';
import { ICON_OF } from './look.js';
import { snapshot, diff, gauges, noteLine } from './diff.js';
import { cfg } from './cfg.js';
const ctx = () => globalThis.SillyTavern.getContext();
const MB = () => (globalThis.Meatball?.ready?.() ? globalThis.Meatball : null);
const st = (id) => { try { const m = MB(); return m?.has?.(id) ? m.state(id) : null; } catch (e) { return null; } };
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const fmt = (n) => Number(n).toLocaleString('ko-KR');

const all = () => ({ wallet: st('wallet'), bag: st('bag'), todo: st('todo'), bonds: st('bonds'), heart: st('heart'), life: st('life'), stats: st('stats') });
const pairs = (b) => Object.values(b?.pairs ?? {}).filter((p) => p && p.a && p.b);
const other = (p, me) => (p.a === me ? p.b : p.b === me ? p.a : '');
const snapNow = () => (MB() ? snapshot(all(), ctx().name1) : null);
// What I carry, for handing something over in a conversation. [] without Meatball 4.
// 0.19: since Meatball 4.24 things live in 🎒 가방 (the wallet holds money only); an older Meatball keeps them in the wallet.
const carried = () => { const b = st('bag'); if (Array.isArray(b?.items)) return b.items; const w = st('wallet'); return Array.isArray(w?.items) ? w.items : []; };
export function items() { try { return carried().map((x) => String(typeof x === 'object' && x ? x.name ?? '' : x)).filter(Boolean).slice(-24); } catch (e) { return []; } }

const chatId = () => { try { return ctx().getCurrentChatId?.() ?? ''; } catch (e) { return ''; } };
// ── the card after a moment ──
let before = null, pending = null, timer = null, wait = null, card = null;
export function snap() { before = snapNow(); }
export function settleAfter(a) {
    if (!before) return;
    const talk = ['talk', 'text', 'call'].includes(a.type);
    pending = { chat: chatId(), from: before, who: a.who, type: a.type, at: Date.now(), mes: (ctx().chat?.length ?? 0) - 1,
        warm: talk ? Number(a.warmNet) || 0 : 0, gave: talk ? (a.log ?? []).filter((m) => m.me && m.give).map((m) => m.give) : [] };
    before = null;
    clearTimeout(wait); wait = setTimeout(() => { pending = null; }, 120000);   // Meatball never read it: nothing to show
    // 0.19 a talk that turned the mood or carried a gift shows its card even when nothing else comes: once the story
    // has had time to be written and read (checked again a few times, never more than the 2 minutes above)
    if (pending.warm || pending.gave.length) for (const ms of [20000, 45000, 90000]) setTimeout(() => { if (pending) onUpdate(); }, ms);
}
function onUpdate() {
    if (!pending) return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
        if (!pending) return;
        if (pending.chat !== chatId()) { pending = null; clearTimeout(wait); return; }   // another chat is open now: its states are not this talk's
        const rows = diff(pending.from, snapNow()), p = pending;
        // not read yet: wait for the next update (a talk that changed the mood or carried a gift waits a little, then shows anyway)
        if (!rows.length && !((p.warm || p.gave.length) && Date.now() - p.at > 8000)) return;
        pending = null; clearTimeout(wait);
        const made = await feelAfter(p, rows);
        if (p.chat !== chatId()) return;
        // what changed, read again after 💗 was settled (미트볼 4 waits until the reply is read through)
        const after = diff(p.from, snapNow());
        if (made && !after.some((r) => r.label === made.label)) after.push(made);
        showCard(p, after.length ? after : rows);
    }, 900);
}
// 0.19 a talk that warmed (or cooled) the other person, or a gift handed over in it, moves 미트볼 4's 💗 호감 once —
// unless Meatball's own reading of the continued reply already moved it. -> adds the row it made
async function feelAfter(p, rows) {
    if (!p.who || rows.some((r) => r.label === `💗 ${p.who}`)) return null;
    const word = p.warm < 0 ? 'back' : p.warm > 0 || p.gave.length ? 'closer' : '';
    if (!word) return null;
    let ok = false;
    try { ok = (await globalThis.MeatballPack?.feel?.(p.who, word)) === true; } catch (e) { ok = false; }
    return ok ? { label: `💗 ${p.who}`, value: word === 'closer' ? '애정 +4 · 신뢰 +2' : '애정 −3 · 신뢰 −1', tone: word === 'closer' ? 'up' : 'down' } : null;
}
// 와 / 과 after a name (a Hangul syllable with a final consonant takes 과; anything else 와)
const gwa = (name) => { const ch = String(name ?? '').trim().slice(-1), n = ch.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 && n % 28 ? '과' : '와'; };
// The card sits under the reply that was just continued, like every other card, and goes away when the next reply comes.
function showCard(p, rows) {
    dropCard();
    const talk0 = ['talk', 'text', 'call'].includes(p.type);
    if (talk0 && p.warm && !rows.some((r) => r.label === '✨ 분위기')) rows.unshift({ label: '✨ 분위기', value: p.warm > 0 ? '좋아짐' : '나빠짐', tone: p.warm > 0 ? 'up' : 'down' });
    keepNote(p, rows);
    if (!cardOn) return;
    const talk = ['talk', 'text', 'call'].includes(p.type);
    if (!talk && document.body.classList.contains('mb4-hud-on')) return;   // a choice: Meatball 4's game screen shows the changes itself (they fly up)
    // 0.19 a talk always ends with a small result card: how the mood went, then what changed
    if (!rows.length) return;
    card = el('div', `mbm mbm-card mbm-result${talk ? ' mbm-result-talk' : ''} mbm-in`);
    const bar = el('div', 'mbm-bar'); kindBar(bar, p.type === 'choice' || p.type === 'roll' ? '이번 선택으로 바뀐 것' : `${p.who}${gwa(p.who)}의 ${p.type === 'text' ? '문자' : p.type === 'call' ? '통화' : '대화'} 결과`);
    const x = el('button', 'mbm-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', '닫기'); x.addEventListener('click', dropCard);
    bar.appendChild(x); card.appendChild(bar);
    const box = el('div', 'mbm-result-box');
    for (const r of rows) {
        const row = el('div', `mbm-result-row mbm-t-${r.tone}`), lead = [...String(r.label)][0], word = ICON_OF[lead];
        const name = el('span', 'mbm-result-name');
        if (word) { name.appendChild(icon(word, lead, 16)); name.appendChild(document.createTextNode(String(r.label).slice(lead.length))); } else name.textContent = r.label;
        row.append(name, el('b', '', r.value)); box.appendChild(row);
    }
    card.appendChild(box);
    dock(card);
}
export function dropCard() { card?.remove(); card = null; }

// ── 0.12 전달: the same changes as one line under the reply the moment was written into. Kept in that reply
// (extra.mbm.change), so it stays there when later replies come; 「🧾 바뀐 것 한 줄」 off = none drawn. No model call. ──
const noteOn = () => { try { return !!cfg().on && cfg().note !== false; } catch (e) { return false; } };
function keepNote(p, rows) {
    if (!noteOn()) return;
    const c = ctx(), m = c.chat?.[p.mes], line = noteLine(rows, p.type);
    if (!line || !m?.extra?.mbm?.done) return;                              // the moment went in as its own message: no reply to hang it on
    m.extra.mbm.change = line;
    try { Promise.resolve(c.saveChat()).catch(() => {}); } catch (e) { /* kept in memory until the next save */ }
    notes();
}
export function notes() {
    const on = noteOn(), chat = ctx().chat ?? [];
    for (const n of document.querySelectorAll('#chat .mbm-change')) { const id = Number(n.closest('.mes')?.getAttribute('mesid')); if (!on || n.textContent !== (chat[id]?.extra?.mbm?.change ?? '')) n.remove(); }
    if (!on) return;
    chat.forEach((m, i) => {
        const t = m?.extra?.mbm?.change;
        if (!t) return;
        const box = document.querySelector(`#chat .mes[mesid="${i}"] .mes_text`);
        if (!box || box.parentElement.querySelector(':scope > .mbm-change')) return;
        box.after(el('div', `mbm-change`, t));
    });
}
// ── the status screen (🪄 menu «📊 지금 상태») ──
const TOD = { dawn: '새벽', morning: '아침', noon: '낮', afternoon: '오후', evening: '저녁', night: '밤', midnight: '한밤' };
function section(title, body) { const s = el('div', 'mbm-hud-sec'); s.appendChild(el('div', 'mbm-hud-t', title)); s.appendChild(body); return s; }
function bar2(label, v, tone) {
    const r = el('div', 'mbm-gauge'); const top = el('div', 'mbm-gauge-top'); top.append(el('span', '', label), el('b', '', String(Math.round(v))));
    const track = el('div', 'mbm-track'); const fill = el('i', tone); fill.style.width = `${Math.max(0, Math.min(100, v))}%`; track.appendChild(fill);
    r.append(top, track); return r;
}
export function openStatus() {
    // Meatball 4.14+ with its game screen on already shows all this around the chat
    if (document.body.classList.contains('mb4-hud-on')) return;
    document.querySelector('.mbm-hud')?.remove();
    const me = ctx().name1, sc = st('scene'), w = st('wallet'), b = st('bonds'), t = st('todo');
    const root = el('div', `mbm mbm-card mbm-hud mbm-in`);
    const bar = el('div', 'mbm-bar'); kindBar(bar, '지금 상태');
    const x = el('button', 'mbm-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', '닫기'); x.addEventListener('click', () => root.remove());
    bar.appendChild(x); root.appendChild(bar);
    const head = el('div', 'mbm-hud-head');
    head.appendChild(el('span', '', [sc?.date, TOD[sc?.tod] ?? sc?.tod].filter(Boolean).join(' ') || '시간 모름'));
    head.appendChild(el('small', '', [sc?.loc, sc?.weather].filter(Boolean).join(' · ')));
    if (w && typeof w.cash === 'number') head.appendChild(el('span', 'mbm-coin', `💰 ${fmt(w.cash)}`));
    root.appendChild(head);
    const body = el('div', 'mbm-hud-body');
    const g = gauges(st('life'), st('stats')), hearts = snapshot({ heart: st('heart') }, me).heart;
    if (Object.keys(g).length) { const grid = el('div', 'mbm-hud-grid'); for (const [k, v] of Object.entries(g)) grid.appendChild(bar2(k, v, v <= 25 ? 'bad' : v <= 50 ? 'mid' : 'good')); body.appendChild(section('욕구 · 수치', grid)); }
    const ps = pairs(b).filter((p) => other(p, me));
    if (ps.length) { const list = el('div', 'mbm-hud-list'); for (const p of ps.slice(0, 8)) { const row = el('div', 'mbm-hud-row'); const n = other(p, me), h = hearts[n]; row.append(el('b', '', n), el('span', '', [p.tie || (h ? '' : `단계 ${p.lvl ?? 0}`), h && `애정 ${Math.round(h.a)} · 신뢰 ${Math.round(h.t)}`].filter(Boolean).join(' · '))); list.appendChild(row); } body.appendChild(section('사람', list)); }
    else if (sc?.with?.length) { const list = el('div', 'mbm-hud-list'); for (const n of sc.with.filter((n) => n !== me)) list.appendChild(el('div', 'mbm-hud-row', n)); body.appendChild(section('같이 있는 사람', list)); }
    if (carried().length) { const bag = el('div', 'mbm-hud-bag'); for (const i of carried().slice(-16)) bag.appendChild(el('span', '', i)); body.appendChild(section('가방', bag)); }
    if (t?.open?.length) { const list = el('div', 'mbm-hud-list'); for (const o of t.open.slice(0, 6)) list.appendChild(el('div', 'mbm-hud-row', String(o.what).replace(/^[^=]*=/, ''))); body.appendChild(section('약속', list)); }
    if (!body.children.length) body.appendChild(el('p', 'mbm-hint', '아직 적힌 게 없어요. 미트볼 4가 답을 읽으면 채워져요.'));
    root.appendChild(body);
    dock(root);
}

let mounted = false, cardOn = false;
// on: 「📊 상태 화면 단추」 (the menu button and the card) · note: 「🧾 바뀐 것 한 줄」 — either one listens to Meatball 4
export function mount(on, note = false) {
    const want = !!on && !!globalThis.Meatball, listen = (!!on || !!note) && !!globalThis.Meatball;
    cardOn = want;
    notes();
    document.getElementById('mbm-hud-launch')?.remove();
    if (want) {
        document.getElementById('extensionsMenu')?.insertAdjacentHTML('beforeend', '<div id="mbm-hud-launch" class="list-group-item flex-container flexGap5 interactable" tabindex="0"><span>📊</span><span>지금 상태</span></div>');
        document.getElementById('mbm-hud-launch')?.addEventListener('click', openStatus);
    }
    if (listen && !mounted) { document.addEventListener('mb4:update', onUpdate); mounted = true; }
    if (!want) { dropCard(); document.querySelector('.mbm-hud')?.remove(); }
    if (!listen && mounted) { document.removeEventListener('mb4:update', onUpdate); mounted = false; pending = null; before = null; dropCard(); document.querySelector('.mbm-hud')?.remove(); }
}
export function refresh() { pending = null; before = null; dropCard(); }
export function names() { try { const s = st('scene'); return Array.isArray(s?.with) ? s.with.filter((n) => n && n !== ctx().name1) : []; } catch (e) { return []; } }
