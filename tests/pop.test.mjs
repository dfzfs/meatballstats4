// A label under a reply is tapped: the line can be taken out or given another value right there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf, page, src } from './harness.mjs';

test('cut takes a read line out; amend swaps its value for a hand-made one on the same reply', async () => {
    const t = await setup({ apps: ['scene', 'wallet'], chat: chatOf([{ reply: '카페에 들어섰다.' }, { user: '라떼 주세요' }, { reply: '라떼가 나왔다.' }]) });
    t.record(0, [['loc', '항구 > 서점'], ['cash', '-9000 | 책']]);
    t.record(2, [['cash', '-4500 | 라떼']]);
    assert.equal(t.state('scene').loc, '항구 > 서점');
    const chips = t.E.chips(t.E.log()[0]);
    assert.deepEqual(chips.map((c) => [c.k, c.fixed]), [['loc', false], ['cash', false]]);
    assert.ok(t.E.amend(0, 'loc', '항구 > 서점', '항구 > 카페'));
    assert.equal(t.state('scene').loc, '항구 > 카페');
    assert.deepEqual(t.E.log()[0].fixed, [['loc', '항구 > 카페']], 'kept on the reply it belongs to, not the newest one');
    assert.ok(t.E.cut(0, 'cash', '-9000 | 책'));
    assert.equal(t.E.log()[0].L.length, 0);
    assert.equal(t.E.cut(0, 'cash', '-9000 | 책'), false, 'nothing left to take out');
    assert.equal(t.E.amend(0, 'loc', 'x', 'y'.repeat(200)), false, 'the app refuses a value it would refuse from the reader');
});

test('tapping a label opens the menu beside it; ✂ takes the line out', async () => {
    const dom = page();
    globalThis.innerWidth = 1000; globalThis.innerHeight = 800;
    const t = await setup({ apps: ['scene'], chat: chatOf([{ reply: '카페에 들어섰다.' }]) });
    t.record(0, [['loc', '항구 > 카페'], ['weather', '비']]);
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball4: { on: true, hud: false, chips: true, apps: {} } }, getCurrentChatId: () => 'c1' }) };
    dom.window.document.getElementById('chat').innerHTML = '<div class="mes" mesid="0"><div class="mes_block"></div></div>';
    const F = await import(src('ui/frame.js'));
    F.mount(t.E);
    const chip = dom.window.document.querySelector('.mb4-mc[data-n="1"]');
    assert.ok(chip, 'labels are drawn');
    chip.click();
    const pop = dom.window.document.getElementById('mb4-pop');
    assert.ok(pop, 'the menu opened');
    assert.match(pop.textContent, /비/);
    pop.querySelector('[data-p="cut"]').click();
    assert.equal(dom.window.document.getElementById('mb4-pop'), null);
    assert.equal(t.state('scene').weather, '');
    assert.equal(t.state('scene').loc, '항구 > 카페');
    F.unmount();
});
