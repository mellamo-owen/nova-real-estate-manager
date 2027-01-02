# Nova Real Estate Manager — Technical Project Documentation

**Document status:** Project handover draft  
**Product:** Nova Real Estate Manager  
**Owner / project lead:** Novanest Digital Solutions  
**Repository:** https://github.com/mellamo-owen/nova-real-estate-manager

## 1. Product summary

Nova Real Estate Manager is a web-based property-workspace and platform-administration product. It is designed to bring property-related administration, landlord-facing workflows and platform oversight into one workspace. The Super Admin area provides a central place to review platform activity and manage access.

The platform includes an AI Workforce / Boardroom experience intended to support management discussions through a group of role-based AI executives. The Chairperson can convene selected participants, speak during a meeting, and receive AI responses. The Boardroom uses turn-based AI interactions rather than an always-on AI voice stream.

## 2. Main areas visible in the platform

- **Platform overview:** summary of the platform and administrative indicators.
- **Landlord applications:** review queue for landlord applications and administrative decisions.
- **Landlord subscriptions:** subscription administration.
- **Referral offers:** referral-related administration.
- **Users & access:** user and access administration.
- **Audit trail:** administrative activity history.
- **AI Workforce:** management of AI workforce capabilities.
- **Boardroom:** meeting workspace for the Chairperson and AI executives.
- **Messages:** private conversations with eligible contacts.
- **Public listings:** public-facing property listing area.

Availability of individual actions depends on the user's role and the configured platform data.

## 3. Technology and services

The current implementation uses a web application deployed on Vercel, with Neon providing database and authentication services. The AI Boardroom integrations include:

- **Gemini API:** executive reasoning, audio transcription and text-to-speech.
- **LiveKit:** meeting-room audio infrastructure.
- **Neon:** database and authentication.
- **Vercel:** hosting, serverless API routes and environment configuration.

The repository contains browser assets and server API handlers. Key AI workforce handlers include:

- `server/api/ai-workforce-gemini-turn.js` — reasoning for an executive turn.
- `server/api/ai-workforce-transcribe.js` — server-side transcription of submitted microphone audio.
- `server/api/ai-workforce-tts.js` — generated speech output.
- `server/api/ai-workforce-meeting-save.js` — meeting transcript/minutes persistence.
- `api/[...path].js` — API routing entry point.

The browser records a microphone turn and submits it for transcription; Gemini produces the executive response and generated speech. LiveKit provides meeting-room audio capability. This is a turn-based workflow, not continuous OpenAI Realtime streaming.

## 4. Security and environment configuration

Never place API keys, database URLs, LiveKit secrets, access tokens or private user data in source control or client-side JavaScript. Store credentials as encrypted environment variables in the hosting provider.

Separate Preview and Production environments. Preview must use isolated test data; Production must use the intended live database and production credentials. Do not copy a Preview database URL into Production.

Before enabling the AI Boardroom in Production, verify that the Production environment has the required Gemini and LiveKit variables configured, that the database/auth URLs target the production Neon branch, and that the production domain is trusted by the authentication provider.

Expected AI-related environment variable names include:

- `GEMINI_API_KEY`
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

The application also uses database and Neon authentication configuration. Confirm exact required names against the current source before changing Production variables. Do not paste secret values into tickets, chat messages or documentation.

## 5. Deployment workflow

1. Develop on a feature branch.
2. Deploy to Vercel Preview.
3. Test sign-in, role access, core landlord workflows, messages and AI Boardroom.
4. Confirm Preview uses isolated test data.
5. Review environment variables for Production without exposing their values.
6. Merge the approved release branch into the configured production branch.
7. Wait for the Production deployment to become Ready.
8. Smoke-test the live URL, sign-in, critical workflows and AI endpoints.
9. Keep a rollback point and monitor errors after release.

A successful Vercel build alone does not prove that every external integration is configured correctly.

## 6. Operational checks

- Review access roles and Super Admin allowlist.
- Confirm database backups and restore procedures.
- Check authentication trusted origins.
- Verify AI provider quotas, billing and rate limits.
- Confirm LiveKit project configuration.
- Check message delivery and storage permissions.
- Review audit events and server logs.
- Test responsive layout at desktop and mobile widths.
- Keep dependency updates and security patches current.

## 7. Known release considerations

The Preview environment has been used for recent AI Workforce testing. Its Gemini and LiveKit credentials are Preview-scoped. Production readiness therefore requires a deliberate Production configuration review before promoting the release. Production data and credentials must remain separate from the Preview test branch.

## 8. Maintenance and change control

The current UI-only approval was limited to visual styling. Do not change application behavior, API contracts, authentication, database schemas, AI logic, LiveKit behavior or event handlers as part of a design-only task. Any functional change should be separately scoped, reviewed and tested in Preview before release.

## 9. Support handover checklist

- [ ] Confirm production branch and live deployment.
- [ ] Confirm production environment variables are complete.
- [ ] Confirm production database and authentication point to the intended live Neon branch.
- [ ] Confirm trusted origins include the production domain.
- [ ] Test Super Admin access.
- [ ] Test landlord application review.
- [ ] Test subscriptions and referral administration.
- [ ] Test messages.
- [ ] Test AI Workforce and Boardroom.
- [ ] Document backup and rollback process.
- [ ] Record operational owner and support contact.

---
This document describes the known project structure and workflows. Validate implementation details against the current repository and deployment configuration before operational changes.
