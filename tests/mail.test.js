import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {createMailer} from '../server/mail.js';
import {smtpReady} from '../server/smtp.js';
test('Resend adapter sends a transactional code with idempotency and hides provider errors',async()=>{
 const calls=[],env={EMAIL_PROVIDER:'resend',RESEND_API_KEY:'private-test-key',EMAIL_FROM:'Cipherion <auth@example.test>'};
 const mail=createMailer({env,request:async(url,options)=>{calls.push({url,...options});return {ok:true,json:async()=>({id:'delivery'})};}});
 assert.equal(mail.ready(),true);await mail.send({email:'recipient@example.test',code:'004201',purpose:'register',challengeId:'challenge'});
 assert.equal(calls[0].url,'https://api.resend.com/emails');assert.equal(calls[0].headers['Idempotency-Key'],'cipherion-email/challenge');const body=JSON.parse(calls[0].body);assert.deepEqual(body.to,['recipient@example.test']);assert.match(body.text,/004201/);assert.match(body.text,/10 минут/);
 const failing=createMailer({env,request:async()=>{throw Error('private-test-key sensitive provider detail');}});await assert.rejects(failing.send({email:'a@b.test',code:'123456',challengeId:'c'}),e=>e.status===502&&!e.message.includes('private-test-key'));
 assert.equal(createMailer({env:{EMAIL_PROVIDER:'resend'}}).ready(),false);
});
test('webhook rejects plaintext transport and preserves existing delivery contract',async()=>{
 const insecure=createMailer({env:{EMAIL_VERIFICATION_URL:'http://example.test'}});await assert.rejects(insecure.send({}),{status:503});
 let sent;const mail=createMailer({env:{EMAIL_VERIFICATION_URL:'https://mail.example.test',VERIFICATION_TOKEN:'private'},request:async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true};}});
 await mail.send({email:'a@b.test',code:'123456',purpose:'login',challengeId:'c'});assert.deepEqual(sent,{to:'a@b.test',code:'123456',kind:'email',purpose:'login',expiresIn:600});
 await mail.send({email:'a@b.test',code:'654321',purpose:'password-recovery',challengeId:'r',link:'https://cipherion.ru/#password-reset=token'});assert.equal(sent.link,'https://cipherion.ru/#password-reset=token');assert.equal(sent.purpose,'password-recovery');
});
test('SMTP delivery talks to a local mailbox server and hides credentials on failure',async()=>{
 assert.equal(smtpReady({}),false);
 assert.equal(createMailer({env:{EMAIL_PROVIDER:'smtp'}}).ready(),false);
 const received=[];
 const server=createServer(socket=>{
  let data='',authed=0,inData=false,body='';
  socket.write('220 mock ESMTP\r\n');
  socket.on('data',chunk=>{
   data+=chunk.toString('utf8');
   while(data.includes('\n')){
    const at=data.indexOf('\n'),line=data.slice(0,at).replace(/\r$/, '');data=data.slice(at+1);
    if(inData){if(line==='.'){inData=false;received.push(body);body='';socket.write('250 queued\r\n');}else body+=line+'\n';continue;}
    if(line.startsWith('EHLO'))socket.write('250 mock\r\n');
    else if(line==='AUTH LOGIN'){authed=1;socket.write('334 VXNlcm5hbWU6\r\n');}
    else if(authed===1){authed=2;socket.write('334 UGFzc3dvcmQ6\r\n');}
    else if(authed===2){authed=3;socket.write(line===Buffer.from('bad').toString('base64')?'535 no\r\n':'235 ok\r\n');}
    else if(line.startsWith('MAIL FROM:')||line.startsWith('RCPT TO:'))socket.write('250 ok\r\n');
    else if(line==='DATA'){inData=true;socket.write('354 go\r\n');}
    else if(line==='QUIT')socket.end('221 bye\r\n');
    else socket.write('250 ok\r\n');
   }
  });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port;
 const env={NODE_ENV:'test',EMAIL_PROVIDER:'smtp',SMTP_HOST:'127.0.0.1',SMTP_PORT:String(port),SMTP_SECURE:'0',SMTP_USER:'mailer',SMTP_PASS:'secret-pass',EMAIL_FROM:'Cipherion <auth@example.test>'};
 try{
  const mail=createMailer({env});
  assert.equal(mail.ready(),true);
  await mail.send({email:'user@example.test',code:'112233',purpose:'password-recovery',challengeId:'smtp',link:'https://cipherion.ru/#password-reset=abc'});
  assert.equal(received.length,1);
  assert.match(received[0],/112233/);
  assert.match(received[0],/https:\/\/cipherion.ru\/#password-reset=abc/);
  assert.doesNotMatch(received[0],/secret-pass/);
  const failing=createMailer({env:{...env,SMTP_PASS:'bad'}});
  await assert.rejects(failing.send({email:'user@example.test',code:'000000',challengeId:'x'}),e=>e.status===502&&!String(e.message).includes('bad')&&!String(e.message).includes('secret-pass'));
 }finally{await new Promise(resolve=>server.close(resolve));}
});
