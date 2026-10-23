// Deployment-owner CLI only. Never imported by an HTTP route.
import { createClient } from '@supabase/supabase-js';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false }, db: { retry: false } });
const { data: profiles, error } = await db.from('profiles').select('id,email,role,active').eq('role', 'admin');
if (error) throw new Error('Administrator lookup failed.');
const selected = process.env.OWNER_ADMIN_ID ? profiles.find(p => p.id === process.env.OWNER_ADMIN_ID) : profiles.length === 1 ? profiles[0] : null;
if (!selected || !selected.active) throw new Error('Exactly one active existing administrator must be selected using OWNER_ADMIN_ID. No account was created.');
const { data, error: identityError } = await db.auth.admin.getUserById(selected.id);
if (identityError || data.user.email?.toLowerCase() !== selected.email || !data.user.email_confirmed_at) throw new Error('Existing administrator needs verified identity reconciliation. No changes made.');
console.log(JSON.stringify({ existingAdmin: true, active: true, matchingVerifiedSupabaseIdentity: true, rolePreserved: true }));
if (!process.argv.includes('--issue')) process.exit(0);
const probe = await db.from('profiles').select('session_invalid_before').limit(0);
if (probe.error) throw new Error('Apply hosted session migrations before issuing recovery. No link or password was created.');
const origin = new URL(process.env.APP_URL).origin;
if (!origin.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) throw new Error('Use HTTPS or loopback for recovery.');
const link = await db.auth.admin.generateLink({ type: 'recovery', email: selected.email });
if (link.error || link.data.user.id !== selected.id || !link.data.properties.hashed_token) throw new Error('Provider recovery link creation failed.');
const url = origin + '/auth/recovery#token_hash=' + encodeURIComponent(link.data.properties.hashed_token);
const directory = resolve('../.safety/owner-recovery-' + Date.now());
await mkdir(directory, { recursive: true });
await writeFile(directory + '/open-recovery.html', '<!doctype html><meta name="referrer" content="no-referrer"><title>Private Campus Fix recovery</title><h1>Owner password recovery</h1><p>Keep this file private. The link expires and can be used once.</p><a href="' + url.replaceAll('&', '&amp;') + '">Set your own password</a>', { flag: 'wx', mode: 0o600 });
console.log('Private recovery file: ' + directory + '/open-recovery.html');
console.log('No email was sent. No password or role was changed. Open the private file locally.');
