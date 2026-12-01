// Which line drawing a thing or a place gets, worked out from its name in code (never a model call).
// Pure: no DOM, no icon data — only names of drawings in the Lucide set (src/ui/lucide-all.js).
//   iconFor(name, 'item' | 'place', overrides) -> icon name ('package' / 'map-pin' when nothing fits)
//   searchIcons(query, allNames) -> icon names for the picker (Korean dictionary words and English icon names)
// Rows: [icon, 'words …'] — Korean and English, the longest word that fits wins. A one-letter Korean word (검, 빵, 집)
// only counts when the name IS that word or ends with it (장검, 단팥빵, 빵집).
export const ITEM_ROWS = [
    // food
    ['croissant', '빵 식빵 바게트 크루아상 크로와상 모닝빵 bread croissant baguette'], ['sandwich', '샌드위치 토스트 sandwich toast'], ['hamburger', '햄버거 버거 hamburger burger'],
    ['pizza', '피자 pizza'], ['cake-slice', '케이크 케익 조각케이크 타르트 cake tart'], ['cookie', '쿠키 과자 비스킷 크래커 cookie biscuit snack'], ['donut', '도넛 도너츠 donut doughnut'],
    ['candy', '사탕 캔디 젤리 캐러멜 카라멜 초콜릿 초콜렛 초코 candy jelly chocolate'], ['lollipop', '막대사탕 롤리팝 lollipop'], ['popsicle', '아이스크림 하드 빙수 아이스바 ice cream popsicle'],
    ['dessert', '푸딩 디저트 후식 마카롱 pudding dessert macaron'], ['apple', '사과 과일 apple fruit'], ['cherry', '체리 앵두 딸기 cherry strawberry'], ['grape', '포도 grape'],
    ['banana', '바나나 banana'], ['citrus', '귤 오렌지 레몬 유자 자몽 orange lemon citrus'], ['carrot', '당근 채소 야채 carrot vegetable'], ['salad', '샐러드 나물 salad'],
    ['soup', '국 찌개 수프 스프 탕 죽 국밥 라면 soup stew ramen'], ['bowl-chopsticks', '밥 덮밥 볶음밥 국수 우동 비빔밥 도시락 주먹밥 김밥 초밥 rice noodle sushi lunchbox'],
    ['beef', '고기 스테이크 소고기 돼지고기 육포 삼겹살 meat steak beef pork jerky'], ['drumstick', '치킨 닭고기 닭다리 통닭 chicken'], ['ham', '햄 소시지 베이컨 ham sausage bacon'],
    ['fish', '생선 물고기 회 fish'], ['shrimp', '새우 shrimp'], ['egg', '달걀 계란 egg'], ['nut', '견과 땅콩 호두 아몬드 밤 nut peanut almond'], ['bean', '콩 원두 bean'],
    ['wheat', '밀 밀가루 곡식 쌀 wheat flour grain'], ['popcorn', '팝콘 popcorn'], ['utensils', '수저 숟가락 젓가락 포크 식기 음식 먹을거리 식량 spoon fork chopsticks food meal'],
    ['cooking-pot', '냄비 솥 pot'], ['chef-hat', '요리 레시피 recipe'],
    // drinks
    ['coffee', '커피 라테 라떼 아메리카노 코코아 핫초코 차 홍차 녹차 찻잔 머그 머그컵 coffee latte tea cocoa mug'], ['cup-soda', '음료 음료수 주스 콜라 사이다 탄산 에이드 스무디 버블티 juice soda cola drink'],
    ['glass-water', '물 생수 물컵 컵 water glass'], ['milk', '우유 두유 milk'], ['beer', '맥주 beer ale'], ['wine', '와인 포도주 wine'], ['bottle-wine', '술 소주 위스키 술병 병 럼 liquor whiskey bottle'],
    ['martini', '칵테일 cocktail martini'], ['amphora', '항아리 단지 도자기 jar amphora'],
    // clothes
    ['shirt', '옷 셔츠 티셔츠 블라우스 스웨터 니트 후드 후드티 교복 유니폼 제복 잠옷 조끼 상의 원피스 드레스 코트 재킷 자켓 외투 겉옷 망토 가운 한복 shirt tshirt sweater hoodie uniform dress coat jacket cloak'],
    ['sport-shoe', '신발 운동화 구두 부츠 슬리퍼 샌들 장화 shoes sneakers boots slippers'], ['footprints', '양말 스타킹 socks'], ['hat-glasses', '변장 변장도구 가발 disguise wig'],
    ['hard-hat', '모자 헬멧 안전모 hat cap helmet'], ['glasses', '안경 선글라스 glasses sunglasses'], ['ribbon', '리본 머리끈 머리띠 목도리 스카프 넥타이 ribbon scarf tie'],
    ['hand', '장갑 gloves'], ['handbag', '핸드백 손가방 파우치 handbag purse pouch'], ['backpack', '가방 배낭 책가방 백팩 backpack bag'], ['luggage', '캐리어 여행가방 짐 luggage suitcase'],
    ['briefcase', '서류가방 briefcase'], ['spool', '실 바늘 반짇고리 thread needle'], ['venetian-mask', '가면 마스크 탈 mask'],
    // accessories
    ['gem', '보석 반지 귀걸이 목걸이 팔찌 다이아 루비 사파이어 진주 펜던트 브로치 장신구 액세서리 악세서리 gem ring earring necklace bracelet jewel pendant'],
    ['crown', '왕관 티아라 crown tiara'], ['watch', '손목시계 watch'], ['clock', '시계 회중시계 clock'], ['alarm-clock', '알람 자명종 알람시계 alarm'], ['hourglass', '모래시계 hourglass'],
    ['perfume-bottle', '향수 perfume'], ['mirror-round', '거울 손거울 mirror'], ['umbrella', '우산 양산 umbrella'], ['wallet', '지갑 wallet'], ['brush', '빗 솔 붓 화장품 립스틱 brush comb lipstick makeup'],
    // documents
    ['mail', '편지 봉투 초대장 엽서 러브레터 letter envelope invitation postcard'], ['scroll', '두루마리 양피지 계약서 족보 scroll contract parchment'],
    ['file-text', '서류 문서 종이 보고서 진단서 이력서 증명서 허가증 document paper report'], ['notebook', '공책 노트 일기 일기장 수첩 다이어리 notebook diary journal'], ['book', '책 소설 교과서 사전 만화책 잡지 book novel textbook'],
    ['book-open', '마법서 성경 악보 grimoire'], ['newspaper', '신문 전단 전단지 newspaper flyer'], ['sticky-note', '쪽지 메모 포스트잇 메모지 note memo sticky'], ['map', '지도 약도 map'],
    ['ticket', '표 티켓 입장권 승차권 영수증 쿠폰 복권 ticket coupon'], ['receipt', '영수증 계산서 receipt bill'], ['id-card', '신분증 학생증 사원증 명함 면허증 여권 출입증 id passport license'],
    ['credit-card', '카드 신용카드 체크카드 교통카드 card'], ['image', '사진 그림 초상화 엽서사진 photo picture portrait'], ['stamp', '도장 인장 stamp seal'], ['certificate', '상장 졸업장 자격증 certificate'],
    ['pen', '펜 볼펜 만년필 깃펜 pen'], ['pencil', '연필 샤프 색연필 pencil'], ['ruler', '자 ruler'], ['scissors', '가위 scissors'], ['palette', '물감 팔레트 palette paint'], ['clipboard', '클립보드 차트 clipboard'],
    // keys, tech
    ['key', '열쇠 키 카드키 마스터키 key'], ['lock', '자물쇠 잠금 lock padlock'], ['smartphone', '폰 핸드폰 휴대폰 스마트폰 전화기 phone smartphone cellphone'], ['laptop', '노트북컴퓨터 랩탑 컴퓨터 laptop computer'],
    ['tablet', '태블릿 패드 tablet'], ['headphones', '헤드폰 이어폰 헤드셋 headphones earphones'], ['camera', '카메라 사진기 camera'], ['radio', '라디오 무전기 radio'], ['tv', '텔레비전 티비 tv'],
    ['usb', '유에스비 메모리 usb'], ['battery', '배터리 건전지 보조배터리 battery'], ['plug', '충전기 플러그 charger plug'], ['cable', '케이블 전선 cable'], ['gamepad-2', '게임기 게임패드 gamepad console'],
    ['cassette-tape', '테이프 카세트 녹음기 tape cassette'], ['disc-3', '음반 레코드 시디 cd record'], ['mic', '마이크 mic microphone'], ['flashlight', '손전등 랜턴 flashlight lantern'], ['lamp', '등 램프 등불 lamp'],
    // weapons-ish props
    ['sword', '검 칼 장검 단검 대검 도검 일본도 카타나 레이피어 sword blade katana dagger'], ['swords', '쌍검 swords'], ['pocket-knife', '주머니칼 나이프 과도 식칼 커터 커터칼 knife'],
    ['axe', '도끼 axe'], ['bow-arrow', '활 화살 석궁 bow arrow'], ['shield', '방패 shield'], ['crosshair', '총 권총 소총 엽총 탄약 총알 gun pistol rifle bullet ammo'], ['bomb', '폭탄 수류탄 화약 다이너마이트 bomb grenade'],
    ['hammer', '망치 해머 hammer'], ['wand-sparkles', '지팡이 마법봉 완드 스태프 wand staff'], ['pickaxe', '곡괭이 pickaxe'], ['shovel', '삽 shovel'], ['wrench', '렌치 스패너 wrench'],
    ['drill', '드릴 drill'], ['toolbox', '공구 공구함 도구 연장 tool toolbox'], ['link', '사슬 쇠사슬 밧줄 로프 끈 줄 수갑 chain rope'], ['anvil', '모루 쇳덩이 anvil'], ['fishing-rod', '낚싯대 낚시 fishing'],
    // medical
    ['pill', '약 알약 감기약 진통제 수면제 해열제 영양제 비타민 pill medicine painkiller vitamin'], ['syringe', '주사 주사기 백신 syringe injection'], ['bandage', '붕대 반창고 밴드 거즈 bandage plaster'],
    ['briefcase-medical', '구급상자 구급함 응급키트 first aid'], ['thermometer', '체온계 온도계 thermometer'], ['stethoscope', '청진기 stethoscope'], ['flask-conical', '물약 포션 독 독약 해독제 시약 엘릭서 potion poison elixir flask'],
    ['droplet', '연고 오일 기름 잉크 향유 oil ink ointment'],
    // money, valuables
    ['coins', '동전 금화 은화 코인 coin'], ['banknote', '돈 지폐 현금 수표 돈뭉치 용돈 money cash bill'], ['trophy', '트로피 우승컵 trophy'], ['medal', '메달 훈장 medal'], ['gift', '선물 선물상자 gift present'],
    // nature, animals
    ['flower-2', '꽃 꽃다발 장미 튤립 꽃송이 화분 flower bouquet rose'], ['clover', '클로버 네잎클로버 clover'], ['leaf', '잎 나뭇잎 약초 허브 풀 leaf herb'], ['sprout', '새싹 씨앗 모종 seed sprout'],
    ['feather', '깃털 feather'], ['shell', '조개 조개껍데기 소라 shell'], ['bone', '뼈 bone'], ['skull', '해골 skull'], ['paw-print', '강아지 고양이 애완동물 pet'], ['egg', '알'],
    ['mountain', '돌 돌멩이 광석 원석 수정 stone rock ore crystal'], ['flame', '성냥 라이터 횃불 양초 초 불씨 match lighter torch candle'], ['snowflake', '얼음 눈송이 ice'],
    // play, music
    ['dices', '주사위 dice'], ['playing-cards', '트럼프 화투 타로 카드덱 playing cards tarot'], ['puzzle', '퍼즐 puzzle'], ['guitar', '기타 guitar'], ['piano', '피아노 건반 piano'], ['drum', '북 드럼 drum'],
    ['guitar', '악기 피리 플루트 바이올린 오르골 flute violin'], ['whistle', '호루라기 whistle'], ['bell', '종 방울 bell'], ['balloon', '풍선 balloon'], ['party-popper', '폭죽 party'],
    ['rabbit', '인형 토끼인형 곰인형 봉제인형 plush doll teddy'], ['origami', '종이학 종이접기 origami'], ['dumbbell', '아령 덤벨 dumbbell'], ['volleyball', '공 축구공 농구공 야구공 ball'],
    // household
    ['bed', '이불 베개 담요 blanket pillow'], ['bath', '수건 타월 towel'], ['soap-dispenser-droplet', '비누 샴푸 세제 soap shampoo'], ['toothbrush', '칫솔 치약 toothbrush'], ['spray-can', '스프레이 향초 spray'],
    ['box', '상자 박스 함 box'], ['archive', '보관함 서랍 archive'], ['package', '소포 택배 꾸러미 package parcel'], ['paper-bag', '봉지 쇼핑백 종이봉투 paper bag'], ['trash', '쓰레기 trash'],
    ['compass', '나침반 compass'], ['telescope', '망원경 telescope'], ['binoculars', '쌍안경 binoculars'], ['magnet', '자석 magnet'], ['tent', '텐트 천막 tent'], ['cigarette', '담배 시가 cigarette'],
    ['fuel', '휘발유 연료 fuel'], ['motorbike', '자전거 bike bicycle'], ['car', '차키 자동차 car'], ['sparkles', '부적 마법 마력 유물 성물 charm amulet relic magic'], ['ghost', '저주 유령 curse'],
];
export const PLACE_ROWS = [
    ['house', '집 자택 자취방 원룸 아파트 주택 저택 본가 오두막 숙소 거처 home house apartment cottage'], ['bed', '방 침실 내방 기숙사 침대 여관방 객실 bedroom dorm room'], ['sofa', '거실 응접실 라운지 휴게실 living room lounge'],
    ['cooking-pot', '부엌 주방 kitchen'], ['bath', '욕실 화장실 목욕탕 온천 사우나 bathroom bath spa'], ['door-open', '현관 입구 문 복도 로비 출입구 entrance hall lobby corridor'],
    ['school', '학교 교실 학원 강의실 교무실 고등학교 중학교 초등학교 아카데미 school classroom academy'], ['university', '대학 대학교 캠퍼스 강당 university campus'], ['library', '도서관 서재 서점 책방 library bookstore study'],
    ['hospital', '병원 의원 응급실 병실 진료소 보건실 의무실 요양원 hospital clinic infirmary'], ['pill', '약국 pharmacy'],
    ['coffee', '카페 찻집 다방 커피숍 cafe tea house'], ['croissant', '빵집 베이커리 제과점 bakery'], ['utensils', '식당 음식점 레스토랑 밥집 분식 분식집 급식실 구내식당 주막 restaurant diner cafeteria'],
    ['beer', '술집 주점 선술집 바 펍 포차 호프 tavern bar pub'], ['store', '가게 상점 편의점 마트 매장 잡화점 구멍가게 shop store mart'], ['shopping-bag', '시장 장터 백화점 쇼핑몰 상가 market mall'],
    ['flower-2', '꽃집 화원 flower shop'], ['scissors', '미용실 이발소 salon barber'], ['shirt', '옷가게 양장점 의상실 세탁소 boutique tailor laundry'],
    ['building', '회사 사무실 빌딩 건물 오피스 본사 지사 office building company'], ['briefcase', '회의실 작업실 스튜디오 studio meeting room'], ['factory', '공장 작업장 제작소 factory workshop'],
    ['warehouse', '창고 헛간 차고 warehouse garage barn'], ['landmark', '은행 관청 시청 구청 법원 박물관 미술관 bank city hall court museum gallery'], ['siren', '경찰서 파출소 소방서 police fire station'],
    ['hotel', '호텔 여관 모텔 여인숙 숙박 hotel inn motel'], ['church', '교회 성당 예배당 수도원 church chapel cathedral'], ['castle', '성 궁 왕궁 궁전 성채 요새 castle palace fortress'],
    ['tower-control', '탑 망루 감시탑 tower'], ['lighthouse', '등대 lighthouse'], ['anchor', '항구 부두 선착장 포구 harbor port dock pier'], ['ship', '배 선박 유람선 갑판 선실 ship deck boat'], ['sailboat', '요트 돛단배 sailboat yacht'],
    ['waves-horizontal', '바다 해변 바닷가 해안 강 강가 강변 호수 연못 개울 냇가 sea beach river lake pond'], ['trees', '숲 수풀 삼림 숲속 forest woods'], ['tree-pine', '공원 정원 뜰 마당 화단 식물원 park garden yard'],
    ['mountain', '산 언덕 고개 절벽 동굴 봉우리 mountain hill cliff cave'], ['tree-palm', '섬 열대 해수욕장 island'], ['wheat', '밭 논 농장 들판 초원 목장 farm field meadow ranch'], ['tent', '야영지 캠프 캠핑장 천막 camp'],
    ['road', '길 거리 골목 도로 큰길 사거리 광장 street road alley square plaza'], ['bridge', '다리 육교 bridge'], ['train-front', '역 기차역 지하철 전철 승강장 station subway train'], ['bus', '정류장 버스 터미널 bus stop terminal'],
    ['plane', '공항 비행기 airport'], ['car', '주차장 차 차안 택시 parking car taxi'], ['fuel', '주유소 gas station'], ['theater', '극장 공연장 무대 오페라 theater stage'], ['film', '영화관 film cinema'],
    ['mic', '노래방 karaoke'], ['gamepad-2', '오락실 피시방 arcade'], ['dumbbell', '체육관 헬스장 도장 수련장 훈련장 gym dojo training'], ['trophy', '경기장 운동장 연병장 stadium field arena'],
    ['ferris-wheel', '놀이공원 유원지 축제 amusement park festival'], ['swords', '전장 전쟁터 투기장 결투장 battlefield'], ['skull', '묘지 무덤 감옥 지하감옥 던전 graveyard prison dungeon'],
    ['flask-conical', '연구소 실험실 연금술 lab laboratory'], ['telescope', '옥상 전망대 천문대 rooftop observatory'], ['flame', '대장간 모닥불 화로 forge campfire'], ['sparkles', '신전 사원 절 신사 제단 temple shrine altar'],
    ['crown', '알현실 왕좌 throne'], ['disc-3', '무도회장 연회장 클럽 ballroom club'], ['paw-print', '동물원 마구간 외양간 zoo stable'], ['snowflake', '설원 빙판 snowfield'], ['sun', '사막 desert'], ['cloud', '하늘 구름 sky'],
    ['rocket', '우주 우주선 space'], ['dices', '도박장 카지노 casino'], ['gavel', '재판소 법정 courtroom'], ['graduation-cap', '졸업식 입학식'], ['baby', '유치원 보육원 고아원 kindergarten orphanage'],
];

// ── names ──
// Korean particles that trail a name («열쇠를», «검은» is left alone: only tried when the bare word is not found)
const JOSA = ['으로', '에서', '에게', '한테', '이랑', '까지', '부터', '을', '를', '이', '가', '은', '는', '의', '와', '과', '랑', '도', '에', '로'];
// «낡은 열쇠 ×2» · «사과 (3)» · «빵 2개» · «3 potions» -> the name alone, lower case, spaces kept single
export function plain(name) {
    return String(name ?? '').normalize('NFC').toLowerCase()
        .replace(/\|.*$/s, '')                                         // «| from 도윤»
        .replace(/[\p{Extended_Pictographic}️‍]/gu, ' ')
        .replace(/\s*[x×*]\s*\d+\s*$/i, '').replace(/\s*[(（\[]\s*\d+\s*(?:개|장|병|권|자루|벌|켤레|알|ea)?\s*[)）\]]\s*$/i, '')
        .replace(/\s*\d+\s*(?:개|장|병|권|자루|벌|켤레|알|송이|조각|봉지|잔|ea|pcs?)\s*$/i, '').replace(/^\s*\d+\s+/, '')
        .replace(/[「」『』"'“”‘’.,!?~·]/g, ' ').replace(/\s+/g, ' ').trim();
}
export const keyOf = (name) => plain(name).replace(/\s+/g, '');
const isKo = (s) => /[가-힣]/.test(s);
const table = (rows) => rows.flatMap(([icon, words]) => words.split(' ').filter(Boolean).map((w) => [w.toLowerCase(), icon])).sort((a, b) => b[0].length - a[0].length);
const T = { item: table(ITEM_ROWS), place: table(PLACE_ROWS) };
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function hit(text, rows) {
    const flat = text.replace(/\s+/g, ''), words = text.split(' ');
    for (const [w, icon] of rows) {
        if (isKo(w)) {
            if (w.length === 1) { if (words.some((x) => x === w || (x.length <= 4 && x.endsWith(w)))) return icon; }
            else if (flat.includes(w)) return icon;
        } else if (new RegExp(`(^|[^a-z])${escRe(w)}(s|es)?($|[^a-z])`).test(text)) return icon;
    }
    return '';
}
// («검을» -> «검»: a one-letter word only before 을/를; «종이» is never read as «종» + 이)
const stripJosa = (text) => { for (const j of JOSA) if (text.endsWith(j) && text.length > j.length + (j === '을' || j === '를' ? 0 : 1)) return text.slice(0, -j.length); return ''; };
export const FALLBACK = { item: 'package', place: 'map-pin' };
// overrides: { keyOf(name): iconName } (the person's own picks, remembered per name)
export function iconFor(name, kind = 'item', overrides = null) {
    const k = kind === 'place' ? 'place' : 'item', key = keyOf(name);
    if (overrides && key && typeof overrides[key] === 'string' && overrides[key]) return overrides[key];
    const text = plain(name);
    if (!text) return FALLBACK[k];
    const rows = k === 'place' ? [...T.place] : T.item, bare = stripJosa(text);
    return hit(text, rows) || (bare && hit(bare, rows)) || FALLBACK[k];
}
// The picker: Korean dictionary words and English icon names. -> up to `max` icon names, the best first.
export function searchIcons(query, allNames = [], max = 60) {
    const q = String(query ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!q) return [];
    const out = new Map(), add = (icon, score) => { if (!out.has(icon) || out.get(icon) < score) out.set(icon, score); };
    for (const [w, icon] of [...T.item, ...T.place]) { if (w === q) add(icon, 100); else if (w.includes(q) || (q.length >= 2 && q.includes(w) && w.length >= 2)) add(icon, 60 - Math.abs(w.length - q.length)); }
    const dash = q.replace(/\s+/g, '-');
    if (/^[a-z0-9 -]+$/.test(q)) for (const n of allNames) { if (n === dash) add(n, 90); else if (n.startsWith(dash)) add(n, 50 - n.length / 10); else if (n.includes(dash)) add(n, 30 - n.length / 10); }
    const known = allNames.length ? new Set(allNames) : null;
    return [...out.entries()].filter(([n]) => !known || known.has(n)).sort((a, b) => b[1] - a[1]).slice(0, max).map(([n]) => n);
}
export const WORD_COUNT = { item: T.item.length, place: T.place.length };
