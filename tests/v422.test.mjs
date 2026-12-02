// 4.22: 고정 명단 · 지갑/가방 따로 · 물건/장소 선 아이콘(늦게 불러오기) · 마스코트 창 · 연인의 쪽지 · 패널에 모든 앱.
// Every name, place, thing and line here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, readdirSync } from 'node:fs';
import { setup, chatOf, page, src, apiFor } from './harness.mjs';

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));
const CHAT = () => chatOf([{ user: '안녕' }, { reply: '골목 빵집 문이 열렸다. 도윤이 고개를 들었다. 창가에는 미루와 보람이 앉아 있었다.' }], '도윤');
function stage({ W = 1600 } = {}) {
    const dom = page(), d = dom.window.document;
    d.head.insertAdjacentHTML('beforeend', '<link id="mb4-win-css">');
    d.body.insertAdjacentHTML('beforeend', '<div id="top-bar"></div><div id="sheld"><div id="form_sheld"><textarea id="send_box"></textarea></div></div><div id="extensionsMenu"></div>');
    Object.defineProperty(dom.window, 'innerWidth', { get: () => W, configurable: true });
    return { dom, d };
}
// a pretend SillyTavern around a harness engine: settings, this chat's data, and the runtime the window asks things of
function world(t, settings = {}, apps = []) {
    const s = { meatball4: { v: 1, on: true, asked: true, apps: Object.fromEntries(apps.map((id) => [id, { on: true }])), ...settings } };
    Object.assign(t.cfg, s.meatball4); s.meatball4 = t.cfg;
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: s, saveSettingsDebounced() {}, saveMetadataDebounced() {}, chatMetadata: { meatball4: t.md }, chat: t.chat, name1: '하나', name2: '도윤', getCurrentChatId: () => 'c1', characters: [], getRequestHeaders: () => ({}), eventSource: { on() {} }, event_types: {} }) };
    const R = { engine: t.E, isOn: (id) => t.E.reg.has(id), setApp: async () => '', externals: () => [], active: () => t.E.reg.list(), redrawFrame() {}, tailTodo: () => 0, tailCount: () => 0, kick() {}, tailRegex: () => null, syncTails: () => 0, clearTails: () => 0 };
    return { R, c: t.cfg };
}
const READ = '<mb>\nwith: =도윤, 미루, 보람\nnpc: 도윤=빵집 주인 | "도윤이 고개를 들었다"\nnpc: 미루=단골손님 | "창가에는 미루와 보람이"\nnpc: 보람=옆 학교 학생 | "창가에는 미루와 보람이"\ntie: 하나-미루=friends\n</mb>';

// ───────────────────────── 📌 고정 명단 ─────────────────────────
test('roster: a new chat starts with the card\'s own character only; new names from the reader are not stored at all', async () => {
    const t = await setup({ apps: ['scene', 'people', 'bonds'], chat: chatOf([{ user: '안녕' }], '도윤'), user: '하나', char: '도윤', answers: [READ] });
    assert.deepEqual(t.E.roster(), ['도윤']);
    assert.equal(t.md.roster.seed, 'card');
    await t.arrive('골목 빵집 문이 열렸다. 도윤이 고개를 들었다. 창가에는 미루와 보람이 앉아 있었다.');
    assert.deepEqual(Object.keys(t.state('people').list), ['도윤']);
    assert.deepEqual(t.state('scene').with, ['도윤']);
    assert.deepEqual(Object.keys(t.state('bonds').pairs ?? {}), []);
    const saved = JSON.stringify(t.md);
    assert.equal(/미루|보람/.test(saved), false, 'nothing about them is kept anywhere — not among the kept lines, not among the dropped');
    assert.equal(t.E.stats.rosterSkipped, 3);
});
test('roster: the reader is told whom to track (one rule line instead of the list of known people), so the prompt does not grow', async () => {
    const mk = async (roster) => { const t = await setup({ apps: ['scene', 'people'], chat: CHAT(), user: '하나', char: '도윤', answers: ['<mb>none</mb>'] }); if (roster === false) t.cfg.roster = false; t.record(1, [['npc', '도윤=빵집 주인'], ['npc', '미루=단골손님'], ['npc', '보람=학생'], ['with', '=도윤, 미루, 보람']]); if (roster) t.E.setRoster(roster); await t.arrive('다음 답.'); return t.E.stats.lastPrompt; };
    const on = await mk(['도윤']), off = await mk(false);
    assert.match(on, /People: write lines only about 도윤, 하나\. Everyone else is ignored: no other line may name them\. Only "with" lists everyone physically present, these names or not\./);
    assert.equal(/known people:/.test(on), false);
    assert.equal(/미루|보람/.test(on.split('[NEW TEXT]')[0]), false, 'people who are not tracked cost nothing');
    assert.match(off, /known people: 도윤, 미루, 보람/);
    assert.equal(/People: write lines only about/.test(off), false);
    assert.ok(on.split('[NEW TEXT]')[0].length <= off.split('[NEW TEXT]')[0].length + 140, 'about one sentence, and shorter once people are hidden');
});
test('roster: an existing chat keeps everyone it already knows (nothing vanishes); unticking hides, ticking again brings the data back', async () => {
    const t = await setup({ apps: ['scene', 'people', 'bonds'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [['with', '=도윤, 미루, 보람'], ['npc', '미루=단골손님, 수다스럽다'], ['npc', '보람=옆 학교 학생'], ['tie', '하나-미루=friends']]);
    assert.deepEqual([...t.E.roster()].sort(), ['도윤', '미루', '보람'].sort());
    assert.equal(t.md.roster.seed, 'known');
    t.E.setRoster(['도윤', '보람']);
    assert.deepEqual(Object.keys(t.state('people').list).sort(), ['도윤', '보람'].sort());
    assert.deepEqual(t.state('scene').with, ['도윤', '보람']);
    assert.equal(Object.keys(t.state('bonds').pairs ?? {}).length, 0);
    assert.equal(/미루/.test(JSON.stringify(t.E.note())), false, 'not in what the main model is told');
    assert.equal(t.E.log()[0].L.some((l) => /미루/.test(l[1])), false, 'not in the record view');
    assert.equal(t.E.log()[0].L.find((l) => l[0] === 'with').raw, '=도윤, 미루, 보람', 'the line itself is still there, as recorded');
    assert.ok(/미루=단골손님/.test(JSON.stringify(t.md.ev)), 'kept in the data');
    assert.ok(t.E.known().includes('미루'), 'still offered on the roster screen');
    t.E.setRoster(['도윤', '보람', '미루']);
    assert.equal(t.state('people').list['미루'].about, '단골손님, 수다스럽다');
    assert.ok(t.state('scene').with.includes('미루'));
    assert.equal(Object.keys(t.state('bonds').pairs ?? {}).length, 1);
});
test('roster: switched off -> as before (every name joins); a group starts with all of its members; 4.21\'s «인물 고정» becomes the roster', async () => {
    const t = await setup({ apps: ['scene', 'people'], chat: chatOf([{ user: '안녕' }], '도윤'), user: '하나', char: '도윤', answers: [READ] });
    t.cfg.roster = false;
    assert.equal(t.E.roster(), null);
    await t.arrive('골목 빵집 문이 열렸다. 도윤이 고개를 들었다. 창가에는 미루와 보람이 앉아 있었다.');
    assert.deepEqual(Object.keys(t.state('people').list).sort(), ['도윤', '미루', '보람'].sort());
    const g = await setup({ apps: ['scene'], chat: chatOf([{ user: '안녕' }], '도윤'), user: '하나', char: '도윤' });
    g.E.host.cast = () => ['도윤', '미루'];
    assert.deepEqual(g.E.roster(), ['도윤', '미루']);
    const k = await setup({ apps: ['scene', 'people'], chat: CHAT(), user: '하나', char: '도윤' });
    k.record(1, [['npc', '미루=단골손님'], ['npc', '보람=학생']]);
    k.md.apps.people = { lock: { on: true, names: ['미루'] } };
    assert.deepEqual(k.E.roster(), ['미루', '도윤']);
    assert.equal(k.md.apps.people.lock.on, false);
});
test('roster: the 인물 window — a checklist of everyone known (hidden ones too) and a box to add a name', async () => {
    page();
    const t = await setup({ apps: ['scene', 'people'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [['npc', '미루=단골손님'], ['npc', '보람=학생'], ['with', '=도윤, 미루, 보람']]);
    t.E.setRoster(['도윤', '미루']);
    const el = document.createElement('div');
    const draw = async () => { const api = await apiFor(t.E, 'people', { draw: () => {} }); (await import(src('apps/people.js'))).default.render(el, api); };
    await draw();
    const boxes = [...el.querySelectorAll('[data-roster] input[data-act="rost"]')];
    // 4.27.4: the 명단 shows only who is tracked; the rest wait in ONE folded box at the bottom (📦 안 쓰는 이름)
    assert.deepEqual(boxes.map((b) => [b.dataset.v, b.checked]), [['도윤', true], ['미루', true]]);
    const idle = el.querySelector('[data-idle]');
    assert.ok(idle && !idle.open, 'folded'); assert.match(idle.textContent, /보람/);
    assert.ok(idle.querySelector('[data-go="faces"][data-fname="보람"]'), '🙂 face only');
    assert.equal(el.textContent.includes('옆 학교'), false);
    click(idle.querySelector('[data-act="rback"][data-v="보람"]'));
    assert.deepEqual(t.E.roster(), ['도윤', '미루', '보람']);
    await draw();
    el.querySelector('[data-f="rname"]').value = '골목 고양이';
    click(el.querySelector('[data-act="radd"]'));
    assert.ok(t.E.roster().includes('골목 고양이'));
    await draw();
    click(el.querySelector('[data-act="rostoff"]'));
    assert.equal(t.cfg.roster, false);
});

// ───────────────────────── 💰 지갑 · 🎒 가방 ─────────────────────────
test('wallet: money only — a balance card, a short ledger, 받음/씀 with a tiny inline form; no bag, no item chips', async () => {
    page();
    const t = await setup({ apps: ['wallet'], chat: CHAT(), user: '하나', char: '도윤' });
    t.md.apps.wallet = { startCash: 9000, unit: '원' };
    t.record(1, [['cash', '-1800 | 단팥빵'], ['cash', '+5000 | 심부름 값'], ['got', '우산'], ['got', '단팥빵 ×2']]);
    const el = document.createElement('div');
    const draw = async () => { const api = await apiFor(t.E, 'wallet', { draw: () => {} }); (await import(src('apps/wallet.js'))).default.render(el, api); };
    await draw();
    assert.equal(el.querySelector('.mb4-bal-n b').textContent, '12,200');
    assert.equal(el.querySelector('.mb4-bal-n span').textContent, '원');
    assert.match(el.querySelector('.mb4-bal-d').textContent, /\+5,000 · −1,800/);
    assert.deepEqual([...el.querySelectorAll('.mb4-led > li')].map((li) => [li.className, li.querySelector('.mb4-led-t').textContent, li.querySelector('b').textContent]), [['in', '심부름 값', '+5,000'], ['out', '단팥빵', '−1,800']]);
    assert.equal(/우산|가방/.test(el.textContent), false, 'nothing of the bag here');
    assert.equal(el.querySelectorAll('.mb4-chip, .mb4-chips, [data-act="drop"], [data-act="add"]').length, 0);
    assert.equal(el.querySelector('[data-debts]'), null, 'no debts: no section');
    assert.equal(el.querySelector('.mb4-bal-form'), null);
    click(el.querySelector('[data-act="form"][data-v="out"]')); await draw();
    el.querySelector('[data-f="amt"]').value = '700'; el.querySelector('[data-f="label"]').value = '우유';
    click(el.querySelector('[data-act="put"]'));
    assert.equal(t.state('wallet').cash, 9000 - 1800 + 5000 - 700);
    assert.equal(t.state('wallet').log.at(-1).why, '우유');
    t.md.apps.wallet.loans = [{ lender: '미루', owed: 3000, from: 1, rate: 0, due: null }];
    await draw();
    assert.ok(el.querySelector('[data-debts]').textContent.includes('미루'));
    assert.ok(el.querySelector('[data-act="rules"]'), 'a settings icon for 돈 규칙');
});
test('wallet: nothing recorded -> an empty-state line, never a giant «0»', async () => {
    page();
    const t = await setup({ apps: ['wallet'], chat: CHAT(), user: '하나', char: '도윤' });
    const el = document.createElement('div'), mod = (await import(src('apps/wallet.js'))).default;
    mod.render(el, await apiFor(t.E, 'wallet'));
    assert.ok(el.querySelector('.mb4-bal.none'));
    assert.equal(el.querySelector('.mb4-bal-n'), null);
    assert.match(el.querySelector('.mb4-bal-none').textContent, /아직 적힌 돈이 없어요/);
    assert.match(el.querySelector('.mb4-ledger').textContent, /아직 내역이 없어요/);
    assert.equal(/<b>0<\/b>/.test(el.innerHTML), false);
    assert.equal(/<b>0<\/b>/.test(mod.widget(t.state('wallet'), t.E.envOf('wallet'))), false);
});
test('bag: its own window — square slots four a row, dashed empty ones, a count badge, a detail strip; it never opens the wallet', async () => {
    page();
    const B = await import(src('ui/bag.js'));
    const t = await setup({ apps: ['wallet', 'bag'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [['got', '우산'], ['got', '단팥빵 ×2'], ['got', '편지 | from 도윤']]);
    const body = document.createElement('div'), fixes = [];
    const ctx = { hasChat: true, on: true, state: () => t.state('bag'), fix: (k, v) => { fixes.push([k, v]); return t.E.fix(k, v); }, toast() {}, redraw: () => B.draw(body, ctx) };
    B.select(''); B.draw(body, ctx);
    const slots = [...body.querySelectorAll('.mb4-inv > .mb4-inv-s')];
    assert.equal(slots.length, B.capacity(3)); assert.equal(B.capacity(3), 12); assert.equal(B.capacity(12), 16);
    assert.deepEqual(slots.filter((s) => s.dataset.item).map((s) => [s.dataset.item, s.querySelector('i')?.textContent ?? '']), [['편지', ''], ['단팥빵', '2'], ['우산', '']]);
    assert.equal(slots.filter((s) => s.classList.contains('empty')).length, 9);
    assert.equal(body.querySelector('[data-detail]'), null);
    assert.equal(body.querySelectorAll('.mb4-chip, [data-go="app:wallet"]').length, 0, 'no pill-shaped item chips, no door to the wallet');
    assert.match(read('win.css'), /\.mb4-inv \{[^}]*|/); assert.match(read('style.css'), /\.mb4-inv \{ display: grid; grid-template-columns: repeat\(4, 1fr\)/);
    click(body.querySelector('.mb4-inv [data-item="편지"]'));
    const d = body.querySelector('[data-detail]');
    assert.equal(d.querySelector('.mb4-inv-dt b').textContent, '편지');
    assert.equal(d.querySelector('.mb4-inv-dt small').textContent, '「도윤에게 받음」');
    assert.deepEqual([...d.querySelectorAll('.mb4-pills [data-b]')].map((b) => b.dataset.b), ['give', 'use', 'icon', 'drop']);
    // 건네기: 「미트볼 순간」 answers when it is there; alone, the words go to the input box
    let asked = null; const on = (e) => { asked = e.detail.item; e.preventDefault(); };
    document.addEventListener('mb4:give', on); click(body.querySelector('[data-b="give"]')); document.removeEventListener('mb4:give', on);
    assert.equal(asked, '편지');
    click(body.querySelector('[data-b="give"]'));
    assert.match(document.getElementById('send_textarea').value, /편지를 건넨다/);
    click(body.querySelector('.mb4-inv [data-item="단팥빵"]')) ; click(body.querySelector('.mb4-inv [data-item="단팥빵"]'));
    click(body.querySelector('.mb4-inv [data-item="단팥빵"]'));
    click(body.querySelector('[data-b="use"]'));
    assert.deepEqual(fixes.at(-1), ['lost', '단팥빵']); assert.ok((t.state('bag').qty['단팥빵'] ?? 1) <= 1); assert.ok(t.state('bag').items.includes('단팥빵'), 'one of two is left');
    body.querySelector('[data-add]').value = '낡은 열쇠 ×2'; click(body.querySelector('[data-b="add"]'));
    assert.deepEqual(fixes.at(-1), ['got', '낡은 열쇠 ×2']);
    assert.equal(/app:wallet/.test(read('src/ui/bag.js')), false);
});

// ───────────────────────── 선 아이콘: 낱말 -> 그림 ─────────────────────────
test('icons: Korean words pick the drawing — counts and particles do not matter; nothing fits -> the box / the pin', async () => {
    const D = await import(src('core/icondict.js')), SET = (await import(src('ui/lucide-all.js'))).default;
    const item = { '열쇠': 'key', '낡은 열쇠 ×2': 'key', '열쇠를': 'key', '검': 'sword', '검을': 'sword', '장검': 'sword', '칼': 'sword', '단팥빵 2개': 'croissant', '사과 (3)': 'apple', '감기약': 'pill', '붕대': 'bandage', '도윤의 편지': 'mail',
        '핸드폰': 'smartphone', '티셔츠': 'shirt', '반지': 'gem', '서류': 'file-text', '종이': 'file-text', '커피': 'coffee', '우산': 'umbrella', '권총': 'crosshair', 'steel sword x3': 'sword', '이상한 물건': 'package', '': 'package' };
    for (const [name, icon] of Object.entries(item)) assert.equal(D.iconFor(name), icon, name);
    const place = { '병원': 'hospital', '학교 > 2학년 교실': 'school', '집': 'house', '우리집': 'house', '카페': 'coffee', '골목 빵집': 'croissant', '항구': 'anchor', '공원': 'tree-pine', '바다': 'waves-horizontal', '숲': 'trees', '성': 'castle', '배': 'ship', '어딘가': 'map-pin' };
    for (const [name, icon] of Object.entries(place)) assert.equal(D.iconFor(name, 'place'), icon, name);
    assert.equal(D.keyOf('낡은  열쇠 ×2'), '낡은열쇠'); assert.equal(D.plain('사과 (3)'), '사과'); assert.equal(D.plain('편지 | from 도윤'), '편지');
    const ko = [...D.ITEM_ROWS, ...D.PLACE_ROWS].flatMap((r) => r[1].split(' ')).filter((w) => /[가-힣]/.test(w));
    assert.ok(new Set(ko).size >= 300, `${new Set(ko).size} Korean words`);
    for (const [icon] of [...D.ITEM_ROWS, ...D.PLACE_ROWS]) assert.ok(SET[icon], `${icon} is in the set`);
    assert.ok(SET.package && SET['map-pin']);
    // the person's own pick wins, per name
    assert.equal(D.iconFor('낡은 열쇠 ×2', 'item', { 낡은열쇠: 'gem' }), 'gem');
    assert.equal(D.iconFor('다른 열쇠', 'item', { 낡은열쇠: 'gem' }), 'key');
    // the picker: Korean dictionary words and English icon names
    const names = Object.keys(SET);
    assert.equal(D.searchIcons('열쇠', names)[0], 'key');
    assert.ok(D.searchIcons('sword', names).includes('swords'));
    assert.ok(D.searchIcons('빵', names).includes('croissant'));
    assert.deepEqual(D.searchIcons('', names), []);
    assert.equal(/ask\(|classify\(|generate/.test(read('src/core/icondict.js') + read('src/ui/bigico.js')), false, 'no model call picks an icon');
});
test('icons: the big set is one module, fetched on first need (never at start), once; waiting slots are filled in; picks are remembered', async () => {
    const { d } = stage();
    const t = await setup({ apps: ['wallet'], chat: CHAT(), user: '하나', char: '도윤' });
    const { c } = world(t, {}, ['wallet']);
    // nothing imports the big set statically
    for (const f of ['index.js', ...readdirSync(new URL('../src/ui/', import.meta.url)).map((x) => `src/ui/${x}`), ...readdirSync(new URL('../src/st/', import.meta.url)).map((x) => `src/st/${x}`), ...readdirSync(new URL('../src/core/', import.meta.url)).map((x) => `src/core/${x}`)]) {
        if (f.endsWith('lucide-all.js')) continue;
        assert.equal(/^import [^;]*lucide-all\.js/m.test(read(f)), false, f);
        if (!f.endsWith('bigico.js')) assert.equal(/^import [^;]*icondict\.js/m.test(read(f)), false, f);
    }
    assert.match(read('src/ui/bigico.js'), /Promise\.all\(\[import\('\.\/lucide-all\.js'\), import\('\.\.\/core\/icondict\.js'\)\]\)/);
    const size = statSync(new URL('../src/ui/lucide-all.js', import.meta.url)).size;
    assert.ok(size < 400 * 1024, `${size} bytes`);
    const big = await import(src('ui/bigico.js'));
    if (!big.ready()) {                                               // (another test in this run may have needed it already)
        assert.equal(big.loads(), 0, 'importing the module fetches nothing');
        d.body.insertAdjacentHTML('beforeend', `<div id="slot">${big.thing('낡은 열쇠 ×2', 16)}</div>`);
        const svg = d.querySelector('#slot svg');
        assert.equal(svg.dataset.thing, '낡은 열쇠 ×2'); assert.equal(big.loads(), 1, 'the first slot asked for it');
        await big.load();
        assert.equal(svg.dataset.ico, 'key'); assert.equal(svg.hasAttribute('data-thing'), false, 'filled in where it stood');
    }
    await big.load(); await big.load();
    assert.equal(big.loads(), 1, 'fetched once');
    assert.match(big.thing('감기약', 16), /data-ico="pill"/);
    assert.match(big.thing('골목 빵집', 16, 'place'), /data-ico="croissant"/);
    assert.match(big.place('어딘가 낯선 곳', 'home', 16), /data-ico="house"/);
    assert.match(big.thing('이름 모를 것', 16), /data-ico="package"/);
    assert.ok(big.setPick('낡은 열쇠 ×2', 'gem'));
    assert.equal(c.thingIco.item['낡은열쇠'], 'gem', 'saved in the settings, per item name');
    assert.match(big.thing('낡은 열쇠', 16), /data-ico="gem"/);
    big.setPick('낡은 열쇠', '');
    assert.match(big.thing('낡은 열쇠', 16), /data-ico="key"/);
    assert.ok(big.search('편지').includes('mail')); assert.ok(big.iconNames().length > 2000);
    assert.match(big.chipThing('🎒 +낡은 열쇠'), /data-ico="key".*\+낡은 열쇠/s);
    assert.equal(big.chipThing('💰 +300'), '');
    assert.ok(read('img/LUCIDE-LICENSE.txt').includes('ISC License'));
});

// ───────────────────────── 🐱 마스코트 ─────────────────────────
test('mascot: a tap on the face opens the 마스코트 window (not 생활); uploads come before the pack; neither -> the cat line icon', async () => {
    const { d } = stage();
    const t = await setup({ apps: ['scene', 'wallet', 'life'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [['loc', '골목 빵집'], ['with', '=도윤']]);
    const { R, c } = world(t, { conpack: false, panel: { open: true } }, ['scene', 'wallet', 'life']);
    const P = await import(src('ui/panel.js'));
    P.draw(t.E); await wait();
    const face = d.querySelector('#mb4-panel [data-sec="me"] .mb4-me-f');
    assert.equal(face.dataset.view, 'mascot');
    assert.ok(face.querySelector('.mb4-ava-cat svg'), 'no pack, no picture: the cat');
    assert.deepEqual(P.mascotPic('idle'), { kind: 'cat', src: '' });
    c.conpack = true; c.mascot = { idle: 'think', pics: {} };
    assert.match(P.mascotPic('idle').src, /mascot_think\.webp/); assert.equal(P.mascotPic('idle').kind, 'pack');
    assert.match(P.mascotPic('sad').src, /mascot_sad\.webp/, 'the moods keep their own face');
    const PNG = 'data:image/png;base64,iVBORw0KGgo=';
    c.mascot.pics.idle = PNG;
    assert.deepEqual(P.mascotPic('idle'), { kind: 'mine', src: PNG });
    assert.deepEqual(P.mascotPic('happy'), { kind: 'mine', src: PNG }, '「평소」 alone stands in for the other moods');
    // the window
    const M = await import(src('ui/mascotwin.js'));
    const body = d.createElement('div'); let packSet = null, drawn = 0;
    const ctx = { P, pack: { get on() { return c.conpack === true; }, set: (on) => { packSet = on; c.conpack = on; } }, toast() {}, redraw: () => { drawn++; M.draw(body, ctx); }, shrink: async (f) => (f.type === 'image/png' ? PNG : (() => { throw new Error('type'); })()) };
    delete c.mascot.pics.idle;
    M.draw(body, ctx);
    assert.deepEqual([...body.querySelectorAll('[data-face]')].map((b) => b.dataset.face), ['idle', 'happy', 'party', 'sad', 'sleep', 'surprise', 'think']);
    assert.ok(body.querySelector('[data-face="think"]').classList.contains('on'));
    click(body.querySelector('[data-face="happy"]')); assert.equal(c.mascot.idle, 'happy');
    assert.deepEqual([...body.querySelectorAll('[data-up]')].map((i) => i.dataset.up), ['idle', 'happy', 'sad', 'sleep']);
    const inp = body.querySelector('[data-up="sad"]');
    Object.defineProperty(inp, 'files', { value: [{ type: 'image/png', size: 1000 }], configurable: true });
    inp.dispatchEvent(new window.Event('change', { bubbles: true })); await wait();
    assert.equal(c.mascot.pics.sad, PNG); assert.ok(body.querySelector('[data-mood="sad"] img'));
    click(body.querySelector('[data-unpic="sad"]')); assert.equal(c.mascot.pics.sad, undefined);
    click(body.querySelector('[data-pack]')); assert.equal(packSet, false);
    assert.equal(body.querySelectorAll('[data-face]').length, 0, 'no pack: nothing to pick from');
    assert.ok(body.querySelector('.mb4-masc-cat svg'));
    assert.equal(body.querySelector('[data-pack]').dataset.pack, '1', 'now it offers 받기');
    // what may be kept: a small picture only
    assert.equal(M.setPic(c.mascot, 'idle', 'javascript:alert(1)'), false);
    assert.equal(M.setPic(c.mascot, 'idle', `data:image/png;base64,${'A'.repeat(M.MAX_DATA)}`), false);
    assert.equal(M.SIZE, 128);
    const win = await import(src('ui/win.js'));
    await win.open(R, 'mascot'); await wait();
    assert.equal(d.querySelector('#mb4-win .mb4-title').textContent, '마스코트');
    assert.ok(d.querySelector('#mb4-win [data-mine]'));
    win.close(); P.unmount();
});

// ───────────────────────── 💌 연인의 쪽지 ─────────────────────────
test('touch note: an ink card (heart avatar · «NAME의 쪽지 · 방금» · the words · 답장 / 나중에 · a small ✕), then a dot on 「사람」', async () => {
    const { d } = stage();
    const t = await setup({ apps: ['scene', 'bonds', 'touch', 'contacts'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [['loc', '골목 빵집'], ['with', '=도윤'], ['tie', '하나-도윤=lovers']]);
    world(t, { panel: { open: false } }, ['scene', 'bonds', 'touch', 'contacts']);
    const LN = await import(src('ui/lovenote.js')), P = await import(src('ui/panel.js'));
    const now = Date.now();
    t.md.apps.touch = { note: { text: '밥 챙겨 먹어. — 도윤', who: '도윤', at: now - 5000 } };
    const html = LN.cardHtml(t.md.apps.touch.note, now);
    assert.match(html, /<small>도윤의 쪽지 · 방금<\/small><p>밥 챙겨 먹어\.<\/p>/);
    assert.equal(LN.ago(now - 5 * 60000, now), '5분 전');
    P.draw(t.E); await wait();
    const card = d.getElementById('mb4-lnote');
    assert.ok(card && card.classList.contains('mb4-lnote'));
    assert.ok(card.querySelector('.mb4-lnote-a svg'), 'a small round heart avatar');
    assert.deepEqual([...card.querySelectorAll('.mb4-lnote-b button')].map((b) => b.textContent.trim()), ['답장', '나중에']);
    assert.ok(card.querySelector('.mb4-lnote-x svg'));
    assert.equal(/\p{Extended_Pictographic}/u.test(card.textContent), false);
    const css = read('style.css');
    assert.match(css, /\.mb4-lnote \{[^}]*border: var\(--mb-bw\) solid var\(--mb-ink\)[^}]*background: var\(--mb-pink\)[^}]*box-shadow: 2px 2px 0/);
    assert.match(css, /--mb-pink: color-mix\(in srgb, color-mix\(in srgb, #ee7fa5 72%, var\(--mb-accent\)\)/, 'a soft pink mixed from the theme');
    assert.equal(/rotate\(/.test(/\.mb4-lnote[^{]*\{[^}]*\}/.exec(css)[0]), false, 'not a tilted sticky note');
    assert.equal(/mb4-sticky/.test(read('src/ui/win.js')), false);
    // 나중에: the card goes, the dot stays on the rail's 사람 and on the section
    click(card.querySelector('[data-ln="later"]'));
    assert.equal(d.getElementById('mb4-lnote'), null);
    P.draw(t.E); await wait();
    assert.equal(d.getElementById('mb4-lnote'), null, 'shown once by itself');
    assert.ok(d.querySelector('#mb4-panel .mb4-rail [data-rail="people"] .mb4-ndot.acc'));
    P.setOpen(true); await wait();
    assert.ok(d.querySelector('#mb4-panel [data-sec="people"] .mb4-sh .mb4-hdot'));
    // the row in 사람 brings it back; 답장 asks 「미트볼 순간」 for a text reply, and opens 연락 when nobody answers
    click(d.querySelector('#mb4-panel [data-sec="people"] [data-note]'));
    assert.ok(d.getElementById('mb4-lnote'));
    const seen = []; const onTalk = (e) => seen.push(['talk', e.detail.who, e.detail.type]), onOpen = (e) => seen.push(['open', e.detail.view]);
    d.addEventListener('mb4:talk', onTalk); d.addEventListener('mb4:open', onOpen);
    click(d.querySelector('#mb4-lnote [data-ln="reply"]'));
    assert.deepEqual(seen, [['talk', '도윤', 'text'], ['open', 'app:contacts']]);
    assert.equal(t.md.apps.touch.note.read, true);
    P.draw(t.E); await wait();
    assert.equal(d.querySelector('#mb4-panel [data-note]'), null, 'read: the dot is gone');
    assert.equal(t.md.apps.touch.note.text, '밥 챙겨 먹어. — 도윤', 'the note itself stays in the touch app');
    // with 「미트볼 순간」 answering, the 연락 window is not opened
    t.md.apps.touch.note = { text: '보고 싶어서 몰래 썼어 — 도윤', who: '도윤', at: now };
    seen.length = 0; const answer = (e) => e.preventDefault(); d.addEventListener('mb4:talk', answer);
    LN.show(t.E, true); click(d.querySelector('#mb4-lnote [data-ln="reply"]'));
    assert.deepEqual(seen, [['talk', '도윤', 'text']]);
    for (const [ev, f] of [['mb4:talk', onTalk], ['mb4:open', onOpen], ['mb4:talk', answer]]) d.removeEventListener(ev, f);
    P.unmount();
});

// ───────────────────────── 패널: 켠 앱은 전부 ─────────────────────────
test('panel plan: every switched-on app is on the rail in its group and has a section or a row; an app that is off is nowhere', async () => {
    const { plan, move, FULL_DEFAULT } = await import(src('core/panelplan.js'));
    const apps = [{ id: 'scene', group: 'state' }, { id: 'wallet', group: 'state' }, { id: 'director', group: 'direct' }, { id: 'memo', group: 'direct' }, { id: 'dice', group: 'fun' }, { id: 'news', group: 'fun' }, { id: 'outside', group: 'ext' }];
    const L = plan(apps, {});
    assert.deepEqual(L.rail.map((g) => [g.id, g.apps]), [['state', ['scene', 'wallet']], ['direct', ['director', 'memo']], ['fun', ['dice', 'news', 'outside']]]);
    assert.deepEqual(L.order, ['scene', 'me', 'people', 'todo', 'bag', 'a:director', 'a:memo', 'a:dice', 'g:state', 'g:direct', 'g:fun']);
    assert.deepEqual(L.rows, { 'g:state': ['scene', 'wallet'], 'g:direct': [], 'g:fun': ['news', 'outside'] });
    for (const a of apps) assert.ok(L.order.includes(`a:${a.id}`) || Object.values(L.rows).some((r) => r.includes(a.id)), a.id);
    assert.equal(L.shown.includes('g:direct'), false, 'an empty group is not drawn');
    assert.ok(['director', 'dice', 'fortune', 'twist', 'memo', 'choices'].every((id) => FULL_DEFAULT.includes(id)));
    // the person's arrangement: order, hidden entries, section or row
    const P = { order: move(L.order, 'a:dice', -6), hide: { bag: true }, full: { news: true, memo: false } };
    const L2 = plan(apps, P);
    assert.equal(L2.order[1], 'a:dice'); assert.equal(L2.shown.includes('bag'), false);
    assert.ok(L2.order.includes('a:news') && !L2.order.includes('a:memo')); assert.deepEqual(L2.rows['g:direct'], ['memo']);
    assert.deepEqual(plan(apps.filter((a) => a.id !== 'dice'), P).order.includes('a:dice'), false, 'switched off: gone');
    assert.deepEqual(move(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
});
test('panel: the rail shows only the switched-on apps, grouped 상태 · 지시 · 재미; unfolded, each has a section or a row; one-tap actions work', async () => {
    const { d } = stage();
    const ON = ['scene', 'people', 'wallet', 'bag', 'director', 'memo', 'choices', 'echo', 'dice', 'fortune', 'twist', 'news'];
    const t = await setup({ apps: ON, chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [['loc', '골목 빵집'], ['with', '=도윤'], ['gist', '하나가 빵집에 들렀다']]);
    t.md.apps.director = { scene: '비 오는 날 분위기로 천천히' };
    const { c } = world(t, { panel: { open: false } }, ON);
    const P = await import(src('ui/panel.js'));
    P.draw(t.E); await wait();
    const rail = d.querySelector('#mb4-panel .mb4-rail');
    const groups = [...rail.querySelectorAll('.mb4-rail-g')].map((g) => [g.dataset.group, [...g.querySelectorAll('[data-app]')].map((b) => b.dataset.app)]);
    assert.deepEqual(groups, [['state', ['scene', 'people', 'wallet', 'bag']], ['direct', ['director', 'echo', 'memo', 'choices']], ['fun', ['dice', 'news', 'fortune', 'twist']]]);
    assert.equal(rail.querySelectorAll('.mb4-rail-ln[data-group]').length, 3, 'a thin line before each group');
    for (const off of ['map', 'music', 'lore', 'contacts']) assert.equal(rail.querySelector(`[data-app="${off}"]`), null, `${off} is off: not there`);
    for (const b of rail.querySelectorAll('[data-app]')) { assert.equal(b.dataset.view, `app:${b.dataset.app}`); assert.ok(b.getAttribute('aria-label')); assert.ok(b.querySelector('svg')); }
    assert.match(read('style.css'), /\.mb4-rail \{[^}]*overflow-y: auto/);
    P.setOpen(true); await wait();
    const secs = [...d.querySelectorAll('#mb4-panel .mb4-pscroll > .mb4-sec')].map((s) => s.dataset.sec);
    // (4.24: the 선택지 card appears only while the newest reply has choices)
    assert.deepEqual(secs, ['scene', 'me', 'people', 'bag', 'a:director', 'a:memo', 'a:dice', 'a:fortune', 'a:twist', 'g:state', 'g:direct', 'g:fun']);
    const rows = [...d.querySelectorAll('#mb4-panel .mb4-arow')].map((r) => r.dataset.app);
    assert.deepEqual(rows, ['scene', 'people', 'wallet', 'bag', 'echo', 'news']);
    for (const id of ON) if (id !== 'choices') assert.ok(secs.includes(`a:${id}`) || rows.includes(id), `${id} has a section or a row`);
    assert.equal(d.querySelector('#mb4-panel [data-sec="scene"] .mb4-gist').textContent, '하나가 빵집에 들렀다');
    // 지시: what is hung up + the OOC switch
    const dir = d.querySelector('#mb4-panel [data-sec="a:director"]');
    assert.match(dir.textContent, /이 장면.*비 오는 날 분위기로 천천히/s);
    const ooc = () => d.querySelector('#mb4-panel [data-q="director:ooc"]');
    assert.equal(ooc().getAttribute('aria-checked'), 'false');
    click(ooc()); await wait();
    assert.equal(t.md.apps.director.ooc, true); assert.equal(ooc().getAttribute('aria-checked'), 'true');
    // 주사위: 굴리기 + the last result
    // (4.24: not rolled yet = a quiet one-line card, header + 굴리기)
    assert.ok(d.querySelector('#mb4-panel [data-sec="a:dice"]').classList.contains('mb4-quiet'));
    click(d.querySelector('#mb4-panel [data-q="dice:roll"]')); await wait();
    const r = t.md.apps.dice.roll;
    assert.ok(r.n >= 1 && r.n <= 20 && t.md.apps.dice.hist.length === 1);
    assert.equal(d.querySelector('#mb4-panel [data-sec="a:dice"] .mb4-die-n').textContent, String(r.n));
    assert.ok(/A die decided/.test(t.E.note().now), 'the roll rides with the next reply, as from the app itself');
    // 메모: add one from the panel
    const box = d.querySelector('#mb4-panel [data-qin="memo:add"]');
    box.value = '도윤은 존댓말을 쓰지 않는다'; click(d.querySelector('#mb4-panel [data-q="memo:add"]')); await wait();
    assert.deepEqual(t.md.apps.memo.items, [{ t: '도윤은 존댓말을 쓰지 않는다', on: true, pin: false }]);
    assert.match(d.querySelector('#mb4-panel [data-sec="a:memo"]').textContent, /도윤은 존댓말을 쓰지 않는다/);
    // 선택지 · 점집 · 이야기 장치: one tap opens the window
    assert.equal(d.querySelector('#mb4-panel [data-sec="a:choices"]'), null, '4.24: no choices waiting: no card');
    assert.ok(d.querySelector('#mb4-panel [data-sec="a:fortune"]').classList.contains('mb4-quiet') && d.querySelector('#mb4-panel [data-sec="a:fortune"] [data-view="app:fortune"]'));
    assert.ok(d.querySelector('#mb4-panel [data-sec="a:twist"] [data-view="app:twist"]'));
    // reorder · hide · section or row: saved, and drawn that way
    c.panel.order = P.moveEntry(P.planNow(t.E).order, 'a:dice', -6); c.panel.hide = { 'a:twist': true, bag: true }; c.panel.full = { news: true, memo: false };
    P.draw(t.E); await wait();
    const secs2 = [...d.querySelectorAll('#mb4-panel .mb4-pscroll > .mb4-sec')].map((s) => s.dataset.sec);
    assert.ok(secs2.indexOf('a:dice') < secs2.indexOf('people'));
    assert.equal(secs2.includes('a:twist') || secs2.includes('bag'), false);
    assert.ok(secs2.includes('a:news') && !secs2.includes('a:memo'));
    assert.ok([...d.querySelectorAll('#mb4-panel .mb4-arow')].some((x) => x.dataset.app === 'memo'));
    assert.ok(d.querySelector('#mb4-panel .mb4-rail [data-app="twist"]'), 'hidden from the unfolded panel, still one tap away on the rail');
    P.unmount();
});
test('windows: 설정 › 화면 꾸미기 saves 글자 크기 and goes back to the start; every app\'s own screen opens as a mini window', async () => {
    const { d } = stage();
    const { BUILTIN } = await import(src('apps/catalog.js'));
    const ALL = BUILTIN.map((a) => a.id);
    const t = await setup({ apps: ALL, chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [['loc', '바닷가 마을 > 골목 빵집'], ['with', '=도윤'], ['npc', '도윤=빵집 주인'], ['cash', '+1200|용돈'], ['got', '우산']]);
    const { R, c } = world(t, { panel: { open: true } }, ALL);
    const win = await import(src('ui/win.js')), P = await import(src('ui/panel.js'));
    P.draw(t.E); await wait();
    assert.equal(d.querySelectorAll('#mb4-panel .mb4-rail [data-app]').length, ALL.length, 'all of them on the rail');
    for (const id of ALL) {
        await win.open(R, `app:${id}`); await wait(5);
        const body = d.querySelector('#mb4-win .mb4-body');
        assert.ok(d.getElementById('mb4-win').classList.contains('mb4-open'), id);
        assert.equal(/화면을 그리지 못했어요|앱에서 오류가 났어요/.test(body.textContent), false, `${id} draws`);
        assert.ok(body.children.length > 0, `${id} has a screen`);
        assert.ok(d.querySelector('#mb4-win .mb4-title').textContent.trim().length > 0, id);
    }
    assert.equal(/💰|👥|🗺|🎬|🎲/u.test(d.querySelector('#mb4-win .mb4-top').textContent), false);
    await win.open(R, 'app:director'); await wait();
    assert.ok(d.querySelector('#mb4-win .mb4-title .mb4-de svg'), 'the title\'s emoji became its line icon');
    await win.open(R, 'set:look'); await wait();
    assert.ok(d.querySelector('#mb4-win [data-go="pset"]'));
    await win.open(R, 'set:people'); await wait();
    assert.ok(d.querySelector('#mb4-win [data-c="roster"]').checked);
    await win.open(R, 'pset'); await wait();
    assert.equal(d.querySelector('#mb4-win .mb4-title').textContent, '화면 꾸미기');   // (4.24: 패널 구성 became 🎨 화면 꾸미기)
    // 4.25: no list of every entry any more — 배치 · 글자 크기 (and, in the corner layout, the icon row)
    assert.equal(d.querySelector('#mb4-win [data-order]'), null, 'no «하나씩» list');
    click(d.querySelector('#mb4-win [data-fs="1.15"]')); await wait();
    assert.equal(c.panel.fs, 1.15);
    click(d.querySelector('#mb4-win [data-preset-reset]')); await wait();
    assert.equal(c.panel.order, undefined); assert.equal(c.panel.fs, undefined);
    win.close(); P.unmount();
});
test('📘 설정집 for other extensions: MeatballPack.lore() is read-only and says when there is no book', () => {
    const js = read('index.js');
    assert.match(js, /lore: \(\) => \{/);
    assert.match(js, /if \(!on\) return \{ on: false, text: '', at: 0 \};/);
    assert.match(js, /return \{ on: true, text, at:/);
    assert.match(read('src/apps/lore.js'), /st\.bookAt = card\.bookAt = Date\.now\(\)/);
});
