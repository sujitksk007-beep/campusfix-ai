import type { Priority } from "./types";
export const DEFAULT_WEIGHTS = { agePerDay: 2, ageMax: 10, reportsMax: 10, affectedMax: 10 };
/** Ordering assistance only; unverified volume never creates a safety-critical classification. */
export function priorityScore(priority: Priority, createdAt: string, reports = 1, affected = 1, now = Date.now(), weights = DEFAULT_WEIGHTS) {
 const base = {critical:100,high:70,medium:40,low:10}[priority];
 const age=Math.min(weights.ageMax,Math.max(0,Math.floor((now-Date.parse(createdAt))/86400000))*weights.agePerDay);
 const volume=Math.min(weights.reportsMax,Math.max(0,reports-1));
 const impact=Math.min(weights.affectedMax,Math.max(0,Math.floor(affected/10)));
 return {score:base+age+volume+impact,reason:`Rule severity ${base}; age ${age}; additional reports ${volume}; reported impact ${impact}. Photo presence does not prove severity. Human review required.`};
}
