import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const validImage=await sharp({create:{width:4,height:4,channels:3,background:'#fff'}}).png().toBuffer();
import { loadTs } from './load-ts.mjs';
const owner='00000000-0000-4000-8000-000000000001';
const origin='http://localhost:3000';
function harness(failUpload=false) {
  const records=[],uploads=[];
  const db={rpc:async(name,args)=>{assert.equal(name,"reserve_evidence");records.push({storage_path:args.p_path,owner_id:args.p_owner});return {error:null};},from:()=>({insert:async row=>{records.push(row);return{error:null};}}),storage:{from:bucket=>({upload:async(path,bytes,options)=>{uploads.push({bucket,path,size:bytes.length,options});return{error:failUpload?{message:'Simulated disconnected storage'}:null};}})}};
  const {POST}=loadTs('app/api/uploads/route.ts',{'@/lib/auth':{requireUser:async roles=>{assert.deepEqual(roles,['student']);return{profile:{id:owner},db};}}});
  const send=async(bytes,type='image/png')=>{const form=new FormData();form.set('file',new File([bytes],'photo.png',{type}));return POST(new Request(origin+'/api/uploads',{method:'POST',headers:{Origin:origin},body:form}));};
  return{records,uploads,send};
}
test('image upload records owner metadata before persisting private storage object',async()=>{
  const h=harness();const res=await h.send(validImage);
  assert.equal(res.status,201);const {path}=await res.json();assert.ok(path.startsWith(owner+'/'));
  assert.equal(h.records[0].storage_path,path);assert.equal(h.records[0].owner_id,owner);
  assert.equal(h.uploads[0].bucket,'complaint-evidence');assert.equal(h.uploads[0].options.upsert,false);
});
test('invalid and oversized uploads are rejected before any storage write',async()=>{
  const h=harness();assert.equal((await h.send(new TextEncoder().encode('<svg onload="alert(1)"></svg>'))).status,400);
  assert.ok([400,413].includes((await h.send(new Uint8Array(5*1024*1024+1))).status));assert.equal(h.records.length,0);assert.equal(h.uploads.length,0);
});
test('storage outage reports failure and leaves pending intent available for cleanup',async()=>{
  const h=harness(true);const res=await h.send(validImage);assert.equal(res.status,503);assert.ok((await res.json()).error);assert.equal(h.records.length,1);
});
test('cleanup retries failed storage removals and deletes metadata only after storage success',async()=>{
  const {cleanupAbandonedAttachments}=loadTs('lib/attachments.ts');const deleted=[];
  const db={rpc:async()=>({data:[{id:'a',storage_path:'failed.png'},{id:'b',storage_path:'removed.png'}],error:null}),storage:{from:()=>({remove:async([path])=>({error:path==='failed.png'?{}:null})})},from:()=>{const q={delete:()=>q,eq:(key,value)=>{if(key==='id')deleted.push(value);return q;},then:resolve=>Promise.resolve({error:null}).then(resolve)};return q;}};
  assert.deepEqual(await cleanupAbandonedAttachments(db),{removed:1});assert.deepEqual(deleted,['b']);
});
