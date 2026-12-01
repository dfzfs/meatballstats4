// 🎮 미트볼 순간 inside 미트볼 (4.26): it used to be a separate extension; now it ships in the moment/ folder and 🛍 마켓
// gets it and takes it away. Nothing of it is loaded until it is wanted and 미트볼 is on.
//   cfg().momentGot: true (받음) · false / not set (안 받음 — the default for everyone; nothing of it is loaded or shown).
// When the separate 「미트볼 순간」 extension is still installed, it keeps running on its own and this one stays off
// (two of them would both stop the story), and 마켓 says how to remove the separate one.
import { cfg, saveCfg } from './host.js';

export const MOMENT = { id: 'moment', icon: '🎮', name: '미트볼 순간', color: '#e76f51', cost: 'tap',
    desc: '소설이 흘러가다 내가 답하거나 고를 순간(대화 · 문자 · 통화 · 갈림길 · 주사위)이 오면 창이 떠요. 받은 뒤 「설정」에서 무엇이 뜰지 골라요.' };

let M = null;
const load = async () => (M ??= await import('../../moment/index.js'));

export const wanted = () => cfg().momentGot === true;
// the separate extension's settings row is on the page (the bundled one never puts a row there)
export const separate = () => { try { return !!document.getElementById('mbm-settings'); } catch (e) { return false; } };
// its settings page, drawn in 미트볼's window
export async function drawSettings(body, kit) { (await load()).drawSettings(body, kit); }
export const running = () => !!M?.isRunning?.();

// start or stop it to match: 미트볼 on and 미트볼 순간 got. -> '' | 'separate' | 'error'
export async function sync() {
    if (cfg().on === true && wanted()) {
        if (separate()) return 'separate';
        try { return await (await load()).start(); } catch (e) { console.error('[meatball] moment', e); return 'error'; }
    }
    M?.stop();
    return '';
}
export async function setMoment(on) {
    cfg().momentGot = !!on; saveCfg();
    return sync();
}
