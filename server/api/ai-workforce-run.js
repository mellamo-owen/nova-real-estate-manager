import { requireUser, sendAuthError } from "../../lib/auth.js";

const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const GEMINI_MODEL = process.env.GEMINI_WORKFORCE_MODEL || process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const DEPARTMENTS = new Set(["executive", "sales", "customer_success", "marketing", "product", "engineering"]);
const APPROVAL_TERMS = /\b(send|publish|post|deploy to production|merge to main|charge|refund|change billing|change access|delete customer|approve landlord|transfer money)\b/i;

function extractText(payload) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) return payload.output_text.trim();
  const chunks = [];
  for (const item of payload.output || []) {
    for (const part of item.content || []) {
      if (part.type === "output_text" && part.text) chunks.push(part.text);
    }
  }
  return chunks.join("\n").trim();
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  let dbAccess = null;
  let activeTaskId = null;
  let activeRunId = null;
  let activeAgentId = null;

  try {
    if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Database is not configured." });
    const access = await requireUser(req, ["platform_admin"]);
    dbAccess = access;
    if (!process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: "No AI provider is configured. Add GEMINI_API_KEY or OPENAI_API_KEY to the Production environment." });
    }

    const taskId = String(req.body?.taskId || "");
    activeTaskId = taskId;
    if (!/^[0-9a-f-]{36}$/i.test(taskId)) return res.status(400).json({ error: "A valid task ID is required." });

    const tasks = await access.sql`
      SELECT id, title, description, department, assigned_agent_id, priority, status
      FROM ai_tasks WHERE id = ${taskId}::uuid LIMIT 1
    `;
    if (!tasks.length) return res.status(404).json({ error: "Task not found." });
    const task = tasks[0];
    if (!DEPARTMENTS.has(task.department)) return res.status(409).json({ error: "Task department is not supported." });
    if (task.status !== "queued") return res.status(409).json({ error: "Only queued tasks can be started." });

    let agents;
    if (task.assigned_agent_id) {
      agents = await access.sql`
        SELECT id, name, title, department, description, permissions, status
        FROM ai_agents
        WHERE id = ${task.assigned_agent_id} AND department = ${task.department}
          AND status IN ('configured', 'active')
        LIMIT 1
      `;
    } else {
      agents = await access.sql`
        SELECT id, name, title, department, description, permissions, status
        FROM ai_agents
        WHERE department = ${task.department} AND status IN ('configured', 'active')
        ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, name
        LIMIT 1
      `;
    }
    if (!agents.length) {
      return res.status(409).json({ error: "No configured or active specialist is available in this department. Activate a department agent before running this task." });
    }
    const agent = agents[0];
    activeAgentId = agent.id;
    if (agent.department !== task.department) return res.status(403).json({ error: "Department boundary violation. This agent cannot execute this task." });

    const taskText = task.title + " " + task.description;
    const researchRequested = Array.isArray(agent.permissions)
      && agent.permissions.includes("public_web_research")
      && /research|lead|landlord|property|competitor|market|listing|rental/i.test(taskText);
    let researchContext = "";
    if (researchRequested) {
      if (!process.env.TINYFISH_API_KEY) {
        return res.status(503).json({ error: "Live research is not connected yet. Add TINYFISH_API_KEY to the Vercel Production and Preview environments, then redeploy." });
      }
      const query = ("Egerton University Njoro Nakuru Kenya " + taskText + " property management landlords real estate public business listings").slice(0, 1800);
      const searchUrl = new URL("https://api.search.tinyfish.ai/");
      searchUrl.searchParams.set("query", query);
      searchUrl.searchParams.set("location", "KE");
      searchUrl.searchParams.set("language", "en");
      searchUrl.searchParams.set("purpose", "Find publicly advertised real estate and property-management businesses or market information strictly within Njoro near Egerton University. Return source URLs and distinguish local evidence from wider Nakuru results.");
      const searchResponse = await fetch(searchUrl, {
        headers: { "X-API-Key": process.env.TINYFISH_API_KEY, "Accept": "application/json" },
        signal: AbortSignal.timeout(12000)
      });
      const searchPayload = await searchResponse.json().catch(() => ({}));
      if (!searchResponse.ok) {
        throw new Error("TinyFish live research failed (" + searchResponse.status + "). Check TINYFISH_API_KEY and its access.");
      }
      const researchSources = (Array.isArray(searchPayload.results) ? searchPayload.results : [])
        .filter(item => item && typeof item.url === "string" && /^https?:\/\//i.test(item.url))
        .slice(0, 8)
        .map(item => ({
          title: String(item.title || "").slice(0, 300),
          source: String(item.site_name || "").slice(0, 200),
          url: item.url,
          snippet: String(item.snippet || "").slice(0, 1000),
          published_at: item.date || null,
          collected_at: new Date().toISOString()
        }));
      researchContext = researchSources.length
        ? "LIVE TINYFISH WEB SEARCH RESULTS (not independently verified; inspect source URLs before treating a business as a qualified lead):\n" + JSON.stringify(researchSources)
        : "TinyFish search returned no usable source results. Do not invent leads; report that no matching public sources were found.";
    }

    const claimed = await access.sql`
      UPDATE ai_tasks SET status = 'in_progress', assigned_agent_id = ${agent.id}, updated_at = now()
      WHERE id = ${task.id}::uuid AND status = 'queued'
      RETURNING id
    `;
    if (!claimed.length) return res.status(409).json({ error: "Another worker has already claimed this task." });

    const runRows = await access.sql`
      INSERT INTO ai_agent_runs (agent_id, task_id, run_type, status, started_at, input_summary)
      VALUES (${agent.id}, ${task.id}::uuid, 'task_execution', 'running', now(), ${task.title})
      RETURNING id
    `;
    const runId = runRows[0].id;
    activeRunId = runId;
    await access.sql`
      INSERT INTO ai_task_events (task_id, agent_id, event_type, message, details)
      VALUES (${task.id}::uuid, ${agent.id}, 'task_started',
        ${agent.name + " started work in the " + task.department + " department."},
        jsonb_build_object('run_id', ${runId}::text, 'department', ${task.department}::text))
    `;

    const approvalRequired = APPROVAL_TERMS.test(task.title + " " + task.description);
    const approvalActionType = /send email/i.test(task.title + " " + task.description) ? "send_email"
      : /publish|social post/i.test(task.title + " " + task.description) ? "publish_social_post"
      : /deploy to production/i.test(task.title + " " + task.description) ? "deploy_production"
      : /merge to main/i.test(task.title + " " + task.description) ? "merge_code"
      : /billing|charge|refund/i.test(task.title + " " + task.description) ? "change_billing"
      : /access/i.test(task.title + " " + task.description) ? "change_access" : "other";
    const instructions = [
      "You are " + agent.name + ", " + agent.title + " in Nova Real Estate Manager.",
      "Your authorised department is: " + agent.department + ".",
      "You may only perform work within this department. Do not take work for, impersonate, or claim authority over another department.",
      "Nova starts from scratch in Egerton University and Njoro, Nakuru County, Kenya. Njoro is the exclusive initial market; do not expand to other towns or regions unless the Chairperson explicitly approves. Do not invent landlords, properties, customers, leads, prices, market figures, contacts, sources or completed work. Treat all baseline metrics as zero or unknown until verified evidence is supplied.",
      "For research tasks, use live TinyFish search results supplied in the task context when available. Include each source name, exact URL and collection date. Treat snippets as unverified leads until the source page confirms the information. Distinguish Njoro results from businesses elsewhere in Nakuru County. Never claim a Google Maps listing was checked unless a Google Maps URL or listing is present in the supplied results. Never invent contact details, ownership, availability or property counts.",
      "Complete the internal analytical or drafting task using only the information supplied. Do not claim to have accessed external systems, sent messages, published content, deployed code, changed accounts, moved money, or modified customer records.",
      "If the request involves an external or consequential action, prepare a recommendation or draft only and clearly state that the Chairperson must approve it before execution.",
      "Be factual, structured, concise, and explicit about assumptions, missing information, risks, and next steps.",
      "Return a useful deliverable rather than a description of what you would do."
    ].join("\n");

    let output = "", usage = {}, modelUsed = "";
    if (process.env.OPENAI_API_KEY) {
      modelUsed = OPENAI_MODEL;
      const openAiResponse = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: OPENAI_MODEL, instructions, input: "TASK TITLE: " + task.title + "\\nDEPARTMENT: " + task.department + "\\nPRIORITY: " + task.priority + "\\nINSTRUCTIONS:\\n" + task.description + (researchContext ? "\\n\\n" + researchContext : ""), max_output_tokens: 1800 }),
        signal: AbortSignal.timeout(45000)
      });
      const payload = await openAiResponse.json().catch(() => ({}));
      if (!openAiResponse.ok) throw new Error(payload.error?.message || "OpenAI request failed.");
      output = extractText(payload); usage = payload.usage || {};
    } else {
      modelUsed = GEMINI_MODEL;
      const geminiResponse = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(GEMINI_MODEL) + ":generateContent?key=" + encodeURIComponent(process.env.GEMINI_API_KEY), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: instructions }] }, contents: [{ role: "user", parts: [{ text: "TASK TITLE: " + task.title + "\\nDEPARTMENT: " + task.department + "\\nPRIORITY: " + task.priority + "\\nINSTRUCTIONS:\\n" + task.description + (researchContext ? "\\n\\n" + researchContext : "") }] }], generationConfig: { temperature: 0.4, maxOutputTokens: 1800 } }),
        signal: AbortSignal.timeout(45000)
      });
      const payload = await geminiResponse.json().catch(() => ({}));
      if (!geminiResponse.ok) throw new Error(payload.error?.message || "Gemini request failed.");
      output = (payload.candidates?.[0]?.content?.parts || []).map(part => part.text || "").join("\\n").trim();
      usage = payload.usageMetadata || {};
    }
    if (!output) throw new Error("The AI model returned an empty result.");

    const finalStatus = approvalRequired ? "awaiting_approval" : "completed";
    await access.sql`
      UPDATE ai_tasks SET status = ${finalStatus}, result_summary = ${output},
        updated_at = now(), completed_at = CASE WHEN ${finalStatus} = 'completed' THEN now() ELSE NULL END
      WHERE id = ${task.id}::uuid
    `;
    await access.sql`
      UPDATE ai_agent_runs SET status = 'succeeded', completed_at = now(),
        output_summary = ${output.slice(0, 12000)},
        usage = ${JSON.stringify(usage)}::jsonb
      WHERE id = ${runId}::uuid
    `;
    await access.sql`
      INSERT INTO ai_task_events (task_id, agent_id, event_type, message, details)
      VALUES (${task.id}::uuid, ${agent.id}, ${approvalRequired ? "awaiting_approval" : "task_completed"},
        ${approvalRequired ? "Work prepared; Chairperson approval is required before the requested external action." : "Specialist completed the task."},
        jsonb_build_object('run_id', ${runId}::text, 'model', ${modelUsed}::text))
    `;
    if (approvalRequired) {
      await access.sql`
        INSERT INTO ai_approvals
          (task_id, requested_by_agent_id, action_type, title, rationale, proposed_changes, risk_level, status)
        VALUES
          (${task.id}::uuid, ${agent.id}, ${approvalActionType}, ${task.title},
           ${"The department specialist prepared this draft. Review it before any external or consequential action."},
           ${JSON.stringify({ draft: output, task_description: task.description })}::jsonb,
           'high', 'pending')
      `;
    }
    return res.status(200).json({ taskId: task.id, runId, status: finalStatus, agent: agent.name, result: output });
  } catch (error) {
    if (sendAuthError(res, error)) return;
    console.error("AI workforce execution failed:", error.message);
    if (dbAccess && activeTaskId) {
      const failure = String(error.message || "The task could not be executed.").slice(0, 1200);
      try {
        await dbAccess.sql`
          UPDATE ai_tasks SET status = 'failed',
            result_summary = ${"Execution failed: " + failure},
            updated_at = now(), completed_at = now()
          WHERE id = ${activeTaskId}::uuid AND status = 'in_progress'
        `;
        if (activeRunId) {
          await dbAccess.sql`
            UPDATE ai_agent_runs SET status = 'failed', completed_at = now(),
              error_summary = ${failure}
            WHERE id = ${activeRunId}::uuid
          `;
        }
        if (activeAgentId) {
          await dbAccess.sql`
            INSERT INTO ai_task_events (task_id, agent_id, event_type, message, details)
            VALUES (${activeTaskId}::uuid, ${activeAgentId}, 'task_failed',
              ${"Task execution failed: " + failure},
              jsonb_build_object('run_id', ${activeRunId || ""}::text))
          `;
        }
      } catch (recordError) {
        console.error("Could not record AI task failure:", recordError.message);
      }
    }
    return res.status(500).json({ error: error.message || "The task could not be executed." });
  }
}
