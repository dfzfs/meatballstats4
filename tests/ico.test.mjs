// Icons as pictures: which drawing a label or an app gets, and the emoji fallback. All names are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { page, src } from './harness.mjs';

test('icons: pictures, fallbacks and the emoji switch', async () => {
    page();
    const settings = {};
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: settings, saveSettingsDebounced() {} }) };
    const { iconEl, chipHtml, itemId, itemEl } = await import(src('ui/ico.js'));
    const { cfg } = await import(src('st/host.js'));
    assert.match(iconEl({ id: 'wallet', icon: '💰' }, 18), /apps\/app_wallet\.png/);
    assert.equal(iconEl({ id: 'nothing', icon: '🧪' }, 18), '🧪');                 // no drawing for this app: the emoji
    assert.equal(iconEl(undefined, 0, '📦'), '📦');
    assert.equal(itemId('작은 우산'), 'umbrella');
    assert.equal(itemId('공책'), 'notebook');                                     // the longer word wins over 책
    assert.equal(itemId('Old Key'), 'key');
    assert.equal(itemId('mystery stone'), '');
    assert.match(itemEl('따뜻한 커피', 16), /items\/item_coffee\.png/);
    assert.equal(itemEl('mystery stone', 16), '');
    assert.match(chipHtml('💰 +300', 'wallet', '💰'), /^<img[^>]+app_wallet\.png[^>]*>\+300$/);
    assert.match(chipHtml('🎒 +빵', 'wallet', '💰'), /item_bread\.png/);
    assert.match(chipHtml('🎒 +이상한 돌', 'wallet', '💰'), /icon_bag\.png/);
    assert.match(chipHtml('❓ 📌 약속', 'todo', '📌'), /^❓ <img[^>]+app_todo\.png/);
    assert.equal(chipHtml('🏷 키 큰', 'stats', '❤️'), '🏷 키 큰');                    // an emoji with no drawing stays
    assert.equal(chipHtml('<b>x</b>', 'x', ''), '&lt;b&gt;x&lt;/b&gt;');          // text is escaped
    cfg().icons = 'emoji';
    assert.equal(iconEl({ id: 'wallet', icon: '💰' }, 18), '💰');                 // no picture is asked for at all
    assert.equal(chipHtml('💰 +300', 'wallet', '💰'), '💰 +300');
    assert.equal(itemEl('커피', 16), '');
});
