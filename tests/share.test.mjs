// 「요약 확장이랑 같이 쓰기」: with a memory extension on, Meatball stops telling the main model what that extension
// already tells it (who people are, where things stand between them, the date and place, lore) — and keeps telling
// what only Meatball counts (money, numbers, needs) and what the person set by hand. Screens keep showing everything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf } from './harness.mjs';

const CHAT = () => chatOf([{ reply: '11월 25일 저녁, 카페.' }, { user: '라떼 주세요.' }, { reply: '"여기요." 도윤이 잔을 내밀었다.' }]);
async function world(share) {
    const t = await setup({ apps: ['scene', 'people', 'bonds', 'lore', 'todo', 'wallet'], chat: CHAT() });
    t.cfg.share = share;
    t.record(0, [['date', '11월 25일'], ['time', 'evening'], ['loc', '항구 > 카페'], ['with', '=도윤'], ['npc', '도윤=카페 주인']]);
    t.E.envOf('wallet').store.startCash = 20000;
    t.record(2, [['cash', '-4500 | 라떼'], ['promise', '도윤>하루=빵 굽기']]);
    return t;
}
const all = (n) => `${n.state}\n${n.now}`;

test('off: the note tells the date, the place and who people are, as before', async () => {
    const t = await world(false), n = all(t.note());
    assert.match(n, /Now: /);
    assert.match(n, /카페 주인/);
});

test('on: people · open promises stay home, the scene shrinks to one fresh line; money still goes', async () => {
    const t = await world(true), n = t.note();
    assert.doesNotMatch(all(n), /Now: |day \d+ of the story|Story so far/);
    assert.doesNotMatch(all(n), /카페 주인/);
    assert.doesNotMatch(all(n), /Open promises/);
    assert.ok(!n.by.people && !n.by.todo);
    // a memory extension's record lags behind: one short line with the newest time and place still goes
    assert.equal(n.by.scene.state.length, 1);
    assert.match(n.by.scene.state[0], /^Newest scene.*11월 25일 evening \| 항구 > 카페 \| present: 도윤/);
    assert.ok(n.by.wallet, 'money is only counted here');
    // the screens are untouched: what was read is still kept
    assert.equal(t.state('scene').loc, '항구 > 카페');
    assert.ok(t.state('people').list['도윤']);
    assert.equal(t.state('todo').open.length, 1);
});

test('on: what the person wrote by hand still goes (a note on a person, a pinned lore card)', async () => {
    const t = await world(true);
    t.E.envOf('people').store.notes = { 도윤: '왼손잡이' };
    t.E.envOf('lore').card.list = [{ name: '등대', keys: '카페', text: '밤에만 켜진다', on: true, pin: false }, { name: '항구 규칙', keys: '', text: '해 지면 배가 못 나간다', on: true, pin: true }];
    t.E.touch();
    const n = all(t.note());
    assert.match(n, /왼손잡이/);
    assert.doesNotMatch(n, /카페 주인/);
    assert.match(n, /해 지면 배가 못 나간다/);
    assert.doesNotMatch(n, /밤에만 켜진다/, 'a card that only matched a word is the memory extension\'s job');
});

test('on: a promise is told only on the day it is due (or late)', async () => {
    const t = await world(true);
    const S = t.state('todo');
    const day = S.clock?.day ?? 1;
    S.open[0].due = day;
    const n = t.E.reg.get('todo').note(S, t.E.envOf('todo'));
    assert.match(n.state.join(' '), /빵 굽기.*due today/);
    S.open[0].due = day + 3;
    assert.equal(t.E.reg.get('todo').note(S, t.E.envOf('todo')), null);
});

test('on: a time skip the person wrote still goes for that reply', async () => {
    const t = await world(true);
    t.say('사흘 뒤, 다시 카페에 갔다.');
    const n = t.note();
    assert.match(n.now, /Time skip/);
    assert.doesNotMatch(n.state, /Before the time skip/);
});

test('on: the calendar does not name today\'s date, but a day the person marked still goes', async () => {
    for (const share of [false, true]) {
        const t = await setup({ apps: ['scene', 'calendar'], chat: CHAT() });
        t.cfg.share = share;
        t.record(0, [['date', '11월 25일'], ['time', 'evening']]);
        const env = t.E.envOf('calendar');
        const n = t.E.reg.get('calendar').note(t.state('calendar'), env);
        const text = [...(n?.state ?? []), ...(n?.now ?? [])].join('\n');
        if (share) assert.doesNotMatch(text, /today is/); else assert.match(text, /today is/);
    }
});

test('a reply whose user line was hidden by a summary extension is still read with that line', async () => {
    const { unread } = await import(new URL('../src/core/ledger.js', import.meta.url));
    const chat = CHAT();
    for (const m of chat.slice(0, 2)) m.is_system = true;   // summarised and hidden (the reply after them is still shown)
    const U = unread({ chat, records: {} });
    assert.deepEqual(U.map((x) => x.i), [2]);
    assert.equal(U[0].user, '라떼 주세요.');
});

test('🩺 점검 suggests the mode when other extensions inject a lot and it is off', async () => {
    const { checkRows } = await import(new URL('../src/apps/record.js', import.meta.url));
    const st = { paused: false, apps: [], keys: [], calls: 0, kept: 0, dropped: 0, unread: 0, status: '', otherNote: 5200, share: false };
    assert.ok(checkRows(st, []).some((r) => r.title === '다른 확장의 기억' && r.lv === 'mid'));
    assert.ok(!checkRows({ ...st, share: true }, []).some((r) => r.title === '다른 확장의 기억'));
    assert.ok(!checkRows({ ...st, otherNote: 300 }, []).some((r) => r.title === '다른 확장의 기억'));
});
