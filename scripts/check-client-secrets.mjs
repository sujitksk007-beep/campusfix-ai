import {readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const names=['SUPABASE_SERVICE_ROLE_KEY','CLERK_SECRET_KEY','TWILIO_AUTH_TOKEN'];
const configured=names.filter(n=>process.env[n]);
let files=0;const exposed=new Set();
async function scan(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())await scan(file);else if(/\.(js|json|map)$/.test(file)){files++;const content=await readFile(file,'utf8');for(const name of configured)if(content.includes(process.env[name]))exposed.add(name);}}}
await scan('.next/static');
const tracked=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
for(const file of tracked){const content=await readFile(file,'utf8');for(const name of configured)if(content.includes(process.env[name]))exposed.add(name);}
const report={at:new Date().toISOString(),filesScanned:files,trackedFilesScanned:tracked.length,configuredSecretNamesChecked:configured,exposedSecretNames:[...exposed],passed:exposed.size===0,emailDeliveryFlag:process.env.AUTH_EMAIL_DELIVERY_READY==='true',scope:'Exact configured server-secret values in compiled public static files and Git tracked files; not an exhaustive security audit'};
await writeFile('test-results/mobile-client-security.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(exposed.size)process.exitCode=1;
