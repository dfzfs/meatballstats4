// Saved settings (shared by the entry file and the lazily loaded parts).
export const KEY = 'meatball_moment';
const DEFAULTS = Object.freeze({ on: false, talk: true, text: true, choice: true, call: true, roll: false, gift: true, cut: true, warm: true, freq: 'often', max: 0, cool: 1, hud: true, react: true, lang: 'ko', ask: true, profile: '', must: false, note: true, opts: true, crowd: false });
const ctx = () => globalThis.SillyTavern.getContext();
export function cfg() {
    const es = ctx().extensionSettings;
    const s = (es[KEY] ??= {});
    // 0.14: one look that follows the SillyTavern theme; an old 「색」 value (cozy · auto · meatball) is simply not read any more
    // 0.8: «중요한 순간만» almost never stopped in long replies, so the default became «그럴 때마다» (moved once; the person can set it back)
    if (!(s.v >= 8)) { if (s.freq === 'rare') s.freq = 'often'; s.v = 8; }
    // 0.16: no turn limit. «대화 한 번에 최대 턴» is 「제한 없음」 (0) for everyone — also for those who had 4 · 6 · 8 · 10 (moved once; it can be set back)
    if (!(s.v >= 16)) { s.max = 0; s.v = 16; }
    for (const [k, v] of Object.entries(DEFAULTS)) if (!Object.hasOwn(s, k)) s[k] = v;
    return s;
}
export const saveCfg = () => ctx().saveSettingsDebounced();

// 🐱 미트볼 콘팩 (0.15): the 미트볼콘 reaction stickers come with a pack that 미트볼 4 hands out in its market.
//   미트볼 4 (4.21 or newer) is installed -> its answer: globalThis.MeatballPack.conpack()  (true: stickers · false: none)
//   미트볼 4 is not installed, or is an older one that knows no pack -> as before: the stickers show (this extension works alone)
// Read every time it is needed (nothing is cached); 미트볼 4 also says 'mb4:conpack' on the page when the answer changes.
export function conpack() {
    try { const p = globalThis.MeatballPack; if (p && typeof p.conpack === 'function') return p.conpack() === true; } catch (e) { /* as before */ }
    return true;
}
