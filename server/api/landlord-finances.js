import { requireUser, sendAuthError } from "../../lib/auth.js";

export default async function handler(req,res) {
  res.setHeader("Cache-Control","private, no-store, max-age=0");
  try {
    const {sql,user}=await requireUser(req,["landlord"]);
    const application=await sql`SELECT status FROM landlord_applications WHERE user_id=${user.id} ORDER BY created_at DESC LIMIT 1`;
    if(application[0]?.status!=="approved") return res.status(403).json({error:"Approved landlord access is required."});

    if(req.method==="GET") {
      await sql`INSERT INTO rent_charges(tenancy_id,period_start,period_end,due_date,amount_due,description,created_by)
SELECT t.id,date_trunc('month',current_date)::date,(date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date,
  GREATEST(date_trunc('month',current_date)::date,t.start_date),
  ROUND(t.monthly_rent * (((date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date - GREATEST(date_trunc('month',current_date)::date,t.start_date) + 1)::numeric /
    ((date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date - date_trunc('month',current_date)::date + 1)),2),
  'Monthly rent',${user.id}
FROM tenancies t JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
WHERE p.landlord_id=${user.id} AND t.actual_end_date IS NULL AND t.status IN ('active','notice_given')
  AND t.start_date<=(date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date
ON CONFLICT (tenancy_id,period_start) DO NOTHING`;
      const [payments,remittances,charges]=await Promise.all([
        sql`
          SELECT rp.id,rp.amount,rp.method,rp.payment_reference,rp.received_on,rp.status,
            tenant.full_name AS tenant_name,u.unit_number,p.name AS property_name,p.id AS property_id,
            caretaker.full_name AS recorded_by,rc.period_start,rr.status AS remittance_status
          FROM rent_payments rp JOIN tenancies t ON t.id=rp.tenancy_id
          JOIN app_users tenant ON tenant.id=t.tenant_id JOIN units u ON u.id=t.unit_id
          JOIN properties p ON p.id=u.property_id
          LEFT JOIN app_users caretaker ON caretaker.id=rp.recorded_by
          LEFT JOIN rent_charges rc ON rc.id=rp.rent_charge_id
          LEFT JOIN remittance_items ri ON ri.rent_payment_id=rp.id
          LEFT JOIN remittance_reports rr ON rr.id=ri.remittance_report_id
          WHERE p.landlord_id=${user.id}
          ORDER BY rp.received_on DESC LIMIT 250
        `,
        sql`
          SELECT rr.id,rr.property_id,p.name AS property_name,rr.period_start,rr.period_end,
            rr.amount_reported,rr.status,rr.submitted_at,rr.confirmed_at,rr.landlord_notes,
            caretaker.full_name AS caretaker_name
          FROM remittance_reports rr JOIN properties p ON p.id=rr.property_id
          JOIN app_users caretaker ON caretaker.id=rr.caretaker_id
          WHERE p.landlord_id=${user.id}
          ORDER BY rr.submitted_at DESC LIMIT 150
        `,
        sql`
          SELECT rc.id,rc.tenancy_id,u.id AS unit_id,rc.period_start,rc.period_end,rc.due_date,rc.amount_due,
            tenant.full_name AS tenant_name,u.unit_number,p.name AS property_name,
            COALESCE(SUM(rp.amount) FILTER (WHERE rp.status='recorded'),0) AS amount_paid
          FROM rent_charges rc JOIN tenancies t ON t.id=rc.tenancy_id
          JOIN app_users tenant ON tenant.id=t.tenant_id JOIN units u ON u.id=t.unit_id
          JOIN properties p ON p.id=u.property_id
          LEFT JOIN rent_payments rp ON rp.rent_charge_id=rc.id
          WHERE p.landlord_id=${user.id}
          GROUP BY rc.id,u.id,tenant.full_name,u.unit_number,p.name
          ORDER BY rc.due_date DESC LIMIT 250
        `
      ]);
      return res.status(200).json({payments,remittances,charges});
    }

    if(req.method==="PATCH") {
      const body=req.body||{};
      const reportId=String(body.reportId||"");
      const status=String(body.status||"");
      const notes=String(body.notes||"").trim().slice(0,1000);
      if(!/^[0-9a-f-]{36}$/i.test(reportId)||status!=="confirmed") return res.status(400).json({error:"Choose a valid remittance confirmation."});
      const rows=await sql`
        WITH reviewed AS (
          UPDATE remittance_reports rr
          SET status='confirmed'::remittance_status,confirmed_by=${user.id},confirmed_at=now(),landlord_notes=${notes||null}
          WHERE rr.id=${reportId}::uuid AND rr.status='submitted'
            AND EXISTS(SELECT 1 FROM properties p WHERE p.id=rr.property_id AND p.landlord_id=${user.id})
          RETURNING rr.id,rr.property_id,rr.status,rr.amount_reported
        ),
        audit AS (
          INSERT INTO audit_events(actor_id,entity_type,entity_id,action,details)
          SELECT ${user.id},'remittance_report',reviewed.id,'remittance_confirmed',${JSON.stringify({notes})}::jsonb
          FROM reviewed RETURNING id
        )
        SELECT reviewed.* FROM reviewed
      `;
      if(!rows.length) return res.status(404).json({error:"This report is no longer awaiting review or is outside your portfolio."});
      return res.status(200).json({remittance:rows[0]});
    }

    res.setHeader("Allow","GET, PATCH");
    return res.status(405).json({error:"Method not allowed"});
  } catch(error) {
    if(sendAuthError(res,error)) return;
    console.error("Landlord finance request failed:",error.message);
    return res.status(500).json({error:"Could not process the finance request."});
  }
}
