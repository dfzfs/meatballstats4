// 🛡 어긋남 지킴이: a slip the reader reports is shown, and set right in the next reply only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf } from './harness.mjs';

test('a slip needs its proof in the reply; it rides with the next reply once, and again with a reroll', async () => {
    const t = await setup({ apps: ['scene', 'guard'], chat: chatOf([{ reply: '카페에는 도윤뿐이다.' }, { user: '커피 주세요' }]),
        answers: ['<mb>\nslip: 서아는 자리에 없는데 말을 했다 | "서아가 웃으며 대답했다"\nslip: 지어낸 것 | "이런 말은 답에 없다 정말로"\n</mb>', '<mb>none</mb>'] });
    t.record(0, [['with', '=도윤']]);
    assert.equal(t.note().now, '', 'nothing to say while nothing slipped');
    await t.arrive('서아가 웃으며 대답했다. "여기요."');
    assert.equal(t.state('guard').slips.length, 1, 'the line without proof in the reply was thrown away');
    assert.match(t.E.chips(t.E.log().at(-1))[0].text, /^⚠/);
    t.say('고마워요');
    assert.match(t.note().now, /previous reply contradicted the story notes \(서아는 자리에 없는데 말을 했다\)/);
    t.setGen('swipe'); t.E.touch();
    assert.match(t.note().now, /version being rewritten contradicted/);
    t.setGen('normal');
    await t.arrive('도윤이 잔을 내밀었다.');
    t.say('잘 마실게요');
    assert.equal(t.note().now, '', 'said once');
    assert.equal(t.state('guard').slips.length, 1, 'still counted');
});

test('표시만: the correction line can be switched off', async () => {
    const t = await setup({ apps: ['scene', 'guard'], chat: chatOf([{ reply: '카페.' }, { user: '.' }]), answers: ['<mb>\nslip: 밤인데 한낮 햇살이 든다 | "한낮의 햇살이 쏟아졌다"\n</mb>'] });
    t.cfg.apps.guard = { cfg: { tell: false } };
    await t.arrive('한낮의 햇살이 쏟아졌다.');
    assert.equal(t.state('guard').slips.length, 1);
    assert.equal(t.note().now, '');
});
