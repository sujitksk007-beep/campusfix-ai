/** Conservative deterministic grouping, not semantic ML. Unknown or multi-asset reports stay separate. */
export function issueKey(title: string, description: string, room: unknown, floor: unknown, block: unknown = "Main"): string | null {
  if (typeof block !== "string" || !block.trim() || block.length > 40) return null;
  if (typeof room !== "string" || !/^[a-z0-9 -]{1,40}$/i.test(room.trim()) || typeof floor !== "string" || floor.length > 40) return null;
  const text = `${title} ${description}`.normalize("NFKC").toLowerCase();
  const assets = [
    ["fan", /\bfan\b|पंखा/], ["tap", /\btap\b|नल/], ["pipeline", /\bpipeline\b|पाइप/],
    ["light", /\b(?:light|bulb)\b|बल्ब/], ["lock", /\block\b|ताला/],
  ] as const;
  const found = assets.filter(([, pattern]) => pattern.test(text));
  if (found.length !== 1 || !/not working|broken|kharab|nahi|band|leak|खराब|बंद|नहीं|रिसाव/.test(text)) return null;
  const symptom = /leak|रिसाव/.test(text) ? "leak" : "failure";
  return `${block.trim().toLowerCase()}|${floor.trim().toLowerCase()}|${room.trim().toLowerCase()}|${found[0][0]}|${symptom}`;
}
