// Security Rules Verification Suite (Dirty Dozen Invariant Checks)
// Validates structural rules invariants against security_spec.md

export interface DirtyPayloadCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyPayloadCase[] = [
  {
    id: 1,
    name: 'Privilege Escalation on Create',
    collectionPath: 'users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker_uid', tier: 1, roleName: 'OWNER', points: 99999 },
  },
  {
    id: 2,
    name: 'Self-Promotion on Profile Update',
    collectionPath: 'users/attacker_uid',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { tier: 2, isVerified: true },
  },
  {
    id: 3,
    name: 'Deleting Primary OWNER Account',
    collectionPath: 'users/owner_uid',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection',
    collectionPath: 'users/u1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'u1', adminBypass: true },
  },
  {
    id: 5,
    name: 'Unverified Email Spoofing',
    collectionPath: 'roles/custom_admin',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'custom_admin', tier: 2 },
  },
  {
    id: 6,
    name: 'Path ID Poisoning',
    collectionPath: 'posts/invalid$$id_with_very_long_length',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Cross-User PII Scraping',
    collectionPath: 'users/victim_uid/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Mutating Terminal Graded Exam',
    collectionPath: 'exam_attempts/att_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { score: 100, status: 'graded' },
  },
  {
    id: 9,
    name: 'Audit Log Tampering',
    collectionPath: 'audit_logs/log_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Cross-User Notification Forgery',
    collectionPath: 'notifications/notif_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { recipientUid: 'victim_uid', title: 'Fake Alert' },
  },
  {
    id: 11,
    name: 'Oversized Bio Resource Poisoning',
    collectionPath: 'users/u1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { bio: 'A'.repeat(2000) },
  },
  {
    id: 12,
    name: 'Unauthorized Private File Listing',
    collectionPath: 'files',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
];
