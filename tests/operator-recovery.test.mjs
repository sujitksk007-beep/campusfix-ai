import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverAdministrator} from '../scripts/admin-recovery.mjs';
function fixture(failure){const events=[];let lookup=0;return {events,db:{
 from(table){const filters=[];const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},update(data){events.push({action:'cutoff',data});return q;},async single(){lookup++;events.push({table,filters});return {data:failure===lookup?null:{id:'existing-admin'},error:failure===lookup?{}:null};},async insert(data){events.push({action:'audit',data});return {error:null};}};return q;},
 auth:{admin:{async updateUserById(id,patch){events.push({action:'password',id,patch});return {error:failure==='password'?{}:null};}}}
 }};}
test('operator recovery rejects invalid input before accessing any account',async()=>{const h=fixture();for(const login of ['','bad login'])await assert.rejects(recoverAdministrator(h.db,{login,password:'safe-test-only-password'}));assert.deepEqual(h.events,[]);});
test('operator recovery requires an existing active admin and revocation before updating a password',async()=>{
 for(const failure of [1,2]){const h=fixture(failure);await assert.rejects(recoverAdministrator(h.db,{login:'admin',password:'safe-test-only-password'}));assert.equal(h.events.some(e=>e.action==='password'),false);}
 const h=fixture();await recoverAdministrator(h.db,{login:'admin',password:'safe-test-only-password'});assert.deepEqual(h.events[0].filters.slice(1),[['role','admin'],['active',true]]);assert.ok(h.events[1].data.session_invalid_before>Date.now()/1000);assert.equal(h.events[3].id,'existing-admin');assert.equal(h.events[4].action,'audit');assert.equal(h.events.some(e=>e.data?.active||e.data?.role),false);
});
test('operator password-provider failure stays visible after revocation without reporting success',async()=>{const h=fixture('password');await assert.rejects(recoverAdministrator(h.db,{login:'admin',password:'safe-test-only-password'}),/Password update failed/);assert.ok(h.events.some(e=>e.action==='cutoff'));assert.equal(h.events.some(e=>e.action==='audit'),false);});
