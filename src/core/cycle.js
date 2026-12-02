// 🩸 The optional cycle, shared by 📅 달력 and 📞 연락 (both are separately installed apps since 4.28, so the
// arithmetic lives here in the core). Start days are kept as dates («2026-03-04»), so a change in how story days are
// counted never moves them; a number is a story day, kept only while the story has no date at all.
import { startMs, dayOn, utc } from './clock.js';

export const DAY = 86400000;
// Day 1's date. The story's own last readable date wins (it carries the story's year, e.g. 1525); the start date the
// person typed is used only while the story has named no readable date.
export const startFrom = (store, sc) => {
    // day 1's date from the story's dates (also while a «며칠 뒤» stretch is open: the days before it are known)
    const mine = startMs(store?.start), y1 = store?.year1 ?? (mine == null ? null : new Date(mine).getUTCFullYear()), o = sc?.cal ? dayOn({ cal: { ...sc.cal, fz: null } }, 1, y1) : null;
    return o ? utc(o.y, o.m, o.d).getTime() : mine;
};
export const dayOfIso = (start, s) => { const t = Date.parse(`${s}T00:00:00Z`); return Number.isNaN(t) ? null : Math.round((t - start) / DAY) + 1; };
export const cyDays = (cyc, start) => (cyc?.starts ?? []).map((s) => (typeof s === 'string' ? (start == null ? null : dayOfIso(start, s)) : Number.isInteger(s) ? s : null)).filter((n) => n != null);
// day n of a period (or 0) on story day `day`
export function cycleOn(cyc, day, start = null) {
    if (!cyc?.on) return 0;
    const past = cyDays(cyc, start).filter((n) => n <= day).sort((a, b) => a - b), last = past.at(-1);
    if (last == null) return 0;
    const len = cyc.len || 28, dur = cyc.dur || 5, k = (day - last) % len;
    return day - last < len * 3 && k < dur ? k + 1 : 0;   // predicted for three cycles after the last one marked
}
// the calendar app's saved data + the scene state -> day n of a period today (or 0)
export const cycleToday = (store, sc) => (sc ? cycleOn(store?.cycle, sc.day, startFrom(store, sc)) : 0);
