// Every button of every app, pressed: nothing may throw, and a button that says it adds or saves must change what
// is kept. (A ✏️ card that was drawn but never wired once looked fine and did nothing when pressed.)
// The sweep walks each app screen: it fills empty boxes with a made-up value, presses every button it has not pressed
// yet (tabs last, so each tab's own buttons get pressed too), and keeps going until no new button turns up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup, chatOf, page, apiFor, src } from './harness.mjs';

const SAYS_SAVE = /＋|추가|더하기|넣기|만들기|저장|^add$/i;
const isTab = (b) => /tab|panel|mode|view/i.test(b.dataset.act ?? '') || b.classList.contains('mb4-tab');
const fill = (i) => { if (!i.value) i.value = i.type === 'number' ? '3' : i.matches('[data-face]') ? '🐱' : '등대'; };
// what a 저장 button saves has to differ from what is there, or nothing would change
const nudge = (i) => { i.value = /^\s*-?\d+(\.\d+)?\s*$/.test(i.value) ? String((+i.value || 0) + 1) : /\|/.test(i.value) ? i.value.replace(/\d+/, (d) => String(+d + 1)) : `${i.value || ''}!`; };
const BOXES = 'input:not([type=checkbox]):not([type=color]):not([type=range]):not([type=file]), textarea';

test('every button of every app does something, and nothing throws', async () => {
    const dom = page();
    const errs = [];
    const onErr = (e) => errs.push(String(e.error?.stack ?? e.message).split('\n')[0]);
    dom.window.addEventListener('error', onErr);
    const onRej = (e) => errs.push(`rejected: ${String(e?.message ?? e)}`);
    process.on('unhandledRejection', onRej);
    const { BUILTIN } = await import(src('apps/catalog.js'));
    const IDS = BUILTIN.map((a) => a.id);
    const t = await setup({ apps: IDS, chat: chatOf([{ reply: '11월 25일 저녁, 카페.' }, { user: '라떼 주세요.' }, { reply: '"여기요." 그가 잔을 내밀었다.' }]) });
    t.record(0, [['date', '11월 25일'], ['time', 'evening'], ['loc', '항구 > 카페'], ['with', '=도윤'], ['npc', '도윤=카페 주인']]);
    t.record(2, [['cash', '-4500 | 라떼'], ['got', '영수증']]);
    const bad = [];
    for (const id of IDS) {
        const def = t.E.reg.get(id);
        if (!def?.render) continue;
        const el = document.createElement('div'); document.body.append(el);
        let api = null;
        const draw = () => { el.innerHTML = ''; try { def.render(el, api); } catch (e) { errs.push(`${id} draw: ${e.message}`); } };
        api = await apiFor(t.E, id, { draw });
        draw();
        const seen = new Set();
        for (let round = 0, moved = true; moved && round < 600; round++) {
            moved = false;
            const btns = [...el.querySelectorAll('button, [data-act]:not(input):not(textarea):not(select)')].filter((b) => !b.disabled).sort((a, b) => isTab(a) - isTab(b));
            let tabbed = false;
            for (const b of btns) {
                if (!b.isConnected || (isTab(b) && tabbed)) continue;
                const sig = b.outerHTML.slice(0, 200);
                if (seen.has(sig)) continue;
                seen.add(sig); moved = true;
                el.querySelectorAll(BOXES).forEach(fill);
                if (/저장/.test(b.textContent)) b.closest('.mb4-edrow, .mb4-card, details')?.querySelectorAll(BOXES).forEach(nudge);
                if (isTab(b)) tabbed = true;
                const before = JSON.stringify(t.md) + JSON.stringify(t.cfg), n0 = errs.length;
                try { b.click(); } catch (e) { errs.push(`${id} click: ${e.message}`); }
                await new Promise((r) => setTimeout(r, 2));
                const label = (b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
                if (errs.length > n0) bad.push(`${id} [${label}] threw: ${errs.slice(n0).join(' ; ')}`);
                else if (SAYS_SAVE.test(label) && before === JSON.stringify(t.md) + JSON.stringify(t.cfg)) bad.push(`${id} [${label}] changed nothing`);
            }
        }
        el.remove();
    }
    dom.window.removeEventListener('error', onErr);
    process.off('unhandledRejection', onRej);
    assert.deepEqual(bad, []);
});
