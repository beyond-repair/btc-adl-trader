export type HookKind = "discord" | "slack" | "teams" | "ntfy" | "generic";

export type HookEventName = "desk.disconnected" | "desk.reconnected" | "desk.test";

export type HookEvent = {
  event: HookEventName;
  mode: string;
  price: number | null;
  equity: number | null;
  cash: number | null;
  realizedNet: number | null;
  note: string;
  time: string;
};

const EVENTS = new Set<HookEventName>(["desk.disconnected", "desk.reconnected", "desk.test"]);

export function classifyHook(url: string): HookKind {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "generic";
  }
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  if (host === "discord.com" || host === "discordapp.com" || host.endsWith(".discord.com")) {
    if (path.includes("/api/webhooks/")) return "discord";
  }
  if (host === "hooks.slack.com") return "slack";
  if (host === "webhook.office.com" || host.endsWith(".webhook.office.com")) return "teams";
  if (host === "ntfy.sh" || host.endsWith(".ntfy.sh") || host.includes("ntfy")) return "ntfy";
  return "generic";
}

export function hookKindLabel(kind: HookKind): string {
  if (kind === "discord") return "Discord";
  if (kind === "slack") return "Slack";
  if (kind === "teams") return "Teams";
  if (kind === "ntfy") return "ntfy";
  return "JSON";
}

/** Host plus path, with the last segment hidden so a token is not shown. */
export function maskHookUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split("/").filter(Boolean);
    const shown = parts.map((part, index) =>
      index === parts.length - 1 && part.length > 4 ? "••••" : part,
    );
    return shown.length ? `${parsed.hostname}/${shown.join("/")}` : parsed.hostname;
  } catch {
    return "invalid webhook";
  }
}

export function inspectWebhookUrl(raw: string): { ok: true; url: string; kind: HookKind; host: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length < 12 || trimmed.length > 500) {
    return { ok: false, error: "Paste a full https webhook URL." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "That is not a valid webhook URL." };
  }
  if (parsed.protocol !== "https:") return { ok: false, error: "Webhooks must use https." };
  if (parsed.username || parsed.password) return { ok: false, error: "Remove the username and password from the URL." };
  if (parsed.port && parsed.port !== "443") return { ok: false, error: "Only the standard https port is allowed." };
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || !host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) {
    return { ok: false, error: "That host is not a public webhook." };
  }
  if (isBlockedHost(host)) return { ok: false, error: "That host is not a public webhook." };
  parsed.hash = "";
  return { ok: true, url: parsed.toString(), kind: classifyHook(parsed.toString()), host };
}

export function sanitizeEvent(input: HookEvent): HookEvent {
  if (!input || !EVENTS.has(input.event)) throw new Error("Unknown hook event");
  if (typeof input.time !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(input.time)) {
    throw new Error("Event time is invalid");
  }
  return {
    event: input.event,
    mode: String(input.mode ?? "").slice(0, 24),
    price: money(input.price),
    equity: money(input.equity),
    cash: money(input.cash),
    realizedNet: money(input.realizedNet),
    note: String(input.note ?? "").slice(0, 280),
    time: input.time.slice(0, 40),
  };
}

export function buildHookRequest(kind: HookKind, event: HookEvent): { body: string; contentType: string; headers: Record<string, string> } {
  const title = titleFor(event.event);
  const lines = [
    `ADL BTC Trader · BTC-USD`,
    title,
    event.note,
    `Mode ${event.mode || "unknown"}`,
    `Price ${fmt(event.price)}`,
    `Equity ${fmt(event.equity)}`,
    `Cash ${fmt(event.cash)}`,
    `Realized ${fmt(event.realizedNet)}`,
    event.time,
  ];
  const text = lines.filter(Boolean).join("\n");
  if (kind === "discord") {
    return {
      contentType: "application/json",
      headers: {},
      body: JSON.stringify({
        username: "ADL BTC Trader",
        embeds: [
          {
            title,
            description: event.note,
            color: colorFor(event.event),
            fields: [
              { name: "Mode", value: event.mode || "unknown", inline: true },
              { name: "Price", value: fmt(event.price), inline: true },
              { name: "Equity", value: fmt(event.equity), inline: true },
              { name: "Cash", value: fmt(event.cash), inline: true },
              { name: "Realized", value: fmt(event.realizedNet), inline: true },
              { name: "Event", value: event.event, inline: true },
            ],
            timestamp: event.time,
          },
        ],
      }),
    };
  }
  if (kind === "slack") {
    return {
      contentType: "application/json",
      headers: {},
      body: JSON.stringify({
        text: `ADL BTC Trader — ${title}`,
        blocks: [
          {
            type: "section",
            text: { type: "mrkdwn", text: `*${title}*\n${event.note}\nPrice ${fmt(event.price)} · Equity ${fmt(event.equity)} · Mode ${event.mode || "unknown"}` },
          },
        ],
      }),
    };
  }
  if (kind === "teams") {
    return {
      contentType: "application/json",
      headers: {},
      body: JSON.stringify({
        type: "message",
        attachments: [
          {
            contentType: "application/vnd.microsoft.card.adaptive",
            content: {
              $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
              type: "AdaptiveCard",
              version: "1.4",
              body: [
                { type: "TextBlock", text: "ADL BTC Trader", weight: "Bolder" },
                { type: "TextBlock", text: title, wrap: true },
                { type: "TextBlock", text: event.note, wrap: true },
                { type: "TextBlock", text: `Price ${fmt(event.price)} · Equity ${fmt(event.equity)} · Mode ${event.mode || "unknown"}`, wrap: true },
              ],
            },
          },
        ],
      }),
    };
  }
  if (kind === "ntfy") {
    return {
      contentType: "text/plain; charset=utf-8",
      headers: {
        Title: title,
        Tags: event.event === "desk.disconnected" ? "warning" : "white_check_mark",
        Priority: event.event === "desk.disconnected" ? "4" : "3",
      },
      body: text,
    };
  }
  return {
    contentType: "application/json",
    headers: { "X-ADL-Event": event.event },
    body: JSON.stringify({
      app: "ADL BTC Trader",
      product: "BTC-USD",
      ...event,
    }),
  };
}

export function isPrivateAddress(address: string): boolean {
  const raw = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (raw.includes(":")) {
    if (raw === "::1" || raw === "::") return true;
    if (raw.startsWith("::ffff:")) return isPrivateAddress(raw.slice(7));
    return raw.startsWith("fe80:") || raw.startsWith("fc") || raw.startsWith("fd");
  }
  const parts = raw.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isBlockedHost(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host === "metadata.google.internal") return true;
  return isPrivateAddress(host);
}

function money(value: number | null): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

function fmt(value: number | null): string {
  if (value == null) return "n/a";
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function titleFor(event: HookEventName): string {
  if (event === "desk.disconnected") return "Desk disconnected";
  if (event === "desk.reconnected") return "Desk reconnected";
  return "Webhook test";
}

function colorFor(event: HookEventName): number {
  if (event === "desk.disconnected") return 0xe15b4c;
  if (event === "desk.reconnected") return 0x3fbf7f;
  return 0xe0a100;
}
