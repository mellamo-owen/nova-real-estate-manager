-- Nova AI Workforce foundation.
-- Apply only after reviewing this migration and testing it on a Neon branch.
-- All agent actions are records; no autonomous production mutations are granted here.

CREATE TABLE IF NOT EXISTS ai_agents (
  id text PRIMARY KEY,
  name text NOT NULL,
  department text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'configured', 'active', 'paused', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL,
  department text NOT NULL,
  assigned_agent_id text REFERENCES ai_agents(id),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'critical')),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'in_progress', 'blocked', 'awaiting_approval', 'completed', 'cancelled')),
  created_by uuid REFERENCES app_users(id),
  due_at timestamptz,
  result_summary text,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS ai_task_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES ai_tasks(id) ON DELETE CASCADE,
  agent_id text REFERENCES ai_agents(id),
  event_type text NOT NULL,
  message text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid REFERENCES ai_tasks(id) ON DELETE SET NULL,
  requested_by_agent_id text REFERENCES ai_agents(id),
  action_type text NOT NULL
    CHECK (action_type IN ('send_email', 'publish_social_post', 'merge_code', 'deploy_production', 'change_billing', 'change_access', 'other')),
  title text NOT NULL,
  rationale text NOT NULL,
  proposed_changes jsonb NOT NULL DEFAULT '{}'::jsonb,
  risk_level text NOT NULL DEFAULT 'medium'
    CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'cancelled')),
  reviewed_by uuid REFERENCES app_users(id),
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL,
  severity text NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'investigating', 'awaiting_ceo_decision', 'in_progress', 'monitoring', 'resolved', 'closed')),
  source text NOT NULL DEFAULT 'agent',
  affected_area text,
  detected_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  recommendation jsonb NOT NULL DEFAULT '{}'::jsonb,
  related_task_id uuid REFERENCES ai_tasks(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chairperson_id uuid NOT NULL REFERENCES app_users(id),
  title text NOT NULL DEFAULT 'Nova Boardroom Meeting',
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'live', 'paused', 'ended', 'failed')),
  started_at timestamptz,
  ended_at timestamptz,
  transcript jsonb NOT NULL DEFAULT '[]'::jsonb,
  minutes jsonb NOT NULL DEFAULT '{}'::jsonb,
  decisions jsonb NOT NULL DEFAULT '[]'::jsonb,
  action_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_meeting_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES ai_meetings(id) ON DELETE CASCADE,
  speaker_type text NOT NULL CHECK (speaker_type IN ('chairperson', 'agent', 'system')),
  agent_id text REFERENCES ai_agents(id),
  event_type text NOT NULL,
  content text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_daily_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_date date NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'collecting'
    CHECK (status IN ('collecting', 'ready', 'partially_ready', 'failed')),
  report_content jsonb NOT NULL DEFAULT '{}'::jsonb,
  missing_sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  generated_at timestamptz,
  dashboard_delivered_at timestamptz,
  email_delivered_at timestamptz,
  delivery_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name text NOT NULL,
  business_type text NOT NULL DEFAULT 'property_business',
  county text,
  town text,
  public_phone text,
  public_email text,
  website_url text,
  source_name text NOT NULL,
  source_url text NOT NULL,
  publicly_listed boolean NOT NULL DEFAULT false,
  research_notes text,
  lead_score integer CHECK (lead_score BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'researching', 'qualified', 'ready_for_review', 'approved_for_outreach', 'contacted', 'responded', 'trial', 'converted', 'not_interested', 'do_not_contact')),
  opt_out_at timestamptz,
  last_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_name, source_url)
);

CREATE TABLE IF NOT EXISTS ai_outreach_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES ai_leads(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'phone_script', 'other')),
  subject text,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'sent', 'rejected', 'cancelled')),
  approval_id uuid REFERENCES ai_approvals(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_social_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL,
  content_type text NOT NULL DEFAULT 'post',
  title text NOT NULL,
  body text NOT NULL,
  media_reference text,
  scheduled_for timestamptz,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'scheduled', 'published', 'rejected', 'failed')),
  approval_id uuid REFERENCES ai_approvals(id) ON DELETE SET NULL,
  published_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id text NOT NULL REFERENCES ai_agents(id),
  task_id uuid REFERENCES ai_tasks(id) ON DELETE SET NULL,
  run_type text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  started_at timestamptz,
  completed_at timestamptz,
  input_summary text,
  output_summary text,
  error_summary text,
  usage jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_tasks_status_created_idx ON ai_tasks(status, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_tasks_agent_status_idx ON ai_tasks(assigned_agent_id, status);
CREATE INDEX IF NOT EXISTS ai_task_events_task_created_idx ON ai_task_events(task_id, created_at);
CREATE INDEX IF NOT EXISTS ai_approvals_status_created_idx ON ai_approvals(status, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_incidents_status_severity_idx ON ai_incidents(status, severity, detected_at DESC);
CREATE INDEX IF NOT EXISTS ai_meetings_chair_created_idx ON ai_meetings(chairperson_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_meeting_events_meeting_created_idx ON ai_meeting_events(meeting_id, created_at);
CREATE INDEX IF NOT EXISTS ai_leads_status_county_idx ON ai_leads(status, county);
CREATE INDEX IF NOT EXISTS ai_leads_name_idx ON ai_leads USING gin (to_tsvector('simple', business_name));
CREATE INDEX IF NOT EXISTS ai_outreach_drafts_lead_idx ON ai_outreach_drafts(lead_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_social_content_status_schedule_idx ON ai_social_content(status, scheduled_for);
CREATE INDEX IF NOT EXISTS ai_agent_runs_agent_created_idx ON ai_agent_runs(agent_id, created_at DESC);

INSERT INTO ai_agents (id, name, department, title, description, permissions)
VALUES
('chief-operations', 'Chief Operations Manager', 'executive', 'Chief Operations Manager', 'Coordinates departments, consolidates reports and manages cross-team work.', '["read_business_metrics","create_internal_tasks","read_agent_reports"]'::jsonb),
('analytics', 'Analytics & Intelligence', 'executive', 'Analytics Analyst', 'Reports verified traffic, registrations, enquiries and conversion metrics.', '["read_aggregated_metrics"]'::jsonb),
('finance', 'Finance & Revenue', 'executive', 'Finance Analyst', 'Tracks subscription records, verified revenue and infrastructure spending evidence.', '["read_financial_summaries"]'::jsonb),
('property-research', 'Property Lead Research', 'sales', 'Property Lead Researcher', 'Finds publicly advertised property businesses and business contact channels.', '["public_web_research","create_lead_drafts"]'::jsonb),
('sales-outreach', 'Sales & Outreach', 'sales', 'Sales Development Agent', 'Qualifies leads and prepares personalised outreach drafts for approval.', '["read_approved_leads","create_outreach_drafts"]'::jsonb),
('customer-success', 'Customer Success', 'customer_success', 'Customer Success Agent', 'Prepares product onboarding, demonstrations and follow-up material.', '["read_customer_onboarding_status","create_support_drafts"]'::jsonb),
('customer-relations', 'Customer Relations', 'customer_success', 'Customer Relations Agent', 'Summarises support requests and flags unanswered customer issues.', '["read_support_summaries"]'::jsonb),
('content-manager', 'Content Manager', 'marketing', 'Content Strategist', 'Creates feature education, articles, newsletters and campaign scripts.', '["create_content_drafts"]'::jsonb),
('media-manager', 'Media & Social Media', 'marketing', 'Social Media Manager', 'Plans social content and reports performance from connected accounts.', '["read_social_analytics","create_social_drafts"]'::jsonb),
('seo-competitor', 'SEO & Competitor Intelligence', 'marketing', 'SEO Analyst', 'Researches search visibility, competitors and content opportunities.', '["public_web_research","read_search_analytics"]'::jsonb),
('product-innovation', 'Product Innovation', 'product', 'Product Manager', 'Turns customer feedback and usage patterns into prioritised product proposals.', '["read_product_feedback","create_feature_proposals"]'::jsonb),
('frontend-engineer', 'Frontend Engineer', 'engineering', 'Frontend Developer', 'Investigates and implements approved frontend tasks on isolated branches.', '["read_repository","write_feature_branch"]'::jsonb),
('backend-engineer', 'Backend & API Engineer', 'engineering', 'Backend Developer', 'Investigates and implements approved API and business-logic tasks on isolated branches.', '["read_repository","write_feature_branch"]'::jsonb),
('database-engineer', 'Database & Integration Engineer', 'engineering', 'Database Developer', 'Reviews schema, migrations, query performance and integrations.', '["read_repository","propose_migrations"]'::jsonb),
('devops', 'DevOps & Infrastructure Manager', 'engineering', 'DevOps Engineer', 'Monitors deployments, infrastructure health, usage, limits and upgrade options.', '["read_deployment_health","read_infrastructure_metrics","prepare_deployment"]'::jsonb),
('qa-engineer', 'QA & Testing Engineer', 'engineering', 'QA Engineer', 'Independently tests fixes and prepares release-readiness evidence.', '["read_repository","run_tests","report_test_results"]'::jsonb),
('security-reviewer', 'Technical & Security Reviewer', 'engineering', 'Security Engineer', 'Reviews proposed changes for security and access-control risks.', '["read_repository","review_security_changes"]'::jsonb)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  department = EXCLUDED.department,
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  permissions = EXCLUDED.permissions,
  updated_at = now();
