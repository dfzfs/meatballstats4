// 4.26.3: the phone drawer and the window docked in it. Made-up names only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="sheld"><div id="chat"></div></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
const w = dom.window;
for (const k of ['window', 'document', 'MutationObserver', 'getComputedStyle', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'navigator', 'requestAnimationFrame']) { try { Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true }); } catch (e) { /* read-only here */ } }
Object.defineProperty(w, 'innerWidth', { value: 400, configurable: true });
globalThis.innerWidth = 400;
globalThis.SillyTavern = { getContext: () => ({ extensionSettings: {}, saveSettingsDebounced() {}, chatMetadata: {}, getCurrentChatId: () => 'chat-a', name1: '하루', characters: [], chat: [] }) };
const P = await import('../src/ui/panel.js');
const todoState = { open: [1, 2, 3, 4, 5].map((n) => ({ what: `도윤과 카페 약속 ${n}`, due: null })) };
const todoApp = { id: 'todo', name: '할 일', start: () => todoState };
const reg = { has: (id) => id === 'todo', get: (id) => (id === 'todo' ? todoApp : null), list: () => [todoApp], keys: () => [], ownerOf: () => null };
const E = { reg, states: () => ({ todo: todoState }), envOf: () => ({ cfg: {}, store: {} }), log: () => [], lastRead: () => null, outside: () => [], paused: () => false, busy: false };

test('«+N 더 보기» in the phone drawer does not put the drawer away', () => {
    P.draw(E); P.setOpen(true);
    const btn = document.querySelector('#mb4-panel [data-more="todo"]');
    assert.ok(btn);
    btn.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    assert.equal(P.isOpen(), true);
});

test('a tap inside the bag window docked in the drawer is the window\'s own, never «open the bag» again (which closed it)', async () => {
    const win = document.createElement('div'); win.id = 'mb4-win'; document.body.append(win);
    P.setOpen(true);
    assert.equal(P.attach(win, 'bag'), 'drawer');
    win.innerHTML = '<div class="mb4-body"><div class="mb4-inv"><button class="mb4-inv-s" data-item="낡은 열쇠">x</button></div></div>';
    const opened = [];
    document.addEventListener('mb4:open', (e) => opened.push(e.detail.view));
    win.querySelector('[data-item]').addEventListener('click', () => { win.querySelector('.mb4-body').innerHTML = '<p>다시 그림</p>'; });   // the bag redraws itself
    win.querySelector('[data-item]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(opened, []);
});
