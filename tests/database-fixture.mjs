import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
export async function setupDatabase(directory, includeFloorMigration = false) {
  const db=new PGlite(directory);
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create table auth.identities(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id),provider text,identity_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('sub',current_setting('request.jwt.claim.sub',true),'iss',current_setting('request.jwt.claim.iss',true)) $$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
    grant usage on schema public,auth,storage to anon,authenticated,service_role;
    grant select on storage.objects to authenticated;
    alter table storage.objects enable row level security;
  `);
  const directoryUrl=new URL('../supabase/migrations/',import.meta.url);
  // Historical workflow fixtures omit structured locations; floor tests apply 013 explicitly
  // after restoring these legacy records to verify the upgrade without inventing locations.
  for(const file of (await readdir(directoryUrl)).filter(f=>f.endsWith('.sql')&&(includeFloorMigration||f<'202610230013')).sort()) await db.exec(await readFile(new URL(file,directoryUrl),'utf8'));
  return db;
}
