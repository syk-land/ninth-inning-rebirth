// 영어 팀 풀 (locale === "en" 일 때 사용)
// 한국어 teams.js 와 동일한 stage/strength 분포를 유지.
// 실존 구단명과 헷갈리지 않도록 가공된 가상 이름 사용.

export const HIGH_SCHOOL_TEAMS_EN = [
  { name: "Lincoln HS",    region: "Westfield",  strength: 60 },
  { name: "Roosevelt HS",  region: "Hillcrest",  strength: 65 },
  { name: "Jefferson HS",  region: "Riverside",  strength: 58 },
  { name: "Washington HS", region: "Bayview",    strength: 62 },
  { name: "Kennedy HS",    region: "Northport",  strength: 55 },
  { name: "Edison HS",     region: "Eastlake",   strength: 52 },
  { name: "Madison HS",    region: "Greenfield", strength: 60 },
  { name: "Wilson HS",     region: "Lakewood",   strength: 50 },
  { name: "Franklin HS",   region: "Brookhaven", strength: 53 },
  { name: "Adams HS",      region: "Maplewood",  strength: 48 },
  { name: "Hamilton HS",   region: "Ridgewood",  strength: 52 },
  { name: "Hoover HS",     region: "Sunridge",   strength: 46 },
];

// Domestic league clubs - homage club nicknames without city collisions.
export const PRO_TEAMS_EN = [
  { name: "Pioneers",  region: "Seattle",     strength: 78 },
  { name: "Outlaws",   region: "Houston",     strength: 75 },
  { name: "Stallions", region: "Denver",      strength: 73 },
  { name: "Thunder",   region: "Atlanta",     strength: 71 },
  { name: "Wave",      region: "Miami",       strength: 70 },
  { name: "Bandits",   region: "New York",    strength: 76 },
  { name: "Suns",      region: "Phoenix",     strength: 68 },
  { name: "Foxes",     region: "Detroit",     strength: 72 },
  { name: "Frost",     region: "Minneapolis", strength: 69 },
  { name: "Bulldogs",  region: "Chicago",     strength: 67 },
];

export const UNIV_TEAMS_EN = [
  { name: "Pacific State U",   region: "Westfield",   strength: 70 },
  { name: "Northern Tech",     region: "Highland",    strength: 72 },
  { name: "Central U",         region: "Midtown",     strength: 69 },
  { name: "Eastern College",   region: "Eastlake",    strength: 65 },
  { name: "Coastal U",         region: "Bayview",     strength: 68 },
  { name: "Mountain State",    region: "Ridgewood",   strength: 66 },
  { name: "River City U",      region: "Riverside",   strength: 64 },
  { name: "Capital U",         region: "Capital",     strength: 62 },
];

// All 30 MLB homage clubs (AL/NL, 6 divisions). strength ≈ overall competitiveness (71–90).
export const MLB_TEAMS_EN = [
  { name: "New York Empires", region: "New York", strength: 88 },
  { name: "Baltimore Orangewings", region: "Baltimore", strength: 83 },
  { name: "Toronto Sky Maples", region: "Toronto", strength: 81 },
  { name: "Tampa Bay Stingers", region: "Tampa Bay", strength: 82 },
  { name: "Boston Scarlets", region: "Boston", strength: 83 },
  { name: "Cleveland Ironshields", region: "Cleveland", strength: 82 },
  { name: "Minnesota Northstars", region: "Minneapolis", strength: 80 },
  { name: "Detroit Motorfangs", region: "Detroit", strength: 81 },
  { name: "Kansas City Sovereigns", region: "Kansas City", strength: 80 },
  { name: "Chicago Southsiders", region: "Chicago", strength: 72 },
  { name: "Houston Orbiters", region: "Houston", strength: 86 },
  { name: "Texas Lonestars", region: "Arlington", strength: 83 },
  { name: "Seattle Navigators", region: "Seattle", strength: 82 },
  { name: "Anaheim Halos", region: "Anaheim", strength: 76 },
  { name: "Sacramento Goldrushers", region: "Sacramento", strength: 73 },
  { name: "Atlanta Valors", region: "Atlanta", strength: 87 },
  { name: "Philadelphia Libertybells", region: "Philadelphia", strength: 86 },
  { name: "New York Skyliners", region: "New York", strength: 85 },
  { name: "Miami Sailfish", region: "Miami", strength: 74 },
  { name: "Washington Monuments", region: "Washington D.C.", strength: 75 },
  { name: "Chicago Northside Bruins", region: "Chicago", strength: 83 },
  { name: "Milwaukee Barrelmakers", region: "Milwaukee", strength: 83 },
  { name: "St. Louis Redcrests", region: "St. Louis", strength: 81 },
  { name: "Cincinnati Crimsonrivers", region: "Cincinnati", strength: 79 },
  { name: "Pittsburgh Corsairs", region: "Pittsburgh", strength: 77 },
  { name: "Los Angeles Bluewaves", region: "Los Angeles", strength: 90 },
  { name: "San Diego Armada", region: "San Diego", strength: 85 },
  { name: "San Francisco Bay Colossus", region: "San Francisco", strength: 82 },
  { name: "Arizona Sidewinders", region: "Phoenix", strength: 83 },
  { name: "Colorado Summitpeaks", region: "Denver", strength: 71 },
];

export const NPB_TEAMS_EN = [
  { name: "Tokyo Imperials", region: "Tokyo", strength: 83 },
  { name: "Hyogo Stripes", region: "Hyogo", strength: 81 },
  { name: "Yokohama Baywaves", region: "Yokohama", strength: 78 },
  { name: "Hiroshima Crimsons", region: "Hiroshima", strength: 77 },
  { name: "Shinjuku Swifts", region: "Tokyo", strength: 75 },
  { name: "Nagoya Wyverns", region: "Nagoya", strength: 74 },
  { name: "Fukuoka Falcons", region: "Fukuoka", strength: 84 },
  { name: "Osaka Bisons", region: "Osaka", strength: 80 },
  { name: "Hokkaido Northstars", region: "Hokkaido", strength: 79 },
  { name: "Chiba Seagulls", region: "Chiba", strength: 76 },
  { name: "Sendai Goldenwings", region: "Sendai", strength: 75 },
  { name: "Saitama Crests", region: "Saitama", strength: 74 },
];
