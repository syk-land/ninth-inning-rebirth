(function () {
  "use strict";
  try {
    var scriptEl = document.currentScript;
    var host = (window.location && window.location.hostname) || "";
    var gameId = (scriptEl && scriptEl.dataset && scriptEl.dataset.gameId) || "";
    if (!gameId) {
      if (/ddongtop/i.test(host)) gameId = "jgt";
      else if (/necro/i.test(host)) gameId = "necro";
      else if (/ninth-inning/i.test(host)) gameId = "baseball";
      else if (/igloo/i.test(location.pathname || "")) gameId = "igloo";
      else gameId = "unknown";
    }

    var TUNNEL_DISCOVERY_URL = "https://tty-syk-354a6-default-rtdb.firebaseio.com/novel_studio/node.json";
    var TUNNEL_CACHE_KEY = "syk_oracle_tunnel_v1";
    var TUNNEL_TTL_MS = 6 * 3600 * 1000;
    var UID_KEY = "syk_pulse_uid_v1";
    var ATTR_KEY = "syk_pulse_attr_v1";
    var DAY_KEY = "syk_pulse_last_day_v1";

    var ua = (navigator && navigator.userAgent) || "";
    var isBot = Boolean(navigator && navigator.webdriver) || /HeadlessChrome|Playwright|Puppeteer|bot|crawler|spider/i.test(ua);
    var qParams = new URLSearchParams((window.location && window.location.search) || "");
    var isQa = Boolean(window.__SYK_QA_MODE__) || qParams.get("qa") === "1" || qParams.get("qa") === "true";
    try {
      if (isQa) sessionStorage.setItem("syk_qa_mode", "1");
      else if (sessionStorage.getItem("syk_qa_mode") === "1") isQa = true;
    } catch (_) {}
    if (isQa || isBot || host === "localhost" || host === "127.0.0.1") return;

    function kstDateStr() {
      var d = new Date(Date.now() + 9 * 3600 * 1000);
      return d.toISOString().slice(0, 10);
    }

    function getUid() {
      try {
        var cur = localStorage.getItem(UID_KEY);
        if (cur && cur.length >= 8) return cur;
        var next = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        localStorage.setItem(UID_KEY, next);
        return next;
      } catch (_) {
        return "anon_" + Math.random().toString(36).slice(2, 10);
      }
    }

    function detectPlatform() {
      if (/apps-in-toss|tossmini|toss\.im/i.test(host) || /TossApp/i.test(ua)) return "apps_in_toss";
      if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) return "android_play";
      if (/itch\.io|itch\.zone|hwcdn\.net/i.test(host)) return "itch";
      if (/gamejolt/i.test(host)) return "gamejolt";
      if (/crazygames|1001juegos/i.test(host)) return "crazygames";
      if (/gamemonetize/i.test(host)) return "gamemonetize";
      return "web";
    }

    function classifyReferrer(ref) {
      var r = (ref || "").toLowerCase();
      if (!r) return "";
      if (r.indexOf("tty-syk-354a6") >= 0) return "qa"; // own hub (QA, not a referral)
      if (r.indexOf("threads.com") >= 0 || r.indexOf("threads.net") >= 0) return "threads_kr";
      if (r.indexOf("t.co/") >= 0 || r.indexOf("x.com") >= 0 || r.indexOf("twitter.com") >= 0) return "x";
      if (r.indexOf("youtube.com") >= 0 || r.indexOf("youtu.be") >= 0) return "yt_shorts";
      if (r.indexOf("ruliweb.com") >= 0) return "ruliweb";
      if (r.indexOf("inditor.co.kr") >= 0) return "inditor";
      if (r.indexOf("disquiet.io") >= 0) return "disquiet";
      if (r.indexOf("reddit.com") >= 0) return "reddit";
      if (r.indexOf("cafe.naver.com") >= 0 || r.indexOf("naver.com") >= 0) return "naver_cafe";
      if (r.indexOf("itch.io") >= 0) return "itch";
      if (r.indexOf("gamejolt.com") >= 0) return "gamejolt";
      if (r.indexOf("dcinside.com") >= 0) return "dcinside";
      return "referral";
    }

    function resolveAttribution() {
      var params = new URLSearchParams(window.location.search || "");
      var qSrc = (params.get("src") || params.get("utm_source") || "").trim().toLowerCase().slice(0, 32);
      var qCid = (params.get("cid") || params.get("utm_campaign") || "").trim().slice(0, 48);
      var platform = detectPlatform();
      var refSrc = classifyReferrer(document.referrer || "");
      var now = Date.now();
      var stored = null;
      try {
        stored = JSON.parse(localStorage.getItem(ATTR_KEY) || "null");
      } catch (_) {}

      var src = qSrc || refSrc || (platform !== "web" ? platform : "");
      var cid = qCid;
      if (!src && stored && stored.ts && (now - stored.ts) < 7 * 86400 * 1000) {
        src = stored.src || "direct";
        cid = cid || stored.cid || "";
      }
      if (!src) src = "direct";

      if (qSrc || qCid || !stored) {
        try {
          localStorage.setItem(ATTR_KEY, JSON.stringify({ src: src, cid: cid, ts: now }));
        } catch (_) {}
      }
      return { src: src, cid: cid, platform: platform };
    }

    var tunnelPromise = null;
    function readCachedTunnel() {
      try {
        var raw = localStorage.getItem(TUNNEL_CACHE_KEY);
        if (!raw) return "";
        var parsed = JSON.parse(raw);
        if (parsed && parsed.url && (Date.now() - Number(parsed.ts || 0)) < TUNNEL_TTL_MS) {
          return String(parsed.url).replace(/\/+$/, "");
        }
      } catch (_) {}
      return "";
    }

    function resolveTunnel(forceRefresh) {
      if (!forceRefresh) {
        var cached = readCachedTunnel();
        if (cached) return Promise.resolve(cached);
      }
      if (!tunnelPromise || forceRefresh) {
        tunnelPromise = fetch(TUNNEL_DISCOVERY_URL, { cache: "no-store" })
          .then(function (res) {
            if (!res.ok) throw new Error("tunnel_discovery");
            return res.json();
          })
          .then(function (data) {
            var lastSeen = Number(data && data.last_seen || 0);
            if (lastSeen > 0 && (Date.now() - lastSeen) > 3600 * 1000) {
              return "";
            }
            var base = data && typeof data.url === "string" ? data.url.replace(/\/+$/, "") : "";
            if (base) {
              try {
                localStorage.setItem(TUNNEL_CACHE_KEY, JSON.stringify({ url: base, ts: Date.now() }));
              } catch (_) {}
            }
            return base;
          })
          .catch(function () { return ""; })
          .finally(function () { tunnelPromise = null; });
      }
      return tunnelPromise;
    }

    var uid = getUid();
    var day = kstDateStr();
    // Referrer host only (no path), so referral traffic can be told apart later.
    var refHost = (function () {
      try {
        var h = new URL(document.referrer).hostname;
        return h === window.location.hostname ? "" : h.slice(0, 64);
      } catch (_) { return ""; }
    })();
    var attr = resolveAttribution();
    var returning = false;
    try {
      var prevDay = localStorage.getItem(DAY_KEY);
      if (prevDay && prevDay !== day) returning = true;
      localStorage.setItem(DAY_KEY, day);
    } catch (_) {}

    function postToOracle(baseUrl, bodyJson) {
      return fetch(baseUrl + "/public-pulse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: bodyJson,
        keepalive: true,
      });
    }

    var pulseDisabled = false;
    function sendEvent(evName) {
      if (pulseDisabled) return;
      try {
        var bodyJson = JSON.stringify({
          ev: evName,
          game: gameId,
          src: attr.src,
          cid: attr.cid || "",
          ref: refHost,
          platform: attr.platform,
          returning: returning,
          is_bot: isBot,
          uid: uid,
          lang: (navigator.language || "").slice(0, 8),
        });
        resolveTunnel(false).then(function (base) {
          if (!base) { pulseDisabled = true; return; }
          postToOracle(base, bodyJson).then(function (res) {
            if (!res || !res.ok) {
              resolveTunnel(true).then(function (fresh) {
                if (fresh && fresh !== base) postToOracle(fresh, bodyJson).catch(function () { pulseDisabled = true; });
                else pulseDisabled = true;
              });
            }
          }).catch(function () {
            resolveTunnel(true).then(function (fresh) {
              if (fresh && fresh !== base) postToOracle(fresh, bodyJson).catch(function () { pulseDisabled = true; });
              else pulseDisabled = true;
            });
          });
        });
      } catch (_) {}
    }

    sendEvent("visit");

    var interacted = false;
    function onInteract() {
      if (interacted) return;
      interacted = true;
      sendEvent("interact");
    }
    window.addEventListener("pointerdown", onInteract, { once: true, passive: true });
    window.addEventListener("keydown", onInteract, { once: true, passive: true });

    var activeSec = 0;
    var sent60 = false;
    var sent180 = false;
    var timer = setInterval(function () {
      if (document.visibilityState === "hidden") return;
      activeSec += 5;
      if (!sent60 && activeSec >= 60) {
        sent60 = true;
        sendEvent("stay_60s");
      }
      if (!sent180 && activeSec >= 180) {
        sent180 = true;
        sendEvent("stay_180s");
        clearInterval(timer);
      }
    }, 5000);

    window.addEventListener("gm-sdk-event", function (e) {
      var name = e && e.detail && e.detail.name;
      if (name === "SDK_GAME_PAUSE") sendEvent("ad_attempt");
      else if (name === "SDK_REWARDED_WATCH_COMPLETE") sendEvent("ad_complete");
    });
  } catch (_) {}
})();
