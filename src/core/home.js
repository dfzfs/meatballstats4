// The phone's home screen as the person arranged it: a grid of apps and folders, like a phone's own home screen.
// Pure data, no page: { order: ['a:<appId>' | 'f:<folderId>', …], folders: { <folderId>: { name, apps: [appId, …] } } }
// An app that is switched off keeps its place (it is simply not drawn), so getting it again puts it back where it was.
const A = (id) => `a:${id}`, F = (id) => `f:${id}`;
export const isFolder = (key) => String(key).startsWith('f:');
export const idOf = (key) => String(key).slice(2);

// The first arrangement: every shelf entry in order — one app as itself, several apps as a folder with the entry's name.
export function defaultLayout(shelves = []) {
    const L = { order: [], folders: {} };
    for (const s of shelves) for (const e of s.entries ?? []) {
        if ((e.apps ?? []).length > 1) { L.folders[e.id] = { name: e.name ?? e.id, apps: [...e.apps] }; L.order.push(F(e.id)); }
        else if (e.apps?.[0]) L.order.push(A(e.apps[0]));
    }
    return L;
}
// Makes a saved arrangement whole again: bad entries dropped, nothing twice, every known app somewhere (new ones at the end).
export function tidy(saved, known = [], fallback = { order: [], folders: {} }) {
    const src = saved && Array.isArray(saved.order) ? saved : fallback;
    const L = { order: [], folders: {} }, seen = new Set(), ok = new Set(known);
    for (const key of src.order) {
        if (isFolder(key)) {
            const f = src.folders?.[idOf(key)];
            if (!f || L.folders[idOf(key)]) continue;
            const apps = [];
            for (const id of f.apps ?? []) if (ok.has(id) && !seen.has(id)) { seen.add(id); apps.push(id); }
            L.folders[idOf(key)] = { name: String(f.name ?? '').trim().slice(0, 20) || '폴더', apps };
            L.order.push(key);
        } else if (ok.has(idOf(key)) && !seen.has(idOf(key))) { seen.add(idOf(key)); L.order.push(key); }
    }
    for (const id of known) if (!seen.has(id)) L.order.push(A(id));
    return L;
}
const where = (L, appId) => { for (const [fid, f] of Object.entries(L.folders)) if (f.apps.includes(appId)) return fid; return ''; };
const swap = (list, i, j) => { if (i < 0 || j < 0 || i >= list.length || j >= list.length) return false; [list[i], list[j]] = [list[j], list[i]]; return true; };
// One step earlier (dir -1) or later (+1): a root item among the root items, an app in a folder among that folder's apps.
// shown(key | appId): only what is on screen counts as a step, so a hidden (switched-off) neighbour is jumped over.
export function move(L, key, dir, shown = () => true) {
    const fid = isFolder(key) ? '' : where(L, idOf(key));
    const list = fid ? L.folders[fid].apps : L.order, me = fid ? idOf(key) : key;
    const i = list.indexOf(me);
    if (i < 0) return false;
    for (let j = i + dir; j >= 0 && j < list.length; j += dir) if (shown(fid ? list[j] : list[j])) { list.splice(i, 1); list.splice(j, 0, me); return true; }
    return false;
}
export function takeOut(L, appId) {
    const fid = where(L, appId);
    if (!fid) return false;
    L.folders[fid].apps = L.folders[fid].apps.filter((x) => x !== appId);
    L.order.splice(L.order.indexOf(F(fid)) + 1, 0, A(appId));
    return true;
}
export function putIn(L, appId, fid) {
    if (!L.folders[fid] || where(L, appId) === fid) return false;
    const from = where(L, appId);
    if (from) L.folders[from].apps = L.folders[from].apps.filter((x) => x !== appId); else L.order = L.order.filter((k) => k !== A(appId));
    L.folders[fid].apps.push(appId);
    return true;
}
// A new folder where the app was, holding that app. -> the folder's id
export function newFolder(L, appId, name = '새 폴더') {
    let n = 1; while (L.folders[`my${n}`]) n++;
    const fid = `my${n}`, from = where(L, appId);
    L.folders[fid] = { name: String(name).trim().slice(0, 20) || '새 폴더', apps: [] };
    if (from) { L.order.splice(L.order.indexOf(F(from)) + 1, 0, F(fid)); } else { const i = L.order.indexOf(A(appId)); L.order.splice(i < 0 ? L.order.length : i, 0, F(fid)); }
    putIn(L, appId, fid);
    return fid;
}
export function rename(L, fid, name) { const t = String(name ?? '').trim().slice(0, 20); if (!L.folders[fid] || !t) return false; L.folders[fid].name = t; return true; }
// The folder goes; its apps stay where it was.
export function dissolve(L, fid) {
    const f = L.folders[fid], i = L.order.indexOf(F(fid));
    if (!f || i < 0) return false;
    L.order.splice(i, 1, ...f.apps.map(A));
    delete L.folders[fid];
    return true;
}
export const folderOf = where;
