# Nova Real Estate Manager — End-to-End Testing Guide

Production URL: https://nova-real-estate-manager.vercel.app

## Before testing
- Use the production URL in a fresh browser session. Sign in separately for each role; the application is configured to require explicit sign-in.
- Keep the Super Admin credentials secure. Do not share passwords or invitation tokens in screenshots.
- Use test names, email addresses and phone numbers where possible.
- Record the date, role, action, expected result, actual result and screenshot for each test.
- Do not test payment flows with real transfers unless the project owner explicitly authorises it.

## Role-by-role test sequence

### 1. Super Admin
1. Sign in with the retained Super Admin account.
2. Confirm the Super Admin dashboard opens and the other role workspaces remain inaccessible.
3. Check the navigation tabs: Overview, Messages and Public listings.
4. Open Messages. Confirm approved landlord accounts appear as eligible contacts.
5. Send a message to a test landlord; confirm it appears in the conversation.
6. Open Public listings, browse properties, then use the return-to-workspace control.
7. Review landlord applications and approve a designated test landlord if the test setup requires it.

### 2. Landlord
1. Register or sign in using a landlord account approved by Super Admin.
2. Confirm the landlord dashboard opens only after approval and subscription access checks pass.
3. Test the dashboard navigation tabs and return from Public listings.
4. Open Messages and confirm the Super Admin and caretakers assigned to the landlord's properties are eligible contacts.
5. Message the Super Admin and one assigned caretaker.
6. Confirm a caretaker not assigned to the landlord's properties is not offered as a contact.
7. Test existing property, unit, rent, expense, subscription and caretaker workflows without changing unrelated records.

### 3. Caretaker
1. Sign in using an invited caretaker account.
2. Confirm only assigned properties and their records are visible.
3. Test Overview, Messages and Public listings navigation.
4. Confirm the caretaker can message tenants with an active or notice-given tenancy in an assigned property and the relevant landlord.
5. Confirm tenants outside the caretaker's assigned properties are not eligible contacts.
6. Test tenant invitation creation, invitation acceptance, rent recording, remittance submission, enquiries, service requests and move-out inspection.
7. Confirm a sent tenant invitation has a valid expiry and cannot be reused after acceptance/revocation.

### 4. Tenant
1. Accept a fresh invitation using the invited email and complete the verification/sign-in flow.
2. Confirm the tenant workspace shows the correct property, unit, rent, deposit and tenancy dates.
3. Open Messages and confirm the assigned caretaker is an eligible contact.
4. Send a message to the caretaker and confirm replies appear in the same conversation.
5. Confirm another property's caretaker is not available.
6. Open Public listings and return to the tenant workspace.
7. Test rent history and move-out request/status without marking a unit vacant before clearance is complete.

### 5. Public listings
1. Sign in as a Regular User and browse listings by estate/location.
2. Confirm occupied and vacant properties may appear in the public directory, but vacancy labels only appear for eligible units.
3. Submit an enquiry and verify it reaches the responsible caretaker.
4. Confirm sale enquiries route to the landlord and sale status remains separate from rental vacancy.

## Messaging checks
- Send a message, reload the page and confirm the conversation persists.
- Confirm unread messages are marked read when the recipient opens the conversation.
- Confirm message bodies are limited to 5,000 characters.
- Confirm a user cannot message an unrelated account by guessing its account ID.
- Test on both mobile and desktop widths.
- Messaging currently uses request/refresh-based updates, not a live WebSocket connection; refresh the conversation to check for newly received messages.

## Visual and responsive checks
- Check the glass-style cards and hover/focus motion on desktop.
- Check navigation and chat layout on a narrow mobile screen.
- Check that reduced-motion settings are respected.
- Confirm sticky navigation remains reachable while scrolling.
- Check that forms, tables and buttons remain usable and readable.

## Important business-rule regression checks
- Pending/rejected landlords cannot access the management dashboard.
- Caretakers can manage only assigned properties.
- Tenant invitations are secure, expiring, revocable and single-use.
- Rent is manually recorded; remittance is manually reviewed.
- Subscription proof is manually reviewed by Super Admin.
- Move-out requests do not automatically make units vacant.
- Existing records are not silently deleted or overwritten.

## Sign-off
Do not mark a test as passed until the expected result has been observed in the live application. Record defects with the role, page, exact steps, expected result, actual result and screenshot.
