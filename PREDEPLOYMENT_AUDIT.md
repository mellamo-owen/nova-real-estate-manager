# Nova Real Estate Manager — Pre-deployment Stabilization Audit

**Audit date:** 2026-12-29  
**Repository:** mellamo-owen/nova-real-estate-manager  
**Base audited:** main at 42a1deaeae185bebf45f6a399690c0abecad6ace  
**Working branch:** chore/predeployment-stabilization  
**Deployment:** Not performed.

## Executive summary

A static review covered all 27 tracked files in the repository tree: frontend entry points, shared authentication/storage modules, API router, all API handlers, migration, package manifest and stylesheet. The pass focused on preserving the agreed product scope while reducing ambiguity in the unit-creation path and strengthening admin unit counting.

This is a source review, not a full end-to-end certification. No production data was modified. No deployment was triggered.

## Changes made on this branch

1. **Property unit creation (server/api/portfolio.js)**
   - Replaced the implicit generate_series output-column reference with an explicit gs(unit_index) alias.
   - Generated unit labels now reference gs.unit_index explicitly.
   - Added a requested-versus-created unit-count check before returning success.
   - The API returns the count as a number rather than relying on the database driver's numeric representation.

2. **Super Admin landlord directory (server/api/admin-landlords.js)**
   - Changed the unit aggregate to COUNT(DISTINCT u.id) so future joins cannot accidentally multiply the displayed unit count.

3. **No database mutation**
   - The live database was inspected read-only during this investigation. It contained one property and one unit at the time checked.
   - No existing records were fabricated, duplicated, deleted or rewritten.

## Findings and remaining risks

### Critical workflow verification still required

- **Caretaker invitation:** source contains token hashing, expiry, revocation and assignment acceptance. The recent client-side session/token persistence changes are present on the base commit. The complete flow still needs a real browser test using an invitation issued to a controlled test account.
- **Tenant invitation and move-out:** source paths exist, but no end-to-end browser test was run.
- **Role routing and visibility:** the HTML contains separate welcome, authentication, regular-user, caretaker, tenant and admin sections. The stylesheet has multiple visibility rules and later overrides. Test each role after sign-in to ensure only the correct surface is visible.
- **Property photos:** upload and signed-download helpers exist. Actual storage permissions, upload completion and public listing rendering need a browser test with a real test property.
- **30-unit registration:** source accepts integer unit counts from 1 through 500 and inserts generated unit rows. The explicit SQL alias and count check reduce ambiguity, but a test property with 30 units must be created in a non-production/test dataset to verify the complete browser-to-database path.

### Maintainability issues identified

- styles.css is large (approximately 255 KB / 4,454 lines) and contains layered overrides, repeated !important declarations, and appended fixes. This is the clearest accumulated-patch area. A wholesale rewrite without browser visual regression coverage would risk breaking the established role-specific screens, so it has not been blindly replaced in this pass.
- auth.js is large (approximately 106 KB / 1,886 lines) and combines multiple role and authentication flows. It needs a dedicated modularization pass with regression tests before splitting.
- package.json declares runtime dependencies but no test, lint, or build scripts. No automated regression suite is currently declared.
- The repository tree contains no test files or CI workflow files in the audited 27-file inventory.
- The API router maps 18 API handlers. All mapped handler files were present in the repository tree.

## Verification performed

- Enumerated the complete Git tree and reviewed all 27 tracked files.
- Inspected the API router, shared JWT/authentication helper, storage helper, registration and invitation paths, portfolio creation, subscriptions and admin unit-count queries.
- Confirmed the property form serializes the named unitCount field and converts it to a number before the API request.
- Confirmed server validation accepts 1–500 units.
- Confirmed the landlord portfolio response aggregates unit rows by property and the subscription endpoint calculates the monthly amount from the database unit count.
- Confirmed the Super Admin subscription endpoint aggregates unit records by landlord.
- Read-only live database count at audit time: **1 property / 1 unit**.
- Confirmed no production deployment was initiated.

## Not performed / not claimed

- No automated test suite was run because the repository has no declared test scripts or test files.
- No browser-based E2E tests were run.
- No live caretaker or tenant invitation was accepted.
- No property photo upload was exercised.
- No production database records were changed.
- No Vercel deployment or production smoke test was run.
- This report does not claim the product is production-ready.

## Recommended release gate

Before merging or deploying:
1. Create an isolated test landlord and a test property with exactly 30 units; verify the property card, landlord totals, subscription amount and Super Admin totals all show 30 and KSh 3,000/month.
2. Issue a caretaker invitation to a controlled email, accept it, and verify the assigned caretaker dashboard and property scope.
3. Test tenant invitation, tenancy creation, vacancy suppression, rent/remittance and move-out clearance.
4. Verify each role's route and ensure the welcome page is never visible behind an authenticated workspace.
5. Test property photo upload and actual uploaded image display on the vacancy listing.
6. Run mobile and desktop visual checks for readable text and centred buttons.
7. Add automated tests and CI checks before major refactors of the large frontend files.

**Release recommendation:** Hold deployment until the release-gate checks above pass.
