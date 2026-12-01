// 📋 오늘 현황: what the story's current day changed — money in and out, things got and given,
// promises made and ended, people who came closer or drifted, needs running low. Worked out from the records
// already in the ledger (core/report.js), no model call. Shown in the mini window (the panel's ⋯ · 기록); loaded only when opened.
import { esc } from '../core/text.js';
import { snapshot } from '../core/hudpick.js';
import { today } from '../core/report.js';

const fmt = (n) => Number(n).toLocaleString('ko-KR');
const signed = (n) => (n > 0 ? `+${fmt(n)}` : `−${fmt(Math.abs(n))}`);
const ST = { kept: '지킴', broken: '어김', cancelled: '취소' };
// E: the engine · build(S): the same picture the panel reads ({ s, x } from panel.js gather) for a set of states
// -> the report as HTML, for the mini window's 「오늘 현황」
export function html(E, build) {
    let r = null, date = '';
    try {
        const { s, x } = build(E.states()), me = x.me ?? '';
        const b = E.dayBegin(), then = build(b.before ?? {}).s;
        date = x.date ?? '';
        r = today({ before: snapshot(then, me), now: snapshot(s, me), log: s.wallet?.log ?? [], closed: s.todo?.closed ?? [], from: b.from, day: b.day });
    } catch (e) { r = null; }
    const sec = (t, body) => (body ? `<section><h6>${t}</h6>${body}</section>` : '');
    const list = (xs) => (xs.length ? `<ul>${xs.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');
    let body = '';
    if (!r) body = '<p class="mb4-rp-none">지금은 셈할 수 없어요.</p>';
    else if (r.empty) body = '<p class="mb4-rp-none">오늘은 아직 달라진 게 없어요.</p>';
    else {
        const m = r.money;
        body = [
            sec('돈', m.rows.length ? `<p class="mb4-rp-sum"><b class="mb4-good">${m.in ? signed(m.in) : '0'}</b> 들어옴 · <b class="mb4-bad">${m.out ? signed(-m.out) : '0'}</b> 나감</p>${list(m.rows.map((l) => `<span>${esc(l.why || (l.d < 0 ? '씀' : '받음'))}</span><b class="${l.d < 0 ? 'mb4-bad' : 'mb4-good'}">${signed(l.d)}</b>`))}` : ''),
            sec('받은 것', list(r.got.map(esc))), sec('건넨 것', list(r.gave.map(esc))),
            sec('새 약속', list(r.added.map(esc))), sec('끝난 약속', list(r.closed.map((c) => `<span>${esc(c.what)}</span><small>${ST[c.st] ?? esc(c.st)}</small>`))),
            sec('사람', list(r.people.map((p) => `<span>${esc(p.who)}</span><b class="${p.tone === 'up' ? 'mb4-good' : 'mb4-bad'}">${esc(p.text)}</b>`))),
            sec('낮은 욕구', list(r.low.map((n) => `<span>${esc(n.name)}</span><b class="mb4-bad">${n.v}</b>`))),
        ].join('');
    }
    return `<div class="mb4-report">${date ? `<p class="mb4-rp-date">${esc(date)}</p>` : ''}${body}<p class="mb4-rp-hint">이야기 속 오늘 하루 동안 적힌 기록으로 셈했어요.</p></div>`;
}
