import test from 'node:test';
import assert from 'node:assert/strict';

// 0.14: there is one look (the SillyTavern theme's colours); the old 「색」 setting is no longer written or read
test('settings carry no look value; an old one (cozy · auto · meatball) is left alone and changes nothing', async () => {
    const es = {};
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: es }) };
    const { cfg } = await import('../src/cfg.js');
    assert.equal(Object.hasOwn(cfg(), 'look'), false);
    es.meatball_moment = { look: 'cozy', v: 8 };
    assert.equal(cfg().look, 'cozy');   // kept as it was in the file, but nothing reads it
});

test('the stylesheet takes its colours from the theme and keeps no cozy · night · auto look', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(css, /--m-ink: var\(--mb4-ink, var\(--SmartThemeBodyColor/);   // 0.16: 미트볼 4's ink when it is there, else the theme's text colour
    for (const gone of ['.mbm-cozy', '.mbm-night', '.mbm-auto', '--m-wood']) assert.equal(css.includes(gone), false, gone);
    assert.ok(css.length < 24500, 'no skins crept back in (0.17 added the input grid: ~1.5 KB; 0.19 the 지시 box and the result card)');
});
