// 🧭 the rolling summary closes a chapter every eighth line; with «요약을 AI에게도» the closed chapters ride along.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf } from './harness.mjs';

test('eight summary lines make a chapter; the note carries closed chapters and the last three lines', async () => {
    const list = [];
    for (let i = 0; i < 19; i++) list.push({ user: `말 ${i}` }, { reply: `장면 ${i}` });
    const t = await setup({ apps: ['scene'], chat: chatOf(list) });
    for (let n = 0; n < 19; n++) t.record(n * 2 + 1, [['gist', `요약 ${n + 1}번째`], ['loc', '항구 > 카페']]);
    const S = t.state('scene');
    assert.equal(S.chapters.length, 2);
    assert.equal(S.chapters[0].v, '요약 1번째 … 요약 8번째');
    assert.doesNotMatch(t.note().state, /Earlier chapters/, 'off unless asked for');
    t.cfg.apps.scene = { cfg: { recap: true } }; t.E.touch();
    const note = t.note().state;
    assert.match(note, /Earlier chapters, oldest first: \(1\) 요약 1번째 … 요약 8번째 \(2\) 요약 9번째 … 요약 16번째/);
    assert.match(note, /Story so far, oldest first: 요약 16번째 → 요약 17번째 → 요약 18번째/);
});
