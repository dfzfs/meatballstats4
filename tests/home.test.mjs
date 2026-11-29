// The home screen arrangement (src/core/home.js): folders the person makes, kept as plain data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { src } from './harness.mjs';
const H = await import(src('core/home.js'));
const SH = [{ entries: [{ id: 'one', apps: ['a'] }, { id: 'grp', name: '묶음', apps: ['b', 'c'] }, { id: 'two', apps: ['d'] }] }];

test('the first arrangement follows the shelves: one app as itself, several as a folder', () => {
    const L = H.defaultLayout(SH);
    assert.deepEqual(L.order, ['a:a', 'f:grp', 'a:d']);
    assert.deepEqual(L.folders.grp, { name: '묶음', apps: ['b', 'c'] });
});

test('a saved arrangement is made whole: unknown apps dropped, nothing twice, new apps at the end', () => {
    const L = H.tidy({ order: ['a:d', 'f:grp', 'a:zzz', 'a:d', 'f:gone'], folders: { grp: { name: ' ', apps: ['b', 'b', 'd'] } } }, ['a', 'b', 'c', 'd', 'e']);
    assert.deepEqual(L.order, ['a:d', 'f:grp', 'a:a', 'a:c', 'a:e']);
    assert.deepEqual(L.folders.grp, { name: '폴더', apps: ['b'] });
    assert.deepEqual(H.tidy(null, ['a', 'b', 'c', 'd'], H.defaultLayout(SH)).order, ['a:a', 'f:grp', 'a:d']);
});

test('moving, folders in and out, a new folder, renaming, taking a folder apart', () => {
    const L = H.defaultLayout(SH);
    assert.ok(H.move(L, 'a:d', -1)); assert.deepEqual(L.order, ['a:a', 'a:d', 'f:grp']);
    assert.equal(H.move(L, 'a:a', -1), false, 'already first');
    assert.ok(H.move(L, 'a:c', -1)); assert.deepEqual(L.folders.grp.apps, ['c', 'b']);
    assert.ok(H.move(L, 'a:a', 1, (k) => k !== 'a:d'), 'a hidden neighbour is jumped over'); assert.deepEqual(L.order, ['a:d', 'f:grp', 'a:a']);
    assert.ok(H.putIn(L, 'a', 'grp')); assert.deepEqual(L.order, ['a:d', 'f:grp']); assert.equal(H.folderOf(L, 'a'), 'grp');
    assert.ok(H.takeOut(L, 'c')); assert.deepEqual(L.order, ['a:d', 'f:grp', 'a:c']);
    const fid = H.newFolder(L, 'd', '내 폴더');
    assert.deepEqual(L.order, [`f:${fid}`, 'f:grp', 'a:c']); assert.deepEqual(L.folders[fid], { name: '내 폴더', apps: ['d'] });
    assert.ok(H.rename(L, fid, '  다른 이름  ')); assert.equal(L.folders[fid].name, '다른 이름');
    assert.equal(H.rename(L, fid, '   '), false);
    assert.ok(H.dissolve(L, 'grp')); assert.deepEqual(L.order, [`f:${fid}`, 'a:b', 'a:a', 'a:c']); assert.equal(L.folders.grp, undefined);
    const all = [...L.order.filter((k) => !H.isFolder(k)).map(H.idOf), ...Object.values(L.folders).flatMap((f) => f.apps)].sort();
    assert.deepEqual(all, ['a', 'b', 'c', 'd'], 'no app was lost or doubled');
});

test('three tabs: each app once, an unplaced app goes to its own tab, icons move between tabs', () => {
    const SH3 = [{ id: 's', entries: [{ id: 'one', apps: ['a'] }, { id: 'grp', name: '묶음', apps: ['b', 'c'] }] }, { id: 'd', entries: [{ id: 'two', apps: ['d'] }] }, { id: 'f', entries: [{ id: 'x', apps: ['e'] }] }];
    const home = (id) => ({ a: 's', b: 's', c: 's', d: 'd', e: 'f' })[id] ?? '';
    const known = ['a', 'b', 'c', 'd', 'e', 'out'];
    const all = H.tidyShelves(null, SH3, known, home);
    assert.deepEqual(all.s.order, ['a:a', 'f:grp']); assert.deepEqual(all.d.order, ['a:d']);
    assert.deepEqual(all.f.order, ['a:e', 'a:out'], 'an app from outside lands on the last tab');
    assert.ok(H.toShelf(all, 'a:d', 's')); assert.deepEqual(all.d.order, []); assert.equal(H.shelfOf(all, 'a:d'), 's');
    assert.ok(H.toShelf(all, 'f:grp', 'f')); assert.deepEqual(all.f.folders.grp.apps, ['b', 'c']); assert.equal(all.s.folders.grp, undefined);
    assert.ok(H.toShelf(all, 'a:c', 'd')); assert.deepEqual(all.f.folders.grp.apps, ['b']); assert.deepEqual(all.d.order, ['a:c']);
    const again = H.tidyShelves(JSON.parse(JSON.stringify(all)), SH3, [...known, 'new'], (id) => (id === 'new' ? 'd' : home(id)));
    assert.deepEqual(again.s.order, ['a:a', 'a:d']); assert.deepEqual(again.d.order, ['a:c', 'a:new']); assert.deepEqual(again.f.order, ['a:e', 'a:out', 'f:grp']);
    const flat = Object.values(again).flatMap((L) => [...L.order.filter((k) => !H.isFolder(k)).map(H.idOf), ...Object.values(L.folders).flatMap((x) => x.apps)]).sort();
    assert.deepEqual(flat, [...known, 'new'].sort(), 'no app lost or doubled');
    assert.equal(H.freeFolderId(again), 'my1');
});
