import { requireIdentity, sendAuthError } from "./_lib/auth.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const { sql, authUser, payload } = await requireIdentity(req);
    const existing = await sql`SELECT id, role FROM app_users WHERE auth_subject = ${payload.sub} LIMIT 1`;
    if (existing.length) return res.status(200).json({ registered: true, role: existing[0].role });

    const body = req.body || {};
    const isBootstrapAdmin = String(authUser.email).toLowerCase() === String(process.env.NOVA_SUPER_ADMIN_EMAIL || "").toLowerCase();
    const accountType = isBootstrapAdmin ? "platform_admin" : body.accountType;
    if (!isBootstrapAdmin && !["landlord", "regular_user"].includes(accountType)) {
      return res.status(400).json({ error: "Choose Landlord or Regular User." });
    }

    const fullName = String(body.fullName || authUser.name || "").trim().slice(0, 160);
    const phone = String(body.phone || "").trim().slice(0, 40);
    if (!fullName) return res.status(400).json({ error: "Enter your full name." });
    const location = String(body.location || "").trim().slice(0, 160);
    if (accountType === "landlord" && !/^\\+?[0-9\\s()-]{9,18}$/.test(phone)) {
      return res.status(400).json({ error: "Enter a valid phone number for landlord verification." });
    }
    if (accountType === "landlord" && !location) {
      return res.status(400).json({ error: "Enter the town or estate where your properties are located." });
    }

    const inserted = await sql`
      INSERT INTO app_users (auth_subject, full_name, email, phone, role, is_active)
      VALUES (${payload.sub}, ${fullName}, ${authUser.email}, ${phone || null}, ${accountType}::account_role, true)
      RETURNING id, role
    `;
    if (accountType === "landlord") {
      await sql`
        INSERT INTO landlord_applications (user_id, phone, property_portfolio, location, message)
        VALUES (
          ${inserted[0].id}, ${phone},
          ${String(body.propertyPortfolio || "").trim().slice(0, 500) || null},
          ${location},
          ${String(body.message || "").trim().slice(0, 1200) || null}
        )
      `;
    }
    return res.status(201).json({
      registered: true,
      role: inserted[0].role,
      applicationStatus: accountType === "landlord" ? "pending" : null
    });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    if (error.code === "23505") return res.status(409).json({ error: "This account has already been registered." });
    console.error("Registration failed:", error.message);
    return res.status(500).json({ error: "Could not complete registration." });
  }
}
