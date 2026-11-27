import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import fs from "node:fs/promises";
import sharp from "sharp";

// All authenticated data and mutations are intercepted inside this browser context.
const base = process.env.UI_TEST_BASE_URL || "http://127.0.0.1:3102";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const hostel = { id: uuid(10), name: "Test Hostel", active: true };
const issue = {
  id: uuid(20), reporter_id: uuid(1), public_id: "CF-TEST", title: "Leaking pipe",
  description: "Water leaks from the bathroom pipe.", department: "Civil Maintenance",
  hostel_id: hostel.id, location: "Test Hostel · Room 101", category: "Water",
  status: "resolved", priority: "high", priority_reason: "Water supply disrupted",
  stacked_count: 0, image_path: `${uuid(1)}/private.png`, resolution_note: "Pipe repaired and checked for leaks.",
  created_at: "2026-10-20T12:00:00Z", updated_at: "2026-10-20T13:00:00Z",
};
const errors = [];
const results = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  let role = "student";
  let status = "resolved";
  const patches = [];
  const submissions = [];
  let uploads = 0;
  await context.route("**/api/**", async route => {
    const pathname = new URL(route.request().url()).pathname;
    const method = route.request().method();
    const send = (body, code = 200) => route.fulfill({ status: code, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/me") return send({ profile: { id: uuid(1), role, email: "test@example.com", full_name: "Test User", active: true } });
    if (pathname === "/api/notifications") return send({ notifications: [], unread: 0 });
    if (pathname === "/api/complaints/stats") return send({ stats: { total: 1, pending: status === "pending_approval" ? 1 : 0, active: 0, resolved: 0 } });
    if (pathname === "/api/hostels") return send({ hostels: [hostel] });
    if (pathname === "/api/floors") return send({floors:[{id:uuid(11),label:"Ground Floor"}]});
    if (pathname === "/api/rooms") return send({rooms:[{id:uuid(12),room:"101",block:"Main",floor:"Ground Floor"}],total:1});
    if (pathname === "/api/admin/staff") return send({ staff: [
      { id: uuid(4), email: "active@example.com", full_name: "Active Technician", department: issue.department, active: true, hostel_ids: [hostel.id], phone: null },
      { email: "invited@example.com", full_name: "Not Activated", department: issue.department, active: true, hostel_ids: [hostel.id] },
    ] });
    if (pathname === "/api/uploads") {
      uploads++;
      return send({ path: issue.image_path }, 201);
    }
    if (pathname === "/api/complaints" && method === "POST") {
      submissions.push(route.request().postDataJSON());
      return submissions.length === 1 ? send({ error: "Temporary test failure; retry." }, 503) : send({ complaint: issue }, 201);
    }
    if (pathname === "/api/complaints") return send({ complaints: [{ ...issue, status }] });
    if (pathname === `/api/complaints/${issue.id}` && method === "PATCH") {
      const body = route.request().postDataJSON();
      patches.push(body);
      status = body.status;
      return send({ complaint: { ...issue, status } });
    }
    if (pathname === `/api/complaints/${issue.id}`) return send({
      complaint: { ...issue, status },
      image_url: "/branding/nit-patna-logo.png",
      updates: [{ id: uuid(30), note: "Technician completed the repair.", status: "resolved", created_at: issue.updated_at }],
    });
    return send({ error: "Unexpected fixture request" }, 404);
  });
  const page = await context.newPage();
  page.on("pageerror", err => errors.push(err.message));
  await page.goto(`${base}/student/complaints/${issue.id}`);
  await page.getByText("Technician completed the repair.", { exact: true }).waitFor();
  assert.equal(await page.getByAltText("Complaint Evidence").getAttribute("src"), "/branding/nit-patna-logo.png");
  await page.getByRole("button", { name: "Confirm resolution", exact: true }).click();
  await page.getByText("Verified", { exact: true }).waitFor();
  assert.equal(patches.at(-1).status, "verified");
  status = "resolved";
  await page.reload();
  assert.equal(await page.getByRole("button", { name: "Reopen issue", exact: true }).isDisabled(), true);
  await page.getByLabel("Reason to reopen").fill("The pipe still leaks after the repair.");
  await page.getByRole("button", { name: "Reopen issue", exact: true }).click();
  await page.getByText("Pending Review", { exact: true }).waitFor();
  assert.equal(patches.at(-1).status, "pending_approval");
  assert.match(patches.at(-1).note, /still leaks/);
  results.push("Student timeline, signed evidence, verification and reasoned reopening work.");

  await page.goto(`${base}/student/new-complaint`);
  await page.getByPlaceholder("e.g. Water leaking in bathroom").fill("Leaking bathroom pipe");
  await page.getByPlaceholder(/Describe the issue in detail/).fill("A pipe is leaking in the bathroom and needs repair.");
  await page.locator("select").filter({has:page.locator(`option[value="${hostel.id}"]`)}).selectOption(hostel.id);
  await page.getByLabel("Floor",{exact:true}).selectOption(uuid(11));
  await page.getByLabel("Room",{exact:true}).selectOption(uuid(12));
  const testPhoto=await sharp({create:{width:32,height:32,channels:3,background:'#456789'}}).png().toBuffer();
  await page.getByLabel("Photo evidence").setInputFiles({ name: "test.png", mimeType: "image/png", buffer:testPhoto });
  await page.getByRole('button',{name:'Remove photo / submit text only',exact:true}).waitFor();
  await page.getByRole("button", { name: "Submit Report", exact: true }).click();
  await page.getByText("Temporary test failure; retry.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Submit Report", exact: true }).click();
  await page.waitForURL(`${base}/student/complaints/${issue.id}`);
  assert.equal(submissions.length, 2);
  assert.ok(submissions[0].request_id);
  assert.equal(submissions[0].request_id, submissions[1].request_id);
  assert.equal(submissions[1].image_path, issue.image_path);
  assert.equal(uploads, 1);
  results.push("Photo upload and complaint retry reuse the upload and request ID.");

  role = "admin";
  status = "pending_approval";
  await page.goto(`${base}/admin`);
  await page.getByRole("button", { name: "Approve & Assign", exact: true }).waitFor();
  assert.equal(await page.locator("option").filter({ hasText: "Not Activated" }).count(), 0);
  await page.locator("select").filter({has:page.locator(`option[value="${uuid(4)}"]`)}).selectOption(uuid(4));
  await page.getByRole("button", { name: "Approve & Assign", exact: true }).click();
  await page.getByRole("button", { name: "Approve & Assign", exact: true }).waitFor({ state: "detached" });
  assert.deepEqual(patches.at(-1), { status: "approved", assigned_staff_id: uuid(4) });
  results.push("Admin approval uses the activated staff UUID and does not require a false rerouting reason.");
  assert.deepEqual(errors, []);
  await fs.writeFile("test-results/security-browser-results.json", JSON.stringify({ results, privateDataMocked: true, liveServicesTested: false }, null, 2));
  console.log(results.join("\n"));
  await context.close();
} finally {
  await browser.close();
}
