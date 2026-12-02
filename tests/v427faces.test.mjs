// 4.27 🙂 얼굴: an emoji or a small picture per person, per card, with no recording app. Made-up names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const settings = {};
let card = 'card-a.png';
globalThis.SillyTavern = { getContext: () => ({ extensionSettings: settings, saveSettingsDebounced() {}, chatMetadata: {}, getCurrentChatId: () => 'chat-a', name1: '하루', name2: '도윤', characterId: 0, characters: [{ name: '도윤', avatar: card }], chat: [] }) };
const PF = await import('../src/ui/pfaces.js');
const kit = await import('../src/ui/kit.js');
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const PIC = `data:image/webp;base64,${'A'.repeat(200)}`;

test('an emoji set for a name is that name\'s face everywhere kit draws one', () => {
    assert.equal(PF.get('서진'), null);
    const before = kit.face('서진');
    assert.ok(PF.set('서진', { e: '🦊' }));
    assert.equal(kit.face('서진'), '🦊');
    assert.equal(PF.get(' 서진 ')?.e, '🦊');
    assert.ok(PF.set('서진', { e: '' }));
    assert.equal(kit.face('서진'), before);
});

test('a pick in 👥 인물 for this chat still comes first', () => {
    PF.set('미루', { e: '🐻' });
    kit.setFaces({ 미루: '🌸' });
    assert.equal(kit.face('미루'), '🌸');
    kit.setFaces(null);
    assert.equal(kit.face('미루'), '🐻');
});

test('words, markup and oversized pictures are refused', () => {
    assert.equal(PF.set('가온', { e: '안녕' }), false);
    assert.equal(PF.set('가온', { e: '<b>' }), false);
    assert.equal(PF.set('가온', { img: 'https://example.com/a.png' }), false);
    assert.equal(PF.set('가온', { img: `data:image/webp;base64,${'A'.repeat(PF.MAX_DATA)}` }), false);
    assert.equal(PF.get('가온'), null);
    assert.ok(PF.set('가온', { img: PIC }));
    assert.equal(PF.img('가온'), PIC);
});

test('each card keeps its own book', () => {
    PF.set('하늘', { e: '⭐' });
    card = 'card-b.png';
    assert.equal(PF.get('하늘'), null);
    card = 'card-a.png';
    assert.equal(PF.get('하늘')?.e, '⭐');
});

test('names offered: the book first, then whoever is known, no doubles', () => {
    const n = PF.names(['도윤', '하늘', '하루']);
    assert.ok(n.includes('도윤') && n.includes('하루'));
    assert.equal(n.filter((x) => x === '하늘').length, 1);
});

test('the panel, the shared door and 미트볼 순간 all read the book', () => {
    assert.match(read('src/ui/panel.js'), /PF\.get\(name\)/);
    assert.match(read('src/st/runtime.js'), /face: \(name\)/);
    assert.match(read('moment/src/moment.js'), /Meatball\?\.face\?\.\(who\)/);
    assert.match(read('moment/src/sheet.js'), /Meatball\?\.face\?\.\(name\)\?\.e/);
    assert.match(read('src/ui/win.js'), /faces: \['얼굴', drawFaces\]/);
});
