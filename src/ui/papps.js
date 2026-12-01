// The panel's app sections and rows (4.22): what each switched-on app shows on the edge panel without opening its
// window, and the one-tap things (굴리기 · OOC · 메모 더하기 · 선택지). Read from the apps' own saved data and their
// hud() / widget(); nothing is asked of a model here.
import { esc, clip } from '../core/text.js';
import { li, APP_LI } from './lico.js';

const bareText = (t) => String(t ?? '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s+/g, ' ').trim();
// the app's own status words, as one plain line ('' when it has nothing to say)
export function hudLine(E, id, S) {
    const app = E.reg.get(id);
    if (!app?.hud) return '';
    try { return (app.hud(S?.[id], E.envOf(id)) ?? []).map(bareText).filter(Boolean).join(' · '); } catch (e) { return ''; }
}
export const appIcon = (E, id, px = 13) => (APP_LI[id] ? li(APP_LI[id], px) : `<span class="mb4-emo" style="font-size:${px - 1}px">${esc(E.reg.get(id)?.icon ?? '')}</span>`);
// one row: icon · name · what it says now  (a tap opens the app's window)
export function rowHtml(E, id, name, S) {
    const line = hudLine(E, id, S);
    return `<button class="mb4-arow" data-view="app:${esc(id)}" data-app="${esc(id)}" aria-label="${esc(name)} 열기">${appIcon(E, id)}<b>${esc(name)}</b>${line ? `<span title="${esc(line)}">${esc(line)}</span>` : ''}</button>`;
}
const chip = (label, attrs, on = false) => `<button class="mb4-chipbtn${on ? ' on' : ''}" ${attrs}>${label}</button>`;
const open = (id, label) => chip(label, `data-view="app:${id}"`);
const none = (t) => `<p class="mb4-none">${t}</p>`;
// 4.24 a card with nothing to show yet is a «quiet» card: its header and its one action on a single line (no «…없어요» line)
export const QUIET = '<!--quiet-->';
const line = (ico, text, title = text) => `<div class="mb4-line" title="${esc(title)}">${li(ico, 12)}<span>${esc(text)}</span></div>`;

const BODY = {
    // 🎬 지시: what is hung up now, and the OOC switch
    director(E, env) {
        const st = env.store, cur = [['once', '다음 답'], ['scene', '이 장면'], ['always', '계속']].filter(([k]) => String(st[k] ?? '').trim());
        return `${cur.length ? cur.slice(0, 2).map(([k, w]) => `<div class="mb4-dline" title="${esc(st[k])}"><i class="mb4-chip">${w}</i><span>${esc(clip(st[k], 60))}</span></div>`).join('') : QUIET}
            <div class="mb4-qrow">${chip(`OOC ${st.ooc ? '켜짐' : '꺼짐'}`, `data-q="director:ooc" role="switch" aria-checked="${!!st.ooc}" title="다음 답을 이야기 밖(OOC) 대답으로 받아요"`, !!st.ooc)}${open('director', '지시 쓰기')}</div>`;
    },
    // 🎲 주사위: the last roll, and «굴리기»
    dice(E, env) {
        const st = env.store, r = st.roll ?? (st.hist ?? []).at(-1), app = E.reg.get('dice');
        let v = null; try { v = r ? app.hud(null, { ...env, store: { roll: r } })?.[0] : null; } catch (e) { v = null; }
        return `${r ? `<div class="mb4-dline"><b class="mb4-die-n">${esc(String(r.n))}</b><span>${esc(bareText(v) || '굴림')} <small>${r.n + (r.mod ?? 0)} / ${r.target}${st.roll ? ' · 다음 답에 반영' : ''}</small></span></div>` : QUIET}
            <div class="mb4-qrow">${chip(`${li('dices', 11)} 굴리기`, 'data-q="dice:roll"', true)}${r ? open('dice', '난이도') : ''}</div>`;
    },
    // 🔮 점집: today's fortune in one line
    fortune(E, env, S) {
        const t = hudLine(E, 'fortune', S);
        return `${t ? line('wand-sparkles', t) : QUIET}<div class="mb4-qrow">${open('fortune', t ? '점괘 보기' : '뽑기')}</div>`;
    },
    // 🌀 이야기 장치: how many are armed, and what is building up
    twist(E, env, S) {
        const on = env.cfg.on ?? {}, st = env.store, n = Object.values(on).filter(Boolean).length, t = hudLine(E, 'twist', S);
        const bits = [on.tension ? `긴장 ${st.t ?? 0}` : '', on.bomb && st.bomb?.text ? `예고 ${st.bomb.left}답 뒤` : '', on.debt && st.debt ? `빚 ${st.debt}` : ''].filter(Boolean);
        return `${n ? line('shuffle', `켠 장치 ${n}개${bits.length ? ` · ${bits.join(' · ')}` : ''}`, t) : QUIET}<div class="mb4-qrow">${open('twist', n ? '장치 고르기' : '고르기')}</div>`;
    },
    // 📝 메모: the first notes, and a box to add one
    memo(E, env) {
        const L = (Array.isArray(env.store.items) ? env.store.items : []).filter((x) => String(x?.t ?? '').trim());
        return `${L.length ? L.slice(0, 2).map((x) => `<div class="mb4-dline${x.on ? '' : ' off'}" title="${esc(x.t)}"><span>${esc(clip(x.t, 50))}</span></div>`).join('') : ''}
            <div class="mb4-qadd"><input data-qin="memo:add" maxlength="200" placeholder="메모 더하기" aria-label="메모 더하기"><button class="mb4-ib" data-q="memo:add" aria-label="메모 넣기">${li('plus', 12)}</button></div>`;
    },
    // 🎯 선택지: how many are waiting
    choices(E, env, S) {
        const t = hudLine(E, 'choices', S);
        // 4.24 shown only while the newest reply has choices (nothing to do otherwise: the card stays away)
        return t ? `${line('list-checks', `고를 것 ${t}`)}<div class="mb4-qrow">${chip('선택지 열기', 'data-view="app:choices"', true)}</div>` : '';
    },
};
// an app shown as a section: its own compact body, or (any other app the person asked a section for) its status words
// and its small card. -> the inside of the section body
export function sectionBody(E, id, S) {
    const env = E.envOf(id), app = E.reg.get(id);
    if (BODY[id]) return BODY[id](E, env, S);
    const t = hudLine(E, id, S);
    let w = ''; try { w = app?.widget ? String(app.widget(S?.[id], env) ?? '') : ''; } catch (e) { w = ''; }
    return `${t ? `<div class="mb4-line"><span>${esc(t)}</span></div>` : ''}${w ? `<div class="mb4-wg">${w}</div>` : ''}${!t && !w ? none('아직 보여 줄 게 없어요') : ''}<div class="mb4-qrow">${open(id, '열기')}</div>`;
}
// one tap on the panel. -> true when something changed (the caller saves and redraws)
export function quick(E, what, text = '') {
    const [id, act] = String(what).split(':'), app = E.reg.get(id);
    if (!app) return false;
    const env = E.envOf(id), st = env.store;
    if (id === 'dice' && act === 'roll') { app.quick?.roll?.(env, ''); return true; }
    if (id === 'director' && act === 'ooc') { st.ooc = !st.ooc; return true; }
    if (id === 'memo' && act === 'add') {
        const t = String(text ?? '').trim().slice(0, 400);
        if (!t) return false;
        if (!Array.isArray(st.items)) st.items = [];
        if (st.items.length >= 8) return 'full';
        st.items.push({ t, on: true, pin: false });
        return true;
    }
    return false;
}
