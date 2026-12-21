// PATH IN YOUR REPO: artifacts/api-server/src/lib/discordWebhook.ts
//
// Return delivery status without exposing the webhook credential or payload.
//
// Discord rejects the WHOLE message with HTTP 400 if any limit is broken (field value over 1024
// characters, an empty value, or more than 6000 characters in total), so everything is trimmed
// to fit first. Log only HTTP status codes.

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
    (title?.length ?? 0) + (footer?.text.length ?? 0) + fields.reduce((n, f) => n + f.name.length + f.value.length, 0);

  while (total() > MAX_TOTAL && fields.length) {
    const longest = fields.reduce((a, b) => (b.value.length > a.value.length ? b : a));
    if (longest.value.length <= 64) break;
    longest.value = clip(longest.value, Math.floor(longest.value.length / 2));
  }
  return { ...embed, title, footer, fields };
}

export async function sendDiscordWebhook(url: string | undefined, embed: DiscordEmbed): Promise<boolean> {
  if (!url?.trim()) {
    console.warn("Discord webhook is not configured");
    return false;
  }
  try {
    const target = new URL(url.trim());
    target.searchParams.set("wait", "true");
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(target, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ embeds: [fitEmbed(embed)], allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) return true;
      console.error("Discord webhook HTTP", response.status);
      if (response.status !== 429 && response.status < 500) break;
      const delay = Number(response.headers.get("retry-after")) || 1;
      if (attempt === 2 || delay > 5) break;
      await new Promise((resolve) => setTimeout(resolve, delay * 1000));
    }
  } catch {
    console.error("Discord webhook request failed");
  }
  return false;
}

export function notifyEdit(action: string, id: string) {
  return sendDiscordWebhook(process.env.EDITS_WEBHOOK, {
    title: action,
    fields: [{ name: "Record", value: id }],
    color: 0xc8a06a,
    timestamp: new Date().toISOString(),
  });
}
