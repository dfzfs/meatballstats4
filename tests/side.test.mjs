// «이번 답에만»: apps that drift into the story by themselves (🌀 🃏 💌) take turns — one per reply unless set otherwise.
// A line that waited is not spent: it goes with a later reply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf } from './harness.mjs';

const start = async () => {
    const t = await setup({ apps: ['twist', 'fate'], chat: chatOf([{ reply: '카페 문이 열렸다.' }, { user: '안녕' }]) });
    t.cfg.apps.twist = { cfg: { on: { bomb: true } } };
    t.md.apps.twist = { bomb: { text: '정전이 된다', left: 0 } };
    t.md.apps.fate = { now: { n: 0, left: 2, day: 1 } };
    t.E.touch();
    return t;
};

test('two ambient apps want the same reply: one speaks, the other waits and keeps what it had', async () => {
    const t = await start();
    const n = t.note();
    assert.deepEqual(n.win, ['twist']); assert.deepEqual(n.held, ['fate']);
    assert.match(n.now, /정전이 된다/);
    assert.equal(n.by.fate.wait.length, 1, 'shown as waiting');
    assert.equal((n.now.match(/^- /gm) ?? []).length, 1);
    t.E.refresh();
    await t.arrive('불이 꺼졌다.');
    assert.equal(t.md.apps.fate.now.left, 2, 'the card was not spent by a reply it had no part in');
    assert.equal(t.md.apps.twist.bomb, null, 'the device that spoke is spent');
    // a reroll of that reply: the same app speaks again
    t.setGen('swipe'); t.E.touch();
    assert.deepEqual(t.note().win, ['twist']);
    // the next reply: the one that waited goes first
    t.setGen(''); t.say('무슨 일이지?'); t.setGen('normal'); t.E.touch();
    const n2 = t.note();
    assert.deepEqual(n2.win, ['fate']);
    t.E.refresh();
    await t.arrive('촛불을 켰다.');
    assert.equal(t.md.apps.fate.now.left, 1);
});

test('no limit when the person asks for it; a muted app never takes the turn', async () => {
    const t = await start();
    t.cfg.sideMax = 0; t.E.touch();
    assert.deepEqual(t.note().held, []);
    assert.equal((t.note().now.match(/^- /gm) ?? []).length, 2);
    t.cfg.sideMax = 1; t.cfg.apps.twist.mute = true; t.E.touch();
    assert.deepEqual(t.note().win, ['fate']);
});
