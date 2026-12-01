// What the map should show the next time it is drawn: 'in' = inside the place the story is in now (the panel's
// 시간·장소 line asks for this), 'all' = the whole map. Read once by src/apps/map.js, then forgotten.
let want = '';
export const ask = (level) => { want = level === 'in' || level === 'all' ? level : ''; };
export const take = () => { const w = want; want = ''; return w; };
// 4.24 the map window is opened again (it was shut, or showed another screen): it starts on 「전체」 unless the panel asked for 'in'
export const fresh = () => { if (!want) want = 'all'; };
