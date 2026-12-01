// 0.18: a reply whose <moment> block was taken out is drawn again, so the block's lines never stay on screen.
// (SillyTavern draws <moment> as an element: its text shows, the tag itself does not.) Invented lines only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

async function dom() {
    for (const p of ['../../meatballstats4/node_modules/jsdom/lib/api.js', 'jsdom']) { try { const m = await import(p); return m.JSDOM ?? m.default?.JSDOM; } catch (e) { /* next */ } }
    return null;
}
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('a moment block still on screen is noticed: as an element, as escaped text, or as its bare field lines; plain prose is not', async (t) => {
    const JSDOM = await dom(); if (!JSDOM) { t.skip('no jsdom here'); return; }
    const w = new JSDOM('<!doctype html><body></body>').window;
    for (const k of ['window', 'document', 'Node', 'HTMLElement', 'Event', 'CustomEvent']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: { v: 18 } }, chat: [], eventSource: { on() {}, makeLast() {}, makeFirst() {} }, event_types: {} }) };
    const src = read('src/moment.js'), m = /export const blockShown = (\(box\) => [^\n]+);/.exec(src);
    assert.ok(m, 'blockShown is defined');
    const blockShown = eval(m[1]);
    const box = (html) => { const d = w.document.createElement('div'); d.innerHTML = html; return d; };
    assert.equal(blockShown(box('<p>도윤이 웃었다.</p><moment>line: 오늘도 늦게까지?<br>1: 네<br>mood: neutral<br>you: neutral</moment>')), true, 'drawn as an element (what SillyTavern does)');
    assert.equal(blockShown(box('<p>&lt;moment&gt;line: 안녕&lt;/moment&gt;</p>')), true, 'shown as escaped text');
    assert.equal(blockShown(box('<p>도윤이 웃었다.</p><p>line: 안녕<br>mood: smile<br>you: neutral</p>')), true, 'only the bare lines left');
    assert.equal(blockShown(box('<p>도윤이 웃었다. 「기분이 어때요?」</p>')), false, 'plain prose');
    assert.equal(blockShown(null), false);
});

test('after the block is taken out of a reply, that reply is drawn again once it is rendered (not only when the text says «<moment»)', () => {
    const src = read('src/moment.js');
    assert.match(src, /m\.mes = stripMoment\(m\.mes\) \|\| '…';\s*\n\s*S\.redraw = id;/, 'marked for a redraw when the block is taken out');
    assert.match(src, /if \(S\.redraw === id \|\| blockShown\(.*\{ S\.redraw = -1; try \{ c\.updateMessageBlock\(id, m\);/, 'drawn again');
    assert.doesNotMatch(src, /textContent\?\.includes\('<moment'\)\) \{ try/, 'the old check alone is gone');
});

test('0.18: no manifest of its own any more (it ships inside 미트볼)', () => { assert.throws(() => read('manifest.json')); });

test('quote marks: one pair around the whole line goes; several quoted parts keep every mark; a lone mark at an end goes', async () => {
    const { unq } = await import('../src/parse.js');
    assert.equal(unq('"오늘은 단팥빵이 잘 나왔어."'), '오늘은 단팥빵이 잘 나왔어.');
    assert.equal(unq('「어서 와요」'), '어서 와요');
    assert.equal(unq('"벌써 5년이에요." *창밖을 본다* (언제까지 할까.) "그땐 패기만 넘쳤죠."'), '"벌써 5년이에요." *창밖을 본다* (언제까지 할까.) "그땐 패기만 넘쳤죠."', 'two quoted parts: untouched');
    assert.equal(unq('"반쯤 남은 말'), '반쯤 남은 말');
    assert.equal(unq('끝에만 남은 따옴표"'), '끝에만 남은 따옴표');
    assert.equal(unq('*고개를 끄덕인다* "좋아요."'), '*고개를 끄덕인다* "좋아요."', 'a quote that closes at the end but opened mid-line stays');
    assert.equal(unq("it's fine"), "it's fine");
});
