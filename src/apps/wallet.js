// 💰 Wallet: money and belongings of the user's character. The classifier reports what happened; the code does the sums.
// Ported from the second generation's rule book (cash · buy · sell · work, "not enough money" refused, items with
// counts, the bag grouped by kind) and the first generation's money tab (a usual meal price, wages, regular income
// and costs, debts with a due day, a rough real-money equivalent).
import { clip } from '../core/text.js';
import { tick, newClock } from '../core/clock.js';
import { esc, card, hint, acts, val, pill } from '../ui/kit.js';
import { li } from '../ui/lico.js';

// the amount before «|»: «-12000», «−12,000», «-₩12,000», «-$20», «-1만 2천원», «+1.2만», «=3억» -> { sign, n } | null
const UNIT = { 억: 1e8, 만: 1e4, 천: 1e3 };
export const num = (v) => {
    const s = String(v).split('|')[0].replace(/[−–]/g, '-').replace(/[,\s₩$€£¥원]/g, '');
    const m = s.match(/^([=+-])?((?:\d+(?:\.\d+)?(?:억|만|천)?)+)/);
    if (!m) return null;
    let n = 0;
    for (const [, d, u] of m[2].matchAll(/(\d+(?:\.\d+)?)(억|만|천)?/g)) n += +d * (UNIT[u] ?? 1);
    return Number.isFinite(n) ? { sign: m[1] ?? '+', n: Math.round(n * 100) / 100 } : null;
};
// 4.26.3 a loan's money line carries the loan's id («#loan:…» when borrowed, «#repay:…» when paid back): the loan counts
// only while that line is still in the chat, so swiping the reply away takes the loan (or its repayment) with it
const LOAN_MARK = /\s*#(loan|repay):([a-z0-9]+)\s*$/i;
const why = (v) => { const i = String(v).indexOf('|'); return i < 0 ? '' : clip(String(v).slice(i + 1).replace(LOAN_MARK, ''), 40); };
const fmt = (n) => Number(n).toLocaleString('en-US');
const signed = (n) => `${n < 0 ? '−' : '+'}${fmt(Math.abs(n))}`;
// the things themselves moved to 🎒 가방 (4.24); these stay importable from here for older code
export { itemOf, kindOf, findItem } from './bag.js';
const EVERY = { day: 1, week: 7, month: 30 }, EVERY_KO = { day: '매일', week: '매주', month: '매달' };

// Regular income and costs, counted from the scene's day (no reader line, no call): [{ name, amount, every, from }]
export function regularTotal(st, day) {
    if (day == null) return 0;
    return (Array.isArray(st.regular) ? st.regular : []).reduce((sum, r) => sum + (Number(r.amount) || 0) * Math.max(0, Math.floor((day - (r.from ?? day)) / (EVERY[r.every] ?? 30))), 0);
}
const dayOf = (env) => env.peek?.('scene')?.day ?? null;
export const cashOf = (S, env) => S.cash + regularTotal(env.store, dayOf(env));
// a loan made before 4.26.3 has no id and keeps its own «paid» flag
const openLoans = (st, S) => (Array.isArray(st.loans) ? st.loans : []).filter((l) => l && (l.id ? S?.loan?.[l.id] === 'loan' : !l.paid));
// what a loan comes to now: simple interest per 30 story days since it was taken (rate in %, 0 = none)
export const owedNow = (l, day) => { const r = Number(l?.rate) || 0, from = l?.from ?? day; return r > 0 && day != null && from != null ? Math.round(l.owed * (1 + (r / 100) * Math.max(0, Math.floor((day - from) / 30)))) : l.owed; };
// the amount is known only once the person set «처음 가진 돈» or the story stated a total («=300»): before that,
// spending is only counted, never judged «not enough» (a story where money was never set would else hear «broke»)
const known = (S, env) => (env?.store?.startCash !== undefined && env?.store?.startCash !== '' && env?.store?.startCash !== null) || !!S?.total;
const unitOf = (env) => (env.store.unit ? ` ${env.store.unit}` : '');

export default {
    api: 1,
    id: 'wallet',
    name: '지갑',
    icon: '💰',
    color: '#f4a261',
    cost: 'low',
    desc: '돈을 코드가 세어서, 없는 돈을 쓰지 않게 해요. 물건은 🎒 가방 앱이 따로 세요.',
    keys: [
        { id: 'cash', line: 'cash: +50 | why / -20 | why / =300 (total stated)' },
    ],
    watch: ['time', 'date'],   // the story's day, so regular income counts when a spend is judged (only while the scene app is on)
    rules: (env) => [`cash is only about ${env.user || 'the user character'}'s own money. Numbers only when the text gives them.`],
    start: (env) => ({ cash: Number(env.store.startCash) || 0, log: [], short: [], clock: newClock(), loan: {} }),
    // money coming in (or a stated total) twenty times what there was: kept aside until the person confirms
    check({ k, v }, env) {
        if (k !== 'cash') return v.length <= 80;
        const x = num(v);
        if (!x) return false;
        const had = Number(env?.state?.cash);
        if (had > 0 && ((x.sign === '+' && x.n >= had * 20) || (x.sign === '=' && Math.abs(x.n - had) >= had * 20))) return 'hold';
        return true;
    },
    reduce(S, { k, v, i, watched }, env) {
        if (watched) { if (k === 'time' || k === 'date') tick(S.clock, k, v, i); return; }
        if (k === 'cash') {
            const x = num(v);
            if (!x) return;
            const mk = String(v).match(LOAN_MARK);
            if (mk) (S.loan ??= {})[mk[2]] = mk[1].toLowerCase();
            // spending more than there is is flagged; with the strict rule on it is refused (second generation)
            const had = S.cash + regularTotal(env?.store ?? {}, S.clock.day);   // what is really there: counted cash plus regular money so far
            if (x.sign === '=') S.total = true;
            if (x.sign === '-' && x.n > had && known(S, env)) {
                S.short.push({ need: x.n, had, why: why(v), i, refused: !!env?.store?.strict });
                if (S.short.length > 10) S.short.shift();
                if (env?.store?.strict) return;
            }
            const before = S.cash;
            S.cash = x.sign === '=' ? x.n : x.sign === '-' ? S.cash - x.n : S.cash + x.n;
            S.log.push({ d: S.cash - before, why: why(v), i, day: S.clock.day });
            if (S.log.length > 40) S.log.shift();
        }
    },
    stateLines: (S, env) => [`cash: ${known(S, env) ? `${cashOf(S, env)}${unitOf(env)}` : 'not set (record spending and income as usual)'}`],
    note(S, env) {
        const st = env.store, who = env.user || 'The user character', cash = cashOf(S, env), u = unitOf(env), day = dayOf(env), state = [], now = [];
        const k = known(S, env);
        if (k && (cash !== 0 || S.log.length || Number(st.startCash) || openLoans(st, S).length)) state.push(`${who} has ${fmt(cash)}${u}. No other money.`);
        if (k && cash > 0 && S.short.length) state.push(`Anything costing more than ${fmt(cash)}${u} cannot be bought outright.`);   // only once a reply has overspent
        if (Number(st.meal) > 0) state.push(`Prices: a plain meal costs about ${fmt(st.meal)}${u}; keep other prices in proportion.`);
        for (const l of openLoans(st, S).slice(0, 3)) {
            const left = l.due != null && day != null ? l.due - day : null;
            state.push(`${who} owes ${l.lender} ${fmt(owedNow(l, day))}${u}${l.item ? ` (left ${l.item} as security)` : ''}${left == null ? '' : left >= 0 ? `, due in ${left} days` : `, ${-left} days overdue`}.`);
        }
        // the story tried to spend money that is not there: say so once, for the next reply
        const s = S.short.at(-1);
        if (k && s && s.i === env.last) now.push(s.refused ? `${who} cannot afford ${s.why || 'that'} (${fmt(s.need)}${u}; has ${fmt(s.had)}${u}). It did not happen: find another way, haggle, or go without.` : `${who} could not really afford ${s.why || 'that'} (${fmt(s.need)}${u}; had ${fmt(s.had)}${u}). Do not gloss over it: it is owed, unpaid, or comes back to bite.`);
        else if (k && cash <= 0 && S.log.length) now.push(`${who} has no money left. Anything that costs money needs another way.`);
        return { state, now };
    },
    hud: (S, env) => { if (!known(S, env) && !openLoans(env.store, S).length) return S.log.length ? [`💰 ${signed(S.log.reduce((a, l) => a + l.d, 0))}`] : []; const c = cashOf(S, env), late = openLoans(env.store, S).some((l) => l.due != null && dayOf(env) != null && l.due < dayOf(env)); return [`💰 ${fmt(c)}`, ...(late ? ['⚠ 빚 연체'] : [])]; },
    chip: ({ v }) => `💰 ${v.trim().startsWith('=') ? `= ${fmt(num(v).n)}` : signed(num(v).sign === '-' ? -num(v).n : num(v).n)}`,
    widget: (S, env) => { const c = cashOf(S, env), has = known(S, env) || S.log.length > 0 || c !== 0; return has ? `<div class="mb4-money"><b>${fmt(c)}</b> <small>${esc(env.store.unit ?? '')}</small>${S.log.length ? `<span class="mb4-pill ${S.log.at(-1).d < 0 ? 'bad' : 'good'}">${signed(S.log.at(-1).d)}</span>` : ''}</div>` : '<small>아직 적힌 돈이 없어요</small>'; },
    // 💰 지갑 (4.22): money only. What is carried lives in its own window (🎒 가방, src/ui/bag.js).
    render(el, api) {
        const S = api.state(), st = api.store, env = api.env, day = dayOf(env), cash = cashOf(S, env);
        st.jobs = Array.isArray(st.jobs) ? st.jobs : [];
        st.regular = Array.isArray(st.regular) ? st.regular : [];
        st.loans = Array.isArray(st.loans) ? st.loans : [];
        const unit = String(st.unit ?? '').trim();
        const fx = Number(st.fxRate) > 0 ? `≈ ${fmt(Math.round(cash * st.fxRate))} ${esc(st.fxUnit || '원')}` : '';
        // nothing written yet and no starting money: an empty-state line, never a giant «0»
        const has = known(S, env) || S.log.length > 0 || cash !== 0;
        const today = S.log.filter((l) => day == null || l.day == null || l.day === S.clock?.day);
        const inn = today.filter((l) => l.d > 0).reduce((a, l) => a + l.d, 0), out = today.filter((l) => l.d < 0).reduce((a, l) => a - l.d, 0);
        const loans = openLoans(st, S);
        const form = st._form === 'in' || st._form === 'out' ? st._form : '';
        el.innerHTML = `<section class="mb4-bal${has ? '' : ' none'}" data-bal>
                <div class="mb4-bal-h"><small>${known(S, env) || !has ? '가진 돈' : '들어오고 나간 돈'}</small><button class="mb4-icobtn" data-act="rules" aria-label="돈 규칙" title="돈 규칙">${li('settings', 14)}</button></div>
                ${has ? `<div class="mb4-bal-n"><b>${fmt(cash)}</b>${unit ? `<span>${esc(unit)}</span>` : ''}</div>
                <small class="mb4-bal-d">${day == null ? '지금까지' : '오늘'} +${fmt(inn)} · −${fmt(out)}${fx ? ` · ${fx}` : ''}</small>` : '<p class="mb4-bal-none">아직 적힌 돈이 없어요. 이야기에서 돈이 오가면 여기 쌓여요.</p>'}
                <div class="mb4-pills"><button class="mb4-pillbtn${form === 'in' ? ' on' : ''}" data-act="form" data-v="in">${li('arrow-down-left', 12)} 받음</button><button class="mb4-pillbtn${form === 'out' ? ' on' : ''}" data-act="form" data-v="out">${li('arrow-up-right', 12)} 씀</button></div>
                ${form ? `<div class="mb4-bal-form" data-form="${form}"><input class="mb4-input mb4-short" data-f="amt" type="number" min="0" inputmode="decimal" placeholder="금액" aria-label="금액"><input class="mb4-input" data-f="label" maxlength="30" placeholder="${form === 'in' ? '무엇으로 (예: 용돈)' : '어디에 (예: 점심)'}" aria-label="내용"><button class="mb4-pillbtn on" data-act="put">${form === 'in' ? '받음' : '씀'}</button></div>` : ''}
            </section>
        ${S.short.length ? card('', `⚠ 가진 돈보다 큰 지출이 ${S.short.length}번 있었어요.${st.strict ? ' 「엄격하게」라서 그 지출은 빼고 셌어요.' : ''}${S.short.slice(-2).reverse().map((s) => `<div class="mb4-quote"><b>${esc(s.why || '지출')} ${fmt(s.need)}</b> · 그때 가진 돈 ${fmt(s.had)} <small>#${s.i}</small></div>`).join('')}`, 'warn') : ''}
        <section class="mb4-card mb4-ledger"><h5 class="mb4-card-h">최근 내역</h5>${S.log.length ? `<ul class="mb4-led">${S.log.slice(-8).reverse().map((l) => `<li class="${l.d < 0 ? 'out' : 'in'}"><span class="mb4-led-i">${li(l.d < 0 ? 'arrow-up-right' : 'arrow-down-left', 12)}</span><span class="mb4-led-t">${esc(l.why || (l.d < 0 ? '씀' : '받음'))}</span><b>${signed(l.d)}</b></li>`).join('')}</ul>` : '<p class="mb4-none">아직 내역이 없어요</p>'}</section>
        ${loans.length ? `<section class="mb4-card mb4-debts" data-debts><h5 class="mb4-card-h">빚 <small>${loans.length}</small></h5>${loans.map((l) => { const left = l.due != null && day != null ? l.due - day : null; return `<div class="mb4-row"><span class="mb4-row-k">${esc(l.lender)}</span><span class="mb4-row-v">${fmt(owedNow(l, day))}${owedNow(l, day) !== l.owed ? ` <small>(이자 ${l.rate}%/달)</small>` : ''} ${left == null ? '' : pill(left >= 0 ? `D-${left}` : `${-left}일 연체`, left < 0 ? 'bad' : '')}${l.item ? ` <small>맡긴 것: ${esc(l.item)}</small>` : ''}</span><button class="mb4-pillbtn" data-act="repay" data-v="${st.loans.indexOf(l)}" ${cash >= owedNow(l, day) ? '' : 'disabled'}>갚기</button></div>`; }).join('')}</section>` : ''}
        ${st.jobs.length ? card('일거리', st.jobs.map((j, n) => `<div class="mb4-row"><span class="mb4-row-k">${esc(j.name)}</span><span class="mb4-row-v">일당 ${fmt(j.pay)}</span><button class="mb4-pillbtn" data-act="work" data-v="${n}">일하기</button><button class="mb4-x" data-act="jdel" data-v="${n}" aria-label="지우기">${li('x', 11)}</button></div>`).join('')) : ''}
        ${st.regular.length ? card('정기 수입 · 지출', st.regular.map((r, n) => `<div class="mb4-row"><span class="mb4-row-k">${esc(r.name)}</span><span class="mb4-row-v">${EVERY_KO[r.every] ?? ''} <b class="${r.amount < 0 ? 'mb4-bad' : 'mb4-good'}">${signed(r.amount)}</b></span><button class="mb4-x" data-act="rdel" data-v="${n}" aria-label="지우기">${li('x', 11)}</button></div>`).join('') + hint(day == null ? '장면 앱을 켜면 날이 지날 때마다 저절로 들어오고 나가요.' : '날이 지날 때마다 저절로 들어오고 나가요.')) : ''}
        <details class="mb4-card" data-rules ${st._rules ? 'open' : ''}><summary>${li('settings', 12)} 돈 규칙</summary>
            <label class="mb4-label">처음 가진 돈<input class="mb4-input" data-act="set" data-k="startCash" type="number" value="${esc(st.startCash ?? '')}"></label>
            <label class="mb4-label">돈 단위<input class="mb4-input" data-act="set" data-k="unit" maxlength="12" placeholder="원 · 골드 · 냥" value="${esc(st.unit ?? '')}"></label>
            <label class="mb4-label">보통 한 끼 값 (AI가 물가를 맞춰요)<input class="mb4-input" data-act="set" data-k="meal" type="number" min="0" value="${esc(st.meal ?? '')}"></label>
            <label class="mb4-sw"><span><b>엄격하게</b><small>가진 돈보다 큰 지출은 「못 샀음」으로 빼고 세요. 끄면 빚처럼 마이너스로 세고 경고만 해요</small></span><input type="checkbox" data-act="strict" ${st.strict ? 'checked' : ''}><i></i></label>
            <div class="mb4-btnrow"><input class="mb4-input" data-f="jname" maxlength="30" placeholder="일거리 이름"><input class="mb4-input mb4-short" data-f="jpay" type="number" min="1" placeholder="일당"><button class="mb4-btn ghost" data-act="jadd">일거리 추가</button></div>
            <div class="mb4-btnrow"><input class="mb4-input" data-f="rname" maxlength="30" placeholder="월급 · 집세…"><input class="mb4-input mb4-short" data-f="ramt" type="number" placeholder="+/−"><select class="mb4-input mb4-short" data-f="revery"><option value="day">매일</option><option value="week">매주</option><option value="month" selected>매달</option></select><button class="mb4-btn ghost" data-act="radd">정기 추가</button></div>
            <div class="mb4-btnrow"><input class="mb4-input" data-f="lender" maxlength="30" placeholder="빚: 누구에게"><input class="mb4-input mb4-short" data-f="owed" type="number" min="1" placeholder="얼마"><input class="mb4-input mb4-short" data-f="days" type="number" min="0" placeholder="며칠 안"><input class="mb4-input mb4-short" data-f="rate" type="number" min="0" max="100" placeholder="이자%/달"><button class="mb4-btn ghost" data-act="borrow">빌림</button></div>
            <label class="mb4-label">현실 돈으로 보기 (1단위 = ?)<input class="mb4-input mb4-short" data-act="set" data-k="fxRate" type="number" min="0" step="any" value="${esc(st.fxRate ?? '')}"><input class="mb4-input mb4-short" data-act="set" data-k="fxUnit" maxlength="6" placeholder="원" value="${esc(st.fxUnit ?? '')}"></label>
        </details>`;
        const amt = () => Math.abs(Number(val(el, '[data-f="amt"]')) || 0);
        const save = () => { api.save(); api.redraw(); };
        el.querySelector('[data-rules]')?.addEventListener('toggle', (e) => { st._rules = e.currentTarget.open; });
        el.querySelector('[data-f="amt"]')?.focus?.();
        el.querySelector('.mb4-bal-form')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-act="put"]')?.click(); } });
        acts(el, {
            rules: () => { const d = el.querySelector('[data-rules]'); d.open = !d.open; st._rules = d.open; if (d.open) d.scrollIntoView?.({ block: 'nearest' }); },
            form: (v) => { st._form = st._form === v ? '' : v; api.redraw(); },
            put: () => { const n = amt(), label = val(el, '[data-f="label"]'), out = st._form === 'out'; if (!n) { api.toast('금액을 적어 주세요.'); return; } st._form = ''; if (!api.fix('cash', `${out ? '-' : '+'}${n} | ${label || (out ? '직접 뺌' : '직접 넣음')}`)) api.redraw(); },
            set: (_v, inp) => { st[inp.dataset.k] = inp.type === 'number' ? (inp.value === '' && inp.dataset.k === 'startCash' ? '' : Number(inp.value) || 0) : inp.value.trim(); save(); },
            strict: (_v, b) => { st.strict = b.checked; save(); },
            work: (n) => { const j = st.jobs[+n]; if (j && api.fix('cash', `+${j.pay} | ${j.name}`)) { if (api.isOn('scene')) api.fix('time', '+8h'); api.toast(`${j.name} · +${fmt(j.pay)}${api.isOn('scene') ? ' · 8시간 흐름' : ''}`); } },
            jadd: () => { const name = val(el, '[data-f="jname"]'), pay = Math.abs(Number(val(el, '[data-f="jpay"]')) || 0); if (name && pay) { st.jobs.push({ name, pay }); save(); } },
            jdel: (n) => { st.jobs.splice(+n, 1); save(); },
            radd: () => { const name = val(el, '[data-f="rname"]'), amount = Number(val(el, '[data-f="ramt"]')) || 0, every = val(el, '[data-f="revery"]'); if (name && amount) { st.regular.push({ name, amount, every, from: day ?? 1 }); save(); } },
            rdel: (n) => { st.regular.splice(+n, 1); save(); },
            borrow: () => { const lender = val(el, '[data-f="lender"]'), owed = Math.abs(Number(val(el, '[data-f="owed"]')) || 0), days = val(el, '[data-f="days"]'); if (!lender || !owed) return; const id = Date.now().toString(36); if (!api.fix('cash', `+${owed} | ${lender}에게 빌림 #loan:${id}`)) return; st.loans.push({ id, lender, owed, from: day, rate: Math.max(0, Math.min(100, Number(val(el, '[data-f="rate"]')) || 0)), due: days !== '' && day != null ? day + Math.abs(+days) : null }); api.save(); },
            repay: (n) => { const l = st.loans[+n]; if (!l) return; if (api.fix('cash', `-${owedNow(l, day)} | ${l.lender}에게 갚음${l.id ? ` #repay:${l.id}` : ''}`)) { if (!l.id) l.paid = true; save(); } },
        });
    },
};
