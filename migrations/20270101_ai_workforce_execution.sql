-- AI Workforce execution lifecycle. Apply only to the isolated test branch first.
-- Production remains unchanged until separately approved.
ALTER TABLE ai_tasks DROP CONSTRAINT IF EXISTS ai_tasks_status_check;
ALTER TABLE ai_tasks ADD CONSTRAINT ai_tasks_status_check
  CHECK (status IN ('queued', 'in_progress', 'blocked', 'awaiting_approval', 'completed', 'failed', 'cancelled'));

CREATE INDEX IF NOT EXISTS ai_tasks_department_queue_idx
  ON ai_tasks(department, status, priority, created_at);

CREATE INDEX IF NOT EXISTS ai_task_events_created_idx
  ON ai_task_events(created_at DESC);

CREATE INDEX IF NOT EXISTS ai_agent_runs_task_created_idx
  ON ai_agent_runs(task_id, created_at DESC);

COMMENT ON COLUMN ai_tasks.status IS
  'Workflow state: queued, in_progress, blocked, awaiting_approval, completed, failed, cancelled.';
