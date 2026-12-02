// 4.21: the mini window (what the phone used to hold), and the look. Every name and thing here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup, chatOf, page, src } from './harness.mjs';

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));
function stage({ W = 1600, drawer = false } = {}) {
    const dom = page(), d = dom.window.document;
    d.head.insertAdjacentHTML('beforeend', '<link id="mb4-win-css">');   // (a pretend page loads no stylesheet)
    d.body.insertAdjacentHTML('beforeend', `<div id="sheld"><div id="form_sheld"><textarea id="send_box"></textarea></div></div><div id="extensionsMenu"></div>${drawer ? '<aside id="mb4-panel" class="mb4-drawer"></aside>' : ''}`);
    Object.defineProperty(dom.window, 'innerWidth', { get: () => W, configurable: true });
    return { dom, d };
}
async function world(settings = {}, apps = ['scene', 'wallet', 'bag', 'todo', 'record']) {
    const t = await setup({ apps, chat: chatOf([{ user: '안녕' }, { reply: '골목 빵집 문이 열렸다.' }], '도윤'), user: '하나', char: '도윤' });
    const s = { meatball4: { v: 1, on: true, asked: true, apps: Object.fromEntries(apps.map((id) => [id, { on: true }])), ...settings } };
    const md = { meatball4: t.md };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: s, saveSettingsDebounced() {}, saveMetadataDebounced() {}, chatMetadata: md, chat: t.chat, name1: '하나', name2: '도윤', getCurrentChatId: () => 'c1', characters: [], getRequestHeaders: () => ({}), eventSource: { on() {} }, event_types: {} }) };
    const seen = { frame: 0, set: [] };
    const R = { engine: t.E, isOn: (id) => t.E.reg.has(id), setApp: async (id, on) => { seen.set.push([id, on]); return ''; }, externals: () => [], active: () => t.E.reg.list(), redrawFrame: () => { seen.frame++; }, tailTodo: () => 0, tailCount: () => 0, kick() {}, tailRegex: () => null, syncTails: () => 0, clearTails: () => 0 };
    t.record(1, [['loc', '바닷가 마을 > 골목 빵집'], ['with', '=도윤'], ['cash', '+1200|용돈'], ['got', '우산'], ['got', '식빵']]);
    return { t, R, c: s.meatball4, seen };
}
const W = async () => import(src('ui/win.js'));

test('mini window: not a dialog — the chat stays usable; one at a time; outside click or Esc closes it', async () => {
    const { d } = stage(); const { R } = await world();
    const win = await W();
    await win.open(R, 'set');
    const root = d.getElementById('mb4-win');
    assert.ok(root.classList.contains('mb4-open'));
    assert.equal(root.getAttribute('role'), 'region', 'not role=dialog');
    assert.equal(root.getAttribute('aria-modal'), null);
    assert.equal(d.querySelector('.mb4-backdrop, .mb4-overlay, dialog[open]'), null, 'nothing lies over the chat');
    assert.equal(root.parentElement, d.body);
    assert.equal(root.querySelector('.mb4-title').textContent, '설정');
    // another view: the same single window
    await win.open(R, 'bag');
    assert.equal(d.querySelectorAll('#mb4-win').length, 1);
    assert.equal(root.querySelector('.mb4-title').textContent, '가방');
    // typing in the chat's own input row does not close it
    click(d.getElementById('send_box')); assert.ok(win.isOpen());
    // a click on the chat does
    click(d.getElementById('chat')); assert.equal(win.isOpen(), false);
    await win.open(R, 'home'); assert.ok(win.isOpen());
    d.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); assert.equal(win.isOpen(), false);
    // the same address twice works as a switch (the panel's foot buttons)
    await win.toggle(R, 'set'); assert.ok(win.isOpen());
    await win.toggle(R, 'home'); assert.ok(win.isOpen(), 'another address: it changes view');
    await win.toggle(R, 'home'); assert.equal(win.isOpen(), false);
    const css = readFileSync(new URL('../win.css', import.meta.url), 'utf8');
    assert.match(css, /#mb4-win \{[^}]*right: calc\(var\(--mb4-edge, 0px\) \+ 8px\)/, 'it sits beside the panel');
    assert.match(css, /#mb4-win\.mb4-in-drawer \{[^}]*position: absolute; inset: 0/);
});

test('mini window: everything the phone held is still reachable (앱 · 앱스토어 · 설정 · 번역 · 가방 · 오늘 현황 · each app · 처음 질문)', async () => {
    const { d } = stage(); const { R, t } = await world();
    const win = await W();
    for (const [view, re] of [['home', /앱스토어/], ['market', /켠 앱 5개/], ['set:ai', /답을 읽는 AI/], ['tr', /번역/], ['bag', /우산/], ['app:wallet', /1,200|용돈/], ['app:record', /./], ['app:scene', /골목 빵집/], ['ask', /어떤 롤플을 해요/]]) {
        await win.open(R, view); await wait();
        const body = d.querySelector('#mb4-win .mb4-body');
        assert.equal(body.textContent.includes('화면을 그리지 못했어요'), false, `${view} draws`);
        assert.match(view === 'bag' ? body.innerHTML : body.textContent, re, view);   // (가방: a grid of slots — the name is the slot's title)
    }
    await win.open(R, 'today'); await wait(60);
    assert.match(d.querySelector('#mb4-win .mb4-body').textContent, /받은 것|달라진 게 없어요|용돈/, '오늘 현황');
    // 설정 still has the long-standing parts
    // 4.27.1: one tab at a time
    let text = '';
    for (const tab of ['basic', 'look', 'people', 'ai', 'tr', 'moment', 'more']) { await win.open(R, `set:${tab}`); text += d.querySelector('#mb4-win .mb4-body').textContent; }
    for (const part of ['전체 멈춤', '요약 확장이랑 같이 쓰기', '지금 AI에 보내는 쪽지', '토큰 미터', '백업', '이 채팅의 미트볼 기록 지우기', '인물 얼굴', '고정 명단', '미트볼 순간 쓰기']) assert.ok(text.includes(part), part);
    await win.open(R, 'set'); click(d.querySelector('#mb4-win [data-settab="people"]')); await wait();
    assert.ok(d.querySelector('#mb4-win [data-c="roster"]'), 'a tab is a tap away');
    assert.equal(t.E.stats.calls, 0, 'opening screens asks no model');
    win.close();
});

test('mini window 설정: side · 덮기/밀기 · 배치 · 글꼴 are saved and everything around the chat is drawn again at once', async () => {
    const { d } = stage(); const { R, c, seen } = await world();
    const win = await W();
    await win.open(R, 'set:look');
    let told = 0; d.addEventListener('mb4:settings', () => { told++; });
    const press = (sel) => click(d.querySelector(`#mb4-win ${sel}`));
    assert.ok(d.querySelector('#mb4-win [data-pside="right"]').classList.contains('on'), 'default: 오른쪽');
    assert.ok(d.querySelector('#mb4-win [data-pmode="over"]').classList.contains('on'), 'default: 덮기');
    assert.ok(d.querySelector('#mb4-win [data-pfont="pdh"]').classList.contains('on'), 'default: 박다현체');
    const before = seen.frame;
    press('[data-pside="left"]'); assert.equal(c.side, 'left'); assert.ok(d.getElementById('mb4-win').classList.contains('mb4-left'));
    press('[data-pmode="push"]'); assert.equal(c.panel.mode, 'push');
    press('[data-playout="corner"]'); assert.equal(c.panel.layout, 'corner');
    press('[data-pfont="theme"]'); assert.equal(c.font, 'theme');
    assert.equal(seen.frame - before, 4); assert.equal(told, 4);
    assert.ok(d.querySelector('#mb4-win [data-pfont="theme"]').classList.contains('on'), 'the screen shows the new choice');
    assert.equal(d.getElementById('mb4-tokens').textContent.includes('--mb4-font'), false, '테마 글꼴: no font of ours is set');
    press('[data-pfont="pdh"]');
    assert.match(d.getElementById('mb4-tokens').textContent, /--mb4-font:'Ownglyph PDH', '온글잎 박다현체'/);
    assert.equal(d.querySelector('#mb4-win [data-hskin], #mb4-win [data-wall], #mb4-win [data-go="look"]'), null, 'no skins, no wallpapers');
    win.close();
});

test('🐱 미트볼 콘팩 is a market item: 받기 / 지우기 flips one saved flag that other extensions can read', async () => {
    const { d } = stage(); const { R, c, seen } = await world({ conpack: false });
    await import('../index.js').catch(() => {});   // the entry file publishes the flag (it does nothing else without the app's events)
    const win = await W();
    await win.open(R, 'market');
    const item = () => d.querySelector('#mb4-win [data-pack]');
    assert.match(item().closest('.mb4-item').textContent, /미트볼 콘팩/);
    assert.equal(item().textContent, '받기');
    const heard = []; d.addEventListener('mb4:conpack', (e) => heard.push(e.detail.on));
    click(item());
    assert.equal(c.conpack, true); assert.equal(item().textContent, '지우기'); assert.deepEqual(heard, [true]);
    assert.ok(seen.frame > 0, 'the panel is drawn again');
    assert.equal(globalThis.MeatballPack?.conpack?.(), true);
    click(item());
    assert.equal(c.conpack, false); assert.deepEqual(heard, [true, false]); assert.equal(globalThis.MeatballPack.conpack(), false);
    assert.equal(seen.set.length, 0, 'it is not an app: nothing is switched on in the engine');
    win.close();
});

test('mini window on a narrow screen opens inside the drawer', async () => {
    const { d } = stage({ W: 420 }); const { R, t } = await world();
    const win = await W(), panel = await import(src('ui/panel.js'));
    panel.draw(t.E);
    let pulled = 0; d.addEventListener('mb4:win', (e) => { if (e.detail.open) pulled++; });
    await win.open(R, 'home');
    const root = d.getElementById('mb4-win');
    assert.equal(root.parentElement.id, 'mb4-panel');
    assert.ok(root.classList.contains('mb4-in-drawer'));
    assert.ok(d.getElementById('mb4-panel').classList.contains('is-open'), 'the drawer came out');
    assert.equal(pulled, 1);
    win.close(); panel.unmount();
});

test('look: three colours are worked out from the theme — solid surface, readable ink, an accent that can be seen', async () => {
    page();
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: {}, saveSettingsDebounced() {} }) };
    const L = await import(src('st/look.js'));
    // a light theme
    let c = L.derive({ ink: 'rgba(34, 45, 58, 1)', tint: 'rgba(252, 253, 255, 1)', chat: 'rgba(0, 0, 0, 0)', accent: 'rgba(36, 119, 211, 1)' });
    assert.deepEqual(c, { ink: 'rgb(34, 45, 58)', surface: 'rgb(252, 253, 255)', accent: 'rgb(36, 119, 211)', dark: false });
    // a dark theme with a see-through panel tint: the surface is made solid
    c = L.derive({ ink: 'rgb(220, 220, 210)', tint: 'rgba(23, 23, 23, 0.5)', chat: 'rgba(23, 23, 23, 0.8)', accent: '#e18a24' });
    assert.equal(c.dark, true);
    assert.match(c.surface, /^rgb\(2\d, 2\d, 2\d\)$/); assert.equal(c.accent, 'rgb(225, 138, 36)');
    // nothing usable: paper, and the coral
    c = L.derive({});
    assert.deepEqual([c.surface, c.accent, c.dark], ['rgb(255, 253, 249)', 'rgb(226, 135, 107)', false]);
    // an accent that is the text colour itself, or that melts into the surface, is not used
    assert.equal(L.derive({ ink: '#222222', tint: '#ffffff', accent: '#222222' }).accent, 'rgb(226, 135, 107)');
    assert.equal(L.derive({ ink: '#222222', tint: '#ffffff', accent: '#fdfdfd' }).accent, 'rgb(226, 135, 107)');
    // a tint the text cannot be read on is not used as the surface
    const bad = L.derive({ ink: '#dddddd', tint: '#eeeeee', accent: '#3366cc' });
    assert.notEqual(bad.surface, 'rgb(238, 238, 238)');
    assert.deepEqual(L.rgba('#abc'), [170, 187, 204, 1]); assert.deepEqual(L.rgba('rgb(1 2 3 / 50%)'), [1, 2, 3, 0.5]); assert.equal(L.rgba('tomato'), null);
});

test('look: paint writes only our own <style>, follows a theme change, and switching off leaves nothing behind', async () => {
    const dom = page();
    const settings = { meatball4: { v: 1, on: true, skin: 'cozy', hudSkin: 'glass', look: { mode: 'dark', font: 'x' } } };   // saved by older versions: not read
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: settings, saveSettingsDebounced() {} }) };
    const L = await import(src('st/look.js'));
    const r = document.documentElement;
    r.classList.add('mb4-cozy', 'mb4-night'); r.style.setProperty('--mb4-a', '#123456');   // left on the page by 4.20
    r.style.setProperty('--SmartThemeBodyColor', 'rgb(40, 36, 34)'); r.style.setProperty('--SmartThemeBlurTintColor', 'rgb(250, 246, 240)'); r.style.setProperty('--SmartThemeQuoteColor', 'rgb(200, 90, 60)');
    L.paint();
    assert.equal(r.classList.contains('mb4-cozy') || r.classList.contains('mb4-night'), false);
    assert.equal(r.style.getPropertyValue('--mb4-a'), '');
    const style = () => document.getElementById('mb4-tokens').textContent;
    assert.match(style(), /--mb4-ink:rgb\(40, 36, 34\);--mb4-surface:rgb\(250, 246, 240\);--mb4-accent:rgb\(200, 90, 60\)/);
    assert.match(style(), /@font-face\{font-family:'OngleipParkDahyeon';src:local\(/);
    // the person picks another SillyTavern theme: it is noticed without polling
    let again = 0; L.watchTheme(true, () => { again++; });
    r.style.setProperty('--SmartThemeBodyColor', 'rgb(230, 230, 236)'); r.style.setProperty('--SmartThemeBlurTintColor', 'rgb(30, 30, 36)');
    await new Promise((ok) => setTimeout(ok, 300));
    assert.match(style(), /--mb4-ink:rgb\(230, 230, 236\);--mb4-surface:rgb\(30, 30, 36\)/);
    assert.equal(again, 1);
    assert.equal(L.themeDark(), true);
    L.unpaint();
    assert.equal(document.getElementById('mb4-tokens'), null);
    assert.equal(r.className.includes('mb4-'), false);
    const src1 = readFileSync(new URL('../src/st/look.js', import.meta.url), 'utf8');
    assert.equal(/setInterval/.test(src1), false);
    void dom;
});

test('look: one stylesheet of tokens and parts — every colour comes from the theme; no skins, no blur', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8'), win = readFileSync(new URL('../win.css', import.meta.url), 'utf8');
    assert.match(css, /--mb-ink: var\(--mb4-ink, var\(--SmartThemeBodyColor/);
    assert.match(css, /--mb-surface: var\(--mb4-surface, var\(--SmartThemeBlurTintColor/);
    assert.match(css, /--mb-accent: var\(--mb4-accent, var\(--SmartThemeQuoteColor/);
    assert.match(css, /--mb-fill: color-mix\(in srgb, var\(--mb-accent\) \d+%, var\(--mb-surface\)\)/, 'pastel fills are mixed, not picked');
    assert.match(css, /--mb-bw: 1\.5px/);
    assert.match(css, /--mb-hatch: repeating-linear-gradient\(-45deg/);
    assert.match(css, /#mb4-panel\.mb4-right \{ right: 0; border-left: var\(--mb-bw\) solid var\(--mb-ink\); \}/, 'the only line of the panel is its inner edge');
    for (const gone of ['mb4-sk-', '#mb4-gh', '#mb4-hud', 'backdrop-filter', 'mb4-cozy', 'mb4-night', '--cz-']) assert.equal(css.includes(gone), false, gone);
    // the window's own block uses tokens only: no colour of its own (the one pink for «호감» is mixed into the theme)
    const block = win.slice(win.indexOf('4.21 «ink outline + pastel»'));
    assert.equal(/backdrop-filter|blur\(/.test(win), false);
    assert.equal((block.match(/#[0-9a-f]{3,8}\b/gi) ?? []).filter((h) => h.toLowerCase() !== '#e0567f').length, 0);
    assert.equal(/rgba?\(/.test(block), false);
    // nothing but text files and pictures: no font file is shipped
    assert.ok(css.length < 32000);
});

test('line icons: one set, one stroke weight, bundled as path data with its licence', async () => {
    const I = await import(src('ui/lico.js'));
    const svg = I.li('cat', 14);
    assert.match(svg, /^<svg class="mb4-li" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1\.7"/);
    assert.equal(I.li('no-such-icon'), I.li('package'), 'an unknown name is the small box, never an empty space');
    const { BUILTIN } = await import(src('apps/catalog.js'));
    for (const a of BUILTIN) assert.ok(I.has(I.APP_LI[a.id]), `${a.id} has a line icon`);
    for (const n of Object.values(I.ITEM_LI)) assert.ok(I.has(n), n);
    assert.equal(I.weatherLi('소나기'), 'cloud-rain'); assert.equal(I.weatherLi(''), '');
    assert.match(readFileSync(new URL('../img/LUCIDE-LICENSE.txt', import.meta.url), 'utf8'), /ISC License/);
});
