// 🧭 The zone map: an out-of-character geography answer read into zones, places and ways, and drawn. Made-up town.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf, page, apiFor, src } from './harness.mjs';

const ANSWER = `Here is the map.
ZONE: Hilltop | 0 | 언덕 위 마을
- ZONE: Lower Harbor | 1 | 절벽 아래 항구
PLACE: Bell Tower Inn | Hilltop | 2,3 | food | 1F: hall, kitchen; 2F: guest rooms | 언덕 서쪽 여관
PLACE: Clinic | Hilltop | 7,2 | work | 3F: ward, office | 동쪽 진료소
PLACE: Fish Market | Lower Harbor | 4,6 | shop | - | 부두 옆 시장
LINK: Bell Tower Inn - Clinic | walk 5 min
LINK: Clinic – Fish Market | cliff lift
nonsense line`;

test('the answer is read into zones, places, floors and ways; anything else is ignored', async () => {
    const { parseGeo, geoText, matcher } = await import(src('ui/mapgeo.js'));
    const G = parseGeo(ANSWER);
    assert.deepEqual(G.zones.map((z) => [z.name, z.level]), [['Hilltop', 0], ['Lower Harbor', 1]]);
    assert.equal(G.places.length, 3);
    assert.deepEqual(G.places[0].floors, [{ lv: '1F', rooms: ['hall', 'kitchen'] }, { lv: '2F', rooms: ['guest rooms'] }]);
    assert.deepEqual(G.links.map((l) => [l.a, l.b, l.how]), [['Bell Tower Inn', 'Clinic', 'walk 5 min'], ['Clinic', 'Fish Market', 'cliff lift']]);
    assert.deepEqual(parseGeo(geoText(G)), G, 'the lines the person edits read back the same');
    const find = matcher(G);
    assert.equal(find('the Bell Tower Inn')?.name, 'Bell Tower Inn');
    assert.equal(find('Clinic')?.name, 'Clinic');
    assert.equal(find('Lighthouse'), null);
});

test('🗺 map: the geography look fills the street grid — districts, heard-of places (faint, «새로»), floors from its lines; ↩ keeps the first look', async () => {
    page();
    const t = await setup({ apps: ['scene', 'map'], chat: chatOf([{ reply: 'a' }, { user: 'b' }, { reply: 'c' }]) });
    t.record(0, [['loc', 'Hilltop > Bell Tower Inn > kitchen']]);
    t.record(2, [['loc', 'Hilltop > Clinic > 3F office']]);
    const api = await apiFor(t.E, 'map');
    let asked = '';
    api.ask = async (p) => { asked = p; return ANSWER; };
    const el = document.createElement('div'), def = t.E.reg.get('map'), tap = (sel) => el.querySelector(sel).dispatchEvent(new window.Event('click', { bubbles: true }));
    def.render(el, api);
    assert.ok(el.querySelector('.mbc-pl.here[data-v="Clinic"]'), 'where the story is, on its block');
    assert.ok(!el.querySelector('svg.mbx-map, .mbb-tile, .mbb-zone, img[src*="tiles/"]'), 'no line map, no card grid, no tile pictures');
    const before = JSON.stringify(api.store.grid.at);
    tap('[data-act="geo"]');
    await new Promise((r) => setTimeout(r, 20));
    assert.match(asked, /OOC/); assert.match(asked, /Do NOT continue the story/); assert.match(asked, /Bell Tower Inn/);
    // two districts now, each named once; the market nobody has been to is faint with a sparkle; nobody moved
    assert.deepEqual([...el.querySelectorAll('.mbc-dl')].map((x) => x.textContent).sort(), ['Hilltop', 'Lower Harbor']);
    const market = el.querySelector('.mbc-pl[data-v="Fish Market"]');
    assert.ok(market.classList.contains('new') && market.querySelector('.mbc-spark'));
    for (const [k, v] of Object.entries(JSON.parse(before))) assert.deepEqual(api.store.grid.at[k].slice(0, 2), v.slice(0, 2), `${k} kept its block`);
    assert.ok(el.querySelector('.mbc-pl svg'), 'drawn icons, not emoji');
    assert.ok(el.querySelector('.mbc-n'), 'directions are known: the N mark');
    // the clinic's inside: the floor the story is on, and what the look knows of the building (not visited: faint, locked)
    tap('.mbc-pl[data-v="Clinic"]'); tap('[data-act="inside"]');
    const rooms = [...el.querySelectorAll('.mbc-rm')];
    assert.ok(rooms.some((r) => /office/.test(r.textContent) && r.classList.contains('here')), 'the room the story is in is marked');
    assert.ok(rooms.some((r) => /ward/.test(r.textContent) && r.classList.contains('faint') && r.querySelector('.mbc-lock')));
    assert.match(el.querySelector('.mbc-fl').textContent, /3층/);
    // ＋ a place, from 고치기: it joins the district and takes a free block
    tap('[data-act="lvl"][data-v="all"]'); tap('.mbc-pl[data-v="Clinic"]');
    tap('[data-act="edit"][data-v="Clinic"]');
    el.querySelector('[data-f="newplace"]').value = 'Rope Bridge';
    tap('[data-act="add"]');
    assert.ok(el.querySelector('.mbc-pl.new[data-v="Rope Bridge"]'));
    // asked again: the first look is kept for ↩
    api.ask = async () => 'ZONE: Hilltop | 0 |\nPLACE: Clinic | Hilltop | 5,5 | work | - | x';
    tap('[data-act="geo"]');
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(api.store.geo.places.length, 1);
    tap('[data-act="geoundo"]');
    assert.equal(api.store.geo.places.length, 3);
});
