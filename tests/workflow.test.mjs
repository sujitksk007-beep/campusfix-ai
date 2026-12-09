import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";
const { allowedTransitions, canReadComplaint, detectImageType, isUuid } = loadTs("lib/workflow.ts");

const student = { id: "student-a", role: "student", department: null };
const staff = { id: "staff-a", role: "staff", department: "Civil Maintenance" };
const admin = { id: "admin-a", role: "admin", department: null };
const complaint = { reporter_id: student.id, department: "Civil Maintenance", status: "pending_approval" };

test("students are isolated from each other's reports even if they guess an ID", () => {
  assert.equal(canReadComplaint(student, complaint), true);
  assert.equal(canReadComplaint({ ...student, id: "student-b" }, complaint), false);
  assert.deepEqual(allowedTransitions({ ...student, id: "student-b" }, { ...complaint, status: "resolved" }), []);
});

test("department scope restricts staff and prevents staff from managing other departments", () => {
  assert.equal(canReadComplaint(staff, complaint), true);
  assert.equal(canReadComplaint({ ...staff, department: "IT Support" }, complaint), false);
  assert.equal(canReadComplaint({ ...staff, department: "All Departments" }, complaint), true);
  assert.equal(canReadComplaint({ ...staff, department: null }, complaint), false);
  assert.equal(canReadComplaint(admin, complaint), true);
});

test("resolution requires work to start, and only reporter verifies or requests reopening", () => {
  assert.deepEqual(allowedTransitions(student, complaint), []);
  assert.deepEqual(allowedTransitions(staff, complaint), []);
  assert.deepEqual(allowedTransitions(admin, complaint), ["approved", "rejected", "duplicate"]);
  assert.deepEqual(allowedTransitions(staff, { ...complaint, status: "approved" }), ["work_started"]);
  assert.deepEqual(allowedTransitions(staff, { ...complaint, status: "work_started" }), ["in_progress"]);
  assert.deepEqual(allowedTransitions(staff, { ...complaint, status: "in_progress" }), ["resolved"]);
  assert.deepEqual(allowedTransitions(student, { ...complaint, status: "resolved" }), ["verified", "pending_approval"]);
  assert.deepEqual(allowedTransitions(staff, { ...complaint, status: "resolved" }), []);
  assert.deepEqual(allowedTransitions(staff, { ...complaint, status: "verified" }), []);
  assert.deepEqual(allowedTransitions(admin, { ...complaint, status: "verified" }), ["pending_approval"]);
});

test("file content rejects executable SVG/HTML despite a user-supplied image MIME type", () => {
  assert.equal(detectImageType(new TextEncoder().encode('<svg onload="alert(1)">')), null);
  assert.equal(detectImageType(new Uint8Array([0xff,0xd8,0xff,0xe0])), "jpg");
  assert.equal(detectImageType(new Uint8Array([137,80,78,71,13,10,26,10])), "png");
  assert.equal(detectImageType(new TextEncoder().encode('RIFF0000WEBP')), "webp");
  assert.equal(detectImageType(new Uint8Array()), null);
});

test("invalid IDs cannot enter database filters or photo ownership checks", () => {
  assert.equal(isUuid("65f50b43-41aa-4d51-b6f0-73edc4e72a48"), true);
  assert.equal(isUuid("x.or.role.eq.admin"), false);
  assert.equal(isUuid("../../someone-else/image.jpg"), false);
  assert.equal(isUuid(null), false);
});
