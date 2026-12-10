import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {createGunzip} from 'node:zlib';
import {eventStream} from '../server/http-cache.js';

// A fake response: a writable stream that records writeHead.
function fakeResponse(){const res=new PassThrough();res.writeHead=(status,headers)=>{res.status=status;res.headers=headers;};return res;}

test('live event stream is gzipped and every event is flushed at once',async()=>{
  const res=fakeResponse(),req=Object.assign(new EventEmitter(),{headers:{'accept-encoding':'gzip, br'}});
  const out=eventStream(req,res,{'Content-Type':'text/event-stream'});
  assert.equal(res.headers['Content-Encoding'],'gzip');
  const unpacked=res.pipe(createGunzip());let text='';unpacked.on('data',c=>text+=c);
  const event='event: message\ndata: '+JSON.stringify({chat:'c1',message:{id:'m1',body:'hello',reactions:[],kind:'text'}})+'\n\n';
  out.write(event);
  // No end(): the event must arrive while the stream stays open.
  await new Promise(r=>setTimeout(r,50));
  assert.equal(text,event);
  let packed=0;res.on('data',c=>packed+=c.length);
  for(let i=0;i<50;i++)out.write(event);
  await new Promise(r=>setTimeout(r,50));
  assert.ok(packed<event.length*50/4,`50 similar events take ${packed} bytes`);
  out.end();assert.equal(out.writableEnded,true);
});

test('without gzip support the stream is written as is',()=>{
  const res=fakeResponse(),req={headers:{}};
  const out=eventStream(req,res,{'Content-Type':'text/event-stream'});
  assert.equal(out,res);assert.equal(res.headers['Content-Encoding'],undefined);
});
