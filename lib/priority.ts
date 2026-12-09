import type { Priority } from "./types";

export const DEPARTMENTS = [
  "IT Services",
  "Electrical Maintenance",
  "Civil Maintenance",
  "Mess & Food Safety",
  "Housekeeping",
  "Campus Security",
  "General Administration",
] as const;

export const ALL_DEPARTMENTS = "All Departments" as const;
export const STAFF_DEPARTMENTS = [ALL_DEPARTMENTS, ...DEPARTMENTS] as const;

export const PRIORITY_ORDER: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export type Classification = {
  category: string;
  department: (typeof DEPARTMENTS)[number];
  priority: Priority;
  priority_reason: string;
  summary: string;
  source: "rules";
};

function normalize(value: string): string {
  return value.normalize("NFKC").toLowerCase()
    .replace(/\b(?:nahii+|nahi+|nhii+|nhin|nhi|nahin)\b/g, "nahi")
    .replace(/\bpaani\b/g, "pani")
    .replace(/\braaha\b/g, "raha")
    .replace(/\b(?:keede|keeday|kide|kida|keera)\b/g, "keeda")
    .replace(/\bwi[ -]?fi\b/g, "wifi")
    .replace(/\s+/g, " ").trim();
}

/** Server time is evaluated in Asia/Kolkata; caller-provided priority is never used. */
export function classifyComplaint(input: { title: string; description: string; now?: Date }): Classification {
  const text = normalize(`${input.title}. ${input.description}`);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(input.now ?? new Date()));
  const night = hour < 6 || hour >= 18;
  const summary = `${input.title.trim()}: ${input.description.trim()}`.replace(/\s+/g, " ").slice(0, 280);
  const result = (category: string, department: Classification["department"], priority: Priority, priority_reason: string): Classification =>
    ({ category, department, priority, priority_reason, summary, source: "rules" });

  // Remove explicit negatives before detecting hazards; "no fire" and "no insects" are not emergencies.
  const hazards = text
    .replace(/\b(?:no|without)\s+(?:signs?\s+of\s+)?(?:fire|smoke|sparks?|insects?|worms?|bugs?|cockroaches?|gas leak|contamination)\b/g, "")
    .replace(/\b(?:fire|smoke|insects?|worms?|bugs?|keeda|aag|gas leak)\s+(?:is\s+|are\s+)?(?:not present|nahi(?: hai)?|नहीं(?: है)?)/g, "")
    .replace(/(?:कीड़े|कीड़ा|आग)\s+नहीं(?: है| हैं)?/g, "")
    .replace(/\bfire\s+(?:alarm|extinguisher|drill|safety door|safety training|test)\b/g, "safety equipment");
  if (/\b(?:fire|flames|on fire|aag|gas leak|leaking gas|smell of gas|lpg leak)\b|आग लगी|आग लग|गैस लीक|गैस रिसाव/.test(hazards)) {
    return result("Fire or gas hazard", "Campus Security", "critical", "Reported fire or gas hazard requires immediate safety response.");
  }
  if (/\b(?:electric(?:al)? shock|electrocut\w*|exposed (?:live )?wires?|live wires?|sparks?|sparking|short circuit|current lag|shock lag)\b|करंट लग|खुले तार|चिंगारी|शॉर्ट सर्किट/.test(hazards)) {
    return result("Electrical hazard", "Electrical Maintenance", "critical", "Reported electrical exposure, sparking or shock poses an immediate safety risk.");
  }

  const food = /\b(?:mess|food|meal|rice|dal|curry|roti|khana|khaana|canteen|dining)\b|खाना|खाने|भोजन|मेस|दाल|चावल/;
  const contaminated = /\b(?:insects?|worms?|maggots?|cockroaches?|keeda|contaminat\w*|rotten|mould|mold|food poisoning)\b|कीड़[ाे]|कीट|सड़ा|फफूंद|विषाक्त/;
  if ((food.test(hazards) && contaminated.test(hazards)) || /\bfood poisoning\b|खाद्य विषाक्त/.test(hazards)) {
    return result("Food contamination", "Mess & Food Safety", "critical", "Reported food contamination requires immediate food safety inspection and action.");
  }

  if (/\b(?:assault|violence|threat to life|being attacked|stalk\w*|harass\w*)\b|मारपीट|हमला|छेड़छाड़/.test(hazards)) {
    return result("Personal safety", "Campus Security", "critical", "Reported personal safety incident requires immediate security attention.");
  }
  if (/\b(?:overflowing sewage|sewage overflow|burst (?:water )?pipe|broken main (?:water )?pipeline|major water leak|flooding)\b/.test(text)) return result("Major plumbing disruption", "Civil Maintenance", "high", "Reported sewage overflow, major leak or pipeline failure needs urgent inspection.");
  const outage = /\b(?:not working|not available|not coming|is down|outage|no supply|unavailable|disconnected|blackout|power cut|cut off|band|nahi|failed|failure|stopped)\b|नहीं|बंद|कटौती/;
  const water = /\b(?:water|pani|tap|taps|drinking supply)\b|पानी|जल आपूर्ति|नल/;
  if (water.test(text)) {
    if (outage.test(text) || /\b(?:no water|without water|dry taps?|empty tank)\b/.test(text)) {
      return result("Water supply", "Civil Maintenance", "high", "Loss of water supply affects essential drinking and sanitation needs.");
    }
    if (/\b(?:sewage|contaminat\w*|dirty|unsafe|brown|smelly)\b|गंदा|दूषित|बदबू/.test(text)) {
      return result("Unsafe water", "Civil Maintenance", "high", "Reported unsafe water needs prompt inspection of drinking and sanitation supplies.");
    }
    return result("Plumbing", "Civil Maintenance", "medium", "Water or plumbing maintenance needs inspection by the civil maintenance team.");
  }
  if (/\b(?:wifi|internet|network|router|lan)\b|वाईफाई|इंटरनेट/.test(text)) {
    const disrupted = outage.test(text) || /\b(?:no internet|no wifi|cannot connect|can't connect|slow|unstable)\b|धीमा/.test(text);
    const academic = /\b(?:exam|examination|online class|classes|whole hostel|entire hostel|all students|campus wide)\b|परीक्षा|पूरे हॉस्टल/.test(text);
    const dayReported = /\b(?:during (?:the )?day|daytime|din (?:me|mein|main))\b|दिन में/.test(text);
    const high = disrupted && (!night || academic || dayReported);
    return result("Internet connectivity", "IT Services", high ? "high" : "medium", high
      ? "Internet disruption affects daytime academic access or reported shared academic activity."
      : "Connectivity issue needs IT attention; no immediate safety impact is reported.");
  }
  if (/\b(?:power|electricity|lights?|bulbs?|bijli|fan|fans|switch|socket|lift|elevator)\b|बिजली|लाइट|पंखा|लिफ्ट/.test(text)) {
    if (/\b(?:trapped|stuck inside)\b|फंस|फँस/.test(text)) {
      return result("Lift safety", "Electrical Maintenance", "critical", "A person reported trapped in a lift requires an immediate response.");
    }
    const disrupted = /\b(?:power|electricity|lights?|bulbs?|bijli)\b|बिजली|लाइट|अंधेरा/.test(text) && (outage.test(text) || /\b(?:no lights?|no power|no electricity|dark|fused|broken)\b|अंधेरा/.test(text));
    const atNight = night || /\b(?:night|raat|ratri)\b|रात/.test(text);
    return result("Electrical maintenance", "Electrical Maintenance", disrupted && atNight ? "high" : "medium", disrupted && atNight
      ? "Loss of lighting or power at night creates an urgent visibility and safety concern."
      : "Electrical service issue requires maintenance; no immediate electrical hazard is reported.");
  }
  if (food.test(text)) {
    return result("Mess service", "Mess & Food Safety", "medium", "Mess quality or service issue needs review by the food services team.");
  }
  if (/\b(?:garbage|trash|clean\w*|sanitation|toilet|washroom|mosquito\w*|pest\w*|drain)\b|सफाई|कचरा|शौचालय|मच्छर/.test(text)) {
    return result("Hygiene and sanitation", "Housekeeping", "medium", "Hygiene issue needs inspection and cleaning or pest control.");
  }
  if (/\b(?:door|window|ceiling|wall|furniture|bed|desk|paint|crack|leak)\b|दरवाजा|खिड़की|छत|दीवार/.test(text)) {
    const structural = /\b(?:collapse|falling ceiling|ceiling falling|large crack|flood\w*)\b|गिर रही|गिरने|बाढ़/.test(text);
    return result("Building maintenance", "Civil Maintenance", structural ? "high" : /\b(?:paint|scratch|cosmetic)\b/.test(text) ? "low" : "medium", structural
      ? "Reported structural damage or flooding needs an urgent maintenance assessment."
      : "Building or furniture repair is scheduled according to its reported impact.");
  }
  return result("General request", "General Administration", "medium", "An administrator will review this report and route it to the appropriate team.");
}
