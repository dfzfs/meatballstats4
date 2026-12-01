// 📝 상태창에 적을 말: the reader writes the status in a chosen language in its one call (no translation call).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf, src } from './harness.mjs';

test('no language picked: the prompt is as before', async () => {
    const t = await setup({ apps: ['scene'], chat: chatOf([{ reply: '夜、カフェにて。' }]) });
    await t.arrive('「いらっしゃい」');
    const p = t.E.stats.lastPrompt;
    assert.ok(p.includes('Write names exactly as the text does.'));
    assert.ok(!/natural Korean/.test(p));
});

test('Korean picked: values in Korean, fixed words and quotes kept, names as the text', async () => {
    const t = await setup({ apps: ['scene'], chat: chatOf([{ reply: '夜、カフェにて。' }]), answers: ['<mb>\nloc: 카페\ntime: night\nmood: 느긋함\n</mb>'] });
    t.cfg.rlang = 'ko';
    await t.arrive('「いらっしゃい」');
    const p = t.E.stats.lastPrompt;
    assert.ok(p.includes('Write every value in natural Korean'));
    assert.ok(p.includes('never translate a quote'));
    assert.ok(p.includes('Names of people stay exactly as [NEW TEXT] writes them'));
    assert.ok(p.includes('Write names exactly as the text does.'));
    assert.equal(t.state('scene').loc, '카페');
    assert.equal(t.state('scene').mood, '느긋함');
});

test('names too: the «as the text» rule gives way to one spelling in the language', async () => {
    const { buildClassifierPrompt, langRules } = await import(src('core/prompt.js'));
    const one = { api: 1, id: 'x', keys: [{ id: 'x', line: 'x: y' }], reduce() {} }, reg = { list: () => [one], keys: () => [{ id: 'x', line: 'x: y', app: 'x' }] };
    const p = buildClassifierPrompt({ reg, reply: 'テスト', out: { lang: 'ko', names: true } });
    assert.ok(!p.includes('Write names exactly as the text does.'));
    assert.ok(p.includes('Write names in Korean too'));
    assert.deepEqual(langRules({ lang: 'xx' }), []);
    assert.deepEqual(langRules(null), []);
});
