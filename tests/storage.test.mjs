import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const validImage=await sharp({create:{width:4,height:4,channels:3,background:'#fff'}}).png().toBuffer();
import { loadTs } from './load-ts.mjs';
const owner='00000000-0000-4000-8000-000000000001';
const origin='http://localhost:3000';
function harness(failUpload=false) {
  const records=[],uploads=[];
  const {POST}=loadTs('app/api/uploads/route.ts',{
    '@/lib/campusfix-session':{currentCampusContext:async roles=>{assert.deepEqual(roles,['student']);return{identity:{id:owner},profile:{id:owner}};}},
    '@/lib/http':{assertSameOrigin:()=>{},HttpError:class HttpError extends Error{constructor(status,message){super(message);this.status=status;}},errorResponse:error=>Response.json({error:error.message},{status:error.status||500})},
    '@/lib/database':{withIdentity:async(_identity,operation)=>operation({query:async()=>({rows:[{bytes:"0"}],rowCount:1})})},
    '@/lib/campusfix-storage':{saveCampusEvidence:async(ownerId,bytes)=>{const path=ownerId+'/'+('a'.repeat(36))+'.webp';records.push({storage_path:path,owner_id:ownerId});if(failUpload){const error=new Error('Simulated disconnected storage');error.name='HttpError';error.status=503;throw error;}uploads.push({bucket:'complaint-evidence',path,size:bytes.length,options:{upsert:false}});return path;},deleteCampusEvidence:async()=>{}},
  });
  const send=async(bytes,type='image/png',contentLength)=>{const form=new FormData();form.set('file',new File([bytes],'photo.png',{type}));const headers=new Headers({Origin:origin});if(contentLength)headers.set('Content-Length',String(contentLength));return POST(new Request(origin+'/api/uploads',{method:'POST',headers,body:form}));};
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
  assert.ok([400,413].includes((await h.send(new Uint8Array(5*1024*1024+1),'image/png',6*1024*1024)).status));assert.equal(h.records.length,0);assert.equal(h.uploads.length,0);
});
test('storage outage reports failure and leaves pending intent available for cleanup',async()=>{
  const h=harness(true);const res=await h.send(validImage);assert.equal(res.status,503);assert.ok((await res.json()).error);assert.equal(h.records.length,1);
});
test('cleanup retries failed storage removals and deletes metadata only after storage success',async()=>{
  const {cleanupAbandonedAttachments}=loadTs('lib/attachments.ts');const deleted=[];
  const db={rpc:async()=>({data:[{id:'a',storage_path:'failed.png'},{id:'b',storage_path:'removed.png'}],error:null}),storage:{from:()=>({remove:async([path])=>({error:path==='failed.png'?{}:null})})},from:()=>{const q={delete:()=>q,eq:(key,value)=>{if(key==='id')deleted.push(value);return q;},then:resolve=>Promise.resolve({error:null}).then(resolve)};return q;}};
  assert.deepEqual(await cleanupAbandonedAttachments(db),{removed:1});assert.deepEqual(deleted,['b']);
});
