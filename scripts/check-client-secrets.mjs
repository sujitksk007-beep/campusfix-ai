import {readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const names=['SUPABASE_SERVICE_ROLE_KEY','CLERK_SECRET_KEY','TWILIO_AUTH_TOKEN'];
const configured=names.filter(n=>process.env[n]);
let files=0;const exposed=new Set();
async function scan(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())await scan(file);else if(/\.(js|json|map)$/.test(file)){files++;const content=await readFile(file,'utf8');for(const name of configured)if(content.includes(process.env[name]))exposed.add(name);}}}
await scan('.next/static');
const report={at:new Date().toISOString(),filesScanned:files,configuredSecretNamesChecked:configured,exposedSecretNames:[...exposed],passed:exposed.size===0,emailDeliveryFlag:process.env.AUTH_EMAIL_DELIVERY_READY==='true',scope:'Exact configured server-secret values in compiled public static files; not an exhaustive security audit'};
await writeFile('test-results/mobile-client-security.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(exposed.size)process.exitCode=1;
