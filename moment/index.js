// 🎮 미트볼 순간, shipped inside 미트볼 (4.26). Not an extension of its own any more: 미트볼's 🛍 마켓 gets it (start) and
// takes it away (stop). Nothing here runs until 「받기」; after 「지우기」 nothing is left on the page (no listeners, no
// stylesheet, no settings row, nothing in the prompt). Its settings stay where they always were (extension_settings.meatball_moment),
// so a person who used the separate 「미트볼 순간」 extension keeps every choice.
import { cfg, saveCfg } from './src/cfg.js';
const ctx = () => globalThis.SillyTavern.getContext();

let mod = null, running = false;
const load = async () => (mod ??= await import('./src/moment.js'));
const changed = () => { saveCfg(); mod?.settingsChanged(); };

// the separate 「미트볼 순간」 extension (0.19 or older) is installed: its settings row is on the page and is not ours
export const separate = () => { const el = document.getElementById('mbm-settings'); return !!el && el.dataset.mb4Bundled !== '1'; };
export const isRunning = () => running;

function mountSettings() {
    const box = document.getElementById('extensions_settings2') ?? document.getElementById('extensions_settings');
    if (!box || document.getElementById('mbm-settings')) return;
    box.insertAdjacentHTML('beforeend', `<div id="mbm-settings" class="extension_settings" data-mb4-bundled="1"><div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header"><b>🎮 미트볼 순간</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
        <div class="inline-drawer-content">
            <small>😼 미트볼 › 🛍 마켓에서 받고 지워요. 지우면 AI에 아무것도 보내지 않아요.</small>
            <small>소설이 흘러가다가 내가 답하거나 고를 순간이 오면 창이 떠요.</small>
            <label class="checkbox_label"><input type="checkbox" data-mbm="talk"><span>💬 대화 — 누가 나한테 말을 걸 때</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="text"><span>📱 문자 — 폰으로 연락이 올 때</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="choice"><span>🔀 갈림길 — 내가 정해야 할 때</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="call"><span>📞 통화 — 전화가 올 때</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="roll"><span>🎲 주사위 — 실패할 수도 있는 걸 해 볼 때 (결과는 주사위가 정해요)</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="gift"><span>🎁 대화 중에 가방의 물건 건네기 (미트볼이 켜져 있을 때만)</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="warm"><span>💗 분위기 — 내 말에 상대 마음이 움직이는 게 보여요</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="cut"><span>✂ 다 써진 답에서 대사 골라 끼어들기 단추 (❗ 표시만일 때는 안 보여요)</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="react"><span>😊 반응 — 답 밑 「반응 ▾」에서 골라요 (고른 반응으로 다음 답이 이어져요, AI 추가 호출 없음). 미트볼콘 그림은 미트볼 마켓의 「🐱 미트볼 콘팩」을 받았을 때 같이 나와요</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="ask"><span>순간이 오면 먼저 물어보기 (끄면 창이 바로 열려요)</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="hud"><span>📊 상태 화면 단추 (미트볼이 켜져 있을 때만)</span></label>
            <label class="checkbox_label"><input type="checkbox" data-mbm="note"><span>🧾 순간이 끝난 답 밑에 바뀐 것 한 줄 남기기 (미트볼이 켜져 있을 때만)</span></label>
            <div class="flex-container alignItemsCenter"><span>얼마나 자주</span>
                <select data-mbm="freq" class="text_pole" style="width:auto"><option value="mark">❗ 표시만 (멈추지 않아요)</option><option value="rare">중요한 순간만 멈춤</option><option value="often">그럴 때마다 멈춤</option></select></div>
            <small>❗ 표시만: 답은 끝까지 다 써지고, 끼어들 만한 곳에 ❗가 생겨요. 누르면 거기서부터 내 차례예요.</small>
            <div class="flex-container alignItemsCenter"><span>창에 뜨는 말</span>
                <select data-mbm="lang" class="text_pole" style="width:auto"><option value="ko">한국어로</option><option value="story">이야기와 같은 말로</option><option value="en">English</option><option value="ja">日本語</option></select></div>
            <div class="flex-container alignItemsCenter"><span>순간에 쓸 모델</span>
                <select data-mbm="profile" class="text_pole" style="width:auto"><option value="">지금 쓰는 모델 그대로</option></select></div>
            <small>대화 · 문자 · 통화의 주고받는 턴과 선택지만 이 모델이 써요(연결 프로필). 끝난 뒤 이야기를 이어 쓰는 건 늘 지금 쓰는 모델이에요.</small>
            <div class="flex-container alignItemsCenter"><span>대화 한 번에 최대</span>
                <select data-mbm="max" class="text_pole" style="width:auto"><option value="0">제한 없음</option><option value="3">3턴</option><option value="4">4턴</option><option value="6">6턴</option><option value="8">8턴</option><option value="12">12턴</option></select></div>
            <div class="flex-container alignItemsCenter"><span>순간이 끝난 뒤 쉬는 답 수</span>
                <select data-mbm="cool" class="text_pole" style="width:auto"><option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></div>
            <small>제한 없음: 내가 끝내거나 상대가 자연스럽게 끝낼 때까지 이어져요. 길어질수록 턴마다 보내는 글(지금까지의 대화)이 늘어요.</small>
            <small>대화 · 문자는 턴마다 AI를 한 번 불러요. 끝나면 같은 답에 이어서 써요 (내 메시지로 따로 들어가지 않아요).</small>
        </div></div></div>`);
    const s = cfg();
    const prof = box.querySelector('#mbm-settings [data-mbm="profile"]');
    const fill = () => { const cur = cfg().profile || ''; prof.length = 1; for (const p of ctx().extensionSettings?.connectionManager?.profiles ?? []) prof.add(new Option(p.name ?? p.id, p.id)); prof.value = [...prof.options].some((o) => o.value === cur) ? cur : ''; };
    fill(); prof.addEventListener('focus', fill); prof.addEventListener('mousedown', fill);
    for (const el of box.querySelectorAll('#mbm-settings [data-mbm]')) {
        const k = el.dataset.mbm, num = k === 'max' || k === 'cool';
        if (el.type === 'checkbox') el.checked = !!s[k]; else el.value = String(s[k]);
        el.addEventListener('change', () => {
            s[k] = el.type === 'checkbox' ? el.checked : num ? Number(el.value) : el.value;
            changed();
        });
    }
}

// -> '' when it runs, else why not ('separate': the separate extension is installed and runs on its own)
export async function start() {
    if (running) return '';
    if (separate()) return 'separate';
    running = true;
    cfg().on = true; saveCfg();
    mountSettings();
    try { (await load()).boot(); } catch (e) { running = false; console.error('[meatball] moment start', e); return 'error'; }
    if (!running) mod?.shutdown();   // 「지우기」 came while it was loading
    return '';
}
export function stop() {
    if (!running) return;
    running = false;
    cfg().on = false; saveCfg();
    try { mod?.shutdown(); } catch (e) { console.warn('[meatball] moment stop', e); }
    document.querySelector('#mbm-settings[data-mb4-bundled="1"]')?.remove();
}
