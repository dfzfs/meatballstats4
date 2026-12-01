// 🗺 The street-grid map (4.23): the pure parts. No page, no model call, nothing drawn here.
//   • a STABLE, GROWING layout — every place gets one block of a street grid and keeps it for ever (the coordinates are
//     stored with the chat); a new place takes the nearest free block to where it belongs (its district, the direction
//     the geography look gave, a place it is joined to) and the grid grows outward. Nothing already placed ever moves.
//   • floors of a building from the room names («2층 › 201호», «지하 창고», «옥상», "3F: ward") — the floor plan
//   • how a way is travelled («버스 20분», "by ferry, 1h") — the icon and the time on a route
// The drawing (flat blocks today) is src/apps/map.js; it reads only what these functions return, so another style
// (an isometric one, say) can be drawn from the same data later.
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

// ── how a way is travelled ──
export const TRANSPORT = [
    ['ship', '배', /\b(?:ship|boat|ferry|sail(?:ing)?)\b|배(?!달)|여객선|유람선|페리|나룻배|뱃길|선박/i],
    ['plane', '비행기', /\b(?:plane|flight|fly|flies|flew|air(?:port|plane|ship)?)\b|비행|항공/i],   // (word ends: «stairs» is no flight)
    ['train-front', '기차', /\b(?:trains?|rail(?:way)?|subway|metro|tram)\b|기차|열차|전철|지하철|전차|철도/i],
    ['bus', '버스', /\b(?:bus|coach)\b|버스/i],   // («business» is no bus)
    ['car', '차', /\b(?:car|taxi|drive|cab|carriage|wagon)\b|차로|차 타|자동차|택시|마차|수레|운전/i],
    ['footprints', '걸어서', /walk|foot|step|stairs|걸어|걷|도보|계단|골목/i],
];
const FAR_ICONS = new Set(['ship', 'plane', 'train-front']);
// "버스 20분" · "by ferry, about 1h" · "걸어서 5분" -> { icon, label, mins (null = not said), time ('20분' · '1시간 30분' · '') }
export function transportOf(how) {
    const t = String(how ?? '').trim();
    const hit = TRANSPORT.find(([, , re]) => re.test(t));
    const h = /(\d+(?:\.\d+)?)\s*(?:시간|hours?|hrs?|h\b)/i.exec(t), m = /(\d+)\s*(?:분|minutes?|mins?|m\b)/i.exec(t), half = /반나절|half a day/i.test(t), day = /(\d+)\s*(?:일|days?)|하루/i.exec(t);
    let mins = null;
    if (h || m) mins = Math.round((h ? parseFloat(h[1]) * 60 : 0) + (m ? +m[1] : 0));
    else if (day) mins = (Number(day[1]) || 1) * 1440; else if (half) mins = 360;
    const time = mins == null ? '' : mins >= 1440 ? `${Math.round(mins / 1440)}일` : mins >= 60 ? `${Math.floor(mins / 60)}시간${mins % 60 ? ` ${mins % 60}분` : ''}` : `${mins}분`;
    return { icon: hit?.[0] ?? 'footprints', label: hit?.[1] ?? (t ? '' : '걸어서'), mins, time, far: !!hit && FAR_ICONS.has(hit[0]) };
}
// a place that is water or green by its name (the block is tinted so)
export const terrainOf = (name) => { const t = String(name ?? ''); return /바다|해변|바닷가|해안|강(?:가|변)?$|강 |호수|연못|개울|냇가|항구|부두|선착장|포구|sea|beach|river|lake|pond|harbou?r|port|dock|pier/i.test(t) ? 'water' : /공원|정원|숲|뜰|마당|식물원|들판|초원|농장|밭|park|garden|forest|woods|field|meadow|farm/i.test(t) ? 'park' : ''; };

// ── the layout ──
// grid (stored with the chat): { v: 1, n: how many blocks were ever given, at: { placeKey: [col, row, number] },
//   d: { districtKey: [col, row] (its anchor block) }, far: { key: 'n' | 'e' | 's' | 'w' } }
export const newGrid = () => ({ v: 1, n: 0, at: {}, d: {}, far: {} });
export const GAP = 3;                    // blocks between two district anchors
const cellKey = (c, r) => `${c},${r}`;
const RING = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];   // where the next district goes when no direction is known: east, south, west, north, then the corners
// every block within `rad` of (c, r), nearest first; ties: nearer the anchor, then the upper row, then the left column (always the same order)
function ringCells(c, r, rad, ax = c, ay = r) {
    const out = [];
    for (let y = r - rad; y <= r + rad; y++) for (let x = c - rad; x <= c + rad; x++) out.push([x, y, Math.max(Math.abs(x - c), Math.abs(y - r)) * 100 + (Math.abs(x - c) + Math.abs(y - r)) * 10 + Math.max(Math.abs(x - ax), Math.abs(y - ay))]);
    return out.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
}
const sign3 = (v) => (v > 0.35 ? 1 : v < -0.35 ? -1 : 0);
// places: [{ key, area, gx, gy (0–9 west→east · north→south from the geography look, or null), near: [keys], far: bool }]
// in the order they were first met. Returns the same grid object with the new places added; -> { grid, added: [keys] }.
export function assign(grid, places) {
    const G = grid && grid.v === 1 && grid.at && grid.d ? grid : newGrid();
    G.far ??= {}; G.n ??= Object.keys(G.at).length;
    const taken = new Map(Object.entries(G.at).map(([k, [c, r]]) => [cellKey(c, r), k]));
    const areaOf = new Map(places.map((p) => [p.key, norm(p.area)]));
    const ownerAt = (c, r) => { const k = taken.get(cellKey(c, r)); return k == null ? null : areaOf.get(k) ?? null; };
    // the middle of a district on the geography look's 0–9 square (null when nothing of it has a spot)
    const mid = (d) => { const L = places.filter((p) => norm(p.area) === d && p.gx != null && p.gy != null); return L.length ? [L.reduce((a, p) => a + p.gx, 0) / L.length, L.reduce((a, p) => a + p.gy, 0) / L.length] : null; };
    const added = [];
    const anchorOf = (d) => {
        if (G.d[d]) return G.d[d];
        const have = Object.keys(G.d);
        if (!have.length) return (G.d[d] = [0, 0]);
        // a known direction from a district that is already on the map: that way, GAP blocks on (further when taken)
        const m = mid(d), ref = m ? have.map((k) => [k, mid(k)]).filter(([, x]) => x).sort((a, b) => Math.hypot(a[1][0] - m[0], a[1][1] - m[1]) - Math.hypot(b[1][0] - m[0], b[1][1] - m[1]))[0] : null;
        const free = (c, r) => !have.some((k) => Math.max(Math.abs(G.d[k][0] - c), Math.abs(G.d[k][1] - r)) < GAP);
        if (ref) {
            const dx = sign3(m[0] - ref[1][0]), dy = sign3(m[1] - ref[1][1]), [rc, rr] = G.d[ref[0]];
            if (dx || dy) for (let step = 1; step < 12; step++) { const c = rc + dx * GAP * step, r = rr + dy * GAP * step; if (free(c, r)) return (G.d[d] = [c, r]); }
        }
        // no direction: a tidy ring around the first district — east, south, west, north, the corners, then one ring further out
        const [oc, or] = G.d[have[0]];
        for (let ring = 1; ring < 8; ring++) for (const [dx, dy] of RING) { const c = oc + dx * GAP * ring, r = or + dy * GAP * ring; if (free(c, r)) return (G.d[d] = [c, r]); }
        return (G.d[d] = [oc + GAP * 8, or]);
    };
    for (const p of places) {
        if (!p?.key || G.at[p.key]) continue;
        if (p.far) continue;                                   // a far place leaves the grid at its edge (no block)
        const d = norm(p.area), [ac, ar] = anchorOf(d);
        // where it would like to be: its spot on the geography look (relative to its district's middle), else beside a
        // place it is joined to that already has a block, else the district's anchor
        let want = [ac, ar];
        const m = mid(d);
        if (p.gx != null && p.gy != null && m) want = [ac + Math.max(-2, Math.min(2, Math.round((p.gx - m[0]) / 1.5))), ar + Math.max(-2, Math.min(2, Math.round((p.gy - m[1]) / 1.5)))];
        else { const nb = (p.near ?? []).map((k) => G.at[k] && areaOf.get(k) === d ? G.at[k] : null).find(Boolean); if (nb) want = [nb[0], nb[1]]; }
        let spot = null;
        for (let rad = 0; rad < 14 && !spot; rad++) {
            // first a block that does not touch another district's blocks; when the ring is full of those, any free one
            const ring = ringCells(want[0], want[1], rad, ac, ar).filter(([c, r]) => !taken.has(cellKey(c, r)));
            spot = ring.find(([c, r]) => ![[0, 0], ...RING].some(([dx, dy]) => { const o = ownerAt(c + dx, r + dy); return o != null && o !== d; })) ?? (rad >= 3 ? ring[0] : null);
        }
        spot ??= [want[0] + 14, want[1]];
        G.n += 1;
        G.at[p.key] = [spot[0], spot[1], G.n];
        taken.set(cellKey(spot[0], spot[1]), p.key);
        added.push(p.key);
    }
    return { grid: G, added };
}
// which edge a far place leaves by: the direction the geography look gave, else east · south · west · north in turn (kept once given)
export function farSide(grid, key, vec = null) {
    const G = grid; G.far ??= {};
    if (G.far[key]) return G.far[key];
    let side = '';
    if (vec && (Math.abs(vec[0]) > 0.35 || Math.abs(vec[1]) > 0.35)) side = Math.abs(vec[0]) >= Math.abs(vec[1]) ? (vec[0] > 0 ? 'e' : 'w') : (vec[1] > 0 ? 's' : 'n');
    else side = ['e', 's', 'w', 'n'][Object.keys(G.far).length % 4];
    return (G.far[key] = side);
}
// the part of the grid that is in use (only the places given), one block of margin: { c0, r0, cols, rows }
export function bounds(grid, keys, margin = 0) {
    const L = keys.map((k) => grid.at[k]).filter(Boolean);
    if (!L.length) return { c0: 0, r0: 0, cols: 3, rows: 3 };
    const c0 = Math.min(...L.map((x) => x[0])) - margin, c1 = Math.max(...L.map((x) => x[0])) + margin, r0 = Math.min(...L.map((x) => x[1])) - margin, r1 = Math.max(...L.map((x) => x[1])) + margin;
    return { c0, r0, cols: c1 - c0 + 1, rows: r1 - r0 + 1 };
}

// ── floors and rooms ──
// «2층» · «3F» · "2nd floor" · «지하 1층» · «B2» · «옥상» · «위층» -> { k (order; 999 = roof), label }; null when the words name no floor
export function levelOf(text) {
    const t = String(text ?? '');
    if (/옥상|루프탑|rooftop|\broof\b/i.test(t)) return { k: 999, label: '옥상' };
    let m = /지하\s*(\d+)?\s*층?|basement\s*(\d+)?|cellar|\bb\s*(\d+)\b|\bb(\d+)f?\b/i.exec(t);
    if (m) { const n = Number(m[1] ?? m[2] ?? m[3] ?? m[4] ?? 1) || 1; return { k: -n, label: n > 1 ? `지하 ${n}층` : '지하' }; }
    m = /(\d+)\s*층|(\d+)\s*f\b|(\d+)\s*(?:st|nd|rd|th)\s+floor|(?:floor|level)\s*(\d+)/i.exec(t);
    if (m) { const n = Number(m[1] ?? m[2] ?? m[3] ?? m[4]); if (n >= 1 && n <= 200) return { k: n, label: `${n}층` }; }
    if (/위층|이층|upstairs/i.test(t)) return { k: 2, label: '2층' };
    if (/아래층|일층|downstairs|ground floor/i.test(t)) return { k: 1, label: '1층' };
    return null;
}
// what kind of room a name says: the zone's colour and its line icon
export const ROOM_TYPES = [
    ['stairs', 'stairs-arrow-up-right', /계단|stairs?|stairwell/i], ['lift', 'arrow-up-down', /엘리베이터|승강기|리프트|elevator|\blift\b/i],
    ['door', 'door-open', /현관|입구|출입구|정문|후문|로비|복도|홀(?![가-힣])|entrance|lobby|hall|corridor|foyer|reception|접수|안내/i],
    ['wet', 'bath', /욕실|화장실|샤워|탈의|세면|bath|toilet|restroom|shower|locker/i],
    ['kitchen', 'cooking-pot', /부엌|주방|식당|급식|탕비|매점|카페|kitchen|dining|canteen|pantry|cafeteria|cafe/i],
    ['store', 'warehouse', /창고|보관|다용도|기계실|보일러|차고|서고|storage|store ?room|closet|garage|archive/i],
    ['out', 'tree-pine', /옥상|마당|정원|뜰|테라스|발코니|베란다|주차|운동장|rooftop|yard|garden|terrace|balcony|parking|court/i],
    ['work', 'briefcase', /사무|교무|회의|연구|실험|진료|수술|작업|서재|공방|office|lab|study|meeting|surgery|workshop|staff/i],
    ['room', 'bed', /방$|\d+\s*호|침실|병실|객실|숙소|기숙|교실|거실|응접|room|ward|suite|class|bedroom|living|lounge/i],
];
export function roomType(name) { const t = String(name ?? ''); const hit = ROOM_TYPES.find(([, , re]) => re.test(t)); return { type: hit?.[0] ?? 'room', icon: hit?.[1] ?? 'square', facility: hit?.[0] === 'stairs' || hit?.[0] === 'lift' }; }
const sepRe = /\s*[›>\/]\s*/;
// rooms: { 'room words as recorded': visits } (first met first) · geoFloors: [{ lv: '2F', rooms: [..] }] from the geography look
// -> [{ k, label, rooms: [{ name, full (the recorded words; '' when only heard of), n, seen, type, icon, facility }] }], the top floor first.
// A building with no floor named anywhere is one floor (label '').
export function floorsOf(rooms = {}, geoFloors = []) {
    const F = new Map(), at = (lv) => { const key = lv ? lv.k : 1; if (!F.has(key)) F.set(key, { k: key, label: lv?.label ?? '', named: !!lv, rooms: [] }); const f = F.get(key); if (lv && !f.named) { f.named = true; f.label = lv.label; } return f; };
    const put = (f, name, full, n, seen) => {
        const k = norm(name), old = f.rooms.find((r) => norm(r.name) === k);
        if (old) { old.n += n; if (seen) { old.seen = true; old.full ||= full; } return; }
        f.rooms.push({ name, full, n, seen, ...roomType(name) });
    };
    for (const [full, n] of Object.entries(rooms ?? {})) {
        const parts = String(full).split(sepRe).map((x) => x.trim()).filter(Boolean);
        if (!parts.length) continue;
        let lv = null; const rest = [];
        for (const part of parts) { const l = levelOf(part); if (l && !lv) { lv = l; const left = part.replace(/지하\s*\d*\s*층?|\d+\s*층|\d+\s*f\b|\bb\d+f?\b|옥상|rooftop|위층|아래층|이층|일층|upstairs|downstairs|basement\s*\d*|(?:\d+(?:st|nd|rd|th)\s+floor)|(?:floor|level)\s*\d+/gi, '').trim(); if (left) rest.push(left); } else rest.push(part); }
        put(at(lv), rest.join(' › ') || (lv ? lv.label : full), full, Number(n) || 1, true);
    }
    for (const g of geoFloors ?? []) { const lv = levelOf(g.lv) ?? (g.lv ? null : null), f = at(lv); for (const r of g.rooms ?? []) put(f, String(r), '', 0, false); }
    const out = [...F.values()].sort((a, b) => b.k - a.k);
    if (out.some((f) => f.named)) for (const f of out) if (!f.label) f.label = f.k === 1 ? '1층' : `${f.k}층`;
    return out.map(({ named, ...f }) => f);
}
// which room of the plan «2층 › 201호» means: -> { k, name } or null
export function whereIn(floors, roomWords) {
    const w = norm(roomWords); if (!w) return null;
    for (const f of floors) for (const r of f.rooms) if (norm(r.full) === w) return { k: f.k, name: r.name };
    for (const f of floors) for (const r of f.rooms) if (norm(r.name).length >= 2 && w.includes(norm(r.name))) return { k: f.k, name: r.name };
    const lv = levelOf(roomWords); return lv && floors.some((f) => f.k === lv.k) ? { k: lv.k, name: '' } : null;
}
// how many columns a floor's rooms are packed in (the same count -> the same plan, whatever the visits)
export const colsFor = (n) => (n <= 1 ? 1 : n <= 4 ? 2 : 3);

// ── moving a block by hand (「배치 고치기」) ──
// The place takes block (c, r); whoever was there takes the block it left (a swap). What is moved by hand is marked
// (the 4th number) — it is only a mark: no block is EVER moved by the layout, by hand or not.
// -> { undo: { a: [key, c, r], b: [key, c, r] | null } } or null when nothing changed
export function move(grid, key, c, r) {
    const me = grid?.at?.[key]; if (!me || !Number.isInteger(c) || !Number.isInteger(r) || (me[0] === c && me[1] === r)) return null;
    const other = Object.keys(grid.at).find((k) => k !== key && grid.at[k][0] === c && grid.at[k][1] === r) ?? null;
    const undo = { a: [key, me[0], me[1]], b: other ? [other, c, r] : null };
    if (other) grid.at[other] = [me[0], me[1], grid.at[other][2], 1];
    grid.at[key] = [c, r, me[2], 1];
    return { undo };
}
export function unmove(grid, undo) { if (!undo?.a || !grid?.at) return false; for (const x of [undo.a, undo.b]) if (x && grid.at[x[0]]) grid.at[x[0]] = [x[1], x[2], grid.at[x[0]][2], 1]; return true; }
// rooms of one floor in the person's own order (names they dragged first, the rest as met)
export function ordered(rooms, order = []) { const at = (r) => { const i = order.indexOf(r.name); return i < 0 ? 1e6 : i; }; return [...rooms].map((r, n) => [r, n]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([r]) => r); }
export function reorder(names, name, before) { const L = names.filter((x) => x !== name), i = before == null ? -1 : L.indexOf(before); if (i < 0) L.push(name); else L.splice(i, 0, name); return L; }

// ── travelling ──
export const MODES = { walk: ['footprints', '걸어서', 4, 0], bike: ['motorbike', '자전거', 1.5, 0], bus: ['bus', '버스', 1, 5], subway: ['train-front', '지하철', 0.6, 4], car: ['car', '택시 · 차', 0.7, 3], ship: ['ship', '배', 3, 10], plane: ['plane', '비행기', 2, 60] };
const MODE_OF_ICON = { footprints: 'walk', bus: 'bus', 'train-front': 'subway', car: 'car', ship: 'ship', plane: 'plane' };
export const stepsBetween = (grid, a, b) => { const A = grid?.at?.[a], B = grid?.at?.[b]; return A && B ? Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) : null; };
// steps: blocks between the two places (null = one of them is off the grid) · how: what is known of the way ("버스 20분")
// · mine: { mode, mins } the person set for this way · station: a station is on the map
// -> [{ mode, icon, label, mins, wait, text ('걸어서 12분' · '버스 6분 (+대기 5분)'), src: 'mine' | 'known' | 'guess' }], the quickest sensible ones, at most 4
export function travel({ steps = null, how = '', mine = null, station = false } = {}) {
    const out = [], fmt = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);
    const add = (mode, mins, wait, src) => { if (out.some((o) => o.mode === mode)) return; const [icon, label] = MODES[mode] ?? MODES.walk; const m = Math.max(1, Math.round(mins)); out.push({ mode, icon, label, mins: m, wait, total: m + wait, text: `${label} ${fmt(m)}${wait ? ` (+대기 ${wait}분)` : ''}`, src }); };
    if (mine && MODES[mine.mode] && mine.mins > 0) add(mine.mode, mine.mins, 0, 'mine');
    const K = transportOf(how), km = MODE_OF_ICON[K.icon] ?? 'walk';
    if (how && K.mins != null) add(km, K.mins, 0, 'known');
    if (steps == null) { if (!out.length) add(how ? km : 'walk', how && MODES[km] ? MODES[km][2] * 20 : 60, how ? MODES[km][3] : 0, 'guess'); return out; }
    const s = Math.max(1, steps), g = (mode, ok) => { if (ok) add(mode, MODES[mode][2] * s, MODES[mode][3], 'guess'); };
    if (how && K.mins == null && km !== 'walk') g(km, true);
    g('walk', true); g('bike', s >= 3); g('bus', s >= 4); g('subway', s >= 7 || (station && s >= 4)); g('car', s >= 4);
    return out.slice(0, 4);
}
// the hand-made lines that record a trip: the clock moves on and the place changes (the same lines the reader writes)
export const tripLines = (name, area, mins) => [['time', `+${Math.max(1, Math.round(mins))}m`], ['loc', area ? `${area} > ${name}` : name]];
// the one-shot direction for the next reply (English: the model reads it)
export const tripNote = (name, opt, user = '{{user}}') => `${user} travelled to ${name} (${{ walk: 'on foot', bike: 'by bicycle', bus: 'by bus', subway: 'by subway', car: 'by car or taxi', ship: 'by boat', plane: 'by plane' }[opt?.mode] ?? 'on foot'}, about ${opt?.total ?? opt?.mins ?? 10} minutes passed). Begin this reply with ${user} arriving at ${name}; do not narrate the trip at length and do not go back to the previous place.`;

// ── terrain: gentle shapes from what the names say ──
const T_RE = [['coast', /바다|해변|바닷가|해안|항구|부두|선착장|포구|등대|sea|beach|coast|harbou?r|port|dock|pier|lighthouse/i], ['river', /강(?:가|변|둑)?$|강 |개울|냇가|시내|운하|다리$|대교|river|stream|canal|bridge/i], ['water', /호수|연못|분수|lake|pond|fountain/i],
    ['forest', /숲|수풀|삼림|forest|woods/i], ['park', /공원|정원|뜰|식물원|화원|들판|초원|농장|밭|park|garden|meadow|field|farm/i], ['hill', /산$|산 |언덕|고개|절벽|봉우리|전망대|mountain|hill|cliff|peak/i], ['plaza', /광장|사거리|장터|시장|plaza|square|market/i]];
export const terrainKind = (name) => T_RE.find(([, re]) => re.test(String(name ?? '')))?.[0] ?? '';
// places: [{ key, name, note? }] on the grid · B: bounds · farSides: sides far water places leave by (['e'])
// -> { coast: 'n'|'e'|'s'|'w'|'', river: { axis: 'row'|'col', at } | null, cells: { key: kind } }
export function terrain(places, grid, B, farSides = []) {
    const cells = {}, coastP = [], riverP = [];
    for (const p of places) { const k = terrainKind(p.name) || terrainKind(p.note); if (!k || !grid.at[p.key]) continue; cells[p.key] = k; if (k === 'coast') coastP.push(grid.at[p.key]); if (k === 'river') riverP.push(grid.at[p.key]); }
    let coast = '';
    if (coastP.length) {
        // the side of the map the sea places lie nearest to (a tie: east, south, west, north)
        const d = { e: 0, s: 0, w: 0, n: 0 };
        for (const [c, r] of coastP) { d.e += B.c0 + B.cols - 1 - c; d.w += c - B.c0; d.s += B.r0 + B.rows - 1 - r; d.n += r - B.r0; }
        coast = ['e', 's', 'w', 'n'].sort((a, b) => d[a] - d[b])[0];
    } else if (farSides.length) coast = farSides[0];
    let river = null;
    if (riverP.length) {
        // along the street just past the river places, across the direction they line up in (one place: a street below it)
        const cs = riverP.map((x) => x[0]), rs = riverP.map((x) => x[1]), wide = Math.max(...cs) - Math.min(...cs), tall = Math.max(...rs) - Math.min(...rs);
        river = tall > wide ? { axis: 'col', at: Math.max(...cs) - B.c0 + 1 } : { axis: 'row', at: Math.max(...rs) - B.r0 + 1 };
        if (river.at >= (river.axis === 'col' ? B.cols : B.rows)) river.at -= 1;
    }
    return { coast, river, cells };
}

// ── a complex: 단지 › 동 › 층 › 방 ──
const BLD_NOT = /(운동|활동|행동|이동|자동|감동|작동|노동|아동|율동|충동|소동|변동|연동|수동|진동|파동|난동)$/;
const BLD_RE = /(^|[\s›>\/])((?:[A-Za-z]|[0-9]{1,4}|[가-힣]{1,4})\s?동|별관|본관|신관|구관|부속\s?건물|(?:building|bldg|block|wing)\s+[A-Za-z0-9]+|[A-Za-z]\s+(?:wing|building|block))(?=$|[\s›>\/])/i;
// "A동 3층 연구실" -> { b: 'A동', rest: '3층 연구실' } · "별관 2층" -> { b: '별관', rest: '2층' } · "창가 자리" -> { b: '', rest: '창가 자리' }
export function buildingOf(words) {
    const t = String(words ?? '').trim(), m = BLD_RE.exec(t);
    if (!m || BLD_NOT.test(m[2].replace(/\s/g, ''))) return { b: '', rest: t };
    const rest = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/^[\s›>\/]+|[\s›>\/]+$/g, '').replace(/\s*[›>\/]\s*[›>\/]\s*/g, ' › ').replace(/\s+/g, ' ').trim();
    return { b: m[2].replace(/\s+/g, ' ').replace(/^([A-Za-z0-9가-힣]+)\s동$/, '$1동').trim(), rest };
}
// the person's own changes to a place's inside: { add: ['B동 2층 휴게실'], del: ['recorded words'], ren: { 'recorded words': 'new words' } }
export function applyEdits(rooms = {}, edits = null) {
    const out = {}, del = new Set((edits?.del ?? []).map(norm)), ren = edits?.ren ?? {};
    for (const [k, n] of Object.entries(rooms ?? {})) { if (del.has(norm(k))) continue; const to = String(ren[k] ?? k).trim() || k; out[to] = (out[to] ?? 0) + n; }
    for (const a of edits?.add ?? []) { const t = String(a ?? '').trim(); if (t && !del.has(norm(t)) && out[t] == null) out[t] = 1; }
    return out;
}
// rooms: { words: visits } · geoFloors as in floorsOf · edits as above
// -> { campus (two levels: buildings first), buildings: [{ name, n, floors }], yard: floors of what belongs to no building (gate · yard …) }
export function treeOf(rooms = {}, geoFloors = [], edits = null) {
    const R = applyEdits(rooms, edits), by = new Map(), yard = {};
    for (const [full, n] of Object.entries(R)) {
        const { b, rest } = buildingOf(full);
        if (!b) { yard[full] = n; continue; }
        if (!by.has(b)) by.set(b, { name: b, n: 0, rooms: {}, back: {} });
        const B = by.get(b); B.n += n; if (rest) { B.rooms[rest] = (B.rooms[rest] ?? 0) + n; B.back[norm(rest)] = full; }
    }
    const buildings = [...by.values()].map((B) => ({ name: B.name, n: B.n, floors: floorsOf(B.rooms, []).map((f) => ({ ...f, rooms: f.rooms.map((r) => ({ ...r, words: B.back[norm(r.full)] ?? r.full })) })) }));
    const yardF = floorsOf(yard, buildings.length ? [] : geoFloors).map((f) => ({ ...f, rooms: f.rooms.map((r) => ({ ...r, words: r.full })) }));
    return { campus: buildings.length > 0, buildings, yard: yardF };
}
// where «B동 2층 201호» is in a tree: -> { b, k, name } (b '' = the yard) or null
export function whereInTree(tree, roomWords) {
    const { b, rest } = buildingOf(roomWords);
    const B = b ? tree.buildings.find((x) => norm(x.name) === norm(b)) : null;
    if (b && B) { const at = whereIn(B.floors, rest); return { b: B.name, k: at?.k ?? null, name: at?.name ?? '' }; }
    const at = whereIn(tree.yard, roomWords); return at ? { b: '', ...at } : null;
}
