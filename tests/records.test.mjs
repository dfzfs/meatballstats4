// Record messages: what Meatball recorded, placed in the chat for a memory extension to read — and kept away from
// the main model and from Meatball's own counting. Every name and line here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf } from './harness.mjs';

const S = await import(new URL('../src/core/share.js', import.meta.url));
const T = await import(new URL('../src/core/text.js', import.meta.url));

const world = async () => {
    const t = await setup({ apps: ['scene', 'people', 'todo', 'wallet'], chat: chatOf([{ reply: '3월 2일 아침, 항구.' }, { user: '배를 빌리고 싶어요.' }, { reply: '"내일 오세요." 선장이 말했다.' }, { user: '그럴게요.' }, { reply: '갈매기가 울었다.' }]) });
    t.record(0, [['date', '3월 2일'], ['time', 'morning'], ['loc', '항구'], ['with', '=선장']]);
    t.record(2, [['npc', '선장=배를 빌려주는 사람'], ['promise', '하루>선장=내일 다시 오기'], ['cash', '-200 | 선금']]);
    t.record(4, [['weather', '맑음']]);
    return t;
};

test('a record line carries only what a summary should not miss', async () => {
    const t = await world(), log = t.E.log();
    assert.equal(S.recordText(log[0]), '[Record] Date: 3월 2일 | Time: morning | Place: 항구');
    assert.equal(S.recordText(log[1]), '[Record] Person: 선장=배를 빌려주는 사람 | Promise: 하루>선장=내일 다시 오기');
    assert.equal(S.recordText(log[2]), '', 'weather alone is not worth a record');
    assert.equal(S.recordText({ L: [['loc', '시장']], fixed: [] }), '', 'a change of place alone is not worth a record');
});

test('records go after their reply, never after the newest message, and pressing twice adds nothing', async () => {
    const t = await world(), chat = t.chat;
    assert.equal(S.placeRecords(chat, t.E.log()), 2);
    assert.deepEqual(chat.map((m) => (T.isRecord(m) ? 'R' : m.is_user ? 'u' : 'a')).join(''), 'aRuaRua');
    assert.equal(chat.at(-1).mes, '갈매기가 울었다.', 'the last reply stays last');
    assert.equal(S.placeRecords(chat, t.E.log()), 0);
    assert.equal(S.countRecords(chat), 2);
});

test('Meatball itself never counts a record message: same replies, same state, nothing new to read', async () => {
    const t = await world(), before = JSON.stringify([t.state('scene').loc, t.state('todo').open.length, t.E.log().map((e) => e.L.length)]);
    const last0 = t.E.lastReply();
    S.placeRecords(t.chat, t.E.log()); t.E.touch();
    assert.equal(JSON.stringify([t.state('scene').loc, t.state('todo').open.length, t.E.log().map((e) => e.L.length)]), before);
    assert.equal(t.E.lastReply(), last0 + 2, 'the newest reply is still the newest reply (two messages further down)');
    assert.equal(t.E.log().filter((e) => !e.read).length, 0, 'a record is not an unread reply');
});

test('taking them out again leaves the chat exactly as it was', async () => {
    const t = await world(), was = JSON.stringify(t.chat);
    S.placeRecords(t.chat, t.E.log());
    assert.equal(S.removeRecords(t.chat), 2);
    assert.equal(JSON.stringify(t.chat), was);
});

test('a record whose reply changed what it says is rewritten in place; one with nothing left goes', async () => {
    const t = await world();
    S.placeRecords(t.chat, t.E.log());
    t.record(0, [['date', '3월 3일'], ['loc', '항구']]);
    t.record(3, [['weather', '흐림']]);   // the second reply sits at 3 now (a record went in before it)
    assert.equal(S.placeRecords(t.chat, t.E.log()), 2);
    assert.equal(t.chat[1].mes, '[Record] Date: 3월 3일 | Place: 항구');
    assert.equal(S.countRecords(t.chat), 1);
});

test('the main model is never shown a record: the prompt list loses them, the chat keeps them', async () => {
    const t = await world();
    S.placeRecords(t.chat, t.E.log());
    const forPrompt = [...t.chat];
    assert.equal(S.dropRecords(forPrompt), 2);
    assert.ok(forPrompt.every((m) => !T.isRecord(m)));
    assert.equal(S.countRecords(t.chat), 2);
});

test('the line for a "remember" command: the calendar first, then people and promises, kept short', async () => {
    const t = await world(), line = S.rememberLine(t.E.log());
    assert.match(line, /^Story calendar kept by the tracker.*#0 3월 2일\./);
    assert.match(line, /People: 선장=배를 빌려주는 사람\./);
    assert.match(line, /Promises made: 하루>선장=내일 다시 오기\./);
    assert.doesNotMatch(line, /선금/, 'small money is not handed over');
    const long = Array.from({ length: 200 }, (_, k) => ({ i: k * 2, L: [['date', `${k + 1}번째 날`], ['npc', `손님${k}=${'가'.repeat(40)}`]], fixed: [] }));
    assert.ok(S.rememberLine(long).length <= 1500);
    assert.deepEqual(S.rememberCommands({ echo: 1, 'abc-remember': 1, 'x-remember-all': 1, remember: 1 }), ['abc-remember']);
    assert.equal(S.forCommand('a | b\n{{user}} c'), 'a / b user c');
});
