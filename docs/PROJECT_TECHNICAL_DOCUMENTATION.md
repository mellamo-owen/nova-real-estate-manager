# Nova Real Estate Manager — Technical Project Documentation

Last reviewed: 1 January 2027

This is the maintenance code map for Nova Real Estate Manager. It explains where features live, which API endpoints support them, and what to inspect before making manual changes. Always review the current implementation before changing business rules.

## 1. Project overview

- Product: Nova Real Estate Manager
- Production: https://nova-real-estate-manager.vercel.app
- Repository: https://github.com/mellamo-owen/nova-real-estate-manager
- Branch: main
- Runtime: Node.js 20 or later; ES modules.
- Frontend: HTML, CSS and browser JavaScript.
- Backend: Vercel serverless API handlers.
- Database: Neon PostgreSQL.
- Authentication: Neon Auth; backend verifies JWTs using the Neon Auth JWKS endpoint.
- Private file storage: S3-compatible object storage for profile photos and property photos.

Roles: platform_admin (Super Admin), landlord, caretaker, tenant, regular_user.

## 2. Repository file map

| Path | Responsibility | Edit this when… |
|---|---|---|
| index.html | Page structure: public welcome, sign-in/registration, landlord, caretaker, tenant and Super Admin workspaces. | Adding/rearranging page sections, sidebars, forms, headings, IDs or static content. |
| auth.js | Browser authentication, role routing, dashboard data loading, registration forms, tenant onboarding and shared messaging UI. | Changing sign-in, registration, role routing, workspace navigation or chat behaviour. |
| app.js | Landlord workspace interactions: properties, units, portfolio, vacancy/sale listings, finance, move-outs and service requests. | Changing landlord dashboard actions, property/unit forms, finance views or modals. |
| styles.css | Main design system and responsive styles for welcome page and dashboards. | Changing layout, colours, typography, mobile breakpoints, cards, sidebars, chat or animations. |
| ui-refinements.css | Additional visual refinements layered over the main stylesheet. | Making isolated visual refinements; check stylesheet load order. |
| api/[...path].js | Vercel API router; imports handlers and maps route names. | Adding a new API endpoint. Register the handler here as well. |
| server/api/*.js | Individual backend endpoints and business-rule enforcement. | Changing database operations, permissions, validation or server responses. |
| lib/auth.js | Shared JWT verification, Neon Auth identity lookup, Nova profile lookup and role checks. | Changing backend authentication or authorization primitives. |
| lib/storage.js | S3-compatible storage client, private object keys, signed URLs, upload validation and deletion. | Changing profile/property photo storage. |
| migrations/*.sql | Versioned database schema changes. | Adding or changing database schema. Create a new migration; do not make undocumented production edits. |
| docs/ | Product, testing and technical documentation. | Updating maintenance or operating instructions. |
| package.json | Node runtime and dependencies. | Adding/updating a Node package. |

## 3. Frontend feature map

### Public welcome and authentication
- Welcome page structure and brand: index.html; #welcomeScreen, .welcome-brand, .welcome-site-name, .welcome-copy, #welcomeGetStartedButton and .welcome-footer.
- Sign-in, registration, email OTP verification, password reset, Google sign-in and invitation token handling: forms in index.html and logic in auth.js.
- Get Started opens the sign-in flow through openNovaAuth("login") in auth.js.
- Role routing after session validation: routeUser(user, token) in auth.js.
- Fresh sign-in behaviour is intentional. Review the authentication flow before changing session persistence.

### Super Admin workspace
- Markup: index.html; #adminPortal, .admin-sidebar, .admin-nav and .admin-main.
- Existing sidebar pages use data-admin-page: overview, applications, subscriptions, referrals, access and audit.
- Page switching and data loading: loadSuperAdminPortal(token, user) and its showPage(page) function in auth.js.
- Shared workspace shortcuts are installed by installNovaWorkspaceTools(portal, token, user). Messages and Public listings belong inside the existing side navigation, not in a separate topbar row.
- Main visual rules: styles.css, section titled “NOVA SUPER ADMIN — dedicated platform command centre”.

### Landlord workspace
- Structure: index.html; landlord .layout, .sidebar, .topbar and page sections.
- Client interactions/API calls: app.js.
- Main feature functions include loadPortfolio, loadLandlordFinances, loadMoveOuts, loadServiceRequests, renderServiceRequests, loadCaretakers, addProperty, managePropertySale, manageVacancyListing and addUnit.
- Shared messages and public-listings shortcut: installNovaWorkspaceTools in auth.js.

### Caretaker workspace
- Structure/sidebar: index.html; #caretakerPortal, .caretaker-sidebar and .caretaker-side-nav.
- Workspace setup and data loading: loadCaretakerPortal(token, user) in auth.js.
- Tenant invitation UI and form handling: caretaker tenant onboarding code in auth.js.
- Assignment-scoped backend data: server/api/caretaker-enquiries.js, caretaker-tenants.js and caretaker-finances.js.

### Tenant workspace
- Structure: index.html; #tenantPortal, tenant sections and #tenantSignOut.
- Data loading/rendering: loadTenantPortal(token, user) in auth.js.
- Tenant dashboard snapshot: server/api/tenant-home.js.
- Move-out requests and clearance: server/api/move-outs.js.

### Regular user and public listings
- Public listings page and filters: listing section in index.html and listing helpers in app.js.
- Vacancy/listing data: server/api/vacancies.js.
- Enquiry submission/routing: server/api/enquiries.js.
- loadVacancies(token, user) in auth.js returns signed-in workspace users to public listings.

### Messaging
- Shared chat UI is created by installNovaWorkspaceTools(portal, token, user) in auth.js.
- Main elements: #novaMessagingPanel, .nova-chat-grid, .nova-chat-contacts, .nova-chat-thread, .nova-chat-messages, .nova-chat-compose and .nova-chat-input.
- GET /api/messages loads eligible contacts/conversations; POST /api/messages sends a message.
- Role relationship and conversation access checks: server/api/messages.js, especially pairFor, canMessage and handler.
- Current chat refreshes when a conversation is opened or a message is sent. It is request/refresh-based, not a WebSocket live chat.
- Dark chat surfaces and readable composer styles are near the end of styles.css.

## 4. Backend API route map

All endpoints are registered in api/[...path].js. Each route maps to a handler in server/api/.

| HTTP route | Handler | Purpose |
|---|---|---|
| /api/health | server/api/health.js | Service/database health check. |
| /api/me | server/api/me.js | Current authenticated Nova profile. |
| /api/register | server/api/register.js | Creates/updates a role-specific Nova profile after authentication and verification. |
| /api/admin-applications | server/api/admin-applications.js | Super Admin review of landlord applications. |
| /api/admin-landlords | server/api/admin-landlords.js | Super Admin landlord administration. |
| /api/caretaker-enquiries | server/api/caretaker-enquiries.js | Caretaker's assigned property and enquiry data. |
| /api/caretaker-invitations | server/api/caretaker-invitations.js | Caretaker invitation workflow. |
| /api/caretaker-tenants | server/api/caretaker-tenants.js | Tenant invitations and caretaker tenant records. |
| /api/caretaker-finances | server/api/caretaker-finances.js | Rent records and remittance reporting for caretakers. |
| /api/landlord-finances | server/api/landlord-finances.js | Landlord rent, expenses and remittance views. |
| /api/enquiries | server/api/enquiries.js | Public rental/sale enquiry submission and routing. |
| /api/vacancies | server/api/vacancies.js | Public listing/vacancy data. |
| /api/messages | server/api/messages.js | Relationship-scoped private conversations and messages. |
| /api/move-outs | server/api/move-outs.js | Tenant move-out requests and clearance workflow. |
| /api/service-requests | server/api/service-requests.js | Maintenance/service requests and updates. |
| /api/subscriptions | server/api/subscriptions.js | Landlord subscription status and payment review. |
| /api/tenant-home | server/api/tenant-home.js | Tenant dashboard snapshot. |
| /api/portfolio | server/api/portfolio.js | Landlord property/portfolio data. |
| /api/profile-photo | server/api/profile-photo.js | Private profile-photo upload/download. |
| /api/referral-offers | server/api/referral-offers.js | Referral offer management and public offer data. |

Adding an endpoint: create the handler in server/api/, import it in api/[...path].js, add the route to the handlers object, then test unauthenticated and authorized requests. An unregistered handler is not reachable through this router.

## 5. Authentication, permissions and safety

- lib/auth.js exposes requireIdentity, requireUser, optionalUser and sendAuthError.
- requireIdentity verifies the Bearer token against the Neon Auth JWKS issuer, checks that the auth identity exists and that email is verified.
- requireUser loads the matching app_users profile, checks active status, and can restrict allowed roles.
- Every protected endpoint must authorize on the server. Hiding a browser button is not an access-control check.
- server/api/messages.js checks the current role relationship before exposing a conversation.
- Invitation tokens must remain single-use, expiring and revocable. Never log or expose raw invitation tokens.
- Passwords are managed by Neon Auth, not stored in app_users.
- Backend configuration uses DATABASE_URL and NEON_AUTH_BASE_URL.

## 6. Database and file storage

- Application profiles live in app_users; auth_subject links a Nova profile to its Neon Auth identity.
- Authentication identities and sessions live in the neon_auth schema.
- Business records cover properties, units, caretaker assignments, tenancies, invitations, rent/charge/payment records, expenses, remittances, enquiries, service requests, move-outs, subscriptions, conversations/messages, referrals and audit records.
- Inspect columns, indexes, constraints and references before changing a table. Add a dated SQL migration under migrations/ and test it on a non-production Neon branch first.
- Private photo objects use the S3-compatible bucket configured by NOVA_PROFILE_PHOTO_BUCKET. The storage module validates key ownership and issues short-lived signed URLs.
- Storage configuration reads AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL_S3, AWS_REGION and NOVA_PROFILE_PHOTO_BUCKET; NOVA_PROFILE_PHOTO_ALLOWED_ORIGINS is optional.
- Keep profile and property image objects private. Do not make the bucket public to simplify display.

## 7. Product rules to preserve

1. Public registration offers Landlord or Regular User. Landlords remain locked pending Super Admin approval.
2. Caretakers are limited to assigned properties.
3. Tenants see only their own tenancy information and relevant contacts.
4. Public listings can show properties whether occupied or vacant; vacancy status is separate and must be accurate.
5. A unit is not available just because a tenant requested move-out. Eligibility depends on tenancy and clearance status.
6. Sale status is separate from rental vacancy.
7. Rent is manually recorded and remittance is manually reviewed. Do not implement automatic money movement without an explicit product decision.
8. Subscription payment proof is manually reviewed by Super Admin; enforce entitlements on the server.
9. Messages are allowed only between roles with a current valid relationship.
10. Preserve existing records when usage limits are reached; do not silently delete or overwrite operational data.

## 8. Safe manual change workflow

1. Pull the latest main branch and confirm the production version before editing.
2. Find the feature in this document, then inspect the full relevant function and API handler.
3. For UI-only changes, edit index.html and/or styles.css; avoid changing API logic.
4. For behaviour changes, update the frontend and corresponding server handler. Enforce permissions and validation server-side.
5. For schema changes, create a new migration and test on a separate Neon branch.
6. Syntax-check changed JavaScript, test desktop and mobile widths, and exercise allowed and denied role paths.
7. Deploy to preview first where possible. Check Vercel build logs and test the deployed route.
8. Promote/deploy to production only after the preview passes.
9. Update this document and the end-to-end testing guide when a feature or route changes.

## 9. Related documents

- Role-based manual test plan: docs/END_TO_END_TESTING_GUIDE.md
- Product/client explanation: docs/CLIENT_PROJECT_OVERVIEW.md
- Repository: https://github.com/mellamo-owen/nova-real-estate-manager

## 10. Navigation implementation rule

Workspace shortcuts belong inside the existing role sidebar navigation. Reuse the established sidebar button styles. Do not add a separate topbar tab group or duplicate an existing Overview item.
