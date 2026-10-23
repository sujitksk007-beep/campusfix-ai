import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

// Local visual/interaction QA only. API fixtures below exist solely inside an isolated
// browser context; the application never has a demo account or authentication bypass.
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
const uiBase = process.env.UI_TEST_BASE_URL || "http://127.0.0.1:3102";
const executablePath = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const artifacts = path.resolve("test-results");
await fs.mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });
const results = [];

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  assert.equal((await page.goto(base))?.status(), 200);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.screenshot({ path: path.join(artifacts, "home-desktop.png"), fullPage: true });
  await page.getByRole("link", { name: /^Sign in/ }).click();
  await page.getByRole("heading", { name: /Sign in/i }).first().waitFor();
  await page.screenshot({ path: path.join(artifacts, "login-desktop.png"), fullPage: true });
  results.push("Public landing and sign-in render at desktop size.");

  // Check the actual backend before introducing any browser-only UI fixtures.
  for (const route of ["/api/me", "/api/complaints", "/api/hostels", "/api/admin/staff", "/api/admin/settings", "/api/notifications"]) {
    const response = await context.request.get(`${base}${route}`);
    assert.equal(response.status(), 401, `${route} must require real authentication`);
    assert.ok((await response.json()).error);
  }
  const csrf = await context.request.post(`${base}/api/complaints`, { headers: { Origin: "https://untrusted.invalid" }, data: { title: "Untrusted submission" } });
  assert.equal(csrf.status(), 403);
  results.push("Actual unauthenticated data endpoints return 401; cross-origin mutations return 403.");

  await page.goto(`${base}/student`);
  await page.waitForURL(`${base}/login`);
  results.push("Protected student workspace redirects to sign in.");

  // With an unconfigured local service, verify explicit failure rather than fake OTP success.
  if (process.env.TEST_UNCONFIGURED === "1") {
    await page.locator('input[type="email"]').fill("visual-test@nitp.ac.in");
    await page.getByRole("button", { name: /Send Magic Link/i }).click();
    await page.getByRole("alert", { name: /Cannot reach|wait a moment/i }).waitFor();
    await page.screenshot({ path: path.join(artifacts, "login-setup-required.png"), fullPage: true });
    results.push("Unconfigured OTP delivery shows a service error and stays on email entry.");
  }
  
  // Test rate limit UI cooldown
  if (process.env.TEST_LEGACY_AUTH === "1") {
  const rateLimitContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await rateLimitContext.route("**/auth/v1/otp*", route => {
    return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ code: "over_email_send_rate_limit", message: "email rate limit exceeded" }) });
  });
  const rateLimitPage = await rateLimitContext.newPage();
  await rateLimitPage.goto(`${base}/login`);
  await rateLimitPage.locator('input[type="email"]').fill("rate-limit-test@nitp.ac.in");
  await rateLimitPage.getByRole("button", { name: "Send Magic Link" }).click();
  
  // Wait for the UI to display the cooldown
  await rateLimitPage.getByRole("button", { name: /Please wait/i }).waitFor();
  
  // Verify the button is disabled
  const button = rateLimitPage.getByRole("button", { name: /Please wait/i });
  assert.equal(await button.isDisabled(), true);
  
  // Verify the error message is displayed
  assert.match(await rateLimitPage.locator('text="Too many requests. Please wait a moment and try again."').innerText(), /Too many requests/);
  
  results.push("Login page displays cooldown and disables button on 429 rate limit response.");
  await rateLimitContext.close();
  }

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1 });
  const mobilePage = await mobile.newPage();
  for (const url of ["/", "/login"]) {
    await mobilePage.goto(`${base}${url}`, { waitUntil: "domcontentloaded" });
    await mobilePage.getByRole("heading").first().waitFor();
    if (url === "/login" && process.env.TEST_LEGACY_AUTH !== "1") await mobilePage.locator('.cl-signIn-root').waitFor({timeout:20000});
    assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= 390 && window.innerWidth <= 390), true, `${url} overflows the actual 390px mobile viewport`);
    await mobilePage.screenshot({ path: path.join(artifacts, url === "/" ? "home-mobile.png" : "login-mobile.png"), fullPage: true });
  }
  results.push("Landing and sign-in have no horizontal overflow on a 390px phone.");
  await mobile.close();

  const errors = [];
  const roles = {
    student: ["/student", "/student/new-complaint", "/notifications"],
    staff: ["/staff"],
    admin: ["/admin", "/admin/hostels", "/admin/staff", "/admin/settings"],
  };
  for (const [role, pages] of Object.entries(roles)) {
    const visualContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const profile = { id: "11111111-1111-4111-8111-111111111111", role, email: role === "student" ? "ui-test@nitp.ac.in" : "ui-test@example.com", full_name: "UI test account", department: role === "staff" ? "Civil Maintenance" : null, phone: null, active: true, call_enabled: false };
    await visualContext.route("**/api/**", route => {
      const pathname = new URL(route.request().url()).pathname;
      const responses = {
        "/api/me": { profile }, "/api/complaints": { complaints: [] },
        "/api/hostels": { hostels: [] }, "/api/notifications": { notifications: [] },
        "/api/admin/staff": { staff: [], invites: [] },
        "/api/admin/settings": { profile, departments: ["IT Support", "Civil Maintenance", "Electrical Maintenance", "Mess & Food Safety", "Housekeeping", "Campus Security", "General Administration"], services: { database: true, email: true, calls: false }, scheduler_configured: false },
      };
      return route.fulfill({ status: pathname in responses ? 200 : 404, contentType: "application/json", body: JSON.stringify(responses[pathname] || { error: "Unexpected test request" }) });
    });
    const visualPage = await visualContext.newPage();
    visualPage.on("pageerror", error => errors.push(error.message));
    for (const url of pages) {
      const response = await visualPage.goto(`${uiBase}${url}`);
      assert.equal(response?.status(), 200, `${url} route must exist`);
      await visualPage.locator("#workspace h1").waitFor();
      await visualPage.screenshot({ path: path.join(artifacts, `workspace-${url.slice(1).replaceAll("/", "-")}.png`), fullPage: true });
      await visualPage.setViewportSize({ width: 390, height: 844 });
      const isOverflowing = await visualPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      if (isOverflowing) {
        const widest = await visualPage.evaluate(() => {
          let elements = [];
          document.querySelectorAll('*').forEach(e => {
            if(e.scrollWidth > window.innerWidth) elements.push(e.tagName + '.' + e.className + ' (' + e.scrollWidth + 'px)');
          });
          return elements;
        });
        console.error("OVERFLOWING ELEMENTS:", widest);
      }
      assert.equal(!isOverflowing, true, `${url} overflows mobile viewport`);
      await visualPage.screenshot({ path: path.join(artifacts, `mobile-${url.slice(1).replaceAll("/", "-")}.png`), fullPage: true });
      await visualPage.setViewportSize({ width: 1440, height: 1000 });
    }
    await visualContext.close();
  }
  assert.deepEqual(errors, [], "Workspace client errors");
  results.push("Isolated UI fixtures verify all role workspaces, honest empty states and mobile layouts without client crashes.");
  await fs.writeFile(path.join(artifacts, "browser-results.json"), JSON.stringify({ base, results, liveAuthTested: false, liveVoiceTested: false, uiFixturesOnlyForPrivateScreens: true }, null, 2));
  console.log(results.join("\n"));
} finally {
  await browser.close();
}
