// 4.26: 미트볼 순간 ships inside 미트볼 (moment/) and 🛍 마켓 gets it / takes it away. Made-up names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { page } from './harness.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

function fakeST(es) {
    const box = document.createElement('div'); box.id = 'extensions_settings2'; document.body.appendChild(box);
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: es, saveSettingsDebounced() {}, chat: [], name1: '보라', characters: [], eventSource: { on() {}, removeListener() {} }, event_types: {} }) };
    return box;
}

test('4.26: version, the bundle sits in moment/ with no manifest of its own, pictures come from 미트볼\'s img/', () => {
    assert.match(JSON.parse(read('manifest.json')).version, /^4\.2[6-9]\./);
    assert.ok(existsSync(new URL('../moment/index.js', import.meta.url)));
    assert.equal(existsSync(new URL('../moment/manifest.json', import.meta.url)), false);
    const sheet = read('moment/src/sheet.js');
    assert.match(sheet, /new URL\('\.\.\/\.\.\/img\/', import\.meta\.url\)/);
    assert.doesNotMatch(sheet, /\$\{base\}assets\//);
    for (const f of ['img/icons/icon_talk.png', 'img/mascot_idle.webp', 'img/meatcon/heart.webp']) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
    assert.match(read('package.json'), /moment\/tests/);
});

test('wanted(): not got by default — also for someone who had the separate extension switched on', async () => {
    page();
    const es = { meatball4: { on: true }, meatball_moment: { on: true } };
    fakeST(es);
    const B = await import('../src/st/bundle.js');
    assert.equal(B.wanted(), false);
    es.meatball4.momentGot = true;
    assert.equal(B.wanted(), true);
});

test('separate(): any settings row named mbm-settings means the separate extension is installed (the bundled one makes none)', async () => {
    page(); fakeST({ meatball4: {} });
    const B = await import('../src/st/bundle.js');
    assert.equal(B.separate(), false);
    document.body.insertAdjacentHTML('beforeend', '<div id="mbm-settings"></div>');
    assert.equal(B.separate(), true);
    assert.doesNotMatch(read('moment/index.js'), /extensions_settings|insertAdjacentHTML/);
});

test('its settings page is drawn in 미트볼\'s window with 미트볼\'s switches, and changing one is saved', async () => {
    page();
    const es = { meatball4: { momentGot: true }, meatball_moment: {}, connectionManager: { profiles: [{ id: 'p1', name: '빠른 모델' }] } };
    fakeST(es);
    const M = await import('../moment/index.js');
    const kit = await import('../src/ui/kit.js');
    const body = document.createElement('div');
    M.drawSettings(body, kit);
    assert.equal(body.querySelectorAll('.mb4-sw input[data-mbm]').length, 14);
    assert.equal(body.querySelector('select[data-mbm="profile"]').options.length, 2);
    assert.equal(body.querySelector('[data-mbm="on"]'), null, '마켓 is the switch');
    const talk = body.querySelector('[data-mbm="talk"]');
    talk.checked = false; talk.dispatchEvent(new Event('change'));
    assert.equal(es.meatball_moment.talk, false);
    const max = body.querySelector('[data-mbm="max"]');
    max.value = '6'; max.dispatchEvent(new Event('change'));
    assert.equal(es.meatball_moment.max, 6);
});

test('the bundle exports start · stop and leaves nothing behind', () => {
    const s = read('moment/index.js');
    assert.match(s, /export async function start/); assert.match(s, /export function stop/);
    assert.match(s, /mod\?\.shutdown\(\)/);
});

test('sync(): 미트볼 off or not got -> nothing is loaded; separate installed -> stays off and says so', async () => {
    page(); fakeST({ meatball4: { on: false, momentGot: true }, meatball_moment: {} });
    const B = await import('../src/st/bundle.js');
    assert.equal(await B.sync(), '');
    assert.equal(B.running(), false);
    globalThis.SillyTavern.getContext().extensionSettings.meatball4.on = true;
    document.body.insertAdjacentHTML('beforeend', '<div id="mbm-settings"></div>');
    assert.equal(await B.sync(), 'separate');
    assert.equal(B.running(), false);
});

test('🎮 미트볼 순간 is switched in ⚙️ 설정 › 🎮 순간 (4.27.2: not in 마켓), and 미트볼 on / off starts / stops it', () => {
    const w = read('src/ui/win.js');
    assert.doesNotMatch(w, /🎮 함께 오는 확장/); assert.match(w, /data-moment/); assert.match(w, /bundle\.setMoment\(on\)/);
    assert.match(w, /\['moment', '🎮 순간'\]/); assert.match(w, /moment: \['미트볼 순간', drawMoment\]/); assert.match(w, /function drawMoment\(\) \{ go\('set:moment'\); \}/);
    const idx = read('index.js');
    assert.match(idx, /setTimeout\(syncMoment, 800\)/);
    assert.match(idx, /unpaint\(\); \}\n    syncMoment\(\);/);
});

test('phones have the side panel only: on a narrow screen 화면 꾸미기 and 설정 offer no corner layout', () => {
    const w = read('src/ui/win.js'), p = read('src/ui/panel.js');
    assert.match(p, /if \(narrow\(\)\) return 'drawer';/, 'a narrow screen never gets the corner layout');
    assert.match(w, /phone = panelMod\.narrow\(\), corner = !phone && P\.layout === 'corner'/);
    assert.match(w, /\$\{phone \? kit\.hint\('휴대폰에서는 가장자리 패널만 써요/);
    assert.match(w, /\$\{panelMod\.narrow\(\) \? '' : `<label class="mb4-label">배치<\/label>/);
});

test('답 끝 기록 한 줄 is hidden even when the emoji are drawn as pictures (<img alt="📅">), a real picture still stops it', async () => {
    const dom = page();
    const { stripDrawn } = await import('../src/st/tailhide.js');
    const mes = '비가 그쳤다.\n\n<meatball4>\n[ 📅 3월 2일 · 🕗 오후 · 📍 골목 빵집 ]\n📌 약속: 하나→보리=먼저 연락하기 💌\n</meatball4>';
    const em = (c) => `<img class="emoji" alt="${c}" src="e.svg">`;
    const el = document.createElement('div');
    el.innerHTML = `<p>비가 그쳤다.</p><p>[ ${em('📅')} 3월 2일 · ${em('🕗')} 오후 · ${em('📍')} 골목 빵집 ]</p><p>${em('📌')} 약속: 하나→보리=먼저 연락하기 ${em('💌')}</p>`;
    assert.ok(stripDrawn(el, mes));
    assert.equal(el.innerHTML, '<p>비가 그쳤다.</p>');
    const el2 = document.createElement('div');
    el2.innerHTML = `<p>비가 그쳤다.</p><p>${em('📌')} 약속: 하나→보리=먼저 연락하기 💌</p><img src="photo.png">`;
    assert.equal(stripDrawn(el2, mes), false);
    dom.window.close();
});

test('💡 내 답 선택지 can be switched off: the turn prompt asks for none, the card shows none (a 갈림길 keeps its choices)', async () => {
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: { meatball_moment: {} } }) };
    const P = await import('../moment/src/parse.js');
    const a = { type: 'talk', who: '보리', cast: ['보리'], log: [{ who: '보리', text: '안녕' }], turn: 1 };
    assert.match(P.buildTurnPrompt(a, {}), /offer three new things/);
    const off = P.buildTurnPrompt(a, { opts: false });
    assert.doesNotMatch(off, /offer three new things|1: …/);
    assert.match(off, /Offer no options/);
    const { cfg } = await import('../moment/src/cfg.js');
    assert.equal(cfg().opts, true, 'on by default');
    assert.match(read('moment/src/sheet.js'), /v\.type === 'choice' \|\| cfg\(\)\.opts !== false/);
});

test('the exchange written into the novel: a new paragraph every time the speaker changes', async () => {
    const P = await import('../moment/src/parse.js');
    const a = { type: 'talk', who: '보리', cast: ['보리'], log: [{ who: '보리', text: '왔어?' }, { me: true, text: '응, 방금.' }] };
    assert.match(P.CONT.said(a, '하나'), /new paragraph \(a blank line\) every time the speaker changes/);
});
