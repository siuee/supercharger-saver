import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHandler} from '../lib/handler.js';
import {randomUUID} from 'node:crypto';

test('protected writers fail closed and report invalid input without echoing it',async()=>{
 const prior=process.env.CRON_SECRET;
 try{
  process.env.CRON_SECRET=randomUUID();
  for(const route of ['ingest','scout']){
   for(const [authorized,data,status] of [[false,'{}',401],[true,'invalid',400],[true,'x'.repeat(262145),413]]){
    const req=Object.assign(Readable.from([Buffer.from(data)]),{method:'POST',url:'/api/'+route,
      headers:authorized?{authorization:'Bearer '+process.env.CRON_SECRET}:{}});
    const res={setHeader(){},end(body){this.body=body;}};
    await createHandler(route)(req,res);
    assert.equal(res.statusCode,status);
    assert.ok(!res.body.includes(process.env.CRON_SECRET));
   }
  }
 }finally{if(prior===undefined)delete process.env.CRON_SECRET;else process.env.CRON_SECRET=prior;}
});
