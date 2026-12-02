// ❗ places to step in and reaction stickers: the pure text parts. Every name and line here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRule, MARK_RULE, HOOK, cutAtHook, stripHooks, countHooks, CONT, REACT, STICKERS, buildOptionsPrompt } from '../src/parse.js';

test('mark: only the mark rule goes in, never the stop rule', () => {
    const r = buildRule({ types: ['talk', 'text'], freq: 'mark' });
    assert.equal(r, MARK_RULE);
    assert.ok(r.includes(HOOK) && r.includes('At most 3') && !r.includes('<moment'));
    assert.equal(buildRule({ types: [], freq: 'mark' }), '');                    // every kind off: nothing at all
    assert.ok(buildRule({ types: ['talk'], freq: 'often' }).includes('<moment'));  // the other settings are as before
});

test('mark: cutting at the k-th mark, in the saved text and in the translation alike', () => {
    const raw = 'Mina held out the umbrella. "Take it?" [[!]]\n\nThe rain went on. [[!]]\n\nShe left.';
    const ko = '미나가 우산을 내밀었다. "쓸래?" [[!]]\n\n비는 계속 내렸다. [[!]]\n\n그녀는 떠났다.';
    assert.deepEqual(cutAtHook(raw, 0), { text: 'Mina held out the umbrella. "Take it?"', gone: raw.length - raw.indexOf('[[!]]') - 5 });
    assert.equal(cutAtHook(raw, 1).text, 'Mina held out the umbrella. "Take it?"\n\nThe rain went on.');   // the earlier mark is gone too
    assert.equal(cutAtHook(ko, 1).text, '미나가 우산을 내밀었다. "쓸래?"\n\n비는 계속 내렸다.');
    assert.equal(cutAtHook(raw, 2), null);
    assert.equal(cutAtHook('no marks', 0), null);
    assert.equal(countHooks(raw), 2);
    assert.equal(stripHooks(raw), 'Mina held out the umbrella. "Take it?"\n\nThe rain went on.\n\nShe left.');
});

test('stickers: a reaction opens the next reply, or continues the same one', () => {
    assert.equal(STICKERS.length, 8);   // 0.16: each with a caption (하트 · 웃음 · 놀람 · 삐짐 · 서운 · 기도 · 흥 · 장난)
    const n = REACT('startled');
    assert.ok(n.startsWith("{{user}}'s reaction to what just happened: startled. It is shown, not explained."));
    assert.ok(n.includes('Open the next reply with {{user}} reacting that way'));
    const c = CONT.react('hurt, quiet');
    assert.ok(c.startsWith('[Continue the same reply from exactly where its text stops, starting on a new paragraph.]'));
    assert.ok(c.includes('Continue with {{user}} reacting that way') && c.includes('Do not end this continuation with a moment block.'));
    const o = buildOptionsPrompt({ who: 'Mina' }, { lang: 'ko' });
    assert.ok(o.includes('speak to Mina') && o.includes('<moment type="talk" who="Mina">') && o.includes('Korean'));
});
