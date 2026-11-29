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

test('on: date · place · people · open promises stay home; money still goes', async () => {
    const t = await world(true), n = t.note();
    assert.doesNotMatch(all(n), /Now: /);
    assert.doesNotMatch(all(n), /카페 주인/);
    assert.doesNotMatch(all(n), /Open promises/);
    assert.ok(!n.by.scene && !n.by.people && !n.by.todo);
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
