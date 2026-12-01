// «켜 볼래요?»: an app that is off, while the recent replies keep talking about what it keeps track of.
// Code only (words are counted, nothing is called). One suggestion at a time, and never one the person waved away.
const CUES = [
    ['wallet', '돈 이야기', /\d\s?원|돈을|값을|계산|지불|결제|지갑|월급|빚|\bcoins?\b|\bgold\b|\bmoney\b|\bpaid\b|\bpay\b|\bprice\b|\$\d/i],
    ['bag', '물건 이야기', /가방|주머니|챙겨 넣|건네받|건넨|선물|열쇠|\bbag\b|\bpocket|\bhanded\b|\bgift\b/i],
    ['look', '옷차림 이야기', /입고|입은|벗|갈아입|셔츠|치마|바지|코트|외투|드레스|\bwearing\b|\bdressed\b|\bshirt\b|\bcoat\b|\bdress\b/i],
    ['todo', '약속 이야기', /약속|내일|모레|다음 주|까지는|하기로|\bpromise|\btomorrow\b|\bnext week\b/i],
    ['bonds', '두 사람 사이 이야기', /손을 잡|끌어안|입을 맞|키스|고백|좋아해|사랑|질투|\bkiss|\bhug|\blove\b|\bconfess/i],
    ['life', '먹고 자는 이야기', /먹었|먹는다|마셨|배가 고|졸리|잠들|씻|샤워|\bate\b|\bhungry\b|\bslept\b|\bshower/i],
];
// texts: the newest replies (strings) · isOn(id) · skip: { id: true } waved away  ->  { id, what, hits } | null
export function suggest(texts = [], isOn = () => false, skip = {}, need = 3) {
    const L = texts.slice(-6);
    if (L.length < need) return null;
    let best = null;
    for (const [id, what, re] of CUES) {
        if (isOn(id) || skip?.[id]) continue;
        const hits = L.filter((t) => re.test(String(t))).length;
        if (hits >= need && (!best || hits > best.hits)) best = { id, what, hits };
    }
    return best;
}
