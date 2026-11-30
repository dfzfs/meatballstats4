// «켜 볼래요?»: counted by code from the newest replies; only for apps that are off and not waved away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { src } from './harness.mjs';

test('money keeps coming up while 💰 is off: suggested; on or waved away: not', async () => {
    const { suggest } = await import(src('core/suggest.js'));
    const texts = ['라떼는 4500원이었다.', '도윤이 웃었다.', '하루는 지갑을 열어 돈을 셌다.', '계산은 내일 하기로 했다.', '창밖에 비가 왔다.'];
    assert.deepEqual(suggest(texts, () => false), { id: 'wallet', what: '돈 이야기', hits: 3 });
    assert.equal(suggest(texts, (id) => id === 'wallet'), null);
    assert.equal(suggest(texts, () => false, { wallet: true }), null);
    assert.equal(suggest(texts.slice(0, 2), () => false), null, 'too few replies to tell');
});
