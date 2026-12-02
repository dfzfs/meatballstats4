// 0.21 🎭 인물끼리: characters talk among themselves — the person speaks as one of them, or only watches. Invented names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildTurnPrompt, CONT, buildTranscript, meName, parseMoment } from '../src/parse.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('speaking as a character: that name stands where the person\'s own would', () => {
    const a = { type: 'talk', who: '서진', cast: ['서진'], as: '미루', log: [{ me: true, text: '왜 여기 있어?' }], turn: 1 };
    const p = buildTurnPrompt(a);
    assert.doesNotMatch(p, /\{\{user\}\}/);
    assert.match(p, /between 미루 and 서진/);
    assert.match(p, /never write 미루's lines/);
    assert.match(p, /미루: 왜 여기 있어\?/);
    const c = CONT.said(a, meName(a, '하루'));
    assert.doesNotMatch(c, /\{\{user\}\}/);
    assert.match(c, /미루: 왜 여기 있어\?/);
    assert.match(buildTranscript(a, meName(a, '하루')), /^\[대화 · 서진\]\n미루: /);
});

test('watching: the characters\' next stretch, nobody speaks to the person', () => {
    const a = { type: 'talk', who: '서진', cast: ['서진', '미루'], watch: true, log: [], turn: 0 };
    const p = buildTurnPrompt(a, { crowd: true, present: ['가온'] });
    assert.match(p, /\{\{user\}\} is not taking part/);
    assert.match(p, /next 2 to 5 lines/);
    assert.match(p, /line: 서진 \| … \| mood\nline: 미루 \| … \| mood/);
    assert.match(p, /may cut in/);
    assert.doesNotMatch(p, /1: …/);   // no options for the person
    const mo = parseMoment('<moment type="talk" who="서진">\nline: 서진 | 늦었네 | annoyed\nline: 미루 | 길이 막혔어 | sad\nend: no\n</moment>');
    assert.equal(mo.said.length, 2);
    const c = CONT.said({ ...a, log: mo.said.map((x) => ({ who: x.who, text: x.text })) }, '하루');
    assert.match(c, /was not part of it/);
    assert.match(c, /서진: 늦었네\n미루: 길이 막혔어/);
});

test('by-hand opening offers it, and the card keeps going without my lines', () => {
    const sheet = read('src/sheet.js'), mo = read('src/moment.js');
    assert.match(sheet, /🎭 인물끼리 대화/);
    assert.match(sheet, /👀 관전/);
    assert.match(sheet, /v\.watch \? '이어 보기'/);
    assert.match(mo, /a\.watch \|\| \(a\.log\.length && a\.log\[a\.log\.length - 1\]\.me\)/);
    assert.match(mo, /if \(!a\.as && !a\.watch\) hud\.settleAfter\(a\)/);
});

async function dom() {
    for (const p of ['../../meatballstats4/node_modules/jsdom/lib/api.js', 'jsdom']) { try { const m = await import(p); return m.JSDOM ?? m.default?.JSDOM; } catch (e) { /* next */ } }
    return null;
}
test('the picker: two characters, «관전», then a watching card with one «이어 보기» button', async (t) => {
    const JSDOM = await dom(); if (!JSDOM) { t.skip('no jsdom here'); return; }
    const w = new JSDOM('<!doctype html><body><div id="chat"><div class="mes" mesid="0"><div class="mes_text">x</div></div></div></body>').window;
    for (const k of ['window', 'document', 'Node', 'HTMLElement', 'Event', 'CustomEvent']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: { v: 18 } }, chat: [{ mes: 'x' }], name1: '하나' }) };
    const sheet = await import('../src/sheet.js');
    let got = null;
    sheet.ask({ names: ['서진', '미루', '가온'], onPick: (...x) => { got = x; } });
    const q = (s) => [...w.document.querySelectorAll(s)];
    q('.mbm-crowdlink')[0].click();
    const chip = (txt) => q('.mbm-castpick .mbm-chip').reverse().find((b) => b.textContent === txt);   // (the newest card)
    assert.ok(q('.mbm-castpick .mbm-btn')[0].disabled, 'nobody picked yet');
    chip('서진').click(); chip('미루').click();
    q('.mbm-castpick .mbm-btn')[0].click();
    assert.deepEqual(got, ['talk', '서진', { cast: ['서진', '미루'], as: '', watch: true }]);
    sheet.ask({ names: ['서진', '미루'], onPick: (...x) => { got = x; } });
    q('.mbm-crowdlink').pop().click(); chip('서진').click(); chip('미루').click(); chip('미루 맡기').click();
    q('.mbm-castpick .mbm-btn').at(-2).click();
    assert.deepEqual(got, ['talk', '서진', { cast: ['서진'], as: '미루', watch: false }]);
    let said = null;
    const v = { type: 'talk', who: '서진', cast: ['서진', '미루'], watch: true, log: [{ who: '서진', text: '늦었네' }, { who: '미루', text: '미안' }], options: [], turn: 1, busy: false, user: '하나', mood: '', face: '', faceOf: () => '', faceBy: () => '', items: [] };
    sheet.draw(v, { say: (...x) => { said = x; }, finish() {}, leave() {}, hide() {}, give() {}, edit() {}, del() {} });
    assert.deepEqual(q('.mbm-bub-who').map((b) => b.textContent), ['서진', '미루']);
    assert.equal(q('.mbm-hold').length, 0);
    const send = q('.mbm-send')[0];
    assert.match(send.textContent, /이어 보기/);
    send.click();
    assert.deepEqual(said, ['', 'say']);
});

test('a person\'s own assets come before the 🙂 얼굴 picture, in 미트볼 순간 and in the panel', () => {
    const mo = read('src/moment.js'), panel = readFileSync(new URL('../../src/ui/panel.js', import.meta.url), 'utf8');
    assert.match(mo, /return sprites\.pick\(n, mood \|\| 'neutral', seed, undefined, many \|\| !!p\) \|\| p\?\.img \|\| avatarOf\(n, many \|\| !!p\);/);
    assert.match(mo, /sprites\.pick\(c\.name1, mood \|\| 'neutral', 0\) \|\| pface\(c\.name1\)\?\.img/);
    assert.match(panel, /src = faceSrc\(name\) \|\| p\?\.img/);
});
