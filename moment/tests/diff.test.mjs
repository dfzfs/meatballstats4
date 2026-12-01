import test from 'node:test';
import assert from 'node:assert/strict';
import { gauges, snapshot, diff } from '../src/diff.js';

test('gauges read the needs and the tracked gauges as percents, and skip counters', () => {
    assert.deepEqual(gauges({ food: 55.4, rest: 80, clean: 100, social: 45, co: 2, sleptAt: 7 }, { v: { hp: 40, mana: 30 }, max: { hp: 50, mana: 60 } }),
        { 허기: 55, 졸림: 80, 청결: 100, 사람: 45, 체력: 80, 마나: 50 });
    assert.deepEqual(gauges(null, null), {});
});
test('a snapshot keeps only the feelings toward me', () => {
    const s = snapshot({ wallet: { cash: 1000, items: ['우산'] }, heart: { d: { '루카>주원': { a: 30, t: 22 }, '주원>루카': { a: 90, t: 90 }, '보미>루카': { a: 50, t: 50 } } } }, '주원');
    assert.deepEqual(s.heart, { 루카: { a: 30, t: 22 } });
    assert.equal(s.cash, 1000);
});
test('the diff names money, things, promises, feelings, gauges and conditions', () => {
    const me = '주원';
    const a = snapshot({ wallet: { cash: 5000, items: ['우산'] }, todo: { open: [] }, heart: { d: { '루카>주원': { a: 30, t: 20 } } }, bonds: { pairs: { x: { a: '루카', b: me, lvl: 1, moves: [] } } }, life: { food: 60 }, stats: { v: { hp: 100 }, max: { hp: 100 }, tags: [] } }, me);
    const b = snapshot({ wallet: { cash: 3500, items: ['쿠키'] }, todo: { open: [{ what: 'meet=토요일 장보기' }] }, heart: { d: { '루카>주원': { a: 34, t: 20 } } }, bonds: { pairs: { x: { a: '루카', b: me, lvl: 2, moves: [1] } } }, life: { food: 40 }, stats: { v: { hp: 98 }, max: { hp: 100 }, tags: [{ name: '발목 삠' }] } }, me);
    const r = diff(a, b);
    assert.deepEqual(r.map((x) => [x.label, x.value]), [['💰 돈', '-1,500'], ['🎁 받은 것', '쿠키'], ['📦 건넨 것', '우산'], ['📌 새 약속', '토요일 장보기'], ['💗 루카', '애정 +4'], ['허기', '-20']]);
    assert.equal(r.length, 6);
    assert.deepEqual(diff(a, a), []);
    assert.deepEqual(diff(null, b), []);
});
