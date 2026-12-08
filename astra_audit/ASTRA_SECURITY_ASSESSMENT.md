# ASTRA Security & Privacy Assessment (Phases E & I)

**Assessment Date:** 2026-12-08  
**Integrated Heads:** `W/main` (`489a1e7` + Phase D/I) & `M/master` (`79d6c626` + Phase D/I)  
**Independent Reviewer:** `security-auditor` (`97973748-d799-448e-94e0-04c17eacb22e`) — Verdict: `CONDITIONAL` (all 2 Medium + 1 Low findings remediated post-review and re-verified)

---

## 1. Security Controls Verified
1. **WebSocket Authorization (`businessHandlers.js`, `eventHandlers.js`, `callHandlers.js`, `p1_01_roomConvention.test.js`):**
   - `business:notify_update` validates `businessId` & `userId`, queries `Business.findById(businessId).select('owner isActive')`, rejects inactive/missing or non-owner callers with `business:error`, and never broadcasts unauthorized updates.
   - `callHandlers.js` and `p1_01_roomConvention.test.js` pass `77/77` tests across room-join guards, call participant isolation, OTP logging, and Redis startup fail-closed behavior.
2. **REST Ownership, Concurrency & Mass-Assignment Protection (`businessService.js`, `businessController.js`):**
   - `updateBusiness`, `deleteBusiness`, and `addPromotion` return `404` for missing/inactive records and `403` for non-owners.
   - `createBusiness` prevents duplicate active listings at matching owner+name+coordinates (`409`).
   - `updateBusiness` enforces `__v` optimistic concurrency (`409`).
   - `stripProtectedFields` removes `isVerified`, `isPremium`, `rating`, `reviewCount`, `viewCount`, `checkInCount`, `isActive`, `__v`, `promotions` (plus `owner` on update) to prevent mass-assignment.
   - `getBusinessById` populates `owner` with `'name handle avatar'` only (PII `email` removed).
3. **Credential Hygiene & External Atlas Blocker (`BLK-01`):**
   - Tracked source files, `src/config/database.js`, `.env.example`, `render.yaml`, `docker-compose.yml`, `app.config.js`, and `eas.json` contain **zero** hardcoded credentials or live secrets.
   - `.env` files are gitignored in both repositories.
   - **Isolated External Blocker (`BLK-01`):** Historically exposed MongoDB Atlas credential in Git history requires password rotation in MongoDB Atlas Console and secret updates in Render/deployment environments by the Product Owner.

---

## 2. Verification Summary
- `W/src/tests/services/businessPhaseD.test.js`: **7/7 passed** (post-remediation).
- `W` P0/P1 Security & WebSocket suites (`p0_01_otpLogging`, `p0_01_redisStartup`, `callHandlers.p0`, `p1_01_roomConvention`): **4/4 suites, 77/77 tests passed**.
- `M/tests/e2e/alive-map.spec.js`: **3/3 passed** (unauthenticated redirect, authenticated `/location` v2 + privacy API, live Socket.IO JWT auth & unauthorized cancellation rejection).

