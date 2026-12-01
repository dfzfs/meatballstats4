// 4.26.3: fixes from the code review. Every name and line here is made up for testing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup, chatOf, page, src } from './harness.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('the rail labels escape what the reader wrote (aria-label too, not only title)', () => {
    assert.match(read('src/ui/panel.js'), /const chgSay = \(c\) => \(c \? ` \(방금 바뀜\$\{c\.t \? `: \$\{esc\(c\.t\)\}`/);
});

test('the theme watcher goes quiet: painting again changes nothing, so it does not wake itself', async () => {
    page();
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: {}, saveSettingsDebounced() {} }) };
    document.documentElement.style.setProperty('--SmartThemeBodyColor', 'rgb(220, 220, 210)');   // a dark theme: <html> gets a class
    const L = await import(src('st/look.js'));
    L.paint();
    let painted = 0;
    L.watchTheme(true, () => { painted++; });
    let batches = 0;
    const mo = new MutationObserver(() => { batches++; });
    mo.observe(document.documentElement, { attributes: true });
    document.body.classList.add('mb4-probe');   // one change, as a panel draw makes
    await new Promise((r) => setTimeout(r, 1300));
    mo.disconnect(); L.watchTheme(false);
    assert.ok(batches <= 1, `the <html> attributes were written ${batches} times while idle`);
});

test('«다시 읽기» that fails keeps the record it had', async () => {
    const t = await setup({ apps: ['wallet'], chat: chatOf([{ user: '라떼 주세요' }, { reply: '도윤이 라떼를 건넸다. 4500원.' }]) });
    t.record(1, [['cash', '-4500 | 라떼']]);
    t.E.host.classify = async () => { throw new Error('timeout'); };
    await t.E.reread(1);
    assert.equal(t.state('wallet').cash, -4500);
    t.E.host.classify = async () => '~~~~~~~~~~~~~~~~~~~~';   // garbled
    await t.E.reread(1);
    assert.equal(t.state('wallet').cash, -4500);
    t.E.busy = true;                                             // the queue is reading another reply
    assert.equal(await t.E.reread(1), 0);
    assert.equal(t.state('wallet').cash, -4500);
});

test('«with» lists: commas, slashes and bare names all work, and «-name» takes the right person out', async () => {
    const t = await setup({ apps: ['scene', 'heart', 'map'], chat: chatOf([{ reply: 'a' }, { reply: 'b' }, { reply: 'c' }]) });
    t.cfg.roster = false; t.E.touch();
    t.record(0, [['with', '+도윤, +미루']]);
    assert.deepEqual(t.state('scene').with, ['도윤', '미루']);
    assert.deepEqual(t.state('map').with, ['도윤', '미루']);
    t.record(1, [['with', '-도윤']]);
    assert.deepEqual(t.state('scene').with, ['미루']);
    t.record(2, [['with', '서연 / +하나']]);
    assert.deepEqual(t.state('scene').with, ['미루', '서연', '하나']);
    assert.deepEqual(t.state('heart').here, ['미루', '서연', '하나']);
    const { gate } = await import(src('core/roster.js'));
    assert.equal(gate(['도윤', '미루'])('with', '+도윤 / +미루'), '+도윤, +미루', 'the roster keeps both');
});

test('a line with a key nobody owns leaves no «undefined» app in the saved settings', async () => {
    const t = await setup({ apps: ['wallet'], chat: chatOf([{ user: '안녕' }]), answers: ['<mb>\ncash: -3000 | 라떼\nfoo: bar\n</mb>'] });
    await t.arrive('도윤이 라떼를 건넸다. 3000원이었다.');
    assert.ok(!('undefined' in t.cfg.apps));
    assert.ok(!('undefined' in t.md.apps));
});

test('money: Korean units, a currency sign or a Unicode minus are read whole', async () => {
    const { num } = await import(src('apps/wallet.js'));
    assert.deepEqual(num('-1만 2천원 | 라떼'), { sign: '-', n: 12000 });
    assert.deepEqual(num('+1.2만'), { sign: '+', n: 12000 });
    assert.deepEqual(num('−12000 | 빵'), { sign: '-', n: 12000 });
    assert.deepEqual(num('-₩12,000'), { sign: '-', n: 12000 });
    assert.deepEqual(num('=300'), { sign: '=', n: 300 });
    assert.equal(num('라떼'), null);
});

test('a loan lives with its money line: swiping that reply away takes both', async () => {
    const chat = chatOf([{ user: '돈 좀 빌려줘' }, { reply: '도윤이 지갑을 열었다.' }]);
    const t = await setup({ apps: ['wallet'], chat });
    t.md.apps.wallet = { startCash: 1000, loans: [{ id: 'k1', lender: '도윤', owed: 5000, from: null, rate: 0, due: null }] };
    t.E.touch();
    assert.doesNotMatch(t.note().state, /owes 도윤/, 'not counted before its money line exists');
    assert.ok(t.E.fix('cash', '+5000 | 도윤에게 빌림 #loan:k1'));
    assert.equal(t.state('wallet').cash, 6000);
    assert.match(t.note().state, /owes 도윤 5,000/);
    chat[1] = { ...chat[1], mes: '도윤이 고개를 저었다.' }; t.E.touch();   // swiped
    assert.equal(t.state('wallet').cash, 1000);
    assert.doesNotMatch(t.note().state, /owes 도윤/);
});

test('secrets: an id with an unknown kind is refused, never filed as «revealed»', async () => {
    const S = (await import(src('apps/secrets.js'))).default;
    const list = [{ id: 'sab12', v: '도윤은 사실 왕자다' }];
    const env = { store: { list }, text: '도윤이 웃었다.', reply: '도윤이 웃었다.' };
    assert.equal(S.check({ k: 'leak', v: 'sab12 hinted', q: '' }, env), false);
    assert.notEqual(S.check({ k: 'leak', v: 'sab12 clue', q: '' }, env), false);
});

test('promises: the same Korean promise twice is one promise', async () => {
    const t = await setup({ apps: ['todo'], chat: chatOf([{ reply: 'a' }, { reply: 'b' }]) });
    t.record(0, [['promise', '도윤>하루=빵 구워 주기, 내일 아침']]);
    t.record(1, [['promise', '도윤>하루=빵 구워 주기, 내일 아침']]);
    assert.equal(t.state('todo').open.length, 1);
});

test('schedule: «오후 3시», «저녁 7시», «3pm» are afternoon and evening; «밤 1시» stays in the night', async () => {
    const { startOf } = await import(src('apps/schedule.js'));
    assert.equal(startOf('오후 3시'), 15);
    assert.equal(startOf('저녁 7시~9시'), 19);
    assert.equal(startOf('3pm'), 15);
    assert.equal(startOf('밤 1시'), 1);
    assert.equal(startOf('05:00–07:00'), 5);
});

test('bag: «Box 2» and «Xbox 360» are names, «key x2» and «쿠키(4)» are counts', async () => {
    const { itemOf } = await import(src('apps/bag.js'));
    assert.deepEqual([itemOf('Box 2').name, itemOf('Box 2').n], ['Box 2', 1]);
    assert.deepEqual([itemOf('Xbox 360').name, itemOf('Xbox 360').n], ['Xbox 360', 1]);
    assert.deepEqual([itemOf('key x2').name, itemOf('key x2').n], ['key', 2]);
    assert.deepEqual([itemOf('쿠키(4)').name, itemOf('쿠키(4)').n], ['쿠키', 4]);
});

test('a continued reply is the same reply: a fate card is not spent by it', async () => {
    const t = await setup({ apps: ['fate'], chat: chatOf([{ reply: 'a' }]) });
    t.md.apps.fate = { now: { n: 0, left: 4, day: 1 } };
    t.setGen('continue'); t.E.onReply();
    assert.equal(t.md.apps.fate.now.left, 4);
    t.setGen('normal'); t.E.onReply();
    assert.equal(t.md.apps.fate.now.left, 3);
});

test('hiding the record line never takes a picture out of the reply (4.26.1 took one with a long alt)', async () => {
    page();
    const { stripDrawn } = await import(src('st/tailhide.js'));
    const mes = '하루가 문을 열었다.\n\n![비 오는 카페 거리의 밤 풍경](x.png)\n\n도윤이 웃었다.\n\n<meatball4>\n[ 📅 3월 2일 · 📍 카페 ]\n</meatball4>';
    const el = document.createElement('div');
    el.innerHTML = '<p>하루가 문을 열었다.</p><p><img src="x.png" alt="비 오는 카페 거리의 밤 풍경"></p><p>도윤이 웃었다.</p><p>[ <img alt="📅"> 3월 2일 · 📍 카페 ]</p>';
    assert.equal(stripDrawn(el, mes), true);
    assert.ok(el.querySelector('img[src="x.png"]'), 'the picture stays');
    assert.doesNotMatch(el.textContent, /3월 2일/);
});

test('route words: «stairs», «trail», «business» are not flights, trains or buses', async () => {
    const { TRANSPORT } = await import(src('ui/citymap.js'));
    const kind = (x) => TRANSPORT.find(([, , r]) => r.test(x))?.[0];
    assert.equal(kind('up the stairs, 2 min'), 'footprints');
    assert.notEqual(kind('along the trail'), 'train-front');
    assert.notEqual(kind('business district'), 'bus');
    assert.equal(kind('airport shuttle'), 'plane');
    assert.equal(kind('배 40분'), 'ship');
});

test('미트볼 순간: every block leaves the saved text, and a name may hold an apostrophe', async () => {
    const P = await import(new URL('../moment/src/parse.js', import.meta.url).href);
    assert.equal(P.stripMoment('가\n<moment who="a">x</moment>\n나\n<moment who="b">y</moment>'), '가\n나');
    assert.equal(P.parseMoment('<moment type="talk" who="Jo\'anne">\nline: 안녕\nend: no\n</moment>').who, "Jo'anne");
    assert.equal(P.parseMoment('<moment type=talk who=“도윤”>\nline: 응\n</moment>').who, '도윤');
});

test('미트볼 순간: a dry run or a quiet call never touches the open talk; nothing is put back once stopped', () => {
    const s = read('moment/src/moment.js');
    assert.match(s, /function beforeGen\(type, opts, dry\) \{\n[^\n]*\n\s*if \(dry \|\| type === 'quiet' \|\| opts\?\.quiet_prompt\) return;/);
    assert.match(s, /function arm\(\) \{\n\s*if \(!S\.live\) return;/);
    assert.match(read('moment/src/sheet.js'), /draft = root\.querySelector\('\.mbm-inrow > textarea'\)/);
});
