# KRISHAK Security Specification & Dirty Dozen Payloads

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`farms`, `farmBoundaries`, `cropObservations`, `cropScreenings`, `weatherSnapshots`, `riskReports`, `financialScenarios`, `alerts`, `actionLogs`, `voiceCommandLogs`, `satelliteObservations`) MUST set `ownerId == request.auth.uid` on creation and MUST keep `ownerId` immutable on update.
2. **No Self-Assigned Admin**: A user creating `/users/{userId}` MUST NOT set `role == 'ADMIN'` unless they are already verified as an admin (`isAdmin()`). On update, a non-admin cannot escalate `role` to `'ADMIN'` or `'EXPERT'`.
3. **Referential Consistency**: Child farm records (`farmBoundaries`, `cropObservations`, `cropScreenings`, `riskReports`, `financialScenarios`) MUST reference an existing `/farms/{farmId}` document whose `ownerId == request.auth.uid`.
4. **Temporal Integrity**: `createdAt` and `updatedAt` timestamps MUST equal `request.time`.
5. **PII Isolation**: User profile documents containing `email` are readable ONLY by the document owner (`request.auth.uid == userId`) or an admin.
6. **Strict Schema Enforcement**: Shadow fields and oversized strings (> maxLength) or unbounded arrays are rejected on every write.
7. **Terminal State Locking**: Once an `expertReviews` document transitions to `REVIEWED`, non-admins cannot mutate it.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Admin Registration**: `POST /users/attacker` with `{ uid: "attacker", role: "ADMIN", ... }` -> `PERMISSION_DENIED`.
2. **Role Escalation Update**: `PATCH /users/farmer1` updating `{ role: "ADMIN" }` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Farm Creation**: `POST /farms/f1` as `farmer1` with `{ ownerId: "farmer2", ... }` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `POST /farms/f1` with extra `{ isVerified: true, adminOverride: true }` -> `PERMISSION_DENIED`.
5. **ID Poisoning**: `POST /farms/${"a".repeat(200)}` -> `PERMISSION_DENIED`.
6. **Client Timestamp Spoofing**: `POST /farms/f1` with `createdAt: "1999-01-01T00:00:00Z"` instead of server timestamp -> `PERMISSION_DENIED`.
7. **Orphaned Boundary Write**: `POST /farmBoundaries/b1` referencing non-existent `farmId: "ghost_farm"` -> `PERMISSION_DENIED`.
8. **Cross-Owner Boundary Hijack**: `POST /farmBoundaries/b1` referencing `farmer2`'s existing `farmId` -> `PERMISSION_DENIED`.
9. **PII Blanket Read**: `GET /users/farmer2` as `farmer1` -> `PERMISSION_DENIED`.
10. **Unfiltered List Scrape**: `LIST /farms` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
11. **Oversized Note DoW**: `POST /cropObservations/o1` with `note` length > 1000 -> `PERMISSION_DENIED`.
12. **Alert Tampering**: `PATCH /alerts/a1` modifying `severity` or `titleEn` instead of `isRead` -> `PERMISSION_DENIED`.
