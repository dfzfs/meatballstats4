// Line icons for things and places (4.22): the whole Lucide set (src/ui/lucide-all.js, ~360 KB) and the Korean word
// list (src/core/icondict.js) — both fetched the FIRST time a bag slot, a map tile or a label under a reply needs one,
// never at start. Until they arrive a slot shows the plain box / pin; the moment they do, every waiting drawing on the
// page is filled in (no redraw of the screen, no flicker). The icon is chosen in code from the name: no model call.
// The person's own pick for a name (the icon picker) is remembered in the settings: cfg().thingIco = { item: {}, place: {} }.
import { cfg, saveCfg } from '../st/host.js';
import { esc } from '../core/text.js';
import { li, STROKE } from './lico.js';

let SET = null, DICT = null, loading = null, asked = 0;
export const ready = () => !!SET;
export const loads = () => asked;                    // how many times the big set was fetched (0 until first needed; then 1)
export const iconNames = () => (SET ? Object.keys(SET) : []);
const BOX = { item: 'package', place: 'map-pin' };
const picks = (kind) => { let c = null; try { c = cfg(); } catch (e) { return {}; } c.thingIco = c.thingIco && typeof c.thingIco === 'object' ? c.thingIco : {}; return (c.thingIco[kind] ??= {}); };

export function load() {
    return (loading ??= (asked++, Promise.all([import('./lucide-all.js'), import('../core/icondict.js')]).then(([a, d]) => {
        SET = a.default; DICT = d;
        hydrate();
        try { document.dispatchEvent(new CustomEvent('mb4:bigicons')); } catch (e) { /* no page */ }
        return true;
    }).catch((e) => { loading = null; console.warn('[meatball] icons', e); return false; })));
}
// path data of one drawing -> the inside of an <svg>
const inner = (name) => String(SET?.[name] ?? '').split('|').filter(Boolean).map((d) => (d[0] === '~' ? `<path d="${d.slice(1)}" fill="currentColor"/>` : `<path d="${d}"/>`)).join('');
const svg = (body, px, attrs = '') => `<svg class="mb4-li" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"${attrs}>${body}</svg>`;
// any drawing of the set by its name (the picker); the plain box until the set is here
export const big = (name, px = 16) => (SET?.[name] ? svg(inner(name), px, ` data-ico="${esc(name)}"`) : li('package', px));
// which drawing a name gets (null while the word list is not loaded yet)
export const nameOf = (name, kind = 'item') => (DICT ? DICT.iconFor(name, kind, picks(kind)) : null);
// a thing's or a place's icon. Not loaded yet: the plain one now, marked so it is filled in when the set arrives.
export function thing(name, px = 16, kind = 'item') {
    const k = kind === 'place' ? 'place' : 'item';
    if (SET && DICT) { const n = DICT.iconFor(name, k, picks(k)); return SET[n] ? svg(inner(n), px, ` data-ico="${esc(n)}"`) : li(BOX[k], px); }
    load();
    return li(BOX[k], px).replace('<svg ', `<svg data-thing="${esc(String(name ?? ''))}" data-kind="${k}" `);
}
// a place: by its name first; a name that says nothing falls back to the kind the person (or the map) gave it
const KIND_ICON = { home: 'house', shop: 'store', food: 'utensils', bath: 'bath', work: 'briefcase', street: 'road', school: 'school' };
const placeName = (name, kind) => { const n = DICT.iconFor(name, 'place', picks('place')); return n === 'map-pin' && KIND_ICON[kind] && SET[KIND_ICON[kind]] ? KIND_ICON[kind] : n; };
// attrs: extra attributes for the <svg> (the map draws it inside its own svg with x · y · width · height)
export function place(name, kind = '', px = 16, attrs = '') {
    const pk = KIND_ICON[kind] ? ` data-pk="${kind}"` : '';
    if (SET && DICT) { const n = placeName(name, kind); return svg(inner(SET[n] ? n : 'map-pin'), px, ` data-ico="${esc(n)}"${attrs ? ` ${attrs}` : ''}`); }
    load();
    return li('map-pin', px).replace('<svg ', `<svg data-thing="${esc(String(name ?? ''))}" data-kind="place"${pk}${attrs ? ` ${attrs}` : ''} `);
}
// fill in every drawing that was waiting (called once, when the set arrives)
export function hydrate(root = typeof document !== 'undefined' ? document : null) {
    if (!SET || !DICT || !root) return 0;
    let n = 0;
    for (const el of root.querySelectorAll('svg[data-thing]')) {
        const k = el.dataset.kind === 'place' ? 'place' : 'item', name = k === 'place' ? placeName(el.dataset.thing, el.dataset.pk ?? '') : DICT.iconFor(el.dataset.thing, k, picks(k));
        el.removeAttribute('data-thing');
        if (SET[name]) { el.innerHTML = inner(name); el.dataset.ico = name; n++; }
    }
    return n;
}
// the person's own pick for this name ('' = back to the automatic one)
export function setPick(name, icon, kind = 'item') {
    if (!DICT) return false;
    const k = kind === 'place' ? 'place' : 'item', key = DICT.keyOf(name), P = picks(k);
    if (!key) return false;
    if (icon && SET?.[icon]) P[key] = icon; else delete P[key];
    saveCfg();
    try { document.dispatchEvent(new CustomEvent('mb4:update')); } catch (e) { /* no page */ }
    return true;
}
export const pickOf = (name, kind = 'item') => (DICT ? picks(kind === 'place' ? 'place' : 'item')[DICT.keyOf(name)] ?? '' : '');
// the picker's search: Korean words of the dictionary and English icon names
export const search = (q, max = 60) => (DICT && SET ? DICT.searchIcons(q, Object.keys(SET), max) : []);
// «🎒 +낡은 열쇠» under a reply -> the thing's line icon + the words (only for the bag labels; the rest keeps its emoji)
export const chipThing = (text, px = 13) => { const m = /^(❓ )?🎒\s*([+−-])\s*(.+)$/su.exec(String(text ?? '')); return m ? `${esc(m[1] ?? '')}${thing(m[3], px)}<span>${esc(m[2])}${esc(m[3])}</span>` : ''; };
