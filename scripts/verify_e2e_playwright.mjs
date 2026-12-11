import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { REPO_ROOT } from "./_test_env.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
  ".webmanifest": "application/manifest+json",
  ".ico": "image/x-icon",
};

const server = http.createServer(async (req, res) => {
  try {
    const cleanUrl = (req.url || "/").split("?")[0];
    const relPath = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
    const absPath = path.resolve(REPO_ROOT, relPath);
    if (!absPath.startsWith(REPO_ROOT)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }
    try {
      const data = await fs.readFile(absPath);
      const ext = path.extname(absPath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      res.end(data);
    } catch {
      if (relPath === "favicon.ico") {
        res.writeHead(204);
        res.end();
      } else {
        res.writeHead(404);
        res.end("Not found");
      }
    }
  } catch (err) {
    res.writeHead(500);
    res.end(String(err));
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const pyScript = `
import sys
from playwright.sync_api import sync_playwright

base_url = sys.argv[1]
matrix = [
  (1280, 720, "en", True),
  (1280, 720, "ko", False),
  (900, 1200, "ko", False),
  (844, 390, "ko", False),
  (844, 390, "en", False),
  (844, 335, "ko", False),
  (844, 275, "ko", False),
  (740, 330, "ko", False),
  (612, 280, "ko", False),
  (390, 844, "ko", False),
]

with sync_playwright() as p:
  browser = p.chromium.launch(headless=True)
  for w, h, loc, check_tutorial in matrix:
    context = browser.new_context(viewport={"width": w, "height": h})
    context.add_init_script(f"localStorage.setItem('ninthinning.locale.v1', '{loc}'); localStorage.setItem('ninth_inning_tutorial_seen_v2', '1');")
    page = context.new_page()
    errors = []
    console_errors = []
    bad_responses = []
    unversioned_src = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    def on_resp(res):
      if res.status >= 400:
        bad_responses.append((res.status, res.url))
      if "/src/" in res.url and res.url.endswith(".js") and "v=20261205a" not in res.url:
        unversioned_src.append(res.url)
    page.on("response", on_resp)

    page.goto(base_url, wait_until="domcontentloaded")
    page.wait_for_selector("#view-root > *")
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 0, f"Start horizontal overflow {overflow}px at {w}x{h} ({loc})"

    # <picture> 는 뷰포트 변경 후 소스를 비동기로 바꾼다 — 기대 소스가 로드될 때까지 기다린다.
    is_landscape_view = w > h and w >= 480
    is_portrait_phone = h > w and w < 640
    expected_hero = "title-hero-landscape.webp" if is_landscape_view else "title-hero.webp"
    # 대기와 판독을 한 번에 — 그 사이 시작 화면이 다시 그려져도 같은 img 에서 값을 읽는다.
    hero_info = page.wait_for_function("""expected => {
      const img = document.querySelector('.start-bg img');
      if (!(img?.complete && img.naturalWidth > 0 && img.currentSrc.endsWith(expected))) return false;
      return { src: img.currentSrc, nw: img.naturalWidth, nh: img.naturalHeight };
    }""", arg=expected_hero, timeout=10000).json_value()
    if is_landscape_view:
      assert hero_info["src"].endswith("title-hero-landscape.webp"), f"Expected landscape hero at {w}x{h}, got {hero_info}"
      assert (hero_info["nw"], hero_info["nh"]) == (960, 540), f"Unexpected landscape hero size at {w}x{h}: {hero_info}"
    else:
      assert hero_info["src"].endswith("title-hero.webp"), f"Expected portrait hero at {w}x{h}, got {hero_info}"
      assert (hero_info["nw"], hero_info["nh"]) == (540, 960), f"Unexpected portrait hero size at {w}x{h}: {hero_info}"

    if w == 1280 and h == 720 and loc == "en":
      page.screenshot(path="/tmp/e2e_start_landscape_1280x720.png")
    elif w == 844 and h == 390 and loc == "ko":
      page.screenshot(path="/tmp/e2e_start_landscape_844x390.png")
    elif w == 390 and h == 844 and loc == "ko":
      page.screenshot(path="/tmp/e2e_start_portrait_390x844.png")

    if is_portrait_phone:
      page.wait_for_selector("#landscape-prompt-banner:not([hidden])")
      banner_txt = page.locator("#landscape-prompt-banner").inner_text()
      assert "가로 화면 권장" in banner_txt and "v2." not in banner_txt, f"Unexpected rotate banner text: {banner_txt}"
      page.click("#dismiss-landscape-prompt")
      assert not page.locator("#landscape-prompt-banner").is_visible(), "Portrait prompt should dismiss"
    else:
      assert not page.locator("#landscape-prompt-banner").is_visible(), f"Landscape prompt leaked at {w}x{h}"

    if check_tutorial:
      page.click("#tutorial-help-btn")
      page.wait_for_selector(".kairo-tut-card")
      page.wait_for_selector(".kairo-tut-ring")
      for _ in range(5):
        if page.locator("#kairo-tut-backdrop").count() > 0:
          page.click(".kairo-tut-btn[data-act='next']")
      assert page.locator("#kairo-tut-backdrop").count() == 0, "Tutorial failed to close"

    if is_landscape_view:
      ss_disp = page.evaluate("getComputedStyle(document.querySelector('.start-screen')).display")
      assert ss_disp == "grid", f"Start screen should be grid on {w}x{h}, got {ss_disp}"
      sa_scroll = page.evaluate("(() => { const s = document.querySelector('.start-actions'); return s ? [s.scrollHeight, s.clientHeight] : [0,0]; })()")
      assert sa_scroll[0] <= sa_scroll[1] + 2, f"Start actions scroll at {w}x{h} ({loc}): {sa_scroll}"
      cbtn_rect = page.evaluate("document.getElementById('custom-create-btn').getBoundingClientRect().toJSON()")
      assert cbtn_rect["bottom"] <= h + 2, f"#custom-create-btn clipped at {w}x{h}: {cbtn_rect}"

    page.click("#custom-create-btn")
    page.wait_for_selector("#create-start-btn")
    overflow_create = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow_create <= 0, f"Create overflow {overflow_create}px at {w}x{h} ({loc})"
    assert page.locator(".create-face-cell").count() == 0, "Dead face gallery should be removed"
    assert page.locator(".create-mid-row select").count() == 2, f"Expected 2 selects (archetype+talent), got {page.locator('.create-mid-row select').count()}"
    assert page.locator("[data-card-hand]").get_attribute("data-card-hand") == "right"
    if w == 844 and h == 390 and loc == "ko":
      page.screenshot(path="/tmp/e2e_create.png")

    if w == 1280 and h == 720 and loc == "ko":
      page.wait_for_timeout(250)
      corner_px = page.evaluate("(() => { const c = document.querySelector('.nir-card-portrait'); const d = c.getContext('2d').getImageData(8, 8, 1, 1).data; return [d[0], d[1], d[2], d[3]]; })()")
      assert corner_px[0] < 140, f"Sprite portrait corner tinted red/gray on Gwangju: {corner_px}"
      page.screenshot(path="/tmp/e2e_create_gwangju.png")

    if is_landscape_view:
      cg_disp = page.evaluate("getComputedStyle(document.querySelector('.create-grid-desktop')).display")
      assert cg_disp == "grid", f"Create grid should be grid on {w}x{h}, got {cg_disp}"
      vr_create = page.evaluate("(() => { const v = document.getElementById('view-root'); const b = document.getElementById('create-start-btn').getBoundingClientRect(); return [v.scrollHeight, v.clientHeight, b.bottom, window.innerHeight]; })()")
      assert vr_create[0] <= vr_create[1] + 2, f"Create vertical scroll at {w}x{h} ({loc}): {vr_create}"
      assert vr_create[2] <= vr_create[3] + 2, f"Start button clipped below fold at {w}x{h} ({loc}): {vr_create}"

    page.click("[data-region='busan_gyeongnam']")
    if w == 1280 and h == 720 and loc == "ko":
      page.wait_for_timeout(120)
      page.screenshot(path="/tmp/e2e_create_busan.png")
    page.click("#create-start-btn")
    page.wait_for_selector(".dashboard-grid")
    page.wait_for_selector(".kairo-stage-canvas")

    overflow_weekly = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow_weekly <= 0, f"Weekly overflow {overflow_weekly}px at {w}x{h} ({loc})"

    if w == 390 and h == 844 and loc == "ko":
      page.evaluate("() => { window.__gameState.player.money = 30500; window.__updateHudChrome(); }")
      money_chip = page.locator(".hud-money")
      assert money_chip.inner_text() == "3억 500만원"
      assert money_chip.evaluate("""chip => {
        const { left, right } = chip.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && chip.scrollWidth <= chip.clientWidth;
      }"""), "Weekly cash chip is clipped at 390px"

    if is_landscape_view:
      if h <= 450:
        tb_h = page.evaluate("document.querySelector('.topbar').getBoundingClientRect().height")
        assert tb_h <= 40, f"Topbar wrapped/tall ({tb_h}px) at {w}x{h} ({loc})"
      assert not page.locator("#speed-toggle").is_visible(), "Hidden #speed-toggle leaked into layout"
      grid_display = page.evaluate("getComputedStyle(document.querySelector('.dashboard-grid')).display")
      assert grid_display == "grid", f"Expected grid layout on landscape {w}x{h}, got {grid_display}"
      page.wait_for_selector(".nir-player-card")
      assert page.locator(".dash-col-left").is_visible()
      assert page.locator(".dash-col-center").is_visible()
      assert page.locator(".dash-col-right").is_visible()
      assert not page.locator(".mobile-tablist").is_visible()
      stage_h = page.evaluate("document.querySelector('.kairo-stage-canvas').getBoundingClientRect().height")
      assert stage_h >= 100, f"Stadium canvas squashed ({stage_h}px) at {w}x{h} ({loc})"
      vr_wk = page.evaluate("(() => { const v = document.getElementById('view-root'); return [v.scrollHeight, v.clientHeight]; })()")
      assert vr_wk[0] <= vr_wk[1] + 2, f"Weekly root vertical scroll {vr_wk} at {w}x{h} ({loc})"
      if h >= 310:
        for col_cls in [".dash-col-left", ".dash-col-center", ".dash-col-right", ".kairo-dock-content"]:
          col_m = page.evaluate(f"(() => {{ const el = document.querySelector('{col_cls}'); return [el.scrollHeight, el.clientHeight]; }})()")
          assert col_m[0] <= col_m[1] + 2, f"{col_cls} vertical scroll {col_m} at {w}x{h} ({loc})"
      # 1-click Kairosoft dock tab switch
      page.click("[data-weekly-tab='stats']")
      assert page.locator("[data-weekly-tab='stats']").get_attribute("aria-selected") == "true"
      page.click("[data-weekly-tab='train']")
      assert page.locator("[data-weekly-tab='train']").get_attribute("aria-selected") == "true"
    else:
      page.click("[data-tab='left']")
      page.wait_for_selector(".nir-player-card")
      assert page.locator("#dash-col-left").is_visible()
      page.click("[data-tab='right']")
      assert page.locator("#dash-col-right").is_visible()

    page.click("#open-career-shop-btn")
    page.wait_for_selector(".shop-items-grid button")
    overflow_shop = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow_shop <= 0, f"Shop overflow {overflow_shop}px at {w}x{h} ({loc})"

    assert len(errors) == 0, f"Page errors at {w}x{h} ({loc}): {errors}"
    assert len(console_errors) == 0, f"Console errors at {w}x{h} ({loc}): {console_errors}"
    assert len(bad_responses) == 0, f"HTTP errors at {w}x{h} ({loc}): {bad_responses}"
    assert len(unversioned_src) == 0, f"Unversioned src JS imports at {w}x{h}: {unversioned_src}"
    context.close()
    print(f"E2E_CASE_OK: {w}x{h} {loc}")

  # Fresh first-visit Korean auto-detection + 5-step interactive spotlight flow
  ctx_ko = browser.new_context(viewport={"width": 1280, "height": 720}, locale="ko-KR")
  page_ko = ctx_ko.new_page()
  ko_errors = []
  ko_console = []
  page_ko.on("pageerror", lambda e: ko_errors.append(str(e)))
  page_ko.on("console", lambda m: ko_console.append(m.text) if m.type == "error" else None)

  page_ko.goto(base_url, wait_until="networkidle")
  assert page_ko.evaluate("document.documentElement.lang") == "ko", "Browser ko-KR should auto-select ko"
  page_ko.wait_for_selector("#kairo-tut-backdrop .kairo-tut-title")
  assert "1/5" in page_ko.locator("#kairo-tut-title").inner_text()
  page_ko.click("#custom-create-btn")
  page_ko.wait_for_selector("#create-start-btn")
  page_ko.wait_for_timeout(150)
  assert "2/5" in page_ko.locator("#kairo-tut-title").inner_text()
  page_ko.click("#create-start-btn")
  page_ko.wait_for_selector(".dashboard-grid")
  page_ko.wait_for_timeout(150)
  assert "3/5" in page_ko.locator("#kairo-tut-title").inner_text()
  page_ko.click(".kairo-tut-btn[data-act='next']")
  assert "4/5" in page_ko.locator("#kairo-tut-title").inner_text()
  page_ko.click(".kairo-tut-btn[data-act='next']")
  page_ko.wait_for_timeout(150)
  assert "5/5" in page_ko.locator("#kairo-tut-title").inner_text()
  page_ko.click(".kairo-tut-btn[data-act='next']")
  assert page_ko.locator("#kairo-tut-backdrop").count() == 0, "Auto tour should finish after step 5"
  assert not ko_errors and not ko_console, (ko_errors, ko_console)
  ctx_ko.close()
  print("E2E_CASE_OK: first_visit_ko_5step_tour")

  # Season-End Summary + 3S-4B Shrinking-Circle Batter & Pitcher Minigame (844x390 ko)
  ctx_feat = browser.new_context(viewport={"width": 844, "height": 390}, locale="ko-KR")
  ctx_feat.add_init_script("localStorage.setItem('ninthinning.locale.v1', 'ko'); localStorage.setItem('ninth_inning_tutorial_seen_v2', '1');")
  pg = ctx_feat.new_page()
  feat_errors = []
  feat_console = []
  pg.on("pageerror", lambda e: feat_errors.append(str(e)))
  pg.on("console", lambda m: feat_console.append(m.text) if m.type == "error" else None)

  # 1) Season-End Summary + Coach Hint + Injury Undo Ad + Season Retry Ad check
  pg.goto(base_url, wait_until="networkidle")
  pg.click("[data-tutorial-target='start-quick']")
  pg.wait_for_selector(".dashboard-grid")
  pg.evaluate("""() => {
    window.__gameState.season.weeklyHints = [{ presetKey: 'slugger', nameKo: '전설 코치', nameEn: 'Legend Coach', mult: 1.35, claimedThisWeek: false }];
  }""")
  pg.click("#lang-quick-toggle")
  pg.click("#lang-quick-toggle")
  pg.wait_for_selector(".kairo-coach-hint-badge")
  assert pg.locator(".kairo-coach-hint-badge").count() >= 1, "Missing coach hint badge"
  dock_m = pg.evaluate("(() => { const el = document.querySelector('.kairo-dock-content'); return [el.scrollHeight, el.clientHeight]; })()")
  assert dock_m[0] <= dock_m[1] + 2, f".kairo-dock-content vertical scroll overflow with coach hint: {dock_m}"

  pg.evaluate("""() => {
    window.__gameState.player.injury = { severity: 'major', weeksLeft: 4 };
  }""")
  pg.click("#lang-quick-toggle")
  pg.click("#lang-quick-toggle")
  pg.wait_for_selector("#ad-undo-injury-inline-btn")
  assert pg.locator("#ad-undo-injury-inline-btn").count() == 1, "Missing inline injury undo ad button"

  pg.evaluate("""() => {
    window.__gameState.player.injury = null;
    window.__gameState.pendingFinal = null;
    window.__gameState.pendingPostseason = null;
    window.__gameState.season.finished = true;
  }""")
  pg.click("#lang-quick-toggle")
  pg.click("#lang-quick-toggle")
  pg.wait_for_selector(".season-end-grid")
  end_text = pg.locator(".season-end-grid").inner_text()
  assert "커리어 하이" in end_text, f"Missing Career High panel on season-end: {end_text[:120]}"
  assert pg.locator("#ad-season-retry-btn").count() == 1, "Missing season replay ad button"
  assert pg.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "Season-end horizontal overflow"
  # 언어 토글 직후 재렌더와 겹치지 않도록 버튼이 안정적으로 보일 때까지 기다린다.
  confirm_loc = pg.locator(".season-end-grid button.primary:has-text('확인')")
  confirm_loc.wait_for(state="visible")
  pg.wait_for_timeout(200)
  confirm_box = confirm_loc.bounding_box()
  viewport_height = pg.evaluate("window.innerHeight")
  assert confirm_box and confirm_box["y"] >= 0 and confirm_box["y"] + confirm_box["height"] <= viewport_height, (
    f"Season-end confirm button outside 844x390 viewport: {confirm_box}, height={viewport_height}"
  )
  pg.screenshot(path="/tmp/e2e_season_end.png")

  # 2) Standalone 3S-4B Shrinking-Ring Minigame (Batter + Pitcher)
  pg.goto(base_url, wait_until="networkidle")
  pg.wait_for_selector("#open-minigame-btn")
  pg.click("#open-minigame-btn")
  pg.wait_for_selector("#minigame-lobby")
  assert pg.evaluate("getComputedStyle(document.querySelector('.minigame-lobby')).display") == "grid"

  # Batter mode
  pg.click("#minigame-mode-bat")
  pg.click("#minigame-start-btn")
  pg.wait_for_selector("#minigame-arena")
  pg.wait_for_selector("[data-bso-board='1']")
  pg.wait_for_selector("[data-timing-core='1']")
  pg.wait_for_selector("[data-timing-ring='1']")
  assert pg.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "Minigame bat horizontal overflow"
  r1 = float(pg.locator("[data-timing-ring='1']").get_attribute("r"))
  pg.wait_for_function("r0 => { const el = document.querySelector('[data-timing-ring]'); return el && parseFloat(el.getAttribute('r')) < r0; }", arg=r1, timeout=3000)
  r2 = float(pg.locator("[data-timing-ring='1']").get_attribute("r"))
  assert r2 < r1, f"Shrinking ring did not shrink in batter mode: r1={r1}, r2={r2}"
  pg.screenshot(path="/tmp/e2e_minigame_bat.png")
  pg.click("#minigame-take-btn")
  pg.wait_for_timeout(500)
  # Should still be alive in 3S-4B game (either next count B/S or new PA, not instant game-over)
  assert pg.locator("#minigame-arena").count() == 1, "Take on pitch 1 should not trigger instant game over"

  # Pitcher mode
  pg.click("#minigame-arena button:has-text('←')")
  pg.wait_for_selector("#minigame-lobby")
  pg.click("#minigame-mode-pit")
  pg.click("#minigame-start-btn")
  pg.wait_for_selector("#minigame-arena")
  pg.wait_for_selector("[data-pitch-choice='slider']")
  pg.wait_for_selector("[data-intent-choice='chase']")
  pg.wait_for_selector("[data-timing-ring='1']")
  pr1 = float(pg.locator("[data-timing-ring='1']").get_attribute("r"))
  pg.wait_for_timeout(260)
  pr2 = float(pg.locator("[data-timing-ring='1']").get_attribute("r"))
  assert pr2 < pr1, f"Shrinking ring did not shrink in pitcher mode: r1={pr1}, r2={pr2}"
  pg.screenshot(path="/tmp/e2e_minigame_pit.png")
  pg.click("#minigame-action-btn")
  pg.wait_for_timeout(500)

  # 3) Legend Dream Team & CPU 18-Stage Quest
  pg.goto(base_url, wait_until="networkidle")
  pg.click("#open-dreamteam-btn")
  pg.wait_for_selector("#dreamteam-root")
  assert pg.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "Dream Team horizontal overflow"
  pg.click("#dreamteam-tab-quest")
  pg.wait_for_selector("[data-stage-id='bronze_1']")
  pg.click("[data-stage-id='bronze_1']")
  pg.wait_for_selector("#dreamteam-match-arena")
  pg.click("#dreamteam-to-clutch-btn")
  if pg.locator("#dreamteam-clutch-box").count() > 0:
    pg.click("#dreamteam-clutch-tactic-btn")
    tactic_btns = pg.locator("#dreamteam-clutch-box > div > div > button")
    if tactic_btns.count() > 0:
      tactic_btns.first.click()
    elif pg.locator("#dreamteam-clutch-auto-btn").count() > 0:
      pg.click("#dreamteam-clutch-auto-btn")
  if pg.locator("#dreamteam-sim-end-btn").count() > 0:
    pg.click("#dreamteam-sim-end-btn")
  pg.click("#dreamteam-back-btn")
  pg.wait_for_selector(".start-screen")

  # 4) Career Cash Shop Staff 10% Bundle + Cart Checkout
  pg.goto(base_url, wait_until="networkidle")
  pg.click("[data-tutorial-target='start-quick']")
  pg.wait_for_selector(".dashboard-grid")
  pg.evaluate("""() => {
    window.__gameState.player.stage = 'pro1';
    window.__gameState.player.money = 120000;
  }""")
  if pg.locator("#tab-btn-right").is_visible():
    pg.click("#tab-btn-right")
  pg.click("#open-career-shop-btn")
  pg.wait_for_selector("[data-cart-item]")
  # Gear is tournament-only now (not sold); cart-buy the first two sellable items.
  cart_ids = pg.evaluate("() => [...document.querySelectorAll('[data-cart-item]')].filter(b => !b.disabled).slice(0, 2).map(b => b.dataset.cartItem)")
  assert len(cart_ids) == 2, f"Expected 2 cart-able shop items, got {cart_ids}"
  for cid in cart_ids:
    pg.click(f"[data-cart-item='{cid}']")
  pg.wait_for_selector("#shop-cart-buy-btn")
  pg.click("#shop-cart-buy-btn")
  pg.wait_for_function("ids => ids.every(id => window.__gameState.player.ownedShopItems.includes(id))", arg=cart_ids)
  pg.click("button:has-text('스태프')")
  pg.wait_for_selector("#buy-staff-bundle-btn")
  pg.click("#buy-staff-bundle-btn")
  pg.wait_for_function("() => window.__gameState.player.ownedShopItems.includes('staff_01_video_analyst')")

  # 5) D-30 Posting Countdown Modal -> NPB Sign
  pg.click("button:has-text('경기 화면으로')")
  pg.wait_for_selector(".dashboard-grid")
  pg.evaluate("""() => {
    const p = window.__gameState.player;
    p.stage = 'pro1';
    p.kboSeasons = 6;
    for (const k of ['contact','power','eye','speed','defense']) p.batter[k] = 175;
    for (const k of ['velocity','control','breaking','stamina','mental']) p.pitcher[k] = 165;
    window.__gameState.pendingFinal = null;
    window.__gameState.pendingPostseason = null;
    window.__gameState.season.finished = true;
  }""")
  pg.click("#lang-quick-toggle")
  pg.click("#lang-quick-toggle")
  pg.wait_for_selector(".season-end-grid button.primary:has-text('확인')")
  pg.click(".season-end-grid button.primary:has-text('확인')")
  pg.wait_for_selector("#open-d30-window-btn")
  pg.click("#open-d30-window-btn")
  pg.wait_for_selector("dialog.overseas-d30-modal[open]")
  for _ in range(8):
    if pg.locator("[data-choice-opt='quiet_talks']").count() > 0:
      break
    if pg.locator("#d30-skip-btn:enabled").count() > 0:
      pg.click("#d30-skip-btn")
  assert pg.locator("[data-choice-opt='quiet_talks']").count() == 1, "Expected D-20 media choice"
  pg.click("[data-choice-opt='quiet_talks']")
  while pg.locator("[data-sign-offer]").count() == 0 and pg.locator("#d30-skip-btn:enabled").count() > 0:
    pg.click("#d30-skip-btn")
    if pg.locator("[data-choice-opt='skip_medical_only']").count() > 0:
      pg.click("[data-choice-opt='skip_medical_only']")
  assert pg.locator("[data-sign-offer]").count() >= 1, "Expected at least 1 active D-30 offer"
  pg.locator("[data-sign-offer]").first.click()
  pg.wait_for_selector(".dashboard-grid")

  # 6) Static SEO Guide Page (guide.html) responsive table + accordion check
  pg.goto(f"{base_url}/guide.html", wait_until="domcontentloaded")
  pg.wait_for_selector("#faq-accordion details")
  assert pg.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "guide.html horizontal overflow on desktop"
  pg.click("#faq-accordion [command='--toggle-all']")
  assert pg.evaluate("Array.from(document.querySelectorAll('#faq-accordion details')).every(d => d.open)")
  pg.set_viewport_size({"width": 390, "height": 844})
  assert pg.evaluate("document.documentElement.scrollWidth - window.innerWidth") <= 0, "guide.html horizontal overflow on 390px mobile"

  assert not feat_errors and not feat_console, (feat_errors, feat_console)
  ctx_feat.close()
  print("E2E_CASE_OK: season_end_and_3s4b_minigame")

  browser.close()
print("PLAYWRIGHT_E2E_PASS")
`;

try {
  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn("/opt/pw-venv/bin/python", ["-c", pyScript, baseUrl], {
      stdio: "inherit",
      env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: "/root/.cache/ms-playwright" },
    });
    child.on("error", reject);
    child.on("close", resolve);
  });
  assert.equal(exitCode, 0, `Playwright E2E exited with ${exitCode}`);
} finally {
  server.close();
}
