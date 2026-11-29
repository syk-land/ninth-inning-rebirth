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
import json, sys
from playwright.sync_api import sync_playwright

base_url = sys.argv[1]
matrix = [
  (1280, 720, "en", True),
  (1280, 720, "ko", False),
  (390, 844, "en", False),
  (390, 844, "ko", False),
]

with sync_playwright() as p:
  browser = p.chromium.launch(headless=True)
  for w, h, loc, check_tutorial in matrix:
    context = browser.new_context(viewport={"width": w, "height": h})
    # Pre-seed locale; on first test let tutorial auto-open or test '?' button
    context.add_init_script(f"localStorage.setItem('ninthinning.locale.v1', '{loc}'); localStorage.setItem('ninth_inning_tutorial_seen_v2', '1');")
    page = context.new_page()
    errors = []
    console_errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

    page.goto(base_url, wait_until="domcontentloaded")
    page.wait_for_selector("#view-root > *")
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow <= 0, f"Start horizontal overflow {overflow}px at {w}x{h} ({loc})"

    if check_tutorial:
      page.click("#tutorial-help-btn")
      page.wait_for_selector(".kairo-tut-card")
      page.click(".kairo-tut-btn[data-act='next']")
      page.click(".kairo-tut-btn[data-act='next']")
      page.click(".kairo-tut-btn[data-act='next']")
      assert page.locator("#kairo-tut-backdrop").count() == 0, "Tutorial failed to close"

    page.click("#custom-create-btn")
    page.wait_for_selector("#create-start-btn")
    overflow_create = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow_create <= 0, f"Create overflow {overflow_create}px at {w}x{h} ({loc})"

    page.click("[data-club-id='kbo_busan']")
    page.click("#create-start-btn")
    page.wait_for_selector(".dashboard-grid")
    page.wait_for_selector(".kairo-stage-canvas")

    overflow_weekly = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow_weekly <= 0, f"Weekly overflow {overflow_weekly}px at {w}x{h} ({loc})"

    if w >= 960:
      page.wait_for_selector(".nir-player-card")
      assert page.locator(".dash-col-left").is_visible()
      assert page.locator(".dash-col-center").is_visible()
      assert page.locator(".dash-col-right").is_visible()
    else:
      page.click("[data-tab='left']")
      page.wait_for_selector(".nir-player-card")
      assert page.locator("#dash-col-left").is_visible()
      page.click("[data-tab='right']")
      assert page.locator("#dash-col-right").is_visible()

    page.click("#open-career-shop-btn")
    page.wait_for_selector("button")
    overflow_shop = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    assert overflow_shop <= 0, f"Shop overflow {overflow_shop}px at {w}x{h} ({loc})"

    assert len(errors) == 0, f"Page errors at {w}x{h} ({loc}): {errors}"
    assert len(console_errors) == 0, f"Console errors at {w}x{h} ({loc}): {console_errors}"
    context.close()
    print(f"E2E_CASE_OK: {w}x{h} {loc}")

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
