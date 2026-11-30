// 💬 OOC (🎬 지시): stays on until switched off, keeps what was typed, and its answers are never read as story.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf } from './harness.mjs';

test('OOC stays on, the question stays, and the answer is set aside', async () => {
    const t = await setup({ apps: ['scene', 'director'], chat: chatOf([{ reply: '카페 문이 열렸다.' }, { user: '지금까지 줄거리 정리해 줘' }]), answers: ['<mb>\nloc: 엉뚱한 곳\n</mb>'] });
    t.md.apps.director = { once: '등장인물 표로 정리', ooc: true };
    t.E.touch();
    assert.match(t.note().now, /out of character/);
    assert.match(t.note().now, /no greeting, no acknowledgement/);
    const calls = await t.arrive('등장인물은 다음과 같다. 하루: 주인공.');
    assert.equal(calls, 0, 'the reader is not called for an OOC answer');
    assert.equal(t.md.apps.director.ooc, true, 'still on');
    assert.equal(t.md.apps.director.once, '등장인물 표로 정리', 'the box is not emptied');
    assert.equal(t.state('scene').loc, '', 'nothing was recorded from it');
    const e = t.E.log().at(-1);
    assert.equal(e.src, 'ooc'); assert.equal(e.L.length, 0);
    // the next message is answered out of character too
    t.say('그럼 다음 장면 아이디어는?');
    assert.match(t.note().now, /out of character/);
});

test('switched off: the story goes on, a reroll of the OOC answer stays OOC, and story replies are read again', async () => {
    const t = await setup({ apps: ['scene', 'director'], chat: chatOf([{ reply: '카페 문이 열렸다.' }, { user: '정리해 줘' }]), answers: ['<mb>\nloc: 카페 > 주방\n</mb>'] });
    t.md.apps.director = { ooc: true };
    await t.arrive('정리: 하루가 카페에 왔다.');
    t.md.apps.director.ooc = false; t.E.touch();
    t.setGen('swipe'); t.E.touch();
    assert.match(t.note().now, /out of character/, 'a reroll of that answer');
    t.setGen(''); t.say('주방으로 들어간다'); t.setGen('normal'); t.E.touch();
    assert.doesNotMatch(t.note().now ?? '', /out of character/);
    const calls = await t.arrive('하루는 주방으로 들어갔다.');
    assert.equal(calls, 1);
    assert.equal(t.state('scene').loc, '카페 > 주방');
    assert.deepEqual(t.E.envOf('scene').recent(3), ['카페 문이 열렸다.', '하루는 주방으로 들어갔다.'], 'the OOC answer is not a story reply');
});

test('«OOC 답 모양» goes with OOC answers only', async () => {
    const t = await setup({ apps: ['director'], chat: chatOf([{ reply: '카페 문이 열렸다.' }, { user: '정리해 줘' }]) });
    t.cfg.apps.director = { cfg: { oocStyle: '소제목 다섯 개로 나눠서' } };
    t.E.touch();
    assert.doesNotMatch(t.note().now ?? '', /소제목 다섯 개/, 'not in a story reply');
    t.md.apps.director = { ooc: true }; t.E.touch();
    assert.match(t.note().now, /How the user wants out-of-character answers written: 소제목 다섯 개로 나눠서/);
});
