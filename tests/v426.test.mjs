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
    assert.equal(JSON.parse(read('manifest.json')).version, '4.26.0');
    assert.ok(existsSync(new URL('../moment/index.js', import.meta.url)));
    assert.equal(existsSync(new URL('../moment/manifest.json', import.meta.url)), false);
    const sheet = read('moment/src/sheet.js');
    assert.match(sheet, /new URL\('\.\.\/\.\.\/img\/', import\.meta\.url\)/);
    assert.doesNotMatch(sheet, /\$\{base\}assets\//);
    for (const f of ['img/icons/icon_talk.png', 'img/mascot_idle.webp', 'img/meatcon/heart.webp']) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
    assert.match(read('package.json'), /moment\/tests/);
});

test('wanted(): not set yet -> what the separate extension was switched to; then it is remembered', async () => {
    page();
    const es = { meatball4: { on: true }, meatball_moment: { on: true } };
    fakeST(es);
    const B = await import('../src/st/bundle.js');
    assert.equal(B.wanted(), true);
    assert.equal(es.meatball4.moment, true);
    es.meatball_moment.on = false;
    assert.equal(B.wanted(), true, 'kept once decided');
    es.meatball4.moment = false;
    assert.equal(B.wanted(), false);
});

test('separate(): a settings row that is not ours means the separate extension is installed; ours is marked', async () => {
    page(); fakeST({ meatball4: {} });
    const B = await import('../src/st/bundle.js');
    assert.equal(B.separate(), false);
    document.body.insertAdjacentHTML('beforeend', '<div id="mbm-settings"></div>');
    assert.equal(B.separate(), true);
    document.getElementById('mbm-settings').dataset.mb4Bundled = '1';
    assert.equal(B.separate(), false);
    assert.match(read('moment/index.js'), /data-mb4-bundled="1"/);
});

test('the bundled settings row has no master switch of its own (마켓 is the switch) and keeps every other choice', () => {
    const s = read('moment/index.js');
    assert.doesNotMatch(s, /data-mbm="on"/);
    for (const k of ['talk', 'text', 'choice', 'call', 'roll', 'gift', 'warm', 'cut', 'react', 'ask', 'hud', 'note', 'freq', 'lang', 'profile', 'max', 'cool']) assert.match(s, new RegExp(`data-mbm="${k}"`), k);
    assert.match(s, /export async function start/); assert.match(s, /export function stop/);
    assert.match(s, /mod\?\.shutdown\(\)/);
    assert.match(s, /#mbm-settings\[data-mb4-bundled="1"\]'\)\?\.remove\(\)/);
});

test('sync(): 미트볼 off or not got -> nothing is loaded; separate installed -> stays off and says so', async () => {
    page(); fakeST({ meatball4: { on: false, moment: true }, meatball_moment: {} });
    const B = await import('../src/st/bundle.js');
    assert.equal(await B.sync(), '');
    assert.equal(B.running(), false);
    globalThis.SillyTavern.getContext().extensionSettings.meatball4.on = true;
    document.body.insertAdjacentHTML('beforeend', '<div id="mbm-settings"></div>');
    assert.equal(await B.sync(), 'separate');
    assert.equal(B.running(), false);
});

test('마켓 lists 🎮 미트볼 순간 under 「함께 오는 확장」, and 미트볼 on / off starts / stops it', () => {
    const w = read('src/ui/win.js');
    assert.match(w, /🎮 함께 오는 확장/); assert.match(w, /data-moment/); assert.match(w, /bundle\.setMoment\(on\)/);
    const idx = read('index.js');
    assert.match(idx, /setTimeout\(syncMoment, 800\)/);
    assert.match(idx, /unpaint\(\); \}\n    syncMoment\(\);/);
});
