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
