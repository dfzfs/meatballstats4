// Pure colour helpers. 0.14: nothing imports these any more (the cards follow the theme); kept until the file can be removed.
export function parseRgb(s) {
    // the browser may report a mixed colour as color(srgb r g b / a) with 0..1 channels
    const k = /^color\(\s*srgb\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)(?:\s*\/\s*([\d.e+-]+%?))?\s*\)$/i.exec(String(s ?? '').trim());
    if (k) { const a = k[4] == null ? 1 : k[4].endsWith('%') ? parseFloat(k[4]) / 100 : parseFloat(k[4]); return [parseFloat(k[1]) * 255, parseFloat(k[2]) * 255, parseFloat(k[3]) * 255, Number.isFinite(a) ? a : 1]; }
    const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i.exec(String(s ?? ''));
    if (!m) return null;
    let a = m[4] == null ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (!Number.isFinite(a)) a = 1;
    return [Number(m[1]), Number(m[2]), Number(m[3]), a];
}
const chan = (v) => { const s = Math.max(0, Math.min(255, v)) / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
// WCAG contrast ratio of two colours, 1 (same) .. 21 (black on white)
export function contrast(a, b) {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// Is text colour `fg` readable on card colour `bg` (both rgba arrays)? A mostly see-through card is never trusted.
export const readable = (fg, bg, min = 4.5) => !!fg && !!bg && (bg[3] ?? 1) >= 0.5 && contrast(fg, bg) >= min;
// Is the chat theme a night one? Its body text is light (used by the cozy look to pick its night paper).
export const nightText = (fg) => !!fg && luminance(fg) > 0.45;
