// 🎮 미트볼 순간 inside 미트볼 (4.26): it used to be a separate extension; now it ships in the moment/ folder and 🛍 마켓
// gets it and takes it away. Nothing of it is loaded until it is wanted and 미트볼 is on.
//   cfg().moment: true (받음) · false (지움). Not set yet: whatever the separate extension was set to (its own switch),
//   so a person who used it keeps it, and everyone else starts without it.
// When the separate 「미트볼 순간」 extension is still installed, it keeps running on its own and this one stays off
// (two of them would both stop the story), and 마켓 says how to remove the separate one.
import { cfg, saveCfg, ctx } from './host.js';

export const MOMENT = { id: 'moment', icon: '🎮', name: '미트볼 순간', color: '#e76f51', cost: 'tap',
    desc: '소설이 흘러가다 내가 답하거나 고를 순간(대화 · 문자 · 통화 · 갈림길 · 주사위)이 오면 창이 떠요. 세부 설정은 실리태번 확장 설정의 「🎮 미트볼 순간」에 있어요.' };

let M = null;
const load = async () => (M ??= await import('../../moment/index.js'));

export function wanted() {
    const c = cfg();
    if (typeof c.moment !== 'boolean') {
        let was = false;
        try { was = ctx().extensionSettings?.meatball_moment?.on === true; } catch (e) { /* none */ }
        c.moment = was; saveCfg();
    }
    return c.moment;
}
// the separate extension's settings row is on the page (ours carries data-mb4-bundled)
export const separate = () => { try { const el = document.getElementById('mbm-settings'); return !!el && el.dataset.mb4Bundled !== '1'; } catch (e) { return false; } };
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
    cfg().moment = !!on; saveCfg();
    return sync();
}
