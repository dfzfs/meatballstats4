// 👥 People: everyone the story has introduced, with one line on who they are. The main model is reminded
// only about the people who are in the scene right now. Ported from the third generation's name dictionary
// (two spellings of one person are merged; one-letter differences are offered as "merge?") and the second
// generation's person sheet (how people address each other).
import { clip } from '../core/text.js';
import { resolve, lookalikes } from '../core/names.js';
import { cueOr, slow } from '../core/cadence.js';
import { li } from '../ui/lico.js';
import { esc, card, person, empty, hint, acts, pill, closeness, foldRest, byHeart, foldUnder, SHOW_AT, face, faceIn, setFaces, FACE_PICKS } from '../ui/kit.js';
import * as PF from '../ui/pfaces.js';

const split = (v) => { const i = v.indexOf('='); return i < 0 ? [v.trim(), ''] : [v.slice(0, i).trim(), v.slice(i + 1).trim()]; };

export default {
    api: 1,
    id: 'people',
    name: '인물',
    icon: '👥',
    color: '#4d908e',
    cost: 'low',
    desc: '이야기에 나온 사람들을 한 줄 소개와 함께 모아 두고, 지금 장면에 있는 사람만 AI에 알려 줘요.',
    keys: [
        { id: 'call', line: 'call: A>B=what A calls B (name, nickname, title)', quote: true },
        { id: 'npc', line: 'npc: Name=who they are, a few words (a new person, or something new or changed about a known one)', quote: true },
        { id: 'gone', line: 'gone: Name=left the story for good | dead', quote: true },
        // NEXT-3: third-generation keys restored as their own items (v3 core/keys.js, surface rules 11 · 13 · 16)
        { id: 'know', line: 'know: Name=secret · news · identity just learned, with names (whose, about whom)', when: cueOr(/learn|found out|realiz|discover|knew|know|told|secret|truth|news|identity|reveal|알게|알아|비밀|정체|소식/i, (S) => Object.keys(S?.knows ?? {}).length > 0),
            rules: ['"know" is only a secret, news or an identity someone just learned. Not small actions.'] },
        { id: 'lie', line: 'lie: A>B=what A hides from or lies to B   (found out: A>B=-what)', quote: true, when: cueOr(/lie|lied|liar|hid|hide|hidden|pretend|secret|cover|deceiv|false|fake|didn.t tell|거짓|숨기|속이|모른 척|비밀/i, (S) => Object.keys(S?.lies ?? {}).length > 0),
            rules: ['lie, owe and role only when the text makes them clear. Never guess.'] },
        { id: 'owe', line: 'owe: A>B=what A owes B (debt, life, a weakness held) (settled: -what)', when: cueOr(/owe|debt|lend|lent|borrow|repay|pay (you|him|her|them) back|favou?r|saved (my|your|his|her) life|in your debt|leverage|빚|갚|빌려|은혜|신세|약점/i, (S) => Object.keys(S?.owes ?? {}).length > 0),
            rules: ['lie, owe and role only when the text makes them clear. Never guess.'] },
        { id: 'role', line: 'role: Name=position or status (when it changes or is first revealed)', when: slow({ every: 6, cue: /captain|chief|lord|lady|king|queen|prince|princess|boss|head|director|officer|knight|doctor|professor|promot|appoint|title|rank|직위|직책|신분|승진|임명/i }),
            rules: ['lie, owe and role only when the text makes them clear. Never guess.'] },
        { id: 'alias', line: 'alias: Name=other name', when: slow({ every: 6, cue: /call(ed)? me|known as|real name|nickname|also called|goes by|이름|별명|본명/i }) },
        { id: 'seed', line: 'seed: Name=small lasting thing about them   (a like, dislike, habit, fear or wish, the first time the text states it; one line at most)', quote: true, when: slow({ every: 4, cue: /like|love|hate|can.t stand|always|never|habit|afraid|fear|scared|wish|dream|favou?rite|좋아|싫어|버릇|습관|무서|소원|늘|항상/i }),
            rules: ['seed is for small personal things said in passing, not for secrets, plans or plot facts.'] },
    ],
    rules: ['"npc" is for people only, never places or groups. "gone" is not for someone who merely leaves the scene.'],
    // everyone another app names (in the scene, what they wear, how close they are) also gets a place in the list,
    // so the list keeps up with the story even when no new «npc» line is written. Reading only: nothing new is asked.
    watch: ['with', 'wear', 'body', 'mark', 'carry', 'pos', 'touch', 'move', 'feel', 'tie', 'refuse', 'yield', 'press', 'aside', 'lead'],
    start: () => ({ list: {}, calls: {}, knows: {}, lies: {}, owes: {}, roles: {}, seeds: {} }),
    // the reader sometimes names the person's own character «User» / «you»: never a separate person in the list
    check: ({ k, v }, env = {}) => { const [n, rest] = split(v); if ((k === 'npc' || k === 'gone') && (/^(?:\{\{user\}\}|user|you|the user|player|protagonist)$/i.test(n.trim()) || (env.user && n.trim().toLowerCase() === String(env.user).toLowerCase()))) return false; if (k === 'call') return n.includes('>') && !!rest && rest.length <= 40; if (k === 'lie' || k === 'owe') return /^[^>]+>[^>]+$/.test(n) && !!rest && n.length <= 80; if (['know', 'seed', 'role'].includes(k) && !rest) return false; return n.length > 0 && n.length <= 40; },   // (lie / owe need «A>B=…»; know / seed / role need «=…»)
    reduce(S, { k, v, i, q, watched }, env) {
        const alias = env?.store?.alias ?? {}, canon = (n) => resolve(Object.keys(S.list), n, alias) ?? n.trim();
        if (watched) {
            const me = String(env?.user ?? '').trim().toLowerCase();
            const ok = (n) => n && n.length <= 40 && !/^(?:\(?(?:none|nobody|no one|alone|empty)\)?|\{\{user\}\}|user|you|the user|me|나|너)$/i.test(n) && n.toLowerCase() !== me;
            const lhs = String(v).split('=')[0];
            const who = k === 'with' ? (String(v).trim().startsWith('-') ? [] : String(v).replace(/^\s*=/, '').split(/\s*[,，;/]\s*|\s+(?=[+-])/).filter((x) => !x.trim().startsWith('-')).map((x) => x.replace(/^\s*\+/, '').trim()))
                : k === 'tie' ? lhs.split(/\s*-\s*/) : lhs.split('>');
            for (const raw of who.map((x) => String(x).trim()).filter(ok)) {
                const name = canon(raw), P = (S.list[name] ??= { name, about: '', first: i, i, gone: '', seen: [] });
                P.i = Math.max(P.i ?? 0, i);
            }
            return;
        }
        S.calls ??= {};
        if (k === 'call') {
            const [lhs, rest] = split(v), [a, b] = lhs.split('>').map((x) => canon(x));
            if (a && b && a !== b) S.calls[`${a}>${b}`] = { v: clip(rest, 40), i };
            return;
        }
        for (const f of ['knows', 'lies', 'owes', 'roles', 'seeds']) S[f] ??= {};
        if (k === 'lie' || k === 'owe') {
            const [lhs, rest] = split(v), [a, b] = lhs.split('>').map((x) => canon(x)), off = /^[-−]/.test(rest), what = clip(rest.replace(/^[-−]\s*/, ''), 100);
            const box = k === 'lie' ? S.lies : S.owes, key = `${a}>${b}`;
            box[key] = (box[key] ?? []).filter((x) => x.v.toLowerCase() !== what.toLowerCase());
            if (off) { (box[key].done ??= []); } else box[key].push({ v: what, i, ...(q ? { q: clip(q, 120) } : {}) });
            if (!box[key].length) delete box[key];
            return;
        }
        if (k === 'know' || k === 'role' || k === 'alias' || k === 'seed') {
            const [raw2, rest] = split(v), who = canon(raw2), what = clip(rest, 100);
            if (k === 'alias') { const P = (S.list[who] ??= { name: who, about: '', first: i, i, gone: '', seen: [] }); if (what && !P.seen.includes(what)) P.seen.push(what); return; }
            if (k === 'role') { S.roles[who] = { v: what, i }; return; }
            const box = k === 'know' ? S.knows : S.seeds, L = (box[who] ??= []);
            if (!L.some((x) => x.v.toLowerCase() === what.toLowerCase())) L.push({ v: what, i, ...(q ? { q: clip(q, 120) } : {}) });
            if (L.length > 10) L.shift();
            return;
        }
        const [raw, rest] = split(v), name = canon(raw);
        // the person's own character is never a person in this list (older records may still name them)
        if ((k === 'npc' || k === 'gone') && env?.user && name.toLowerCase() === String(env.user).trim().toLowerCase()) return;
        const P = (S.list[name] ??= { name, about: '', first: i, i, gone: '', seen: [] });
        if (raw.trim() !== name && !P.seen.includes(raw.trim())) P.seen.push(raw.trim());   // other spellings, kept for the screen
        P.i = i;
        if (k === 'npc') {
            if (rest) { const a = clip(rest, 100); P.about = a; P.facts = [...(P.facts ?? []).filter((x) => x.toLowerCase() !== a.toLowerCase()), a].slice(-5); }
            P.gone = '';
        }
        else P.gone = clip(rest || 'gone', 40);
    },
    // 🗑 people the person removed by hand stay away until a newer reply names them again
    adjust(S, env) {
        const drop = (n) => {
            delete S.list[n];
            const has = (d) => d.split('>').includes(n);
            for (const f of ['calls', 'lies', 'owes']) for (const d of Object.keys(S[f] ?? {})) if (has(d)) delete S[f][d];
            for (const f of ['knows', 'seeds', 'roles']) if (S[f]) delete S[f][n];
        };
        for (const [n, at] of Object.entries(env.store?.hide ?? {})) { const P = S.list[n]; if (P && (P.i ?? -1) <= at) drop(n); }
        // 📌 고정: only the people on the list when it was locked (and those added by hand since) — nobody new joins
        const lock = env.store?.lock;
        if (lock?.on && Array.isArray(lock.names)) { const keep = new Set(lock.names); for (const n of Object.keys(S.list)) if (!keep.has(n)) drop(n); }
    },
    stateLines: (S, env) => { if (Array.isArray(env?.roster)) return [];   // the roster rule already names them
        const L = Object.values(S.list).filter((p) => !p.gone); return [`known people: ${L.length ? L.map((p) => p.name).join(', ') : '(none recorded)'}`]; },
    note(S, env) {
        const here = env.peek('scene')?.with ?? null;
        const notes = env.store.notes ?? {};
        const pick = Object.values(S.list).filter((p) => !p.gone && (here ? here.includes(p.name) : env.last - p.i <= 6)).slice(0, 5);
        // with a memory extension on, only what the person wrote by hand about someone goes
        if (env.share) { const mine = pick.filter((p) => notes[p.name]).map((p) => `${p.name}: ${notes[p.name]}.`); return mine.length ? { state: mine } : null; }
        const state = pick.filter((p) => p.about || notes[p.name]).map((p) => `${p.name}: ${[p.about, notes[p.name]].filter(Boolean).join('; ')}.`);
        // how the people on stage address each other (kept, so a nickname does not drift back to a full name)
        const names = new Set([...pick.map((p) => p.name), env.user].filter(Boolean));
        const calls = Object.entries(S.calls ?? {}).filter(([d]) => d.split('>').every((n) => names.has(n))).slice(0, 4).map(([d, c]) => `${d.split('>')[0]} calls ${d.split('>')[1]} "${c.v}"`);
        if (calls.length) state.push(`How they address each other: ${calls.join('; ')}.`);
        // technique 5: only for people present now
        const on = (n) => names.has(n);
        for (const [n, r] of Object.entries(S.roles ?? {})) if (on(n)) state.push(`${n}'s position: ${r.v}.`);
        for (const [n, L] of Object.entries(S.seeds ?? {})) if (on(n) && L.length) state.push(`${n}: ${L.slice(-3).map((x) => x.v).join('; ')}.`);
        for (const [n, L] of Object.entries(S.knows ?? {})) if (on(n) && L.length) state.push(`${n} knows: ${L.slice(-3).map((x) => x.v).join('; ')}.`);
        for (const [d, L] of Object.entries(S.lies ?? {})) { const [a, b] = d.split('>'); if (on(a) && on(b) && L.length) state.push(`${a} is hiding from ${b}: ${L.map((x) => x.v).join('; ')} (${b} does not know).`); }
        for (const [d, L] of Object.entries(S.owes ?? {})) { const [a, b] = d.split('>'); if ((on(a) || on(b)) && L.length) state.push(`${a} owes ${b}: ${L.map((x) => x.v).join('; ')}.`); }
        const gone = Object.values(S.list).filter((p) => p.gone && env.last - p.i <= 20).map((p) => p.name);
        if (gone.length) state.push(`No longer in the story (do not bring them back as present): ${gone.join(', ')}.`);
        return state.length ? { state } : null;
    },
    chip: ({ k, v }) => ({ know: `💡 ${split(v)[0]} 알게 됨`, lie: `🤥 ${split(v)[0].replace('>', '→')} 숨김`, owe: `🧾 ${split(v)[0].replace('>', '→')} 빚`, role: `🎖 ${split(v)[0]} ${split(v)[1]}`, alias: `🏷 ${split(v)[0]} = ${split(v)[1]}`, seed: `🌱 ${split(v)[0]} ${split(v)[1]}` }[k]) ?? (k === 'call' ? `🗣 ${split(v)[0].replace('>', '→')} 「${split(v)[1]}」` : k === 'npc' ? `👤 ${split(v)[0]}` : `🕊 ${split(v)[0]}`),
    widget(S) {
        const L = Object.values(S.list).filter((p) => !p.gone).sort((a, b) => b.i - a.i).slice(0, 4);
        return L.length ? `<div class="mb4-people">${L.map((p) => person(p.name, p.about)).join('')}</div>` : '';
    },
    css: `.mb4-facepick { margin: 0 0 10px; } .mb4-facepick > small { display: block; margin-bottom: 4px; color: var(--sub); } .mb4-facepick .mb4-chips { gap: 4px; } .mb4-facepick .mb4-opt { min-width: 36px; padding: 4px 6px; font-size: 18px !important; line-height: 1.2; }`,
    render(el, api) {
        const S = api.state(), st = api.store, here = api.env.peek('scene')?.with ?? [];
        st.notes ??= {};
        // 4.27.1: one face per person for the whole card (🙂 얼굴, src/ui/pfaces.js); this chat's old picks move there once
        st.faces = st.faces && typeof st.faces === 'object' ? st.faces : {};
        try { if (Object.keys(st.faces).length && PF.adopt(st.faces)) api.save(); } catch (e) { /* kept where they were */ }
        setFaces(st.faces);
        const me = api.env.user;
        // 🙂 a face per person: picked here, shown everywhere (map pins, schedule, contacts, …)
        const facePick = (n) => { const p = PF.get(n); return `<div class="mb4-facepick"><small>얼굴 <span class="mb4-face">${faceIn(n)}</span></small><div class="mb4-chips">${FACE_PICKS.map((e) => `<button class="mb4-opt${p?.e === e ? ' on' : ''}" data-act="face" data-v="${esc(`${n}|${e}`)}" aria-label="${esc(e)}">${e}</button>`).join('')}</div><div class="mb4-btnrow"><input class="mb4-input mb4-short" data-face="${esc(n)}" maxlength="8" placeholder="다른 이모지" aria-label="${esc(n)} 이모지 직접 넣기"><button class="mb4-btn ghost sm" data-act="faceset" data-v="${esc(n)}">넣기</button>${p?.e ? `<button class="mb4-btn ghost sm" data-act="face" data-v="${esc(`${n}|`)}">↩ 이모지 빼기</button>` : ''}<button class="mb4-btn ghost sm" data-go="faces" data-fname="${esc(n)}">🖼 그림 ${p?.img ? '바꾸기' : '올리기'}</button></div></div>`; };
        st.alias = st.alias && typeof st.alias === 'object' ? st.alias : {};
        const near = closeness(api.env.peek('bonds'), api.env.peek('heart'), api.env.user);
        const showAt = Number(api.env.peekStore?.('heart')?.showAt) || SHOW_AT;
        // only people who matter: in the scene now, or 💗 애정 at the bar (the rest folded); without 💗 the closest 8
        const listOf = (rows) => { const sp = byHeart(rows.map(([n]) => n), api.env.peek('heart'), api.env.user, here, showAt); if (!sp) return foldRest(rows.map(([, h]) => h)); const H = Object.fromEntries(rows); return foldUnder(sp.shown.map((n) => H[n]), sp.rest.map((n) => H[n]), showAt); };
        const q = String(st._q ?? '').trim().toLowerCase();
        const L = Object.values(S.list).filter((p) => !q || [p.name, p.about, ...(p.seen ?? [])].some((x) => String(x ?? '').toLowerCase().includes(q))).sort((a, b) => (here.includes(b.name) - here.includes(a.name)) || (near(b.name) - near(a.name)) || b.i - a.i);
        const calls = (n) => Object.entries(S.calls ?? {}).filter(([d]) => d.startsWith(`${n}>`) || d.endsWith(`>${n}`)).map(([d, c]) => `<span class="mb4-chip">${esc(d.replace('>', ' → '))} 「${esc(c.v)}」</span>`).join('');
        const merge = lookalikes(L.map((p) => p.name)).filter(([a, b]) => !st.alias[b.toLowerCase()] && !st.alias[a.toLowerCase()]);
        const mine = me ? `<details class="mb4-card" ${st._myface ? 'open' : ''} data-myface><summary><span class="mb4-face">${faceIn(me)}</span> 내 얼굴 <small>${esc(me)}</small></summary>${facePick(me)}</details>` : '';
        // 📌 고정 명단: who is tracked at all. Everyone the records know is listed (hidden ones too); a tick brings them back whole.
        const C = api.env.cast, rost = C?.on ? C.names() : null, everyone = rost ? [...new Set([...rost, ...C.known()])] : [];
        const lockRow = rost
            ? `<section class="mb4-card mb4-roster" data-roster><h5 class="mb4-card-h">${li('pin', 13)} 고정 명단 <small>${rost.length}명만 기록해요</small></h5>
                <div class="mb4-rost">${everyone.filter((n) => api.env.onRoster(n)).map((n) => `<label class="mb4-rost-i"><input type="checkbox" data-act="rost" data-v="${esc(n)}" checked><span>${esc(n)}</span></label>`).join('') || '<small>아직 아무도 없어요</small>'}</div>
                ${rost.length > 3 ? `<div class="mb4-btnrow"><button class="mb4-btn ghost sm" data-act="rmain" title="지금 장면에 있는 사람과 최근에 본 사람 순으로 3명만 남기고 나머지는 숨겨요. 숨긴 사람은 다시 체크하면 적어 둔 게 돌아와요.">주요 인물 3명만 남기기</button></div>` : ''}
                <div class="mb4-btnrow"><input class="mb4-input" data-f="rname" maxlength="40" placeholder="이름 더하기 (예: 미루)" aria-label="명단에 더할 이름"><button class="mb4-btn ghost" data-act="radd">더하기</button></div>
                <p class="mb4-hint">체크한 사람만 읽고 · 적고 · 보여 줘요. 새 이름은 저절로 늘지 않아요. 체크를 풀면 맨 아래 「📦 안 쓰는 이름」으로 가요. 지워지지 않아서, 거기서 되돌리면 적어 둔 게 그대로 돌아와요. <button class="mb4-linkbtn" data-act="rostoff">끄기 (새 이름 자동 추가)</button></p></section>`
            : `<section class="mb4-card mb4-roster" data-roster><label class="mb4-sw"><span><b>고정 명단</b><small>꺼져 있어요: 이야기에 나온 이름이 전부 저절로 늘어요. 켜면 고른 사람만 기록해요.</small></span><input type="checkbox" data-act="roston"><i></i></label></section>`;
        el.innerHTML = lockRow + mine + (Object.keys(S.list).length > 6 || q ? `<input class="mb4-input" data-act="q" placeholder="🔍 이름 · 소개로 찾기" value="${esc(st._q ?? '')}" style="margin-bottom:8px">` : '') + (merge.length ? card('🔀 같은 사람인가요?', merge.slice(0, 4).map(([a, b]) => `<div class="mb4-row"><span class="mb4-row-v">${esc(a)} · ${esc(b)}</span><button class="mb4-btn ghost sm" data-act="merge" data-v="${esc(`${b}|${a}`)}">하나로</button></div>`).join(''), 'warn') : '')
            + (L.length ? listOf(L.map((p) => [p.name, card('', `
            ${person(p.name, p.about || '아직 소개가 없어요', `${here.includes(p.name) ? pill('지금 여기', 'good') : ''}${p.gone ? pill('떠남', 'bad') : ''}`)}
            ${p.seen?.length ? `<p class="mb4-hint">다르게 적힌 이름: ${esc(p.seen.join(', '))}</p>` : ''}
            ${(p.facts ?? []).length > 1 ? `<div class="mb4-row"><span class="mb4-row-k">📜 전에 적힌 것</span><span class="mb4-row-v">${esc(p.facts.slice(0, -1).reverse().join(' · '))}</span></div>` : ''}
            ${Number.isFinite(api.env.last) && Number.isFinite(p.i) ? `<p class="mb4-hint">마지막으로 적힌 때: ${api.env.last - p.i <= 0 ? '방금 답' : `${api.env.last - p.i}메시지 전`}</p>` : ''}
            ${S.roles?.[p.name] ? `<div class="mb4-row"><span class="mb4-row-k">🎖 직위</span><span class="mb4-row-v">${esc(S.roles[p.name].v)}</span></div>` : ''}
            ${S.seeds?.[p.name]?.length ? `<div class="mb4-row"><span class="mb4-row-k">🌱 취향 · 버릇</span><span class="mb4-row-v">${esc(S.seeds[p.name].map((x) => x.v).join(' · '))}</span></div>` : ''}
            ${S.knows?.[p.name]?.length ? `<div class="mb4-row"><span class="mb4-row-k">💡 알게 된 것</span><span class="mb4-row-v">${esc(S.knows[p.name].map((x) => x.v).join(' · '))}</span></div>` : ''}
            ${Object.entries(S.lies ?? {}).filter(([d]) => d.startsWith(`${p.name}>`)).map(([d, L]) => `<div class="mb4-row"><span class="mb4-row-k">🤥 ${esc(d.split('>')[1])}에게 숨김</span><span class="mb4-row-v">${esc(L.map((x) => x.v).join(' · '))}</span></div>`).join('')}
            ${Object.entries(S.owes ?? {}).filter(([d]) => d.startsWith(`${p.name}>`)).map(([d, L]) => `<div class="mb4-row"><span class="mb4-row-k">🧾 ${esc(d.split('>')[1])}에게 빚 · 은혜</span><span class="mb4-row-v">${esc(L.map((x) => x.v).join(' · '))}</span></div>`).join('')}
            ${calls(p.name) ? `<div class="mb4-chips" style="margin:6px 0">${calls(p.name)}</div>` : ''}
            <input class="mb4-input" data-act="memo" data-v="${esc(p.name)}" maxlength="120" placeholder="내 메모 (AI도 같이 봐요)" value="${esc(st.notes[p.name] ?? '')}">
            <details class="mb4-card mb4-edcard" style="margin-top:8px"><summary>✏️ 직접 고치기 · 얼굴</summary>
                ${facePick(p.name)}
                <label class="mb4-label">소개<input class="mb4-input" data-pf="about" data-n="${esc(p.name)}" maxlength="100" value="${esc(p.about ?? '')}"></label>
                <label class="mb4-label">직위 · 신분<input class="mb4-input" data-pf="role" data-n="${esc(p.name)}" maxlength="60" value="${esc(S.roles?.[p.name]?.v ?? '')}"></label>
                <label class="mb4-label">취향 · 버릇 더하기<input class="mb4-input" data-pf="seed" data-n="${esc(p.name)}" maxlength="80" placeholder="예: 단 걸 싫어함"></label>
                <label class="mb4-label">다른 이름 더하기<input class="mb4-input" data-pf="alias" data-n="${esc(p.name)}" maxlength="40" placeholder="별명 · 본명"></label>
                <div class="mb4-btnrow"><input class="mb4-input" data-pf="callto" data-n="${esc(p.name)}" maxlength="40" placeholder="누구를"><input class="mb4-input" data-pf="callas" data-n="${esc(p.name)}" maxlength="40" placeholder="뭐라고 부르나"></div>
                <div class="mb4-btnrow"><button class="mb4-btn" data-act="pfix" data-v="${esc(p.name)}">고치기</button><button class="mb4-btn ghost" data-act="hide" data-v="${esc(p.name)}">🗑 지우기</button><button class="mb4-btn ghost" data-act="gone" data-v="${esc(p.name)}">${p.gone ? '↩ 돌아왔어요' : '👋 이야기에서 떠남'}</button></div>
            </details>`)])) : empty('👥', '아직 만난 사람이 없어요', '명단에 있는 사람이 이야기에 나오면 여기 생겨요'))
            + card('＋ 사람 더하기', `<div class="mb4-btnrow"><input class="mb4-input" data-f="nname" maxlength="40" placeholder="이름"><input class="mb4-input" data-f="nabout" maxlength="100" placeholder="어떤 사람"><button class="mb4-btn ghost" data-act="padd">넣기</button></div>`)
            + card('🔀 이름 합치기', `${Object.keys(st.alias).length ? Object.entries(st.alias).map(([k, v]) => `<div class="mb4-row"><span class="mb4-row-v">${esc(k)} → ${esc(v)}</span><button class="mb4-x" data-act="unalias" data-v="${esc(k)}" aria-label="풀기">✕</button></div>`).join('') : ''}
                <div class="mb4-btnrow"><input class="mb4-input" data-f="from" maxlength="40" placeholder="다른 이름 (예: 별명)"><input class="mb4-input" data-f="to" maxlength="40" placeholder="원래 이름"><button class="mb4-btn ghost" data-act="alias">합치기</button></div>`)
            // 4.27.4 📦 안 쓰는 이름: everyone who is only in the records now — off the 고정 명단, or deleted — in ONE folded box at the bottom
            + ((() => {
                const offR = rost ? everyone.filter((n) => !api.env.onRoster(n)) : [], del = Object.keys(st.hide ?? {}).filter((n) => !st.hideQuiet?.[n] && !offR.includes(n));
                if (!offR.length && !del.length) return '';
                const item = (n, back, tag) => `<span class="mb4-idle-i"><span class="mb4-face">${faceIn(n)}</span><span class="mb4-idle-n">${esc(n)}${tag ? `<small>${tag}</small>` : ''}</span><button class="mb4-idle-b" data-go="faces" data-fname="${esc(n)}" title="${esc(n)}: 기록은 그대로 두고 얼굴만 정하기" aria-label="${esc(n)} 얼굴만 정하기">🙂</button><button class="mb4-idle-b" ${back} title="${esc(n)}: 다시 기록하기" aria-label="${esc(n)} 다시 기록하기">↩</button></span>`;
                return `<details class="mb4-card mb4-idle" data-idle ${st._idle ? 'open' : ''}><summary>📦 안 쓰는 이름 <b>${offR.length + del.length}</b><small>기록만 남아 있어요</small></summary>
                    <div class="mb4-idle-list">${offR.map((n) => item(n, `data-act="rback" data-v="${esc(n)}"`, '')).join('')}${del.map((n) => item(n, `data-act="unhide" data-v="${esc(n)}"`, '지움')).join('')}</div>
                    ${hint('🙂 기록은 그대로 두고 얼굴만 정해요 · ↩ 다시 기록해요 (적어 둔 게 돌아와요)')}
                    ${del.length ? '<div class="mb4-btnrow"><button class="mb4-btn ghost sm" data-act="hideclear">🧹 「지움」 이름 치우기</button></div>' : ''}</details>`;
            })())
            + hint('소개는 AI 답에서 읽어 와요. 대소문자 · 조사 · 「간호사 벨」=「벨」처럼 같은 사람은 저절로 합쳐요. 한 글자만 다른 이름은 위에서 물어봐요.');
        const save = () => { api.save(); api.redraw(); };
        el.querySelector('[data-myface]')?.addEventListener('toggle', (e) => { st._myface = e.currentTarget.open; });
        el.querySelector('[data-idle]')?.addEventListener('toggle', (e) => { st._idle = e.currentTarget.open; });
        const setFace = (n, e) => { if (!n) return; delete st.faces[n]; if (!PF.set(n, { e: e || '' })) api.toast('글자 말고 이모지를 넣어 주세요.'); save(); };
        acts(el, {
            face: (v) => { const i = v.lastIndexOf('|'); setFace(v.slice(0, i), v.slice(i + 1)); },
            faceset: (n) => { const box = [...el.querySelectorAll('[data-face]')].find((x) => x.dataset.face === n), t = String(box?.value ?? '').trim(); if (!t) { api.toast('이모티콘을 넣어 주세요.'); return; } if (/[<>"'&]/.test(t) || /^[\p{L}\p{N}\s]+$/u.test(t)) { api.toast('글자 말고 이모티콘을 넣어 주세요.'); return; } setFace(n, [...t].slice(0, 4).join('')); },
            q: (_v, inp) => { st._q = inp.value.trim(); api.redraw(); },
            memo: (_v, inp) => { st.notes[inp.dataset.v] = inp.value.trim(); api.save(); },
            merge: (v) => { const [from, to] = v.split('|'); st.alias[from.toLowerCase()] = to; save(); },
            alias: () => { const from = (el.querySelector('[data-f="from"]').value ?? '').trim(), to = (el.querySelector('[data-f="to"]').value ?? '').trim(); if (from && to && from !== to) { st.alias[from.toLowerCase()] = to; save(); } },
            unalias: (k) => { delete st.alias[k]; save(); },
            hide: (n) => { if (st.hideQuiet) delete st.hideQuiet[n]; (st.hide ??= {})[n] = Math.max(api.env.last ?? 0, S.list[n]?.i ?? 0); api.toast(`${n}을(를) 목록에서 지웠어요.`); save(); },
            unhide: (n) => { if (st.hide) delete st.hide[n]; if (st.hideQuiet) delete st.hideQuiet[n]; save(); },
            hideclear: () => { st.hideQuiet ??= {}; for (const n of Object.keys(st.hide ?? {})) st.hideQuiet[n] = 1; api.toast('지운 사람 목록을 비웠어요.'); save(); },
            pfix: (n) => {
                const g = (k) => String(el.querySelector(`[data-pf="${k}"][data-n="${CSS.escape(n)}"]`)?.value ?? '').trim(), P = S.list[n] ?? {};
                let did = 0;
                if (g('about') && g('about') !== (P.about ?? '')) did += api.fix('npc', `${n}=${g('about')}`) ? 1 : 0;
                if (g('role') && g('role') !== (S.roles?.[n]?.v ?? '')) did += api.fix('role', `${n}=${g('role')}`) ? 1 : 0;
                if (g('seed')) did += api.fix('seed', `${n}=${g('seed')}`) ? 1 : 0;
                if (g('alias')) did += api.fix('alias', `${n}=${g('alias')}`) ? 1 : 0;
                if (g('callto') && g('callas')) did += api.fix('call', `${n}>${g('callto')}=${g('callas')}`) ? 1 : 0;
                if (did) api.toast('고쳤어요.');
            },
            gone: (n) => { if (S.list[n]?.gone) api.fix('npc', `${n}=${S.list[n].about || 'back in the story'}`); else api.fix('gone', `${n}=left the story for good`); },
            rost: (n, b) => { const cur = C.names(); C.set(b.checked ? [...cur, n] : cur.filter((x) => x !== n && resolve([x], n) == null)); api.toast(b.checked ? `${n}: 명단에 넣었어요. 적어 둔 게 돌아와요.` : `${n}: 숨겼어요. 지워지지 않고, 다시 체크하면 돌아와요.`); api.redraw(); },
            // 4.25 a roster made before the three-person start (everyone the story had named): keep the main ones only
            rback: (n) => { C.set([...C.names(), n]); api.toast(`${n}: 명단에 넣었어요. 적어 둔 게 돌아와요.`); api.save(); api.redraw(); },
            rmain: () => {
                const cur = C.names(), char = String(api.env.char ?? '').trim();
                const rank = [char, ...here, ...L.map((p) => p.name)].filter(Boolean);
                const keep = [...new Set(rank.map((n) => cur.find((x) => resolve([x], n) != null)).filter(Boolean))].slice(0, 3);
                if (!keep.length) return;
                C.set(keep); api.toast(`${keep.join(' · ')}만 남겼어요. 나머지는 숨김이라, 다시 체크하면 적어 둔 게 돌아와요.`); api.redraw();
            },
            radd: () => { const n = String(el.querySelector('[data-f="rname"]')?.value ?? '').trim(); if (!n) { api.toast('이름을 적어 주세요.'); return; } C.add(n); api.redraw(); },
            rostoff: () => { C.toggle(false); api.toast('고정 명단을 껐어요. 새 이름이 다시 저절로 늘어요.'); api.redraw(); },
            roston: () => { C.toggle(true); api.toast('고정 명단을 켰어요.'); api.redraw(); },
            padd: () => { const n = String(el.querySelector('[data-f="nname"]')?.value ?? '').trim(), a = String(el.querySelector('[data-f="nabout"]')?.value ?? '').trim(); if (n && a) { C?.add?.(n); api.fix('npc', `${n}=${a}`); } else api.toast('이름과 어떤 사람인지 적어 주세요.'); },
            lock: (_v, b) => { st.lock = b.checked ? { on: true, names: Object.keys(S.list) } : { on: false, names: [] }; api.toast(b.checked ? `지금 ${Object.keys(S.list).length}명으로 고정했어요. 새 사람이 나와도 늘지 않아요.` : '고정을 풀었어요. 이야기에 나온 사람이 다시 저절로 늘어요.'); save(); },
        });
    },
};
