// 0.15: the 미트볼콘 reaction stickers follow 「🐱 미트볼 콘팩」 (handed out by 미트볼 4's market). Nothing here is from a real chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('alone (no 미트볼 4, or an older one that knows no pack): the stickers show, as before', async () => {
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: {} }) };
    delete globalThis.MeatballPack;
    const { conpack } = await import('../src/cfg.js');
    assert.equal(conpack(), true);
    globalThis.MeatballPack = {};                       // something odd under that name: still as before
    assert.equal(conpack(), true);
    globalThis.MeatballPack = { conpack: () => { throw new Error('x'); } };
    assert.equal(conpack(), true);
});

test('with 미트볼 4: its answer decides, read fresh every time', async () => {
    const { conpack } = await import('../src/cfg.js');
    let on = false;
    globalThis.MeatballPack = { conpack: () => on };
    assert.equal(conpack(), false, 'pack not installed: no 미트볼콘');
    on = true; assert.equal(conpack(), true);
    on = 'yes'; assert.equal(conpack(), false, 'only a real true counts');
    delete globalThis.MeatballPack;
});

test('0.16: reactions are labelled options — captions always, the 미트볼콘 picture only with the pack; drawn again when the pack changes; no import of 미트볼 4', () => {
    const js = readFileSync(new URL('../src/moment.js', import.meta.url), 'utf8'), sheet = readFileSync(new URL('../src/sheet.js', import.meta.url), 'utf8');
    assert.match(js, /export const reactList = \(\) => STICKERS\.map\(\(\[pic, label, words\]\) => \(\{ pic: conpack\(\) \? pic : '', label, words \}\)\);/);
    assert.equal((js.match(/reactList\(\)/g) ?? []).length, 2, 'the row under the reply and the «반응만» choice both use it');
    assert.equal(/sheet\.stickers\(STICKERS|list: STICKERS/.test(js), false);
    assert.match(js, /\['mb4:conpack', onPack\]/);
    assert.match(sheet, /직접 쓰기/, '«직접 쓰기» is always there');
    for (const f of ['src/moment.js', 'src/cfg.js', 'index.js', 'src/context.js']) assert.equal(/meatballstats4|from '\.\.\/\.\.\/meat/.test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), false, f);
});
