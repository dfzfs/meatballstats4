import test from 'node:test';
import assert from 'node:assert/strict';
import { mascotFor, ICON_OF } from '../src/look.js';

test('every mood has a mascot picture and unknown moods fall back to the idle one', () => {
    assert.equal(mascotFor('neutral'), 'mascot_idle.webp');
    assert.equal(mascotFor('Smile'), 'meatcon/heart.webp');
    assert.equal(mascotFor('joy'), 'mascot_happy.webp');
    assert.equal(mascotFor('pain'), 'mascot_sad.webp');
    assert.equal(mascotFor('scared'), 'meatcon/blanket.webp');
    assert.equal(mascotFor(''), 'mascot_idle.webp');
    assert.equal(mascotFor('???'), 'mascot_idle.webp');
    assert.equal(ICON_OF['💰'], 'cash');
});
