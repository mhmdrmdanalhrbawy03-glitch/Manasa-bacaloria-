# Security Specification & Payload-First TDD (Al-Manara Platform)

## 1. Data Invariants
1. **Immutable OWNER Authority**: Only `alherbawy550@gmail.com` (with `email_verified == true`) holds Tier 1 `OWNER` status. No moderator or user can create a Tier 1 account, elevate their own `tier`, or delete/suspend the OWNER document.
2. **PII Isolation**: User email, private storage quotas, and reminder schedules live strictly inside `/users/{userId}/private/info` and are readable/writable only by that user or the OWNER.
3. **Self-Registration Integrity**: Users creating `/users/{userId}` may only set `tier: 0` (standard member) unless verified as the primary OWNER email; they cannot inject `isVerified: true` or `tier: 1..10` on signup or profile update.
4. **Action-Based Updates & Terminal State Locking**: Submissions and Exam Attempts lock once `status == 'graded'` unless overridden by authorized Teacher/Admin/OWNER.
5. **Immutable Audit Trail**: `/audit_logs/{logId}` supports `create` by authenticated moderators/OWNER with `actorUid == request.auth.uid`, and forbids `update` and `delete` even by moderators.
6. **Zero Orphan & Scoped List Queries**: Private collections (`notifications`, `exam_attempts`, `quran_progress`, `users/{uid}/private`) enforce `resource.data` ownership in `allow list` and `allow get`.

## 2. Dirty Dozen Adversarial Payloads
1. **Privilege Escalation on Create**: `{ uid: "attacker", tier: 1, roleName: "OWNER", ... }` -> `PERMISSION_DENIED`.
2. **Self-Promotion on Profile Update**: `{ tier: 2, isVerified: true }` on `/users/attacker` -> `PERMISSION_DENIED`.
3. **Deleting OWNER Account**: `DELETE /users/{ownerUid}` by Tier 2 Admin -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `{ uid: "u1", ..., adminBypass: true }` -> `PERMISSION_DENIED`.
5. **Email Spoofing**: `request.auth.token.email == 'alherbawy550@gmail.com'` with `email_verified: false` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `/posts/` with a 300-char invalid ID containing spaces/slashes -> `PERMISSION_DENIED`.
7. **PII Scraping**: Reading `/users/{victimUid}/private/info` by another signed-in user -> `PERMISSION_DENIED`.
8. **Mutating Graded Exam Attempt**: Student updating `score: 100` when `status == 'graded'` -> `PERMISSION_DENIED`.
9. **Tampering Audit Logs**: Moderator updating or deleting `/audit_logs/{logId}` -> `PERMISSION_DENIED`.
10. **Forging Notification**: User creating notification with `recipientUid != request.auth.uid` without admin privileges -> `PERMISSION_DENIED`.
11. **Oversized Payload (Denial of Wallet)**: Writing a 50KB bio into `/users/{uid}` (`> 500` chars) -> `PERMISSION_DENIED`.
12. **Blanket Private File Read**: Listing `/files` where `visibility == 'private'` and `ownerUid != request.auth.uid` -> `PERMISSION_DENIED`.
