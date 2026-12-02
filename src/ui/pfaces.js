// 🙂 얼굴 (4.27): an emoji or a small picture per person, kept per character card in the extension's settings.
// Needs no recording app: set here, shown everywhere a face is drawn (every app's person rows; the panel's people and
// 🎮 미트볼 순간's cards only when that person has no asset — an expression picture or the card's own picture comes first). Pictures are made small in the browser
// (96px webp) and kept as data: addresses; nothing is uploaded anywhere. No model call, ever.
import * as HOST from '../st/host.js';
import { setProfileFace, setProfilePic } from './kit.js';

// where the settings live: SillyTavern's (the tests hand over their own)
let H = { cfg: HOST.cfg, saveCfg: HOST.saveCfg, cardKey: HOST.cardKey };
export const useHost = (h) => { H = h ? { cfg: h.cfg, saveCfg: h.saveCfg, cardKey: h.cardKey } : { cfg: HOST.cfg, saveCfg: HOST.saveCfg, cardKey: HOST.cardKey }; };

export const SIZE = 96, MAX_DATA = 60 * 1024, MAX_PEOPLE = 60;
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const norm = (s) => String(s ?? '').toLowerCase().replace(/[\s._-]+/g, '');
const okEmoji = (t) => typeof t === 'string' && !!t.trim() && !/[<>"'&]/.test(t) && !/^[\p{L}\p{N}\s]+$/u.test(t);
const okImg = (d) => typeof d === 'string' && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(d) && d.length <= MAX_DATA;

// this card's book: { name: { e?, img? } } (a group chat has its own; no card at all: one shared book)
export function book(write = false) {
    let c = null;
    try { c = H.cfg(); } catch (e) { c = null; }   // (no SillyTavern yet: nothing set)
    if (!c) return {};   
    if (!write && !c.pfaces) return {};
    c.pfaces = obj(c.pfaces);
    let k = '*'; try { k = H.cardKey() || '*'; } catch (e) { /* no card */ }
    if (!write) return obj(c.pfaces[k]);
    return (c.pfaces[k] = obj(c.pfaces[k]));
}
// -> null | { e, img } (the name as written; else the same name with spaces or case aside)
export function get(name) {
    const n = String(name ?? '').trim();
    if (!n) return null;
    const B = book();
    let p = B[n];
    if (!p) { const k = norm(n), hit = Object.keys(B).find((x) => norm(x) === k); p = hit ? B[hit] : null; }
    if (!p) return null;
    const e = okEmoji(p.e) ? p.e : '', img = okImg(p.img) ? p.img : '';
    return e || img ? { e, img } : null;
}
export const img = (name) => get(name)?.img ?? '';
export const emoji = (name) => get(name)?.e ?? '';
// part: { e } or { img } ('' takes that part away). -> was it kept
export function set(name, part) {
    const n = String(name ?? '').trim().slice(0, 40);
    if (!n || !part || typeof part !== 'object') return false;
    const B = book(true), p = obj(B[n]);
    if ('e' in part) { const t = String(part.e ?? '').trim(); if (!t) delete p.e; else if (okEmoji(t)) p.e = [...t].slice(0, 4).join(''); else return false; }
    if ('img' in part) { if (!part.img) delete p.img; else if (okImg(part.img)) p.img = part.img; else return false; }
    if (!p.e && !p.img) delete B[n];
    else { if (!B[n] && Object.keys(B).length >= MAX_PEOPLE) return false; B[n] = p; }
    try { H.saveCfg(); } catch (e) { /* kept in memory */ }
    return true;
}
export const drop = (name) => { const B = book(true); delete B[String(name ?? '').trim()]; try { H.saveCfg(); } catch (e) { /* kept in memory */ } };
// names worth offering: those already in the book, then whoever the caller knows (roster, scene, card, the person)
export function names(more = []) {
    const out = [], seen = new Set();
    for (const n of [...Object.keys(book()), ...more]) { const t = String(n ?? '').trim(), k = norm(t); if (t && !seen.has(k)) { seen.add(k); out.push(t); } }
    return out.slice(0, MAX_PEOPLE);
}

// the person a tap on a face asked for (the 🙂 얼굴 screen opens that one first)
let FOCUS = '';
export const setFocus = (n) => { FOCUS = String(n ?? ''); };
export const takeFocus = () => { const n = FOCUS; FOCUS = ''; return n; };

// every emoji face (kit.face) asks this book after a 👥 인물 pick and before the made-up one
setProfileFace(emoji);
setProfilePic(img);

// 👥 인물's old per-chat emoji picks (before 4.27.1) move into this card's book once; the book wins where both have one
export function adopt(old) {
    if (!old || typeof old !== 'object') return 0;
    let n = 0;
    for (const [k, e] of Object.entries(old)) { if (!get(k)?.e && set(k, { e })) n++; delete old[k]; }
    return n;
}
