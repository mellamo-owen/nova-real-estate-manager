import { requireUser, sendAuthError } from "../../lib/auth.js";

function pairFor(a, b) {
  return a < b ? [a, b] : [b, a];
}

async function canMessage(sql, user, recipientId) {
  const rows = await sql`
    SELECT target.id, target.full_name, target.email, target.role
    FROM app_users target
    WHERE target.id = ${recipientId}::uuid
      AND target.is_active = true
      AND (
        ( ${user.role} = 'platform_admin' AND target.role = 'landlord'
          AND EXISTS (SELECT 1 FROM landlord_applications la
                      WHERE la.user_id = target.id AND la.status = 'approved') )
        OR
        ( ${user.role} = 'landlord' AND target.role = 'platform_admin' )
        OR
        ( ${user.role} = 'landlord' AND target.role = 'caretaker'
          AND EXISTS (SELECT 1 FROM property_caretakers pc
                      JOIN properties p ON p.id = pc.property_id
                      WHERE p.landlord_id = ${user.id} AND pc.caretaker_id = target.id AND pc.active = true) )
        OR
        ( ${user.role} = 'caretaker' AND target.role = 'landlord'
          AND EXISTS (SELECT 1 FROM property_caretakers pc
                      JOIN properties p ON p.id = pc.property_id
                      WHERE pc.caretaker_id = ${user.id} AND p.landlord_id = target.id AND pc.active = true) )
        OR
        ( ${user.role} = 'tenant' AND target.role = 'caretaker'
          AND EXISTS (SELECT 1 FROM tenancies t
                      JOIN units u ON u.id = t.unit_id
                      JOIN property_caretakers pc ON pc.property_id = u.property_id
                      WHERE t.tenant_id = ${user.id} AND t.status IN ('active','notice_given')
                        AND pc.caretaker_id = target.id AND pc.active = true) )
        OR
        ( ${user.role} = 'caretaker' AND target.role = 'tenant'
          AND EXISTS (SELECT 1 FROM tenancies t
                      JOIN units u ON u.id = t.unit_id
                      JOIN property_caretakers pc ON pc.property_id = u.property_id
                      WHERE t.tenant_id = target.id AND t.status IN ('active','notice_given')
                        AND pc.caretaker_id = ${user.id} AND pc.active = true) )
      )
    LIMIT 1
  `;
  return rows[0] || null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  try {
    const { sql, user } = await requireUser(req, ["platform_admin", "landlord", "caretaker", "tenant"]);
    if (req.method === "GET") {
      const contacts = await sql`
        SELECT target.id, target.full_name, target.email, target.role
        FROM app_users target
        WHERE target.id <> ${user.id}::uuid AND target.is_active = true
          AND (
            (${user.role} = 'platform_admin' AND target.role = 'landlord'
              AND EXISTS (SELECT 1 FROM landlord_applications la WHERE la.user_id = target.id AND la.status = 'approved'))
            OR (${user.role} = 'landlord' AND target.role = 'platform_admin')
            OR (${user.role} = 'landlord' AND target.role = 'caretaker'
              AND EXISTS (SELECT 1 FROM property_caretakers pc JOIN properties p ON p.id = pc.property_id
                          WHERE p.landlord_id = ${user.id} AND pc.caretaker_id = target.id AND pc.active = true))
            OR (${user.role} = 'caretaker' AND target.role = 'landlord'
              AND EXISTS (SELECT 1 FROM property_caretakers pc JOIN properties p ON p.id = pc.property_id
                          WHERE pc.caretaker_id = ${user.id} AND p.landlord_id = target.id AND pc.active = true))
            OR (${user.role} = 'tenant' AND target.role = 'caretaker'
              AND EXISTS (SELECT 1 FROM tenancies t JOIN units u ON u.id = t.unit_id JOIN property_caretakers pc ON pc.property_id = u.property_id
                          WHERE t.tenant_id = ${user.id} AND t.status IN ('active','notice_given') AND pc.caretaker_id = target.id AND pc.active = true))
            OR (${user.role} = 'caretaker' AND target.role = 'tenant'
              AND EXISTS (SELECT 1 FROM tenancies t JOIN units u ON u.id = t.unit_id JOIN property_caretakers pc ON pc.property_id = u.property_id
                          WHERE t.tenant_id = target.id AND t.status IN ('active','notice_given') AND pc.caretaker_id = ${user.id} AND pc.active = true))
          )
        ORDER BY target.full_name
      `;
      const rows = await sql`
        SELECT c.id AS conversation_id, other.id AS participant_id,
               other.full_name AS participant_name, other.email AS participant_email,
               other.role AS participant_role, c.last_message_at,
               latest.body AS last_message,
               (SELECT COUNT(*)::int FROM conversation_messages unread
                WHERE unread.conversation_id = c.id AND unread.sender_id <> ${user.id}
                  AND unread.read_at IS NULL) AS unread_count
        FROM conversations c
        JOIN app_users other ON other.id = CASE WHEN c.participant_one = ${user.id}::uuid
                                                THEN c.participant_two ELSE c.participant_one END
        LEFT JOIN LATERAL (
          SELECT body FROM conversation_messages m
          WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1
        ) latest ON true
        WHERE c.participant_one = ${user.id}::uuid OR c.participant_two = ${user.id}::uuid
        ORDER BY c.last_message_at DESC
      `;
      const conversationId = typeof req.query?.conversationId === "string" ? req.query.conversationId : "";
      if (!conversationId) return res.status(200).json({ conversations: rows, contacts });
      const access = await sql`
        SELECT id, CASE WHEN participant_one = ${user.id}::uuid THEN participant_two ELSE participant_one END AS other_id
        FROM conversations
        WHERE id = ${conversationId}::uuid
          AND (${user.id}::uuid = participant_one OR ${user.id}::uuid = participant_two)
        LIMIT 1
      `;
      if (!access.length) return res.status(404).json({ error: "Conversation not found." });
      const stillEligible = await canMessage(sql, user, access[0].other_id);
      if (!stillEligible) return res.status(403).json({ error: "This conversation is no longer available because the property relationship has changed." });
      const messages = await sql`
        SELECT id, sender_id, body, created_at, read_at
        FROM conversation_messages
        WHERE conversation_id = ${conversationId}::uuid
        ORDER BY created_at ASC LIMIT 250
      `;
      await sql`
        UPDATE conversation_messages SET read_at = now()
        WHERE conversation_id = ${conversationId}::uuid
          AND sender_id <> ${user.id}::uuid AND read_at IS NULL
      `;
      return res.status(200).json({ conversations: rows, messages, contacts });
    }
    if (req.method === "POST") {
      const recipientId = String(req.body?.recipientId || "");
      const body = String(req.body?.body || "").trim();
      if (!recipientId || !body || body.length > 5000) {
        return res.status(400).json({ error: "Choose a recipient and enter a message (maximum 5,000 characters)." });
      }
      const recipient = await canMessage(sql, user, recipientId);
      if (!recipient) return res.status(403).json({ error: "Messaging is only available between users connected through an approved Nova role relationship." });
      const [one, two] = pairFor(user.id, recipient.id);
      await sql`
        INSERT INTO conversations (participant_one, participant_two)
        VALUES (${one}::uuid, ${two}::uuid)
        ON CONFLICT (participant_one, participant_two) DO NOTHING
      `;
      const conversation = await sql`
        SELECT id FROM conversations
        WHERE participant_one = ${one}::uuid AND participant_two = ${two}::uuid LIMIT 1
      `;
      await sql`
        INSERT INTO conversation_messages (conversation_id, sender_id, body)
        VALUES (${conversation[0].id}::uuid, ${user.id}::uuid, ${body})
      `;
      await sql`UPDATE conversations SET last_message_at = now() WHERE id = ${conversation[0].id}::uuid`;
      return res.status(201).json({ sent: true, conversationId: conversation[0].id });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("Nova messaging failed:", error.message);
    return res.status(500).json({ error: "Messaging is temporarily unavailable." });
  }
}