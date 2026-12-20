// Serves the Search Console HTML verification file named by GOOGLE_VERIFICATION_FILE.
export default function handler(req, res) {
  const want = process.env.GOOGLE_VERIFICATION_FILE;
  if (!want || req.query.f !== want) { res.statusCode = 404; return res.end("Not found"); }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(`google-site-verification: ${want}`);
}
