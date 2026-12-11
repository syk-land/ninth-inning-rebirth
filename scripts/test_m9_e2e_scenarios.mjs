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

def attach_err_traps(page, errs, cons):
  page.on("pageerror", lambda e: errs.append(str(e)))
  page.on("console", lambda m: cons.append(m.text) if m.type == "error" else None)

def apply_state_and_return_weekly(pg, js_fn):
  pg.click("#open-career-shop-btn")
  pg.wait_for_selector(".shop-items-grid", state="attached")
  pg.evaluate(js_fn)
  pg.locator("button:has-text('경기 화면으로')").click()

with sync_playwright() as p:
  browser = p.chromium.launch(headless=True)

  # ── SCENARIO 1: Onboarding -> Custom Create -> Save -> Reload -> Continue ──
  ctx1 = browser.new_context(viewport={"width": 844, "height": 390}, locale="ko-KR")
  pg1 = ctx1.new_page()
  e1, c1 = [], []
  attach_err_traps(pg1, e1, c1)
  pg1.on("dialog", lambda d: d.accept())

  pg1.goto(base_url, wait_until="networkidle")
  # Dismiss first-visit 5-step tour via Skip/Next button or Esc
  pg1.wait_for_selector("#kairo-tut-backdrop")
  skip_btn = pg1.locator(".kairo-tut-btn[data-act='skip']")
  if skip_btn.count() > 0:
    skip_btn.click()
  else:
    pg1.keyboard.press("Escape")
  pg1.click("#custom-create-btn")
  pg1.wait_for_selector("#create-start-btn")
  pg1.click("[data-region='busan_gyeongnam']")
  pg1.locator("button:has-text('좌투우타')").click()
  assert pg1.locator("[data-card-hand='lefty_rb']").inner_text() == "좌투우타"
  pg1.locator(".create-mid-row input[type='number']").fill("99")
  pg1.locator(".create-mid-row select").first.select_option("fireballer")
  assert "#99" in pg1.locator(".nir-card-tier").inner_text()
  pg1.click("#create-start-btn")
  pg1.wait_for_selector(".dashboard-grid")
  assert "#99" in pg1.locator(".nir-card-tier").inner_text()

  # Reload and continue saved run
  pg1.reload(wait_until="networkidle")
  pg1.wait_for_selector("[data-tutorial-target='start-quick']")
  assert "이어하기" in pg1.locator("[data-tutorial-target='start-quick']").inner_text()
  pg1.click("[data-tutorial-target='start-quick']")
  pg1.wait_for_selector(".dashboard-grid")
  assert "#99" in pg1.locator(".nir-card-tier").inner_text()
  assert pg1.locator("[data-card-hand='lefty_rb']").inner_text() == "좌투우타"
  assert not e1 and not c1, (e1, c1)
  ctx1.close()
  print("SCENARIO_1_OK: custom_create_save_reload_continue")

  # ── SCENARIO 2: Tournament Final 3S-4B Manual Play -> Season End -> Offseason 3-Step -> Year 2 ──
  ctx2 = browser.new_context(viewport={"width": 1280, "height": 720}, locale="ko-KR")
  ctx2.add_init_script("localStorage.setItem('ninth_inning_tutorial_seen_v2', '1');")
  pg2 = ctx2.new_page()
  e2, c2 = [], []
  attach_err_traps(pg2, e2, c2)
  pg2.goto(base_url, wait_until="networkidle")
  pg2.click("[data-tutorial-target='start-quick']")
  pg2.wait_for_selector(".dashboard-grid")

  # Inject guaranteed player appearance in Final + route back to weekly to trigger Final modal
  apply_state_and_return_weekly(pg2, """() => {
    const s = window.__gameState;
    const opp = s.league.teams.find(t => !t.isPlayerTeam);
    s.player.batter.contact = 95;
    s.pendingFinal = {
      tournamentKey: 'president_cup',
      opponent: opp,
      status: 'announce',
      rolesPreroll: { bat: true, pitch: false },
    };
    s.paused = true;
  }""")
  pg2.wait_for_selector("[data-modal='final']")
  pg2.locator("[data-modal='final'] button.primary").click()
  pg2.wait_for_selector("[data-modal='final'] .pov-prep-overlay button.primary", timeout=25000)
  pg2.locator("[data-modal='final'] .pov-prep-overlay button.primary").click()
  pg2.wait_for_selector("[data-modal='final'] [data-timing-ring='1']")
  pg2.wait_for_selector("[data-modal='final'] [data-bso-board='1']")

  # Finish the remaining PAs via live skip so Final completes and grants reward
  pg2.locator("[data-modal='final'] button:has-text('건너뛰기')").first.click()
  pg2.wait_for_selector("[data-modal='final'] button:has-text('보너스 수령')", timeout=10000)
  pg2.locator("[data-modal='final'] button:has-text('보너스 수령')").click()
  pg2.wait_for_selector(".dashboard-grid")
  # 결승 우승 시 최초 획득 장비 모달이 뜰 수 있다 — '나중에'로 닫고 진행.
  pg2.wait_for_timeout(400)
  later = pg2.locator("[data-modal='gear-acquired'] button:has-text('나중에')")
  if later.count() > 0 and later.first.is_visible():
    later.first.click()
    pg2.wait_for_selector("[data-modal='gear-acquired']", state="detached")

  # Finish Grade 1 season -> verify renderSeasonEnd + carousel + 3-step Offseason -> Grade 2 start
  apply_state_and_return_weekly(pg2, """() => {
    const s = window.__gameState;
    s.pendingFinal = null;
    s.pendingPostseason = null;
    s.season.finished = true;
  }""")
  pg2.wait_for_selector(".season-end-grid")
  assert "커리어 하이" in pg2.locator(".season-end-grid").inner_text()
  pg2.locator(".season-end-grid button:has-text('시즌 수상')").click()
  pg2.locator(".season-end-grid button:has-text('통산 기록')").click()
  pg2.locator(".season-end-grid button:has-text('확인')").click()

  # Offseason step 1 (pick category) -> step 2 (accept/decline proposal) -> step 3 (next season)
  pg2.wait_for_selector(".modal-backdrop .modal-dialog")
  pg2.wait_for_selector(".modal-backdrop .modal-dialog :text('휴식기')")
  offseason_opt = None
  for opt_label in ["특훈", "전지훈련", "일반훈련", "휴식"]:
    cand = pg2.locator(f".modal-backdrop .modal-dialog button:has-text('{opt_label}'), .modal-backdrop .modal-dialog [role='button']:has-text('{opt_label}')")
    if cand.count() > 0:
      offseason_opt = cand.first
      break
  if offseason_opt is None:
    offseason_opt = pg2.locator(".modal-backdrop .modal-dialog :text('특훈')").first
  offseason_opt.click()
  pg2.wait_for_timeout(120)
  yes_btn = pg2.locator(".modal-backdrop button:has-text('도전한다')")
  if yes_btn.count() > 0 and yes_btn.first.is_visible():
    yes_btn.first.click()
  pg2.wait_for_selector(".modal-backdrop button:has-text('다음 연차')", timeout=10000)
  pg2.locator(".modal-backdrop button:has-text('다음 연차')").click()
  pg2.wait_for_selector(".dashboard-grid")
  assert pg2.evaluate("window.__gameState.player.grade") == 2, "Expected player to advance to Grade 2"
  assert pg2.evaluate("window.__gameState.season.finished") is False
  assert not e2 and not c2, (e2, c2)
  ctx2.close()
  print("SCENARIO_2_OK: final_manual_duel_season_end_offseason_grade2")

  # ── SCENARIO 3: HS Grade 3 Graduation -> Live KBO Draft -> Career Shop -> Early Sangmu ──
  ctx3 = browser.new_context(viewport={"width": 1280, "height": 720}, locale="ko-KR")
  ctx3.add_init_script("localStorage.setItem('ninth_inning_tutorial_seen_v2', '1');")
  pg3 = ctx3.new_page()
  e3, c3 = [], []
  attach_err_traps(pg3, e3, c3)
  pg3.goto(base_url, wait_until="networkidle")
  pg3.click("[data-tutorial-target='start-quick']")
  pg3.wait_for_selector(".dashboard-grid")
  apply_state_and_return_weekly(pg3, """() => {
    const s = window.__gameState;
    s.player.grade = 3;
    s.player.age = 18;
    for (const k of Object.keys(s.player.batter)) s.player.batter[k] = 175;
    for (const k of Object.keys(s.player.pitcher)) s.player.pitcher[k] = 175;
    s.pendingFinal = null;
    s.season.finished = true;
  }""")
  pg3.wait_for_selector(".season-end-grid")
  pg3.locator(".season-end-grid button:has-text('KBO')").click()
  pg3.wait_for_selector(".modal-backdrop button:has-text('지명 시작')")
  pg3.locator(".modal-backdrop button:has-text('지명 시작')").click()

  # Draft animation takes ~0.6s per round (up to 10 rounds)
  join_btn = pg3.locator(".modal-backdrop button:has-text('팀에 합류')")
  join_btn.first.wait_for(state="visible", timeout=15000)
  join_btn.first.click()
  pg3.wait_for_selector(".dashboard-grid")
  pro_stage = pg3.evaluate("window.__gameState.player.stage")
  assert pro_stage in ("pro1", "pro2"), f"Expected KBO stage, got {pro_stage}"

  # Open Career Shop, purchase gear_01_ash_bat, return to dashboard, test Early Sangmu button
  pg3.evaluate("() => { window.__gameState.player.money = 50000; window.__gameState.player.age = 20; }")
  pg3.click("#open-career-shop-btn")
  pg3.wait_for_selector(".shop-items-grid button")
  pg3.locator(".shop-items-grid button").first.click()
  pg3.locator("button:has-text('경기 화면으로')").click()
  pg3.wait_for_selector(".dashboard-grid")
  if pg3.locator("#early-sangmu-btn").count() > 0:
    pg3.click("#early-sangmu-btn")
    pg3.wait_for_selector(".dashboard-grid")
    assert pg3.evaluate("window.__gameState.player.militaryAttemptedThisSeason") is True

  # Test Settings modal Esc self-heal & speed sync + Pro Season-End Salary Negotiation
  pg3.click("#locale-toggle")
  pg3.wait_for_selector(".modal-backdrop")
  pg3.keyboard.press("Escape")
  pg3.wait_for_timeout(120)
  pg3.click("#locale-toggle")
  pg3.wait_for_selector(".modal-backdrop", timeout=5000)
  pg3.locator(".modal-backdrop button:has-text('4x')").click()
  assert pg3.locator("[data-speed-ms='125'].active").count() == 1, "Settings 4x speed failed to sync topbar pill"
  pg3.locator(".modal-backdrop .modal-close").click()

  apply_state_and_return_weekly(pg3, """() => {
    const s = window.__gameState;
    s.player.stage = 'pro1';
    s.player.money = 1000;
    s.player.seasonStats.pa = 500;
    s.player.seasonStats.ab = 430;
    s.player.seasonStats.h = 145;
    s.player.seasonStats.tb = 240;
    s.pendingFinal = null;
    s.pendingPostseason = null;
    s.season.finished = true;
    s.season.salaryResolved = false;
  }""")
  pg3.wait_for_selector(".season-end-grid")
  pg3.locator(".season-end-grid button:has-text('확인')").click()
  pg3.wait_for_selector("dialog[data-modal='salary'][open]", timeout=8000)
  pg3.screenshot(path="/tmp/e2e_salary_modal.png")
  pg3.click("[data-salary-stance='humble_accept']")
  pg3.wait_for_selector("dialog[data-modal='salary'] button:has-text('계속')")
  assert pg3.evaluate("window.__gameState.player.money") > 1000
  pg3.locator("dialog[data-modal='salary'] button:has-text('계속')").click()
  pg3.wait_for_selector(".modal-backdrop .modal-dialog")
  assert not e3 and not c3, (e3, c3)
  ctx3.close()
  print("SCENARIO_3_OK: hs_grad_draft_pro_shop_sangmu_settings_salary")

  # ── SCENARIO 4: 9th-Inning Clutch Live 3S-4B Duel & Spacebar Pause Lock Check ──
  ctx4 = browser.new_context(viewport={"width": 844, "height": 390}, locale="ko-KR")
  ctx4.add_init_script("localStorage.setItem('ninth_inning_tutorial_seen_v2', '1');")
  pg4 = ctx4.new_page()
  e4, c4 = [], []
  attach_err_traps(pg4, e4, c4)
  pg4.goto(base_url, wait_until="networkidle")
  pg4.click("[data-tutorial-target='start-quick']")
  pg4.wait_for_selector(".dashboard-grid")
  apply_state_and_return_weekly(pg4, """() => {
    const s = window.__gameState;
    s.paused = true;
    const batScen = s.masterDb.events.clutchScenarios.find(x => x.role === 'batter');
    s.pendingClutch = { scenario: batScen, rivalId: null };
  }""")
  pg4.wait_for_selector("dialog[data-modal='clutch'][open]")
  pg4.click("#clutch-play-live-btn")
  pg4.wait_for_selector("#clutch-live-stage [data-timing-ring='1']")
  # Wait near smallest ring, press Space (Bug 3 check: must swing, NOT unpause game!)
  pg4.wait_for_timeout(850)
  pg4.keyboard.press("Space")
  assert pg4.evaluate("window.__gameState.paused") is True, "Space inside <dialog open> leaked to global pause toggle!"
  # Complete PA using Take/Quick skip if needed until Continue button appears
  # Keep tapping skip until the PA ends: one tap can land mid-pitch.
  for _ in range(40):
    if pg4.locator("dialog[data-modal='clutch'] button:has-text('계속')").is_visible():
      break
    skip_clutch = pg4.locator("#clutch-live-stage button:has-text('건너뛰기')")
    if skip_clutch.count() > 0 and skip_clutch.first.is_visible():
      try:
        skip_clutch.first.click(timeout=1000)
      except Exception:
        pass  # button re-rendered between pitches; retry next tick
    pg4.wait_for_timeout(450)
  pg4.wait_for_selector("dialog[data-modal='clutch'] button:has-text('계속')", timeout=10000)
  pg4.locator("dialog[data-modal='clutch'] button:has-text('계속')").click()
  assert pg4.locator("dialog[data-modal='clutch']").count() == 0
  assert pg4.evaluate("window.__gameState.pendingClutch") is None

  # Also test In-Season Dilemma modal wiring
  apply_state_and_return_weekly(pg4, """() => {
    const s = window.__gameState;
    const dil = s.masterDb.events.dilemmas[0];
    s.pendingDilemma = { event: dil };
  }""")
  pg4.wait_for_selector("dialog[data-modal='dilemma'][open]", timeout=8000)
  pg4.screenshot(path="/tmp/e2e_dilemma_modal.png")
  pg4.locator("dialog[data-modal='dilemma'] button").first.click()
  pg4.wait_for_selector("dialog[data-modal='dilemma'] button:has-text('계속')")
  pg4.locator("dialog[data-modal='dilemma'] button:has-text('계속')").click()
  assert pg4.locator("dialog[data-modal='dilemma']").count() == 0
  assert not e4 and not c4, (e4, c4)
  ctx4.close()
  print("SCENARIO_4_OK: clutch_live_3s4b_spacebar_isolated_and_dilemma")

  # ── SCENARIO 5: Retirement -> HoF & 1200x630 Share Canvas -> Rebirth Shop -> Run 2 ──
  ctx5 = browser.new_context(viewport={"width": 1280, "height": 720}, locale="ko-KR")
  ctx5.add_init_script("localStorage.setItem('ninth_inning_tutorial_seen_v2', '1');")
  pg5 = ctx5.new_page()
  e5, c5 = [], []
  attach_err_traps(pg5, e5, c5)
  pg5.on("dialog", lambda d: d.accept())
  pg5.goto(base_url, wait_until="networkidle")
  pg5.click("[data-tutorial-target='start-quick']")
  pg5.wait_for_selector(".dashboard-grid")
  apply_state_and_return_weekly(pg5, """() => {
    const s = window.__gameState;
    s.player.careerStats.h = 150;
    s.player.careerStats.hr = 25;
    s.player.stage = 'pro1';  // 은퇴 버튼은 프로 전용 (고교/대학 숨김)
    s.pendingFinal = null;
    s.pendingPostseason = null;
    s.season.finished = true;
  }""")
  pg5.wait_for_selector(".season-end-grid")
  pg5.locator(".season-end-grid button:has-text('은퇴')").click()
  # Retirement now asks for confirmation in a modal
  pg5.wait_for_selector(".modal-backdrop button:has-text('확인')", timeout=5000)
  pg5.locator(".modal-backdrop button:has-text('확인')").last.click()
  pg5.wait_for_selector("#retirement-share-canvas")
  dims = pg5.evaluate("(() => { const c = document.getElementById('retirement-share-canvas'); return [c.width, c.height]; })()")
  assert dims == [1200, 630], f"Unexpected share canvas dims: {dims}"
  assert pg5.locator("#ad-double-rp-btn").count() == 1, "Missing 2x RP ad button on retirement"
  assert pg5.locator("#open-dreamteam-ended-btn").count() == 1, "Missing Dream Team button on retirement"
  assert pg5.evaluate("window.__gameState.regression.legendCards.length") >= 1, "Retired legend card not archived"
  pg5.locator(".season-end-grid button:has-text('상점 보기')").click()
  pg5.wait_for_selector(".shop-header-panel", state="attached")  # rebirth shop opens on the carryover-gear tab
  pg5.locator("button:has-text('메뉴로')").first.click()
  pg5.wait_for_selector("#create-start-btn")
  pg5.click("#create-start-btn")
  pg5.wait_for_selector(".dashboard-grid")
  assert not e5 and not c5, (e5, c5)
  ctx5.close()
  print("SCENARIO_5_OK: retire_share_canvas_rebirth_shop_run2")

  # ── SCENARIO 6: Standalone 3S-4B Shrinking-Ring Minigame (Batter Outs->Revive & Pitcher Mode) ──
  ctx6 = browser.new_context(viewport={"width": 844, "height": 390}, locale="ko-KR")
  ctx6.add_init_script("localStorage.setItem('ninth_inning_tutorial_seen_v2', '1');")
  pg6 = ctx6.new_page()
  e6, c6 = [], []
  attach_err_traps(pg6, e6, c6)
  pg6.goto(base_url, wait_until="networkidle")
  pg6.click("#open-minigame-btn")
  pg6.wait_for_selector("#minigame-lobby")
  pg6.click("#minigame-mode-bat")
  pg6.click("#minigame-start-btn")
  pg6.wait_for_selector("#minigame-arena")

  # Force pitches until 3 outs -> GameOver
  for _ in range(200):
    if pg6.locator("#minigame-gameover").count() > 0:
      break
    if pg6.locator("[data-timing-ring='1']").count() > 0:
      pg6.click("#minigame-action-btn")
      pg6.wait_for_timeout(150)
    else:
      pg6.wait_for_timeout(150)
  pg6.wait_for_selector("#minigame-gameover", timeout=15000)

  # Rewarded Ad Revive back into arena
  pg6.locator("#minigame-gameover button.gold").click()
  pg6.wait_for_selector("#minigame-arena", timeout=10000)
  assert "0 / 3" in pg6.locator("#minigame-life").inner_text()

  # Return & test Pitcher mode full pitch + chase intent selection
  pg6.click("#minigame-arena button:has-text('←')")
  pg6.wait_for_selector("#minigame-lobby")
  pg6.click("#minigame-mode-pit")
  pg6.click("#minigame-start-btn")
  pg6.wait_for_selector("[data-pitch-choice='curve']")
  pg6.click("[data-pitch-choice='curve']")
  pg6.click("[data-intent-choice='chase']")
  pg6.wait_for_timeout(650)
  pg6.click("#minigame-action-btn")
  pg6.wait_for_timeout(500)
  assert not e6 and not c6, (e6, c6)
  ctx6.close()
  print("SCENARIO_6_OK: minigame_3s4b_revive_and_pitcher")

  browser.close()
print("M9_E2E_SCENARIOS_PASS")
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
  assert.equal(exitCode, 0, `Scenario E2E exited with ${exitCode}`);
} finally {
  server.close();
}
