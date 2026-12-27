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
  const footer = embed.footer
    ? { text: clip(embed.footer.text, MAX_FOOTER) }
    : undefined;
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
    const longest = fields.reduce((a, b) =>
      b.value.length > a.value.length ? b : a,
    );
    if (longest.value.length <= 64) break;
    longest.value = clip(longest.value, Math.floor(longest.value.length / 2));
  }
  return { ...embed, title, footer, fields };
}

let blockedUntil = 0;
export async function postDiscord(
  url: string | undefined,
  embed: DiscordEmbed,
) {
  if (!url?.trim()) {
    console.warn("Discord webhook is not configured");
    return { ok: false, retryAfter: 3600 };
  }
  const remaining = Math.ceil((blockedUntil - Date.now()) / 1000);
  if (remaining > 0) return { ok: false, retryAfter: remaining };
  try {
    const target = new URL(url.trim());
    target.searchParams.set("wait", "true");
    const response = await fetch(target, {
      redirect: "error",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        embeds: [fitEmbed(embed)],
        allowed_mentions: { parse: [] },
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) return { ok: true, retryAfter: 0 };
    console.error("Discord webhook HTTP", response.status);
    if (response.status === 429) {
      const body = (await response.json().catch(() => ({}))) as {
        retry_after?: number;
        global?: boolean;
        message?: string;
      };
      const seconds = Math.max(
        Number(response.headers.get("retry-after")) || 0,
        Number(body?.retry_after) || 0,
      );
      const retryAfter = Math.ceil(seconds || 60);
      if (
        body?.global ||
        response.headers.get("x-ratelimit-global") ||
        /global rate limit/i.test(body?.message ?? "")
      )
        blockedUntil = Date.now() + retryAfter * 1000;
      return { ok: false, retryAfter };
    }
    return { ok: false, retryAfter: response.status < 500 ? 3600 : 1 };
  } catch {
    console.error("Discord webhook request failed");
    return { ok: false, retryAfter: 1 };
  }
}

export type SubmissionAlert = {
  id: string;
  name: string;
  email: string;
  series: string;
  instagram: string | null;
  issue: string;
  credits: string;
  story: string | null;
  files: string[] | null;
  consent_version: string | null;
  consent_at: Date;
};

export function submissionEmbed(row: SubmissionAlert): DiscordEmbed {
  return {
    title: `📸 New Submission — ${row.series}`,
    color: 0xd4af37,
    fields: [
      { name: "👤 Photographer", value: row.name, inline: true },
      { name: "📧 Email", value: row.email, inline: true },
      {
        name: "📸 Instagram",
        value: row.instagram ?? "Not provided",
        inline: true,
      },
      { name: "📖 Issue", value: row.issue, inline: true },
      { name: "🆔 Submission ID", value: row.id },
      {
        name: "🖼️ Images",
        value: `${row.files?.length ?? 0} file(s)`,
        inline: true,
      },
      { name: "🎬 Team Credits", value: row.credits },
      { name: "✍️ Story (optional)", value: row.story ?? "Not provided" },
      {
        name: "✅ Consent",
        value: `Agreed to Terms of Service and Privacy Policy (version ${row.consent_version})`,
      },
    ],
    footer: {
      text: "Submitted via revelemagazine.com — Revele Submissions System",
    },
    timestamp: row.consent_at.toISOString(),
  };
}
