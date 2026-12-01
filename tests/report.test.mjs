// 📋 오늘 현황: the day's changes from what the ledger already holds. Names and things are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { src } from './harness.mjs';
const R = await import(src('core/report.js'));
const H = await import(src('core/hudpick.js'));

test('report: where the newest story day began', () => {
    assert.equal(R.dayStart([1, 1, 2, null, 2, 2]), 2);
    assert.equal(R.dayStart([1, 1, 2, null]), 2);          // unknown after today stays today
    assert.equal(R.dayStart([1, null, 2]), 2);             // unknown before the first of today belongs to yesterday
    assert.equal(R.dayStart([3, 3, 3]), 0);
    assert.equal(R.dayStart([null, null]), 0);
    assert.equal(R.dayStart([]), 0);
});

test('report: money, things, promises, people and low needs of the day', () => {
    const base = { wallet: { cash: 10000, items: ['우산', '연필'] }, todo: { open: [{ what: 'Me>Tori=lend the ladder' }] }, heart: { d: { 'Tori>Me': { a: 40 }, 'Pip>Me': { a: 70 } } }, bonds: { pairs: {} }, life: { food: 60, rest: 50 } };
    const before = H.snapshot(base, 'Me');
    const now = H.snapshot({ ...base, wallet: { cash: 7000, items: ['우산', '꽃'] }, todo: { open: [{ what: 'Me>Pip=meet at the pier' }] }, heart: { d: { 'Tori>Me': { a: 45 }, 'Pip>Me': { a: 70 } } }, bonds: { pairs: { x: { a: 'Me', b: 'Nell', lvl: 0 } } }, life: { food: 20, rest: 50 } }, 'Me');
    const log = [{ d: -500, why: 'old bus', i: 1 }, { d: -4000, why: '꽃', i: 5 }, { d: 1000, why: '용돈', i: 6 }];
    const closed = [{ what: 'Me>Tori=lend the ladder', st: 'kept', end: 2 }, { what: 'Me>Tori=old one', st: 'broken', end: 1 }];
    const r = R.today({ before, now, log, closed, from: 4, day: 2 });
    assert.deepEqual([r.money.in, r.money.out], [1000, 4000]);                 // the bus fare was yesterday
    assert.deepEqual(r.money.rows.map((x) => x.why), ['용돈', '꽃']);           // newest first
    assert.deepEqual([r.got, r.gave], [['꽃'], ['연필']]);
    assert.deepEqual(r.added, ['meet at the pier']);
    assert.deepEqual(r.closed, [{ what: 'lend the ladder', st: 'kept' }]);
    assert.deepEqual(r.people.map((p) => [p.who, p.text]), [['Tori', '+5 💗'], ['Nell', '새 인연']]);
    assert.deepEqual(r.low.map((x) => [x.name, x.v]), [['허기', 20]]);
    assert.equal(r.empty, false);
});

test('report: a quiet day is empty, and nothing known is not an error', () => {
    const s = H.snapshot({ wallet: { cash: 5, items: [] }, life: { food: 80 } }, 'Me');
    assert.equal(R.today({ before: s, now: s }).empty, true);
    assert.equal(R.today({}).empty, true);
});

test('report: the engine finds the states at the start of the story day (two walks, no call)', async () => {
    const { setup, chatOf } = await import('./harness.mjs');
    const chat = chatOf([{ reply: 'Morning in the little town.' }, { user: 'go' }, { reply: 'Bought a bus ticket.' }, { user: 'next' }, { reply: 'Next day, flowers.' }, { user: 'more' }, { reply: 'Got pocket money.' }], 'Pip');
    const t = await setup({ apps: ['scene', 'wallet'], chat, char: 'Pip' });
    t.record(0, [['time', 'day 1 morning']]);
    t.record(2, [['cash', '-500 | 버스']]);
    t.record(4, [['time', '+1d morning'], ['cash', '-4000 | 꽃'], ['got', '꽃']]);
    t.record(6, [['cash', '+1000 | 용돈']]);
    const b = t.E.dayBegin(), S = t.E.states();
    assert.equal(b.from, 4);
    assert.equal(b.day, S.scene.day);
    assert.equal(b.before.wallet.cash, -500);
    const R = await import(src('core/report.js'));
    const r = R.today({ before: H.snapshot(b.before, '하루'), now: H.snapshot(S, '하루'), log: S.wallet.log, from: b.from, day: b.day });
    assert.deepEqual([r.money.in, r.money.out], [1000, 4000]);
});
