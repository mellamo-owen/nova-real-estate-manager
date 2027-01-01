# Nova AI Workforce — security and approval model

## Trust boundaries
The workforce operates inside an existing multi-role property management application. AI agents are not application users and must never inherit broad human-user permissions. Every tool call must use a server-side service identity with a narrowly defined capability set and task-scoped data access.

## Mandatory controls
- Super Admin-only workforce administration, enforced in API handlers using the existing verified Neon Auth identity and `platform_admin` role.
- Agent identity is a registry record, not a login account.
- Separate read, draft, propose and execute capabilities.
- Default-deny tool permissions; no direct SQL execution from model-generated text.
- Parameterised queries only; validate all identifiers, enum values, lengths and payload sizes.
- Audit every agent run, tool invocation, task handoff, approval, meeting decision and deployment.
- Store provider credentials only in Vercel environment variables or an authorised secrets manager.
- Mint short-lived voice-session credentials server-side; never ship permanent credentials to the browser.
- Rate-limit model and integration calls; impose token, time and spend budgets.
- Idempotency keys for scheduled report generation, email delivery and external publishing.
- Redact secrets and unnecessary personal data from prompts, transcripts and logs.
- Retain source URLs and timestamps for public business leads; respect opt-outs and deletion/retention obligations.
- Require independent QA and security review for code changes and database migrations.

## Approval-required actions
The following must create a pending approval record and must not execute until the authenticated Super Admin approves:
- Sending any email or other outbound customer message.
- Publishing or scheduling social content.
- Merging a pull request into the production branch.
- Deploying to production or promoting a deployment.
- Changing subscription plans, billing, infrastructure size or paid services.
- Changing user permissions, approving/rejecting landlords, modifying payments or deleting customer data.

Approval must be bound to an immutable proposal payload/hash, expire after a configured period, record reviewer and decision, and be invalidated if the proposal changes.

## Emergency handling
Critical incidents generate immediate alerts and an incident record. Agents may collect diagnostics and prepare mitigation plans. They may not silently alter production or spend money. Any emergency automated containment capability must be separately designed, explicitly authorised and audited before activation.
