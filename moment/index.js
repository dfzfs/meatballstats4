// 🎮 미트볼 순간, shipped inside 미트볼 (4.26). Not an extension of its own any more: 미트볼's 🛍 마켓 gets it (start) and
// takes it away (stop). Nothing here runs until 「받기」, and nothing of it shows anywhere until then — no row in the
// application's extension settings either: its settings page lives in 미트볼's own window (drawSettings), like every app's.
// Its settings stay where they always were (extension_settings.meatball_moment), so the separate extension's choices carry over.
import { cfg, saveCfg } from './src/cfg.js';
const ctx = () => globalThis.SillyTavern.getContext();

let mod = null, running = false;
const load = async () => (mod ??= await import('./src/moment.js'));
const changed = () => { saveCfg(); mod?.settingsChanged(); };

// the separate 「미트볼 순간」 extension (0.19 or older) is installed: its settings row is on the page
export const separate = () => !!document.getElementById('mbm-settings');
export const isRunning = () => running;

const SW = [
    ['대화 · 문자 · 통화', [['talk', '💬 대화', '누가 나한테 말을 걸 때'], ['text', '📱 문자', '폰으로 연락이 올 때'], ['call', '📞 통화', '전화가 올 때']]],
    ['고르기 · 굴리기', [['choice', '🔀 갈림길', '내가 정해야 할 때'], ['roll', '🎲 주사위', '실패할 수도 있는 걸 해 볼 때 (결과는 주사위가 정해요)']]],
    ['대화 중에', [['opts', '💡 내 답 선택지', '대화 · 문자 · 통화에서 내가 할 말 세 개를 보여 줘요. 끄면 직접만 써요 (갈림길의 선택은 늘 보여요)'], ['gift', '🎁 물건 건네기', '🎒 가방에 있는 것'], ['crowd', '👥 단톡처럼 끼어들기', '대화에 그 자리의 다른 사람도 자유롭게 끼어들어요. 문자는 단톡방이 돼요 (통화는 그대로)'], ['warm', '💗 분위기', '내 말에 상대 마음이 움직이는 게 보여요'], ['cut', '✂ 대사 골라 끼어들기', '다 써진 답에서 (❗ 표시만일 때는 안 보여요)'], ['react', '😊 반응', '답 밑 「반응 ▾」에서 골라요. AI 추가 호출 없음 · 미트볼콘 그림은 🐱 미트볼 콘팩을 받았을 때']]],
    ['순간이 오면', [['ask', '먼저 물어보기', '끄면 창이 바로 열려요'], ['hud', '📊 상태 화면 단추', ''], ['note', '🧾 바뀐 것 한 줄', '순간이 끝난 답 밑에 남겨요']]],
];
const SEL = [
    ['freq', '얼마나 자주', [['mark', '❗ 표시만 (멈추지 않아요)'], ['rare', '중요한 순간만 멈춤'], ['often', '그럴 때마다 멈춤']], '❗ 표시만: 답은 끝까지 다 써지고, 끼어들 만한 곳에 ❗가 생겨요. 누르면 거기서부터 내 차례예요.'],
    ['lang', '창에 뜨는 말', [['ko', '한국어로'], ['story', '이야기와 같은 말로'], ['en', 'English'], ['ja', '日本語']], ''],
    ['profile', '순간에 쓸 모델', null, '대화 · 문자 · 통화의 주고받는 턴과 선택지만 이 모델이 써요(연결 프로필). 끝난 뒤 이야기를 이어 쓰는 건 늘 지금 쓰는 모델이에요.'],
    ['max', '대화 한 번에 최대', [['0', '제한 없음'], ['3', '3턴'], ['4', '4턴'], ['6', '6턴'], ['8', '8턴'], ['12', '12턴']], '제한 없음: 내가 끝내거나 상대가 자연스럽게 끝낼 때까지 이어져요. 길어질수록 턴마다 보내는 글이 늘어요.'],
    ['cool', '순간이 끝난 뒤 쉬는 답 수', [['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']], '대화 · 문자는 턴마다 AI를 한 번 불러요. 끝나면 같은 답에 이어서 써요.'],
];
const h = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// 미트볼's window draws this page (the same switches and boxes as every other app's settings). kit: 미트볼's ui kit.
export function drawSettings(body, kit) {
    const s = cfg();
    const profs = (() => { try { return ctx().extensionSettings?.connectionManager?.profiles ?? []; } catch (e) { return []; } })();
    const sw = (k, label, sub) => `<label class="mb4-sw"><span><b>${h(label)}</b>${sub ? `<small>${h(sub)}</small>` : ''}</span><input type="checkbox" data-mbm="${k}" ${s[k] ? 'checked' : ''}><i></i></label>`;
    const sel = ([k, label, list, hint]) => {
        const opts = list ?? [['', '지금 쓰는 모델 그대로'], ...profs.map((p) => [p.id, p.name ?? p.id])];
        const cur = String(s[k] ?? '');
        return `<label class="mb4-label">${h(label)}<select class="mb4-input" data-mbm="${k}">${opts.map(([v, t]) => `<option value="${h(v)}" ${String(v) === cur ? 'selected' : ''}>${h(t)}</option>`).join('')}</select></label>${hint ? kit.hint(hint) : ''}`;
    };
    body.innerHTML = `<p class="mb4-lead">소설이 흘러가다가 내가 답하거나 고를 순간이 오면 창이 떠요. 🛍 마켓에서 지우면 AI에 아무것도 보내지 않아요.</p>
        ${SW.map(([title, rows]) => kit.card(title, rows.map((r) => sw(...r)).join(''))).join('')}
        ${kit.card('얼마나 · 어떻게', SEL.map(sel).join(''))}`;
    body.querySelectorAll('[data-mbm]').forEach((el) => el.addEventListener('change', () => {
        const k = el.dataset.mbm, num = k === 'max' || k === 'cool';
        s[k] = el.type === 'checkbox' ? el.checked : num ? Number(el.value) : el.value;
        changed();
    }));
}

// -> '' when it runs, else why not ('separate': the separate extension is installed and runs on its own)
export async function start() {
    if (running) return '';
    if (separate()) return 'separate';
    running = true;
    cfg().on = true; saveCfg();
    try { (await load()).boot(); } catch (e) { running = false; try { mod?.shutdown(); } catch (x) { /* half started: take back what got in */ } console.error('[meatball] moment start', e); return 'error'; }
    if (!running) mod?.shutdown();   // 「지우기」 came while it was loading
    return '';
}
export function stop() {
    if (!running) return;
    running = false;
    cfg().on = false; saveCfg();
    try { mod?.shutdown(); } catch (e) { console.warn('[meatball] moment stop', e); }
}
