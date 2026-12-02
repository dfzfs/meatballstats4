// 4.24: what a real SillyTavern screen showed broken, kept from coming back.
//   corner cards cut off or crowded · a window turning its column into a list of titles · a small, grey, crowded map ·
//   a phone page wider than the phone (a centred dialog then showed cut on the left).
// Every name, place and line here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup, chatOf, page, apiFor, src } from './harness.mjs';

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

function stage({ left = 500, width = 600, W = 1600, H = 860 } = {}) {
    const dom = page(), d = dom.window.document;
    d.head.insertAdjacentHTML('beforeend', '<link id="mb4-win-css">');
    d.body.insertAdjacentHTML('beforeend', '<div id="top-bar"></div><div id="sheld"><div id="chat"></div><div id="form_sheld"><textarea id="send_textarea"></textarea></div></div><div id="extensionsMenu"></div>');
    const sh = d.getElementById('sheld'), box = { left, width, W, H };
    Object.defineProperty(sh, 'offsetLeft', { get: () => (sh.style.marginLeft ? parseFloat(sh.style.marginLeft) : box.left), configurable: true });
    Object.defineProperty(sh, 'offsetWidth', { get: () => (sh.style.width ? parseFloat(sh.style.width) : box.width), configurable: true });
    Object.defineProperty(dom.window, 'innerWidth', { get: () => box.W, configurable: true });
    Object.defineProperty(dom.window, 'innerHeight', { get: () => box.H, configurable: true });
    return { dom, d, box, sh };
}
async function world(settings = {}, apps = ['scene', 'wallet', 'todo', 'director', 'map', 'dice', 'memo', 'choices', 'fortune', 'twist']) {
    const t = await setup({ apps, chat: chatOf([{ user: '안녕' }, { reply: '골목 빵집 문이 열렸다.' }], '도윤'), user: '하나', char: '도윤' });
    const s = { meatball4: { v: 1, on: true, asked: true, apps: Object.fromEntries(apps.map((id) => [id, { on: true }])), ...settings } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: s, saveSettingsDebounced() {}, saveMetadataDebounced() {}, chatMetadata: { meatball4: t.md }, chat: t.chat, name1: '하나', name2: '도윤', getCurrentChatId: () => 'c1', characters: [], getRequestHeaders: () => ({}), eventSource: { on() {} }, event_types: {} }) };
    const R = { engine: t.E, isOn: (id) => t.E.reg.has(id), setApp: async () => '', externals: () => [], active: () => t.E.reg.list(), redrawFrame() {}, tailTodo: () => 0, tailCount: () => 0, kick() {}, tailRegex: () => null, syncTails: () => 0, clearTails: () => 0 };
    t.record(1, [['loc', '바닷가 마을 > 골목 빵집'], ['with', '=도윤'], ['cash', '+1200|용돈'], ['got', '우산'], ['promise', '하나>도윤=식빵 받아 가기']]);
    return { t, R, c: s.meatball4 };
}
const mods = async () => ({ win: await import(src('ui/win.js')), panel: await import(src('ui/panel.js')) });
// jsdom has no layout: give the cards a height so the column can run out of room
function heights(dom, card = 150) {
    const P = dom.window.HTMLElement.prototype;
    Object.defineProperty(P, 'offsetHeight', { configurable: true, get() {
        const c = this.classList;
        if (c?.contains('mb4-co')) { const k = [...this.children]; return k.reduce((n, x) => n + x.offsetHeight, 0) + Math.max(0, k.length - 1) * 10; }
        return c?.contains('mb4-sec') ? card : c?.contains('mb4-sh') ? 18 : c?.contains('mb4-foot') ? 44 : 0;
    } });
}

test('corner sizes: 12px from the edge, cards 212px at most, a window up to 560px of the free space, a map at least 640px', async () => {
    const P = await import(src('ui/panel.js'));
    assert.equal(P.EDGE, 12); assert.equal(P.GAP, 10);
    assert.deepEqual(P.cornerSizes(343, 343, 1717), { cw: 212, ww: 319, sheet: 640 }, '150% on a 2576px screen: the window takes the free space, the map lies a little over the chat');
    assert.deepEqual(P.cornerSizes(515, 515, 2576), { cw: 212, ww: 491, sheet: 640 });
    assert.equal(P.cornerSizes(900, 0, 2576).ww, 560, 'never wider than 560');
    assert.equal(P.cornerSizes(900, 0, 2576).sheet, 876, 'the map: the whole free side when it is wider than 640');
    assert.equal(P.cornerSizes(180, 180, 900).cw, 156, 'a narrow side: the cards shrink to fit with 12px either side');
    assert.ok(P.cornerSizes(180, 180, 900).sheet <= 900 - 24 - 180, 'the map never covers the other side\'s cards');
});

test('corner layout: a map opens as a big sheet over its side (at least 640px, top line to bottom edge), and is put back plainly', async () => {
    const { d } = stage({ left: 343, width: 1031, W: 1717, H: 860 });
    const { t, R } = await world({ panel: { layout: 'corner', sec: {} } });
    const { win, panel } = await mods();
    panel.draw(t.E); await wait();
    await win.open(R, 'app:map');
    const root = d.getElementById('mb4-win');
    assert.equal(win.where(), 'corner');
    assert.ok(root.classList.contains('mb4-sheet') && root.parentElement.id === 'mb4-corners', 'a sheet, not squeezed into a column');
    assert.ok(parseFloat(root.style.width) >= 640 && root.style.top && root.style.bottom === '12px');
    assert.ok(!d.querySelector('.mb4-co-win') && !d.querySelector('.mb4-mini'), 'the cards of that side stay as they were');
    click(root.querySelector('[data-close]')); await wait();
    assert.ok(!root.classList.contains('mb4-sheet') && !root.style.width && !root.style.top, 'nothing of the sheet is left on the window');
    // beside the edge panel the map is wide too
    panel.unmount();
});

test('map: rows and columns with no place are drawn as roads (not lines of empty blocks); 배치 고치기 brings them back as drop targets; big blocks show every name', async () => {
    page();
    const walk = [['바닷가 마을 > 우리 집', ''], ['바닷가 마을 > 골목 빵집', '도윤'], ['언덕 동네 > 도서관', '미루'], ['언덕 동네 > 언덕 공원', ''], ['바닷가 마을 > 항구', '']];
    const chat = chatOf(walk.flatMap((_, n) => [{ user: `${n}` }, { reply: `r${n}` }]), '도윤');
    const t = await setup({ apps: ['scene', 'people', 'map'], chat, user: '하나', char: '도윤' });
    walk.forEach(([loc, who], n) => t.record(n * 2 + 1, [['loc', loc], ['with', `=${who}`]]));
    const api = await apiFor(t.E, 'map'), def = t.E.reg.get('map');
    const el = document.createElement('div'); document.body.append(el);
    Object.defineProperty(el, 'clientWidth', { get: () => 640, configurable: true });
    def.render(el, api); def.render(el, api);
    const g = el.querySelector('.mbc-grid'), cols = g.style.gridTemplateColumns + ' ' + g.style.gridTemplateRows;
    const at = Object.values(api.store.grid.at), usedC = new Set(at.map((x) => x[0])), usedR = new Set(at.map((x) => x[1]));
    const B = (await import(src('ui/citymap.js'))).bounds(api.store.grid, Object.keys(api.store.grid.at));
    const emptyTracks = [...Array(B.cols).keys()].filter((i) => !usedC.has(B.c0 + i)).length + [...Array(B.rows).keys()].filter((i) => !usedR.has(B.r0 + i)).length;
    assert.equal((cols.match(/\* 0\.3/g) ?? []).length, emptyTracks, 'one narrow road per empty row or column');
    assert.equal(el.querySelectorAll('i.mbc-b').length, [...Array(B.cols).keys()].filter((i) => usedC.has(B.c0 + i)).length * [...Array(B.rows).keys()].filter((i) => usedR.has(B.r0 + i)).length - at.length, 'empty lots only where a row and a column both hold places');
    assert.ok(g.classList.contains('big'), '640px: blocks are big');
    assert.equal(el.querySelectorAll('.mbc-lb').length, walk.length, 'every name under its badge');
    for (const b of el.querySelectorAll('.mbc-pl')) assert.ok(!b.querySelector(':scope > .mbc-faces'), 'faces sit on the badge, not on the name');
    const u = parseFloat(g.style.getPropertyValue('--u'));
    assert.ok(u > 50 && u <= 84, `blocks grow with the window (u=${u})`);
    // 배치 고치기: every block again, so a badge can be dropped on an empty one
    el.querySelector('[data-act="arr"]') && click(el.querySelector('[data-act="arr"]'));
    def.render(el, api);
    if (el.querySelector('.mbc-wrap.mbc-arr')) assert.doesNotMatch(el.querySelector('.mbc-grid').style.gridTemplateColumns, /0\.3/, 'arranging: full blocks everywhere');
    assert.match(read('../meatball4-map/map.js'), /\.mbc-badge\{position:relative;display:grid;place-items:center;width:76%;height:76%;border:0;/, 'badges without an outline');
});

test('phone: the closed drawer is clipped at the edge, never slid past it (a page wider than the phone cut centred dialogs on the left)', () => {
    const css = read('style.css');
    assert.doesNotMatch(css, /#mb4-panel\.mb4-drawer[^{]*:not\(\.is-open\)[^{]*\{[^}]*translateX/, 'no slide past the edge');
    assert.match(css, /#mb4-panel\.mb4-drawer\.mb4-right:not\(\.is-open\) \{ clip-path: inset\(0 0 0 100%\); \}/);
    assert.match(css, /#mb4-panel\.mb4-drawer\.mb4-left:not\(\.is-open\) \{ clip-path: inset\(0 100% 0 0\); \}/);
    for (const f of ['style.css', 'win.css']) assert.doesNotMatch(read(f), /translateX\((1\d\d|-1\d\d)%\)/, `${f}: nothing is pushed a whole width off the screen`);
});

test('theme colours: a palette written as a <style> in <head> (how a theme extension switches) is followed too, not only <html>\'s own attributes', async () => {
    page();
    const seen = [];
    const MO = globalThis.MutationObserver;
    globalThis.MutationObserver = class { constructor(fn) { this.fn = fn; } observe(node, o) { seen.push([node, o]); } disconnect() {} };
    try {
        const L = await import(src('st/look.js'));
        L.watchTheme(true);
        assert.ok(seen.some(([n]) => n === document.documentElement), '<html> style · class');
        assert.ok(seen.some(([n, o]) => n === document.head && o.childList && o.subtree && o.characterData), '<head>: a <style> added or rewritten');
        L.watchTheme(false);
    } finally { globalThis.MutationObserver = MO; }
});

test('map window: opened again it starts on 「전체」 (not where it was left); the 시간·장소 place line still opens it 「안」', async () => {
    const { d } = stage({ left: 343, width: 1031, W: 1717, H: 860 });
    const { t, R } = await world({ panel: { layout: 'corner', sec: {} } }, ['scene', 'people', 'map', 'todo']);
    t.record(1, [['loc', '항구 > 해안 연구소 > A동 2층 실험실 201'], ['with', '=보람']]);
    const { win, panel } = await mods();
    const F = await import(src('ui/mapfocus.js'));
    panel.draw(t.E); await wait();
    const on = () => d.querySelector('#mb4-win .mbc-seg button.on')?.textContent.trim() ?? '';
    await win.open(R, 'app:map'); await wait(60);
    assert.equal(on(), '전체');
    click(d.querySelector('#mb4-win [data-act="lvl"][data-v="in"]')); await wait(60);
    assert.match(on(), /안$/);
    win.close(); await wait();
    await win.open(R, 'app:map'); await wait(60);
    assert.equal(on(), '전체', 'a new opening starts on the whole map');
    win.close(); await wait();
    F.ask('in'); await win.open(R, 'app:map'); await wait(60);
    assert.match(on(), /안$/, 'asked for by the place line: inside');
    win.close(); panel.unmount();
});

test('roster: a card whose name is not a person — the real character the reader sees present is offered as «명단 밖» (never saved); one tap adds, ✕ stops asking', async () => {
    const READ = '<mb>\nloc: 카페 물결 > 창가 자리\nwith: =한도윤\nnpc: 한도윤=카페 사장 | "카페 사장"\n</mb>';
    const t = await setup({ apps: ['scene', 'people'], chat: chatOf([{ user: '안녕하세요' }], '바닷가 카페'), user: '하나', char: '바닷가 카페', answers: [READ, READ] });
    assert.deepEqual(t.E.roster(), ['바닷가 카페'], 'a new chat: only the card');
    await t.arrive('카페 사장 한도윤이 고개를 든다.');
    assert.deepEqual(t.state('scene').with, [], 'not on the roster: not recorded');
    assert.equal(/한도윤/.test(JSON.stringify(t.md)), false, 'nothing about them is saved in the chat');
    assert.deepEqual(t.E.outside(), ['한도윤'], 'offered');
    // the 사람 card shows it, and one tap adds it
    page();
    const { d } = stage({ left: 343, width: 1031, W: 1717, H: 860 });
    const s = { meatball4: { v: 1, on: true, asked: true, apps: { scene: { on: true }, people: { on: true } }, panel: { layout: 'corner', sec: {} } } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: s, saveSettingsDebounced() {}, saveMetadataDebounced() {}, chatMetadata: { meatball4: t.md }, chat: t.chat, name1: '하나', name2: '바닷가 카페', getCurrentChatId: () => 'c1', characters: [], getRequestHeaders: () => ({}), eventSource: { on() {} }, event_types: {} }) };
    const { panel } = await mods();
    panel.draw(t.E); await wait();
    const add = d.querySelector('.mb4-gl [data-radd="한도윤"]');   // 4.25: in the corner layout, under 「함께」
    assert.ok(add, '명단 밖: 한도윤 [+]');
    click(add); await wait();
    assert.ok(t.E.roster().includes('한도윤') && t.E.outside().length === 0);
    await t.arrive('한도윤이 커피를 내린다.');
    assert.deepEqual(t.state('scene').with, ['한도윤'], 'from then on recorded');
    // ✕: not offered again in this chat
    t.E.noteOutside('미루'); assert.deepEqual(t.E.outside(), ['미루']);
    t.E.rosterNo('미루'); assert.deepEqual(t.E.outside(), []);
    t.E.noteOutside('미루'); assert.deepEqual(t.E.outside(), [], 'waved off: stays off');
    panel.unmount();
});

test('4.24: versions', () => {
    assert.match(JSON.parse(read('manifest.json')).version, /^4\.2[4-9]\.\d+$/);
    assert.match(read('src/st/host.js'), /VERSION = '4\.2[4-9]\.\d+'/);
});

// 4.24: the regex rule that hides 「답 끝 기록 한 줄」 may be switched off (some people switch every rule off at once).
// Meatball then takes the block out of the drawn copy itself; the stored reply keeps it.
test('4.24 기록 한 줄: 숨김 규칙이 꺼져 있어도 화면에서는 빠진다', async () => {
    const dom = page();
    const { hideDrawn, stripDrawn } = await import(src('st/tailhide.js'));
    const tail = '[ 📅 3월 2일 · 📍 골목 빵집 ]\n📌 약속: 도윤→하나=내일 아침 스콘 챙겨 두기';
    const mes = `"내일 또 와요."\n\n도윤이 웃었다.\n\n<meatball4>\n${tail}\n</meatball4>`;
    const chat = [{ is_user: true, mes: '안녕' }, { is_user: false, mes }];
    document.getElementById('chat').innerHTML = `<div class="mes" mesid="0"><div class="mes_text"><p>안녕</p></div></div>
      <div class="mes" mesid="1"><div class="mes_text"><p>"내일 또 와요."</p><p>도윤이 웃었다.</p><p>[ 📅 3월 2일 · 📍 골목 빵집 ]<br>\n📌 약속: 도윤→하나=내일 아침 스콘 챙겨 두기</p></div></div>`;
    assert.equal(hideDrawn(chat), 1);
    const t = document.querySelector('.mes[mesid="1"] .mes_text');
    assert.ok(!/📅|📌/.test(t.textContent));
    assert.match(t.textContent, /도윤이 웃었다/);
    assert.equal(t.querySelectorAll('p').length, 2);
    assert.ok(chat[1].mes.includes('<meatball4>'));          // stored text untouched
    assert.equal(hideDrawn(chat), 0);                         // nothing left to do (as when the rule already hid it)
    // a story line equal to a block line stays: only the end is taken
    const el = document.createElement('div');
    el.innerHTML = '<p>📍 골목 빵집</p><p>문이 열렸다.</p><p>📍 골목 빵집</p>';
    assert.ok(stripDrawn(el, 'x\n\n<meatball4>\n📍 골목 빵집\n</meatball4>'));
    assert.equal(el.textContent, '📍 골목 빵집문이 열렸다.');
    // a theme that draws a quote in pieces (<q><span>「골</span>목」</q>), the two lines in one paragraph with a <br>
    const el2 = document.createElement('div');
    el2.innerHTML = '<p>문이 열렸다.</p>\n<p>[ 📍 <q><span class="x">「골</span>목」</q> 빵집 ]<br>📌 약속: 도윤→하나=스콘</p>';
    assert.ok(stripDrawn(el2, '문이 열렸다.\n\n<meatball4>\n[ 📍 「골목」 빵집 ]\n📌 약속: 도윤→하나=스콘\n</meatball4>'));
    assert.equal(el2.innerHTML, '<p>문이 열렸다.</p>');
    // the block written straight after the story words, in the same paragraph: only the block's letters go
    const el3 = document.createElement('div');
    el3.innerHTML = '<p>문이 열렸다.<br>📌 약속: 도윤→하나=스콘</p>';
    assert.ok(stripDrawn(el3, '문이 열렸다.\n<meatball4>\n📌 약속: 도윤→하나=스콘\n</meatball4>'));
    assert.equal(el3.textContent, '문이 열렸다.');
    // the drawn text ends with something else (a picture, other words): nothing is touched
    const el4 = document.createElement('div');
    el4.innerHTML = '<p>문이 열렸다.</p><p>📌 약속: 도윤→하나=스콘</p><img src="x.png">';
    assert.equal(stripDrawn(el4, 'x\n\n<meatball4>\n📌 약속: 도윤→하나=스콘\n</meatball4>'), false);
    dom.window.close();
});

// 4.24: 💰 지갑 is money only; 🎒 가방 is its own app (switched on and off by itself) and owns 「got · lost」
test('4.24 지갑 · 가방 분리: 물건 줄은 가방 앱만 세고, 지갑에는 물건이 없다', async () => {
    const W = (await import(src('apps/wallet.js'))).default, B = (await import(src('apps/bag.js'))).default;
    assert.deepEqual(W.keys.map((k) => k.id), ['cash']);
    assert.deepEqual(B.keys.map((k) => k.id), ['got', 'lost']);
    // records written while the wallet still counted things fold into the bag by themselves
    const t = await setup({ apps: ['wallet', 'bag'], chat: chatOf([{ user: '안녕' }, { reply: '골목 빵집.' }, { user: '응' }, { reply: '바닷가 마을.' }], '도윤'), user: '하나', char: '도윤' });
    t.record(1, [['cash', '+3000|용돈'], ['got', '우산'], ['got', '단팥빵 ×2']]);
    t.record(3, [['lost', '단팥빵'], ['cash', '-1200|우유']]);
    assert.deepEqual(t.state('bag').items, ['우산', '단팥빵']);
    assert.equal(t.state('wallet').cash, 1800);
    assert.equal('items' in t.state('wallet'), false, 'the wallet holds money only');
    const note = JSON.stringify(t.E.note?.() ?? '');
    assert.match(note, /carries: 우산, 단팥빵/);
    // the wallet alone: no things anywhere; the bag alone: things without money
    const w = await setup({ apps: ['wallet'], chat: chatOf([{ user: '안녕' }, { reply: '골목 빵집.' }]), user: '하나' });
    w.record(1, [['got', '우산']]);
    assert.equal(w.state('wallet').items, undefined);
    const b = await setup({ apps: ['bag'], chat: chatOf([{ user: '안녕' }, { reply: '골목 빵집.' }]), user: '하나' });
    b.record(1, [['got', '우산'], ['cash', '+10']]);
    assert.deepEqual(b.state('bag').items, ['우산']);
    // the shop lists both under 🙋 나, and whoever had the wallet gets the bag switched on once
    const C = await import(src('apps/catalog.js'));
    assert.ok(C.BUILTIN.some((a) => a.id === 'bag') && C.entryOf('me').apps.includes('bag'));
    assert.match(readFileSync(new URL('../src/st/runtime.js', import.meta.url), 'utf8'), /appCfg\('wallet'\)\.on === true && appCfg\('bag'\)\.on === undefined/);
});

// 4.24: the folded strip — a short name under each icon, and what the newest reply changed: a tiny number or a red dot
test('4.24 접힌 줄: 이름이 붙고, 방금 바뀐 칸에 작은 숫자나 빨간 점', async () => {
    const { d } = stage();
    const { t, c } = await world({ panel: { open: false } }, ['scene', 'wallet', 'bag', 'todo', 'heart', 'bonds']);
    const P = await import(src('ui/panel.js'));
    assert.equal(P.shortNum('💰 −6,500'), '−6.5k');
    assert.equal(P.shortNum('💗 신뢰 +5'), '+5');
    assert.equal(P.shortNum('🎒 +우산'), '');
    t.chat.push({ is_user: true, mes: '응' }, { is_user: false, name: '도윤', mes: '바닷가 마을로 갔다.' });
    t.record(3, [['cash', '-6500|저녁'], ['got', '편지'], ['got', '열쇠']]);
    P.draw(t.E); await wait();
    const rail = d.querySelector('#mb4-panel .mb4-rail');
    assert.ok(d.getElementById('mb4-panel').classList.contains('mb4-rlab'));
    assert.equal(P.RAIL, P.RAIL_LABEL);
    assert.match(rail.querySelector('[data-rail="me"]').textContent, /나/);
    assert.equal(rail.querySelector('[data-rail="me"] .mb4-chg').textContent, '−6.5k', 'one number changed there: the number');
    assert.ok(rail.querySelector('[data-rail="bag"] .mb4-chg.dot'), 'two things: a red dot');
    assert.equal(rail.querySelector('[data-rail="scene"] .mb4-chg'), null, 'nothing changed there: no mark');
    assert.equal(rail.querySelector('[data-app="wallet"] .mb4-chg').textContent, '−6.5k');
    assert.match(rail.querySelector('[data-rail="me"]').getAttribute('aria-label'), /방금 바뀜/);
    // opening it puts the mark away (that entry only)
    click(rail.querySelector('[data-rail="me"]')); await wait();
    P.setOpen(false); await wait();
    assert.equal(d.querySelector('#mb4-panel [data-rail="me"] .mb4-chg'), null);
    assert.ok(d.querySelector('#mb4-panel [data-rail="bag"] .mb4-chg'));
    // 「아이콘만」 keeps the old 44px strip, no names
    c.panel = { ...c.panel, rail: 'icon' }; P.draw(t.E); await wait();
    assert.equal(P.RAIL, P.RAIL_ICON);
    assert.equal(d.querySelector('#mb4-panel .mb4-rl'), null);
    P.unmount();
});

test('4.24 방금 바뀜: 같은 종류 숫자는 더해서 하나로, 섞이면 점', async () => {
    stage();
    const { t } = await world({ panel: { open: false } }, ['scene', 'wallet', 'bag']);
    const P = await import(src('ui/panel.js'));
    t.chat.push({ is_user: true, mes: '응' }, { is_user: false, name: '도윤', mes: '바닷가 마을.' });
    t.record(3, [['cash', '-6500|저녁'], ['cash', '-500|사탕'], ['got', '편지']]);
    const C = P.changed(t.E);
    assert.equal(C['a:wallet'].n, '−7k');
    assert.equal(C.me.n, '−7k');
    assert.equal(C['a:bag'].n, '');
    assert.match(C['a:bag'].t, /편지/);
});
