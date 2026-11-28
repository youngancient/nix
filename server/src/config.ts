const env = process.env;

/**
 * Connectors. On the Sprite, each base URL is a Sprites gateway connector that adds the API key,
 * so the keys below stay empty. For local development, set a key instead: the server then calls
 * the provider directly (using its public URL unless a base URL is given) and sends the key itself.
 */
const anthropicApiKey = env.ANTHROPIC_API_KEY ?? "";
const jevApiKey = env.JEV_API_KEY ?? "";
const apifyToken = env.APIFY_TOKEN ?? "";
const agentmailApiKey = env.AGENTMAIL_API_KEY ?? "";

export const config = {
  port: Number(env.PORT ?? 8080),
  dbPath: env.DB_PATH ?? "./nix.db",
  tickSecret: env.TICK_SECRET ?? "",
  /** A cron /tick sooner than this after the last one is skipped, so a misconfigured pinger can't drain Apify credit. */
  tickMinMinutes: Number(env.TICK_MIN_MINUTES ?? 180),
  /** The cron stops watching for anyone who hasn't opened Nix in this many days; coming back restarts it. */
  pauseAfterDays: Number(env.PAUSE_AFTER_DAYS ?? 7),
  /** Where `npm run backup` writes database copies, and how many it keeps. */
  backupDir: env.BACKUP_DIR ?? "./backups",
  backupKeep: Number(env.BACKUP_KEEP ?? 7),
  /** Where people open Nix. Sign-in links point here. In dev, the Vite server proxies /api. */
  appUrl: (env.APP_URL || "http://localhost:5173").replace(/\/$/, ""),
  anthropicBaseUrl: env.ANTHROPIC_BASE_URL || (anthropicApiKey ? "https://api.anthropic.com" : ""),
  jevBaseUrl: env.JEV_BASE_URL || (jevApiKey ? "https://api.typesafe.ai" : ""),
  apifyBaseUrl: env.APIFY_BASE_URL || (apifyToken ? "https://api.apify.com" : ""),
  agentmailBaseUrl: env.AGENTMAIL_BASE_URL || (agentmailApiKey ? "https://api.agentmail.to" : ""),
  /** The inbox Nix sends from, e.g. nix@agentmail.to. */
  agentmailInbox: env.AGENTMAIL_INBOX ?? "",
  agentmailApiKey,
  anthropicApiKey,
  jevApiKey,
  apifyToken,
  actors: {
    jiji: env.APIFY_ACTOR_JIJI ?? "",
    propertypro: env.APIFY_ACTOR_PROPERTYPRO ?? "",
    npc: env.APIFY_ACTOR_NPC ?? "",
  },
};
