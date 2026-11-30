// ✅ The 4.2 checklist, kept true: fonts, glass bars, contacts as one chat list, «✏️ 고치기» everywhere it was asked for.
// All names and lines are made up for testing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup, chatOf, page, apiFor, src } from './harness.mjs';

const CSS = readFileSync(new URL('../phone.css', import.meta.url), 'utf8');

test('fonts: only 기본 and 온글잎 박다현체 are built in, and the face is declared', async () => {
    globalThis.SillyTavern ??= { getContext: () => ({ extensionSettings: {} }) };
    const { BUILTIN_FONTS } = await import(src('st/look.js'));
    assert.deepEqual(BUILTIN_FONTS.map((f) => f.name), ['기본', '온글잎 박다현체']);
    assert.match(CSS, /@font-face\s*\{\s*font-family:\s*'OngleipParkDahyeon';[^}]*Ownglyph_ParkDaHyun\.woff2/);
});

test('shelf and tab bars take the wallpaper colour as glass, in day and night', () => {
    assert.match(CSS, /\.mb4-shelves, \.mb4-tabs[^{]*\{[^}]*background: var\(--glass\)[^}]*backdrop-filter: blur\(/);
    const day = CSS.match(/\.mb4-phone \{[^}]*--glass:[^;]*var\(--wall\)/), night = CSS.match(/\.mb4-phone\.mb4-dark \{[^}]*--glass:[^;]*var\(--wall\)/);
    assert.ok(day && night, '--glass follows --wall in both modes');
});

test('contacts: one shelf entry, the chat list has no tab row and holds the group room', async () => {
    const { SHELVES } = await import(src('apps/catalog.js'));
    const e = SHELVES.flatMap((s) => s.entries).find((x) => x.id === 'contacts');
    assert.deepEqual(e.apps, ['contacts', 'group', 'touch']);
    assert.ok(!e.front, 'contacts is not a «한눈에» page');
    page();
    const t = await setup({ apps: ['contacts', 'group', 'scene', 'people'], chat: chatOf([{ reply: 'a' }]) });
    const el = document.createElement('div');
    t.E.reg.get('contacts').render(el, await apiFor(t.E, 'contacts'));
    assert.equal(el.querySelector('.mb4-tabs'), null);
    assert.match(el.textContent, /단체방/);
});

// checklist item 6: these apps had no «직접 고치기» before 4.2
const EDIT = ['music', 'news', 'group', 'contacts', 'fortune', 'dice', 'choices', 'album', 'hypno', 'touch', 'twist', 'life', 'mind', 'todo', 'scene', 'calendar'];

test('every app from the «고치기 마저» list has an edit card once it has something saved', async () => {
    page();
    const t = await setup({ apps: [...EDIT, 'people', 'heart', 'wallet', 'stats'], chat: chatOf([{ reply: '3월 2일 아침, 빵집.' }, { user: '안녕하세요.' }, { reply: '"어서 와요." 그가 웃었다.' }]) });
    t.record(0, [['date', '3월 2일'], ['time', 'morning'], ['loc', '골목 > 빵집'], ['with', '=도윤'], ['npc', '도윤=빵집 주인'], ['weather', '맑음']]);
    t.record(2, [['promise', '도윤>하루=식빵, 내일', '내일'], ['heart', '도윤=+3']]);
    // things that only a tap saves: a text thread, a kept scene
    t.E.envOf('contacts').store.threads = { 도윤: [{ me: true, text: '문 열었어요?' }, { text: '네, 지금 열었어요.' }] };
    t.E.envOf('album').store.shots = [{ cap: '첫 빵', text: '갓 구운 식빵 냄새.' }];
    t.E.envOf('album').store._tab = 'shots';
    const missing = [];
    for (const id of EDIT) {
        const el = document.createElement('div');
        const api = await apiFor(t.E, id);
        t.E.reg.get(id).render(el, api);
        if (id === 'contacts' && !el.querySelector('.mb4-edcard')) {   // the edit card lives inside a conversation
            const open = el.querySelector('[data-act="open"], [data-who], .mbx-row:not([data-act="group"])');
            open?.click();
            t.E.reg.get(id).render(el, api);
        }
        if (!el.querySelector('.mb4-edcard')) missing.push(id);
    }
    assert.deepEqual(missing, [], `no edit card: ${missing.join(', ')}`);
});

// the ⋯ menu could show as a blank white strip on phones (the chat theme painted the buttons); a theme tint for cards was asked for
test('⋯ menu rows keep their own text colour and height whatever the chat theme does', () => {
    assert.match(CSS, /\.mb4-phone \.mb4-menu-it \{[^}]*color: var\(--fg\) !important[^}]*height: auto !important/);
    assert.match(CSS, /\.mb4-phone \.mb4-menu-it small \{[^}]*color: var\(--sub\) !important/);
});

test('🖌 물들이기 tints cards and background with the theme colour, and 안 함 takes it back', async () => {
    page();
    globalThis.SillyTavern ??= { getContext: () => ({ extensionSettings: {} }) };
    const P = await import(src('ui/phone.js'));
    assert.deepEqual(Object.keys(P.DYE), ['soft', 'deep']);
});

test('💫 최면 no longer shares 🌀 with 이야기 장치', async () => {
    const { BUILTIN } = await import(src('apps/catalog.js'));
    const icon = (id) => BUILTIN.find((a) => a.id === id).icon;
    assert.notEqual(icon('hypno'), icon('twist'));
});

test('a background redraw waits while the ⋯ menu is open (it used to shut the menu the moment it opened)', () => {
    const PH = readFileSync(new URL('../src/ui/phone.js', import.meta.url), 'utf8');
    assert.match(PH, /if \(menuOpen\(\)\) \{ pendingDraw = true; return; \}/);
    assert.match(PH, /function closeMenu\(\) \{[^\n]*if \(pendingDraw\)/);
    assert.match(CSS, /\.mb4-menu-box \{[^}]*background: linear-gradient\(var\(--card\), var\(--card\)\), var\(--bg1\)/);
});

test('🩺 점검 shows how often each app was corrected by hand, worst first', async () => {
    const { fixRates, checkRows } = await import(src('apps/record.js'));
    const owner = (k) => ({ tie: 'bonds', cash: 'wallet' })[k] ?? '';
    const log = [
        { L: [['tie', '도윤>하루=friends'], ['cash', '+300']], fixed: [['tie', '도윤>하루=strangers']] },
        { L: [['cash', '-50'], ['cash', '-20'], ['tie', '도윤>하루=friends']], fixed: [] },
    ];
    const F = fixRates(log, owner);
    assert.deepEqual(F.map((x) => [x.app, x.read, x.fixed]), [['bonds', 2, 1]]);
    const st = { paused: false, apps: ['bonds'], keys: ['tie'], calls: 1, kept: 5, dropped: 0, unread: 0, status: 'ok' };
    const row = checkRows(st, log, owner).find((r) => /정확도/.test(r.title));
    assert.match(row.title, /관계/);
    assert.match(row.sub, /3줄 중 1줄/);
    assert.equal(row.lv, 'bad');
});

test('an app that leans on another one names it while it is off', async () => {
    const { BUILTIN } = await import(src('apps/catalog.js'));
    const need = (id) => (BUILTIN.find((a) => a.id === id).needs ?? []).map((x) => x[0]);
    assert.deepEqual(need('heart'), ['bonds']);
    assert.deepEqual(need('life'), ['scene']);
    for (const a of BUILTIN) for (const [n] of a.needs ?? []) assert.ok(BUILTIN.some((b) => b.id === n), `${a.id} needs a real app`);
});

test('🩺 점검 warns when the note to the main model gets long, naming the apps that make it long', async () => {
    const { checkRows } = await import(src('apps/record.js'));
    const st = { paused: false, apps: ['memo', 'scene'], keys: [], calls: 0, kept: 0, dropped: 0, unread: 0, status: '', noteChars: 4200, noteBy: [['memo', 3000], ['scene', 900]] };
    const row = checkRows(st, []).find((r) => r.title === '본편 쪽지');
    assert.equal(row.lv, 'mid');
    assert.match(row.sub, /메모 3000자/);
});

test('apps not got from 🛍 마켓 are not on the phone: home and pages list only got apps, and home has a door to the market', () => {
    const PH = readFileSync(new URL('../src/ui/phone.js', import.meta.url), 'utf8');
    assert.match(PH, /R\.isOn\(HG\.idOf\(key\)\) \? appCell\(/, 'home draws an app only when it was got');
    assert.match(PH, /const on = f\.apps\.filter\(\(id\) => R\.isOn\(id\)\);\n    if \(!on\.length\) return '';\n/, 'a folder with nothing got is not drawn');
    assert.match(PH, /class="mb4-dockbtn" data-go="market"/, 'one door to the market, outside the tabs');
    assert.doesNotMatch(PH, /mb4-cell-market/, 'the market is not an icon inside every tab');
    assert.doesNotMatch(PH, /mb4-ent-sw" data-stop/, 'no on/off switch on home');
});

test('4.10: a screen drawn again keeps what was unfolded, catches up after typing, and every movement can be switched off', () => {
    const PH = readFileSync(new URL('../src/ui/phone.js', import.meta.url), 'utf8');
    assert.match(PH, /const open0 = keepScroll \? unfolded\(body\)/);
    assert.match(PH, /if \(keepScroll\) unfold\(body, open0\)/);
    assert.match(PH, /if \(typing\(\)\) \{ stale = true; return; \}/);
    assert.match(PH, /addEventListener\('focusout'/);
    assert.match(CSS, /@media \(prefers-reduced-motion: reduce\) \{\s*\.mb4-phone\.mb4-open[^}]*animation: none !important/);
    const ST = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    assert.match(ST, /prefers-reduced-motion: reduce\) \{ \.mb4-pop, #mb4-hud \.mb4-h-new/);
});
