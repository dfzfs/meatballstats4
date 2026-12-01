// Icons as pictures (img/apps, img/items, img/icons). The emoji stays as the fallback: no picture for that app,
// the picture fails to load, or the setting 「아이콘」 is on 이모지 (then no picture is requested at all).
import { cfg } from '../st/host.js';
import { esc } from '../core/text.js';

const V = '4.21.0';   // bumped with the pictures, so a browser never keeps showing an older drawing
const BASE = (() => { try { return new URL('../../img/', import.meta.url).href; } catch (e) { return ''; } })();
const APPS = new Set('album bonds calendar choices contacts custom dice director echo fate fortune group guard heart helper hypno life look lore map memo mind music news people record scene schedule secrets stats todo touch twist wallet bag'.split(' '));
const GLYPH = { '💰': 'cash', '🎒': 'bag', '📌': 'todo', '💗': 'heart', '🎁': 'gift', '💬': 'talk', '🎯': 'choice' };
// item words (Korean and English) -> item_<name>.png; the longest word wins
const ITEM_WORDS = {
    apple: '사과 apple', book: '책 book', bread: '빵 bread', cake: '케이크 cake', camera: '카메라 camera', candy: '사탕 candy', card: '카드 card',
    clock: '시계 clock watch', coffee: '커피 coffee', cookie: '쿠키 cookie', croissant: '크루아상 croissant', dress: '원피스 드레스 dress',
    envelope: '편지 봉투 letter envelope', flashlight: '손전등 flashlight', flowers: '꽃 flower', glasses: '안경 glasses', hammer: '망치 hammer',
    hat: '모자 hat', icecream: '아이스크림 ice cream', jacket: '재킷 자켓 jacket coat', key: '열쇠 key', milk: '우유 milk', necklace: '목걸이 necklace',
    notebook: '공책 노트 notebook', pen: '펜 pen', pencil: '연필 pencil', perfume: '향수 perfume', plush: '인형 plush doll', potion: '물약 potion',
    riceball: '주먹밥 riceball', rope: '밧줄 로프 rope', sandwich: '샌드위치 sandwich', scarf: '목도리 스카프 scarf', scissors: '가위 scissors',
    sneakers: '운동화 sneakers', socks: '양말 socks', stickynote: '포스트잇 sticky', tshirt: '티셔츠 t-shirt tshirt', umbrella: '우산 umbrella', wrench: '렌치 스패너 wrench',
};
const WORDS = Object.entries(ITEM_WORDS).flatMap(([id, w]) => w.split(' ').map((x) => [x, id])).sort((a, b) => b[0].length - a[0].length);
const ITEMS = new Set(Object.keys(ITEM_WORDS));

export const picsOn = () => { try { return cfg().icons !== 'emoji'; } catch (e) { return true; } };
export const itemId = (name) => { const t = String(name ?? '').toLowerCase(); const w = WORDS.find(([x]) => t.includes(x)); return w ? w[1] : ''; };
export const hasPic = (a) => !!a && picsOn() && APPS.has(a.id);

let wired = false;
function wire() {
    if (wired || typeof document === 'undefined') return;
    wired = true;
    // a picture that cannot load turns back into its emoji (load errors do not bubble, so listen while capturing)
    document.addEventListener('error', (e) => { const t = e.target; if (t?.classList?.contains('mb4-pic')) t.replaceWith(document.createTextNode(t.dataset.emo || '📦')); }, true);
}
const img = (path, px, emo) => { wire(); return `<img class="mb4-pic" src="${BASE}${path}?v=${V}" ${px ? `width="${px}" height="${px}" ` : ''}alt="" loading="lazy" draggable="false" data-emo="${esc(emo)}">`; };

// any picture with a text fallback (a face that cannot load turns into the first letter, and so on)
export const picTag = (src, px, emo, cls = '') => { wire(); return `<img class="mb4-pic${cls ? ` ${cls}` : ''}" src="${esc(src)}" ${px ? `width="${px}" height="${px}" ` : ''}alt="" loading="lazy" draggable="false" data-emo="${esc(emo)}">`; };
export const IMG = BASE;

// an app's icon: the picture when there is one, else its emoji (px 0: the stylesheet sizes it)
export function iconEl(app, px = 18, fallback = '') {
    if (hasPic(app)) return img(`apps/app_${app.id}.png`, px, app.icon ?? '📦');
    return app?.icon ?? fallback;
}
// an item's picture (HUD bag, chips); '' when none fits
export const itemEl = (name, px = 16) => { const id = picsOn() ? itemId(name) : ''; return id && ITEMS.has(id) ? img(`items/item_${id}.png`, px, '🎒') : ''; };
// a label under a reply: «💰 +300» -> picture + words, only for emoji that have a drawing
export function chipHtml(text, appId, appIcon, px = 16) {
    const s = String(text ?? '');
    if (!picsOn()) return esc(s);
    const m = s.match(/^(❓ )?(\p{Extended_Pictographic}️?)\s?(.*)$/su);
    if (!m) return esc(s);
    const [, hold = '', lead, rest] = m;
    let pic = '';
    if (lead === '🎒') pic = itemEl(rest.replace(/^[+−-]\s*/, ''), px) || img('icons/icon_bag.png', px, lead);
    else if (lead === appIcon && APPS.has(appId)) pic = img(`apps/app_${appId}.png`, px, lead);
    else if (GLYPH[lead]) pic = img(`icons/icon_${GLYPH[lead]}.png`, px, lead);
    return pic ? `${esc(hold)}${pic}${esc(rest)}` : esc(s);
}
