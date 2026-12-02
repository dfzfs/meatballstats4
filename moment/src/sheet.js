// The moment card. It sits IN the chat, right under the reply it belongs to (no floating window, nothing to position),
// and scrolls with the story. Built the first time it is needed; unmount() removes every trace.
import { cfg, conpack } from './cfg.js';
import { ico } from './ico.js';
import { splitMixed, isMixed } from './parse.js';
import { mascotFor } from './look.js';
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const base = new URL('..', import.meta.url).href;
// pictures come from 미트볼's own img/ folder (미트볼 순간 ships inside 미트볼 since 4.26)
const IMG = new URL('../../img/', import.meta.url).href;
let reactEl = null, kind = 'say', editing = false;
const KINDS = [['say', '말', '소리 내어 말해요'], ['act', '행동', '몸으로 해요 (말 없이)'], ['think', '속마음', '속으로만 생각해요 (상대는 못 들어요)']];
// how a line reads in the card: speech as it is, *action* slanted, (thought) muted — mine and the other person's alike (0.16)
export function mixInto(p, text) {
    for (const x of splitMixed(text)) {
        if (x.k === 'act') p.appendChild(el('span', 'mbm-act', x.t));
        else if (x.k === 'think') p.appendChild(el('span', 'mbm-think', `(${x.t})`));
        else p.appendChild(el('span', 'mbm-sp', x.t));
        p.appendChild(document.createTextNode(' '));
    }
    return p;
}
const myLine = (cls, m) => {
    if (m.kind === 'mix') return mixInto(el('p', cls), m.text);
    return el('p', `${cls}${m.kind === 'act' ? ' mbm-act' : m.kind === 'think' ? ' mbm-think' : ''}`, m.kind === 'think' ? `(${m.text})` : m.text);
};
// the other person's lines since my last one (text messages stay plain)
const theirLine = (cls, lines, plain = false) => {
    const p = el('p', cls);
    lines.forEach((m, n) => { if (n) p.appendChild(el('br')); if (!plain && (m.kind === 'mix' || isMixed(m.text))) mixInto(p, m.text); else p.appendChild(document.createTextNode(m.text)); });
    return p;
};
let root = null, pillEl = null, rowEl = null, popEl = null, popOff = null, pillSpec = null, reactSpec = null, css = null, lastLen = -1, draft = '', showLog = false, giftOpen = false, ruleOpen = false;

// ── pictures: the files in img/ are used when they load, the emoji otherwise (nothing is fetched before a card is drawn) ──
export function icon(word, emoji, px = 16) {
    const i = el('img', 'mbm-ico'); i.src = `${IMG}icons/icon_${word}.png?v=0.14.0`; i.alt = ''; i.draggable = false; i.width = px; i.height = px;
    i.addEventListener('error', () => i.replaceWith(el('span', 'mbm-ico-e', emoji)), { once: true });
    return i;
}
// The top line of every card: the mascot, then a coral tag «★ kind».
const KIND_ICO = { talk: 'talk', text: 'text', choice: 'choice', '📞': 'call', '🎲': 'roll', '✂': 'cut', '🔀': 'choice', '💬': 'talk', '📱': 'text' };
export function kindBar(bar, label, word = '', emoji = '') {
    if (conpack()) {
        const cat = el('img', 'mbm-cat'); cat.src = `${IMG}mascot_idle.webp`; cat.alt = ''; cat.draggable = false; cat.width = 20; cat.height = 20;
        cat.addEventListener('error', () => cat.remove(), { once: true });
        bar.append(cat);
    }
    const k = el('span', 'mbm-kind');
    k.appendChild(ico(KIND_ICO[word] ?? KIND_ICO[emoji] ?? 'play', 13));
    k.appendChild(document.createTextNode(label));
    bar.append(k);
}

// Where a card goes: the end of the newest message's own block, else the end of the chat.
function home() { return document.querySelector('#chat .mes.last_mes .mes_block') ?? document.querySelector('#chat .mes:last-child .mes_block') ?? document.getElementById('chat'); }
function show(n, jump = true) {
    const h = home();
    if (!h) return;
    if (n.parentElement !== h) h.appendChild(n);
    if (jump) setTimeout(() => { try { n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* older browsers */ } }, 30);
}
// Another card of ours (the status screen) that wants the same place.
export function dock(n) { show(n); }
export function undock() {}
export function mount() { if (!css) { css = el('link'); css.rel = 'stylesheet'; css.href = `${base}style.css?v=4.26.3`; document.head.appendChild(css); } }
export function unmount() { close(); pill(null); react(null); closePop(); rowEl?.remove(); rowEl = null; document.body.classList.remove('mbm-focus'); css?.remove(); css = null; }
export function close() { kind = 'say'; editing = false; ruleOpen = false; document.body.classList.remove('mbm-focus'); root?.remove(); root = null; lastLen = -1; draft = ''; showLog = false; giftOpen = false; }

// ── the ONE quiet row under the newest reply (0.16) ──
// Everything that used to be separate boxes (the «someone is waiting» card, the 📣 notice, «끼어들기», the sticker line) is
// one row of equal small chips. 미트볼 4's own «변화 n ▸» chip is taken into the same row when it is there, so the reply
// has a single line under it:  [변화 n ▸] [끼어들기] [반응 ▾]
//   pill(p):  p = null | { label?, icon?, notice?, buttons: [[text, onTap, main?, icon?]] }
//   react(p): p = null | { list: [{ pic, label, words }], onPick(words), onMore() }
export function pill(p) { pillSpec = p; drawRow(); }
export function react(p) { reactSpec = p; drawRow(); }
function closePop() { popEl?.remove(); popEl = null; popOff?.(); popOff = null; rowEl?.querySelector('.mbm-chip-react')?.setAttribute('aria-expanded', 'false'); }
const chipBtn = (text, icon, main, tap) => { const b = el('button', `mbm-chip${main ? ' mbm-chip-main' : ''}`); b.type = 'button'; if (icon) b.appendChild(ico(icon, 12)); b.appendChild(el('span', '', text)); b.addEventListener('click', (e) => { e.stopPropagation(); tap(e); }); return b; };
function drawRow() {
    closePop();
    const h = home(), p = pillSpec, r = reactSpec;
    // 미트볼 4's label box goes back to where it lives before the row is rebuilt
    const old = rowEl, mb4 = old?.querySelector(':scope > .mb4-msg');
    if (mb4) old.before(mb4);
    old?.remove(); rowEl = null;
    if (!h || (!p && !r)) return;
    rowEl = el('div', 'mbm mbm-acts');
    const theirs = h.querySelector(':scope > .mb4-msg');
    if (theirs) rowEl.appendChild(theirs);                             // «변화 n ▸» first, in the same line
    if (p?.label) { const t = el('span', 'mbm-acts-t'); if (p.icon) t.appendChild(ico(p.icon, 12)); t.appendChild(el('span', '', p.label)); rowEl.appendChild(t); }
    for (const [text, tap, main, icon] of p?.buttons ?? []) rowEl.appendChild(chipBtn(text, icon, main, tap));
    if (r) {
        const b = chipBtn('반응', 'react', false, () => (popEl ? closePop() : openPop(b, r)));
        b.classList.add('mbm-chip-react'); b.appendChild(ico('down', 10)); b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
        b.title = '고르면 내 반응으로 다음 답이 이어져요';
        rowEl.appendChild(b);
    }
    if (p?.notice) { const n = el('span', 'mbm-acts-n'); n.appendChild(ico('notice', 11)); n.appendChild(el('span', '', p.notice)); rowEl.appendChild(n); }
    h.appendChild(rowEl);
    if (p && !p.quiet) setTimeout(() => { try { rowEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* older browsers */ } }, 30);
}
// 미트볼 4 draws its label box after us sometimes: it is taken into the row then (called by 미트볼 4, or on our next draw)
export function adoptLabels() { const h = home(), box = h?.querySelector(':scope > .mb4-msg'); if (rowEl?.isConnected && box) rowEl.prepend(box); }
// «반응 ▾»: every reaction with its caption (and its 미트볼콘 picture when the pack is installed), «직접 쓰기», and one line that says what a tap does
function openPop(anchor, r) {
    popEl = el('div', 'mbm mbm-pop'); popEl.setAttribute('role', 'menu'); popEl.setAttribute('aria-label', '반응 고르기');
    popEl.appendChild(el('p', 'mbm-pop-h', '고르면 내 반응으로 다음 답이 이어져요 (AI 추가 호출 없음)'));
    popEl.appendChild(stickers(r.list, (w) => { closePop(); r.onPick(w); }, () => { closePop(); r.onMore(); }));
    rowEl.appendChild(popEl);
    anchor.setAttribute('aria-expanded', 'true');
    const away = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !popEl?.contains(e.target) && !anchor.contains(e.target)) closePop(); };
    const t = setTimeout(() => { document.addEventListener('click', away); document.addEventListener('keydown', away); }, 0);
    popOff = () => { clearTimeout(t); document.removeEventListener('click', away); document.removeEventListener('keydown', away); };
}

const KIND = { talk: ['대화', 'talk', '💬'], text: ['문자', 'text', '📱'], choice: ['갈림길', 'choice', '🔀'], call: ['통화', '', '📞'], roll: ['주사위', '', '🎲'] };
const VERDICT = { success: ['성공', 'up'], close: ['아슬아슬', 'gold'], fail: ['실패', 'down'] };
const MOOD = { neutral: ['😐', '평온'], smile: ['🙂', '미소'], joy: ['😊', '기쁨'], happy: ['😊', '기쁨'], laugh: ['😆', '웃음'], amusement: ['😄', '즐거움'], embarrassed: ['😳', '당황'], embarrassment: ['😳', '당황'], shy: ['😳', '수줍음'],
    surprised: ['😲', '놀람'], surprise: ['😲', '놀람'], thinking: ['🤔', '생각 중'], curiosity: ['🤔', '궁금'], annoyed: ['😒', '짜증'], annoyance: ['😒', '짜증'], angry: ['😠', '화남'], anger: ['😠', '화남'],
    cry: ['😢', '눈물'], sadness: ['😢', '슬픔'], sad: ['😢', '슬픔'], scared: ['😨', '겁먹음'], fear: ['😨', '겁먹음'], love: ['🥰', '설렘'], aroused: ['💓', '두근'], pain: ['😣', '아픔'] };
const moodOf = (m) => MOOD[String(m ?? '').toLowerCase()] ?? (m ? ['💭', String(m)] : MOOD.neutral);
// A framed face: its own picture when there is one, else the mascot in that mood (for people whose card has no picture either),
// else the first letter of the name.
function frame(src, name, cls = '', mood = '') {
    const f = el('div', `mbm-face ${cls}`);
    // 0.20 an emoji set for them in 미트볼 4's 🙂 얼굴 stands in for a missing picture (before the mascot and the letter)
    const emo = (() => { try { const e = globalThis.Meatball?.face?.(name)?.e; return typeof e === 'string' ? e : ''; } catch (x) { return ''; } })();
    const letter = () => { f.classList.remove('mbm-face-cat'); f.classList.toggle('mbm-face-emo', !!emo); f.replaceChildren(el('span', '', emo || (name || '?').trim().slice(0, 1))); };
    if (!src && (emo || !conpack())) { letter(); return f; }                  // no picture of their own and no 🐱 미트볼 콘팩: the first letter (no 미트볼 art)
    const url = src || `${IMG}${mascotFor(mood || 'neutral')}`;
    const i = el('img'); i.src = url; i.alt = ''; i.draggable = false;
    if (!src) f.classList.add('mbm-face-cat');
    i.addEventListener('error', letter, { once: true });
    // a 1-pixel placeholder is no picture: show the mascot instead
    if (src) i.addEventListener('load', () => { if (i.naturalWidth <= 2) { if (emo || !conpack()) { letter(); return; } f.classList.add('mbm-face-cat'); i.src = `${IMG}${mascotFor(mood || 'neutral')}`; } }, { once: true });
    f.appendChild(i);
    return f;
}
// v: { type, who, log, options, turn, max, busy, ended, question, user, mood, face, faceOf, gift }   h: { say, finish, leave, hide }
export function draw(v, h) {
    if (!v) { close(); return; }
    const fresh = !root?.isConnected;
    if (!root) root = el('div');
    else draft = root.querySelector('.mbm-inrow > textarea')?.value ?? draft;   // (the input box, never a ✏️ 고치기 box above it)
    root.className = `mbm mbm-card mbm-${v.type}${fresh ? ' mbm-in' : ''}`;
    root.replaceChildren();

    // one thin bar: what this is, how far along, close
    const bar = el('div', 'mbm-bar'), pick = v.type === 'choice' || v.type === 'roll';
    kindBar(bar, KIND[v.type][0], KIND[v.type][1], KIND[v.type][2]);
    if (!pick) bar.appendChild(el('span', 'mbm-turn', v.max > 0 ? `${Math.min(v.turn + 1, v.max)} / ${v.max}` : `${v.turn + 1}번째`));   // (0.16: no limit unless the person set one)
    const x = el('button', 'mbm-x'); x.appendChild(ico('x', 13)); x.type = 'button'; x.title = '잠깐 접기 (다시 열 수 있어요)'; x.setAttribute('aria-label', '접기');
    x.addEventListener('click', h.hide);
    const tail = []; for (let i = v.log.length - 1; i >= 0 && !v.log[i].me; i--) tail.unshift(v.log[i]);   // what they said since my last line
    const lastMe = [...v.log].reverse().find((m) => m.me);
    const many = (v.cast?.length ?? 0) > 1, whoOf = (m) => m.who || v.who;
    const moodNow = (n) => [...v.log].reverse().find((m) => !m.me && whoOf(m) === n)?.mood || 'neutral';
    if (v.meter != null) {                                            // how the talk is going: five dots, filled as they warm to me
        const w = el('span', 'mbm-warm'); w.title = `분위기 ${v.meter} / 5`; w.setAttribute('aria-label', w.title);
        for (let k = 0; k < 5; k++) w.appendChild(el('i', k < v.meter ? 'on' : ''));
        bar.appendChild(w);
    }
    if (many && v.type !== 'text') {                                  // everyone in the scene, small, the ones who just spoke ringed
        const row = el('span', 'mbm-cast'), now = new Set(tail.map(whoOf));
        for (const n of v.cast) { const f = frame(v.faceBy(n, moodNow(n), 0), n, `mbm-face-xs${now.has(n) ? ' mbm-now' : ''}`, moodNow(n)); f.title = n; row.appendChild(f); }
        bar.appendChild(row);
    }
    bar.appendChild(x);
    root.appendChild(bar);

    if (pick) {
        root.appendChild(el('p', 'mbm-q', v.question));
        if (v.rolled) {                                               // the die, for a moment, before the story writes the outcome
            const [word, tone] = VERDICT[v.rolled.verdict] ?? VERDICT.fail, d = el('div', `mbm-die mbm-t-${tone}`);
            d.append(el('span', 'mbm-die-n', String(v.rolled.n)), el('b', '', word), el('small', '', v.rolled.what));
            root.appendChild(d);
        }
    }
    else if (v.type === 'text' || v.watch) {
        const log = el('div', 'mbm-thread');
        v.log.forEach((m, i) => {
            const row = el('div', `mbm-msg${m.me ? ' mbm-mine' : ''}${i >= lastLen && lastLen >= 0 ? ' mbm-new' : ''}`);
            if (!m.me) row.appendChild(frame(v.faceOf(m, i), whoOf(m), 'mbm-face-s', m.mood));
            const bub = el('div', 'mbm-bubble');
            if (!m.me && (many || v.watch) && (i === 0 || v.log[i - 1].me || whoOf(m) !== whoOf(v.log[i - 1]))) bub.appendChild(el('b', 'mbm-bub-who', whoOf(m)));   // 0.21 who says it, when several do
            if (v.watch && v.type !== 'text' && isMixed(m.text)) mixInto(bub, m.text); else bub.appendChild(document.createTextNode(m.text));
            row.appendChild(bub); log.appendChild(row);
        });
        if (v.busy) { const row = el('div', 'mbm-msg'); const t = el('div', 'mbm-bubble mbm-typing'); t.append(el('i'), el('i'), el('i')); row.append(frame(v.face, v.who, 'mbm-face-s', v.mood), t); log.appendChild(row); }
        if (!v.log.length) log.appendChild(el('p', 'mbm-hint', v.watch ? `▶ 이어 보기를 누르면 ${(v.cast ?? [v.who]).join(', ')}의 대화가 시작돼요.` : `${v.who}에게 보낼 문자를 써 보세요.`));
        root.appendChild(log);
        setTimeout(() => { log.scrollTop = log.scrollHeight; }, 0);
    } else {
        // face to face: the face on the left, the line being said on the right — one line at a time
        // everything before my last line stays in the card as a small box that scrolls (newest at the bottom)
        const earlier = v.log.slice(0, Math.max(0, v.log.length - tail.length - (lastMe ? 1 : 0)));
        if (earlier.length) {
            const hist = el('div', 'mbm-hist');
            for (const m of earlier) {
                const p = el('p', m.me ? 'mbm-h-me' : ''); p.appendChild(el('b', '', `${m.me ? '나' : whoOf(m)} `));
                if (m.give) { const g = el('span', 'mbm-gift'); g.append(ico('gift', 11), document.createTextNode(m.give)); p.appendChild(g); }
                if (m.kind === 'act') p.appendChild(el('span', 'mbm-act', m.text)); else if (m.kind === 'think') p.appendChild(el('span', 'mbm-think', `(${m.text})`)); else if (m.kind === 'mix' || (!m.me && isMixed(m.text))) mixInto(p, m.text); else p.appendChild(document.createTextNode(m.text));
                hist.appendChild(p);
            }
            root.appendChild(hist); setTimeout(() => { hist.scrollTop = hist.scrollHeight; }, 0);
        }
        // what I just said comes first (my face on the right), then their answer under it: the order it happened in
        if (lastMe) {
            const mine = el('div', 'mbm-scene mbm-scene-me');
            mine.appendChild(frame(v.myFace, v.user, 'mbm-face-m', v.myMood || 'neutral'));
            const box = el('div', 'mbm-say');
            if (lastMe.give) { const g = el('span', 'mbm-gift mbm-gift-me'); g.append(ico('gift', 12), document.createTextNode(lastMe.give)); box.appendChild(g); }
            if (lastMe.text) box.appendChild(myLine('mbm-line', lastMe));
            mine.appendChild(box);
            root.appendChild(mine);
        }
        const fresh2 = lastLen >= 0 && v.log.length > lastLen, past = false;   // the «지난 대사» switch is gone: the box above is always there
        const pastLink = () => { const t = el('button', 'mbm-link', showLog ? '지난 대사 접기' : '지난 대사'); t.type = 'button'; t.addEventListener('click', () => { showLog = !showLog; draw(v, h); }); return t; };
        // what they said since my last line, one block per speaker (several people: up to three, each with their own face)
        const groups = [];
        for (const m of tail) { const g = groups[groups.length - 1]; if (g && g.who === whoOf(m)) g.lines.push(m); else groups.push({ who: whoOf(m), lines: [m] }); }
        if (!many || !groups.length || v.busy) {
            const scene = el('div', `mbm-scene${fresh2 ? ' mbm-new' : ''}`);
            const f = frame(v.face, v.who, '', v.mood);
            if (v.type === 'call') { const bd = el('span', 'mbm-badge'); bd.appendChild(ico('call', 11)); f.appendChild(bd); }
            scene.appendChild(f);
            const say = el('div', 'mbm-say');
            const name = el('div', 'mbm-name');
            if (v.whoEdit && h.rename) { const chip = el('button', 'mbm-who', `${v.who} `); chip.appendChild(ico('edit', 11)); chip.type = 'button'; chip.title = '누구에게 말할지 바꾸기'; chip.addEventListener('click', h.rename); name.appendChild(chip); }
            else name.appendChild(el('b', '', many && v.busy ? v.cast.join(', ') : v.who));
            if (tail.length && !many) { const [, word] = moodOf(v.mood); name.appendChild(el('span', 'mbm-mood', word)); }
            if (past) name.appendChild(pastLink());
            say.appendChild(name);
            if (v.busy) { const t = el('p', 'mbm-typing'); t.append(el('i'), el('i'), el('i')); say.appendChild(t); }
            else if (tail.length) say.appendChild(theirLine('mbm-line', tail));
            else say.appendChild(el('p', 'mbm-hint mbm-first', v.hook ? '첫 말을 쓰면 대화가 시작돼요.' : '먼저 말을 걸어 보세요.'));
            if (v.gift) { const g = el('span', 'mbm-gift'); g.append(ico('gift', 12), document.createTextNode(v.gift)); say.appendChild(g); }
            scene.appendChild(say);
            root.appendChild(scene);
        } else {
            groups.forEach((g, gi, arr) => {
                const mood = g.lines[g.lines.length - 1].mood || 'neutral', scene = el('div', `mbm-scene mbm-scene-c${fresh2 ? ' mbm-new' : ''}`);
                const f = frame(v.faceBy(g.who, mood, v.log.length), g.who, 'mbm-face-c', mood);
                if (v.type === 'call') { const bd = el('span', 'mbm-badge'); bd.appendChild(ico('call', 11)); f.appendChild(bd); }
                scene.appendChild(f);
                const say = el('div', 'mbm-say'), name = el('div', 'mbm-name'), [, word] = moodOf(mood);
                name.append(el('b', '', g.who), el('span', 'mbm-mood', word));
                if (gi === 0 && past) name.appendChild(pastLink());
                say.append(name, theirLine('mbm-line', g.lines));
                if (gi === arr.length - 1 && v.gift) { const g2 = el('span', 'mbm-gift'); g2.append(ico('gift', 12), document.createTextNode(v.gift)); say.appendChild(g2); }
                scene.appendChild(say);
                root.appendChild(scene);
            });
        }
    }
    lastLen = v.log.length;

    if (v.rolled) { show(root, false); lastLen = v.log.length; return; }
    if (v.ended) {
        if (v.meter != null) { const d = v.meter - (v.warm0 ?? v.meter); root.appendChild(el('p', `mbm-hint mbm-trend${d > 0 ? ' mbm-t-up' : d < 0 ? ' mbm-t-down' : ''}`, `분위기: ${d > 0 ? '좋아짐 ↑' : d < 0 ? '나빠짐 ↓' : '그대로'}`)); }
        const done = el('button', 'mbm-btn mbm-btn-main mbm-wide', '이야기로 돌아가기'); done.appendChild(ico('right', 13)); done.type = 'button';
        done.addEventListener('click', h.finish);
        root.appendChild(done);
    } else {
        const talky = v.type === 'talk' || v.type === 'text' || v.type === 'call';
        if (editing && talky && !v.busy) {                             // ✏️ every line of this talk, mine and theirs: change it or take it out
            const box = el('div', 'mbm-edit');
            v.log.forEach((m, i) => {
                const r = el('div', 'mbm-edit-r'); r.appendChild(el('small', '', m.me ? '나' : whoOf(m)));
                const t = el('textarea'); t.rows = 1; t.value = m.text; t.setAttribute('aria-label', '대사 고치기');
                t.addEventListener('change', () => h.edit?.(i, t.value)); t.addEventListener('keydown', (e) => e.stopPropagation());
                const x = el('button', 'mbm-x'); x.appendChild(ico('x', 12)); x.type = 'button'; x.title = '이 줄 지우기'; x.setAttribute('aria-label', '이 줄 지우기'); x.addEventListener('click', () => h.del?.(i));
                r.append(t, x); box.appendChild(r);
            });
            if (!v.log.length) box.appendChild(el('p', 'mbm-hint', '아직 고칠 대사가 없어요.'));
            root.appendChild(box);
        }
        if (v.bookHint && talky && h.openBook) {                       // 미트볼 4's 📘 설정집 is on but empty: one small line, once
            const hint = el('div', 'mbm-bookhint'); hint.append(ico('book', 12), el('span', '', '설정집을 만들어 두면 대화 모드 캐릭터가 설정을 더 잘 따라요'));
            const go = el('button', 'mbm-chip', '설정집 열기'); go.type = 'button'; go.addEventListener('click', h.openBook);
            const no = el('button', 'mbm-link', '괜찮아요'); no.type = 'button'; no.addEventListener('click', h.skipBook);
            hint.append(go, no); root.appendChild(hint);
        }
        const opts = el('div', 'mbm-opts');
        v.options.forEach((o, n) => { const b = el('button', 'mbm-opt'); b.append(el('i', 'mbm-opt-n', String(n + 1)), el('span', '', o)); b.type = 'button'; b.title = o; b.disabled = !!v.busy; b.addEventListener('click', () => h.say(o)); opts.appendChild(b); });
        if (v.options.length && (v.type === 'choice' || cfg().opts !== false)) root.appendChild(opts);   // 0.20: 선택지 can be switched off for talks (a 갈림길 always shows its choices)
        else if (cfg().opts !== false && v.hook && h.suggest && !v.busy && !v.log.some((m) => m.me)) { const b = el('button', 'mbm-chip mbm-suggest'); b.append(ico('bulb', 12), el('span', '', '선택지 받기')); b.type = 'button'; b.addEventListener('click', h.suggest); root.appendChild(b); }
        const row = el('div', 'mbm-row');
        if (v.giving) {                                               // what I am about to hand over with my next line
            const chip = el('div', 'mbm-giving'); { const g = el('span', 'mbm-gift'); g.append(ico('gift', 12), document.createTextNode(`${v.giving} 건네기`)); chip.appendChild(g); }
            const no = el('button', 'mbm-link', '취소'); no.type = 'button'; no.addEventListener('click', () => h.give('')); chip.appendChild(no);
            root.appendChild(chip);
        } else if (giftOpen && v.items?.length) {
            const chips = el('div', 'mbm-opts mbm-chips mbm-bag');
            for (const it of v.items) { const b = el('button', 'mbm-opt', it); b.type = 'button'; b.addEventListener('click', () => { giftOpen = false; h.give(it); }); chips.appendChild(b); }
            root.appendChild(chips);
        }
        const ta = el('textarea'); ta.rows = 2;
        const grow = () => { ta.style.height = ''; const need = ta.scrollHeight + 2; if (need > ta.offsetHeight + 2) ta.style.height = `${Math.min(260, need)}px`; };   // the box is as tall as the two rows of buttons; it grows only for a long line
        ta.addEventListener('input', grow); setTimeout(grow, 0); ta.placeholder = v.type === 'choice' ? '다르게 하기 (직접 쓰기)' : v.type === 'roll' ? '다른 방법 (직접 쓰기)' : v.giving ? '건네며 할 말 (안 써도 돼요)' : v.type === 'talk' ? '직접 쓰기 · *행동* (속마음)도 섞어 쓸 수 있어요' : '직접 쓰기'; ta.value = draft; ta.disabled = !!v.busy;
        ta.setAttribute('aria-label', '직접 쓰기');
        if (v.type === 'talk' && !v.giving && kind !== 'say') ta.placeholder = kind === 'act' ? '무엇을 할까요?' : '속으로 하는 생각';
        // 0.17 — the input: a wide box, and beside it ONE small pad of two rows × three columns
        //   row 1  건네기 · 고치기 · 소설에 맡기기   (icons; the name is the tooltip and the aria-label)
        //   row 2  넣기 · 보내기 (two columns wide, filled)
        // A narrow card (a phone) stacks: the box on top, the five buttons in one row under it. Never a thin tall box.
        const lastMine = talky && v.log.length && v.log[v.log.length - 1].me;
        const sendWord = () => (v.watch ? '이어 보기' : lastMine && !ta.value.trim() && !v.giving ? '답 받기' : '보내기');
        const send = el('button', 'mbm-btn mbm-btn-main mbm-send'); send.type = 'button'; send.disabled = !!v.busy;
        const sendT = el('span', '', sendWord()); send.append(sendT, ico('send', 13));
        send.title = lastMine ? '빈 칸으로 누르면 답만 받아요 (Enter)' : '보내기 (Enter)';
        ta.addEventListener('input', () => { sendT.textContent = sendWord(); });
        const fire = (hold = false) => { if (v.watch) { if (!hold) h.say('', 'say'); return; } const t = ta.value.trim(); if (!t && !v.giving) { if (lastMine && !hold) h.say('', 'say'); return; } draft = ''; ta.value = ''; h.say(t, 'say', { hold }); };
        const iconBtn = (name, label, on) => { const b = el('button', `mbm-btn mbm-ib${on ? ' on' : ''}`); b.type = 'button'; b.appendChild(ico(name, 15)); b.title = label; b.setAttribute('aria-label', label); return b; };
        // «넣기»: my line goes in without calling the AI — stack a few, then «보내기» (or «답 받기») asks for the answer
        let holdBtn = null;
        if (talky && !v.watch) { holdBtn = el('button', 'mbm-btn mbm-hold', '넣기'); holdBtn.type = 'button'; holdBtn.disabled = !!v.busy; holdBtn.title = 'AI 답 없이 내 말만 넣어요'; holdBtn.addEventListener('click', () => fire(true)); }
        let editBtn = null;
        if (talky) { editBtn = iconBtn(editing ? 'check' : 'edit', editing ? '다 고쳤어요' : '고치기', editing); editBtn.dataset.b = 'edit'; editBtn.disabled = !!v.busy || !v.log.length; editBtn.setAttribute('aria-pressed', String(editing)); editBtn.addEventListener('click', () => { editing = !editing; draw(v, h); }); }
        send.addEventListener('click', () => fire(false));
        let bagBtn = null;
        if (talky || v.items?.length) {
            const can = !!v.items?.length && !v.giving && !v.busy;
            bagBtn = iconBtn('gift', can || v.giving ? '건네기' : '건넬 물건이 없어요', giftOpen); bagBtn.dataset.b = 'gift'; bagBtn.disabled = !can; bagBtn.setAttribute('aria-expanded', String(giftOpen));
            bagBtn.addEventListener('click', () => { giftOpen = !giftOpen; draw(v, h); });
        }
        ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); fire(false); } e.stopPropagation(); });
        const leaveWord = v.log.some((m) => m.me) || (v.watch && v.log.length) ? '여기까지 하고 이야기로' : '소설에 맡기기';
        const leave = iconBtn('book', leaveWord); leave.dataset.b = 'leave'; leave.disabled = !!v.busy;
        leave.addEventListener('click', h.leave);
        const pad = el('div', 'mbm-pad'), r1 = el('div', 'mbm-pad-r mbm-pad-i'), r2 = el('div', 'mbm-pad-r mbm-pad-m');
        r1.append(...[bagBtn, editBtn, leave].filter(Boolean)); r2.append(...[holdBtn, send].filter(Boolean));
        pad.dataset.n = String(r1.children.length + r2.children.length);
        pad.append(r1, r2);
        row.classList.add('mbm-inrow');
        row.append(ta, pad);
        const wrap = el('div', 'mbm-in-w'); wrap.appendChild(row);
        // 0.19 📝 지시: for this person and for every talk (saved), opened from a small chip under the input
        if (talky && h.rule) {
            const foot = el('div', 'mbm-keys-r'), n = [v.rule?.all, v.rule?.mine].filter((x) => String(x ?? '').trim()).length;
            const rb = el('button', `mbm-chip mbm-rulechip${ruleOpen ? ' on' : ''}${n ? ' set' : ''}`); rb.type = 'button'; rb.setAttribute('aria-expanded', String(ruleOpen));
            rb.append(ico('write', 12), el('span', '', n ? `지시 ${n}` : '지시'));
            rb.title = '이 대화를 어떻게 했으면 하는지 적어 둬요 (말투 · 하지 말 것 · 챙길 것)';
            rb.addEventListener('click', () => { ruleOpen = !ruleOpen; draw(v, h); });
            foot.append(el('p', 'mbm-hint mbm-keys', 'Enter 보내기 · Shift+Enter 줄바꿈'), rb);
            wrap.appendChild(foot);
            if (ruleOpen) {
                const box = el('div', 'mbm-rules');
                const field = (scope, label, val, ph) => {
                    const f = el('label', 'mbm-rule'), t = el('textarea'); t.rows = 2; t.value = val ?? ''; t.placeholder = ph; t.maxLength = 600;
                    t.addEventListener('keydown', (e) => e.stopPropagation());
                    const save = el('button', 'mbm-chip', '저장'); save.type = 'button'; save.addEventListener('click', () => h.rule(scope, t.value));
                    f.append(el('b', '', label), t, save); return f;
                };
                box.append(field('mine', `${v.who}에게만`, v.rule?.mine, '예: 존댓말로, 장난스럽게, 내 컨디션을 먼저 물어봐'), field('all', '모든 대화', v.rule?.all, '예: 대사는 짧게, 사투리 쓰지 않기'));
                box.appendChild(el('p', 'mbm-hint', '다음 턴부터 따라요. 비우고 저장하면 지워져요.'));
                wrap.appendChild(box);
            }
        } else wrap.appendChild(el('p', 'mbm-hint mbm-keys', 'Enter 보내기 · Shift+Enter 줄바꿈'));
        if (v.watch) { ta.hidden = true; row.classList.add('mbm-watchrow'); wrap.querySelector('.mbm-keys').textContent = '👀 관전 중 · 이어 보기를 누를 때마다 다음 대사가 와요'; }
        root.appendChild(wrap);
    }
    show(root, fresh || !v.busy);
    document.body.classList.add('mbm-focus');          // Meatball 4's strip and labels step back while a moment is open
}

// Opening one by hand: who, and face to face or by text.
export function ask({ names = [], fallback = '', onPick }) {
    close();
    root = el('div', `mbm mbm-card mbm-in`);
    const bar = el('div', 'mbm-bar'); kindBar(bar, '순간 열기');
    const x = el('button', 'mbm-x'); x.appendChild(ico('x', 13)); x.type = 'button'; x.setAttribute('aria-label', '닫기'); x.addEventListener('click', close);
    bar.appendChild(x); root.appendChild(bar);
    const row = el('div', 'mbm-row');
    const input = el('input'); input.type = 'text'; input.placeholder = '누구와?'; input.value = names[0] ?? fallback; input.setAttribute('aria-label', '이름');
    input.addEventListener('keydown', (e) => e.stopPropagation());
    row.appendChild(input);
    for (const [type, label] of [['talk', '말 걸기'], ['text', '문자 보내기'], ...(cfg().call ? [['call', '전화 걸기']] : [])]) { const b = el('button', 'mbm-btn mbm-btn-main'); b.append(ico(type, 13), el('span', '', label)); b.type = 'button'; b.addEventListener('click', () => { const n = input.value.trim(); if (!n) return; close(); onPick(type, n); }); row.appendChild(b); }
    root.appendChild(row);
    if (names.length > 1) { const chips = el('div', 'mbm-opts mbm-chips'); for (const n of names) { const b = el('button', 'mbm-chip', n); b.type = 'button'; b.addEventListener('click', () => { input.value = n; }); chips.appendChild(b); } root.appendChild(chips); }
    // 0.21 🎭 인물끼리: two or more characters talk; the person speaks as one of them, or only watches
    const more = el('button', 'mbm-link mbm-crowdlink', '🎭 인물끼리 대화'); more.type = 'button';
    more.addEventListener('click', () => { more.remove(); root.appendChild(castPicker(names, onPick)); });
    root.appendChild(more);
    show(root);
}
function castPicker(names, onPick) {
    const box = el('div', 'mbm-castpick'), picked = [], me = { as: '', watch: true };
    const who = el('div', 'mbm-opts mbm-chips'), mine = el('div', 'mbm-opts mbm-chips'), go = el('div', 'mbm-row');
    const add = el('input'); add.type = 'text'; add.placeholder = '이름 더하기'; add.setAttribute('aria-label', '대화할 사람 더하기');
    add.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const t = add.value.trim(); if (t && !picked.includes(t)) { picked.push(t); if (!names.includes(t)) names = [...names, t]; } add.value = ''; paint(); } });
    const paint = () => {
        who.replaceChildren(...names.map((n) => { const b = el('button', `mbm-chip${picked.includes(n) ? ' on' : ''}`, n); b.type = 'button'; b.setAttribute('aria-pressed', String(picked.includes(n))); b.addEventListener('click', () => { const i = picked.indexOf(n); if (i >= 0) { picked.splice(i, 1); if (me.as === n) { me.as = ''; me.watch = true; } } else picked.push(n); paint(); }); return b; }));
        const opt = (label, as, watch) => { const on = me.as === as && me.watch === watch; const b = el('button', `mbm-chip${on ? ' on' : ''}`, label); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.addEventListener('click', () => { me.as = as; me.watch = watch; paint(); }); return b; };
        mine.replaceChildren(opt('👀 관전', '', true), opt('나로 끼기', '', false), ...picked.map((n) => opt(`${n} 맡기`, n, false)));
        const talkers = picked.filter((n) => n !== me.as), ok = talkers.length >= (me.watch ? 2 : 1);
        go.replaceChildren(...[['talk', '대화'], ['text', '단톡']].map(([type, label]) => { const b = el('button', 'mbm-btn mbm-btn-main'); b.append(ico(type, 13), el('span', '', label)); b.type = 'button'; b.disabled = !ok; b.addEventListener('click', () => { close(); onPick(type, talkers[0], { cast: talkers, as: me.as, watch: me.watch }); }); return b; }));
        hint.textContent = ok ? (me.watch ? '인물들끼리 말해요. ▶ 이어 보기로 다음 대사를 받아요.' : me.as ? `내가 ${me.as}(으)로 말해요.` : '나도 같이 끼어서 말해요.') : (me.watch ? '관전하려면 말할 사람을 둘 이상 골라 주세요.' : '나 말고 말할 사람을 한 명 이상 골라 주세요.');
    };
    const hint = el('p', 'mbm-hint');
    box.append(el('b', 'mbm-castpick-h', '누가 말할까요?'), who, add, el('b', 'mbm-castpick-h', '나는'), mine, go, hint);
    paint();
    return box;
}

// A short list to pick one from (the quoted lines of a reply, when they cannot be underlined in the text itself).
export function pickList({ title, items = [], onPick, onCancel }) {
    close();
    root = el('div', `mbm mbm-card mbm-in`);
    const bar = el('div', 'mbm-bar'); kindBar(bar, '끼어들기', '', '✂');
    const x = el('button', 'mbm-x'); x.appendChild(ico('x', 13)); x.type = 'button'; x.setAttribute('aria-label', '닫기'); x.addEventListener('click', () => { close(); onCancel?.(); });
    bar.appendChild(x); root.appendChild(bar);
    root.appendChild(el('p', 'mbm-q', title));
    const opts = el('div', 'mbm-opts');
    items.forEach((t, k) => { const b = el('button', 'mbm-opt'); b.append(el('i', 'mbm-opt-n', String(k + 1)), el('span', '', t)); b.title = t; b.type = 'button'; b.addEventListener('click', () => { close(); onPick(k); }); opts.appendChild(b); });
    root.appendChild(opts);
    show(root);
}

// ── reactions: labelled options (0.16). list: [{ pic ('' without 🐱 미트볼 콘팩), label, words }] ──
// Every option has its caption; the 미트볼콘 picture sits beside it only when the pack is installed. «직접 쓰기» asks for one word.
export function stickers(list, onPick, onMore) {
    const row = el('div', 'mbm-stk');
    for (const it of list) {
        const { pic, label, words } = Array.isArray(it) ? { pic: it[0], label: it[1], words: it[2] } : it;
        const b = el('button', `mbm-stk-b${pic ? ' mbm-stk-pic' : ''}`); b.type = 'button'; b.setAttribute('role', 'menuitem');
        if (pic) { const i = el('img'); i.src = `${IMG}meatcon/${pic}.webp`; i.alt = ''; i.width = 28; i.height = 28; i.draggable = false; i.loading = 'lazy'; i.addEventListener('error', () => i.remove(), { once: true }); b.appendChild(i); }
        b.appendChild(el('span', '', label));
        b.addEventListener('click', (e) => { e.stopPropagation(); onPick(words); }); row.appendChild(b);
    }
    const more = el('button', 'mbm-stk-b mbm-stk-more'); more.type = 'button'; more.setAttribute('role', 'menuitem'); more.append(ico('write', 12), el('span', '', '직접 쓰기'));
    more.addEventListener('click', (e) => { e.stopPropagation(); onMore(); });
    row.appendChild(more);
    return row;
}
