import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './load-ts.mjs';
const {parseRoomCsv}=loadTs('lib/room-csv.ts');
test('room CSV preserves leading zeroes and handles BOM, CRLF and quoted identifiers',()=>{
 assert.deepEqual(parseRoomCsv('\uFEFFroom\r\n001\r\n"A,2"\r\n'),['001','A,2']);
});
test('room CSV rejects empty, malformed, duplicate, multi-column, formula and oversized input',()=>{
 for(const value of ['room\n','floor,room\n3,301','room\n1\n1','room\n"abc','room\n1,2','room\n=1+1','room\n'+ 'a'.repeat(41),'room\n'+Array.from({length:501},(_,i)=>i).join('\n'),'x'.repeat(32001)])assert.throws(()=>parseRoomCsv(value));
});
