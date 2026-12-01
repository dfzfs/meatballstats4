// The game screen's pure part: which tile a place gets, what each panel shows, what «flies up». Names are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { src } from './harness.mjs';
const H = await import(src('core/hudpick.js'));

test('hud: the place tile comes from the map kind, else from the room name', () => {
    assert.equal(H.placeTile({ loc: 'Town > Harbour > Pier' }, null), 'harbor');
    assert.equal(H.placeTile({ loc: '마을 > 공원' }, null), 'park');
    assert.equal(H.placeTile({ loc: 'Somewhere odd' }, null), 'place');
    assert.equal(H.placeTile({ loc: 'x' }, { cur: 'k', P: { k: { name: 'Corner', kind: 'home' } } }), 'home');
    assert.equal(H.placeTile({ loc: 'x' }, { cur: 'k', P: { k: { name: 'Little Clinic', kind: 'other' } } }), 'clinic');
});

test('hud: what each panel shows', () => {
    const s = {
        scene: { loc: 'Town > Little Clinic', tod: 'evening', weather: '비', with: ['Mina', 'Jun', 'Me'] },
        wallet: { cash: 1200, items: ['우산', '빵', 'odd stone'] }, cash: 1500,
        life: { food: 30, rest: 80, clean: 55, social: 70 }, lifeOn: ['food', 'rest', 'clean'],
        stats: { v: { hp: 40 }, max: { hp: 80 } }, bars: [{ key: 'hp', name: '체력', icon: '❤️', max: 100 }],
        heart: { d: { 'Mina>Me': { a: 61, hist: [{}] }, 'Jun>Me': { a: 90, hist: [] } } },
        bonds: { pairs: { x: { a: 'Me', b: 'Jun', tie: '친구', lvl: 1 } } },
        todo: { open: [{ what: 'Me>Mina=return the book, tomorrow', due: 1 }, { what: 'Me>Jun=call' }], clock: { day: 2 } },
    };
    const P = H.pick(s, { me: 'Me', date: '3월 2일', next: '저녁 · 저녁 약속' });
    assert.deepEqual([P.place.name, P.place.tile, P.place.tod], ['Little Clinic', 'clinic', 'evening']);
    assert.deepEqual(P.people.map((p) => [p.name, p.dots, p.tie]), [['Mina', 3, ''], ['Jun', null, '친구']]);   // me left out; no history = no dots
    assert.equal(P.me.cash, 1500);                                                                             // the wallet's own count (with income) wins
    assert.deepEqual(P.me.needs.map((n) => n.k), ['food', 'clean', 'rest']);                                   // lowest first, the switched-off one left out
    assert.equal(P.me.bars[0].pct, 50);
    assert.deepEqual(P.todo.open.map((t) => [t.what, t.late]), [['return the book, tomorrow', true], ['call', false]]);
    assert.equal(P.todo.next, '저녁 · 저녁 약속');
    assert.deepEqual(P.bag, ['odd stone', '빵', '우산']);                                                       // newest first
    assert.deepEqual(Object.keys(H.pick({}, {})), []);                                                          // nothing on: nothing to show
});

test('hud: changes fly up, at most four, the mascot reads the mood', () => {
    const base = { wallet: { cash: 10000, items: ['우산'] }, todo: { open: [] }, heart: { d: { 'Mina>Me': { a: 40 } } }, bonds: { pairs: {} }, life: { food: 50 } };
    const a = H.snapshot(base, 'Me');
    const b = H.snapshot({ ...base, wallet: { cash: 1000, items: ['우산', '꽃'] }, heart: { d: { 'Mina>Me': { a: 42 } } }, life: { food: 51 } }, 'Me');
    const list = H.changes(a, b);
    assert.deepEqual(list.map((c) => c.text), ['−9,000', '🎁 꽃', '+2 💗']);   // food +1 is too small to show
    assert.equal(list[2].who, 'Mina');
    assert.equal(H.moodOf(list), 'happy');
    assert.equal(H.moodOf([{ tone: 'down' }]), 'sad');
    assert.equal(H.moodOf([]), '');
    const c = H.snapshot({ ...base, wallet: { cash: 0, items: [] }, todo: { open: [{ what: 'A>B=x' }, { what: 'A>B=y' }] }, life: { food: 10 } }, 'Me');
    assert.equal(H.changes(a, c).length, 4);
    assert.deepEqual(H.changes(a, a), []);
    assert.deepEqual(H.changes(null, a), []);
    assert.ok(H.isNight('midnight') && !H.isNight('evening'));
});

test('hud 4.20: the bag is guarded, promises are ranked by their day, hunger and weather become small pictures', () => {
    assert.deepEqual(H.cleanItems(['우산', 's', '', '  ', null, undefined, {}, { name: '열쇠' }, '?', '···', '빵', 'ok', 7, '[object Object]', 'undefined']), ['우산', '열쇠', '빵', 'ok']);
    assert.deepEqual(H.cleanItems('not a list'), []);
    const sl = H.slots({ items: ['a1', '우산', 's', '빵', '쿠키', '열쇠', '커피', '사과', '꽃'], qty: { '빵': 3, '쿠키': 1 } });
    assert.deepEqual(sl.list.map((x) => [x.name, x.n]), [['꽃', 1], ['사과', 1], ['커피', 1], ['열쇠', 1], ['쿠키', 1], ['빵', 3]]);   // newest first, six at most
    assert.equal(sl.more, 2);
    assert.deepEqual(H.slots(null), { list: [], more: 0 });
    const q = H.quests({ open: [{ what: 'A>B=편지 쓰기' }, { what: 'A>B=책 돌려주기', due: 5 }, { what: 'A>B=우산 돌려주기', due: 3 }, { what: 'A>B=저녁 먹기', due: 4 }, { what: '' }], clock: { day: 4 } }, '저녁 · 모임');
    assert.deepEqual(q.map((t) => [t.what, t.tag, t.late]), [['우산 돌려주기', '지남', true], ['저녁 먹기', 'D-day', false], ['책 돌려주기', 'D-1', false], ['편지 쓰기', '', false], ['저녁 · 모임', '📆', false]]);
    assert.deepEqual(H.quests(undefined), []);
    assert.deepEqual([0, 9, 10, 58, 80, 100, 'x'].map(H.pips), [0, 0, 1, 3, 4, 5, 0]);
    assert.deepEqual(['비', '맑음', '눈', '눈부신 햇살', 'light rain', '흐림', '', '이상한 날씨'].map(H.weatherIcon), ['🌧️', '☀️', '❄️', '☀️', '🌧️', '☁️', '', '⛅']);
    const P = H.pick({ scene: { loc: 'A > B', with: ['미루'] }, heart: { d: { '미루>하나': { a: 61.6, hist: [{}] } } }, wallet: { items: ['s', '우산'], qty: {} } }, { me: '하나' });
    assert.equal(P.people[0].heart, 62);
    assert.deepEqual(P.bag, ['우산']);
    assert.deepEqual(P.slots.list, [{ name: '우산', n: 1 }]);
});
