// 0.16: mixed lines for the other person, no turn limit, whole answers (no cut options), the hand-made context,
// the one row under a reply. Every name and line here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMoment, buildRule, buildTurnPrompt, buildOptionsPrompt, buildTranscript, lineOfLog, CONT, splitMixed, STYLE, STICKERS } from '../src/parse.js';
import { buildContext, pickMessages, tailWhole, cleanMes, cardFields, wholeAnswer, looksCut, BUDGET, BUDGET_RETRY } from '../src/context.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const talk = (log, type = 'talk') => ({ type, who: '도윤', cast: ['도윤'], turn: 1, log });

// ── mixed lines ──
test('mixed: the other person may write *action* and (thought) — talk yes, call only what is heard, text never', () => {
    const t = buildTurnPrompt(talk([{ me: true, text: '안녕' }]), {});
    assert.ok(t.includes(STYLE.talk) && /\*action between asterisks\*/.test(t) && /never in every line/.test(t));
    assert.ok(/own inner voice: \{\{user\}\} cannot hear it/.test(t));
    assert.equal(/no actions in asterisks/i.test(t), false, 'the old ban is gone');
    const c = buildTurnPrompt(talk([{ me: true, text: '여보세요' }], 'call'), {});
    assert.ok(c.includes(STYLE.call) && /only sounds heard over the line/.test(c));
    const x = buildTurnPrompt(talk([{ me: true, text: '어디야' }], 'text'), {});
    assert.ok(x.includes(STYLE.text) && /no asterisks, no actions, no thoughts/.test(x));
    assert.equal(/inner voice/.test(x), false);
});
test('mixed: a line is split into speech · action · thought, in the order written', () => {
    assert.deepEqual(splitMixed('*봉투를 건네며* 조심해. (손이 차네)'), [{ k: 'act', t: '봉투를 건네며' }, { k: 'say', t: '조심해.' }, { k: 'think', t: '손이 차네' }]);
    assert.deepEqual(splitMixed('그냥 말'), [{ k: 'say', t: '그냥 말' }]);
});
test('mixed: the block keeps the asterisks and parentheses of a line', () => {
    const mo = parseMoment('<moment type="talk" who="도윤">\nline: *봉투를 건네며* 조심해. (손이 차네)\n1: 고마워요.\nend: no\n</moment>');
    assert.equal(mo.said[0].text, '*봉투를 건네며* 조심해. (손이 차네)');
});
test('mixed: the transcript and the continuation say which part is done and which is only thought', () => {
    const a = talk([{ me: false, who: '도윤', text: '*봉투를 건네며* 조심해. (손이 차네)', kind: 'mix' }, { me: true, text: '고마워요.' }]);
    assert.match(lineOfLog(a, a.log[0]), /^도윤 \(speech; \*between asterisks\* = what they do, \(in parentheses\) = unspoken thought\): /);
    assert.equal(lineOfLog(a, a.log[1]), '{{user}}: 고마워요.');
    const c = CONT.said(a, '하나');
    assert.ok(/never as speech, and nobody hears or answers another's thoughts/.test(c));
    const tr = buildTranscript(a, '하나');
    assert.ok(tr.includes('도윤: *봉투를 건네며* "조심해." (손이 차네)'), tr);
    assert.ok(tr.includes('하나: "고마워요."'));
    // a text message stays plain, whatever it holds
    const t = talk([{ me: false, who: '도윤', text: '빵 남았어 (농담)' }], 'text');
    assert.equal(lineOfLog(t, t.log[0]), '도윤: 빵 남았어 (농담)');
});

// ── no limits ──
test('no «under 40 characters» anywhere; options are asked as whole short sentences', () => {
    for (const p of [buildRule({}), buildTurnPrompt(talk([{ me: true, text: '안녕' }]), {}), buildOptionsPrompt({ who: '도윤' })]) {
        assert.equal(/40 characters/.test(p), false);
        assert.ok(/one short, complete sentence each \(never cut a sentence off\)/.test(p));
    }
    for (const f of ['src/parse.js', 'src/moment.js', 'src/sheet.js']) assert.equal(/under 40|slice\(0, 40\)|slice\(0, 400\)|\.slice\(0, 4\)/.test(read(f)), false, f);
});
test('no turn limit: nothing says «last turn» unless the person set a number; the old cap of 6 is gone', () => {
    const a = talk([{ me: true, text: '안녕' }]); a.turn = 9;
    assert.equal(/last turn/.test(buildTurnPrompt(a, {})), false);
    assert.equal(/last turn/.test(buildTurnPrompt(a, { max: 0 })), false);
    assert.ok(/last turn/.test(buildTurnPrompt(a, { max: 10 })));
    const js = read('src/moment.js');
    assert.match(js, /export const maxTurns = \(\) => \{ const n = Number\(cfg\(\)\.max\); return n > 0 \? n : Infinity; \};/);
    assert.match(js, /if \(mo\.end \|\| a\.turn >= maxTurns\(\)\)/);
    assert.equal(/a\.turn >= cfg\(\)\.max/.test(js), false);
});
test('no turn limit: 「제한 없음」 is the default, and everyone is moved to it once', async () => {
    const es = { meatball_moment: { v: 8, max: 6, on: true } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: es }) };
    const { cfg } = await import('../src/cfg.js');
    assert.equal(cfg().max, 0); assert.equal(cfg().v, 16);
    cfg().max = 8; assert.equal(cfg().max, 8, 'set back by hand: it stays');
    delete es.meatball_moment; assert.equal(cfg().max, 0, 'a new person starts without a limit');
    assert.match(read('index.js'), /\['max', '대화 한 번에 최대', \[\['0', '제한 없음'\]/);
});
test('every line and option the model wrote is kept (more than four, long ones whole)', () => {
    const long = '혹시 내일도 이 시간에 오면 따뜻한 빵이 남아 있을까요? 친구랑 같이 오고 싶어서요.';
    const mo = parseMoment(`<moment type="talk" who="도윤">\nline: 하나.\nline: 둘.\nline: 셋.\nline: 넷.\nline: 다섯.\n1: ${long}\n2: 둘째\n3: 셋째\n4: 넷째\n5: 다섯째\n</moment>`);
    assert.equal(mo.said.length, 5); assert.equal(mo.options.length, 5); assert.equal(mo.options[0], long);
});

// ── whole answers ──
test('token room: at least 2048 (8192, then 16384 once more); the profile road sends no preset and no instruct', () => {
    assert.ok(BUDGET >= 2048 && BUDGET_RETRY > BUDGET);
    const js = read('src/moment.js');
    assert.equal(/sendRequest\([^)]*\b700\b/.test(js), false);
    assert.match(js, /budget\(retry\), \{ stream: false, extractData: true, includePreset: false, includeInstruct: false \}/);
    assert.match(js, /generateQuietPrompt\(\{ quietPrompt: prompt, removeReasoning: true/);
});
test('an answer that ran out: only the opening tag -> not usable (asked again); a cut last option is dropped by itself', () => {
    assert.deepEqual(wholeAnswer('<moment type', parseMoment('<moment type')), { ok: false, mo: null, why: 'cut' });
    const raw = '<moment type="talk" who="도윤">\nline: 어서 와.\n1: 고마워요.\n2: 내일 또 올게요.\n3: 그럼 너도 같이';
    const r = wholeAnswer(raw, parseMoment(raw));
    assert.equal(r.ok, true); assert.equal(r.why, 'dropped-option');
    assert.deepEqual(r.mo.options, ['고마워요.', '내일 또 올게요.']);
    const cutLine = '<moment type="talk" who="도윤">\nline: 어서 와. 오늘은 단팥빵이 잘';
    assert.equal(wholeAnswer(cutLine, parseMoment(cutLine)).ok, false);
    const noTag = '<moment type="talk" who="도윤">\nline: 어서 와.\n1: 고마워요.\n2: 네.\n3: 싫어요.\nend: no';
    assert.equal(wholeAnswer(noTag, parseMoment(noTag)).ok, true, 'everything was written; only the closing tag is missing');
    const whole = `${noTag}\n</moment>`;
    assert.equal(wholeAnswer(whole, parseMoment(whole)).why, '');
    assert.equal(looksCut('너도 같이'), true); assert.equal(looksCut('같이 가자.'), false); assert.equal(looksCut('*웃으며*'), false);
});
test('the retry: a cut answer is asked for once more with more room, then given up with a clear message', async () => {
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: { v: 16 } } }) };
    globalThis.document ??= { addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: { classList: { add() {}, remove() {}, contains: () => false } }, createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, append() {}, addEventListener() {}, setAttribute() {} }), head: { appendChild() {} }, getElementById: () => null };
    const { askWhole } = await import('../src/moment.js');
    const calls = [];
    const good = '<moment type="talk" who="도윤">\nline: 어서 와.\n1: 네.\n</moment>';
    let r = await askWhole('p', async (_p, retry) => { calls.push(retry); return retry ? good : '<moment type'; });
    assert.deepEqual(calls, [false, true]); assert.equal(r.mo.said[0].text, '어서 와.'); assert.equal(r.why, '');
    calls.length = 0;
    r = await askWhole('p', async (_p, retry) => { calls.push(retry); return '<moment type'; });
    assert.deepEqual(calls, [false, true]); assert.equal(r.mo, null); assert.equal(r.why, 'cut');
    calls.length = 0;
    r = await askWhole('p', async (_p, retry) => { calls.push(retry); return good; });
    assert.deepEqual(calls, [false], 'a whole answer is never asked twice');
    assert.match(read('src/moment.js'), /모델이 생각하느라 답을 다 못 썼어요/);
});

// ── the hand-made context ──
test('context: 미트볼 4\'s 설정집 comes first and whole; the card and lorebook are then left out (nothing twice)', () => {
    const book = `골목 빵집 이야기. ${'설정 '.repeat(3000)}끝.`;
    const c = buildContext({ book, card: { description: '카드 설명 글', personality: '무뚝뚝', scenario: '시나리오 글' }, persona: '하나는 학생', world: '로어북 글', user: '하나', messages: [{ who: '도윤', text: '어서 와.' }] });
    assert.ok(c.includes(book), 'not clipped');
    assert.ok(c.includes('[설정집'));
    assert.ok(c.includes('하나는 학생'));
    for (const t of ['카드 설명 글', '무뚝뚝', '시나리오 글', '로어북 글']) assert.equal(c.includes(t), false, t);
});
test('context: no book (absent · app off · not built) -> card fields, persona and the lorebook entries that apply', () => {
    for (const book of ['', '   ', undefined]) {
        const c = buildContext({ book, card: { description: '카드 설명 글', personality: '무뚝뚝', scenario: '시나리오 글' }, persona: '하나는 학생', world: '로어북 글', user: '하나', messages: [] });
        for (const t of ['[Character]\n카드 설명 글', '[Personality]\n무뚝뚝', '[Scenario]\n시나리오 글', '하나는 학생', '[World and lore (entries that apply now)]\n로어북 글']) assert.ok(c.includes(t), t);
        assert.equal(c.includes('[설정집'), false);
    }
    // the card's fields: the application's helper first, then the character object (v2 cards keep them under data)
    assert.deepEqual(cardFields({}, { description: '겉', data: { personality: '속', scenario: '장면' } }), { description: '겉', personality: '속', scenario: '장면' });
    assert.deepEqual(cardFields({ description: '도우미' }, { description: '겉' }), { description: '도우미', personality: '', scenario: '' });
    assert.deepEqual(cardFields(undefined, null), { description: '', personality: '', scenario: '' });
    const js = read('src/moment.js');
    assert.match(js, /getWorldInfoPrompt\(recent, 12000, true\)/);
    assert.match(js, /globalThis\.MeatballPack\?\.lore\?\.\(\)/);
});
test('context: replies go whole — older ones are dropped first, and nothing is ever cut inside a word', () => {
    const msgs = [{ who: 'a', text: 'old '.repeat(50) }, { who: 'b', text: 'middle part here.' }, { who: 'c', text: 'newest words stay.' }];
    assert.deepEqual(pickMessages(msgs, 40).map((m) => m.who), ['b', 'c']);
    assert.deepEqual(pickMessages(msgs, 100000).map((m) => m.text), msgs.map((m) => m.text.trim()));
    const big = `${'first paragraph words. '.repeat(40)}\n\nsecond paragraph stays whole.\n\nthird one too.`;
    const cut = tailWhole(big, 60);
    assert.ok(cut.startsWith('… ') && cut.endsWith('third one too.'));
    assert.ok(/^… (second paragraph stays whole\.|third one too\.)/.test(cut), cut);
    const one = tailWhole('another soft carrot was on the table and nobody touched it', 30);
    assert.ok(one.startsWith('… ') && !/^… \S*[a-z]$/.test(one.split(' ')[1] ?? '') && big.length > 0);
    assert.ok('another soft carrot was on the table and nobody touched it'.split(' ').includes(one.split(' ')[1]), `starts at a word: ${one}`);
    assert.equal(/slice\(-n\)|1800|2400/.test(read('src/moment.js')), false, 'the old per-message chopping is gone');
});
test('context: hidden blocks never go out (미트볼 4\'s record line, our own block and marks)', () => {
    const t = cleanMes('빵집 문이 열렸다.[[!]]\n\n<meatball4>\nloc: 빵집\n</meatball4>\n<moment type="talk" who="도윤">\nline: 어서 와.\n</moment>');
    assert.equal(t, '빵집 문이 열렸다.');
    const c = buildContext({ user: '하나', messages: [{ who: '도윤', text: '어서 와.\n\n<meatball4>\ncash: +5\n</meatball4>' }] });
    assert.equal(/meatball4|cash: \+5/.test(c), false);
});

// ── on the page (needs jsdom, borrowed from 미트볼 4's test tools when it sits beside this folder) ──
async function dom() {
    for (const p of ['../../meatballstats4/node_modules/jsdom/lib/api.js', 'jsdom']) { try { const m = await import(p); return m.JSDOM ?? m.default?.JSDOM; } catch (e) { /* next */ } }
    return null;
}
async function page(pack) {
    const JSDOM = await dom();
    if (!JSDOM) return null;
    const w = new JSDOM('<!doctype html><html><head></head><body><div id="chat"><div class="mes last_mes" mesid="1"><div class="mes_block"><div class="mes_text">x</div><div class="mb4-msg"><span class="mb4-mc mb4-mc-sum">변화 2</span></div></div></div></div></body></html>', { pretendToBeVisual: true }).window;
    for (const k of ['window', 'document', 'Node', 'HTMLElement', 'Event', 'CustomEvent']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
    w.Element.prototype.scrollIntoView ??= function () {};
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: { v: 16 } } }) };
    globalThis.MeatballPack = { conpack: () => pack };
    return { w, d: w.document, sheet: await import('../src/sheet.js') };
}
const LIST = (pack) => STICKERS.map(([pic, label, words]) => ({ pic: pack ? pic : '', label, words }));
test('the row: ONE line under the reply — 미트볼 4\'s «변화» chip, 「끼어들기」, 「반응 ▾」, and the 📣 notice as a small line', async (t) => {
    const P = await page(true); if (!P) { t.skip('no jsdom here'); return; }
    const { d, sheet } = P;
    sheet.pill({ quiet: true, notice: '이번 답에선 아무도 말을 안 걸었어요', buttons: [['끼어들기', () => {}, false, 'cut']] });
    sheet.react({ list: LIST(true), onPick() {}, onMore() {} });
    assert.equal(d.querySelectorAll('.mbm-acts').length, 1);
    const row = d.querySelector('.mbm-acts');
    assert.equal(row.firstElementChild.className, 'mb4-msg', '«변화 n ▸» is first, in the same row');
    assert.deepEqual([...row.querySelectorAll(':scope > .mbm-chip')].map((b) => b.textContent), ['끼어들기', '반응']);
    assert.equal(row.querySelector('.mbm-acts-n').textContent, '이번 답에선 아무도 말을 안 걸었어요');
    assert.equal(d.querySelectorAll('.mbm-ask, .mbm-react').length, 0, 'no separate boxes any more');
    assert.equal(/\p{Extended_Pictographic}/u.test(row.textContent), false, 'line icons, not emoji');
    // nothing left to show: the row goes and 미트볼 4's chip is back where it lives
    sheet.pill(null); sheet.react(null);
    assert.equal(d.querySelector('.mbm-acts'), null);
    assert.ok(d.querySelector('.mes_block > .mb4-msg'));
});
test('「반응 ▾」: a popover of labelled options with one line of explanation; with the pack each has its picture, without it words only', async (t) => {
    for (const pack of [true, false]) {
        const P = await page(pack); if (!P) { t.skip('no jsdom here'); return; }
        const { d, w, sheet } = P;
        const picked = [];
        sheet.pill(null);
        sheet.react({ list: LIST(pack), onPick: (x) => picked.push(x), onMore() {} });
        assert.equal(d.querySelector('.mbm-pop'), null, 'closed until asked');
        const b = d.querySelector('.mbm-chip-react');
        b.dispatchEvent(new w.Event('click', { bubbles: true }));
        const pop = d.querySelector('.mbm-pop');
        assert.ok(pop); assert.equal(b.getAttribute('aria-expanded'), 'true');
        assert.equal(pop.querySelector('.mbm-pop-h').textContent, '고르면 내 반응으로 다음 답이 이어져요 (AI 추가 호출 없음)');
        const opts = [...pop.querySelectorAll('.mbm-stk-b:not(.mbm-stk-more)')];
        assert.deepEqual(opts.map((o) => o.textContent), ['하트', '웃음', '놀람', '삐짐', '서운', '기도', '흥', '장난']);
        assert.equal(pop.querySelectorAll('img').length, pack ? 8 : 0, pack ? 'a picture beside every caption' : 'no 미트볼 art without the pack');
        assert.equal(pop.querySelector('.mbm-stk-more').textContent, '직접 쓰기');
        opts[1].dispatchEvent(new w.Event('click', { bubbles: true }));
        assert.deepEqual(picked, ['laughing, delighted']);
        assert.equal(d.querySelector('.mbm-pop'), null, 'a pick closes it');
        sheet.react(null);
    }
});
test('the card: mixed lines of the other person read as speech · action · thought; a long option is whole and wraps', async (t) => {
    const P = await page(false); if (!P) { t.skip('no jsdom here'); return; }
    const { d, sheet } = P;
    const long = '혹시 내일도 이 시간에 오면 따뜻한 빵이 남아 있을까요? 친구랑 같이 오고 싶어서요.';
    sheet.draw({ type: 'talk', who: '도윤', cast: ['도윤'], turn: 7, max: 0, busy: false, ended: false, user: '하나', mood: 'smile', face: '', myFace: '', faceOf: () => '', faceBy: () => '', items: [], meter: null, question: '', gift: '', giving: '',
        log: [{ me: true, text: '하나 주세요.' }, { me: false, who: '도윤', text: '*봉투를 건네며* 조심해. (손이 차네)', kind: 'mix', mood: 'smile' }], options: ['고마워요.', long] }, { say() {}, finish() {}, leave() {}, hide() {} });
    const line = d.querySelector('.mbm-scene:not(.mbm-scene-me) .mbm-line');
    assert.equal(line.querySelector('.mbm-act').textContent, '봉투를 건네며');
    assert.equal(line.querySelector('.mbm-think').textContent, '(손이 차네)');
    assert.equal(line.querySelector('.mbm-sp').textContent, '조심해.');
    assert.equal(d.querySelector('.mbm-turn').textContent, '8번째', 'no «n / 6» without a limit');
    const opt = d.querySelectorAll('.mbm-opt')[1];
    assert.equal(opt.querySelector('span').textContent, long); assert.equal(opt.title, long);
    assert.equal(d.querySelector('.mbm-face img'), null, 'no picture and no pack: the first letter, no 미트볼 art');
    const css = read('style.css'), rule = /\.mbm-opt \{[^}]*\}/.exec(css)[0];
    assert.ok(/white-space: normal/.test(rule) && /overflow-wrap: anywhere/.test(rule));
    assert.equal(/text-overflow: ellipsis|nowrap|line-clamp|max-height/.test(rule), false, 'never clipped');
    sheet.close();
});
test('the look: 미트볼 4\'s tokens when it is there, the theme\'s own colours when it is not; the same font', () => {
    const css = read('style.css');
    assert.match(css, /--m-ink: var\(--mb4-ink, var\(--SmartThemeBodyColor/);
    assert.match(css, /--m-accent: var\(--mb4-accent, var\(--SmartThemeQuoteColor/);
    assert.match(css, /font-family: var\(--mb4-font, inherit\)/);
    assert.equal(/backdrop-filter|blur\(|linear-gradient/.test(css), false);
});
