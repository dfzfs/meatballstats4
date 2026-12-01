// ✏️ 🧸 생활 · ❤️ 수치: switches and hand-entry live behind ✏️ — outside it the screen shows gauges only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf, page, apiFor } from './harness.mjs';

test('life and stats keep their settings inside ✏️ cards', async () => {
    page();
    const t = await setup({ apps: ['life', 'stats', 'scene'], chat: chatOf([{ reply: 'Morning at the bakery.' }]) });
    for (const id of ['life', 'stats']) {
        const el = document.createElement('div');
        t.E.reg.get(id).render(el, await apiFor(t.E, id));
        assert.ok(el.querySelector('.mb4-gauges'), `${id} shows gauges`);
        const loose = [...el.querySelectorAll('input, [data-act="fix"], [data-act="speed"], [data-act="adj"]')]
            .filter((x) => !x.closest('.mb4-edcard, .mb4-edonly'));
        assert.deepEqual(loose.map((x) => x.outerHTML.slice(0, 60)), [], `${id}: a setting is outside ✏️`);
    }
});
