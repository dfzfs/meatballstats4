// 🐱 마스코트 창 (4.22): opened by a tap on the face in 「나」. Pick the everyday expression from 🐱 미트볼 콘팩 (when it is
// installed), install or remove the pack, and 「내 그림 올리기」 — one picture per mood (평소 · 기쁨 · 시무룩 · 잠), which
// then comes before the pack. Pictures are made small in the browser (128px, webp or png) and kept in the extension's
// settings as data: addresses; nothing is uploaded anywhere. With no pack and no picture: the cat line icon.
import { cfg, saveCfg } from '../st/host.js';
import { esc } from '../core/text.js';
import { li } from './lico.js';
import { IMG, picTag } from './ico.js';

export const SIZE = 128, MAX_FILE = 8 * 1024 * 1024, MAX_DATA = 120 * 1024;
// a picture file -> a small square data: address (cover-cropped to SIZE). Browser only.
export async function shrink(file, size = SIZE) {
    if (!file || !/^image\//.test(file.type ?? '')) throw new Error('type');
    if (file.size > MAX_FILE) throw new Error('big');
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('read')); i.src = url; });
        const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h);
        if (!side) throw new Error('read');
        const c = document.createElement('canvas'); c.width = c.height = size;
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.drawImage(img, (w - side) / 2, Math.max(0, (h - side) / 2 - (h > w ? (h - side) * 0.25 : 0)), side, side, 0, 0, size, size);   // (a tall picture: a little above the middle, where the face usually is)
        let out = c.toDataURL('image/webp', 0.86);
        if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/png');
        if (out.length > MAX_DATA) out = c.toDataURL('image/webp', 0.6);
        return out;
    } finally { URL.revokeObjectURL(url); }
}
// keep one picture (or take it away with ''). -> was it kept
export function setPic(M, mood, data) {
    if (!data) { delete M.pics[mood]; saveCfg(); return true; }
    if (typeof data !== 'string' || !/^data:image\/(webp|png|jpeg);base64,/.test(data) || data.length > MAX_DATA) return false;
    M.pics[mood] = data; saveCfg();
    return true;
}
// ctx: { P: the panel module, pack: { on, set(on) }, toast, redraw, shrink? (tests) }
export function draw(body, ctx) {
    const P = ctx.P, M = P.mascotCfg(), packOn = ctx.pack.on, now = P.moodNow(), cur = P.mascotPic(now);
    const mine = P.MOODS.filter(([k]) => M.pics[k]).length;
    const say = cur.kind === 'mine' ? '내 그림을 쓰고 있어요' : cur.kind === 'pack' ? '미트볼 콘팩 얼굴이에요' : '고양이 선 그림이에요 (콘팩도 내 그림도 없을 때)';
    body.innerHTML = `<div class="mb4-masc">
        <section class="mb4-masc-now"><span class="mb4-masc-big">${P.mascot(56, now)}</span><div><b>지금 ${esc(P.MOODS.find(([k]) => k === now)?.[1] ?? '평소')}</b><small>${say}</small><small>좋은 일이 생기면 기쁨, 나쁜 일이면 시무룩, 밤에는 잠으로 바뀌어요.</small></div></section>
        <section class="mb4-card" data-faces><h5 class="mb4-card-h">평소 표정 <small>${packOn ? '콘팩에서 골라요' : '콘팩을 받으면 고를 수 있어요'}</small></h5>
            ${packOn ? `<div class="mb4-facegrid">${P.PACK_FACES.map(([k, name]) => `<button class="mb4-facecell${(M.idle || 'idle') === k ? ' on' : ''}" data-face="${k}" aria-pressed="${(M.idle || 'idle') === k}"><span class="mb4-ava mb4-ava-pack" style="--s:40px">${picTag(`${IMG}mascot_${k}.webp`, 40, '', 'mb4-mascot')}</span><small>${name}</small></button>`).join('')}</div>${mine ? '<p class="mb4-hint">내 그림을 올린 기분은 그 그림이 먼저 나와요.</p>' : ''}` : `<div class="mb4-masc-cat"><span class="mb4-ava mb4-ava-cat" style="--s:40px">${li('cat', 24)}</span><small>지금은 고양이 선 그림만 나와요.</small></div>`}
            <div class="mb4-packrow"><span>${li('cat', 13)} <b>미트볼 콘팩</b> <small>${packOn ? '받았어요' : '아직 없어요 · AI와 상관없어요'}</small></span><button class="mb4-pillbtn${packOn ? '' : ' on'}" data-pack="${packOn ? 0 : 1}">${packOn ? '지우기' : '받기'}</button></div></section>
        <section class="mb4-card" data-mine><h5 class="mb4-card-h">${li('image-plus', 13)} 내 그림 올리기 <small>기분마다 한 장 · 콘팩보다 먼저 나와요</small></h5>
            <div class="mb4-upgrid">${P.MOODS.map(([k, name]) => `<div class="mb4-upcell" data-mood="${k}"><label class="mb4-inv-s up${M.pics[k] ? ' has' : ' empty'}" title="${name} 그림 올리기">${M.pics[k] ? `<img src="${esc(M.pics[k])}" alt="${name}" width="48" height="48">` : li('upload', 16)}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-up="${k}" hidden></label><small>${name}</small>${M.pics[k] ? `<button class="mb4-linkbtn" data-unpic="${k}">지우기</button>` : ''}</div>`).join('')}</div>
            <p class="mb4-hint">올린 그림은 128px로 줄여서 이 브라우저의 미트볼 설정에만 넣어요(어디에도 보내지 않아요). 「평소」만 올려도 다른 기분에 그 그림이 나와요.</p></section>
    </div>`;
    body.querySelectorAll('[data-face]').forEach((b) => b.addEventListener('click', () => { M.idle = b.dataset.face; saveCfg(); ctx.redraw(); }));
    body.querySelector('[data-pack]')?.addEventListener('click', (e) => { ctx.pack.set(e.currentTarget.dataset.pack === '1'); ctx.redraw(); });
    body.querySelectorAll('[data-unpic]').forEach((b) => b.addEventListener('click', () => { setPic(M, b.dataset.unpic, ''); ctx.redraw(); }));
    body.querySelectorAll('[data-up]').forEach((inp) => inp.addEventListener('change', async () => {
        const f = inp.files?.[0]; if (!f) return;
        try {
            const data = await (ctx.shrink ?? shrink)(f);
            if (!setPic(M, inp.dataset.up, data)) throw new Error('big');
            ctx.toast('그림을 넣었어요.');
        } catch (e) { ctx.toast(e?.message === 'big' ? '그림이 너무 커요. 8MB보다 작은 그림으로 해 주세요.' : e?.message === 'type' ? '그림 파일(png · jpg · webp)만 돼요.' : '그림을 읽지 못했어요.', 'warning'); }
        ctx.redraw();
    }));
}
