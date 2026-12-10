// ⚙️ 내 취향 · 항상 넣을 프롬프트 — 이 브라우저(localStorage)에만. 모든 검색의 AI 검색어 만들기·정렬에 들어감.
const PREFS = (() => {
  const DEF_TASTE = "좋아하는 것 (점수 높게):\n- 성숙한 성인 여성(30~40대), 우아하고 자신감 있는 분위기\n- 스타킹·가터·레이스 란제리 같은 부분 의상, 트렌치코트, 라텍스\n- 회화풍: 유화, 램프 빛 명암, 페인터리 질감 / 흑백 패션 사진(헬무트 뉴턴풍)\n- 동양 고전 패러디: 우키요에(호쿠사이 파도), 혜원 신윤복풍 민화, 한글 말풍선 넣은 재치 있는 패러디\n- 팝아트 패러디(리히텐슈타인), 레트로 핀업, 잡지 표지·센터폴드 구도\n- 초현실·재치 있는 은유(달리풍), 영리한 콘셉트(밤 박물관 석상 등)\n- 의상 테마: 이집트 여왕·황금 왕좌, 군복, 검투사, 사이버펑크, 해적·마녀 핀업\n- 운동으로 다져진 몸, 뒷모습·3/4 뒷모습·뒤돌아보는 포즈\n- 카메라: 아래에서 올려다보는 구도, 다리 강조, 거울 셀카, 위에 올라탄 구도\n- 장소: 호텔·침실(사틴 침대), 욕실, 엘리베이터, 네온 라운지, 사무실 복도\n- 따뜻한 청동·금색 팔레트, 세로 화면\n- 꽃밭·이끼 협곡 같은 회화풍 풍경도 좋아함\n- 그림 실력·완성도가 높은 것, 위트 있는 것\n\n싫어하는 것 (점수 낮게):\n- 어려 보이는 인물, 학교·교복 설정 (무조건 C)\n- 비동의·가족 설정 (무조건 C)\n- 플라스틱 같은 3D 렌더, 과하게 살찐 체형, 유치한 그림체\n- 저품질, 흔한 양산형 AI 얼굴, 뉴스·밈";
  const DEF_ORDERS = "- 성인(21세 이상)만. 어려 보이는 얼굴·교복·학교 설정은 제외.\n- 3D 렌더, 플라스틱 질감, 유치한 그림체는 제외.\n- 성숙한 여성(30~50대) 선호: 키 크고 볼륨 있는 몸, 넓은 골반.\n- 완성도 높은 그림, 위트 있는 것 우선. 흔한 양산형 AI 얼굴은 뒤로.";
  const g = (k, d) => { const v = localStorage.getItem(k); return v == null ? d : v; };
  return {
    DEF_TASTE, DEF_ORDERS,
    taste: () => g('tf_pref_taste', DEF_TASTE).trim(),
    orders: () => g('tf_pref_orders', DEF_ORDERS).trim(),
    mode: () => g('tf_pref_mode', 'rank'), // off | query | rank
    set(k, v) { localStorage.setItem({ taste: 'tf_pref_taste', orders: 'tf_pref_orders', mode: 'tf_pref_mode' }[k], v); },
    reset(k) { localStorage.removeItem({ taste: 'tf_pref_taste', orders: 'tf_pref_orders' }[k]); }
  };
})();
