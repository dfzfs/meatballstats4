// 🛡 Continuity guard: was the note kept? The reader, in the same call that reads the reply, also says when the reply
// contradicts what was already recorded (someone absent speaks, clothes that were taken off are back on, money that
// is not there is spent). A slip is shown under the reply, counted, and — if the person wants — set right in the
// next reply with one line. No call of its own: one more key in the reading.
import { clip, quoteOk } from '../core/text.js';
import { esc, card, hint, empty, acts, pill } from '../ui/kit.js';

const reroll = (env) => env.gen === 'swipe' || env.gen === 'regenerate';
const fresh = (S, env) => (S?.slips ?? []).filter((x) => x.i === (env.last ?? -1));

export default {
    api: 1,
    id: 'guard',
    name: '어긋남 지킴이',
    icon: '🛡',
    color: '#5c7cfa',
    cost: 'low',
    desc: 'AI 답이 적어 둔 것과 어긋나면(없는 사람이 말함, 벗은 옷을 입고 있음, 없는 돈을 씀) 잡아내고, 다음 답에서 조용히 바로잡게 해요.',
    keys: [{
        id: 'slip', quote: true,
        line: 'slip: a continuity error — the NEW reply writes something as if it had always been so, against [CURRENT STATE] (who or what, and what the state says), written in the language of the text',
        rules: [
            'Continuity check, before any other line: for the time of day, the place, who is present, clothes, wounds, money and belongings, compare the reply with [CURRENT STATE]. If the reply TELLS the change happening (someone arrives or leaves, hours pass, they walk somewhere, change clothes, pay), record the change with its own key as usual. If the reply simply writes it another way as though it had been so all along (it is night in the state and the reply has midday sun with no time passing; someone not present has "been sitting there"; clothes recorded one way are described another way with no change of clothes), that is a continuity error: write one slip line for it with a quote, and do NOT record that contradicting value with its own key. Never from <user>. When unsure whether the change was told, no slip. Three slip lines at most.',
        ],
    }],
    start: () => ({ slips: [] }),
    // the proof has to be in the reply's own words (not in the person's message)
    check: ({ v, q }, env) => String(v).trim().length >= 4 && String(v).length <= 200 && (env.reply == null || !q || quoteOk(q, env.reply)),
    reduce(S, { v, q, i }) { S.slips.push({ v: clip(v, 160), q: clip(q, 120), i }); if (S.slips.length > 40) S.slips.shift(); },
    note(S, env) {
        if (env.cfg.tell === false) return null;
        const L = fresh(S, env).slice(0, 2);
        if (!L.length) return null;
        const what = L.map((x) => x.v).join('; ');
        return { now: [reroll(env)
            ? `Continuity: the version being rewritten contradicted the story notes (${what}). This version keeps to the notes.`
            : `Continuity: the previous reply contradicted the story notes (${what}). The notes are right: go on from them in this reply, quietly — no apology, no explaining the mistake, no rewinding the scene.`] };
    },
    hud: (S, env) => (fresh(S, env).length ? ['⚠ 어긋남'] : []),
    chip: ({ v }) => `⚠ ${clip(v, 30)}`,
    widget: (S) => (S.slips.length ? `<div class="mb4-row"><span class="mb4-row-k">🛡 잡은 어긋남</span><span class="mb4-row-v">${S.slips.length}번</span></div>` : ''),
    render(el, api) {
        const S = api.state(), env = api.env, now = fresh(S, env), L = S.slips.slice().reverse();
        el.innerHTML = `<div class="mb4-hero mb4-center"><div class="mb4-hero-n">${now.length ? '⚠' : '🛡'}</div><div class="mb4-big">${now.length ? '방금 답이 기록과 어긋났어요' : '방금 답은 기록과 맞아요'}</div><small>지금까지 잡은 어긋남 ${S.slips.length}번</small></div>
        ${now.length ? card('방금 답', `${now.map((x) => `<div class="mb4-quote"><b>${esc(x.v)}</b>${x.q ? `<q>${esc(x.q)}</q>` : ''}</div>`).join('')}
            <div class="mb4-btnrow"><button class="mb4-btn sm" data-act="redo">↻ 이 답 다시 뽑기</button>${api.cfg.tell === false ? '' : pill('다음 답에서 바로잡으라고 알려요', 'good')}</div>`) : ''}
        ${L.length ? card('📜 잡은 기록', L.slice(0, 20).map((x) => `<div class="mb4-quote"><small class="mb4-dim">#${x.i}</small> ${esc(x.v)}${x.q ? `<q>${esc(x.q)}</q>` : ''}</div>`).join('')) : empty('🛡', '아직 잡은 게 없어요', '답이 기록과 어긋나면 여기 쌓여요')}
        <label class="mb4-sw"><span><b>다음 답에서 바로잡게 알리기</b><small>어긋난 답 바로 다음 답에만 한 줄이 가요. 끄면 표시만 해요.</small></span><input type="checkbox" data-act="tell" ${api.cfg.tell === false ? '' : 'checked'}><i></i></label>
        ${hint('답을 읽을 때 한 줄을 더 물어봐요(호출은 늘지 않아요). 잘못 잡았으면 답 밑 ⚠ 딱지를 눌러 「이 줄 빼기」를 하면 돼요.')}`;
        acts(el, {
            tell: (_v, b) => { api.cfg.tell = b.checked; api.save(); api.redraw(); },
            redo: () => { if (!api.regen?.()) api.toast('마지막 답을 다시 뽑아 주세요.'); },
        });
    },
};
