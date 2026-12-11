// 대회 우승 부상 장비(업적) 19종 카탈로그 — 고교 5 · 대학 3 · KBO PS 4 · NPB PS 3 · MLB PS 4
// 방망이(bat) · 글러브(glove) · 신발(cleats) · 헬멧(helmet) · 유니폼(uniform) 5종 구성
// 각 대회 최초 우승 시 1회만 해금(중복 획득 불가), 회차 전환 시 보유 장비 중 1개만 계승.

export const TOURNAMENT_GEAR_ACHIEVEMENTS = [
  {
    "id": "ACH_TOUR_EMART_CUP",
    "category": "tournament",
    "tournamentKey": "emart_cup",
    "tier": 1,
    "nameKo": "봄의 서막을 열다",
    "nameEn": "Herald of Spring",
    "condKo": "현무기 전국고교야구대회 우승",
    "condEn": "Win the Black Tortoise Cup National High School Baseball Tournament",
    "trophy": {
      "id": "TROPHY_HS_EMART",
      "icon": "assets/img/icons/trophy_hs_emart.webp",
      "tier": 1,
      "nameKo": "현무기 메이플 배트",
      "nameEn": "Black Tortoise Cup Maple Bat",
      "descKo": "컨택 +2, 선구안 +1",
      "descEn": "Contact +2, Eye +1",
      "effect": {
        "contactBonus": 2,
        "eyeBonus": 1
      },
      "gearType": "bat"
    },
    "rewardKo": "부상 장비: 현무기 메이플 배트 (컨택 +2, 선구안 +1)",
    "rewardEn": "Prize Gear: Black Tortoise Cup Maple Bat (Contact +2, Eye +1)"
  },
  {
    "id": "ACH_TOUR_GOLD_LION",
    "category": "tournament",
    "tournamentKey": "gold_lion",
    "tier": 1,
    "nameKo": "백호의 포효",
    "nameEn": "Roar of the White Tiger",
    "condKo": "백호기 전국고교야구대회 우승",
    "condEn": "Win the White Tiger Cup National High School Baseball Tournament",
    "trophy": {
      "id": "TROPHY_HS_GOLD_LION",
      "icon": "assets/img/icons/trophy_hs_goldlion.webp",
      "tier": 1,
      "nameKo": "백호기 백호 각인 글러브",
      "nameEn": "White Tiger Engraved Leather Glove",
      "descKo": "파워 +2, 멘탈 +2",
      "descEn": "Power +2, Mental +2",
      "effect": {
        "powerBonus": 2,
        "mentalBonus": 2
      },
      "gearType": "glove"
    },
    "rewardKo": "부상 장비: 백호기 백호 각인 글러브 (파워 +2, 멘탈 +2)",
    "rewardEn": "Prize Gear: White Tiger Engraved Leather Glove (Power +2, Mental +2)"
  },
  {
    "id": "ACH_TOUR_BLUE_DRAGON",
    "category": "tournament",
    "tournamentKey": "blue_dragon",
    "tier": 1,
    "nameKo": "푸른 용의 승천",
    "nameEn": "Ascension of the Blue Dragon",
    "condKo": "청룡기 전국고교야구선수권 우승",
    "condEn": "Win the Azure Dragon Cup National High School Baseball Championship",
    "trophy": {
      "id": "TROPHY_HS_BLUE_DRAGON",
      "icon": "assets/img/icons/trophy_hs_bluedragon.webp",
      "tier": 1,
      "nameKo": "청룡기 비룡 스파이크",
      "nameEn": "Blue Dragon Cleats",
      "descKo": "구속 +2, 변화구 +2",
      "descEn": "Velocity +2, Breaking +2",
      "effect": {
        "velocityBonus": 2,
        "breakingBonus": 2
      },
      "gearType": "cleats"
    },
    "rewardKo": "부상 장비: 청룡기 비룡 스파이크 (구속 +2, 변화구 +2)",
    "rewardEn": "Prize Gear: Blue Dragon Cleats (Velocity +2, Breaking +2)"
  },
  {
    "id": "ACH_TOUR_PRESIDENT_CUP",
    "category": "tournament",
    "tournamentKey": "president_cup",
    "tier": 1,
    "nameKo": "고교 정상의 품격",
    "nameEn": "Dignity of High School Peak",
    "condKo": "대통령배 전국고교야구대회 우승",
    "condEn": "Win the President's Cup National High School Baseball Tournament",
    "trophy": {
      "id": "TROPHY_HS_PRESIDENT",
      "icon": "assets/img/icons/trophy_hs_president.webp",
      "tier": 1,
      "nameKo": "대통령배 네이비 골드 헬멧",
      "nameEn": "President's Cup Batting Helmet",
      "descKo": "수비 +2, 제구 +1",
      "descEn": "Defense +2, Control +1",
      "effect": {
        "defenseBonus": 2,
        "controlBonus": 1
      },
      "gearType": "helmet"
    },
    "rewardKo": "부상 장비: 대통령배 네이비 골드 헬멧 (수비 +2, 제구 +1)",
    "rewardEn": "Prize Gear: President's Cup Batting Helmet (Defense +2, Control +1)"
  },
  {
    "id": "ACH_TOUR_PHOENIX_CUP",
    "category": "tournament",
    "tournamentKey": "phoenix_cup",
    "tier": 1,
    "nameKo": "불멸의 봉황",
    "nameEn": "Immortal Phoenix",
    "condKo": "주작기 전국고교야구대회 우승",
    "condEn": "Win the Vermilion Bird Cup National High School Baseball Tournament",
    "trophy": {
      "id": "TROPHY_HS_PHOENIX",
      "icon": "assets/img/icons/trophy_hs_phoenix.webp",
      "tier": 1,
      "nameKo": "주작기 불사조 유니폼",
      "nameEn": "Vermilion Bird Cup Crimson Jersey",
      "descKo": "주력 +2, 멘탈 +2",
      "descEn": "Speed +2, Mental +2",
      "effect": {
        "speedBonus": 2,
        "mentalBonus": 2
      },
      "gearType": "uniform"
    },
    "rewardKo": "부상 장비: 주작기 불사조 유니폼 (주력 +2, 멘탈 +2)",
    "rewardEn": "Prize Gear: Vermilion Bird Cup Crimson Jersey (Speed +2, Mental +2)"
  },
  {
    "id": "ACH_TOUR_PRESIDENT_CUP_UNIV",
    "category": "tournament",
    "tournamentKey": "president_cup_univ",
    "tier": 2,
    "nameKo": "캠퍼스의 패자",
    "nameEn": "Campus Hegemon",
    "condKo": "대학 대통령기 전국야구대회 우승",
    "condEn": "Win the University President's Flag National Baseball Tournament",
    "trophy": {
      "id": "TROPHY_UNIV_PRESIDENT",
      "icon": "assets/img/icons/trophy_univ_president.webp",
      "tier": 2,
      "nameKo": "대학 대통령기 실버 알로이 배트",
      "nameEn": "Univ President Silver Bat",
      "descKo": "컨택 +2, 파워 +3",
      "descEn": "Contact +2, Power +3",
      "effect": {
        "contactBonus": 2,
        "powerBonus": 3
      },
      "gearType": "bat"
    },
    "rewardKo": "부상 장비: 대학 대통령기 실버 알로이 배트 (컨택 +2, 파워 +3)",
    "rewardEn": "Prize Gear: Univ President Silver Bat (Contact +2, Power +3)"
  },
  {
    "id": "ACH_TOUR_CHAIRMAN_CUP_UNIV",
    "category": "tournament",
    "tournamentKey": "chairman_cup_univ",
    "tier": 2,
    "nameKo": "대학 마운드의 지배자",
    "nameEn": "Dominator of the College Mound",
    "condKo": "대학 회장기 전국야구대회 우승",
    "condEn": "Win the University Chairman's Cup National Baseball Tournament",
    "trophy": {
      "id": "TROPHY_UNIV_CHAIRMAN",
      "icon": "assets/img/icons/trophy_univ_chairman.webp",
      "tier": 2,
      "nameKo": "대학 회장기 브라스 프로 미트",
      "nameEn": "Univ Chairman Brass Mitt",
      "descKo": "구속 +2, 제구 +3",
      "descEn": "Velocity +2, Control +3",
      "effect": {
        "velocityBonus": 2,
        "controlBonus": 3
      },
      "gearType": "glove"
    },
    "rewardKo": "부상 장비: 대학 회장기 브라스 프로 미트 (구속 +2, 제구 +3)",
    "rewardEn": "Prize Gear: Univ Chairman Brass Mitt (Velocity +2, Control +3)"
  },
  {
    "id": "ACH_TOUR_AUTUMN_CHAMP_UNIV",
    "category": "tournament",
    "tournamentKey": "autumn_champ_univ",
    "tier": 2,
    "nameKo": "가을 캠퍼스의 주역",
    "nameEn": "Star of the Autumn Campus",
    "condKo": "대학 추계리그 우승",
    "condEn": "Win the University Autumn League",
    "trophy": {
      "id": "TROPHY_UNIV_AUTUMN",
      "icon": "assets/img/icons/trophy_univ_autumn.webp",
      "tier": 2,
      "nameKo": "대학 추계리그 핀스트라이프 유니폼",
      "nameEn": "Univ Autumn Pinstripe Jersey",
      "descKo": "선구안 +2, 수비 +2",
      "descEn": "Eye +2, Defense +2",
      "effect": {
        "eyeBonus": 2,
        "defenseBonus": 2
      },
      "gearType": "uniform"
    },
    "rewardKo": "부상 장비: 대학 추계리그 핀스트라이프 유니폼 (선구안 +2, 수비 +2)",
    "rewardEn": "Prize Gear: Univ Autumn Pinstripe Jersey (Eye +2, Defense +2)"
  },
  {
    "id": "ACH_TOUR_KBO_WC",
    "category": "tournament",
    "tournamentKey": "kbo_wc",
    "tier": 2,
    "nameKo": "가을야구의 초대장",
    "nameEn": "Ticket to Fall Baseball",
    "condKo": "KBO 와일드카드 결정전 승리",
    "condEn": "Win the KBO Wild Card Game",
    "trophy": {
      "id": "TROPHY_KBO_WC",
      "icon": "assets/img/icons/trophy_kbo_wc.webp",
      "tier": 2,
      "nameKo": "와일드카드 블루플레임 스파이크",
      "nameEn": "Wild Card Blue-Flame Cleats",
      "descKo": "컨택 +2, 멘탈 +3",
      "descEn": "Contact +2, Mental +3",
      "effect": {
        "contactBonus": 2,
        "mentalBonus": 3
      },
      "gearType": "cleats"
    },
    "rewardKo": "부상 장비: 와일드카드 블루플레임 스파이크 (컨택 +2, 멘탈 +3)",
    "rewardEn": "Prize Gear: Wild Card Blue-Flame Cleats (Contact +2, Mental +3)"
  },
  {
    "id": "ACH_TOUR_KBO_SPO",
    "category": "tournament",
    "tournamentKey": "kbo_spo",
    "tier": 3,
    "nameKo": "업셋의 주역",
    "nameEn": "Architect of the Upset",
    "condKo": "KBO 준플레이오프 승리",
    "condEn": "Win the KBO Semi-Playoffs",
    "trophy": {
      "id": "TROPHY_KBO_SPO",
      "icon": "assets/img/icons/trophy_kbo_spo.webp",
      "tier": 3,
      "nameKo": "준플레이오프 실버블루 헬멧",
      "nameEn": "Semi-PO Silver-Blue Helmet",
      "descKo": "주력 +2, 수비 +2, 제구 +3",
      "descEn": "Speed +2, Defense +2, Control +3",
      "effect": {
        "speedBonus": 2,
        "defenseBonus": 2,
        "controlBonus": 3
      },
      "gearType": "helmet"
    },
    "rewardKo": "부상 장비: 준플레이오프 실버블루 헬멧 (주력 +2, 수비 +2, 제구 +3)",
    "rewardEn": "Prize Gear: Semi-PO Silver-Blue Helmet (Speed +2, Defense +2, Control +3)"
  },
  {
    "id": "ACH_TOUR_KBO_PO",
    "category": "tournament",
    "tournamentKey": "kbo_po",
    "tier": 3,
    "nameKo": "한국시리즈를 향하여",
    "nameEn": "Bound for the Korean Series",
    "condKo": "KBO 플레이오프 승리",
    "condEn": "Win the KBO Playoffs",
    "trophy": {
      "id": "TROPHY_KBO_PO",
      "icon": "assets/img/icons/trophy_kbo_po.webp",
      "tier": 3,
      "nameKo": "플레이오프 크림슨골드 글러브",
      "nameEn": "Playoff Crimson-Gold Glove",
      "descKo": "파워 +3, 구속 +3, 멘탈 +3, 훈련 효율 +2%",
      "descEn": "Power +3, Velocity +3, Mental +3, Train Efficiency +2%",
      "effect": {
        "powerBonus": 3,
        "velocityBonus": 3,
        "mentalBonus": 3,
        "trainEfficiencyPct": 2
      },
      "gearType": "glove"
    },
    "rewardKo": "부상 장비: 플레이오프 크림슨골드 글러브 (파워 +3, 구속 +3, 멘탈 +3, 훈련 효율 +2%)",
    "rewardEn": "Prize Gear: Playoff Crimson-Gold Glove (Power +3, Velocity +3, Mental +3, Train Efficiency +2%)"
  },
  {
    "id": "ACH_TOUR_KBO_KS",
    "category": "tournament",
    "tournamentKey": "kbo_ks",
    "tier": 4,
    "nameKo": "한국 프로야구의 정점",
    "nameEn": "Pinnacle of Korean Baseball",
    "condKo": "KBO 한국시리즈 우승",
    "condEn": "Win the KBO Korean Series",
    "trophy": {
      "id": "TROPHY_KBO_KS",
      "icon": "assets/img/icons/trophy_kbo_ks.webp",
      "tier": 4,
      "nameKo": "한국시리즈 골드루비 챔피언 유니폼",
      "nameEn": "Korean Series Champion Jersey",
      "descKo": "모든 능력치 +3, 훈련 효율 +4%",
      "descEn": "All Stats +3, Train Efficiency +4%",
      "effect": {
        "contactBonus": 3,
        "powerBonus": 3,
        "eyeBonus": 3,
        "speedBonus": 3,
        "defenseBonus": 3,
        "velocityBonus": 3,
        "controlBonus": 3,
        "breakingBonus": 3,
        "mentalBonus": 3,
        "trainEfficiencyPct": 4
      },
      "gearType": "uniform"
    },
    "rewardKo": "부상 장비: 한국시리즈 골드루비 챔피언 유니폼 (모든 능력치 +3, 훈련 효율 +4%)",
    "rewardEn": "Prize Gear: Korean Series Champion Jersey (All Stats +3, Train Efficiency +4%)"
  },
  {
    "id": "ACH_TOUR_NPB_CS1",
    "category": "tournament",
    "tournamentKey": "npb_cs1",
    "tier": 3,
    "nameKo": "열도 클라이맥스의 서막",
    "nameEn": "Prelude to the Climax",
    "condKo": "NPB 클라이맥스 퍼스트 스테이지 승리",
    "condEn": "Win the NPB Climax Series First Stage",
    "trophy": {
      "id": "TROPHY_NPB_CS1",
      "icon": "assets/img/icons/trophy_npb_cs1.webp",
      "tier": 3,
      "nameKo": "클라이맥스 퍼스트 벚꽃 카본 배트",
      "nameEn": "NPB CS1 Sakura Carbon Bat",
      "descKo": "컨택 +3, 제구 +3, 변화구 +2",
      "descEn": "Contact +3, Control +3, Breaking +2",
      "effect": {
        "contactBonus": 3,
        "controlBonus": 3,
        "breakingBonus": 2
      },
      "gearType": "bat"
    },
    "rewardKo": "부상 장비: 클라이맥스 퍼스트 벚꽃 카본 배트 (컨택 +3, 제구 +3, 변화구 +2)",
    "rewardEn": "Prize Gear: NPB CS1 Sakura Carbon Bat (Contact +3, Control +3, Breaking +2)"
  },
  {
    "id": "ACH_TOUR_NPB_CS2",
    "category": "tournament",
    "tournamentKey": "npb_cs2",
    "tier": 4,
    "nameKo": "리그 대표의 자격",
    "nameEn": "Pride of the League Pennant",
    "condKo": "NPB 클라이맥스 파이널 스테이지 승리",
    "condEn": "Win the NPB Climax Series Final Stage",
    "trophy": {
      "id": "TROPHY_NPB_CS2",
      "icon": "assets/img/icons/trophy_npb_cs2.webp",
      "tier": 4,
      "nameKo": "클라이맥스 파이널 사무라이 글러브",
      "nameEn": "NPB CS2 Samurai Pro Glove",
      "descKo": "선구안 +3, 수비 +4, 변화구 +4, 훈련 효율 +3%",
      "descEn": "Eye +3, Defense +4, Breaking +4, Train Efficiency +3%",
      "effect": {
        "eyeBonus": 3,
        "defenseBonus": 4,
        "breakingBonus": 4,
        "trainEfficiencyPct": 3
      },
      "gearType": "glove"
    },
    "rewardKo": "부상 장비: 클라이맥스 파이널 사무라이 글러브 (선구안 +3, 수비 +4, 변화구 +4, 훈련 효율 +3%)",
    "rewardEn": "Prize Gear: NPB CS2 Samurai Pro Glove (Eye +3, Defense +4, Breaking +4, Train Efficiency +3%)"
  },
  {
    "id": "ACH_TOUR_NPB_JS",
    "category": "tournament",
    "tournamentKey": "npb_js",
    "tier": 5,
    "nameKo": "일본시리즈 제패, 일본일!",
    "nameEn": "Nippon Ichi Champion",
    "condKo": "NPB 일본시리즈 우승",
    "condEn": "Win the NPB Japan Series",
    "trophy": {
      "id": "TROPHY_NPB_JS",
      "icon": "assets/img/icons/trophy_npb_js.webp",
      "tier": 5,
      "nameKo": "일본시리즈 제이드골드 챔피언 유니폼",
      "nameEn": "Japan Series Champion Jersey",
      "descKo": "모든 능력치 +4, 훈련 효율 +5%",
      "descEn": "All Stats +4, Train Efficiency +5%",
      "effect": {
        "contactBonus": 4,
        "powerBonus": 4,
        "eyeBonus": 4,
        "speedBonus": 4,
        "defenseBonus": 4,
        "velocityBonus": 4,
        "controlBonus": 4,
        "breakingBonus": 4,
        "mentalBonus": 4,
        "trainEfficiencyPct": 5
      },
      "gearType": "uniform"
    },
    "rewardKo": "부상 장비: 일본시리즈 제이드골드 챔피언 유니폼 (모든 능력치 +4, 훈련 효율 +5%)",
    "rewardEn": "Prize Gear: Japan Series Champion Jersey (All Stats +4, Train Efficiency +5%)"
  },
  {
    "id": "ACH_TOUR_MLB_WC",
    "category": "tournament",
    "tournamentKey": "mlb_wc",
    "tier": 4,
    "nameKo": "메이저 포스트시즌 생존자",
    "nameEn": "October Wild Card Survivor",
    "condKo": "MLB 와일드카드 시리즈 승리",
    "condEn": "Win the MLB Wild Card Series",
    "trophy": {
      "id": "TROPHY_MLB_WC",
      "icon": "assets/img/icons/trophy_mlb_wc.webp",
      "tier": 4,
      "nameKo": "MLB 와일드카드 에메랄드 스파이크",
      "nameEn": "MLB Wild Card Emerald Cleats",
      "descKo": "파워 +3, 구속 +3, 멘탈 +3",
      "descEn": "Power +3, Velocity +3, Mental +3",
      "effect": {
        "powerBonus": 3,
        "velocityBonus": 3,
        "mentalBonus": 3
      },
      "gearType": "cleats"
    },
    "rewardKo": "부상 장비: MLB 와일드카드 에메랄드 스파이크 (파워 +3, 구속 +3, 멘탈 +3)",
    "rewardEn": "Prize Gear: MLB Wild Card Emerald Cleats (Power +3, Velocity +3, Mental +3)"
  },
  {
    "id": "ACH_TOUR_MLB_DS",
    "category": "tournament",
    "tournamentKey": "mlb_ds",
    "tier": 4,
    "nameKo": "디비전의 정복자",
    "nameEn": "Conqueror of the Division",
    "condKo": "MLB 디비전 시리즈 승리",
    "condEn": "Win the MLB Division Series",
    "trophy": {
      "id": "TROPHY_MLB_DS",
      "icon": "assets/img/icons/trophy_mlb_ds.webp",
      "tier": 4,
      "nameKo": "MLB 디비전 플래티넘 헬멧",
      "nameEn": "MLB Division Platinum Helmet",
      "descKo": "컨택 +4, 파워 +4, 구속 +4, 훈련 효율 +3%",
      "descEn": "Contact +4, Power +4, Velocity +4, Train Efficiency +3%",
      "effect": {
        "contactBonus": 4,
        "powerBonus": 4,
        "velocityBonus": 4,
        "trainEfficiencyPct": 3
      },
      "gearType": "helmet"
    },
    "rewardKo": "부상 장비: MLB 디비전 플래티넘 헬멧 (컨택 +4, 파워 +4, 구속 +4, 훈련 효율 +3%)",
    "rewardEn": "Prize Gear: MLB Division Platinum Helmet (Contact +4, Power +4, Velocity +4, Train Efficiency +3%)"
  },
  {
    "id": "ACH_TOUR_MLB_CS",
    "category": "tournament",
    "tournamentKey": "mlb_cs",
    "tier": 5,
    "nameKo": "메이저 리그 페넌트의 주인",
    "nameEn": "Master of the League Pennant",
    "condKo": "MLB 리그 챔피언십 시리즈 우승",
    "condEn": "Win the MLB League Championship Series",
    "trophy": {
      "id": "TROPHY_MLB_CS",
      "icon": "assets/img/icons/trophy_mlb_cs.webp",
      "tier": 5,
      "nameKo": "MLB 챔피언십 로열골드 글러브",
      "nameEn": "MLB CS Royal-Gold Glove",
      "descKo": "모든 능력치 +4, 훈련 효율 +4%",
      "descEn": "All Stats +4, Train Efficiency +4%",
      "effect": {
        "contactBonus": 4,
        "powerBonus": 4,
        "eyeBonus": 4,
        "speedBonus": 4,
        "defenseBonus": 4,
        "velocityBonus": 4,
        "controlBonus": 4,
        "breakingBonus": 4,
        "mentalBonus": 4,
        "trainEfficiencyPct": 4
      },
      "gearType": "glove"
    },
    "rewardKo": "부상 장비: MLB 챔피언십 로열골드 글러브 (모든 능력치 +4, 훈련 효율 +4%)",
    "rewardEn": "Prize Gear: MLB CS Royal-Gold Glove (All Stats +4, Train Efficiency +4%)"
  },
  {
    "id": "ACH_TOUR_MLB_WS",
    "category": "tournament",
    "tournamentKey": "mlb_ws",
    "tier": 5,
    "nameKo": "세계 야구의 정점, 월드시리즈 제패",
    "nameEn": "World Series Champion",
    "condKo": "MLB 월드시리즈 우승",
    "condEn": "Win the MLB World Series",
    "trophy": {
      "id": "TROPHY_MLB_WS",
      "icon": "assets/img/icons/trophy_mlb_ws.webp",
      "tier": 5,
      "nameKo": "월드시리즈 플래티넘 챔피언 배트",
      "nameEn": "World Series Platinum Bat",
      "descKo": "모든 능력치 +5, 훈련 효율 +7%, 명성 획득 +10%",
      "descEn": "All Stats +5, Train Efficiency +7%, Fame Gain +10%",
      "effect": {
        "contactBonus": 5,
        "powerBonus": 5,
        "eyeBonus": 5,
        "speedBonus": 5,
        "defenseBonus": 5,
        "velocityBonus": 5,
        "controlBonus": 5,
        "breakingBonus": 5,
        "mentalBonus": 5,
        "trainEfficiencyPct": 7,
        "fameGainPct": 10
      },
      "gearType": "bat"
    },
    "rewardKo": "부상 장비: 월드시리즈 플래티넘 챔피언 배트 (모든 능력치 +5, 훈련 효율 +7%, 명성 획득 +10%)",
    "rewardEn": "Prize Gear: World Series Platinum Bat (All Stats +5, Train Efficiency +7%, Fame Gain +10%)"
  }
];
