// 0.20: 👥 단톡처럼 (anyone there may cut in) · what is written after a moment opens its own paragraph. Invented lines only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTurnPrompt, paraAt, parseMoment } from '../src/parse.js';

const talk = (type = 'talk') => ({ type, who: '도윤', cast: ['도윤'], log: [{ me: true, text: '안녕' }], turn: 1 });

test('off: one person answers, as before', () => {
    const p = buildTurnPrompt(talk());
    assert.match(p, /도윤's next reply/);
    assert.doesNotMatch(p, /cut in/);
});

test('on, face to face: others there may cut in, named lines, the scene\'s people offered', () => {
    const p = buildTurnPrompt(talk(), { crowd: true, present: ['도윤', '서진', '미루'] });
    assert.match(p, /may join in freely/);
    assert.match(p, /present: 서진, 미루/);
    assert.match(p, /line: NAME \| text \| mood/);
    assert.match(p, /line: 도윤 \| … \| mood/);
});

test('on, by text: a group chat', () => {
    const p = buildTurnPrompt(talk('text'), { crowd: true });
    assert.match(p, /live group chat/);
    assert.match(p, /in this group chat/);
});

test('on, a call: stays one to one', () => {
    const p = buildTurnPrompt(talk('call'), { crowd: true, present: ['서진'] });
    assert.doesNotMatch(p, /cut in/);
});

test('a newcomer\'s line is read with their own name', () => {
    const mo = parseMoment('<moment type="talk" who="도윤">\nline: 도윤 | 왔어? | joy\nline: 서진 | 나도 끼워 줘 | smile\nend: no\n</moment>');
    assert.deepEqual(mo.said.map((x) => x.who), ['도윤', '서진']);
});

test('the continued part starts a new paragraph, once', () => {
    const head = '그가 고개를 들었다.\n\n"정말이야?"';
    const r = paraAt(`${head} 그녀가 웃었다.`, head.length);
    assert.equal(r.mes, `${head}\n\n그녀가 웃었다.`);
    assert.equal(r.cut, head.length);
    assert.deepEqual(paraAt(r.mes, r.cut), r);
    assert.deepEqual(paraAt(head, head.length), { mes: head, cut: head.length });
    assert.equal(paraAt(`${head}\n그녀가 웃었다.`, head.length).mes, `${head}\n\n그녀가 웃었다.`);
});
