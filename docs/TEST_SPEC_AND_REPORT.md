# 9회말 환생 (`Ninth Inning Rebirth`) 테스트 명세 · 결과 보고서 및 버그 수정 대장

> 기준 커밋/빌드: `?v=20261129h` / Service Worker `ninth-inning-pwa-v9` · 프로덕션 URL: https://ninth-inning-rebirth.web.app

---

## 1. 테스트 실행 아키텍처 및 명령어 (`package.json`)

| npm 스크립트 | 대상 스위트 | 실행 명령어 | 비고 |
| :--- | :--- | :--- | :--- |
| **전체 실행** | 단위(M1~M7) + 통합(M8) + 반응형 E2E + 시나리오 E2E(M9) | `npm test` | 10개 스위트 순차 검증 |
| **단위 테스트** | `M1` ~ `M7` (`scripts/test_m1_*.mjs` ~ `test_m7_*.mjs`) | `npm run test:unit` | Node 순수 모듈 및 Mock DOM 검증 |
| **통합 테스트** | `M8` (`scripts/test_m8_integration.mjs`) | `npm run test:integration` | 다중 시즌 커리어·세이브/로드·환생 파이프라인 |
| **UI/반응형 E2E** | `verify_e2e_playwright.mjs` | `npm run test:e2e` | Chromium 9개 해상도 + 튜토리얼 + 결산 + 미니게임 |
| **시나리오 E2E** | `M9` (`scripts/test_m9_e2e_scenarios.mjs`) | `npm run test:scenarios` | 실제 유저 조작 기준 6대 풀 시나리오 검증 |
| **장기 밸런스 CI** | `balance_ci.mjs` | `npm run test:balance` | 1~5회차 각 2,500명 몬테카를로 기준 밴드 검증 |

---

## 2. 테스트 매트릭스 및 검증 결과

### 2.1 단위 테스트 (`scripts/test_m1` ~ `test_m7`)

| 스위트 | 파일 | 검증 범위 | 판정 |
| :--- | :--- | :--- | :--- |
| **M1** | `scripts/test_m1_data.mjs` | 15종 마스터 JSON 적재, 구단/선수/특능/이벤트/상점 데이터 정합성 | `M1_DATA_TEST_PASS` |
| **M2** | `scripts/test_m2_balance.mjs` | KBO 드래프트·콜업 임계값, 약팀 동반 성장, 10,000명 몬테카를로 회차별 밸런스 밴드 | `M2_BALANCE_TEST_PASS` |
| **M3** | `scripts/test_m3_kbo_rules.mjs` | 상무/현역벌크 병역 규칙, FA 등록일수 145일 이월·2025 등급제, 2차 드래프트, 포스팅 수수료 | `M3_KBO_RULES_TEST_PASS` |
| **M4** | `scripts/test_m4_sim_clutch.mjs` | 150인 네임드 라이벌/숙적 장부, 70종 특능 계산기, ABS 존, 9회말 클러치 25종, 절차적 WebAudio | `M4_SIM_CLUTCH_TEST_PASS` |
| **M5** | `scripts/test_m5_uniform_render.mjs` | 구단 팔레트별 유니폼 캔버스 합성, 픽셀 등번호 렌더, 6등급 카드 티어, 24종 스킨 호환 | `M5_UNIFORM_RENDER_TEST_PASS` |
| **M6** | `scripts/test_m6_legacy.mjs` | 기본 영문 로케일 정책, KBO/MLB 영구결번·계승, 20종 전생 멘토, 주간 챌린지 증명, 1200×630 공유카드, `ko`/`en` 키 대칭 | `M6_LEGACY_I18N_TEST_PASS` |
| **M7** | `scripts/test_m7_unit_duel_and_ui.mjs` | 58+종 물리 WebP 에셋 존재/크기 검증, 수축 동그라미 타이밍(`p=1.0` PERFECT), `3진 4볼·2S 파울 유지`, `advanceBases` 주자 진루, 카드 `hand` 배지(`ko`/`en`) | `M7_UNIT_DUEL_AND_UI_PASS` |

### 2.2 통합 테스트 (`scripts/test_m8_integration.mjs`)

- **브라우저 실사양 시즌 루프**: `state.autoMode = "two_way"` 상태에서 `advanceOneDay()` 1시즌 완주 → `weekIndex === weeksPerSeason`, `mediaFeed.length > 0`, `lastPitchTelemetry` 생성, `saveGame()` → `resetState()` → `loadGame()` 상태 완전 복원 확인 (`< 900KB`).
- **전생·다단계 풀 커리어 파이프라인**: 고교 1~3학년 → 졸업/KBO 드래프트 → 2군(`pro2Seasons` 누적) → 조기 상무 입대 → 1군(`pro1`) → 연봉 고과 협상 + 구단 상점(`gear_01_ash_bat` 접촉 `+2`, `phil_07` 영구결번 `+25`) → 결승/포스트시즌 → FA(`isFaSigned=true`) → MLB 진출 → 은퇴 → 명예의 전당/영구결번 → 2회차 동일 등번호 계승(`+15` 신뢰도, `+25` 명성) + 대학 진입(`enteredViaUniv=true`) 플래그 검증.
- **클러치 제어 연동**: `autoMode = "two_way"` 환경에서 `skipFinalsModal=true` 차단 및 시즌당 클러치 상한(3회) 검증.
- **결과**: `M8_INTEGRATION_PASS`

### 2.3 UI/반응형 & 6대 시나리오 브라우저 E2E (`verify_e2e_playwright.mjs`, `test_m9_e2e_scenarios.mjs`)

| 스위트 / 시나리오 | 해상도 / 로케일 | 핵심 검증 내용 | 결과 |
| :--- | :--- | :--- | :--- |
| **반응형 매트릭스 (9종)** | `1280x720(en/ko)`, `844x390(en/ko)`, `844x335`, `844x275`, `740x330`, `612x280`, `390x844` | 전 뷰 가로 오버플로우 0px, 첫 방문 한글 5스텝 튜토리얼 완주, `?v=` 모듈 캐시 정합성, 생성 화면 비작동 옵션 제거 및 카드 손 배지 | `PLAYWRIGHT_E2E_PASS` |
| **S1. 입단→저장→재진입** | `844x390 ko-KR` | 커스텀 구단·`좌투우타`·`#99`·`fireballer` 생성 → `reload()` → `이어하기`로 동일 등번호/투타 손 복구 | `SCENARIO_1_OK` |
| **S2. 결승→결산→휴식기→2학년** | `1280x720 ko-KR` | 토너먼트 결승 3S-4B 수동 플레이(수축 링+BSO 확인) → 결산 화면 탭(`커리어 하이` 포함) → 휴식기 3단계 → 2학년 진급 | `SCENARIO_2_OK` |
| **S3. 고3→드래프트→프로→설정/연봉** | `1280x720 ko-KR` | 고3 졸업→KBO 라이브 드래프트→연봉상점 구매→조기상무→`⚙` ESC 닫기 후 재오픈 자가복구·`4x` 배속 동기화→프로 연봉 협상 모달(`money` 상승) | `SCENARIO_3_OK` |
| **S4. 9회말 클러치 & 딜레마** | `844x390 ko-KR` | 클러치 `<dialog open>` 직접 승부 중 `Space` 입력 시 배경 `paused` 풀리지 않음 확인 + 시즌 중 딜레마 모달 선택/결과 반영 | `SCENARIO_4_OK` |
| **S5. 은퇴→공유카드→환생→2회차** | `1280x720 ko-KR` | 은퇴 확정 → `1200×630` 공유 캔버스 렌더 → `상점 보기` 클릭 시 항상 `환생 상점` 진입 확인 → 2회차 새 게임 시작 | `SCENARIO_5_OK` |
| **S6. 독립 투타 미니게임 (3S-4B)** | `844x390 ko-KR` | 타자 3진4볼 3아웃 종료 → 보상형 광고 부활(`아웃 0 / 3`) → 투수 구종(`커브`)·코스(`유인구`) + 수축 링 릴리스 동작 | `SCENARIO_6_OK` |

---

## 3. 감사 및 테스트 중 발견 · 수정한 버그 대장 (총 13건)

| # | 발견 단계 | 대상 파일 | 원인 및 증상 | 해결 내역 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 1차 UI 감사 | `src/views/menu.js`, `src/render/playerCard.js` | SDXL 스프라이트 도입 후 반영되지 않는 `얼굴 선택(6종)`·`액세서리(4종)` 노출 및 `hand` 프리뷰 부재 | 비작동 커스텀 UI 제거, 카드 하단에 `우투우타` 등 `[data-card-hand]` 배지 추가 |
| 2 | 1차 UI 감사 | `src/views/weekly.js` | `.season-end-grid` 개편 중 `careerPanel` 선언 누락으로 시즌 종료 즉시 `ReferenceError` | `careerPanel` 복원, `skipFinalsModal` 재라우팅 및 포스트시즌 모달 DOM 체크 통일 |
| 3 | 1차 UI 감사 | `src/render/finalAnim.js`, `src/views/homerunDerby.js` | 1구 즉사 방식, 투수 링 `p=0.82` 오판정(최소 원 `p=1.0` 시 `LATE` 뜨던 버그), `player.contact` 경로 오류 | 정식 `3진 4볼(B-S-O)` 루프, `p=1.0` 최소 반지름 `PERFECT` 통합 판정, 가로 2단 투타 모드 구축 |
| 4 | M8 준비 감사 | `src/systems/week.js` | `if (state.masterDb && !state.autoMode)` 조건으로 기본 `two_way` 플레이 시 뉴스·라이벌·클러치가 전면 미작동 | `!state.autoMode` 차단 제거 (`skipFinalsModal` 및 시즌당 클러치 상한 3회 가드 적용) |
| 5 | M7/M8 감사 | `src/render/finalAnim.js` | `player.pitcher.stuff` 미존재로 구위 `55` 고정 + 타자 미니게임에서 내 선수 구종만 참조해 직구 100% 출현 | `velocity`/`breaking` 기반 `stuff` 산출 및 타자 AI 5구종·투수 4구종 기본 풀 보장 |
| 6 | M9 준비 감사 | `src/main.js`, `src/views/weekly.js`, `src/state.js` | `<dialog open>` 위 `Space` 입력이 전역 일시정지 토글로 누출 / 클러치 종료 후 `_wasPaused` 미복구 / `lastPitchTelemetry` 미초기화 | `dialog[open]` 차단 추가, 클러치 `_wasPaused` 보존·복구, `resetState()` 내 텔레메트리 초기화 |
| 7 | M9 S5 실행 중 | `src/views/weekly.js`, `src/views/shop.js` | 연봉상점 방문 후 은퇴 시 `상점 보기`가 여전히 연봉상점·`경기 화면으로` 버튼을 노출 | 은퇴 후 `route("shop", { mode: "rebirth" })` 명시 및 `!state.career?.ended` 활성 커리어 가드 추가 |
| 8 | 종합 코드 감사 | `src/views/settingsModal.js` | `Escape`/뒤로가기로 설정 모달 닫을 시 모듈 `backdrop` 변수가 남아 `⚙` 버튼 영구 먹통 + 상단 배속 알약 미동기화 | `backdrop.isConnected` 자가복구 + `[data-speed-ms]` 동기화 및 `saveGame()` 연동 |
| 9 | 종합 코드 감사 | `src/systems/economy.js`, `src/systems/player.js`, `src/systems/week.js`, `src/systems/hallOfFame.js` | 연봉 상점 구매 효과(스탯/훈련효율/부상감소/주간체력/명성/기부 영구결번)가 실제 게임 루프에 미적용 | 구매 즉시 스탯 가산 및 훈련·체력·명성·영구결번 점수 식에 `getEquippedShopBonuses` 실연동 |
| 10 | 종합 코드 감사 | `src/systems/economy.js`, `src/views/weekly.js` | 연봉 고과 및 3스탠스 협상(`evaluateAnnualSalary`, `resolveSalaryNegotiation`) UI 미연결 | 프로/MLB 휴식기 직전 `연봉 협상 모달` 실연동 |
| 11 | 종합 코드 감사 | `src/systems/faAndPosting.js`, `src/systems/career.js`, `src/systems/week.js`, `src/views/weekly.js` | `enteredViaUniv`, `isFaSigned`, `pro2Seasons` 미기록 및 비FA 다년계약·2년차 2차 드래프트 미연동 | 해당 3개 상태 플래그 기록 + 비FA 5년 연장 제안 모달·2차 드래프트 이적 실연동 |
| 12 | 종합 코드 감사 | `src/systems/seasonEvents.js`, `src/systems/week.js`, `src/views/weekly.js` | 60종 딜레마 이벤트(`pickDilemmaEvent` / `applyDilemmaOutcome`) UI 미연동 | 시즌 중 확률 트리거 및 선택형 딜레마 모달 구현 |
| 13 | 종합 코드 감사 | `src/systems/hallOfFame.js`, `src/systems/week.js`, `src/views/weekly.js` | 2회차+ 20종 전생 멘토 이벤트(`pickLegacyMentorEvent` / `applyLegacyMentorEvent`) UI 미연동 | 2회차+ 시즌 중 확률 트리거 및 계승 모달 구현 |

---

## 4. 배포 및 캐시 무효화 체크리스트

1. **ES Import Map 버전 일관성**: `index.html`의 CSS, `<script type="importmap">`(전체 60모듈), `src/main.js`, `src/views/tutorial.js` 쿼리스트링 `?v=...` 일괄 상향 (`?v=20261129h`).
2. **Service Worker 캐시 키 상향**: `sw.js`의 `CACHE` 버전을 올려 재방문 브라우저 구캐시 즉시 삭제 (`ninth-inning-pwa-v9`).
3. **Hosting 캐시 헤더 (`firebase.json`)**: HTML/JS/CSS/JSON `no-cache, no-store, must-revalidate`, `docs/**`·`scripts/**`·`package.json` 호스팅 제외.
4. **배포 후 라이브 확인**: `https://ninth-inning-rebirth.web.app` 대상 Playwright 스크립트로 구버전 JS 로드(unversioned import) 및 콘솔 에러 0건 검증.
