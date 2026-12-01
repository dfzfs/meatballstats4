// say + *act* + (think) in one line
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMixed, lineOfLog, buildTurnPrompt } from '../src/parse.js';

test('a line with *action* or (thought) is mixed; plain speech is not', () => {
    assert.equal(isMixed('고마워요. *봉투를 받아 든다* (생각보다 무겁네)'), true);
    assert.equal(isMixed('그냥 고마워요.'), false);
});
test('a mixed line tells the model how to read the marks, and that thoughts are not heard', () => {
    const a = { type: 'talk', who: 'Mira', turn: 1, log: [{ who: 'Mira', text: 'Here.' }, { me: true, kind: 'mix', text: 'Thanks. *takes the bag* (heavier than I thought)' }] };
    assert.match(lineOfLog(a, a.log[1]), /asterisks.*parentheses/);
    assert.match(buildTurnPrompt(a, {}), /cannot hear \{\{user\}\}'s thoughts/);
});
