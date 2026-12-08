// 📝 내 주문 — 항상 지킬 지시. 이 기기(localStorage)에 저장되고, 모든 검색 채점·생성 프롬프트·영상 구성에 들어간다.
const DEFAULT_ORDERS = `[내 주문 — 항상 지킬 것]
- 성인(21세 이상)만. 어려 보이는 얼굴·교복·학교 설정은 금지.
- 3D 렌더, 플라스틱 질감, 유치한 그림체 금지.
- 성숙한 여성(40~50대) 선호: 키 크고 볼륨 있는 몸, 넓은 골반.
- 음모가 보이면: 머리색과 상관없이 새까맣고, 짧고 굵게 곱슬거리는 자연스러운 음모. 긴 생머리 같은 털·무모·머리색 따라가기 금지.
- 기본 화풍: preset21 (작가 4인 조합, 유화 + 포토리얼).
- NAI 프롬프트 규칙: 화풍·작가 태그를 맨 앞에. {태그}=강하게, [태그]=약하게. (tag:1.2) 같은 SD식 가중치 금지. masterpiece·best quality·4k 같은 품질 단어 남발 금지.
- 그림 안에 글자·말풍선·워터마크·테두리 없음.`;
const ORDERS = {
  get() { const v = localStorage.getItem('my_orders'); return (v == null ? DEFAULT_ORDERS : v).trim(); },
  set(v) { localStorage.setItem('my_orders', v); },
  reset() { localStorage.removeItem('my_orders'); },
  block() { const o = this.get(); return o ? `\n\n사용자의 고정 주문(최우선으로 반영, 어기지 말 것):\n${o}\n` : ''; },
  bind(textareaId, saveId, resetId, onMsg) {
    const t = document.getElementById(textareaId); t.value = this.get();
    document.getElementById(saveId).onclick = () => { this.set(t.value); onMsg && onMsg('📝 내 주문 저장됨 (이 기기)'); };
    document.getElementById(resetId).onclick = () => { this.reset(); t.value = this.get(); onMsg && onMsg('📝 내 주문 기본값으로'); };
  }
};
