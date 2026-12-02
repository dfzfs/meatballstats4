// 4.28: 25 apps left Meatball for their own extensions (meatball4-*), downloaded from the 앱스토어. Made-up names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { setup, chatOf, page, src, HOMES } from './harness.mjs';

const SIB = (p) => new URL(`../../${p}`, import.meta.url);
const cat = async () => import(src('apps/catalog.js'));

test('every moved app: its code is gone from Meatball, and its own folder loads it by the same id', async () => {
    const { BUILTIN } = await cat();
    const moved = BUILTIN.filter((a) => a.ext);
    assert.equal(moved.length, 25);
    assert.deepEqual(Object.keys(HOMES).sort(), moved.map((a) => a.id).sort(), 'the test harness knows each home');
    for (const a of moved) {
        assert.equal(existsSync(new URL(`../src/apps/${a.id}.js`, import.meta.url)), false, `${a.id} not shipped in Meatball`);
        assert.equal(a.ext, HOMES[a.id]);
        const idx = readFileSync(SIB(`${a.ext}/index.js`), 'utf8'), man = JSON.parse(readFileSync(SIB(`${a.ext}/manifest.json`), 'utf8'));
        assert.match(idx, new RegExp(`"${a.id}"`), `${a.ext} loads ${a.id}`);
        assert.match(idx, /globalThis\.MeatballApps \?\?= \[\]/);
        assert.equal(man.js, 'index.js'); assert.match(man.display_name, /^미트볼 앱 · /);
        const def = (await import(SIB(`${a.ext}/${a.id}.js`).href)).default;
        assert.equal(def.id, a.id); assert.equal(def.api, 1);
    }
    // what stays: the ten everything else leans on
    assert.deepEqual(BUILTIN.filter((a) => !a.ext).map((a) => a.id).sort(), ['bag', 'bonds', 'heart', 'helper', 'lore', 'people', 'record', 'scene', 'todo', 'wallet']);
});

test('a moved app reaches only Meatball\'s shared code next to it, never another app folder', () => {
    for (const f of new Set(Object.values(HOMES))) for (const id of Object.keys(HOMES).filter((k) => HOMES[k] === f)) {
        const s = readFileSync(SIB(`${f}/${id}.js`), 'utf8');
        for (const [, p] of s.matchAll(/from '([^']+)'/g)) assert.ok(p.startsWith('../meatballstats4/src/') || p.startsWith('./ui/'), `${f}/${id}.js imports ${p}`);
    }
});

// the 앱스토어 screen, with a pretend runtime
function stage() { const dom = page(); return { d: dom.window.document }; }
async function world({ installed = [], fetched = [], on = {} } = {}) {
    const t = await setup({ apps: ['scene', 'wallet'], chat: chatOf([{ user: '안녕' }, { reply: '작은 서점 앞이었다.' }], '서진'), user: '다온', char: '서진' });
    const s = { meatball4: { v: 1, on: true, asked: true, apps: { scene: { on: true }, wallet: { on: true }, ...on } } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: s, saveSettingsDebounced() {}, saveMetadataDebounced() {}, chatMetadata: { meatball4: t.md }, chat: t.chat, name1: '다온', name2: '서진', getCurrentChatId: () => 'c1', characters: [], getRequestHeaders: () => ({}), eventSource: { on() {} }, event_types: {} }) };
    const { BUILTIN } = await cat();
    const seen = { fetch: [], drop: [], set: [] };
    const R = {
        engine: t.E, isOn: (id) => t.E.reg.has(id), externals: () => [], active: () => t.E.reg.list(), redrawFrame() {}, tailTodo: () => 0, tailCount: () => 0, kick() {}, tailRegex: () => null, syncTails: () => 0, clearTails: () => 0,
        setApp: async (id, v) => { seen.set.push([id, v]); return ''; },
        installed: (id) => installed.includes(id), fetched: (f) => fetched.includes(f),
        missing: () => BUILTIN.filter((a) => a.ext && s.meatball4.apps[a.id]?.on === true && !installed.includes(a.id) && !fetched.includes(a.ext)),
        fetchApp: async (f) => { seen.fetch.push(f); return true; }, dropApp: async (f) => { seen.drop.push(f); return true; },
    };
    return { R, seen };
}

test('앱스토어: a moved app not downloaded says 내려받기; downloaded it switches like any app and has 🗑', async () => {
    const { d } = stage(); const { R, seen } = await world({ installed: ['dice'] });
    const W = await import(src('ui/win.js'));
    await W.open(R, 'market'); await new Promise((r) => setTimeout(r, 20));
    const root = d.getElementById('mb4-win');
    assert.equal(root.querySelector('.mb4-title').textContent, '앱스토어');
    assert.ok(root.querySelector('[data-fetch="meatball4-map"]'), 'map: 내려받기');
    assert.equal(root.querySelector('[data-app="map"]'), null);
    assert.ok(root.querySelector('[data-app="dice"]'), 'dice is installed: a switch');
    assert.ok(root.querySelector('[data-drop="meatball4-dice"]'), '… and 🗑');
    assert.ok(root.querySelector('[data-app="scene"]'), 'Meatball\'s own: a switch, no 🗑');
    assert.equal(root.querySelector('[data-drop="scene"]'), null);
    root.querySelector('[data-fetch="meatball4-map"]').click(); await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(seen.fetch, ['meatball4-map']);
    W.close();
});

test('앱스토어: apps switched on before 4.28 but not downloaded are offered in one go; a fetched one waits for a reload', async () => {
    const { d } = stage(); const { R, seen } = await world({ on: { map: { on: true }, dice: { on: true }, twist: { on: true } }, fetched: ['meatball4-twist'] });
    const W = await import(src('ui/win.js'));
    await W.open(R, 'market'); await new Promise((r) => setTimeout(r, 20));
    const root = d.getElementById('mb4-win'), all = root.querySelector('[data-fetch-all]');
    assert.ok(all); assert.match(root.textContent, /아직 안 받은 앱 2개/);
    assert.ok(root.querySelector('[data-reload]'), 'twist: 새로 고침');
    all.click(); await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(seen.fetch.sort(), ['meatball4-dice', 'meatball4-map']);
    W.close();
});
