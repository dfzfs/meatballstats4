// The greeting is read once by itself: it usually names the date and the place, and the queue never reaches it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf } from './harness.mjs';

test('the greeting is read after the first reply, once; never while it is the only reply', async () => {
    const t = await setup({ apps: ['scene'], chat: chatOf([{ reply: '11월 25일 저녁, 항구의 카페.' }]), answers: ['<mb>\nloc: 항구 > 카페 > 창가\n</mb>', '<mb>\ndate: 11월 25일\ntime: evening\n</mb>'] });
    assert.equal(await t.E.opening(), 0, 'the only reply: the queue reads it itself');
    t.say('라떼 주세요');
    await t.arrive('창가에 앉았다.');
    assert.equal(await t.E.opening(), 1);
    const S = t.state('scene');
    assert.equal(S.date, '11월 25일'); assert.equal(S.tod, 'evening'); assert.equal(S.loc, '항구 > 카페 > 창가');
    assert.equal(await t.E.opening(), 0, 'once per chat');
});
