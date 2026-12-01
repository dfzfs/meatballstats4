// 4.25: 모서리형 as 하는 곳 (icon row + one window slot) and 보는 곳 (one-line numbers); 화면 꾸미기 without the long
// list; 글자 크기; a card's header icon opens its window; a first roster of at most three.
// Every name, place and line here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf, page, src } from './harness.mjs';

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));

function stage({ left = 500, width = 600, W = 1600, H = 900 } = {}) {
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
const APPS = ['scene', 'people', 'wallet', 'bag', 'life', 'todo', 'director', 'map', 'dice', 'memo', 'fortune'];
async function world(settings = {}, apps = APPS) {
    const t = await setup({ apps, chat: chatOf([{ user: '안녕' }, { reply: '골목 빵집 문이 열렸다.' }], '도윤'), user: '하나', char: '도윤' });
    const s = { meatball4: { v: 1, on: true, asked: true, apps: Object.fromEntries(apps.map((id) => [id, { on: true }])), ...settings } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: s, saveSettingsDebounced() {}, saveMetadataDebounced() {}, chatMetadata: { meatball4: t.md }, chat: t.chat, name1: '하나', name2: '도윤', getCurrentChatId: () => 'c1', characters: [], getRequestHeaders: () => ({}), eventSource: { on() {} }, event_types: {} }) };
    const R = { engine: t.E, isOn: (id) => t.E.reg.has(id), setApp: async () => '', externals: () => [], active: () => t.E.reg.list(), redrawFrame() {}, tailTodo: () => 0, tailCount: () => 0, kick() {}, tailRegex: () => null, syncTails: () => 0, clearTails: () => 0 };
    t.record(1, [['loc', '바닷가 마을 > 골목 빵집'], ['with', '=도윤'], ['cash', '+1200|용돈'], ['got', '우산'], ['promise', '하나>도윤=식빵 받아 가기']]);
    return { t, R, c: s.meatball4 };
}
const mods = async () => ({ win: await import(src('ui/win.js')), panel: await import(src('ui/panel.js')) });

test('dock plan (pure): default icons are the switched-on ones in order; the person\'s own row; glance rows need their apps; one slot size per screen', async () => {
    const DK = await import(src('core/dockplan.js'));
    assert.deepEqual(DK.dockApps(['scene', 'map', 'people', 'dice', 'memo']), ['people', 'map', 'dice'], 'only what is on, in the default order');
    assert.deepEqual(DK.dockApps(['map', 'dice'], { dock: ['dice', 'gone', 'map'] }), ['dice', 'map'], 'the person\'s row; an app switched off drops out');
    let P = DK.toggleDock({}, 'memo', ['people', 'memo']);
    assert.deepEqual(P.dock, ['people', 'memo']);
    P = DK.toggleDock(P, 'people', ['people', 'memo']);
    assert.deepEqual(P.dock, ['memo']);
    assert.deepEqual(DK.moveDock({ dock: ['a', 'b', 'c'] }, 'c', -1, ['a', 'b', 'c']).dock, ['a', 'c', 'b']);
    assert.deepEqual(DK.glanceRows(['scene', 'wallet']), ['when', 'cash', 'with'], 'no 생활 · 수치: no 나 row; no 약속 app: no 약속 row');
    assert.deepEqual(DK.glanceRows(['scene', 'wallet'], { glance: ['cash'] }), ['cash']);
    assert.equal(DK.glanceView('me', ['stats']), 'app:stats');
    assert.equal(DK.iconView('bag'), 'bag');
    const a = DK.slotSize(500, 900, 60), b = DK.slotSize(500, 900, 60);
    assert.deepEqual(a, b); assert.equal(a.w, 380); assert.ok(a.h >= 500 && a.h <= 900 - 60 - 12);
    assert.equal(DK.slotSize(300, 900, 60).w, 276, 'never wider than the free side');
    assert.ok(DK.slotSize(800, 900, 60, 'l').w > DK.slotSize(800, 900, 60, 'm').w, '창 크기: 크게');
    assert.deepEqual(DK.sidesOf({ L: 400, R: 400 }), { dock: 'l', glance: 'r' });
    assert.deepEqual(DK.sidesOf({ L: 400, R: 400 }, { flip: true }), { dock: 'r', glance: 'l' });
    assert.deepEqual(DK.sidesOf({ L: 0, R: 400 }), { dock: 'r', glance: 'r' });
});

test('모서리형: an icon row on one side, numbers on the other, nothing at the bottom; no group lists, no 「하나씩」', async () => {
    const { d } = stage(); const { t } = await world({ panel: { layout: 'corner' } });
    const { panel } = await mods();
    panel.draw(t.E); await wait();
    const co = d.getElementById('mb4-corners');
    assert.ok(co && !d.getElementById('mb4-panel'));
    const icons = [...co.querySelectorAll('.mb4-dk .mb4-dki[data-app]')].map((b) => b.dataset.app);
    assert.deepEqual(icons, ['people', 'map', 'bag', 'dice', 'director'], 'the default row of what is switched on');
    assert.ok(co.querySelector('.mb4-dk [data-view="home"]') && co.querySelector('.mb4-dk [data-act="more"]'), '앱 and 더 at the end');
    assert.ok(co.querySelector('.mb4-dk').classList.contains('mb4-left') && !co.querySelector('.mb4-gl').classList.contains('mb4-left'));
    const rows = [...co.querySelectorAll('.mb4-gl .mb4-glr')].map((r) => r.dataset.gl);
    assert.deepEqual(rows, ['when', 'me', 'cash', 'with', 'todo']);
    assert.match(co.querySelector('[data-gl="cash"]').textContent, /1,200/);
    assert.match(co.querySelector('[data-gl="with"]').textContent, /도윤/);
    assert.match(co.querySelector('[data-gl="todo"]').textContent, /식빵/);
    assert.equal(co.querySelector('[data-sec^="g:"], .mb4-sec, .mb4-foot'), null, 'no 「상태 앱 · 재미 앱」 lists, no cards, no foot row');
    panel.unmount();
});

test('모서리형: an icon opens its window right under the row, every window the same size; the same icon puts it away', async () => {
    const { d } = stage(); const { t, R } = await world({ panel: { layout: 'corner' } });
    const { win, panel } = await mods();
    panel.draw(t.E); await wait();
    await win.open(R, 'app:dice'); await wait();
    const root = d.getElementById('mb4-win'), dk = d.querySelector('.mb4-dk');
    assert.equal(win.where(), 'corner');
    assert.equal(root.parentElement, dk); assert.ok(root.previousElementSibling.classList.contains('mb4-dkrow'), 'right under the icon row');
    assert.ok(dk.querySelector('[data-app="dice"]').classList.contains('on'), 'its icon is lit');
    const size1 = [root.style.width, root.style.height];
    assert.ok(parseFloat(size1[0]) > 0 && parseFloat(size1[1]) > 0);
    await win.open(R, 'bag'); await wait();
    assert.deepEqual([root.style.width, root.style.height], size1, 'another app: the same place, the same size');
    assert.ok(dk.querySelector('[data-app="bag"]').classList.contains('on') && !dk.querySelector('[data-app="dice"]').classList.contains('on'));
    await win.toggle(R, 'bag'); await wait();
    assert.ok(!win.isOpen() && root.parentElement === d.body, 'the same icon again: put away');
    // a map is still a big sheet (under the row, to the bottom edge)
    await win.open(R, 'app:map'); await wait();
    assert.ok(root.classList.contains('mb4-sheet') && parseFloat(root.style.width) >= 380 && root.style.bottom === '12px');
    win.close(); panel.unmount();
});

test('모서리형: a glance row opens its window in the slot; 📌 on an app\'s window puts it on the row or takes it off', async () => {
    const { d } = stage(); const { t, R, c } = await world({ panel: { layout: 'corner' } });
    const { win, panel } = await mods();
    panel.draw(t.E); await wait();
    assert.equal(d.querySelector('[data-gl="cash"]').dataset.view, 'app:wallet');
    await win.open(R, 'app:memo'); await wait();
    const pin = d.querySelector('#mb4-win [data-pin]');
    assert.ok(!pin.hidden && pin.getAttribute('aria-pressed') === 'false', '메모 is not on the row: 📌 offered');
    click(pin); await wait();
    assert.ok(c.panel.dock.includes('memo') && d.querySelector('.mb4-dk [data-app="memo"]'), 'on the row');
    click(d.querySelector('#mb4-win [data-pin]')); await wait();
    assert.ok(!c.panel.dock.includes('memo') && !d.querySelector('.mb4-dk [data-app="memo"]'), 'and off again');
    await win.open(R, 'set'); await wait();
    assert.ok(d.querySelector('#mb4-win [data-pin]').hidden, 'no 📌 on a screen that is not an app');
    win.close();
    // the panel layout: no 📌 (the row is the corner layout's)
    c.panel.layout = 'panel'; panel.draw(t.E);
    await win.open(R, 'app:memo'); await wait();
    assert.ok(d.querySelector('#mb4-win [data-pin]').hidden);
    win.close(); panel.unmount();
});

test('가장자리 패널: the icon in a card\'s header opens that card\'s window; the rest of the header still folds it', async () => {
    const { d } = stage(); const { t, c } = await world({ panel: { open: true, sec: {} } });
    const { panel } = await mods();
    const seen = [];
    d.addEventListener('mb4:open', (e) => seen.push(e.detail.view));
    panel.draw(t.E); await wait();
    click(d.querySelector('#mb4-panel [data-sec="me"] .mb4-sh-i')); await wait();
    assert.deepEqual(seen, ['app:life']);
    assert.notEqual(c.panel.sec?.me, false, 'the icon did not fold the card');
    click(d.querySelector('#mb4-panel [data-sec="bag"] .mb4-sh b')); await wait();
    assert.equal(c.panel.sec.bag, false, 'the title folds it as before');
    panel.unmount();
});

test('화면 꾸미기: 배치 · the icon row · 한눈에 · 글자 크기; the text size reaches the stylesheet', async () => {
    const { d } = stage(); const { t, R, c } = await world({ panel: { layout: 'corner' } });
    const { win, panel } = await mods();
    panel.draw(t.E); await wait();
    await win.open(R, 'pset'); await wait();
    const body = d.querySelector('#mb4-win .mb4-body');
    assert.equal(body.querySelector('[data-order], [data-look]'), null, 'no looks, no list of every entry');
    click(body.querySelector('[data-pin="memo"]')); await wait();
    assert.ok(c.panel.dock.includes('memo'));
    click(d.querySelector('#mb4-win [data-gl="todo"]')); await wait();
    assert.equal(c.panel.glance.includes('todo'), false);
    assert.equal(d.querySelector('.mb4-gl [data-gl="todo"]'), null, 'the screen follows at once');
    click(d.querySelector('#mb4-win [data-fs="1.3"]')); await wait();
    assert.equal(c.panel.fs, 1.3);
    assert.match(d.getElementById('mb4-tokens').textContent, /--mb4-fs:1\.404;/, 'the handwriting font\'s own 1.08 × 1.3');
    click(d.querySelector('#mb4-win [data-preset-reset]')); await wait();
    assert.equal(c.panel.dock, undefined); assert.equal(c.panel.fs, undefined);
    assert.match(d.getElementById('mb4-tokens').textContent, /--mb4-fs:1\.08;/, 'back to the font\'s own size');
    win.close(); panel.unmount();
});

test('roster: a chat\'s first roster holds at most three — the card\'s own first, then who was met first; the rest are offered, not added', async () => {
    const READ = '<mb>\nloc: 항구 > 등대\nwith: =미루, 보람, 해솔, 다온\n</mb>';
    const t = await setup({ apps: ['scene', 'people'], chat: chatOf([{ user: '안녕' }, { reply: '등대 앞에 넷이 모였다.' }], '도윤'), user: '하나', char: '도윤', answers: [READ] });
    t.record(1, [['with', '=미루, 보람, 해솔, 다온']]);
    t.md.roster = undefined;
    const st = t.md; delete st.roster;
    const R = t.E.roster();
    assert.equal(R.length, 3, `three, not five: ${R}`);
    assert.ok(R.includes('도윤'), 'the card\'s own character is always there');
    assert.ok(t.E.known().length >= 4, 'everyone else is still known (offered on the roster screen)');
});

test('연락: money or a gift that was sent — the reply says how it landed ([반응: …]); 💗 호감 moves the usual way and a small line says so', async () => {
    page();
    const { apiFor } = await import('./harness.mjs');
    const t = await setup({ apps: ['scene', 'bonds', 'heart', 'wallet', 'contacts'], chat: chatOf([{ user: '안녕' }, { reply: '바닷가 카페 창가에 해가 들었다.' }], '도윤'), user: '하나', char: '도윤' });
    t.record(1, [['loc', '바닷가 카페'], ['with', '=도윤'], ['cash', '+9000|용돈']]);
    const st = t.E.envOf('contacts').store;
    st.who = '도윤'; st.threads = { 도윤: [{ me: true, text: '💸 5,000 보냄', media: '송금', wait: true }] };
    const el = document.createElement('div'), api = await apiFor(t.E, 'contacts');
    let asked = '';
    api.ask = async (p) => { asked = p; return '헉 진짜 보내 준 거야? 고마워!!\n[반응: 좋아함]'; };
    api.redraw = () => t.E.reg.get('contacts').render(el, api);
    t.E.reg.get('contacts').render(el, api);
    const before = t.E.state('heart')?.d?.['도윤>하나']?.a ?? 20;
    el.querySelector('[data-act="reply"]').click(); await wait(60);
    assert.match(asked, /\[반응: 좋아함\]/, 'the reply is asked how it took the money');
    const th = st.threads['도윤'];
    assert.ok(th.some((m) => m.sys && m.react === 'closer' && /좋아했어요 · 호감 \+4/.test(m.text)), th.map((m) => m.text).join(' | '));
    assert.equal(t.E.state('heart').d['도윤>하나'].a, before + 4, '호감 +4');
    assert.equal(th.some((m) => /\[반응/.test(m.text)), false, 'the tag itself is never shown');
});

test('지도: 확대하면 블록 안에 건물 안이 보이고(누르면 들어가요), 지도 모양 틀을 고를 수 있고, 빈 칸은 동네 그림이에요', async () => {
    page();
    const { apiFor } = await import('./harness.mjs');
    const walk = [['바닷가 마을 > 우리 집 > 2층 › 내 방', ''], ['바닷가 마을 > 우리 집 > 1층 › 부엌', ''], ['바닷가 마을 > 골목 빵집', '도윤'], ['언덕 동네 > 도서관', '미루'], ['바닷가 마을 > 항구', '']];
    const chat = chatOf(walk.flatMap((_, n) => [{ user: `${n}` }, { reply: `r${n}` }]), '도윤');
    const t = await setup({ apps: ['scene', 'people', 'map'], chat, user: '하나', char: '도윤' });
    walk.forEach(([loc, who], n) => t.record(n * 2 + 1, [['loc', loc], ['with', `=${who}`]]));
    const api = await apiFor(t.E, 'map'), el = document.createElement('div'); document.body.append(el);
    const def = t.E.reg.get('map'); def.render(el, api);
    const tap = (sel) => { const b = el.querySelector(sel); assert.ok(b, sel); b.dispatchEvent(new window.Event('click', { bubbles: true })); };
    assert.equal(el.querySelector('.mbc-wrap').dataset.zoom, '1');
    assert.equal(el.querySelector('.mbc-peek'), null, '100%: no peek');
    assert.ok(el.querySelector('i.mbc-b[class*=" e-"]'), 'empty blocks are a quiet bit of town');
    tap('[data-act="zoom"][data-v="1"]'); tap('[data-act="zoom"][data-v="1"]'); tap('[data-act="zoom"][data-v="1"]');
    assert.equal(el.querySelector('.mbc-wrap').dataset.zoom, '3');
    const peek = el.querySelector('.mbc-pl[data-v="우리 집"] .mbc-peek');
    assert.ok(peek, 'zoomed in: the house shows what is inside'); assert.match(peek.textContent, /내 방/); assert.match(peek.textContent, /부엌/);
    peek.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.equal(el.querySelector('.mbc').dataset.level, 'in', 'a tap on it goes inside');
    assert.match(el.querySelector('.mbc-crumbs').textContent, /우리 집/);
    tap('[data-act="lvl"][data-v="all"]');
    const sh = el.querySelector('.mbc-shape'); sh.value = 'island'; sh.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.equal(api.store.shape, 'island'); assert.ok(el.querySelector('.mbc-wrap.sh-island'));
    tap('.mbc-pl[data-v="항구"]');
    assert.equal(/안 보기/.test(el.textContent), false, 'no 「안 보기」 button any more');
});

test('테마: 깔끔 · 사탕 · 게임형 · 미니멀 — a class on <html>, theme.css only when one is picked; the default loads nothing more', async () => {
    const { d } = stage(); const { t, R, c } = await world({ panel: { layout: 'corner' } });
    const { win, panel } = await mods();
    const { paint } = await import(src('st/look.js'));
    panel.draw(t.E); paint();
    assert.equal(d.getElementById('mb4-theme-css'), null, '깔끔: nothing extra');
    await win.open(R, 'pset'); await wait();
    click(d.querySelector('#mb4-win [data-theme="game"]')); await wait();
    assert.equal(c.panel.theme, 'game');
    assert.ok(d.documentElement.classList.contains('mb4-th-game') && d.getElementById('mb4-theme-css'));
    click(d.querySelector('#mb4-win [data-theme="candy"]')); await wait();
    assert.ok(d.documentElement.classList.contains('mb4-th-candy') && !d.documentElement.classList.contains('mb4-th-game'));
    click(d.querySelector('#mb4-win [data-theme="clean"]')); await wait();
    assert.equal(c.panel.theme, undefined);
    assert.equal([...d.documentElement.classList].some((k) => k.startsWith('mb4-th-')), false);
    const css = (await import('node:fs')).readFileSync(new URL('../theme.css', import.meta.url), 'utf8');
    for (const k of ['candy', 'game', 'min']) assert.match(css, new RegExp(`mb4-th-${k}`));
    assert.ok(css.indexOf('@import') < css.indexOf(':root.'), '@import first, or the browser ignores it');
    win.close(); panel.unmount();
});

test('이어 쓰기: a talk from 미트볼 순간 written into the reply is read even when it is short (a gift, a mood); any other short continuation is not', async () => {
    const READ = '<mb>\nlost: 버터쿠키\n</mb>';
    const t = await setup({ apps: ['scene', 'bag'], chat: chatOf([{ user: '안녕' }, { reply: '도윤이 창가 자리에 앉았다.' }], '도윤'), user: '하나', char: '도윤', answers: [READ, READ] });
    t.record(1, [['got', '버터쿠키']]);
    const { fingerprint } = t;
    const m = t.chat[1], oldFp = fingerprint(m), oldLen = m.mes.length;
    m.mes += ' 하나가 버터쿠키 봉투를 건넸다. 도윤은 불쑥 내밀어진 봉투를 물끄러미 내려다보더니 헛웃음을 지었다. 그는 봉투를 받아 조심스레 자기 앞쪽에 내려놓았다. 입가의 표정이 한결 누그러져 있었다. "잘 먹을게."';
    m.extra = { mbm: { done: true, note: '[Continue the same reply…]' } };
    await t.E.continued(oldFp, oldLen);
    assert.deepEqual(t.state('bag').items, [], 'read: the cookie left the bag');
    // the same, but not from a talk: too short to read
    const t2 = await setup({ apps: ['scene', 'bag'], chat: chatOf([{ user: '안녕' }, { reply: '도윤이 창가 자리에 앉았다.' }], '도윤'), user: '하나', char: '도윤', answers: [READ] });
    t2.record(1, [['got', '버터쿠키']]);
    const m2 = t2.chat[1], fp2 = t2.fingerprint(m2), l2 = m2.mes.length;
    m2.mes += ' 하나가 버터쿠키 봉투를 건넸다. 도윤은 불쑥 내밀어진 봉투를 물끄러미 내려다보더니 헛웃음을 지었다. 그는 봉투를 받아 조심스레 자기 앞쪽에 내려놓았다. 입가의 표정이 한결 누그러져 있었다. "잘 먹을게."';
    await t2.E.continued(fp2, l2);
    assert.deepEqual(t2.state('bag').items, ['버터쿠키'], 'not a talk: left as it was');
});

test('모서리형: a row of the glance card opens its window under that card, on that side, at the same size; an icon opens it on the icon side', async () => {
    const { d } = stage(); const { t, R } = await world({ panel: { layout: 'corner' } });
    const { win, panel } = await mods();
    panel.draw(t.E); await wait();
    click(d.querySelector('.mb4-gl [data-gl="cash"]')); await wait();
    await win.open(R, 'app:wallet'); await wait();   // (the page's own handler does this on the event; called here directly)
    const root = d.getElementById('mb4-win');
    assert.equal(root.parentElement.id, 'mb4-corners', 'not inside the icon column');
    assert.ok(!root.classList.contains('mb4-left') && root.style.right === '12px' && root.style.position === 'absolute', 'on the right, under the card');
    const w1 = root.style.width;
    win.close(); await wait();
    click(d.querySelector('.mb4-dk [data-app="dice"]')); await wait();
    await win.open(R, 'app:dice'); await wait();
    assert.ok(root.parentElement.classList.contains('mb4-dk') && root.classList.contains('mb4-left'), 'an icon: on the icon side');
    assert.equal(root.style.width, w1, 'the same width');
    win.close(); panel.unmount();
});
