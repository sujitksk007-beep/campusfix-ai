import test from "node:test";
import assert from "node:assert/strict";
import { calculatePriorityScore, rankBacklog, generateMarkdownReport } from "../scripts/prioritize-backlog.mjs";

test("Prioritizer correctly identifies and locks P0 for security or data loss >= 8", () => {
  const securityExposureTask = {
    id: "TEST-SEC",
    title: "Vulnerability in Storage Evidence Bucket Access Control",
    category: "Security",
    userHarm: 8,
    securityDataLoss: 9, // Critical security
    affectedRolesCount: 3,
    frequency: 7,
    evidenceConfidence: 10,
    dependencies: 4,
    regressionRisk: 5,
    effortHours: 6,
  };

  const scored = calculatePriorityScore(securityExposureTask);
  assert.equal(scored.priorityTier, "P0");
  assert.ok(scored.finalScore > 40);
});

test("Prioritizer enforces that cosmetic items cannot outrank P0/P1 tasks", () => {
  const cosmeticTask = {
    id: "TEST-COSMETIC",
    title: "Change Primary Button Gradient from Blue to Violet",
    category: "Cosmetics / Polish",
    userHarm: 1,
    securityDataLoss: 1,
    affectedRolesCount: 3,
    frequency: 9,
    evidenceConfidence: 9,
    dependencies: 1,
    regressionRisk: 1,
    effortHours: 1,
  };

  const scored = calculatePriorityScore(cosmeticTask);
  assert.equal(scored.priorityTier, "P3");
  assert.notEqual(scored.priorityTier, "P0");
  assert.notEqual(scored.priorityTier, "P1");
});

test("Prioritizer applies dependency, regression, and effort penalties to ranking", () => {
  const lowFriction = calculatePriorityScore({
    id: "LOW-F",
    title: "Low friction fix",
    category: "Workflow",
    userHarm: 7,
    securityDataLoss: 7,
    affectedRolesCount: 2,
    frequency: 7,
    evidenceConfidence: 9,
    dependencies: 1,
    regressionRisk: 1,
    effortHours: 2,
  });

  const highFriction = calculatePriorityScore({
    id: "HIGH-F",
    title: "High friction fix with massive dependencies",
    category: "Workflow",
    userHarm: 7,
    securityDataLoss: 7,
    affectedRolesCount: 2,
    frequency: 7,
    evidenceConfidence: 9,
    dependencies: 9,
    regressionRisk: 8,
    effortHours: 20,
  });

  assert.ok(lowFriction.finalScore > highFriction.finalScore);
});

test("Prioritizer generates complete and valid markdown report", () => {
  const ranked = rankBacklog();
  assert.ok(ranked.length >= 8);

  // Highest items must be P0
  assert.equal(ranked[0].priorityTier, "P0");

  const markdown = generateMarkdownReport(ranked);
  assert.match(markdown, /# CampusFix Engineering Backlog Prioritization Report/);
  assert.match(markdown, /TASK-01/);
  assert.match(markdown, /Needs Human Decision/);
  assert.match(markdown, /Can Proceed Automatically/);
  assert.match(markdown, /Smallest Safe Implementation Step/);
  assert.match(markdown, /Tests Required to Prove/);
});
