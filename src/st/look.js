// 🎨 The look (4.21): «ink outline + pastel», coloured by the SillyTavern theme. Three colours are read from the theme
//   ink     = the theme's text colour            (--SmartThemeBodyColor)
//   surface = the theme's panel tint, made solid  (--SmartThemeBlurTintColor over the chat tint / paper)
//   accent  = the theme's quote colour            (--SmartThemeQuoteColor)
// and written as three custom properties (--mb4-ink · --mb4-surface · --mb4-accent) in one <style> of our own. Every
// other colour (pastel fills, dashed lines, bars) is a color-mix() of those three in style.css, so a theme change
// restyles everything at once. Without this file the stylesheet still works from the theme's own variables.
// Font: 온글잎 박다현체 by name (installed on the computer, or loaded by the theme), else the theme's font. The font
// FILE is never part of this extension (its licence allows embedding, not redistribution).
// Screen only; nothing is sent anywhere. Small on purpose (it runs at start).
import { cfg } from './host.js';

// the names the font goes by (the installer's, the Korean one, the web-font ones), most likely first
export const PDH = ["'Ownglyph PDH'", "'온글잎 박다현체'", "'Ownglyph ParkDaHyun'", "'OwnglyphParkDaHyun'", "'OngleipParkDahyeon'"];
// the font's own public web-font address (눈누, linked — not copied); used only after the installed names
const PDH_URL = 'https://cdn.jsdelivr.net/gh/projectnoonnu/2411-3@1.0/Ownglyph_ParkDaHyun.woff2';
export const FONTS = [['pdh', '박다현체'], ['theme', '테마 글꼴']];
export const fontMode = () => (cfg().font === 'theme' ? 'theme' : 'pdh');
// -> the font-family list, or '' for «테마 글꼴» (then everything inherits the theme's font)
export const fontStack = (mode = fontMode()) => (mode === 'theme' ? '' : `${PDH.join(', ')}, var(--mainFontFamily, sans-serif), sans-serif`);
export const faceCss = () => `@font-face{font-family:'OngleipParkDahyeon';src:local('Ownglyph PDH'),local('온글잎 박다현체'),local('Ownglyph ParkDaHyun'),local('OwnglyphParkDaHyun'),url("${PDH_URL}") format('woff2');font-display:swap}`;

// ── colours ──
// 'rgba(34, 45, 58, 1)' · 'rgb(34 45 58 / 50%)' · '#234' · '#223344cc' -> [r, g, b, a] (null when it is not a colour)
export function rgba(text) {
    const t = String(text ?? '').trim();
    let m = /^#([0-9a-f]{3,8})$/i.exec(t);
    if (m) {
        let h = m[1]; if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
        if (h.length !== 6 && h.length !== 8) return null;
        return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1);
    }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(t);
    if (!m) return null;
    const a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return [+m[1], +m[2], +m[3], Math.max(0, Math.min(1, a))];
}
const lum = ([r, g, b]) => { const ch = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b); };
const over = (top, under) => { const a = top[3] ?? 1; return [0, 1, 2].map((i) => Math.round(top[i] * a + under[i] * (1 - a))).concat(1); };
const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] * (1 - t) + b[i] * t)).concat(1);
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const css = ([r, g, b]) => `rgb(${r}, ${g}, ${b})`;
const CORAL = [226, 135, 107, 1];
// Pure. { ink, tint, chat, accent } (CSS colour words, any may be missing) -> { ink, surface, accent, dark } as solid rgb().
//   surface: the panel tint laid over the chat tint and then over paper (white for a light theme, near-black for a dark one),
//            so a see-through theme still gives a solid panel; pushed away from the ink when the two are too close to read.
//   accent : the quote colour, unless it cannot be told from the surface or is the ink itself — then a coral.
export function derive({ ink, tint, chat, accent } = {}) {
    const I = rgba(ink) ?? [43, 37, 35, 1], dark = lum(I) > 0.45;
    const paper = dark ? [28, 28, 32, 1] : [255, 253, 249, 1];
    let S = over(rgba(tint) ?? [0, 0, 0, 0], over(rgba(chat) ?? [0, 0, 0, 0], paper));
    if (contrast(I, S) < 4.5) S = mix(S, paper, 0.75);
    if (contrast(I, S) < 4.5) S = paper;
    const ink1 = over(I, S);
    let A = rgba(accent);
    A = A && A[3] > 0.2 ? over(A, S) : null;
    if (!A || contrast(A, S) < 1.6 || (Math.abs(A[0] - ink1[0]) + Math.abs(A[1] - ink1[1]) + Math.abs(A[2] - ink1[2]) < 36)) A = dark ? mix(CORAL, [255, 255, 255, 1], 0.15) : CORAL;
    return { ink: css(ink1), surface: css(S), accent: css(A), dark };
}
// what the theme says right now (read from the page)
export function themeColors() {
    try {
        const cs = getComputedStyle(document.documentElement), v = (k) => cs.getPropertyValue(k).trim();
        return { ink: v('--SmartThemeBodyColor') || getComputedStyle(document.body).color, tint: v('--SmartThemeBlurTintColor'), chat: v('--SmartThemeChatTintColor'), accent: v('--SmartThemeQuoteColor') };
    } catch (e) { return {}; }
}
export const themeDark = () => derive(themeColors()).dark;

let last = '';
// writes the three colours and the font into our own <style>; -> the colours. Nothing is written when nothing changed.
export function paint() {
    const d = derive(themeColors()), stack = fontStack();
    // 4.25 글자 크기 (화면 꾸미기): one factor on top of the handwriting font's own small lift
    let pick = 1; try { const f = Number(cfg().panel?.fs); if ([0.9, 1, 1.15, 1.3].includes(f)) pick = f; } catch (e) { pick = 1; }
    const k = Math.round((stack ? 1.08 : 1) * pick * 1000) / 1000;
    const text = `${stack ? `${faceCss()}\n` : ''}:root{--mb4-ink:${d.ink};--mb4-surface:${d.surface};--mb4-accent:${d.accent};${stack ? `--mb4-font:${stack};` : ''}${k !== 1 ? `--mb4-fs:${k};` : ''}}`;
    const r = document.documentElement;
    // only what is really there is taken off: classList.remove() and removeProperty() on nothing still count as a change
    // for the theme watcher below, which would then paint again forever
    for (const c of ['mb4-night', 'mb4-cozy']) if (r.classList.contains(c)) r.classList.remove(c);
    for (const k of ['--mb4-a', '--mb4-font']) if (r.style.getPropertyValue(k)) r.style.removeProperty(k);   // left on <html> by 4.20 and earlier
    document.getElementById('mb4-fonts')?.remove();
    if (text !== last || !document.getElementById('mb4-tokens')) {
        let el = document.getElementById('mb4-tokens');
        if (!el) { el = document.createElement('style'); el.id = 'mb4-tokens'; document.head.append(el); }
        el.textContent = text; last = text;
    }
    r.classList.toggle('mb4-theme-dark', d.dark);
    theme(r);
    return d;
}
// 4.25 🎨 테마: 깔끔 (style.css alone) · 사탕 · 게임형 · 미니멀 — a class on <html>, and theme.css fetched the first time one is picked
export const THEMES = [['clean', '깔끔'], ['candy', '사탕'], ['game', '게임형'], ['min', '미니멀']];
function theme(r = document.documentElement) {
    let t = 'clean'; try { const v = cfg().panel?.theme; if (THEMES.some(([k]) => k === v)) t = v; } catch (e) { t = 'clean'; }
    for (const [k] of THEMES) r.classList.toggle(`mb4-th-${k}`, k === t && k !== 'clean');
    if (t !== 'clean' && !document.getElementById('mb4-theme-css')) {
        const l = Object.assign(document.createElement('link'), { id: 'mb4-theme-css', rel: 'stylesheet' });
        try { l.href = new URL('../../theme.css?v=4.27.2', import.meta.url).href; } catch (e) { return; }
        document.head.append(l);
    }
}
// switched off: nothing of ours stays on the page
export function unpaint() {
    const r = document.documentElement;
    r.classList.remove('mb4-night', 'mb4-cozy', 'mb4-theme-dark', ...THEMES.map(([k]) => `mb4-th-${k}`));
    document.getElementById('mb4-theme-css')?.remove();
    for (const k of ['--mb4-a', '--mb4-font']) r.style.removeProperty(k);
    document.getElementById('mb4-fonts')?.remove(); document.getElementById('mb4-tokens')?.remove(); last = '';
    watchTheme(false);
}
// the theme changed (SillyTavern writes its colours on <html>; a theme extension may write a <style>): paint again, at most once per moment. No polling.
let mo = null, moT = 0;
export function watchTheme(on = true, after = () => {}) {
    mo?.disconnect(); mo = null; clearTimeout(moT);
    if (!on || typeof MutationObserver === 'undefined') return;
    // a record whose attribute ends as it began changed nothing (writing the same class or style again still makes one)
    const real = (m) => m.type !== 'attributes' || m.oldValue !== m.target.getAttribute(m.attributeName);
    mo = new MutationObserver((list) => { if (!list.some(real)) return; clearTimeout(moT); moT = setTimeout(() => { const before = last; paint(); if (last !== before) after(); }, 200); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'], attributeOldValue: true });
    if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'], attributeOldValue: true });
    // 4.24 a theme extension may switch its palette by writing a <style> of its own (not an attribute): watch <head> too.
    // Our own <style id="mb4-tokens"> is written only when the colours really changed, so this cannot loop.
    if (document.head) mo.observe(document.head, { childList: true, subtree: true, characterData: true });
}
