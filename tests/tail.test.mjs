// 「답 끝에 기록 한 줄」: the block Meatball hangs on the end of a reply for a memory extension.
// Every name and line here is made up for testing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf, src } from './harness.mjs';

const T = await import(src('core/text.js')), S = await import(src('core/share.js'));
const CHAT = () => chatOf([{ reply: '하루가 항구에 내렸다.' }, { user: '배를 빌리고 싶어요.' }, { reply: '선장이 고개를 끄덕였다. "내일 다시 오게."' }, { user: '네.' }, { reply: '갈매기가 울었다.' }]);
async function world() {
    const t = await setup({ apps: ['scene', 'people', 'todo'], chat: CHAT() });
    t.record(0, [['date', '3월 2일'], ['time', 'morning'], ['loc', '바닷가 마을 > 항구']]);
    t.record(2, [['npc', '선장=배를 빌려주는 사람'], ['promise', '하루>선장=내일 다시 오기']]);
    t.record(4, [['time', '+10min'], ['loc', '바닷가 마을 > 시장']]);
    return t;
}

test('the block goes on and comes off exactly: the reply is the same reply', () => {
    for (const mes of ['글.', '글.\n', '끝에 빈칸  ', '']) {
        const m = { name: '도윤', mes }, fp = T.fingerprint(m);
        const on = T.withTail(mes, '[ 📅 3월 2일 · 📍 항구 ]');
        assert.ok(T.hasTail(on));
        assert.equal(T.body(on), mes);
        assert.equal(T.fingerprint({ name: '도윤', mes: on }), fp, 'its record is still found');
        assert.equal(T.tailOf(on), '[ 📅 3월 2일 · 📍 항구 ]');
        assert.equal(T.withTail(on, ''), mes);
        assert.equal(T.withTail(on, '다른 줄'), T.withTail(mes, '다른 줄'), 'never two blocks');
    }
});

test('what is written: a status bar first, then people and promises — nothing for a quiet reply', async () => {
    const t = await world();
    assert.equal(t.E.tailFor(0), '[ 📅 3월 2일 · 🕗 아침 · 📍 바닷가 마을 항구 ]');
    assert.equal(t.E.tailFor(2), '[ 📅 3월 2일 · 🕗 아침 · 📍 바닷가 마을 항구 ]\n👤 인물: 선장=배를 빌려주는 사람\n📌 약속: 하루→선장=내일 다시 오기');
    assert.equal(t.E.tailFor(4), '', 'a few minutes and another place: no line');
    assert.equal(t.E.tailFor(1), null, 'not a reply');
    t.chat.push({ is_user: false, name: '도윤', mes: '아직 안 읽은 답.' });
    assert.equal(t.E.tailFor(5), null, 'not read yet: left alone');
    assert.doesNotMatch(t.E.tailFor(2), /[<>]/, 'no angle brackets inside the block');
});

test('a day that passed without a date being named still gets its date', async () => {
    const t = await world();
    t.record(4, [['time', '+1d morning']]);
    assert.match(t.E.tailFor(4), /^\[ 📅 3월 3일 · 🕗 아침 · 📍 /);
});

test('without 🧭 scene the line still carries what was recorded', () => {
    assert.equal(S.tailText({ L: [['date', '3월 2일'], ['loc', '항구'], ['tie', '하루>선장=믿기 시작함']] }), '[ 📅 3월 2일 · 📍 항구 ]\n🤝 관계: 하루→선장=믿기 시작함');
    assert.equal(S.tailText({ L: [['loc', '시장'], ['cash', '-200']] }), '');
});

test('with the block on: the record is found, the reader and the prompt never see it', async () => {
    const t = await world();
    const { unread } = await import(src('core/ledger.js'));
    for (const i of [0, 2]) t.chat[i].mes = T.withTail(t.chat[i].mes, t.E.tailFor(i));
    assert.ok(t.E.log().filter((e) => e.i !== 4).every((e) => e.read), 'records still belong to their replies');
    assert.equal(t.state('scene').loc, '바닷가 마을 > 시장');
    assert.equal(t.E.tailFor(2), T.tailOf(t.chat[2].mes), 'asked again, the same words');
    const U = unread({ chat: t.chat, records: {} });
    assert.ok(U.every((j) => !T.hasTail(j.reply)), 'the reader is given the story only');
    assert.doesNotMatch(T.cleanText(t.chat[2].mes), /약속|📅/);
    const forPrompt = [...t.chat];
    assert.equal(T.tailsOut(forPrompt), 2);
    assert.ok(forPrompt.every((m) => !T.hasTail(m.mes)));
    assert.ok(T.hasTail(t.chat[0].mes), 'the chat itself keeps it');
});

test('each version of a reply keeps its own block (swiping back finds it again)', async () => {
    const t = await world();
    const m = t.chat[2], first = T.withTail(m.mes, t.E.tailFor(2));
    m.swipes = [first, '선장은 고개를 저었다.']; m.swipe_id = 0; m.mes = first;
    m.swipe_id = 1; m.mes = m.swipes[1];
    assert.equal(t.E.tailFor(2), null, 'the new version has not been read');
    m.swipe_id = 0; m.mes = m.swipes[0];
    assert.match(t.E.tailFor(2), /약속/);
});

test('the home screen marks exactly the apps whose records are handed over', async () => {
    const { SHARED } = await import(src('apps/catalog.js'));
    const owners = new Set();
    for (const id of ['scene', 'people', 'bonds', 'todo', 'wallet', 'look']) {
        const def = (await import(src(`apps/${id}.js`))).default;
        if ((def.keys ?? []).some((k) => ['date', 'npc', 'gone', 'role', 'tie', 'promise', 'done'].includes(k.id))) owners.add(id);
    }
    assert.deepEqual([...owners].sort(), [...SHARED].sort());
});

test('「AI에게 가리기」: a hidden app keeps recording, and none of its lines go to the main model', async () => {
    const t = await world();
    const before = t.E.note();
    assert.ok(before.by.scene, 'scene has a line to send');
    t.cfg.apps.scene = { mute: true };
    const after = t.E.note();
    assert.equal(after.by.scene, undefined);
    assert.doesNotMatch(after.state + after.now, /항구|시장/);
    assert.equal(t.state('scene').loc, '바닷가 마을 > 시장', 'the record goes on');
    assert.match(t.E.tailFor(0), /📅 3월 2일/, 'and it is still handed to the memory extension');
});

test('a loose date ("November") gives way to the counted day; a date that names a day is kept as written', async () => {
    const t = await world();
    t.record(4, [['time', '+1d morning'], ['date', 'March'], ['npc', '상인=과일을 파는 사람']]);
    assert.match(t.E.tailFor(4), /^\[ 📅 3월 3일 · /, 'not "March" alone');
    t.record(4, [['date', 'March 9, 1702 (Thursday)'], ['npc', '상인=과일을 파는 사람']]);
    assert.match(t.E.tailFor(4), /^\[ 📅 March 9, 1702 \(Thursday\) · /);
});

test('a reply gets its line once: old replies are left alone, a line is never rewritten, the button reaches old replies', async () => {
    const t = await world();
    const words = () => t.E.tails();
    const done = {};
    // the switch is turned on in a chat that was already read: nothing is written
    let p = S.tailPlan({ chat: t.chat, words: words(), done, mode: 'old' });
    assert.deepEqual(p.put, []); assert.equal(p.marked, 3);
    assert.deepEqual(S.tailPlan({ chat: t.chat, words: words(), done, mode: 'new' }).put, [], 'still nothing on the next look');
    // a new reply arrives and is read: only that one gets a line
    t.chat.push({ is_user: true, name: '하루', mes: '또 올게요.' }, { is_user: false, name: '도윤', mes: '상인이 손을 흔들었다.' });
    t.record(6, [['npc', '상인=과일을 파는 사람']]);
    p = S.tailPlan({ chat: t.chat, words: words(), done, mode: 'new' });
    assert.deepEqual(p.put.map((x) => x.i), [6]);
    t.chat[6].mes = T.withTail(t.chat[6].mes, p.put[0].text);
    // what was recorded for it changes later (a correction, a different date count): its line stays as written
    t.record(6, [['npc', '상인=과일을 파는 사람'], ['promise', '하루>상인=사과 사기']]);
    assert.deepEqual(S.tailPlan({ chat: t.chat, words: words(), done, mode: 'new' }).put, []);
    assert.doesNotMatch(t.chat[6].mes, /사과 사기/);
    // the person asks for the old replies too (before a first summary): every read reply without a line, never one that has it
    p = S.tailPlan({ chat: t.chat, words: words(), done, mode: 'all' });
    assert.deepEqual(p.put.map((x) => x.i), [0, 2]);
    // a reply still being written is skipped
    assert.deepEqual(S.tailPlan({ chat: t.chat, words: words(), done: {}, mode: 'all', skipLast: true }).put.map((x) => x.i), [0, 2]);
});
