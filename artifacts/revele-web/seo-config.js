// Shared SEO config for middleware.js and the /api/sitemap + /api/robots functions.
// Everything deployment-specific comes from env vars (set them in Vercel):
//   SITE_URL                  canonical origin, e.g. https://www.revelemagazine.com
//   API_BASE                  API origin used for featured pages
//   GOOGLE_SITE_VERIFICATION  token for the Search Console meta tag (optional)
//   GOOGLE_VERIFICATION_FILE  filename of a Search Console HTML file, e.g. google1234abcd.html (optional)
//   ORG_INSTAGRAM, ORG_EMAIL  Organization schema details (optional overrides)

export const SITE_URL = (process.env.SITE_URL || "https://www.revelemagazine.com").replace(/\/+$/, "");
export const API_BASE = (process.env.API_BASE || "https://revele-magazine.onrender.com").replace(/\/+$/, "");
export const ORG = {
  name: "Révèle",
  founder: "Ebrahim Kassem",
  instagram: process.env.ORG_INSTAGRAM || "https://instagram.com/revele.mag",
  email: process.env.ORG_EMAIL || "inquiries@revelemagazine.com",
};

// Public, indexable pages. Private routes (e.g. /admin) are deliberately absent.
export const PAGES = {
  "/": { title: "RÉVÈLE — Independent Fashion & Photography Magazine", description: "RÉVÈLE is an independent magazine exploring fashion, culture and identity through photography. Discover The First Gaze, our free inaugural issue, and Second Skin, RÉVÈLE Issue 02 in development." },
  "/about": { title: "About Révèle — The Story Behind the Image", description: "Révèle is dedicated to the story that lives behind the photograph — the moment before the shutter, the world the photographer carried into the frame, the silence after." },
  "/issues": { title: "RÉVÈLE Issues — The First Gaze & Second Skin", description: "Read The First Gaze free or collect it in print, and explore Second Skin, the creative direction for RÉVÈLE Issue 02." },
  "/mood": { title: "Mood — The Aesthetic of Révèle", description: "A visual mood board of the tone and texture Révèle is drawn to: the quiet, the overlooked, the tender." },
  "/submit": { title: "Submit Your Photography — Révèle", description: "Submit your photography, and optionally the story behind it, for consideration in an upcoming issue of Révèle." },
  "/guidelines": { title: "Submission Guidelines — Révèle", description: "Review the image formats, series length, team credits and submission requirements for Révèle." },
  "/status": { title: "My account — Révèle", description: "Sign in to view your submitted series, photographs and editorial decisions." },
  "/faq": { title: "FAQ — Submitting to Révèle", description: "Answers to common questions about submitting to, and being featured in, Révèle: formats, rights, deadlines and what happens after you submit." },
  "/contact": { title: "Contact Révèle — Editorial Team", description: "Get in touch with the Révèle editorial team about submissions, press and general enquiries." },
  "/terms": { title: "Terms of Service — Révèle", description: "The terms that apply to using the Révèle website and submitting work for publication." },
  "/privacy": { title: "Privacy Policy — Révèle", description: "How Révèle collects, uses and protects personal data from submissions and the website." },
  "/press": { title: "Press & Brand Assets — Révèle", description: "Press and media resources for Révèle, a visual arts magazine based in Doha, Qatar." },
  "/opencall": { title: "Second Skin — Issue 02 Editorial Brief — RÉVÈLE", description: "Discover Second Skin: dress, the body and identity. Learn the creative direction and check the current submission status." },
  "/featured": { title: "Featured Photographers — Révèle", description: "Editorial features from photographers whose work has been selected for Révèle, each with the full story behind the series." },
};
export const PRIVATE_PATHS = ["/admin"];

export const pageId = path => path === "/" ? "home" : path === "/issues" ? "issue" : path.startsWith("/featured/") ? "featured" : path.slice(1);
export const OPTIONAL_PAGES = Object.keys(PAGES).map(pageId);

let publicationInFlight;
export function readPublication() {
  if (publicationInFlight) return publicationInFlight;
  const pending=fetchPublication();
  publicationInFlight=pending;
  pending.finally(()=>{if(publicationInFlight===pending)publicationInFlight=undefined;});
  return pending;
}
async function fetchPublication() {
  try {
    const r = await fetch(API_BASE + "/api/settings", {cache:"no-store",signal:AbortSignal.timeout(2800)});
    if (r.ok) {
      const data = await r.json();
      if (Array.isArray(data.hiddenPages)) {
        return {...data,hiddenPages:OPTIONAL_PAGES.filter(id => data.hiddenPages.includes(id))};
      }
    }
  } catch { /* The browser can retry after a cold start. */ }
  return null;
}
export async function hiddenPages() {
  return (await readPublication())?.hiddenPages ?? ["mood"];
}
export function callClosed(config){
  return !config || !/^issue\s*0?2$/i.test(config.site?.issue || "") || config.hiddenPages.includes("submit") || !!(config.deadline && Date.parse(config.deadline)<=Date.now());
}
