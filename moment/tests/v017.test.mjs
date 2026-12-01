// 0.17: the input row — a wide box and one pad of two rows × three columns; a narrow card stacks. Invented lines only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

async function dom() {
    for (const p of ['../../meatballstats4/node_modules/jsdom/lib/api.js', 'jsdom']) { try { const m = await import(p); return m.JSDOM ?? m.default?.JSDOM; } catch (e) { /* next */ } }
    return null;
}
async function page() {
    const JSDOM = await dom();
    if (!JSDOM) return null;
    const w = new JSDOM('<!doctype html><html><head></head><body><div id="chat"><div class="mes last_mes" mesid="1"><div class="mes_block"><div class="mes_text">x</div></div></div></div></body></html>', { pretendToBeVisual: true }).window;
    for (const k of ['window', 'document', 'Node', 'HTMLElement', 'Event', 'CustomEvent', 'KeyboardEvent']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
    w.Element.prototype.scrollIntoView ??= function () {};
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: { v: 16 } } }) };
    return { w, d: w.document, sheet: await import('../src/sheet.js') };
}
const BASE = { turn: 1, max: 0, busy: false, ended: false, user: '하나', mood: 'smile', face: '', myFace: '', faceOf: () => '', faceBy: () => '', items: ['우산', '단팥빵'], meter: 3, warm0: 2, question: '', gift: '', giving: '', cast: ['도윤'], options: [] };
const H = () => { const seen = []; return { seen, say: (...a) => seen.push(['say', ...a]), leave: () => seen.push(['leave']), give: (x) => seen.push(['give', x]), finish() {}, hide() {}, edit() {}, del() {}, rename() {}, suggest() {}, openBook() {}, skipBook() {} }; };
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));

test('talk input: a wide box, then ONE pad — row 1 건네기 · 고치기 · 소설에 맡기기 (icons with names), row 2 넣기 · 보내기', async (t) => {
    const P = await page(); if (!P) { t.skip('no jsdom here'); return; }
    const { d, sheet } = P, h = H();
    sheet.draw({ ...BASE, type: 'talk', who: '도윤', log: [{ me: false, who: '도윤', text: '오늘은 단팥빵이 잘 나왔어.' }] }, h);
    const row = d.querySelector('.mbm-inrow');
    assert.deepEqual([...row.children].map((x) => x.tagName === 'TEXTAREA' ? 'textarea' : x.className), ['textarea', 'mbm-pad'], 'the box, then the pad — nothing else in the row');
    const [r1, r2] = row.querySelectorAll('.mbm-pad-r');
    assert.deepEqual([...r1.children].map((b) => [b.dataset.b, b.title, b.getAttribute('aria-label'), !!b.querySelector('svg'), b.textContent]), [['gift', '건네기', '건네기', true, ''], ['edit', '고치기', '고치기', true, ''], ['leave', '소설에 맡기기', '소설에 맡기기', true, '']]);
    assert.deepEqual([...r2.children].map((b) => b.textContent), ['넣기', '보내기']);
    const send = r2.lastElementChild;
    assert.ok(send.classList.contains('mbm-btn-main') && send.classList.contains('mbm-send') && send.querySelector('svg'), 'filled, with the paper plane');
    assert.equal(d.querySelector('.mbm-keys').textContent, 'Enter 보내기 · Shift+Enter 줄바꿈');
    assert.equal(/\p{Extended_Pictographic}/u.test(d.querySelector('.mbm-in-w').textContent), false, 'line icons only');
    assert.equal(d.querySelectorAll('.mbm-in-w .mbm-link').length, 0, 'no loose text links trailing the row');
    // the keys do what the line says
    const ta = row.querySelector('textarea');
    ta.value = '하나 주세요.';
    const shift = new window.KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true });
    ta.dispatchEvent(shift);
    assert.equal(shift.defaultPrevented, false, 'Shift+Enter: a new line'); assert.equal(h.seen.length, 0);
    const enter = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    ta.dispatchEvent(enter);
    assert.ok(enter.defaultPrevented); assert.deepEqual(h.seen, [['say', '하나 주세요.', 'say', { hold: false }]]);
    // 넣기 keeps the line without asking for an answer; the book leaves it to the story
    ta.value = '잠깐만요.'; click(r2.firstElementChild);
    assert.deepEqual(h.seen[1], ['say', '잠깐만요.', 'say', { hold: true }]);
    click(r1.lastElementChild); assert.deepEqual(h.seen[2], ['leave']);
    sheet.close();
});
test('talk input: buttons that cannot be used are dimmed, never missing (the pad keeps its shape); 「답 받기」 when my lines are waiting', async (t) => {
    const P = await page(); if (!P) { t.skip('no jsdom here'); return; }
    const { d, sheet } = P;
    sheet.draw({ ...BASE, type: 'talk', who: '도윤', items: [], log: [] }, H());
    let r1 = d.querySelector('.mbm-pad-i');
    assert.equal(r1.children.length, 3);
    assert.deepEqual([...r1.children].map((b) => b.disabled), [true, true, false]);
    assert.equal(r1.firstElementChild.title, '건넬 물건이 없어요');
    sheet.draw({ ...BASE, type: 'talk', who: '도윤', log: [{ me: false, who: '도윤', text: '어서 와.' }, { me: true, text: '안녕하세요.' }] }, H());
    const send = d.querySelector('.mbm-send'), ta = d.querySelector('.mbm-inrow textarea');
    assert.equal(send.textContent, '답 받기');
    assert.equal(d.querySelector('[data-b="leave"]').title, '여기까지 하고 이야기로');
    ta.value = '빵 하나요'; ta.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal(send.textContent, '보내기');
    // 건네기 opens the bag chips; a choice card has no 넣기 · 고치기, and 보내기 fills the row
    click(d.querySelector('[data-b="gift"]'));
    assert.ok(d.querySelector('.mbm-bag') && d.querySelector('[data-b="gift"]').classList.contains('on'));
    sheet.draw({ ...BASE, type: 'choice', who: '', cast: [], items: [], log: [], question: '어디로 갈까?', options: ['빵집', '항구'] }, H());
    assert.deepEqual([...d.querySelectorAll('.mbm-pad-i > *')].map((b) => b.dataset.b), ['leave']);
    assert.deepEqual([...d.querySelectorAll('.mbm-pad-m > *')].map((b) => b.textContent), ['보내기']);
    sheet.close();
});
test('talk input layout: a two-row grid beside the box; under 520px of card the box is on top and the buttons are one row', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8').replace(/\s+/g, ' ');
    assert.match(css, /\.mbm-in-w \{[^}]*container-type: inline-size/);
    assert.match(css, /\.mbm-inrow \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) auto/, 'the box takes all the width the pad leaves');
    assert.match(css, /\.mbm-inrow > textarea \{[^}]*height: 70px/, 'as tall as the two rows (32 + 6 + 32)');
    assert.match(css, /\.mbm-pad \{[^}]*grid-template-rows: 32px 32px/);
    assert.match(css, /\.mbm-pad-m \{[^}]*grid-template-columns: repeat\(3,/); assert.match(css, /\.mbm-pad \.mbm-send \{[^}]*grid-column: span 2/);
    const narrow = /@container mbm-in \(max-width: 520px\) \{(.*?\})\s*\}/.exec(css)?.[1] ?? '';
    assert.match(narrow, /\.mbm-inrow \{ grid-template-columns: minmax\(0, 1fr\); \}/, 'one column: the box is never squeezed beside the buttons');
    assert.match(narrow, /\.mbm-pad \{[^}]*grid-column: 1;[^}]*display: flex/); assert.match(narrow, /\.mbm-pad-r \{ display: contents; \}/, 'the five buttons in one row');
    assert.match(narrow, /\.mbm-pad \.mbm-send \{ flex: 1 1/);
});
