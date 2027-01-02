import { requireUser, sendAuthError } from "../../lib/auth.js";

const DEPARTMENTS = new Set([
  "executive", "sales", "customer_success", "marketing",
  "product", "engineering"
]);
const PRIORITIES = new Set(["low", "normal", "high", "critical"]);

export default async function handler(req, res) {
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  res.setHeader("Cache-Control", "private, no-store, max-age=0");

  try {
    if (!process.env.DATABASE_URL) {
      return res.status(503).json({ error: "Database is not configured." });
    }

    const access = await requireUser(req, ["platform_admin"]);

    if (req.method === "GET") {
      const [agents, tasks, events, approvals, incidents, reports, runs, counts] = await Promise.all([
        access.sql`
          SELECT id, name, department, title, description, permissions, status
          FROM ai_agents
          ORDER BY department, name
        `,
        access.sql`
          SELECT t.id, t.title, t.description, t.department, t.assigned_agent_id,
                 a.name AS assigned_agent_name, t.priority, t.status, t.due_at,
                 t.result_summary, t.created_at, t.updated_at
          FROM ai_tasks t
          LEFT JOIN ai_agents a ON a.id = t.assigned_agent_id
          ORDER BY
            CASE t.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
            t.created_at DESC
          LIMIT 50
        `,
        access.sql`
          SELECT e.id, e.task_id, e.agent_id, e.event_type, e.message, e.details, e.created_at
          FROM ai_task_events e
          ORDER BY e.created_at DESC
          LIMIT 150
        `,
        access.sql`
          SELECT id, task_id, action_type, title, rationale, risk_level, status, created_at
          FROM ai_approvals
          WHERE status = 'pending'
          ORDER BY created_at ASC
          LIMIT 30
        `,
        access.sql`
          SELECT id, title, description, severity, status, affected_area,
                 detected_at, recommendation
          FROM ai_incidents
          WHERE status NOT IN ('resolved', 'closed')
          ORDER BY
            CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
            detected_at DESC
          LIMIT 30
        `,
        access.sql`
          SELECT id, report_date, status, report_content, generated_at, dashboard_delivered_at,
                 email_delivered_at, missing_sections
          FROM ai_daily_reports
          ORDER BY report_date DESC
          LIMIT 14
        `,
        access.sql`
          SELECT r.id, r.agent_id, r.task_id, r.run_type, r.status, r.started_at,
                 r.completed_at, r.input_summary, r.output_summary, r.error_summary,
                 a.name AS agent_name, t.title AS task_title
          FROM ai_agent_runs r
          LEFT JOIN ai_agents a ON a.id = r.agent_id
          LEFT JOIN ai_tasks t ON t.id = r.task_id
          ORDER BY r.started_at DESC
          LIMIT 50
        `,
        access.sql`
          SELECT
            (SELECT count(*)::int FROM ai_agents) AS total_agents,
            (SELECT count(*)::int FROM ai_tasks WHERE status IN ('queued', 'in_progress', 'blocked', 'awaiting_approval')) AS open_tasks,
            (SELECT count(*)::int FROM ai_approvals WHERE status = 'pending') AS pending_approvals,
            (SELECT count(*)::int FROM ai_incidents WHERE status NOT IN ('resolved', 'closed')) AS open_incidents
        `
      ]);

      return res.status(200).json({
        workforce: { agents, tasks, events, approvals, incidents, reports, runs, summary: counts[0] || {} }
      });
    }

    const body = req.body || {};
    const title = String(body.title || "").trim().slice(0, 160);
    const description = String(body.description || "").trim().slice(0, 5000);
    const department = String(body.department || "");
    const agentId = body.assignedAgentId ? String(body.assignedAgentId) : null;
    const priority = String(body.priority || "normal");

    if (!title || !description || !DEPARTMENTS.has(department) || !PRIORITIES.has(priority)) {
      return res.status(400).json({
        error: "Provide a title, description, valid department and valid priority."
      });
    }

    if (agentId) {
      const matchingAgents = await access.sql`
        SELECT id FROM ai_agents
        WHERE id = ${agentId} AND department = ${department}
        LIMIT 1
      `;
      if (!matchingAgents.length) {
        return res.status(400).json({ error: "The selected agent does not belong to this department." });
      }
    }

    const created = await access.sql`
      INSERT INTO ai_tasks (title, description, department, assigned_agent_id, priority, created_by)
      VALUES (${title}, ${description}, ${department}, ${agentId}, ${priority}, ${access.user.id})
      RETURNING id, title, description, department, assigned_agent_id, priority, status, created_at
    `;

    const task = created[0];
    await access.sql`
      INSERT INTO ai_task_events (task_id, agent_id, event_type, message, details)
      VALUES (
        ${task.id}::uuid,
        ${agentId},
        'task_created',
        'Task created by the Super Admin.',
        jsonb_build_object('priority', ${priority}::text, 'department', ${department}::text)
      )
    `;
    await access.sql`
      INSERT INTO audit_events (actor_id, entity_type, entity_id, action, details)
      VALUES (
        ${access.user.id}::uuid,
        'ai_task',
        ${task.id}::uuid,
        'created',
        jsonb_build_object('title', ${title}::text, 'department', ${department}::text, 'assigned_agent_id', ${agentId}::text)
      )
    `;

    return res.status(201).json({ task });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("AI workforce request failed:", error.message);
    return res.status(500).json({ error: "Could not load or update the AI workforce." });
  }
}
