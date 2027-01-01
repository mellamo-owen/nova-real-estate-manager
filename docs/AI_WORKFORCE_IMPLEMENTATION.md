# Nova AI Workforce — implementation specification

## Status
Foundation work is being developed on `feature/nova-ai-workforce-foundation`. This branch is not production. The database migration is a reviewed candidate and must be tested on a Neon development branch before it is applied to production.

## Operating model
The Super Admin is the CEO and permanent Boardroom Chairperson. The Chief Operations Manager coordinates the workforce. Specialist agents may collaborate through recorded, permission-checked tasks and handoffs. Meetings are user-initiated at any time. A written executive report is mandatory every day at 20:00 Africa/Nairobi and is delivered in the Super Admin dashboard and by email once those delivery integrations are configured.

## Agent roster
- Executive: Chief Operations Manager, Analytics & Intelligence, Finance & Revenue.
- Sales and customer success: Property Lead Research, Sales & Outreach, Customer Success, Customer Relations.
- Marketing: Content Manager, Media & Social Media, SEO & Competitor Intelligence.
- Product: Product Innovation.
- Engineering: Frontend Engineer, Backend & API Engineer, Database & Integration Engineer, DevOps & Infrastructure Manager, QA & Testing Engineer, Technical & Security Reviewer.

## Authority and approval boundaries
1. Agents can research, analyse, draft, test and create internal task records within their declared permissions.
2. Public outreach is drafted first. The CEO must approve before sending.
3. Social content is drafted first. The CEO must approve before publishing.
4. Developers work on isolated feature branches. Production merges and deployments require explicit CEO approval.
5. Database migrations are proposed, reviewed and tested on a non-production Neon branch before production approval.
6. Agents cannot approve landlord accounts, change payments, change subscription plans, delete customer records, change access controls, or spend money autonomously.
7. Every proposed external or production action creates an approval record with evidence, risk, cost impact and rollback/mitigation details.
8. All agent actions, task transitions, approvals, meeting decisions and deployment references must be auditable.

## Lead discovery
The Property Lead Research Agent may identify real-estate businesses and landlords who publicly advertise rental/property-management services under a business name and publish business contact channels. Store source name and URL, research timestamp, county/town, business name and only the publicly listed business contact details. Avoid collecting private contact details. Detect duplicates, preserve source provenance and enforce do-not-contact/opt-out status. Outreach must comply with applicable privacy and marketing rules and source/platform terms; do not bulk-scrape Google Maps.

## Daily report
The report job runs daily at 20:00 Africa/Nairobi. It gathers independently timestamped sections from authorised sources, records missing sections rather than inventing data, and stores the final report with dashboard/email delivery status. Report sections: executive summary; analytics; applications/properties/enquiries; leads and outreach; customer issues; content/SEO/social; subscriptions and verified revenue; infrastructure/usage/cost; incidents and QA; security; next-day priorities.

## Boardroom
A real-time voice session with a visible Start Meeting control. The Chairperson starts and ends meetings, has the floor by default, can invite agents, interrupt, redirect and authorise agent-to-agent discussion. Agents speak using distinguishable voices and maintain meeting-scoped context. The UI shows live transcript, current speaker, invited agents, mute/interrupt controls, decisions and action items. Persist minutes, decisions, action owners and due dates. No meeting is scheduled automatically.

## Engineering workflow
Detect/receive issue -> create incident -> assign specialist developers -> DevOps infrastructure assessment -> QA/security review -> prepare recommendation with evidence, impact, cost, risk and rollback -> request CEO decision -> work on isolated branch -> automated and independent QA -> request production deployment approval -> deploy -> verify production -> report result to originating business agents and close/monitor incident.

## Infrastructure intelligence
DevOps reads Vercel deployment/runtime/analytics and Neon consumption/query/incident information through authorised integrations. It reports measured usage, trend, plan limits and estimated headroom. It recommends an upgrade only when evidence supports it, with current plan/cost and alternatives. It must not change subscriptions or billing.

## Technical architecture
- Existing application: static HTML/CSS/JS, Vercel serverless API, Neon PostgreSQL, Neon Auth and private S3-compatible object storage.
- Workforce persistence: tables in `migrations/20270101_ai_workforce_foundation.sql`.
- API: authenticated Super Admin-only endpoints under `/api/ai-workforce/*`; role checks are server-side.
- Orchestration: explicit workflow state transitions, durable task/event records and idempotent scheduled jobs. Avoid untracked autonomous loops.
- Models: route through a managed model gateway once the provider and budget are configured; no provider keys in source.
- Voice: a realtime speech model/session service with ephemeral session credentials minted server-side; never expose long-lived API keys to the browser.
- Scheduling: production scheduler invokes a secret-protected report endpoint. The report is not considered active until scheduler, dashboard delivery, email delivery and data-source integrations have been verified.
- Integrations: GitHub for branches/PRs, Vercel for deployments/metrics, Neon for DB consumption/health, email provider and social platforms via authorised OAuth connections.

## Phased delivery
1. Foundation schema, agent registry, role checks, task/incident/approval APIs and audit logging.
2. Admin dashboard workspace for agent roster, tasks, approvals, incidents and report history.
3. Daily reporting and delivery integrations.
4. Lead discovery CRM and approved outreach drafts.
5. Content, SEO and social calendar with approval-gated publishing.
6. Engineering agent workflows, GitHub PR review, QA evidence and deployment approvals.
7. DevOps monitoring and infrastructure cost/capacity advisories.
8. Voice-first Boardroom, live transcription, turn-taking, agent handoffs and meeting minutes.
9. End-to-end security and operational testing.

## Acceptance criteria
- Existing property workflows remain unchanged.
- Only `platform_admin` can access workforce management endpoints.
- All writes are validated and audited.
- No external email/social post or production deployment occurs without recorded CEO approval.
- Agent data access is least-privilege and scoped to the specific task.
- Daily report job is idempotent and records partial/failure states.
- Meeting sessions are chairperson-controlled and can be interrupted/ended by the Chairperson.
- No secrets are stored in the repository or exposed to the browser.
- All integrations show connected/disconnected/last-verified state.
