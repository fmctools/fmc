// A watch app's category and what it needs beside it (a phone companion), for the Apps shelf
// and an app's page.
//
// The shelf's records carry free text only, so the classification comes from three places, most
// trusted first: a line an author wrote in the listing ("Category: Games", "Companion:
// Standalone"), this curated table (every app on the shelf as it was classified by hand), and
// finally a guess from the listing's words. An author's line always wins over the table.

export const APP_CATEGORIES = [
  "health-fitness",
  "media-audio",
  "navigation-transit",
  "communication-assistants",
  "productivity-utilities",
  "games",
  // apps that run as the watch face (`app_features!(FACE)`, stub 27): by the table or an author's
  // "Category: Watch faces" line only, never guessed (a page app's listing says "next to the watch face" too)
  "watch-faces",
] as const;

export type AppCategory = (typeof APP_CATEGORIES)[number];

export const APP_COMPANIONS = ["standalone", "fmc-companion", "companion-needed"] as const;

export type AppCompanion = (typeof APP_COMPANIONS)[number];

export interface AppCatalogEntry {
  category: AppCategory;
  companion: AppCompanion;
  /** Where to get the companion app, when one is needed and it has a public home. */
  companionUrl?: string;
}

/** The companion app behind each app that needs one, by slug (or listing name). */
const COMPANION_URLS: Record<string, string> = {
  metrolist: "https://github.com/krtkygpta/metrolist",
  "music-controller": "https://github.com/boxmol71-gif/music-companion",
  "watch-music": "https://github.com/abdalrahmanmamdouh2004-svg/watch-menu",
  "watch-remote": "https://github.com/abdalrahmanmamdouh2004-svg/watch-menu",
  "watch-replies": "https://github.com/abdalrahmanmamdouh2004-svg/watch-menu",
  "ha-remote": "https://github.com/krtkygpta/ha-remote",
  "v-maps": "https://github.com/abdalrahmanmamdouh2004-svg/V-Maps",
  "vela-nav": "https://github.com/arunk140/esp32-vela",
};

/**
 * The shelf as classified by hand, by slug (the app's folder in fmctools/apps) or by the
 * listing's name. A name shared by two apps still resolves by slug, which is the record's own.
 *
 * - companion: `standalone` when the listing documents no external app; `fmc-companion` when
 *   the phone half is FMC Companion itself; `companion-needed` when it is some other app
 *   (Vela, Watch Menu, Metrolist, a Home Assistant client…).
 */
const CATALOG: Record<string, AppCatalogEntry> = {
  // health & fitness
  mood: { category: "health-fitness", companion: "standalone" },
  "trip-computer": { category: "health-fitness", companion: "standalone" },

  // media & audio
  metronome: { category: "media-audio", companion: "standalone" },
  metrolist: { category: "media-audio", companion: "companion-needed" },
  "music-controller": { category: "media-audio", companion: "companion-needed" },
  music: { category: "media-audio", companion: "companion-needed" },
  "watch-music": { category: "media-audio", companion: "companion-needed" },

  // navigation & transit
  "v-maps": { category: "navigation-transit", companion: "companion-needed" },
  "vela-nav": { category: "navigation-transit", companion: "companion-needed" },

  // communication & assistants
  "gemini-watch": { category: "communication-assistants", companion: "companion-needed" },
  telegram: { category: "communication-assistants", companion: "standalone" },
  whatsapp: { category: "communication-assistants", companion: "companion-needed" },
  "watch-replies": { category: "communication-assistants", companion: "companion-needed" },

  // productivity & utilities
  calendar: { category: "productivity-utilities", companion: "fmc-companion" },
  "focus-timer": { category: "productivity-utilities", companion: "standalone" },
  "ha-remote": { category: "productivity-utilities", companion: "companion-needed" },
  markets: { category: "productivity-utilities", companion: "fmc-companion" },
  notes: { category: "productivity-utilities", companion: "standalone" },
  "prayer-times": { category: "productivity-utilities", companion: "fmc-companion" },
  reminders: { category: "productivity-utilities", companion: "fmc-companion" },
  "site-calc": { category: "productivity-utilities", companion: "standalone" },
  sketch: { category: "productivity-utilities", companion: "standalone" },
  storage: { category: "productivity-utilities", companion: "standalone" },
  "tech-news": { category: "productivity-utilities", companion: "fmc-companion" },
  "ui-gallery": { category: "productivity-utilities", companion: "standalone" },
  "vibration-lab": { category: "productivity-utilities", companion: "standalone" },
  "watch-remote": { category: "productivity-utilities", companion: "companion-needed" },
  weather: { category: "productivity-utilities", companion: "fmc-companion" },

  // games
  blackjack: { category: "games", companion: "standalone" },
  blocks: { category: "games", companion: "standalone" },
  "connect-four": { category: "games", companion: "standalone" },
  glitch: { category: "games", companion: "standalone" },
  "lake-cast": { category: "games", companion: "standalone" },
  orbit: { category: "games", companion: "standalone" },
  "sky-hop": { category: "games", companion: "standalone" },
  snake: { category: "games", companion: "standalone" },
  "spin-decide": { category: "games", companion: "standalone" },
  tetris: { category: "games", companion: "standalone" },
  "tic-tac-toe": { category: "games", companion: "standalone" },
  twenty48: { category: "games", companion: "standalone" },
  "vault-rush": { category: "games", companion: "standalone" },
  "word-guess": { category: "games", companion: "standalone" },
  "wrist-doom": { category: "games", companion: "standalone" },

  // Watch faces
  "face-clock": { category: "watch-faces", companion: "standalone" },

  // apps the guess would file elsewhere by the words of their listings
  workout: { category: "health-fitness", companion: "standalone" },
  reps: { category: "health-fitness", companion: "standalone" },
  "gym-log": { category: "health-fitness", companion: "standalone" },
  "race-pace": { category: "health-fitness", companion: "standalone" },
  "golf-scorecard": { category: "health-fitness", companion: "standalone" },
  "tennis-score": { category: "health-fitness", companion: "standalone" },
  handwash: { category: "health-fitness", companion: "standalone" },
  "fall-alert": { category: "health-fitness", companion: "fmc-companion" },
  "baby-log": { category: "health-fitness", companion: "standalone" },
  nocturne: { category: "media-audio", companion: "companion-needed" },
  "guitar-chords": { category: "media-audio", companion: "standalone" },
  ringtone: { category: "media-audio", companion: "fmc-companion" },
  backtrack: { category: "navigation-transit", companion: "standalone" },
  "where-i-parked": { category: "navigation-transit", companion: "standalone" },
  "show-this": { category: "communication-assistants", companion: "standalone" },
  chess: { category: "games", companion: "standalone" },
  "cmf-gbc": { category: "games", companion: "standalone" },
  "cmf-doom": { category: "games", companion: "standalone" },
  "lights-out": { category: "games", companion: "standalone" },
  "double-up": { category: "games", companion: "standalone" },
  "code-breaker": { category: "games", companion: "standalone" },
  "slumber-cafe": { category: "games", companion: "companion-needed" },
  tiltmaze: { category: "games", companion: "standalone" },
  "pebble-carousel": { category: "watch-faces", companion: "standalone" },
};

/** CATALOG by slug and by display name, both normalized, for matching a record. */
const BY_SLUG = new Map<string, AppCatalogEntry>();
const BY_NAME = new Map<string, AppCatalogEntry>();

function nameKey(text: string): string {
  return text.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "");
}

for (const [slug, entry] of Object.entries(CATALOG)) BY_SLUG.set(nameKey(slug), entry);

BY_NAME.set(nameKey("Dot Tic-Tac-Toe"), CATALOG["tic-tac-toe"]);
BY_NAME.set(nameKey("Spin & Decide"), CATALOG["spin-decide"]);
BY_NAME.set(nameKey("Haptic Metronome"), CATALOG["metronome"]);
BY_NAME.set(nameKey("2048"), CATALOG["twenty48"]);
BY_NAME.set(nameKey("Home Assistant"), CATALOG["ha-remote"]);
BY_NAME.set(nameKey("UI Gallery"), CATALOG["ui-gallery"]);
BY_NAME.set(nameKey("Site Calculator"), CATALOG["site-calc"]);
BY_NAME.set(nameKey("Focus"), CATALOG["focus-timer"]);
BY_NAME.set(nameKey("Gemini AI"), CATALOG["gemini-watch"]);
BY_NAME.set(nameKey("V-maps"), CATALOG["v-maps"]);
BY_NAME.set(nameKey("Vela Nav"), CATALOG["vela-nav"]);
BY_NAME.set(nameKey("Music Controller"), CATALOG["music-controller"]);
BY_NAME.set(nameKey("Watch Music"), CATALOG["watch-music"]);
BY_NAME.set(nameKey("Watch Remote"), CATALOG["watch-remote"]);
BY_NAME.set(nameKey("Watch Replies"), CATALOG["watch-replies"]);
BY_NAME.set(nameKey("Metrolist"), CATALOG["metrolist"]);
BY_NAME.set(nameKey("Sky Hop"), CATALOG["sky-hop"]);
BY_NAME.set(nameKey("Orbit"), CATALOG["orbit"]);
BY_NAME.set(nameKey("Vibration Lab"), CATALOG["vibration-lab"]);
BY_NAME.set(nameKey("Storage"), CATALOG["storage"]);
BY_NAME.set(nameKey("Markets"), CATALOG["markets"]);
BY_NAME.set(nameKey("Prayer Times"), CATALOG["prayer-times"]);
BY_NAME.set(nameKey("Reminders"), CATALOG["reminders"]);
BY_NAME.set(nameKey("Tech News"), CATALOG["tech-news"]);
BY_NAME.set(nameKey("Weather"), CATALOG["weather"]);
BY_NAME.set(nameKey("Calendar"), CATALOG["calendar"]);
BY_NAME.set(nameKey("Notes"), CATALOG["notes"]);
BY_NAME.set(nameKey("Glitch"), CATALOG["glitch"]);
BY_NAME.set(nameKey("Lake Cast"), CATALOG["lake-cast"]);
BY_NAME.set(nameKey("Blackjack"), CATALOG["blackjack"]);
BY_NAME.set(nameKey("Blocks"), CATALOG["blocks"]);
BY_NAME.set(nameKey("Connect Four"), CATALOG["connect-four"]);
BY_NAME.set(nameKey("Snake"), CATALOG["snake"]);
BY_NAME.set(nameKey("Tetris"), CATALOG["tetris"]);
BY_NAME.set(nameKey("Vault Rush"), CATALOG["vault-rush"]);
BY_NAME.set(nameKey("Word Guess"), CATALOG["word-guess"]);
BY_NAME.set(nameKey("Wrist Doom"), CATALOG["wrist-doom"]);
BY_NAME.set(nameKey("Sketch"), CATALOG["sketch"]);
BY_NAME.set(nameKey("Telegram"), CATALOG["telegram"]);
BY_NAME.set(nameKey("WhatsApp"), CATALOG["whatsapp"]);
BY_NAME.set(nameKey("Face Clock"), CATALOG["face-clock"]);

/** The category an author names in a listing line, e.g. "Category: Health & Fitness". */
export function parseCategory(line: string): AppCategory | null {
  const key = nameKey(line.replace(/^category\s*[:=]\s*/i, ""));

  switch (key) {
    case "healthfitness":
    case "health":
    case "fitness":
      return "health-fitness";
    case "mediaaudio":
    case "media":
    case "audio":
    case "music":
      return "media-audio";
    case "navigationtransit":
    case "navigation":
    case "transit":
      return "navigation-transit";
    case "communicationassistants":
    case "communication":
    case "assistants":
      return "communication-assistants";
    case "productivityutilities":
    case "productivity":
    case "utilities":
      return "productivity-utilities";
    case "games":
    case "game":
      return "games";
    case "watchfaces":
    case "watchface":
    case "faces":
    case "face":
      return "watch-faces";
    default:
      return null;
  }
}

/** The companion kind an author names in a listing line, e.g. "Companion: Standalone". */
export function parseCompanion(line: string): AppCompanion | null {
  const key = nameKey(line.replace(/^companion\s*[:=]\s*/i, ""));

  switch (key) {
    case "standalone":
    case "none":
      return "standalone";
    case "fmccompanion":
    case "fmc":
      return "fmc-companion";
    case "companionneeded":
    case "needed":
    case "custom":
      return "companion-needed";
    default:
      return null;
  }
}

/** "Category: Games" / "Companion: FMC Companion" / "Companion link: <url>" lines in a listing. */
export function catalogHints(description: string | undefined): {
  category?: AppCategory;
  companion?: AppCompanion;
  companionUrl?: string;
} {
  const out: { category?: AppCategory; companion?: AppCompanion; companionUrl?: string } = {};

  for (const line of (description ?? "").split("\n")) {
    const trimmed = line.replace(/^\s*(?:[-*]|#+)\s*/, "");
    const category = /^category\s*[:=]/i.test(trimmed) ? parseCategory(trimmed) : null;
    const companion = /^companion\s*[:=]/i.test(trimmed) ? parseCompanion(trimmed) : null;
    const link = /^companion\s+link\s*[:=]/i.test(trimmed)
      ? trimmed.match(/https?:\/\/[^\s)>]+/)?.[0]
      : undefined;

    if (category && !out.category) out.category = category;
    if (companion && !out.companion) out.companion = companion;
    if (link && !out.companionUrl) out.companionUrl = link;
  }
  return out;
}

/** The words a companion-less classification starts from when nothing else knows the app. */
function guessCompanion(text: string): AppCompanion {
  if (/fmc companion/i.test(text)) return "fmc-companion";
  if (/companion|android app|iphone|phone app|phone half/i.test(text)) return "companion-needed";
  return "standalone";
}

function guessCategory(text: string): AppCategory {
  if (/\b(game|puzzle|arcade|score|play)\b/i.test(text)) return "games";
  if (/\b(music|song|podcast|player|audio|volume|metronome)\b/i.test(text)) return "media-audio";
  if (/\b(navigation|route|turn-by-turn|drive|map|gps|transit)\b/i.test(text))
    return "navigation-transit";
  if (/\b(chat|message|reply|assistant|telegram|whatsapp)\b/i.test(text))
    return "communication-assistants";
  if (/\b(workout|health|fitness|sleep|meditation|speed|trip)\b/i.test(text))
    return "health-fitness";
  return "productivity-utilities";
}

/**
 * A record's category and companion kind. `slug` is the app's folder in fmctools/apps when the
 * record carries it. An author's own line beats the table, and the table beats a guess.
 *
 * Takes `unknown` on purpose: a PocketBase record is an untyped bag of fields, and only the
 * string fields are read here.
 *
 * ponytail: matching is by exact slug or normalized name, so a renamed app falls through to the
 * guess until it is added to CATALOG. Upgrade path: read the slug from the record and drop the
 * name map.
 */
export function resolveCatalog(rec: unknown): AppCatalogEntry {
  const record = (typeof rec === "object" && rec ? rec : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v : undefined);
  const name = text(record.name);
  const slug = text(record.slug);
  const summary = text(record.summary);
  const description = text(record.description);
  const hints = catalogHints(description);
  const listed =
    (slug ? BY_SLUG.get(nameKey(slug)) : undefined) ??
    (name ? BY_NAME.get(nameKey(name)) : undefined);
  const all = [name, summary, description].filter(Boolean).join(" ");
  const companion = hints.companion ?? listed?.companion ?? guessCompanion(all);
  const companionUrl =
    companion === "companion-needed"
      ? (hints.companionUrl ??
        COMPANION_URLS[nameKey(slug ?? "")] ??
        COMPANION_URLS[nameKey(name ?? "")])
      : undefined;

  return {
    category: hints.category ?? listed?.category ?? guessCategory(all),
    companion,
    ...(companionUrl ? { companionUrl } : {}),
  };
}
