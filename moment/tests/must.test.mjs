// 📣 «꼭 말 걸게 하기»: the required-talk text. Every name here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MUST, buildRule } from '../src/parse.js';

test('must: asks for a talk block at the end and overrides length rules', () => {
    assert.ok(MUST.includes('<moment type="talk"'));
    assert.ok(/overrides any instruction about reply length/.test(MUST));
    assert.ok(/nothing after it/.test(MUST) && /is wrong/.test(MUST));
});

test('must: sent together with the stop rule, never with the mark rule', () => {
    const full = `${buildRule({ types: ['talk', 'text'], freq: 'often' })}\n\n${MUST}`;
    assert.ok(full.includes('stop the reply right after it') && full.includes('[Required in this reply'));
    assert.ok(!full.includes('[[!]]'));
});
