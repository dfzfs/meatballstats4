import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoment, stripMoment, proseFor, buildRule, buildTurnPrompt, buildTranscript, CONT, castOf, findQuotes, rollVerdict } from '../src/parse.js';

test('a full block is read and taken out of the story text', () => {
    const t = '비가 그쳤다.\n\n<moment type="talk" who="미오">\nline: "우산 두고 갈 거야?"\n1: 응, 내일 가지러 올게\n2) 왜, 보고 싶을까 봐?\n3. 아니, 가져갈게\n</moment>';
    const m = parseMoment(t);
    assert.deepEqual(m, { type: 'talk', who: '미오', lines: ['우산 두고 갈 거야?'], said: [{ who: '미오', text: '우산 두고 갈 거야?', mood: '' }], options: ['응, 내일 가지러 올게', '왜, 보고 싶을까 봐?', '아니, 가져갈게'], end: false, gift: '', mood: '', you: '', warm: 0, open: false });
    assert.equal(stripMoment(t), '비가 그쳤다.');
    assert.equal(proseFor(m), '"우산 두고 갈 거야?"');
});
test('an unclosed block, an unknown type and end/gift lines', () => {
    const m = parseMoment('<moment type="chat" who=태오>\nline: 받아\nline: 식기 전에\n1: 고마워\nend: yes\ngift: 따뜻한 차');
    assert.equal(m.type, 'talk'); assert.equal(m.who, '태오'); assert.deepEqual(m.lines, ['받아', '식기 전에']); assert.equal(m.end, true); assert.equal(m.gift, '따뜻한 차');
    assert.equal(stripMoment('앞.\n<moment type="choice" who="">\nline: 어디로'), '앞.');
    assert.equal(parseMoment('그냥 글'), null);
    assert.equal(parseMoment('<moment type="talk" who="a">\ngift: none\n</moment>'), null);
});
test('the rule lists only the kinds that are on, and nothing when none is', () => {
    assert.equal(buildRule({ types: [] }), '');
    const r = buildRule({ types: ['choice'], freq: 'often' });
    assert.ok(r.includes('- choice:') && !r.includes('- talk:') && r.includes('whenever'));
});
test('turn prompt and transcript', () => {
    const a = { type: 'text', who: '미오', turn: 5, skip: 1, gift: '쿠폰', log: [{ me: false, text: '어디야' }, { me: true, text: '가는 중' }, { me: false, text: '빨리 와' }] };
    const p = buildTurnPrompt(a, { max: 6 });
    assert.ok(p.includes('by text message') && p.includes('last turn') && p.includes('{{user}}: 가는 중'));
    assert.equal(buildTranscript(a, '주원'), '[문자 · 미오]\n주원: 가는 중\n미오: 빨리 와\n(미오 → 주원: 쿠폰)');
});
test('the note that continues the same reply carries the whole exchange', () => {
    const a = { type: 'talk', who: '미오', skip: 1, gift: '쿠폰', log: [{ me: false, text: '왔네' }, { me: true, text: '응' }] };
    const n = CONT.said(a, '주원');
    assert.ok(n.includes('미오: 왔네\n주원: 응\n(미오 gave 주원: 쿠폰)') && n.includes('do not repeat them') && n.includes('face to face'));
    assert.ok(!CONT.said({ ...a, skip: 0, gift: '' }, '주원').includes('do not repeat them'));
    assert.ok(CONT.choice('문을 연다').includes('"문을 연다"') && CONT.leave().includes('yourself'));
});
test('mood is read from the block and offered from the pictures there are', () => {
    assert.equal(parseMoment('<moment type="talk" who="a">\nline: 응\nmood: Embarrassed\n</moment>').mood, 'embarrassed');
    assert.ok(buildRule({ moods: ['smile', 'cry'] }).includes('one word from: smile, cry'));
    assert.ok(buildTurnPrompt({ type: 'talk', who: '미오', turn: 0, log: [] }, { moods: [] }).includes("mood: 미오's expression"));
});

test('O3: my own expression is read and asked for', () => {
    assert.equal(parseMoment('<moment type="talk" who="a">\nline: 응\nyou: Embarrassed\n</moment>').you, 'embarrassed');
    assert.ok(buildRule({ moods: ['smile'] }).includes("you: {{user}}'s own expression while hearing this, one word from: smile"));
    assert.ok(buildTurnPrompt({ type: 'talk', who: '미오', turn: 0, log: [] }, { moods: ['cry'] }).includes("you: {{user}}'s own expression"));
});
test('O4: several people, a line without a name, and the turn prompt names them all', () => {
    const m = parseMoment('<moment type="talk" who="">\nline: 루카 | 늦었네? | annoyed\nline: 보미 | 괜찮아, 앉아 | smile\nline: 나도 왔어\n1: 미안\n</moment>');
    assert.deepEqual(m.said, [{ who: '루카', text: '늦었네?', mood: 'annoyed' }, { who: '보미', text: '괜찮아, 앉아', mood: 'smile' }, { who: '', text: '나도 왔어', mood: '' }]);
    assert.equal(m.who, '루카');
    assert.deepEqual(castOf(m, m.who), ['루카', '보미']);
    const a = { type: 'talk', who: '루카', cast: ['루카', '보미'], turn: 1, skip: 2, log: [{ who: '루카', text: '늦었네?' }, { who: '보미', text: '괜찮아' }, { me: true, text: '미안' }] };
    const p = buildTurnPrompt(a, {});
    assert.ok(p.includes('between {{user}} and 루카, 보미') && p.includes('whoever would answer') && p.includes('보미: 괜찮아'));
    const n = CONT.said(a, '주원');
    assert.ok(n.includes('루카: 늦었네?\n보미: 괜찮아\n주원: 미안') && n.includes('The lines up to "괜찮아" are already in the text'));
});
test('O5: call and roll kinds, a gift I hand over, and the die', () => {
    assert.equal(parseMoment('<moment type="call" who="루카">\nline: 여보세요?\n</moment>').type, 'call');
    const r = buildRule({ types: ['call', 'roll'] });
    assert.ok(r.includes('- call:') && r.includes('- roll:') && r.includes('(roll: a way to attempt it)') && !r.includes('- talk:'));
    assert.ok(buildTurnPrompt({ type: 'call', who: '루카', turn: 0, log: [] }, {}).includes('over the phone'));
    const a = { type: 'talk', who: '보미', skip: 0, log: [{ me: true, text: '이거 받아', give: '쿠키' }, { me: false, text: '고마워' }] };
    assert.ok(CONT.said(a, '주원').includes('주원: (hands over: 쿠키) 이거 받아') && CONT.said(a, '주원').includes('({{user}} gave 보미: 쿠키)'));
    assert.deepEqual([20, 11, 10, 8, 7, 1].map(rollVerdict), ['success', 'success', 'close', 'close', 'fail', 'fail']);
    assert.ok(CONT.roll('담을 넘는다', 'close').includes('barely works, at a cost') && CONT.roll('x', 'fail').includes('do not reverse it'));
});
test('O6: quoted lines are found with their places', () => {
    const t = '그가 말했다. "어서 와." 잠시 뒤 “커피 마실래?” 그리고 「됐어」 하고 웃었다. "a"';
    const q = findQuotes(t);
    assert.deepEqual(q.map((x) => x.text), ['어서 와.', '커피 마실래?', '됐어']);
    assert.equal(t.slice(q[1].start, q[1].end), '“커피 마실래?”');
    assert.deepEqual(findQuotes('따옴표 없음'), []);
});

test('F1: how my line landed is read, asked for only when on, and handed to the story', () => {
    const b = (w) => parseMoment(`<moment type="talk" who="a">\nline: 응\nwarm: ${w}\n</moment>`).warm;
    assert.deepEqual(['+1', '1', '-1', '−1', '0', '+3'].map(b), [1, 1, -1, -1, 0, 1]);
    const a = { type: 'talk', who: '미오', turn: 0, skip: 0, log: [{ me: true, text: '안녕' }] };
    assert.ok(buildTurnPrompt(a, { warm: true }).includes('warm: +1') && !buildTurnPrompt(a, {}).includes('warm'));
    assert.ok(CONT.said({ ...a, warmNet: 2 }, '주원').includes('미오 warmed to {{user}}') && CONT.said({ ...a, warmNet: -1 }, '주원').includes('cooled toward') && !CONT.said(a, '주원').includes('warmed'));
});
