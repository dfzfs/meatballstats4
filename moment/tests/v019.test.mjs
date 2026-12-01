// 0.19: 📝 지시 for talks (one for every talk, one per person) · a talk ends with a small result card · a talk that
// warmed someone, or a gift handed over in it, moves 미트볼 4's 💗 호감 once (through MeatballPack.feel). Invented lines only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

async function dom() {
    for (const p of ['../../meatballstats4/node_modules/jsdom/lib/api.js', 'jsdom']) { try { const m = await import(p); return m.JSDOM ?? m.default?.JSDOM; } catch (e) { /* next */ } }
    return null;
}
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('지시: both kinds go into the turn prompt and the options prompt; none -> nothing added', async () => {
    const { buildTurnPrompt, buildOptionsPrompt, ruleText } = await import('../src/parse.js');
    const a = { type: 'talk', who: '도윤', cast: ['도윤'], log: [{ me: true, text: '오늘 빵 남았어요?' }], turn: 1 };
    const rule = ruleText({ all: '대사는 짧게', mine: '존댓말로', who: '도윤' });
    assert.match(rule, /In every exchange: 대사는 짧게/); assert.match(rule, /For how 도윤 talks and acts \(not how {{user}} talks\): 존댓말로/);
    const p = buildTurnPrompt(a, { rule });
    assert.match(p, /directions for this exchange[\s\S]*대사는 짧게[\s\S]*존댓말로/);
    assert.ok(p.indexOf('존댓말로') < p.indexOf('Output exactly this'), 'before the output shape');
    assert.match(buildOptionsPrompt(a, { rule }), /존댓말로/);
    assert.doesNotMatch(buildTurnPrompt(a, {}), /directions for this exchange/);
    assert.equal(ruleText({}), '');
});

test('지시: a chip under the talk input opens two boxes (this person · every talk); saving calls back with what was typed', async (t) => {
    const JSDOM = await dom(); if (!JSDOM) { t.skip('no jsdom here'); return; }
    const w = new JSDOM('<!doctype html><body><div id="chat"><div class="mes" mesid="0"><div class="mes_text">x</div></div></div></body>').window;
    for (const k of ['window', 'document', 'Node', 'HTMLElement', 'Event', 'CustomEvent']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: { v: 18 } }, chat: [{ mes: 'x' }], name1: '하나' }) };
    const sheet = await import('../src/sheet.js');
    const saved = [];
    const v = { type: 'talk', who: '도윤', log: [{ me: false, who: '도윤', text: '어서 와요.' }], options: ['네'], turn: 1, busy: false, user: '하나', mood: '', face: '', faceOf: () => '', faceBy: () => '', items: [], rule: { all: '', mine: '존댓말로' } };
    const h = { say() {}, finish() {}, leave() {}, hide() {}, give() {}, edit() {}, del() {}, rule: (scope, text) => saved.push([scope, text]) };
    sheet.draw(v, h);
    const chip = w.document.querySelector('.mbm-rulechip');
    assert.ok(chip, 'the chip is there'); assert.match(chip.textContent, /지시 1/, 'one direction set');
    chip.click(); sheet.draw(v, h);
    const boxes = w.document.querySelectorAll('.mbm-rule textarea');
    assert.equal(boxes.length, 2); assert.equal(boxes[0].value, '존댓말로');
    boxes[1].value = '대사는 짧게'; w.document.querySelectorAll('.mbm-rule button')[1].click();
    assert.deepEqual(saved, [['all', '대사는 짧게']]);
    sheet.close();
});

test('result card: a talk that warmed 도윤 ends with a card (mood + 💗 호감), even with 미트볼 4\'s game screen on; 호감 is moved once through MeatballPack.feel', async (t) => {
    const JSDOM = await dom(); if (!JSDOM) { t.skip('no jsdom here'); return; }
    const w = new JSDOM('<!doctype html><body class="mb4-hud-on"><div id="chat"><div class="mes" mesid="1"><div class="mes_text">x</div></div></div></body>').window;
    for (const k of ['window', 'document', 'Node', 'HTMLElement', 'Event', 'CustomEvent']) Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true });
    const chat = [{ mes: 'a' }, { mes: 'b', extra: { mbm: { done: true } } }];
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: { v: 18, on: true, hud: true } }, chat, name1: '하나', saveChat: async () => {} }) };
    let cash = 1000;
    globalThis.Meatball = { ready: () => true, has: () => true, state: (id) => (id === 'wallet' ? { cash, items: [] } : null) };
    const felt = [];
    globalThis.MeatballPack = { feel: async (who, word) => { felt.push([who, word]); return true; } };
    const hud = await import('../src/hud.js');
    hud.mount(true, true);
    hud.snap();
    hud.settleAfter({ who: '도윤', type: 'talk', warmNet: 1, log: [{ me: true, text: '이거 받아요', give: '사탕' }] });
    cash = 900;   // Meatball read the continued reply: something changed
    w.document.dispatchEvent(new w.CustomEvent('mb4:update'));
    await wait(1000);
    const card = w.document.querySelector('.mbm-result');
    assert.ok(card, 'the card shows although the game screen is on');
    assert.match(card.textContent, /도윤과의 대화 결과/);
    assert.match(card.textContent, /분위기[\s\S]*좋아짐/);
    assert.match(card.textContent, /애정 \+4/);
    assert.deepEqual(felt, [['도윤', 'closer']], 'once, closer');
    hud.mount(false, false);
});

test('0.19: ships inside 미트볼 (4.26+) and the hook in 미트볼 is named the same', () => {
    assert.match(JSON.parse(read('../manifest.json')).version, /^4\.(2[6-9]|[3-9]\d)\./);
    assert.match(read('src/hud.js'), /MeatballPack\?\.feel\?\.\(p\.who, word\)/);
});

test('건네기: the things come from 미트볼 4\'s 🎒 가방 (4.24+), or from the wallet of an older 미트볼; the result card counts the bag', async () => {
    let bag = { items: ['우산', { name: '사탕' }] }, wallet = { cash: 100, items: [] };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: { v: 18 } }, chat: [], name1: '하나' }) };
    globalThis.Meatball = { ready: () => true, has: (id) => (id === 'bag' ? !!bag : true), state: (id) => (id === 'bag' ? bag : id === 'wallet' ? wallet : null) };
    const hud = await import('../src/hud.js');
    assert.deepEqual(hud.items(), ['우산', '사탕']);
    bag = null; wallet = { cash: 100, items: ['손수건'] };
    assert.deepEqual(hud.items(), ['손수건'], 'an older Meatball: the wallet');
    const { snapshot } = await import('../src/diff.js');
    assert.deepEqual(snapshot({ bag: { items: ['우산'] }, wallet: { cash: 1, items: [] } }, '하나').items, ['우산']);
});
