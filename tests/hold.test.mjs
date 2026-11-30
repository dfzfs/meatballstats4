// A value that jumps too far (a month in one reply, twenty times the money) is kept aside until the person answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf } from './harness.mjs';

test('a huge income waits: nothing is counted until «맞아요», and «아니에요» throws it away', async () => {
    const t = await setup({ apps: ['wallet'], chat: chatOf([{ reply: '지갑에 만 원이 있다.' }, { user: '복권을 긁는다' }]), answers: ['<mb>\ncash: +5000000 | 복권\ncash: -1000 | 복권 값\n</mb>'] });
    t.record(0, [['cash', '=10000']]);
    await t.arrive('당첨이었다. 오백만 원.');
    assert.equal(t.state('wallet').cash, 9000, 'the small line counts, the huge one waits');
    const e = t.E.log().at(-1);
    assert.deepEqual(e.H, [['cash', '+5000000 | 복권']]);
    const chip = t.E.chips(e)[0];
    assert.ok(chip.hold); assert.match(chip.text, /^❓/);
    assert.ok(t.E.settle(e.i, 'cash', '+5000000 | 복권', true));
    assert.equal(t.state('wallet').cash, 5009000);
    assert.equal(t.E.log().at(-1).H.length, 0);
});

test('a month gone with no word for it waits; with the word in the text it counts at once; a hand correction never waits', async () => {
    const t = await setup({ apps: ['scene'], chat: chatOf([{ reply: '카페.' }, { user: '.' }]), answers: ['<mb>\ntime: +45d morning\n</mb>', '<mb>\ntime: +2mo\n</mb>'] });
    await t.arrive('도윤이 잔을 닦았다.');
    assert.equal(t.state('scene').day, 1);
    assert.ok(t.E.settle(t.E.log().at(-1).i, 'time', '+45d morning', false));
    assert.equal(t.state('scene').day, 1);
    t.say('.');
    await t.arrive('두 달이 지났다. 가게는 그대로였다.');
    assert.equal(t.state('scene').day, 61);
    assert.ok(t.E.fix('time', '+90d'));
    assert.equal(t.state('scene').day, 151);
});
