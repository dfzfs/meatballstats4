// 4.21: the edge panel, drawn in a pretend page. Every name, place and thing here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { setup, chatOf, page, src } from './harness.mjs';

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
// a page with a chat column: `left` and `width` in pretend pixels, on a window `W` wide
function stage({ left = 500, width = 600, W = 1600 } = {}) {
    const dom = page(), d = dom.window.document;
    d.body.insertAdjacentHTML('beforeend', '<div id="top-bar"></div><div id="sheld"><div id="form_sheld"></div></div><div id="extensionsMenu"></div>');
    const sh = d.getElementById('sheld'), box = { left, width, W };
    // the pretend column answers like a real one: our own inline width / margin move it
    Object.defineProperty(sh, 'offsetLeft', { get: () => (sh.style.marginLeft ? parseFloat(sh.style.marginLeft) : box.left), configurable: true });
    Object.defineProperty(sh, 'offsetWidth', { get: () => (sh.style.width ? parseFloat(sh.style.width) : box.width), configurable: true });
    Object.defineProperty(dom.window, 'innerWidth', { get: () => box.W, configurable: true });
    return { dom, d, box, sh };
}
function host(settings = {}) {
    const s = { meatball4: { v: 1, on: true, asked: true, apps: { scene: { on: true } }, ...settings } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: s, saveSettingsDebounced() {}, name1: '하나', getCurrentChatId: () => 'c1', characters: [], getRequestHeaders: () => ({}) }) };
    return s.meatball4;
}
const CHAT = () => chatOf([{ user: '안녕' }, { reply: '골목 빵집 문이 열렸다.' }], '도윤');
const HERE = [['loc', '바닷가 마을 > 골목 빵집'], ['with', '=도윤']];
const P = async () => import(src('ui/panel.js'));
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));

test('panel: folded by default — a rail on the right edge with one icon per section the switched-on apps can fill', async () => {
    const { d } = stage(); const c = host();
    const t = await setup({ apps: ['scene', 'wallet', 'bag'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, HERE);
    const panel = await P();
    panel.draw(t.E); await wait();
    const root = d.getElementById('mb4-panel');
    assert.ok(root, 'the panel is on the page');
    assert.ok(root.classList.contains('is-rail') && root.classList.contains('mb4-right'), 'folded, on the right');
    assert.deepEqual([...root.querySelectorAll('.mb4-rail [data-rail]')].map((b) => b.dataset.rail), ['scene', 'me', 'people', 'bag'], '할 일 is off: no icon for it');
    assert.equal(root.querySelector('.mb4-rail [data-view="app:map"]'), null, '지도 is off');
    assert.ok(root.querySelector('.mb4-rail [data-act="expand"]') && root.querySelector('.mb4-rail [data-act="more"]'));
    assert.equal(root.querySelectorAll('.mb4-rail svg.mb4-li').length, root.querySelectorAll('.mb4-rail button').length, 'every rail button is one line icon');
    assert.equal(/\p{Extended_Pictographic}/u.test(root.querySelector('.mb4-rail').textContent), false, 'no emoji on the rail');
    assert.equal(c.panel.open, false);
    assert.equal(t.E.stats.calls, 0, 'drawing asks no model');
    panel.unmount();
});

test('panel: unfolds, remembers it, and each section folds on its own', async () => {
    const { d } = stage(); const c = host();
    const t = await setup({ apps: ['scene', 'wallet', 'bag', 'todo', 'map'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [...HERE, ['promise', '하나>도윤=식빵 받아 가기']]);
    const panel = await P();
    panel.draw(t.E); await wait();
    click(d.querySelector('#mb4-panel [data-act="expand"]'));
    const root = d.getElementById('mb4-panel');
    assert.ok(root.classList.contains('is-open'));
    assert.equal(c.panel.open, true, 'saved');
    assert.deepEqual([...root.querySelectorAll('.mb4-pscroll > .mb4-sec')].map((x) => x.dataset.sec).filter((id) => !id.includes(':')), ['scene', 'me', 'people', 'todo', 'bag']);
    assert.match(root.querySelector('[data-sec="scene"]').textContent, /골목 빵집/);
    assert.equal(root.querySelector('[data-sec="scene"]').textContent.includes('바닷가 마을'), false, 'only the innermost place: readability over density');
    assert.match(root.querySelector('[data-sec="todo"]').textContent, /식빵 받아 가기/);
    assert.deepEqual([...root.querySelectorAll('.mb4-foot [data-view]')].map((b) => b.dataset.view), ['app:map', 'today', 'home', 'set'], '지도 · 기록 · 앱 · 설정');
    // fold 할 일 only
    click(root.querySelector('[data-fold="todo"]'));
    assert.equal(c.panel.sec.todo, false);
    assert.ok(root.querySelector('[data-sec="todo"]').classList.contains('shut'));
    assert.equal(root.querySelector('[data-sec="scene"]').classList.contains('shut'), false);
    panel.draw(t.E);
    assert.ok(d.querySelector('#mb4-panel [data-sec="todo"]').classList.contains('shut'), 'still folded after a redraw');
    // fold the panel: the rail icon of a folded section opens the panel and that section
    click(root.querySelector('[data-act="collapse"]'));
    assert.ok(d.getElementById('mb4-panel').classList.contains('is-rail'));
    assert.equal(c.panel.open, false);
    click(d.querySelector('#mb4-panel [data-rail="todo"]'));
    assert.ok(d.getElementById('mb4-panel').classList.contains('is-open'));
    assert.equal(d.querySelector('#mb4-panel [data-sec="todo"]').classList.contains('shut'), false);
    // a foot button asks for a mini window
    let asked = '';
    d.addEventListener('mb4:open', (e) => { asked = e.detail.view; }, { once: true });
    click(d.querySelector('#mb4-panel .mb4-foot [data-view="set"]'));
    assert.equal(asked, 'set');
    panel.unmount();
});

test('panel: need bars show as soon as 생활 · 수치 are on (starting values, no reply read yet); the two most pressing first', async () => {
    const { d } = stage(); host({ panel: { open: true } });
    const t = await setup({ apps: ['wallet', 'bag', 'life', 'stats'], chat: CHAT(), user: '하나', char: '도윤' });   // nothing recorded at all
    const panel = await P();
    panel.draw(t.E); await wait();
    const me = d.querySelector('#mb4-panel [data-sec="me"]');
    assert.ok(me, '「나」 is there');
    assert.equal(me.querySelectorAll('.mb4-bar').length, 2, 'two bars in view');
    assert.match(me.querySelector('[data-more="me"]').textContent, /\+4/, '허기 · 졸림 · 청결 · 사람 + 체력 · 기운 = 6');
    assert.equal(me.querySelector('.mb4-cash'), null, 'an untouched purse does not say «0»');
    click(me.querySelector('[data-more="me"]'));
    assert.equal(d.querySelectorAll('#mb4-panel [data-sec="me"] .mb4-bar').length, 6, 'the rest on request');
    assert.ok(d.querySelector('#mb4-panel [data-sec="me"] .mb4-bar-t > i'), 'a track with a (hatched) fill');
    panel.unmount();
    // a low need: first in the list, toned, and a dot on the folded rail
    stage(); host();
    const t2 = await setup({ apps: ['scene', 'life'], chat: CHAT(), user: '하나', char: '도윤' });
    t2.record(1, HERE);
    t2.E.states().life.food = 12;
    panel.draw(t2.E); await wait();
    assert.ok(document.querySelector('#mb4-panel [data-rail="me"] .mb4-ndot.bad'), 'a red-ish dot on 「나」');
    panel.setOpen(true);
    const first = document.querySelector('#mb4-panel [data-sec="me"] .mb4-bar');
    assert.ok(first.classList.contains('bad')); assert.match(first.textContent, /허기/);
    panel.unmount();
});

test('panel: with neither 생활 nor 수치 switched on, 「나」 says how to get bars instead of showing an empty «0»', async () => {
    const { d } = stage(); host({ panel: { open: true } });
    const t = await setup({ apps: ['scene', 'wallet', 'bag'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, HERE);
    const panel = await P();
    panel.draw(t.E); await wait();
    const me = d.querySelector('#mb4-panel [data-sec="me"]');
    assert.equal(me.querySelectorAll('.mb4-bar').length, 0);
    assert.equal(me.querySelector('.mb4-cash'), null);
    assert.equal(me.querySelector('.mb4-ghost[data-view="app:life"]').textContent.trim(), '막대 켜기');
    t.record(1, [...HERE, ['cash', '+1200|용돈']]);
    panel.draw(t.E); await wait();
    assert.match(d.querySelector('#mb4-panel [data-sec="me"] .mb4-cash').textContent, /1,200/);
    panel.unmount();
});

test('panel: the bag never draws junk — a lone letter, an empty word or an object is left out', async () => {
    const { d } = stage(); host({ panel: { open: true } });
    const t = await setup({ apps: ['wallet', 'bag'], chat: CHAT(), user: '하나', char: '도윤' });
    const W = t.E.states().bag;
    W.items = ['s', '', '  ', { odd: 1 }, '우산', '?', '식빵', null, 'undefined'];
    W.qty = { 식빵: 3 };
    const panel = await P();
    panel.draw(t.E); await wait();
    const slots = [...d.querySelectorAll('#mb4-panel [data-sec="bag"] .mb4-inv-s[data-item]')];
    assert.deepEqual(slots.map((b) => b.title), ['식빵 ×3', '우산']);
    assert.ok(slots.every((b) => b.querySelector('svg.mb4-li')), 'each slot is a line icon');
    assert.equal(slots[0].querySelector('i').textContent, '3');
    panel.unmount();
});

test('panel: side and 덮기 / 밀기 — the rail keeps its own strip free, 밀기 moves the chat aside, and everything is put back exactly', async () => {
    const { d, sh } = stage({ left: 0, width: 1600 }); const c = host();   // the chat fills the window
    sh.style.marginLeft = '7px';   // someone else's inline style: must come back untouched
    const t = await setup({ apps: ['scene'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, HERE);
    const panel = await P();
    panel.draw(t.E); await wait();
    assert.equal(sh.style.width, `${1600 - panel.RAIL}px`, 'folded: 44px kept free');
    assert.equal(sh.style.marginLeft, '0px', 'right side: the chat stays at the left');
    panel.setOpen(true);
    assert.equal(sh.style.width, `${1600 - panel.RAIL}px`, '덮기: unfolded, the panel lies on the chat');
    assert.equal(d.body.style.getPropertyValue('--mb4-edge'), `${panel.WIDE}px`);
    c.panel.mode = 'push'; panel.draw(t.E);
    assert.equal(sh.style.width, `${1600 - panel.WIDE}px`, '밀기: the chat makes room');
    assert.ok(d.getElementById('mb4-panel').classList.contains('mb4-push'));
    c.side = 'left'; panel.draw(t.E);
    assert.ok(d.getElementById('mb4-panel').classList.contains('mb4-left'));
    assert.equal(sh.style.marginLeft, `${panel.WIDE}px`, 'left side: the chat starts after the panel');
    assert.ok(d.body.classList.contains('mb4-edge-left'));
    panel.unmount();
    assert.equal(sh.style.width, ''); assert.equal(sh.style.marginLeft, '7px', 'the column is exactly as it was');
    assert.equal(d.getElementById('mb4-panel'), null);
    // room beside the chat already: nothing is moved at all
    const s2 = stage(); host({ panel: { open: true, mode: 'push' } });
    panel.draw(t.E); await wait();
    assert.equal(s2.sh.style.width, ''); assert.equal(s2.sh.style.marginLeft, '');
    panel.unmount();
});

test('panel: on a narrow screen there is no rail — a tab on the edge slides the same panel over the chat', async () => {
    const { d, sh } = stage({ left: 0, width: 400, W: 400 }); const c = host({ panel: { open: true } });
    const t = await setup({ apps: ['scene', 'wallet', 'bag'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, HERE);
    const panel = await P();
    panel.draw(t.E); await wait();
    const root = d.getElementById('mb4-panel'), tab = d.getElementById('mb4-handle');
    assert.ok(root.classList.contains('mb4-drawer') && !root.classList.contains('is-open'), 'put away at first, whatever the wide-screen setting');
    assert.ok(tab, 'the tab is there');
    assert.equal(sh.style.width, '', 'the chat is never moved on a narrow screen');
    click(tab);
    assert.ok(d.getElementById('mb4-panel').classList.contains('is-open'));
    assert.equal(d.getElementById('mb4-handle').getAttribute('aria-expanded'), 'true');
    assert.ok(d.querySelector('#mb4-panel .mb4-pscroll [data-sec="scene"]'), 'the same sections');
    assert.equal(c.panel.open, true, 'the wide-screen choice is not overwritten');
    click(d.getElementById('chat'));   // a tap on the chat puts the drawer away
    assert.equal(d.getElementById('mb4-panel').classList.contains('is-open'), false);
    // the mini window opening pulls the drawer out (it lives inside it)
    d.dispatchEvent(new window.CustomEvent('mb4:win', { detail: { open: true } }));
    assert.ok(d.getElementById('mb4-panel').classList.contains('is-open'));
    panel.unmount();
    assert.equal(d.getElementById('mb4-handle'), null);
});

test('panel: it never vanishes — through every setting change, a pause, a chat with nothing, and a resize', async () => {
    const { d, box, dom } = stage(); const c = host();
    const t = await setup({ apps: ['scene', 'wallet', 'bag', 'life'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, HERE);
    const panel = await P();
    const there = (why) => assert.ok(d.getElementById('mb4-panel') || d.getElementById('mb4-corners'), why);
    panel.draw(t.E); await wait(); there('first');
    for (const [why, change] of [
        ['left', () => { c.side = 'left'; }], ['push', () => { c.panel.mode = 'push'; }], ['open', () => { c.panel.open = true; }],
        ['corner', () => { c.panel.layout = 'corner'; }], ['no room', () => { box.left = 0; box.width = 1600; }], ['panel', () => { c.panel.layout = 'panel'; }],
        ['theme font', () => { c.font = 'theme'; }], ['pack', () => { c.conpack = true; }], ['no pack', () => { c.conpack = false; }],
        ['paused', () => { c.paused = true; t.cfg.paused = true; }], ['resumed', () => { c.paused = false; t.cfg.paused = false; }],
        ['narrow', () => { box.W = 500; }], ['wide', () => { box.W = 1600; }], ['icons', () => { c.icons = 'emoji'; }],
    ]) { change(); panel.draw(t.E); there(why); }
    // a resize redraws once, a moment later (throttled; no timer keeps running)
    box.W = 500;
    for (let i = 0; i < 5; i++) dom.window.dispatchEvent(new dom.window.Event('resize'));
    assert.equal(d.getElementById('mb4-handle'), null, 'not yet');
    await wait(220);
    assert.ok(d.getElementById('mb4-handle'), 'drawn again after the resize'); there('after resize');
    // only 「패널 숨기기」 takes it away, and 「😼 미트볼」 brings it back
    box.W = 1600; panel.show(false);
    assert.equal(d.getElementById('mb4-panel'), null); assert.equal(c.panel.show, false);
    panel.show(true); there('shown again');
    panel.unmount();
    const js = readFileSync(new URL('../src/ui/panel.js', import.meta.url), 'utf8');
    assert.equal(/setInterval/.test(js), false, 'nothing polls');
});

test('🐱 미트볼 콘팩: installed -> the mascot face with its mood; not installed -> a cat drawn in one line', async () => {
    const { d } = stage(); const c = host({ panel: { open: true }, conpack: true });
    const t = await setup({ apps: ['scene', 'wallet', 'bag'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, [...HERE, ['time', 'night']]);
    const panel = await P();
    panel.draw(t.E); await wait();
    let f = d.querySelector('#mb4-panel [data-sec="me"] .mb4-ava');
    assert.ok(f.classList.contains('mb4-ava-pack'));
    assert.match(f.querySelector('img').getAttribute('src'), /img\/mascot_sleep\.webp/, 'night: the sleeping face');
    c.conpack = false; panel.draw(t.E);
    f = d.querySelector('#mb4-panel [data-sec="me"] .mb4-ava');
    assert.ok(f.classList.contains('mb4-ava-cat') && f.querySelector('svg.mb4-li'));
    assert.equal(d.querySelector('#mb4-panel img[src*="mascot"]'), null, 'no mascot picture is even requested');
    panel.unmount();
});

test('🐱 미트볼 콘팩: a new person starts without it; someone who already used Meatball keeps the mascot', async () => {
    page();
    const H = await import(src('st/host.js'));
    const fresh = {}; globalThis.SillyTavern = { getContext: () => ({ extensionSettings: fresh, saveSettingsDebounced() {} }) };
    assert.equal(H.cfg().conpack, false);
    assert.deepEqual([H.cfg().panel.open, H.cfg().panel.mode, H.cfg().panel.layout, H.cfg().side], [false, 'over', 'panel', 'right'], 'defaults: folded, 덮기, 패널, 오른쪽');
    const old = { meatball4: { v: 1, on: true, asked: true, apps: { scene: { on: true } }, hudSkin: 'glass', screen: 'hud', look: { font: 'x' } } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: old, saveSettingsDebounced() {} }) };
    assert.equal(H.cfg().conpack, true);
    assert.equal(H.cfg().panel.show, true);
    const hidden = { meatball4: { v: 1, on: true, asked: true, apps: {}, screen: 'off' } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: hidden, saveSettingsDebounced() {} }) };
    assert.equal(H.cfg().panel.show, false, 'someone who had the status display switched off keeps it off');
    hidden.meatball4.conpack = false;
    assert.equal(H.cfg().conpack, false, 'once chosen, the choice stays');
});

test('panel: someone waiting in 「미트볼 순간」 — a dot on 사람, 「답장」 opens their card; 「말 걸기」 asks for a talk', async () => {
    const { d } = stage(); host();
    const t = await setup({ apps: ['scene', 'heart', 'bonds'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, HERE);
    const panel = await P();
    panel.draw(t.E); await wait();
    d.dispatchEvent(new window.CustomEvent('mbm:waiting', { detail: { who: '미루', type: 'text' } }));
    assert.ok(d.querySelector('#mb4-panel [data-rail="people"] .mb4-ndot.acc'), 'an accent dot');
    panel.setOpen(true);
    const rows = [...d.querySelectorAll('#mb4-panel [data-sec="people"] .mb4-pp')];
    assert.deepEqual(rows.map((r) => r.querySelector('.mb4-pp-n').textContent), ['미루', '도윤']);
    assert.deepEqual(rows.map((r) => r.querySelector('.mb4-chipbtn').textContent), ['답장', '말 걸기']);
    const got = [];
    d.addEventListener('mbm:open', (e) => got.push(['open', e.detail.who]));
    d.addEventListener('mb4:talk', (e) => { got.push(['talk', e.detail.who]); e.preventDefault(); });
    click(rows[0].querySelector('.mb4-chipbtn')); click(rows[1].querySelector('.mb4-chipbtn'));
    assert.deepEqual(got, [['open', '미루'], ['talk', '도윤']]);
    panel.unmount();
});

test('panel: ⋯ lists what is not on the foot row, and the 🪄 menu keeps a single entry', async () => {
    const { d } = stage(); const c = host();
    d.getElementById('extensionsMenu').insertAdjacentHTML('beforeend', '<div id="mbm-launch">🎮 순간 열기</div><div id="mbm-past">💬 지난 대화</div>');
    const t = await setup({ apps: ['scene'], chat: CHAT(), user: '하나', char: '도윤' });
    t.record(1, HERE);
    const panel = await P();
    panel.draw(t.E); await wait();
    assert.ok(d.body.classList.contains('mb4-panel-on'));
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(css, /body\.mb4-panel-on #mbm-launch, body\.mb4-panel-on #mbm-past, body\.mb4-panel-on #mbm-must \{ display: none !important; \}/);
    assert.equal(d.getElementById('mb4-report-launch'), null, 'no second entry of ours in the 🪄 menu');
    click(d.querySelector('#mb4-panel [data-act="more"]'));
    const rows = [...d.querySelectorAll('#mb4-pmenu button')];
    assert.deepEqual(rows.map((b) => b.textContent), ['순간 열기', '지난 대화', '오늘 현황', '앱스토어', '전체 멈춤', '패널 숨기기']);
    let pressed = 0, asked = '';
    d.getElementById('mbm-past').addEventListener('click', () => { pressed++; });
    d.addEventListener('mb4:open', (e) => { asked = e.detail.view; }, { once: true });
    click(rows[1]); assert.equal(pressed, 1); assert.equal(d.getElementById('mb4-pmenu'), null);
    click(d.querySelector('#mb4-panel [data-act="more"]'));
    click([...d.querySelectorAll('#mb4-pmenu button')][2]); assert.equal(asked, 'today');
    click(d.querySelector('#mb4-panel [data-act="more"]'));
    click([...d.querySelectorAll('#mb4-pmenu button')].at(-1));
    assert.equal(c.panel.show, false); assert.equal(d.getElementById('mb4-panel'), null);
    panel.unmount();
});

test('the phone is gone: its files, its docking and the old skins are not in the extension any more', () => {
    // gone from the repository; on a computer that was updated by copying files over, a few-word stub may sit in their place
    for (const f of ['src/ui/phone.js', 'src/ui/hud.js', 'phone.css', 'hud.css']) { const u = new URL(`../${f}`, import.meta.url); assert.ok(!existsSync(u) || readFileSync(u, 'utf8').length < 200, f); }
    const all = ['src/ui/panel.js', 'src/ui/win.js', 'src/ui/frame.js', 'index.js', 'style.css', 'win.css'].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
    for (const gone of ['mb4-phone', 'mb4-docked', 'mb4-sk-', 'hudSkin', 'mb4-grab', 'loadPhone']) assert.equal(all.includes(gone), false, gone);
    const index = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    assert.equal((index.match(/insertAdjacentHTML\('beforeend', '<div id="mb4-launch"/g) ?? []).length, 1, 'one 🪄 entry');
    assert.match(index, /el\.addEventListener\('click', \(\) => togglePanel\(\)\)/, 'and it switches the panel');
    // no font file travels with the extension (the licence allows embedding, not redistribution)
    const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
    assert.equal(manifest.css, 'style.css');
});
