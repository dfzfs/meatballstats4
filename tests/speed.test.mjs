// A long chat must stay cheap to add up: one env per app per sum, fingerprints remembered until the words change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf, src } from './harness.mjs';

test('a remembered fingerprint follows the words: an edit gives a new one, the old words give the old one back', async () => {
    const { fingerprint } = await import(src('core/text.js'));
    const m = { name: '도윤', mes: '문이 열렸다.' };
    const a = fingerprint(m);
    assert.equal(fingerprint(m), a);
    m.mes = '문이 닫혔다.';
    const b = fingerprint(m);
    assert.notEqual(b, a);
    m.mes = '문이 열렸다.';
    assert.equal(fingerprint(m), a);
    assert.equal(fingerprint({ name: '도윤', mes: '문이 열렸다.\n\n<meatball4>\nDate: x\n</meatball4>' }), a, 'the hung line is not part of the words');
});

test('adding up a chat builds each app\'s env once, not once per line', async () => {
    const list = [];
    for (let i = 0; i < 60; i++) list.push({ user: `말 ${i}` }, { reply: `도윤이 ${i}번째 잔을 내렸다.` });
    const t = await setup({ apps: ['scene', 'wallet'], chat: chatOf(list) });
    for (let i = 1; i < t.chat.length; i += 2) t.record(i, [['time', '+10min'], ['loc', `마을 > 카페 ${i % 3}`], ['cash', '-3 | 커피']]);
    let n = 0;
    const real = t.E.envOf;
    t.E.envOf = (id) => { n++; return real(id); };
    t.E.touch(); t.E.states();
    assert.ok(n <= 6, `envs built: ${n}`);
    assert.equal(t.state('scene').loc, '마을 > 카페 2');
});
