// 4.23: windows attached to where they were opened from, the page is never shifted under SillyTavern's own dialogs,
// and the map drawn again as a street grid (stable · growing · draggable) with floor plans, complexes and trips.
// Every name, place and line here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup, chatOf, page, apiFor, src } from './harness.mjs';

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const click = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const CM = async () => import(src('ui/citymap.js'));

// ── a pretend page with a chat column, the panel and the window ──
function stage({ left = 500, width = 600, W = 1600 } = {}) {
    const dom = page(), d = dom.window.document;
    d.head.insertAdjacentHTML('beforeend', '<link id="mb4-win-css">');
    d.body.insertAdjacentHTML('beforeend', '<div id="top-bar"></div><div id="sheld"><div id="chat"></div><div id="form_sheld"><textarea id="send_textarea"></textarea></div></div><div id="extensionsMenu"></div>');
    const sh = d.getElementById('sheld'), box = { left, width, W };
    Object.defineProperty(sh, 'offsetLeft', { get: () => (sh.style.marginLeft ? parseFloat(sh.style.marginLeft) : box.left), configurable: true });
    Object.defineProperty(sh, 'offsetWidth', { get: () => (sh.style.width ? parseFloat(sh.style.width) : box.width), configurable: true });
    Object.defineProperty(dom.window, 'innerWidth', { get: () => box.W, configurable: true });
    return { dom, d, box, sh };
}
async function world(settings = {}, apps = ['scene', 'wallet', 'todo', 'director', 'map']) {
    const t = await setup({ apps, chat: chatOf([{ user: '안녕' }, { reply: '골목 빵집 문이 열렸다.' }], '도윤'), user: '하나', char: '도윤' });
    const s = { meatball4: { v: 1, on: true, asked: true, apps: Object.fromEntries(apps.map((id) => [id, { on: true }])), ...settings } };
    globalThis.SillyTavern = { getContext: () => ({ extensionSettings: s, saveSettingsDebounced() {}, saveMetadataDebounced() {}, chatMetadata: { meatball4: t.md }, chat: t.chat, name1: '하나', name2: '도윤', getCurrentChatId: () => 'c1', characters: [], getRequestHeaders: () => ({}), eventSource: { on() {} }, event_types: {} }) };
    const R = { engine: t.E, isOn: (id) => t.E.reg.has(id), setApp: async () => '', externals: () => [], active: () => t.E.reg.list(), redrawFrame() {}, tailTodo: () => 0, tailCount: () => 0, kick() {}, tailRegex: () => null, syncTails: () => 0, clearTails: () => 0 };
    t.record(1, [['loc', '바닷가 마을 > 골목 빵집'], ['with', '=도윤'], ['cash', '+1200|용돈'], ['got', '우산'], ['promise', '하나>도윤=식빵 받아 가기']]);
    return { t, R, c: s.meatball4 };
}
const mods = async () => ({ win: await import(src('ui/win.js')), panel: await import(src('ui/panel.js')) });

test('window · edge panel: flush against the panel\'s inner edge (left or right); 밀기 makes room for both; Esc puts it away', async () => {
    const { d, sh } = stage({ left: 300, width: 1000 }); const { t, R, c } = await world({ panel: { layout: 'panel', open: true, mode: 'push', sec: {} } });
    const { win, panel } = await mods();
    panel.draw(t.E); await wait();
    await win.open(R, 'app:map');
    const root = d.getElementById('mb4-win');
    assert.equal(win.where(), 'panel');
    assert.ok(root.classList.contains('mb4-dock') && !root.classList.contains('mb4-left') && root.parentElement === d.body);
    assert.equal(d.body.style.getPropertyValue('--mb4-edge'), `${panel.WIDE}px`, 'it starts where the panel ends');
    assert.ok(parseFloat(sh.style.width) <= 1600 - panel.WIDE - panel.WIN_W, 'the chat moved over for the panel AND the window');
    assert.match(read('win.css'), /#mb4-win\.mb4-dock\s*\{[^}]*top:\s*0;[^}]*bottom:\s*0;[^}]*right:\s*var\(--mb4-edge/);
    c.side = 'left'; await win.open(R, 'bag');
    assert.ok(root.classList.contains('mb4-dock') && root.classList.contains('mb4-left'));
    d.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait();
    assert.ok(!win.isOpen());
    assert.ok(!sh.style.width || parseFloat(sh.style.width) > 1600 - panel.WIDE - panel.WIN_W, 'the chat got its room back');
    panel.unmount();
    assert.equal(sh.style.width, '', 'and everything is put back exactly');
});

test('window · narrow screen: inside the drawer in place of the panel; ‹ leads back to the panel', async () => {
    const { d } = stage({ left: 0, width: 420, W: 420 }); const { t, R } = await world({ panel: { layout: 'corner', sec: {} } });
    const { win, panel } = await mods();
    panel.draw(t.E); await wait();
    await win.open(R, 'app:director');
    const root = d.getElementById('mb4-win'), p = d.getElementById('mb4-panel');
    assert.equal(win.where(), 'drawer');
    assert.ok(root.parentElement === p && root.classList.contains('mb4-in-drawer') && p.classList.contains('is-open') && p.classList.contains('mb4-has-win'));
    click(root.querySelector('[data-back]')); await wait();
    assert.ok(!win.isOpen() && !p.classList.contains('mb4-has-win') && p.classList.contains('is-open'), 'back on the panel, the drawer still out');
    panel.unmount();
});

// ── SillyTavern's own dialogs ──
function rules(css) {
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const out = [];
    const walk = (s) => { let i = 0; while (i < s.length) { const o = s.indexOf('{', i); if (o < 0) break; const sel = s.slice(i, o).trim(); let dep = 1, j = o + 1; while (j < s.length && dep) { if (s[j] === '{') dep++; else if (s[j] === '}') dep--; j++; } const body = s.slice(o + 1, j - 1); if (/^@(media|supports|container|layer)/.test(sel)) walk(body); else if (!sel.startsWith('@')) out.push([sel, body]); i = j; } };
    walk(css); return out;
}
// split a selector list on top-level commas only («:is(a, b)» stays whole)
const split = (sel) => { const out = []; let dep = 0, cur = ''; for (const ch of sel) { if (ch === '(') dep++; if (ch === ')') dep--; if (ch === ',' && !dep) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
test('SillyTavern\'s dialogs are never shifted or clipped by us: no rule of ours styles the page, the chat column or a dialog', async () => {
    const SHEETS = ['style.css', 'win.css', '../meatball-moment/style.css'].map((f) => { try { return [f, read(f)]; } catch (e) { return null; } }).filter(Boolean);
    const appCss = [];
    for (const id of ['map', 'schedule', 'contacts', 'group', 'lore', 'director', 'dice', 'wallet', 'people']) { const m = (await import(src(`apps/${id}.js`))).default; if (m.css) appCss.push([`apps/${id}.js`, m.css]); }
    const BOXING = /(^|;)\s*(transform|translate|scale|rotate|filter|backdrop-filter|perspective|contain|will-change|zoom|position|left|right|inset|inset-inline|margin|margin-left|margin-right|width|max-width|overflow|overflow-x)\s*:/;
    let seen = 0;
    for (const [file, css] of [...SHEETS, ...appCss]) for (const [sel, body] of rules(css)) for (const one of split(sel)) {
        seen++;
        const subject = one.split(/\s*[>+~]\s*|\s+/).pop();
        // the element a rule styles must be one of ours (a class or id starting with mb4- / mbm- / mbx- / mbc- / mbg-, or something inside one)
        const ours = file.startsWith('apps/') ? /[.#]mb[a-z0-9]*(-|\b)/i.test(one) : /(mb4|mbm|mbx|mbc|mbg)/i.test(one);   // (each app's own screen has its own mb?- prefix)
        assert.ok(ours || /^#chat \.mes\[ch_name="Record"\]/.test(one), `${file}: «${one}» styles something that is not ours`);
        // and never the page, the chat column or a dialog themselves in a way that moves or boxes them
        if (/^(html|body|:root|#sheld|#chat|#form_sheld|dialog|\.popup|#dialogue_popup|#shadow_popup)([.:\[#]|$)/i.test(subject) && !/mb4-|mbm-/.test(subject.replace(/^(html|body)/i, ''))) assert.ok(!BOXING.test(body), `${file}: «${one}» moves or boxes the page`);
        if (/^(html|body|:root|#sheld|dialog|\.popup)\b[^ ]*$/i.test(subject)) assert.ok(!BOXING.test(body), `${file}: «${one}» {${body.trim().slice(0, 60)}}`);
    }
    assert.ok(seen > 800, 'the stylesheets were really read');
    // in code: only the chat column's own margin · width are ever set (and put back); never <body> / <html> boxes, never scrollIntoView (it can move the page itself)
    const js = ['src/ui/panel.js', 'src/ui/win.js', 'src/ui/frame.js', '../meatball4-map/map.js', 'src/ui/lovenote.js'].map(read).join('\n');
    assert.doesNotMatch(js, /document\.(body|documentElement)\.style\.(transform|filter|contain|zoom|position|left|right|margin|width|overflow)/);
    assert.doesNotMatch(read('src/ui/panel.js') + read('../meatball4-map/map.js'), /\.scrollIntoView\(/);
    // our layers stay under SillyTavern's dialogs and menus (its top bar is 3005; a dialog is on the top layer)
    for (const [, body] of rules(read('style.css') + read('win.css'))) { const z = /z-index:\s*(\d+)/.exec(body); if (z) assert.ok(+z[1] <= 4100); }
});
test('the page never stays scrolled sideways while the panel is on (a sideways scroll is what cuts a centred dialog)', async () => {
    const { d, dom } = stage(); const { t } = await world({ panel: { layout: 'panel', open: true, sec: {} } });
    const { panel } = await mods();
    panel.draw(t.E); await wait();
    d.documentElement.scrollLeft = 44; d.body.scrollLeft = 12;
    dom.window.dispatchEvent(new window.Event('scroll')); d.dispatchEvent(new window.Event('scroll')); await wait();
    assert.equal(d.documentElement.scrollLeft, 0); assert.equal(d.body.scrollLeft, 0);
    panel.unmount();
});

// ── the map ──
test('map layout: every place gets one block and keeps it for ever; new places take the nearest free block; the grid grows', async () => {
    const C = await CM();
    const P = (key, area, extra = {}) => ({ key, area, gx: null, gy: null, near: [], ...extra });
    const first = [P('집', '바닷가 마을'), P('빵집', '바닷가 마을'), P('학교', '바닷가 마을'), P('도서관', '언덕 동네')];
    const { grid } = C.assign(null, first);
    const cells = Object.values(grid.at).map(([c, r]) => `${c},${r}`);
    assert.equal(new Set(cells).size, 4, 'one block each');
    assert.deepEqual(grid.at['집'].slice(0, 3), [0, 0, 1], 'the first place is the middle of its district; numbers follow the order met');
    // no directions known: a tidy fill around the district's first block, and the second district a fixed step to the east
    for (const k of ['빵집', '학교']) assert.ok(Math.max(Math.abs(grid.at[k][0]), Math.abs(grid.at[k][1])) <= 1, `${k} right beside`);
    assert.deepEqual(grid.d['언덕 동네'], [C.GAP, 0]);
    const before = JSON.stringify(grid.at);
    // the same places again, in another order: nothing moves
    C.assign(grid, [...first].reverse());
    assert.equal(JSON.stringify(grid.at), before);
    // two more: they get blocks of their own, everyone else stays exactly where they were, the map got bigger
    const b0 = C.bounds(grid, Object.keys(grid.at));
    const { added } = C.assign(grid, [...first, P('시장', '바닷가 마을', { near: ['학교'] }), P('꽃집', '언덕 동네'), P('공원', '바닷가 마을'), P('병원', '바닷가 마을'), P('목욕탕', '바닷가 마을'), P('우체국', '바닷가 마을'), P('서점', '바닷가 마을'), P('정류장', '바닷가 마을')]);
    assert.equal(added.length, 8);
    for (const [k, v] of Object.entries(JSON.parse(before))) assert.deepEqual(grid.at[k], v, `${k} kept its block`);
    assert.equal(new Set(Object.values(grid.at).map(([c, r]) => `${c},${r}`)).size, 12);
    const b1 = C.bounds(grid, Object.keys(grid.at));
    assert.ok(b1.cols * b1.rows > b0.cols * b0.rows, 'grown outward');
    assert.equal(grid.at['꽃집'][2], 6, 'numbers only ever go up');
    // a block of one district never touches a block of another
    const areaOf = { 도서관: 'b', 꽃집: 'b' };
    for (const [k, [c, r]] of Object.entries(grid.at)) for (const [k2, [c2, r2]] of Object.entries(grid.at)) if ((areaOf[k] ?? 'a') !== (areaOf[k2] ?? 'a')) assert.ok(Math.max(Math.abs(c - c2), Math.abs(r - r2)) > 1, `${k} · ${k2}`);
});
test('map layout: known directions place districts and places (north is up, east is right); a far place leaves by the edge it lies towards', async () => {
    const C = await CM();
    const P = (key, area, gx, gy) => ({ key, area, gx, gy, near: [] });
    const { grid } = C.assign(null, [P('빵집', '아랫마을', 4, 6), P('우물', '아랫마을', 2, 6), P('방앗간', '아랫마을', 6, 6), P('사당', '윗마을', 4, 1), P('과수원', '동쪽 들', 9, 6)]);
    assert.ok(grid.at['우물'][0] < grid.at['빵집'][0] && grid.at['방앗간'][0] > grid.at['빵집'][0], 'west · east inside the district');
    assert.ok(grid.d['윗마을'][1] < grid.d['아랫마을'][1] && grid.d['윗마을'][0] === grid.d['아랫마을'][0], 'the northern district is above');
    assert.ok(grid.d['동쪽 들'][0] > grid.d['아랫마을'][0], 'the eastern one to the right');
    assert.equal(C.farSide(grid, '작은 섬', [4, 0.2]), 'e'); assert.equal(C.farSide(grid, '북쪽 마을', [0, -3]), 'n');
    assert.equal(C.farSide(grid, '작은 섬', [-9, 0]), 'e', 'once given, a side is kept');
    assert.equal(C.farSide(grid, '어딘가', null), 'w', 'no direction: the next side in turn (east · south · west · north)');
});
test('map: moved by hand — the block is saved, the other one swaps, nothing is ever moved back by the layout; 되돌리기', async () => {
    const C = await CM();
    const { grid } = C.assign(null, [{ key: '집', area: 'a' }, { key: '빵집', area: 'a' }, { key: '학교', area: 'a' }]);
    const home = grid.at['집'].slice(0, 2), bakery = grid.at['빵집'].slice(0, 2);
    const m1 = C.move(grid, '집', 5, 5);
    assert.deepEqual(grid.at['집'], [5, 5, 1, 1], 'where it was dropped, marked as placed by hand, the number kept');
    const m2 = C.move(grid, '학교', 5, 5);
    assert.deepEqual(grid.at['학교'].slice(0, 2), [5, 5]); assert.notDeepEqual(grid.at['집'].slice(0, 2), [5, 5], 'a taken block: the two swap');
    assert.equal(C.move(grid, '학교', 5, 5), null, 'dropped where it is: nothing');
    C.assign(grid, [{ key: '집', area: 'a' }, { key: '빵집', area: 'a' }, { key: '학교', area: 'a' }, { key: '시장', area: 'a' }, { key: '공원', area: 'b' }]);
    assert.deepEqual(grid.at['학교'].slice(0, 2), [5, 5], 'new places arrive; the moved one stays');
    assert.deepEqual(grid.at['빵집'].slice(0, 2), bakery);
    C.unmove(grid, m2.undo); C.unmove(grid, m1.undo);
    assert.deepEqual(grid.at['집'].slice(0, 2), home);
    assert.deepEqual(C.reorder(['로비', '주방', '창고'], '창고', '로비'), ['창고', '로비', '주방']);
    assert.deepEqual(C.ordered([{ name: '로비' }, { name: '주방' }, { name: '창고' }], ['창고']).map((r) => r.name), ['창고', '로비', '주방']);
});
test('map: floors from the room names; a complex is split into 동 › 층 › 방; the person\'s own additions, new names and removals', async () => {
    const C = await CM();
    assert.deepEqual(['2층', '3F', '지하 1층', 'B2', '옥상', '위층', '2nd floor', '창가 자리', '101동'].map((x) => C.levelOf(x)?.label ?? null), ['2층', '3층', '지하', '지하 2층', '옥상', '2층', '2층', null, null]);
    const F = C.floorsOf({ '2층 › 201호': 2, '지하 창고': 1, '옥상': 1, '주방': 3, '2층 › 계단': 1 }, [{ lv: '3F', rooms: ['원장실'] }]);
    assert.deepEqual(F.map((f) => [f.label, f.rooms.map((r) => r.name)]), [['옥상', ['옥상']], ['3층', ['원장실']], ['2층', ['201호', '계단']], ['1층', ['주방']], ['지하', ['창고']]]);
    assert.equal(F[1].rooms[0].seen, false, 'only heard of: faint');
    assert.deepEqual(F[2].rooms.map((r) => [r.type, r.facility]), [['room', false], ['stairs', true]]);
    assert.deepEqual([F[3].rooms[0].type, F[4].rooms[0].type, F[0].rooms[0].type], ['kitchen', 'store', 'out']);
    assert.deepEqual(C.floorsOf({ '창가 자리': 1, '계산대': 2 }).map((f) => f.label), [''], 'no floor named anywhere: one floor without a label');
    assert.deepEqual(C.whereIn(F, '2층 › 201호'), { k: 2, name: '201호' });
    // 단지 › 동 › 층 › 방
    assert.deepEqual(['A동 3층 연구실', 'B동 › 지하 창고', '별관 2층', '운동장', '창가 자리', '101동 5층'].map((x) => C.buildingOf(x)), [{ b: 'A동', rest: '3층 연구실' }, { b: 'B동', rest: '지하 창고' }, { b: '별관', rest: '2층' }, { b: '', rest: '운동장' }, { b: '', rest: '창가 자리' }, { b: '101동', rest: '5층' }]);
    const rooms = { 'A동 3층 연구실': 2, 'A동 1층 로비': 1, 'B동 지하 창고': 1, '별관 2층 자료실': 1, '정문': 1 };
    const T = C.treeOf(rooms);
    assert.ok(T.campus);
    assert.deepEqual(T.buildings.map((b) => [b.name, b.floors.map((f) => f.label)]), [['A동', ['3층', '1층']], ['B동', ['지하']], ['별관', ['2층']]]);
    assert.deepEqual(T.yard[0].rooms.map((r) => r.name), ['정문'], 'what belongs to no building is the yard');
    assert.deepEqual(C.whereInTree(T, 'A동 3층 연구실'), { b: 'A동', k: 3, name: '연구실' });
    assert.equal(C.treeOf({ '창가 자리': 1 }).campus, false);
    const T2 = C.treeOf(rooms, [], { add: ['B동 2층 휴게실'], del: ['정문'], ren: { 'A동 1층 로비': 'A동 1층 안내 데스크' } });
    assert.deepEqual(T2.buildings.find((b) => b.name === 'B동').floors.map((f) => f.label), ['2층', '지하']);
    assert.equal(T2.yard.length, 0);
    assert.ok(T2.buildings[0].floors[1].rooms.some((r) => r.name === '안내 데스크'));
});
test('map: how a way is travelled — the vehicle icon and the time; options from the blocks between; the lines a trip writes', async () => {
    const C = await CM();
    assert.deepEqual([['걸어서 5분', 'footprints', '5분'], ['버스 20분', 'bus', '20분'], ['배로 1시간 30분', 'ship', '1시간 30분'], ['by train, 2h', 'train-front', '2시간'], ['택시', 'car', ''], ['', 'footprints', '']].map(([how]) => { const t = C.transportOf(how); return [how, t.icon, t.time]; }),
        [['걸어서 5분', 'footprints', '5분'], ['버스 20분', 'bus', '20분'], ['배로 1시간 30분', 'ship', '1시간 30분'], ['by train, 2h', 'train-front', '2시간'], ['택시', 'car', ''], ['', 'footprints', '']]);
    const { has } = await import(src('ui/lico.js'));
    for (const [icon] of C.TRANSPORT) assert.ok(has(icon), `${icon} is drawn`);
    for (const m of Object.values(C.MODES)) assert.ok(has(m[0]), `${m[0]} is drawn`);
    assert.deepEqual(C.travel({ steps: 3 }).map((o) => o.text), ['걸어서 12분', '자전거 5분']);
    const far = C.travel({ steps: 8 });
    assert.deepEqual(far.map((o) => o.mode), ['walk', 'bike', 'bus', 'subway']);
    assert.equal(far.find((o) => o.mode === 'bus').text, '버스 8분 (+대기 5분)'); assert.equal(far.find((o) => o.mode === 'bus').total, 13);
    assert.equal(C.travel({ steps: 8, how: '버스 20분' })[0].text, '버스 20분', 'what is known of the way comes first');
    assert.deepEqual(C.travel({ steps: 8, how: '버스 20분', mine: { mode: 'car', mins: 9 } })[0], { mode: 'car', icon: 'car', label: '택시 · 차', mins: 9, wait: 0, total: 9, text: '택시 · 차 9분', src: 'mine' });
    assert.deepEqual(C.travel({ how: '배로 40분' }).map((o) => o.text), ['배 40분'], 'off the grid: only what is known');
    assert.deepEqual(C.tripLines('도서관', '언덕 동네', 13), [['time', '+13m'], ['loc', '언덕 동네 > 도서관']]);
    assert.match(C.tripNote('도서관', far[2], '하나'), /^하나 travelled to 도서관 \(by bus, about 13 minutes passed\)\. Begin this reply with 하나 arriving at 도서관/);
    assert.doesNotMatch(C.tripNote('도서관', far[2]), /[가-힣]{2,}(?<!도서관)\s/, 'the direction itself is English');
});
test('map: terrain from what the names say — the sea on the side its places lie, a river along a street, green · hill · plaza blocks', async () => {
    const C = await CM();
    assert.deepEqual(['항구', '바닷가', '냇가 다리', '호수', '숲', '언덕 공원', '뒷산', '광장', '골목 빵집'].map(C.terrainKind), ['coast', 'coast', 'river', 'water', 'forest', 'park', 'hill', 'plaza', '']);
    const grid = { v: 1, n: 5, d: {}, at: { 집: [0, 0, 1], 빵집: [1, 0, 2], 항구: [3, 0, 3], '냇가 다리': [1, 1, 4], '언덕 공원': [0, 2, 5] } };
    const B = C.bounds(grid, Object.keys(grid.at));
    const T = C.terrain(Object.keys(grid.at).map((k) => ({ key: k, name: k })), grid, B);
    assert.equal(T.coast, 'e', 'the port is on the east edge: the coast is there');
    assert.deepEqual(T.river, { axis: 'row', at: 2 }, 'the river runs along the street past the bridge');
    assert.deepEqual(T.cells, { 항구: 'coast', '냇가 다리': 'river', '언덕 공원': 'park' });
    assert.deepEqual(C.terrain([{ key: '집', name: '집' }], grid, B), { coast: '', river: null, cells: {} }, 'nothing said: plain blocks');
    assert.equal(C.terrain([{ key: '집', name: '집' }], grid, B, ['w']).coast, 'w', 'a far place reached by boat: the sea is on the side it leaves by');
});

const CITY = [['바닷가 마을 > 우리 집 > 2층 › 내 방', ''], ['바닷가 마을 > 골목 빵집', '도윤'], ['바닷가 마을 > 학교', '보람'], ['바닷가 마을 > 항구', ''], ['언덕 동네 > 도서관', '미루'], ['바닷가 마을 > 골목 빵집 > 1층 › 창가 자리', '도윤']];
async function city(walk = CITY, apps = ['scene', 'people', 'map', 'director', 'todo']) {
    page();
    const chat = chatOf(walk.flatMap((_, n) => [{ user: `${n}` }, { reply: `r${n}` }]), '도윤');
    const t = await setup({ apps, chat, user: '하나', char: '도윤' });
    walk.forEach(([loc, who], n) => t.record(n * 2 + 1, [['loc', loc], ['with', `=${who}`], ...(n === 0 ? [['time', 'morning']] : [])]));
    let calls = 0; const c0 = t.E.host.classify, a0 = t.E.host.ask;
    t.E.host.classify = async (...a) => { calls++; return c0(...a); }; t.E.host.ask = async (...a) => { calls++; return a0(...a); };
    const api = await apiFor(t.E, 'map'), said = [];
    api.say = (x) => { said.push(x); return true; }; api.ask = async () => { calls++; return ''; };
    const el = document.createElement('div'); document.body.append(el);
    const def = t.E.reg.get('map');
    const draw = () => def.render(el, api);
    draw();
    return { t, api, el, def, draw, said, calls: () => calls, tap: (sel) => { const b = el.querySelector(sel); assert.ok(b, `no ${sel}`); click(b); } };
}
test('map window: 「전체」 — a street grid of badges with numbers, a legend, faces, my star; names when the blocks are big enough; no model call', async () => {
    const { el, api, calls, tap } = await city();
    const seg = [...el.querySelectorAll('.mbc-seg button')];
    assert.deepEqual(seg.map((b) => b.textContent.trim()), ['전체', '골목 빵집 안']); assert.ok(seg[0].classList.contains('on'));
    const pl = [...el.querySelectorAll('.mbc-pl')];
    assert.deepEqual(pl.map((b) => b.dataset.v).sort(), ['골목 빵집', '도서관', '우리 집', '학교', '항구'].sort());
    assert.deepEqual(pl.map((b) => +b.dataset.no).sort(), [1, 2, 3, 4, 5]);
    for (const b of pl) assert.ok(b.querySelector('.mbc-badge svg'), 'a line icon on every badge');
    const here = el.querySelector('.mbc-pl.here');
    assert.equal(here.dataset.v, '골목 빵집'); assert.ok(here.querySelector('.mbc-star') && here.querySelector('.mbc-face.me'));
    assert.equal(here.querySelectorAll('.mbc-face').length, 2, 'me and who is with me');
    assert.ok(el.querySelector('.mbc-pl[data-v="도서관"] .mbc-face.was'), 'someone last seen elsewhere is there, dimmed');
    // 4.24 empty rows and columns are drawn as roads, so the blocks are big enough for every name under its badge
    if (el.querySelector('.mbc-grid.big')) assert.deepEqual([...el.querySelectorAll('.mbc-lb')].map((x) => x.textContent).sort(), ['골목 빵집', '도서관', '우리 집', '학교', '항구'].sort(), 'big blocks: every name');
    else assert.deepEqual([...el.querySelectorAll('.mbc-lb')].map((x) => x.textContent).sort(), ['골목 빵집', '도서관', '학교'], 'small blocks: names only for here and where people are');
    assert.match([...el.querySelectorAll('.mbc-legend .mbc-lg')].map((b) => b.textContent.trim()).join('|'), /^1우리 집\|2골목 빵집.*\|3학교.*\|4항구\|5도서관/);
    assert.deepEqual([...el.querySelectorAll('.mbc-dl')].map((x) => x.textContent).sort(), ['바닷가 마을', '언덕 동네']);
    assert.equal(el.querySelector('.mbc-coast')?.dataset.terrain, 'coast', 'a port: the sea is drawn');
    assert.ok(api.store.grid.at['골목 빵집'], 'the blocks are saved with the chat');
    // a tap: one small strip
    tap('.mbc-pl[data-v="도서관"]');
    const strip = el.querySelector('.mbc-detail');
    assert.match(strip.querySelector('h5').textContent, /도서관/); assert.match(strip.textContent, /미루/); assert.match(strip.textContent, /오늘 다녀왔어요/);
    assert.ok(strip.querySelectorAll('.mbc-opt').length >= 1, 'ways to get there');
    assert.equal(calls(), 0, 'drawing and tapping around never calls a model');
    assert.ok(!/tiles\/|tile_/.test(el.innerHTML) && !el.querySelector('img'), 'no tile pictures');
});
test('map window: places are icons from the Korean word list (the big set arrives once, the waiting badges are filled in)', async () => {
    const { el } = await city();
    const big = await import(src('ui/bigico.js'));
    await big.load(); big.hydrate(el);
    const ico = (v) => el.querySelector(`.mbc-pl[data-v="${v}"] .mbc-badge svg`).dataset.ico;
    assert.deepEqual(['골목 빵집', '학교', '항구', '도서관', '우리 집'].map(ico), ['croissant', 'school', 'anchor', 'library', 'house']);
});
test('map window: the map grows with the story — two new places appear, everyone else stays on the same block', async () => {
    const A = await city(CITY.slice(0, 4));
    const before = JSON.parse(JSON.stringify(A.api.store.grid.at));
    const posOf = (el) => Object.fromEntries([...el.querySelectorAll('.mbc-pl')].map((b) => [b.dataset.v, `${b.dataset.c},${b.dataset.r}`]));
    const p0 = posOf(A.el);
    // the story goes on: two more replies, two more places
    A.t.chat.push({ is_user: true, name: '하나', mes: 'x' }, { is_user: false, name: '도윤', mes: 'y1' }, { is_user: true, name: '하나', mes: 'x' }, { is_user: false, name: '도윤', mes: 'y2' });
    A.t.record(A.t.chat.length - 3, [['loc', '바닷가 마을 > 시장']]); A.t.record(A.t.chat.length - 1, [['loc', '바닷가 마을 > 작은 병원']]);
    A.draw();
    const p1 = posOf(A.el);
    assert.equal(Object.keys(p1).length, Object.keys(p0).length + 2);
    for (const [k, v] of Object.entries(p0)) assert.equal(p1[k], v, `${k} did not move`);
    for (const [k, v] of Object.entries(before)) assert.deepEqual(A.api.store.grid.at[k], v);
    assert.deepEqual([A.api.store.grid.at['시장'][2], A.api.store.grid.at['작은 병원'][2]], [5, 6]);
    // heard of, never visited (put in by hand): faint, with the «새로» sparkle — until it is visited
    A.api.store.extra = ['등대']; A.draw();
    const lh = A.el.querySelector('.mbc-pl[data-v="등대"]');
    assert.ok(lh.classList.contains('new') && lh.querySelector('.mbc-spark'));
});
test('map window: 「배치 고치기」 — a badge is dropped on another block, saved, kept through redraws and new places; 되돌리기', async () => {
    const A = await city();
    assert.equal(A.el.querySelector('.mbc-arr'), null, 'off: a tap never moves anything');
    A.tap('[data-act="arr"]');
    assert.ok(A.el.querySelector('.mbc-wrap.mbc-arr [data-drag]'));
    const ui = A.def._t.ui, b = A.el.querySelector('.mbc-pl[data-v="학교"]'), free = A.el.querySelector('i.mbc-b');
    const to = [Number(free.dataset.c), Number(free.dataset.r)];
    assert.equal(ui.drop(b, free), true);
    assert.deepEqual(A.api.store.grid.at['학교'].slice(0, 2), to);
    assert.equal(A.el.querySelector('.mbc-pl[data-v="학교"]').dataset.c, String(to[0]), 'drawn where it was dropped');
    A.t.chat.push({ is_user: true, name: '하나', mes: 'x' }, { is_user: false, name: '도윤', mes: 'y' });
    A.t.record(A.t.chat.length - 1, [['loc', '바닷가 마을 > 시장']]); A.draw();
    assert.deepEqual(A.api.store.grid.at['학교'].slice(0, 2), to, 'a new place arrived; the moved one stayed');
    A.tap('[data-act="undo"]');
    assert.notDeepEqual(A.api.store.grid.at['학교'].slice(0, 2), to, 'the last move is taken back');
    assert.equal(A.el.querySelector('[data-act="undo"]'), null);
});
test('map window: 「<여기> 안」 — a breadcrumb, floors side by side, my star, faces in my room; a room · a crumb · the toggle lead around', async () => {
    const A = await city([['바닷가 마을 > 골목 빵집 > 1층 › 계산대', ''], ['바닷가 마을 > 골목 빵집 > 2층 › 다락방', ''], ['바닷가 마을 > 우리 집', ''], ['바닷가 마을 > 골목 빵집 > 1층 › 창가 자리', '도윤']]);
    A.tap('[data-act="lvl"][data-v="in"]');
    assert.equal(A.el.querySelector('.mbc').dataset.level, 'in');
    assert.deepEqual([...A.el.querySelectorAll('.mbc-crumbs > button, .mbc-crumbs > b')].map((x) => x.textContent.trim()), ['바닷가 마을', '골목 빵집', '1층 › 창가 자리']);
    assert.deepEqual([...A.el.querySelectorAll('.mbc-fl')].map((f) => [f.querySelector('h6').textContent, [...f.querySelectorAll('.mbc-rm')].map((r) => r.textContent.replace(/[^가-힣 ]/g, '').trim())]), [['2층', ['다락방']], ['1층', ['계산대', '창가 자리']]]);
    assert.equal(A.el.querySelector('.mbc-plan').dataset.floors, '2', 'two floors: side by side, no tabs'); assert.equal(A.el.querySelector('.mbc-ftabs'), null);
    const mine = A.el.querySelector('.mbc-rm.here');
    assert.match(mine.textContent, /창가 자리/); assert.ok(mine.querySelector('.mbc-star')); assert.equal(mine.querySelectorAll('.mbc-face').length, 2);
    assert.ok(A.el.querySelector('.mbc-fl.cur'), 'the floor I am on');
    assert.match(A.el.querySelector('.mbc-reach').textContent, /우리 집/, '여기서 갈 수 있는 곳');
    assert.ok(A.el.querySelector('.mbc-reach .mbc-trip'), 'with the time it takes');
    // a room -> the crumb names it; the district crumb -> back to the whole map
    A.tap('.mbc-rm[data-v="2층 › 다락방"]');
    assert.match(A.el.querySelector('.mbc-crumbs .cur').textContent, /다락방/);
    A.tap('.mbc-crumbs [data-act="lvl"]');
    assert.equal(A.el.querySelector('.mbc').dataset.level, 'all');
    // the person's own level: «2층 휴게실» joins the plan; the picked room can be renamed or removed
    A.tap('[data-act="lvl"][data-v="in"]');
    A.el.querySelector('[data-f="newroom"]').value = '2층 휴게실'; A.tap('[data-act="addroom"]');
    assert.ok([...A.el.querySelectorAll('.mbc-fl[data-k="2"] .mbc-rm')].some((r) => /휴게실/.test(r.textContent)));
    A.tap('.mbc-rm[data-v="2층 휴게실"]'); A.el.querySelector('[data-f="renroom"]').value = '2층 쉼터'; A.tap('[data-act="renroom"]');
    assert.ok([...A.el.querySelectorAll('.mbc-rm')].some((r) => /쉼터/.test(r.textContent)) && ![...A.el.querySelectorAll('.mbc-rm')].some((r) => /휴게실/.test(r.textContent)));
    A.tap('.mbc-rm[data-v="2층 쉼터"]'); A.tap('[data-act="delroom"]');
    assert.ok(![...A.el.querySelectorAll('.mbc-rm')].some((r) => /쉼터/.test(r.textContent)));
    assert.equal(A.calls(), 0);
});
test('map window: a complex — its buildings as blocks, a building -> floor tabs -> rooms; the crumb grows 지역 › 단지 › 동 › 방', async () => {
    const A = await city([['항구 > 해안 연구소 > 정문', ''], ['항구 > 해안 연구소 > A동 1층 로비', ''], ['항구 > 해안 연구소 > A동 3층 회의실', ''], ['항구 > 해안 연구소 > A동 지하 창고', ''], ['항구 > 해안 연구소 > B동 1층 식당', ''], ['항구 > 해안 연구소 > 별관 1층 자료실', ''], ['항구 > 해안 연구소 > A동 2층 실험실 201', '보람']]);
    A.tap('[data-act="lvl"][data-v="in"]');
    const bd = [...A.el.querySelectorAll('.mbc-bd')];
    assert.deepEqual(bd.map((b) => b.dataset.v), ['A동', 'B동', '별관']);
    assert.equal(A.el.querySelector('.mbc-campus').dataset.buildings, '3');
    assert.ok(bd[0].classList.contains('here') && bd[0].querySelector('.mbc-star'), 'the building I am in');
    assert.match(bd[0].textContent, /4개 층/);
    assert.match(A.el.textContent, /마당 · 바깥/); assert.ok([...A.el.querySelectorAll('.mbc-rm')].some((r) => /정문/.test(r.textContent)), 'the gate belongs to no building');
    A.tap('.mbc-bd[data-v="A동"]');
    assert.deepEqual([...A.el.querySelectorAll('.mbc-ftabs button')].map((b) => b.textContent), ['3층', '2층', '1층', '지하'], 'four floors: tabs');
    assert.equal(A.el.querySelector('.mbc-ftabs button.on').textContent, '2층', 'opened on the floor I am on');
    assert.match(A.el.querySelector('.mbc-rm.here').textContent, /실험실 201/);
    assert.deepEqual([...A.el.querySelectorAll('.mbc-crumbs > button, .mbc-crumbs > b')].map((x) => x.textContent.trim()), ['항구', '해안 연구소', 'A동', '2층 실험실 201']);
    A.tap('.mbc-ftabs button[data-v="-1"]');
    assert.deepEqual([...A.el.querySelectorAll('.mbc-rm')].map((r) => r.textContent.replace(/[^가-힣 ]/g, '').trim()), ['창고']);
    A.tap('.mbc-crumbs [data-act="bld"][data-v=""]');
    assert.equal(A.el.querySelectorAll('.mbc-bd').length, 3, 'the complex crumb leads back to the buildings');
    // buildings can be dragged too, and stay
    A.tap('[data-act="arr"]');
    const sub = A.api.store.sub['해안 연구소'], b = A.el.querySelector('.mbc-bd[data-v="별관"]'), other = A.el.querySelector('.mbc-bd[data-v="A동"]');
    const [ac, ar] = sub.at['a동'];
    assert.equal(A.def._t.ui.drop(b, other), true);
    assert.deepEqual(sub.at['별관'].slice(0, 2), [ac, ar], 'dropped on a building: the two swap');
});
test('map window: 「여기로 가기」 — the story\'s clock moves on by the trip, the move is written down, the next reply is told once to start with the arrival; no model call', async () => {
    const A = await city();
    const day0 = A.t.state('scene').day, hrs0 = A.t.state('map').hrs ?? 0;
    A.tap('.mbc-pl[data-v="도서관"]');
    const opts = [...A.el.querySelectorAll('.mbc-go .mbc-opt')];
    assert.ok(opts.length >= 2 && /걸어서 \d+분/.test(opts[0].textContent), 'walking first, with its time');
    const pick = opts.find((o) => /버스|자전거/.test(o.textContent)) ?? opts[0], mins = Number(/(\d+)분/.exec(pick.textContent)[1]) + Number(/대기 (\d+)분/.exec(pick.textContent)?.[1] ?? 0);
    click(pick);
    const S = A.t.state('map');
    assert.equal(S.P[S.cur].name, '도서관', 'the move is recorded');
    assert.equal(A.t.state('scene').loc.includes('도서관'), true);
    assert.ok(Math.abs(((S.hrs ?? 0) - hrs0 + (S.day - day0) * 24) * 60 - mins) < 0.6, `the clock moved on by ${mins} minutes`);
    const once = A.t.md.apps.director.once;
    assert.match(once, /travelled to 도서관/); assert.match(once, /Begin this reply with 하나 arriving at 도서관/);
    assert.deepEqual(A.said, [], '지시 is on: nothing is typed into the input box');
    assert.equal(A.el.querySelector('.mbc-pl.here').dataset.v, '도서관', 'the map follows at once');
    assert.equal(A.calls(), 0, 'no model call');
    // the person's own time for a way: it is offered first
    A.tap('.mbc-pl[data-v="학교"]'); A.tap('[data-act="edit"][data-v="학교"]');
    A.el.querySelector('[data-f="tripmode"]').value = 'subway'; A.el.querySelector('[data-f="tripmins"]').value = '7'; A.tap('[data-act="tripset"]');
    assert.equal(A.el.querySelector('.mbc-go .mbc-opt').textContent.trim(), '지하철 7분');
    // 지시 is off: the old way — a line in the input box
    const B = await city(CITY, ['scene', 'people', 'map']);
    B.tap('.mbc-pl[data-v="도서관"]'); click(B.el.querySelector('.mbc-go .mbc-opt'));
    assert.equal(B.said.length, 1); assert.match(B.said[0], /도서관/);
});
test('map window: far places leave the grid at an edge on a dashed way with the vehicle and the time', async () => {
    const A = await city();
    const { parseGeo } = await import(src('ui/mapgeo.js'));
    A.api.store.geo = parseGeo('ZONE: 바닷가 마을 | 1 |\nZONE: 먼 바다 | 2 | 바다 건너 멀리\nPLACE: 항구 | 바닷가 마을 | 7,5 | street | - |\nPLACE: 골목 빵집 | 바닷가 마을 | 4,5 | food | - |\nPLACE: 작은 섬 | 먼 바다 | 9,5 | street | - |\nLINK: 항구 - 작은 섬 | 배로 40분');
    A.draw();
    assert.equal(A.el.querySelector('.mbc-pl[data-v="작은 섬"]'), null, 'no block for it');
    const chip = A.el.querySelector('.mbc-far[data-v="작은 섬"]');
    assert.ok(chip && chip.closest('.mbc-edge-e'), 'east of everything: it leaves by the east edge');
    assert.match(chip.textContent, /작은 섬/); assert.match(chip.textContent, /40분/);
    assert.ok(A.el.querySelector('.mbc-n'));
    assert.ok(A.el.querySelector('.mbc-pl[data-v="항구"]'), 'the port itself stays on the grid');
    assert.equal(A.calls(), 0);
});
test('panel: a tap on the place in 시간·장소 opens the map inside where the story is', async () => {
    const { d } = stage(); const { t, R } = await world({ panel: { layout: 'panel', open: true, sec: {} } });
    t.record(1, [['loc', '바닷가 마을 > 골목 빵집 > 창가 자리'], ['with', '=도윤']]);
    const { win, panel } = await mods();
    d.addEventListener('mb4:open', (e) => win.open(R, e.detail.view));
    panel.draw(t.E); await wait();
    const spot = d.querySelector('#mb4-panel [data-sec="scene"] [data-view="app:map"]');
    assert.equal(spot.dataset.map, 'in');
    click(spot); await wait(60);
    const root = d.getElementById('mb4-win');
    assert.ok(win.isOpen() && root.querySelector('.mbc[data-level="in"]'), 'drilled in');
    assert.match(root.querySelector('.mbc-crumbs').textContent, /골목 빵집/);
    assert.match(root.querySelector('.mbc-rm.here').textContent, /창가 자리/);
    win.close(); panel.unmount();
});
test('4.23: versions, and the map\'s old pictures are not used any more', () => {
    assert.ok(['4.23.0', '4.24.0', '4.25.0', '4.26.0', '4.26.1', '4.26.2', '4.26.3', '4.26.4', '4.27.0', '4.27.1', '4.27.2', '4.27.3', '4.27.4', '4.28.0'].includes(JSON.parse(read('manifest.json')).version));
    assert.match(read('src/st/host.js'), /VERSION = '4\.2[3-9]\.\d+'/);
    const map = read('../meatball4-map/map.js');
    assert.doesNotMatch(map, /board\.js|elev\.js|img\/tiles|tile_/);
    assert.match(read('README.md'), /4\.23/);
});
test('the window\'s stylesheet does not restyle the panel: a class both use is scoped to the window there', () => {
    const bare = (css) => new Set(rules(css).flatMap(([sel]) => split(sel)).map((one) => /^\.(mb4-[a-z0-9-]+)(?::[a-z-]+)?$/.exec(one)?.[1]).filter(Boolean));
    const panel = bare(read('style.css')), w = bare(read('win.css'));
    assert.deepEqual([...w].filter((k) => panel.has(k)), [], 'e.g. «.mb4-sec» (a panel section) once got the window\'s 22px heading margin as soon as a window had been opened');
});
