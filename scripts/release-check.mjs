import {spawnSync} from 'node:child_process';
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
const pkg=JSON.parse(await readFile('package.json','utf8'));
const lock=JSON.parse(await readFile('package-lock.json','utf8'));
if(pkg.version!==lock.version||pkg.version!==lock.packages[''].version)throw Error('Package versions differ');
if(Number(process.versions.node.split('.')[0])<22)throw Error('Use Node 22 or newer');
await mkdir('test-results/release',{recursive:true});
const report={version:pkg.version,at:new Date().toISOString(),checks:[],liveAcceptance:'Separate; this command cannot approve deployment'};
const tests=(await readdir('tests')).filter(f=>f.endsWith('.test.mjs')).map(f=>'tests/'+f);
for(const [name,args] of [['regression',['--test','--test-concurrency=1',...tests]],['build',['node_modules/next/dist/bin/next','build']]]){
 const start=Date.now();const result=spawnSync(process.execPath,args,{encoding:'utf8',maxBuffer:20*1024*1024,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'}});
 await writeFile(`test-results/release/${name}.log`,(result.stdout||'')+(result.stderr||'')+(result.error?.message||''));
 report.checks.push({name,passed:result.status===0,exitCode:result.status,elapsedMs:Date.now()-start});
 await writeFile('test-results/release/checks.json',JSON.stringify(report,null,2));
 console.log(name+': '+(result.status===0?'PASS':'FAIL'));
 if(result.status!==0){process.exitCode=1;break;}
}
