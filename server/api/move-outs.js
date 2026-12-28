import { requireUser, sendAuthError } from "../../lib/auth.js";

const uuidPattern=/^[0-9a-f-]{36}$/i;

export default async function handler(req,res) {
  res.setHeader("Cache-Control","private, no-store, max-age=0");
  try {
    const {sql,user}=await requireUser(req);

    if(req.method==="GET") {
      if(user.role==="tenant") {
        const rows=await sql`
          SELECT t.id AS tenancy_id,t.status AS tenancy_status,t.start_date,t.actual_end_date,
            u.unit_number,p.name AS property_name,p.address
          FROM tenancies t JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
          WHERE t.tenant_id=${user.id}
          ORDER BY (t.actual_end_date IS NULL) DESC,t.start_date DESC LIMIT 1
        `;
        if(!rows.length) return res.status(404).json({error:"No tenancy history is linked to this account."});
        const requests=await sql`
          SELECT id,requested_move_out_date,reason,status,reviewed_at,final_balance,clearance_notes,created_at
          FROM move_out_requests WHERE tenancy_id=${rows[0].tenancy_id}
          ORDER BY created_at DESC LIMIT 5
        `;
        return res.status(200).json({tenancy:rows[0],requests});
      }

      if(user.role==="caretaker") {
        const requests=await sql`
          SELECT mr.id,mr.requested_move_out_date,mr.reason,mr.status,mr.created_at,
            tenant.full_name AS tenant_name,tenant.phone AS tenant_phone,
            u.unit_number,p.id AS property_id,p.name AS property_name,
            inspection.condition_notes,inspection.keys_returned,inspection.inspection_date
          FROM move_out_requests mr
          JOIN tenancies t ON t.id=mr.tenancy_id
          JOIN app_users tenant ON tenant.id=t.tenant_id
          JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
          JOIN property_caretakers pc ON pc.property_id=p.id
          LEFT JOIN LATERAL (
            SELECT mi.condition_notes,mi.keys_returned,mi.inspection_date
            FROM move_out_inspections mi WHERE mi.move_out_request_id=mr.id
            ORDER BY mi.inspection_date DESC LIMIT 1
          ) inspection ON true
          WHERE pc.caretaker_id=${user.id} AND pc.active=true
            AND (mr.status IN ('requested','inspection_pending') OR (mr.status='under_review' AND inspection.keys_returned=false))
          ORDER BY mr.created_at DESC
        `;
        return res.status(200).json({requests});
      }

      if(user.role==="landlord") {
        const requests=await sql`
          SELECT mr.id,mr.requested_move_out_date,mr.reason,mr.status,mr.created_at,
            mr.final_balance,mr.clearance_notes,tenant.full_name AS tenant_name,tenant.phone AS tenant_phone,
            u.unit_number,p.id AS property_id,p.name AS property_name,
            inspection.caretaker_name,inspection.condition_notes,inspection.keys_returned,inspection.inspection_date
          FROM move_out_requests mr
          JOIN tenancies t ON t.id=mr.tenancy_id
          JOIN app_users tenant ON tenant.id=t.tenant_id
          JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
          LEFT JOIN LATERAL (
            SELECT mi.condition_notes,mi.keys_returned,mi.inspection_date,inspector.full_name AS caretaker_name
            FROM move_out_inspections mi LEFT JOIN app_users inspector ON inspector.id=mi.inspected_by
            WHERE mi.move_out_request_id=mr.id
            ORDER BY mi.inspection_date DESC LIMIT 1
          ) inspection ON true
          WHERE p.landlord_id=${user.id}
          ORDER BY mr.created_at DESC LIMIT 150
        `;
        return res.status(200).json({requests});
      }
      return res.status(403).json({error:"Your account cannot access move-out records."});
    }

    if(req.method==="POST" && user.role==="tenant") {
      const body=req.body||{};
      const requestedDate=String(body.requestedMoveOutDate||"");
      const reason=String(body.reason||"").trim().slice(0,1200);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)||Number.isNaN(new Date(requestedDate+"T00:00:00Z").getTime())||new Date(requestedDate+"T00:00:00Z").toISOString().slice(0,10)!==requestedDate||requestedDate<new Date().toISOString().slice(0,10)) {
        return res.status(400).json({error:"Choose today or a future move-out date."});
      }
      const tenancy=await sql`
        SELECT id FROM tenancies WHERE tenant_id=${user.id} AND actual_end_date IS NULL
          AND status IN ('active','notice_given') ORDER BY start_date DESC LIMIT 1
      `;
      if(!tenancy.length) return res.status(404).json({error:"No active tenancy is available for a move-out request."});
      const pending=await sql`
        SELECT id FROM move_out_requests WHERE tenancy_id=${tenancy[0].id}
          AND status IN ('requested','inspection_pending','under_review') LIMIT 1
      `;
      if(pending.length) return res.status(409).json({error:"A move-out request is already awaiting review."});
      const rows=await sql`
        WITH created AS (
          INSERT INTO move_out_requests(tenancy_id,requested_by,requested_move_out_date,reason,status)
          VALUES(${tenancy[0].id},${user.id},${requestedDate}::date,${reason||null},'requested'::move_out_status)
          RETURNING id,requested_move_out_date,status,created_at
        ),
        audit AS (
          INSERT INTO audit_events(actor_id,entity_type,entity_id,action,details)
          SELECT ${user.id},'move_out_request',created.id,'move_out_requested',${JSON.stringify({requestedDate,reason})}::jsonb
          FROM created RETURNING id
        )
        SELECT created.* FROM created
      `;
      return res.status(201).json({request:rows[0]});
    }

    if(req.method==="PATCH" && user.role==="caretaker") {
      const body=req.body||{};
      const requestId=String(body.requestId||"");
      const conditionNotes=String(body.conditionNotes||"").trim().slice(0,2000);
      const keysReturned=body.keysReturned===true;
      if(!uuidPattern.test(requestId)||conditionNotes.length<5) return res.status(400).json({error:"Enter inspection notes and choose whether keys were returned."});
      const rows=await sql`
        WITH scoped AS (
          SELECT mr.id FROM move_out_requests mr
          JOIN tenancies t ON t.id=mr.tenancy_id JOIN units u ON u.id=t.unit_id
          JOIN property_caretakers pc ON pc.property_id=u.property_id
          WHERE mr.id=${requestId}::uuid AND (mr.status IN ('requested','inspection_pending') OR (mr.status='under_review' AND (SELECT latest.keys_returned FROM move_out_inspections latest WHERE latest.move_out_request_id=mr.id ORDER BY latest.inspection_date DESC LIMIT 1)=false))
            AND pc.caretaker_id=${user.id} AND pc.active=true
          FOR UPDATE
        ),
        inspection AS (
          INSERT INTO move_out_inspections(move_out_request_id,inspected_by,condition_notes,keys_returned,photo_storage_keys)
          SELECT scoped.id,${user.id},${conditionNotes},${keysReturned},ARRAY[]::text[] FROM scoped
          RETURNING move_out_request_id
        ),
        updated AS (
          UPDATE move_out_requests SET status='under_review'::move_out_status,updated_at=now()
          WHERE id=(SELECT move_out_request_id FROM inspection)
          RETURNING id
        ),
        audit AS (
          INSERT INTO audit_events(actor_id,entity_type,entity_id,action,details)
          SELECT ${user.id},'move_out_request',updated.id,'move_out_inspection_submitted',
            jsonb_build_object('keysReturned',${keysReturned},'conditionNotes',${conditionNotes})
          FROM updated RETURNING id
        )
        SELECT id FROM updated
      `;
      if(!rows.length) return res.status(404).json({error:"This move-out request is no longer awaiting inspection or is outside your assigned properties."});
      return res.status(200).json({inspected:true});
    }

    if(req.method==="PATCH" && user.role==="landlord") {
      const body=req.body||{};
      const requestId=String(body.requestId||"");
      const decision=String(body.decision||"");
      const notes=String(body.notes||"").trim().slice(0,1200);
      const finalBalance=body.finalBalance===null||body.finalBalance===undefined||body.finalBalance===""?null:Number(body.finalBalance);
      if(!uuidPattern.test(requestId)||!["clear","reject"].includes(decision)||notes.length<3) return res.status(400).json({error:"Choose a decision and provide a clearance note."});
      if(decision==="clear"&&(!Number.isFinite(finalBalance)||finalBalance<0||finalBalance>1000000000)) return res.status(400).json({error:"Enter a valid final balance."});

      if(decision==="reject") {
        const rejected=await sql`
          WITH reviewed AS (
            UPDATE move_out_requests mr SET status='rejected'::move_out_status,
              reviewed_by=${user.id},reviewed_at=now(),final_balance=${Number.isFinite(finalBalance)&&finalBalance>=0?finalBalance:null},clearance_notes=${notes},updated_at=now()
            FROM tenancies t JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
            WHERE mr.id=${requestId}::uuid AND mr.tenancy_id=t.id AND mr.status='under_review' AND p.landlord_id=${user.id}
            RETURNING mr.id
          ),
          audit AS (
            INSERT INTO audit_events(actor_id,entity_type,entity_id,action,details)
            SELECT ${user.id},'move_out_request',reviewed.id,'move_out_rejected',jsonb_build_object('notes',${notes})
            FROM reviewed RETURNING id
          )
          SELECT id FROM reviewed
        `;
        if(!rejected.length) return res.status(404).json({error:"This move-out request is not awaiting landlord review or is outside your portfolio."});
        return res.status(200).json({reviewed:true,status:"rejected"});
      }

      const cleared=await sql`
        WITH reviewed AS (
          UPDATE move_out_requests mr SET status='cleared'::move_out_status,
            reviewed_by=${user.id},reviewed_at=now(),final_balance=${finalBalance},clearance_notes=${notes},updated_at=now()
          FROM tenancies t JOIN units u ON u.id=t.unit_id JOIN properties p ON p.id=u.property_id
          WHERE mr.id=${requestId}::uuid AND mr.tenancy_id=t.id AND mr.status='under_review'
            AND p.landlord_id=${user.id} AND mr.requested_move_out_date<=current_date
            AND (SELECT mi.keys_returned FROM move_out_inspections mi
              WHERE mi.move_out_request_id=mr.id
              ORDER BY mi.inspection_date DESC LIMIT 1) IS TRUE
          RETURNING mr.id,mr.tenancy_id
        ),
        closed AS (
          UPDATE tenancies SET actual_end_date=current_date,status='closed'::tenancy_status,updated_at=now()
          WHERE id=(SELECT tenancy_id FROM reviewed)
          RETURNING id,unit_id
        ),
        vacated AS (
          UPDATE units SET status='vacant'::unit_status,updated_at=now()
          WHERE id=(SELECT unit_id FROM closed) RETURNING id
        ),
        unpublished AS (
          UPDATE vacancy_listings SET published=false,updated_at=now()
          WHERE unit_id=(SELECT id FROM vacated) RETURNING id
        ),
        audit AS (
          INSERT INTO audit_events(actor_id,entity_type,entity_id,action,details)
          SELECT ${user.id},'move_out_request',reviewed.id,'move_out_cleared',
            jsonb_build_object('finalBalance',${finalBalance},'notes',${notes})
          FROM reviewed RETURNING id
        )
        SELECT reviewed.id FROM reviewed
      `;
      if(!cleared.length) return res.status(409).json({error:"The move-out date must have arrived and the caretaker must confirm key return before clearance."});
      return res.status(200).json({reviewed:true,status:"cleared"});
    }

    res.setHeader("Allow","GET, POST, PATCH");
    return res.status(405).json({error:"Method not allowed"});
  } catch(error) {
    if(sendAuthError(res,error)) return;
    if(error.code==="23505") return res.status(409).json({error:"A move-out request is already open for this tenancy."});
    console.error("Move-out request failed:",error.message);
    return res.status(500).json({error:"Could not process the move-out request."});
  }
}
