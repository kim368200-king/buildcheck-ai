# BuildCheck AI — 백엔드 연동판
## 실행
1. Node 18+ 설치 → `cp .env.example .env` 후 키 입력 → `npm start` → http://localhost:3000
2. 키가 없어도 예시 건물 A·B 시연은 그대로 동작합니다 (API 패널에 “인증키 없음”으로 표시).
## 구조
브라우저 → `/api/lookup?q=주소` (server.js) → 카카오 로컬(주소→법정동코드) → 건축HUB 5개 호출 → 통합 건물 데이터(JSON) + API별 상태. 인증키는 서버 .env에서만 읽고 응답에 포함되지 않습니다.
## 공식 문서에서 확인한 것 / 못 한 것
| API | 상태 |
|---|---|
| 건축물대장 (15134735) | 확인: `https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo`, 변수 sigunguCd·bjdongCd·platGbCd·bun·ji·_type·numOfRows·pageNo |
| 건축인허가 (15136267) | 확인: `ArchPmsHubService/getApBasisOulnInfo`(기본개요). **대수선 오퍼레이션명은 미확인** → `PERMIT_REPAIR_OP` |
| 유지점검 (15135987) | 확인: 서비스 `MtnChkHubService`, 정기점검이력 변수(sigunguCd 필수, bjdongCd·bun·ji·bldNm·dongNm, **returnType**). **오퍼레이션명 미확인** → `INSPECT_OP` |
| 건물에너지 (15135963) | 확인: 서비스 `BldEngyHubService`, 변수(sigunguCd·bjdongCd·bun·ji·useYm 필수). **오퍼레이션명 미확인** → `ENERGY_ELEC_OP`, `ENERGY_GAS_OP`. 단독주택·200세대 미만 공동주택 등은 제외 대상 |
| 카카오 로컬 | 카카오 문서는 이번에 열람하지 못함. 알려진 명세(`/v2/local/search/address.json`, `Authorization: KakaoAK {REST키}`)로 구현 — 실제 호출로 검증 필요 |
- 오퍼레이션명은 각 API 페이지의 “참고문서(활용가이드)”에서 확인하세요.
- 응답 필드명(bldNm, useAprDay, totArea, grndFlrCnt, mainPurpsCdNm, strctCdNm, rideUseElvtCnt 등)은 기존 건축물대장 응답 기준이며 활용가이드로 재확인이 필요합니다. 없는 필드는 null로 두고 임의로 채우지 않습니다.
- 유지점검·인허가·에너지 응답은 필드명을 확정하지 못해 원본 행을 그대로 통합 JSON에 담습니다.
## 한계
- 이 환경에서는 외부 네트워크와 실제 인증키가 없어 **API 실호출은 테스트하지 못했습니다.** 서버 문법과 키 없는 상태의 응답만 확인했습니다.
- 위반건축물·설비 교체연도는 API로 얻을 수 없어 “정보 미제공”으로 두며, 직접 입력해야 합니다. “조회 결과 없음”은 “이력 없음”이 아닙니다.
- 필지에 건물이 여러 동이면 첫 표제부만 사용합니다(`candidates`에 개수 표시).
