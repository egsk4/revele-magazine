// PATH IN YOUR REPO: artifacts/api-server/src/lib/discordWebhook.ts
//
// Fire-and-forget Discord webhook notifier. Never throws, never blocks the response.
//
// Discord rejects the WHOLE message with HTTP 400 if any limit is broken (field value over 1024
// characters, an empty value, or more than 6000 characters in total), so everything is trimmed
// to fit first. Failures are logged with Discord's reply so the real cause shows up in the logs.

interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

interface DiscordEmbed {
  title?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  footer?: { text: string };
  timestamp?: string;
}

const MAX_TITLE = 256;
const MAX_NAME = 256;
const MAX_VALUE = 1024;
const MAX_FOOTER = 2048;
const MAX_FIELDS = 25;
const MAX_TOTAL = 5800; // Discord's limit is 6000; keep a margin

function clip(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

export function fitEmbed(embed: DiscordEmbed): DiscordEmbed {
  const title = embed.title ? clip(embed.title, MAX_TITLE) : undefined;
  const footer = embed.footer ? { text: clip(embed.footer.text, MAX_FOOTER) } : undefined;
  const fields = (embed.fields ?? []).slice(0, MAX_FIELDS).map((f) => ({
    name: clip(String(f.name ?? "").trim() || "—", MAX_NAME),
    value: clip(String(f.value ?? "").trim() || "—", MAX_VALUE), // Discord rejects empty values
    inline: f.inline,
  }));

  const total = () =>
    (title?.length ?? 0) +
    (footer?.text.length ?? 0) +
    fields.reduce((n, f) => n + f.name.length + f.value.length, 0);

  while (total() > MAX_TOTAL && fields.length) {
    const longest = fields.reduce((a, b) => (b.value.length > a.value.length ? b : a));
    if (longest.value.length <= 64) break;
    longest.value = clip(longest.value, Math.floor(longest.value.length / 2));
  }
  return { ...embed, title, footer, fields };
}

async function post(url: string, body: unknown, attempt = 0): Promise<void> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return;
    if (res.status === 429 && attempt < 2) {
      const wait = Math.min(Number(res.headers.get("retry-after")) || 1, 5) * 1000;
      await new Promise((r) => setTimeout(r, wait));
      return post(url, body, attempt + 1);
    }
    console.error(`Discord webhook rejected (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
  } catch (err) {
    console.error("Discord webhook failed:", err);
  }
}

export function sendDiscordWebhook(url: string | undefined, embed: DiscordEmbed): void {
  if (!url) {
    console.warn("Discord webhook not sent: the webhook URL environment variable is not set");
    return;
  }
  void post(url, { embeds: [fitEmbed(embed)] });
}
