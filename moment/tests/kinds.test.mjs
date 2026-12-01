// Saying, doing and only thinking in a talk card: how each reaches the model. Every name and line is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTurnPrompt, CONT, buildTranscript, lineOfLog } from '../src/parse.js';

const card = (log) => ({ type: 'talk', who: 'Mina', cast: ['Mina'], turn: 1, skip: 1, log });
const hi = { me: false, who: 'Mina', text: 'You came after all.' };

test('kinds: my lines are marked as done or thought in the exchange', () => {
    const a = card([hi, { me: true, text: 'nods slowly', kind: 'act' }, { me: true, text: 'she looks tired', kind: 'think' }, { me: true, text: 'Of course.' }]);
    const t = buildTurnPrompt(a, {});
    assert.ok(t.includes('{{user}} (does): nods slowly'));
    assert.ok(t.includes('{{user}} (thinks, unspoken): she looks tired'));
    assert.ok(t.includes('{{user}}: Of course.'));
    assert.ok(t.includes("Mina cannot hear {{user}}'s thoughts; Mina may notice only what would show on {{user}}'s face or body."));
    const c = CONT.said(a, 'Me');
    assert.ok(c.includes('Me (does): nods slowly') && c.includes('Me (thinks, unspoken): she looks tired'));
    assert.ok(c.includes('Render actions as narration and thoughts as that person\'s inner voice'));
    assert.equal(buildTranscript(a, 'Me').split('\n').slice(1).join('|'), 'Me: *nods slowly*|Me: (she looks tired)|Me: "Of course."');
});

test('kinds: plain speech reads exactly as before (no extra lines)', () => {
    const a = card([hi, { me: true, text: 'Of course.' }]);
    assert.ok(!buildTurnPrompt(a, {}).includes("cannot hear {{user}}'s thoughts"));
    assert.ok(!CONT.said(a, 'Me').includes('Render actions'));
    assert.equal(lineOfLog(a, a.log[1], 'Me'), 'Me: Of course.');
    const only = card([hi, { me: true, text: 'waves', kind: 'act' }]);
    assert.ok(!buildTurnPrompt(only, {}).includes("cannot hear {{user}}'s thoughts"));                 // an action alone: they can see it
    assert.ok(CONT.said(only, 'Me').includes('Render actions'));
});
