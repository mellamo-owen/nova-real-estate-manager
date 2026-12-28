import { randomUUID } from "node:crypto";
import { requireIdentity, requireUser, sendAuthError } from "../../lib/auth.js";
import { createProfilePhotoUpload, createProfilePhotoDownload, profilePhotoKeyBelongsToSubject } from "../../lib/storage.js";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxBytes = 5 * 1024 * 1024;
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    if (req.method === "POST") {
      const { payload } = await requireIdentity(req);
      const body = req.body || {};
      const purpose = body.purpose === "property" ? "property" : "profile";
      const contentType = String(body.contentType || "").toLowerCase();
      const size = Number(body.size);
      const extension = contentType === "image/jpeg" ? "jpg" : contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "";
      if (!allowedTypes.has(contentType) || !extension || !Number.isInteger(size) || size < 1 || size > maxBytes) {
        return res.status(400).json({ error: "Choose a JPG, PNG or WebP image under 5 MB." });
      }
      const key = purpose === "property" ? payload.sub + "/properties/" + randomUUID() + "." + extension : payload.sub + "/" + randomUUID() + "." + extension;
      const uploadUrl = await createProfilePhotoUpload(key, contentType);
      return res.status(200).json({ uploadUrl, key, contentType, expiresIn: 300 });
    }
    if (req.method === "GET") {
      const { user } = await requireUser(req);
      if (!user.profile_photo_key) return res.status(404).json({ error: "No profile photo is saved." });
      const { payload } = await requireIdentity(req);
      if (!profilePhotoKeyBelongsToSubject(user.profile_photo_key, payload.sub)) return res.status(403).json({ error: "Profile photo access is not permitted." });
      const url = await createProfilePhotoDownload(user.profile_photo_key);
      return res.status(200).json({ url });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    if (error?.status) return res.status(error.status).json({ error: error.message });
    console.error("Profile photo request failed:", error.message);
    return res.status(500).json({ error: "Could not process the profile photo request." });
  }
}
