import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

function authConfig() {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new Error("Authentication is not configured");
  return { issuer: new URL(base).origin, jwks: createRemoteJWKSet(new URL(base.replace(/\/$/, "") + "/.well-known/jwks.json")) };
}

async function accessFor(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const config = authConfig();
  const { payload } = await jwtVerify(token, config.jwks, { issuer: config.issuer });
  const sql = neon(process.env.DATABASE_URL);
  const rows = await sql`SELECT id, role, is_active FROM app_users WHERE auth_subject = ${payload.sub} LIMIT 1`;
  if (!rows.length || !rows[0].is_active) return null;
  return { sql, user: rows[0] };
}

async function landlordSnapshot(sql, landlordId) {
  const rows = await sql`
    SELECT s.*, COALESCE(x.property_count,0)::int AS property_count,
           COALESCE(x.unit_count,0)::int AS unit_count,
           COALESCE(x.unit_count,0) * s.unit_price_kes AS amount_due
    FROM landlord_subscriptions s
    LEFT JOIN (
      SELECT p.landlord_id, COUNT(DISTINCT p.id) AS property_count, COUNT(u.id) AS unit_count
      FROM properties p LEFT JOIN units u ON u.property_id=p.id
      WHERE p.landlord_id=${landlordId}::uuid GROUP BY p.landlord_id
    ) x ON x.landlord_id=s.landlord_id
    WHERE s.landlord_id=${landlordId}::uuid
  `;
  return rows[0] || null;
}

export default async function handler(req,res) {
  if (!["GET","POST","PATCH"].includes(req.method)) {
    res.setHeader("Allow","GET, POST, PATCH");
    return res.status(405).json({error:"Method not allowed"});
  }
  if (!process.env.DATABASE_URL) return res.status(503).json({error:"Database is not configured"});
  try {
    const access = await accessFor(req);
    if (!access) return res.status(401).json({error:"Sign in is required"});
    const {sql,user} = access;

    if (user.role === "platform_admin") {
      if (req.method === "POST") return res.status(405).json({error:"Use the landlord account to submit payment proof."});
      if (req.method === "GET") {
        const landlords = await sql`
          SELECT au.id AS landlord_id, au.full_name, au.email,
                 COALESCE(au.phone,la.phone) AS phone,
                 COALESCE(x.property_count,0)::int AS property_count,
                 COALESCE(x.unit_count,0)::int AS unit_count,
                 COALESCE(x.unit_count,0)*100 AS amount_due,
                 CASE WHEN s.paid_through>now() THEN 'active' WHEN s.trial_ends_at>now() THEN 'trialing' ELSE 'payment_required' END AS subscription_status,s.trial_starts_at,s.trial_ends_at,s.paid_through,
                 (SELECT COUNT(*) FROM subscription_payment_submissions ps WHERE ps.landlord_id=au.id AND ps.status='pending')::int AS pending_submissions
          FROM app_users au
          LEFT JOIN landlord_applications la ON la.user_id=au.id AND la.status='approved'
          LEFT JOIN landlord_subscriptions s ON s.landlord_id=au.id
          LEFT JOIN (
            SELECT p.landlord_id,COUNT(DISTINCT p.id) AS property_count,COUNT(u.id) AS unit_count
            FROM properties p LEFT JOIN units u ON u.property_id=p.id GROUP BY p.landlord_id
          ) x ON x.landlord_id=au.id
          WHERE au.role='landlord' AND au.is_active=true
          ORDER BY au.created_at DESC
        `;
        const submissions = await sql`
          SELECT ps.id,ps.landlord_id,au.full_name,au.email,COALESCE(au.phone,la.phone) AS phone,
                 ps.amount_kes,ps.transaction_reference,ps.deposit_date,ps.proof_data_url,
                 ps.status,ps.admin_note,ps.created_at
          FROM subscription_payment_submissions ps
          JOIN app_users au ON au.id=ps.landlord_id
          LEFT JOIN landlord_applications la ON la.user_id=au.id AND la.status='approved'
          WHERE ps.status='pending' ORDER BY ps.created_at ASC
        `;
        return res.status(200).json({landlords,submissions});
      }
      const body=req.body||{};
      const id=String(body.submissionId||"");
      const status=String(body.status||"");
      const note=String(body.adminNote||"").trim().slice(0,1000);
      if (!id || !["approved","rejected"].includes(status)) return res.status(400).json({error:"Provide a payment submission and an approval decision."});
      const rows=await sql`
        UPDATE subscription_payment_submissions
        SET status=${status},admin_note=${note||null},reviewed_by=${user.id},reviewed_at=now()
        WHERE id=${id}::uuid AND status='pending'
        RETURNING landlord_id,amount_kes
      `;
      if (!rows.length) return res.status(404).json({error:"Pending payment submission not found."});
      if (status==="approved") {
        const current=await landlordSnapshot(sql,rows[0].landlord_id);
        if (!current) return res.status(409).json({error:"Landlord subscription record is missing."});
        const base = current.paid_through && new Date(current.paid_through)>new Date() ? current.paid_through : new Date().toISOString();
        await sql`
          UPDATE landlord_subscriptions
          SET status='active',paid_through=(${base}::timestamptz + interval '1 month'),updated_at=now()
          WHERE landlord_id=${rows[0].landlord_id}
        `;
      }
      return res.status(200).json({reviewed:true,status});
    }

    if (user.role!=="landlord") return res.status(403).json({error:"Landlord access is required."});
    if (req.method==="PATCH") return res.status(403).json({error:"Only Super Admin can review payments."});

    let subscription=await landlordSnapshot(sql,user.id);
    if (!subscription) {
      const app=await sql`SELECT status,reviewed_at FROM landlord_applications WHERE user_id=${user.id} ORDER BY created_at DESC LIMIT 1`;
      if (app[0]?.status==="approved") {
        const start=app[0].reviewed_at || new Date().toISOString();
        await sql`INSERT INTO landlord_subscriptions(landlord_id,trial_starts_at,trial_ends_at,status) VALUES(${user.id},${start},${start}::timestamptz+interval '30 days','trialing') ON CONFLICT(landlord_id) DO NOTHING`;
        subscription=await landlordSnapshot(sql,user.id);
      }
    }
    if (!subscription) return res.status(404).json({error:"No active landlord subscription was found."});
    const now=Date.now();
    const trialActive=new Date(subscription.trial_ends_at).getTime()>now;
    const paidActive=subscription.paid_through && new Date(subscription.paid_through).getTime()>now;
    const status=paidActive?"active":trialActive?"trialing":"payment_required";
    await sql`UPDATE landlord_subscriptions SET status=${status},updated_at=now() WHERE landlord_id=${user.id}`;
    if (req.method==="GET") {
      const pending=await sql`SELECT id,amount_kes,transaction_reference,deposit_date,status,created_at FROM subscription_payment_submissions WHERE landlord_id=${user.id} AND status='pending' ORDER BY created_at DESC LIMIT 1`;
      return res.status(200).json({subscription:{...subscription,status,access_allowed:status==='trialing'||status==='active'||Number(subscription.unit_count||0)===0,pending_payment:pending[0]||null},payment_instructions:{bank:"Postbank",account_name:"Mickowen Khaseke",account_number:"0025060062865",paybill:"200999",rate_per_unit_kes:100}});
    }

    const body=req.body||{};
    const amount=Number(body.amountKes);
    const reference=String(body.transactionReference||"").trim().slice(0,100);
    const date=String(body.depositDate||"");
    const proof=String(body.proofDataUrl||"");
    const due=Number(subscription.amount_due||0);
    if (!Number.isFinite(amount)||amount<=0||amount!==due) return res.status(400).json({error:"Enter the exact subscription amount shown for your registered units: KSh "+due.toLocaleString("en-KE")+". Contact Nova if your unit count is incorrect."});
    if (!reference||!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({error:"Enter the bank transaction reference and deposit date."});
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(proof)||proof.length>2800000) return res.status(400).json({error:"Upload a PNG, JPG or WebP deposit screenshot under 2 MB."});
    const existing=await sql`SELECT id FROM subscription_payment_submissions WHERE landlord_id=${user.id} AND status='pending' LIMIT 1`;
    if (existing.length) return res.status(409).json({error:"You already have a payment awaiting administrator review."});
    const inserted=await sql`
      INSERT INTO subscription_payment_submissions(landlord_id,amount_kes,transaction_reference,deposit_date,proof_data_url)
      VALUES(${user.id},${amount},${reference},${date}::date,${proof})
      RETURNING id,status,created_at
    `;
    return res.status(201).json({submitted:true,payment:inserted[0]});
  } catch(error) {
    if (error.code && String(error.code).startsWith("ERR_JWT")) return res.status(401).json({error:"Invalid or expired session"});
    if (error.code==="23505") return res.status(409).json({error:"A payment is already awaiting review."});
    console.error("Subscription request failed:",error.message);
    return res.status(500).json({error:"Could not process the subscription request."});
  }
}
