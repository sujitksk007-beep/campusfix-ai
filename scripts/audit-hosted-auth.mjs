// Read-only hosted inspection. Never applies SQL or changes migration history.
import { createClient } from '@supabase/supabase-js';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !service || !anon) throw new Error('Required Supabase environment variables are missing.');
const options = { db: { retry: false }, auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(12000) }) } };
const db = createClient(url, service, options);
const publicDb = createClient(url, anon, options);
const ref = new URL(url).hostname.split('.')[0];
const linked = (await readFile('supabase/.temp/project-ref', 'utf8')).trim();
if (ref !== linked) throw new Error('Configured and linked projects differ. Inspection stopped.');
const result = { at: new Date().toISOString(), hostedReadOnly: true, projectRef: ref,
  linkedProjectMatches: true, provider: process.env.NEXT_PUBLIC_AUTH_PROVIDER || 'supabase',
  migrationHistory: 'Unavailable without CLI management authentication', checks: [], counts: {} };
const snapshot = { at: result.at, projectRef: ref, tables: {}, identities: [],
  warning: 'Nontransactional application export only. No Auth password hashes, sessions, or storage bytes. Keep private.' };
const existing = ['profiles', 'hostels', 'staff_invites', 'staff_hostels', 'complaints',
  'complaint_updates', 'notifications', 'call_jobs', 'complaint_assignments', 'complaint_attachments'];
const newer = ['student_admissions', 'college_credentials', 'account_audit', 'institution_settings',
  'storage_policy', 'evidence_cleanup', 'auth_attempts', 'hostel_rooms', 'hostel_floors', 'student_identity_verifications'];
for (const table of [...existing, ...newer]) {
  const probe = await db.from(table).select('*').limit(0);
  result.checks.push({ table, available: !probe.error, status: probe.status, code: probe.error?.code || null });
  if (probe.error) {
    if (newer.includes(table) && probe.error.code === 'PGRST205') continue;
    throw new Error('Export failed for ' + table + ' (provider code ' + (probe.error.code || 'unknown') + ').');
  }
  const rows = [];
  // Stable primary-key ordering prevents pagination changing between requests.
  const order = ({ staff_invites: 'email', staff_hostels: 'profile_id', student_admissions: 'email',
    college_credentials: 'identifier', auth_attempts: 'key', student_identity_verifications: 'user_id' })[table] || 'id';
  for (let offset = 0; ; offset += 500) {
    let query = db.from(table).select('*').order(order);
    if (table === 'staff_hostels') query = query.order('hostel_id');
    const response = await query.range(offset, offset + 499);
    if (response.error) throw new Error('Export failed for ' + table + '.');
    rows.push(...response.data);
    if (response.data.length < 500) break;
  }
  snapshot.tables[table] = rows;
  result.counts[table] = rows.length;
}
for (let page = 1; ; page++) {
  const response = await db.auth.admin.listUsers({ page, perPage: 500 });
  if (response.error) throw new Error('Auth identity inventory failed.');
  snapshot.identities.push(...response.data.users.map(u => ({ id: u.id, email: u.email, email_confirmed_at: u.email_confirmed_at })));
  if (response.data.users.length < 500) break;
}
result.authIdentityCount = snapshot.identities.length;
result.profileRoles = Object.fromEntries(['student', 'staff', 'admin'].map(role => [role,
  snapshot.tables.profiles.filter(p => p.role === role).length]));
result.identityCompatibility = {
  studentsWithNitpEmail: snapshot.tables.profiles.filter(p => p.role === 'student' && p.email?.split('@')[1] === 'nitp.ac.in').length,
  studentsRequiringCollegeEmailVerification: snapshot.tables.profiles.filter(p => p.role === 'student' && p.email?.split('@')[1] !== 'nitp.ac.in').length,
  clerkLinkedProfiles: snapshot.tables.profiles.filter(p => p.clerk_user_id).length,
  collegeAliasProfiles: snapshot.tables.profiles.filter(p => p.email?.endsWith('@login.campusfix.invalid')).length,
  profilesWithoutMatchingSupabaseIdentity: snapshot.tables.profiles.filter(p => !snapshot.identities.some(u => u.id === p.id && u.email === p.email)).length,
};
const guard = await db.rpc('college_session_valid', { p_user: null, p_session: null });
// GET executes in a read-only transaction: even if the volatile limiter exists,
// this probe cannot create or increment a rate-limit record.
const limiter = await db.rpc('college_auth_attempt', { p_key: 'schema-readiness-probe' }, { get: true });
result.loginRateLimiter = { code: limiter.error?.code || null, status: limiter.status,
  missing: limiter.error?.code === 'PGRST202' };
result.sessionGuard = { available: !guard.error, code: guard.error?.code || null };
const profileColumns = await db.from('profiles').select('id,session_invalid_before,session_revocation_pending').limit(0);
result.sessionColumns = { available: !profileColumns.error, code: profileColumns.error?.code || null };
const ledger = await db.schema('supabase_migrations').from('schema_migrations').select('version,name');
result.restLedgerAccess = { available: !ledger.error, code: ledger.error?.code || null };
// Anonymous reads are harmless and should disclose zero profile/complaint records.
result.anonymousIsolation = [];
for (const table of ['profiles', 'complaints', 'staff_invites']) {
  const response = await publicDb.from(table).select('*').limit(1);
  result.anonymousIsolation.push({ table, recordsExposed: response.data?.length || 0, status: response.status, code: response.error?.code || null });
}
const invalid = await publicDb.auth.signInWithPassword({ email: 'hosted-audit-nonexistent@login.campusfix.invalid', password: 'Invalid-test-' + crypto.randomUUID() });
result.invalidPasswordRejected = { passed: !!invalid.error && invalid.error.status === 400 && invalid.error.code === 'invalid_credentials',
  status: invalid.error?.status || null, code: invalid.error?.code || null };
result.localMigrations = [];
for (const file of (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql')).sort()) {
  const sql = await readFile('supabase/migrations/' + file, 'utf8');
  result.localMigrations.push({ file, sha256: createHash('sha256').update(sql).digest('hex') });
}
const directory = '../.safety/hosted-auth-' + Date.now();
await mkdir(directory, { recursive: true });
await writeFile(directory + '/records.json', JSON.stringify(snapshot), { flag: 'wx', mode: 0o600 });
result.snapshotDirectory = directory;
result.snapshotWarning = snapshot.warning;
await mkdir('test-results', { recursive: true });
await writeFile('test-results/hosted-auth-audit.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

