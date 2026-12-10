// 게임 광고(전면 인터스티셜) — GameMonetize.com SDK.
//
// 노출 시점: 시작(앱 진입) / 3시즌마다 새 시즌 / 은퇴 (호출부: main.js·weekly.js).
// SDK 가 전면 광고 UI 와 게임 일시정지(SDK_GAME_PAUSE/START)를 직접 처리하므로 여기선 "호출"만 한다.
//
// ⚠ 설정: index.html 의 SDK_OPTIONS.gameId 를 GameMonetize 에 게임 등록 후 받은 ID로 교체.
//   gameId placeholder 거나 SDK 미로드 시 — 조용히 무시(게임 흐름 영향 없음).
//
// 보상형 광고가 필요하면 showRewardedAd() 사용(보상 지급은 SDK_REWARDED_WATCH_COMPLETE 이벤트로
//   index.html onEvent 에서 처리하도록 확장).

// 시즌 광고 주기 — 매 N시즌(새 시즌 시작 시) 1회. 고교 3시즌 → 졸업 후 첫 프로시즌에 첫 노출.
const SEASON_AD_INTERVAL = 3;

// Production AdMob Rewarded Ad Unit ID (com.sykland.ninthinningrebirth / ca-app-pub-6410281118825145~5765887322)
const ADMOB_REWARDED_UNIT_ID = "ca-app-pub-6410281118825145/5153971247";

let admobInitialized = false;
let admobInitPromise = null;

function getNativeAdMob() {
  try {
    const cap = typeof window !== "undefined" ? window.Capacitor : null;
    if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return null;
    return cap.Plugins?.AdMob || null;
  } catch (_) {
    return null;
  }
}

async function ensureNativeAdMobInitialized(admob) {
  if (admobInitialized) return;
  if (!admobInitPromise) {
    admobInitPromise = admob
      .initialize({})
      .then(() => { admobInitialized = true; })
      .catch(() => { admobInitPromise = null; });
  }
  await admobInitPromise;
}

async function showNativeRewardedAd(admob) {
  const handles = [];
  const resume = () => { try { window.__adResume?.(); } catch (_) {} };
  try {
    await ensureNativeAdMobInitialized(admob);
    let rewarded = false;
    let finish;
    const dismissed = new Promise(resolve => { finish = resolve; });
    handles.push(await admob.addListener("onRewardedVideoAdShowed", () => {
      try { window.__adPause?.(); } catch (_) {}
    }));
    handles.push(await admob.addListener("onRewardedVideoAdReward", () => {
      rewarded = true;
    }));
    handles.push(await admob.addListener("onRewardedVideoAdDismissed", () => finish(rewarded)));
    // Policy: the player closing the ad early gets no reward; an ad that cannot be
    // loaded or shown (no fill, offline, SDK failure) must not block progress.
    handles.push(await admob.addListener("onRewardedVideoAdFailedToShow", () => finish(true)));
    try {
      await admob.prepareRewardVideoAd({ adId: ADMOB_REWARDED_UNIT_ID });
    } catch (_) {
      return true;
    }
    // Older plugin builds may leave showRewardVideoAd pending on early dismissal.
    const failed = admob.showRewardVideoAd().then(reward => {
      if (reward?.amount > 0) rewarded = true;
      return dismissed;
    }, () => true);
    return await Promise.race([dismissed, failed]);
  } catch (_) {
    return true;
  } finally {
    resume();
    await Promise.allSettled(handles.map(handle => handle.remove()));
  }
}

// 새 시즌 시작 시 호출 — 진행 시즌 수가 주기 배수면 전면 광고.
export function maybeShowSeasonAd(seasonCount) {
  if (seasonCount > 0 && seasonCount % SEASON_AD_INTERVAL === 0) showInterstitialAd();
}

// 전면(인터스티셜) 광고 — CrazyGames SDK v3 / Yandex Games SDK / GameMonetize SDK 멀티 지원.
export function showInterstitialAd() {
  if (getNativeAdMob()) return; // Android native uses rewarded-only policy
  try {
    if (window.__cgSdkReady && window.CrazyGames?.SDK?.ad?.requestAd) {
      try { window.CrazyGames.SDK.game.gameplayStop(); } catch (_) {}
      window.CrazyGames.SDK.ad.requestAd("midgame", {
        adStarted: () => { try { window.__adPause && window.__adPause(); } catch (_) {} },
        adFinished: () => {
          try { window.__adResume && window.__adResume(); } catch (_) {}
          try { window.CrazyGames.SDK.game.gameplayStart(); } catch (_) {}
        },
        adError: () => {
          try { window.__adResume && window.__adResume(); } catch (_) {}
          try { window.CrazyGames.SDK.game.gameplayStart(); } catch (_) {}
        },
      });
      return;
    }
    if (window.__ysdk?.adv?.showFullscreenAdv) {
      window.__ysdk.adv.showFullscreenAdv({
        callbacks: {
          onOpen: () => { try { window.__adPause && window.__adPause(); } catch (_) {} },
          onClose: () => { try { window.__adResume && window.__adResume(); } catch (_) {} },
          onError: () => { try { window.__adResume && window.__adResume(); } catch (_) {} },
        },
      });
      return;
    }
    if (window.sdk && typeof window.sdk.showBanner === "function") {
      window.sdk.showBanner();
    } else if (typeof window.ShowAds === "function") {
      window.ShowAds();
    }
  } catch (_) { /* SDK 미준비/미설정 — 무시 */ }
}

// 보상형 광고 — Capacitor AdMob / CrazyGames SDK v3 / Yandex Games SDK / GameMonetize SDK 멀티 지원.
export function showRewardedAd() {
  const nativeAdMob = getNativeAdMob();
  if (nativeAdMob) return showNativeRewardedAd(nativeAdMob);
  if (window.__cgSdkReady && window.CrazyGames?.SDK?.ad?.requestAd) {
    return new Promise((resolve) => {
      try { window.CrazyGames.SDK.game.gameplayStop(); } catch (_) {}
      try {
        window.CrazyGames.SDK.ad.requestAd("rewarded", {
          adStarted: () => { try { window.__adPause && window.__adPause(); } catch (_) {} },
          adFinished: () => {
            try { window.__adResume && window.__adResume(); } catch (_) {}
            try { window.CrazyGames.SDK.game.gameplayStart(); } catch (_) {}
            resolve(true);
          },
          adError: () => {
            try { window.__adResume && window.__adResume(); } catch (_) {}
            try { window.CrazyGames.SDK.game.gameplayStart(); } catch (_) {}
            resolve(true); // no fill / SDK failure: don't block progress
          },
        });
      } catch (_) {
        try { window.__adResume?.(); } catch (_) {}
        try { window.CrazyGames.SDK.game.gameplayStart(); } catch (_) {}
        resolve(true);
      }
    });
  }
  if (window.__ysdk?.adv?.showRewardedVideo) {
    return new Promise((resolve) => {
      let rewarded = false;
      try {
        window.__ysdk.adv.showRewardedVideo({
          callbacks: {
            onOpen: () => { try { window.__adPause && window.__adPause(); } catch (_) {} },
            onRewarded: () => { rewarded = true; },
            onClose: () => {
              try { window.__adResume && window.__adResume(); } catch (_) {}
              resolve(rewarded);
            },
            onError: () => {
              try { window.__adResume && window.__adResume(); } catch (_) {}
              resolve(true); // ad failed to show: don't block progress
            },
          },
        });
      } catch (_) {
        try { window.__adResume?.(); } catch (_) {}
        resolve(true);
      }
    });
  }
  const ready =
    (window.sdk && typeof window.sdk.showBanner === "function") ||
    typeof window.ShowAds === "function";
  // No ad SDK available (dev / standalone web): grant the fallback reward.
  if (!ready) return Promise.resolve(true);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      window.removeEventListener("gm-sdk-event", onEvt);
      resolve(ok);
    };
    const onEvt = (e) => {
      const name = e?.detail?.name;
      if (!name) return;
      if (
        name === "SDK_REWARDED_WATCH_COMPLETE" ||
        name === "SDK_REWARDED_FINISHED" ||
        name === "AD_REWARDED" ||
        name === "AD_FINISHED" ||
        name === "AD_COMPLETE"
      ) {
        finish(true);
      } else if (
        name === "AD_SKIPPED" ||
        name === "AD_CANCELED"
      ) {
        finish(false); // the player closed the ad early
      } else if (name === "AD_ERROR" || name === "SDK_REWARDED_NOT_AVAILABLE") {
        finish(true); // no fill / failure: don't block progress
      } else if (name === "SDK_GAME_START") {
        // Game resumed without a completion event: only treat as success if no ad ever started.
        finish(!adStarted);
      } else {
        adStarted = true; // any other SDK event (pause, ad started...) means an ad is playing
      }
    };
    let adStarted = false;
    // Nothing happened within 8s -> no ad will show; once an ad is playing wait up to 90s.
    let timer = setTimeout(function check() {
      if (!adStarted) finish(true);
      else timer = setTimeout(() => finish(true), 82000);
    }, 8000);
    window.addEventListener("gm-sdk-event", onEvt);
    try {
      if (window.sdk && typeof window.sdk.showBanner === "function") {
        window.sdk.showBanner();
      } else if (typeof window.ShowAds === "function") {
        window.ShowAds("rewarded");
      } else {
        finish(false);
      }
    } catch (_) {
      finish(false);
    }
  });
}
