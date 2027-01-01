export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const authUrl = process.env.NEON_AUTH_BASE_URL;
  if (!authUrl) {
    return res.status(503).json({ error: "Authentication is not configured." });
  }

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({ authUrl });
}
