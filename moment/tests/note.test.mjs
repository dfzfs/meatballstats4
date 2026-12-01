// 0.12 전달: one line under the continued reply. Names and things are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteLine, diff, snapshot } from '../src/diff.js';

test('note: the changes of a moment as one line', () => {
    const a = snapshot({ wallet: { cash: 5000, items: ['연필'] }, heart: { d: { 'Pip>Me': { a: 40, t: 10 } } } }, 'Me');
    const b = snapshot({ wallet: { cash: 2000, items: ['연필', '꽃'] }, heart: { d: { 'Pip>Me': { a: 42, t: 10 } } } }, 'Me');
    assert.equal(noteLine(diff(a, b)), '이 대화로: -3,000 · 🎁 꽃 · 💗 Pip 애정 +2');
    assert.equal(noteLine(diff(a, b), 'text'), '이 문자로: -3,000 · 🎁 꽃 · 💗 Pip 애정 +2');
    assert.equal(noteLine(diff(a, b), 'talk', 2), '이 대화로: -3,000 · 🎁 꽃 …');
    assert.equal(noteLine([]), '');
    assert.equal(noteLine(null), '');
});
