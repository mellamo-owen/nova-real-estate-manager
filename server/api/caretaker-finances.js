import { requireUser, sendAuthError } from "../../lib/auth.js";

const methods = new Set(["mpesa","bank_transfer","cash","other"]);
const uuidPattern = /^[0-9a-f-]{36}$/i;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const { sql, user } = await requireUser(req, ["caretaker"]);
    if (req.method === "GET") {
      await sql`INSERT INTO rent_charges(tenancy_id,period_start,period_end,due_date,amount_due,description,created_by)
SELECT t.id,date_trunc('month',current_date)::date,(date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date,
  GREATEST(date_trunc('month',current_date)::date,t.start_date),
  ROUND(t.monthly_rent * (((date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date - GREATEST(date_trunc('month',current_date)::date,t.start_date) + 1)::numeric /
    ((date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date - date_trunc('month',current_date)::date + 1)),2),
  'Monthly rent',${user.id}
FROM tenancies t JOIN units u ON u.id=t.unit_id
JOIN property_caretakers pc ON pc.property_id=u.property_id
WHERE pc.caretaker_id=${user.id} AND pc.active=true AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given')
  AND t.start_date<=(date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date
ON CONFLICT (tenancy_id,period_start) DO NOTHING`;
      const [tenancies,payments,remittances] = await Promise.all([
        sql`
          SELECT t.id AS tenancy_id,tenant.full_name AS tenant_name,tenant.phone AS tenant_phone,
            p.id AS property_id,p.name AS property_name,u.unit_number,t.monthly_rent,t.start_date
          FROM tenancies t JOIN app_users tenant ON tenant.id=t.tenant_id
          JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          WHERE pc.caretaker_id=${user.id} AND pc.active=true
            AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given')
          ORDER BY p.name,u.unit_number
        `,
        sql`
          SELECT rp.id,rp.amount,rp.method,rp.payment_reference,rp.received_on,rp.status,
            tenant.full_name AS tenant_name,u.unit_number,p.id AS property_id,p.name AS property_name,
            rc.period_start,rr.status AS remittance_status
          FROM rent_payments rp JOIN tenancies t ON t.id=rp.tenancy_id
          JOIN app_users tenant ON tenant.id=t.tenant_id JOIN units u ON u.id=t.unit_id
          JOIN properties p ON p.id=u.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          LEFT JOIN rent_charges rc ON rc.id=rp.rent_charge_id
          LEFT JOIN remittance_items ri ON ri.rent_payment_id=rp.id
          LEFT JOIN remittance_reports rr ON rr.id=ri.remittance_report_id
          WHERE pc.caretaker_id=${user.id} AND pc.active=true
          ORDER BY rp.received_on DESC LIMIT 200
        `,
        sql`
          SELECT rr.id,rr.property_id,p.name AS property_name,rr.period_start,rr.period_end,
            rr.amount_reported,rr.status,rr.submitted_at,rr.landlord_notes
          FROM remittance_reports rr JOIN properties p ON p.id=rr.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          WHERE pc.caretaker_id=${user.id} AND pc.active=true
          ORDER BY rr.submitted_at DESC LIMIT 100
        `
      ]);
      return res.status(200).json({ tenancies,payments,remittances });
    }

    if (req.method === "POST") {
      const body=req.body||{};
      if (body.type === "payment") {
        const tenancyId=String(body.tenancyId||"");
        const periodMonth=String(body.periodMonth||"");
        const amount=Number(body.amount);
        const method=String(body.method||"").toLowerCase();
        const reference=String(body.reference||"").trim().slice(0,120);
        const receivedOn=String(body.receivedOn||"");
        if(!uuidPattern.test(tenancyId)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonth)||!Number.isFinite(amount)||amount<=0||amount>1000000000||!methods.has(method)||!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)||Number.isNaN(new Date(receivedOn+"T00:00:00Z").getTime())||new Date(receivedOn+"T00:00:00Z").toISOString().slice(0,10)!==receivedOn) return res.status(400).json({error:"Enter a valid tenancy, rent month, amount, payment method and received date."});
        const [year,month]=periodMonth.split("-").map(Number);
        const periodStart=periodMonth+"-01";
        const periodEnd=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
        const today=new Date().toISOString().slice(0,10);
        if(periodStart>today||receivedOn>today) return res.status(400).json({error:"Future rent periods or payment dates cannot be recorded."});
        const tenancy=await sql`
          SELECT t.id,t.monthly_rent,t.start_date,t.status,t.unit_id,p.id AS property_id
          FROM tenancies t JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          WHERE t.id=${tenancyId}::uuid AND pc.caretaker_id=${user.id} AND pc.active=true
            AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given')
          LIMIT 1
        `;
        if(!tenancy.length) return res.status(404).json({error:"That tenancy is not in one of your assigned properties."});
        const tenancyStart=String(tenancy[0].start_date).slice(0,10);
        const startMonth=tenancyStart.slice(0,7);
        if(receivedOn<tenancyStart) return res.status(400).json({error:"A payment cannot be recorded before the tenancy start date."});
        if(periodMonth<startMonth) return res.status(400).json({error:"The selected rent month is before this tenancy began."});
        const inserted=await sql`
          WITH charge AS (
            INSERT INTO rent_charges(tenancy_id,period_start,period_end,due_date,amount_due,description,created_by)
            SELECT t.id,${periodStart}::date,${periodEnd}::date,GREATEST(${periodStart}::date,t.start_date),
              ROUND(t.monthly_rent * ((${periodEnd}::date-GREATEST(${periodStart}::date,t.start_date)+1)::numeric / (${periodEnd}::date-${periodStart}::date+1)),2),
              'Monthly rent',${user.id}
            FROM tenancies t WHERE t.id=${tenancyId}::uuid
            ON CONFLICT (tenancy_id,period_start) DO UPDATE SET amount_due=rent_charges.amount_due
            RETURNING id,amount_due
          ),
          balance AS (
            SELECT c.id,c.amount_due-COALESCE(SUM(rp.amount) FILTER (WHERE rp.status='recorded'),0) AS remaining
            FROM charge c LEFT JOIN rent_payments rp ON rp.rent_charge_id=c.id
            GROUP BY c.id,c.amount_due
          ),
          payment AS (
            INSERT INTO rent_payments(tenancy_id,rent_charge_id,amount,method,payment_reference,received_on,recorded_by,status)
            SELECT ${tenancyId}::uuid,b.id,${amount},${method}::payment_method,${reference||null},${receivedOn}::date,${user.id},'recorded'::payment_status
            FROM balance b WHERE b.remaining>=${amount}
            RETURNING id,amount,method,payment_reference,received_on
          ),
          audit AS (
            INSERT INTO audit_events(actor_id,entity_type,entity_id,action,details)
            SELECT ${user.id},'rent_payment',payment.id,'payment_recorded',
              jsonb_build_object('tenancyId',${tenancyId},'amount',payment.amount,'method',payment.method,'periodStart',${periodStart})
            FROM payment RETURNING id
          )
          SELECT payment.* FROM payment
        `;
        if(!inserted.length) return res.status(409).json({error:"This payment exceeds the outstanding rent for the selected month, or the charge could not be created."});
        return res.status(201).json({payment:inserted[0]});
      }

      if (body.type === "remittance") {
        const propertyId=String(body.propertyId||"");
        const paymentIds=Array.isArray(body.paymentIds)?[...new Set(body.paymentIds.map(String))]:[];
        const periodStart=String(body.periodStart||"");
        const periodEnd=String(body.periodEnd||"");
        const notes=String(body.notes||"").trim().slice(0,1000);
        if(!uuidPattern.test(propertyId)||!paymentIds.length||paymentIds.length>200||paymentIds.some(id=>!uuidPattern.test(id))||!/^\d{4}-\d{2}-\d{2}$/.test(periodStart)||!/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)||periodStart>periodEnd) return res.status(400).json({error:"Choose a property, recorded payments and a valid reporting period."});
        const rows=await sql`
          WITH eligible AS (
            SELECT rp.id,rp.amount
            FROM rent_payments rp JOIN tenancies t ON t.id=rp.tenancy_id
            JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
            JOIN property_caretakers pc ON pc.property_id=p.id
            WHERE rp.id=ANY(${paymentIds}::uuid[]) AND p.id=${propertyId}::uuid
              AND pc.caretaker_id=${user.id} AND pc.active=true
              AND rp.status='recorded' AND rp.received_on::date BETWEEN ${periodStart}::date AND ${periodEnd}::date
              AND NOT EXISTS (SELECT 1 FROM remittance_items ri WHERE ri.rent_payment_id=rp.id)
          ),
          totals AS (SELECT COUNT(*)::int AS payment_count,COALESCE(SUM(amount),0) AS total FROM eligible),
          report AS (
            INSERT INTO remittance_reports(property_id,caretaker_id,period_start,period_end,amount_reported,notes,status)
            SELECT ${propertyId}::uuid,${user.id},${periodStart}::date,${periodEnd}::date,total,${notes||null},'submitted'::remittance_status
            FROM totals WHERE payment_count=${paymentIds.length} AND total>0
            RETURNING id,amount_reported
          ),
          items AS (
            INSERT INTO remittance_items(remittance_report_id,rent_payment_id,amount_included)
            SELECT report.id,eligible.id,eligible.amount FROM report CROSS JOIN eligible
            RETURNING id
          ),
          audit AS (
            INSERT INTO audit_events(actor_id,entity_type,entity_id,action,details)
            SELECT ${user.id},'remittance_report',report.id,'remittance_submitted',
              jsonb_build_object('propertyId',${propertyId},'paymentCount',${paymentIds.length},'amount',report.amount_reported)
            FROM report RETURNING id
          )
          SELECT report.id,report.amount_reported FROM report
        `;
        if(!rows.length) return res.status(409).json({error:"One or more payments are unavailable, already included in another remittance, or outside your assigned property."});
        return res.status(201).json({remittance:rows[0]});
      }
      return res.status(400).json({error:"Choose a supported finance action."});
    }

    res.setHeader("Allow","GET, POST");
    return res.status(405).json({error:"Method not allowed"});
  } catch(error) {
    if(sendAuthError(res,error)) return;
    if(error.code==="23505") return res.status(409).json({error:"This payment or remittance has already been recorded."});
    console.error("Caretaker finance request failed:",error.message);
    return res.status(500).json({error:"Could not process the finance request."});
  }
}
