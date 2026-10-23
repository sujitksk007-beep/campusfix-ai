import assert from "node:assert/strict";
import test from "node:test";
import { loadTs } from "./load-ts.mjs";

const { classifyComplaint, PRIORITY_ORDER } = loadTs("lib/priority.ts");
const day = new Date("2026-09-10T05:30:00Z"); // 11:00 IST
const night = new Date("2026-09-10T16:00:00Z"); // 21:30 IST
const classify = (title, description = "", now = day) => classifyComplaint({ title, description, now });

for (const title of ["Insects found in mess food", "Mess ka khaana mein keeda hai", "मेस के खाने में कीड़े हैं", "Worms in rice", "Food poisoning after dinner"]) {
  test(`food contamination is critical: ${title}`, () => {
    const result = classify(title);
    assert.equal(result.priority, "critical");
    assert.equal(result.department, "Mess & Food Safety");
    assert.equal(result.source, "rules");
  });
}

for (const title of ["Fire in corridor", "Gas leak near kitchen", "Exposed live wires", "Electric shock from socket", "बिजली के खुले तार"]) {
  test(`safety hazard is critical: ${title}`, () => assert.equal(classify(title).priority, "critical"));
}

for (const title of ["No water in hostel", "Din mein paani nhi aa raha hai", "पानी नहीं आ रहा है"]) {
  test(`water outage is high at any time: ${title}`, () => {
    for (const now of [day, night]) {
      assert.equal(classify(title, "", now).priority, "high");
      assert.equal(classify(title, "", now).department, "Civil Maintenance");
    }
  });
}

test("Wi-Fi outage uses IST daytime, including an explicit day report", () => {
  assert.equal(classify("Wifi nahi chal raha hai", "", day).priority, "high");
  assert.equal(classify("Wifi nahi chal raha hai", "", night).priority, "medium");
  assert.equal(classify("Din mein wifi nahi chal raha hai", "", night).priority, "high");
  assert.equal(classify("Internet is down during online exam", "", night).priority, "high");
  assert.equal(classify("Wi-Fi password request", "", day).priority, "medium");
});

test("nighttime electrical outages escalate while daytime repairs remain medium", () => {
  assert.equal(classify("No electricity", "", day).priority, "medium");
  assert.equal(classify("No electricity", "", night).priority, "high");
  assert.equal(classify("Raat mein light nahi hai", "", day).priority, "high");
  assert.equal(classify("रात में बिजली नहीं है", "", day).priority, "high");
});

test("IST day/night boundary does not depend on server timezone", () => {
  assert.equal(classify("Wifi is down", "", new Date("2026-09-10T00:29:00Z")).priority, "medium");
  assert.equal(classify("Wifi is down", "", new Date("2026-09-10T00:30:00Z")).priority, "high");
  assert.equal(classify("No power", "", new Date("2026-09-10T12:30:00Z")).priority, "high");
});

test("maintenance words and explicit hazard negatives do not create critical incidents", () => {
  for (const title of ["Firewall needs update", "Fire extinguisher inspection due", "Fire alarm test requested", "Mess food is cold, no insects", "No fire, only a light bulb needs replacement", "मेस में कीड़े नहीं हैं, खाना ठंडा है"]) {
    assert.notEqual(classify(title).priority, "critical", title);
  }
});

test("client priority fields cannot override computed priority", () => {
  assert.equal(classifyComplaint({ title: "Insects in mess food", description: "", now: day, priority: "low" }).priority, "critical");
  assert.equal(classifyComplaint({ title: "Paint scratched on desk", description: "", now: day, priority: "critical" }).priority, "low");
  assert.deepEqual(PRIORITY_ORDER, { critical: 0, high: 1, medium: 2, low: 3 });
});
