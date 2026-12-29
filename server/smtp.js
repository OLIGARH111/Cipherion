// Minimal SMTP client for a regular mailbox (Yandex, Mail.ru, or a host on the same domain).
// Uses only Node sockets: implicit TLS on 465, otherwise STARTTLS. Credentials never go to logs.
import net from 'node:net';
import tls from 'node:tls';

const CRLF='\r\n';
function fail(message,status=502){throw Object.assign(new Error(message),{status});}
function mailbox(value){
  const text=String(value||'').trim();
  const angled=text.match(/<([^>]+)>/);
  const email=(angled?angled[1]:text).trim();
  if(!email.includes('@')||/[\r\n]/.test(email))fail('Адрес отправителя настроен некорректно',503);
  return email;
}
function encodeHeader(value){
  const text=String(value||'');
  return /[^\x20-\x7e]/.test(text)?'=?UTF-8?B?'+Buffer.from(text).toString('base64')+'?=':text;
}
function dotStuff(text){return String(text).replace(/\r?\n/g,CRLF).replace(/^\./gm,'..');}

function readReply(socket){
  return new Promise((resolve,reject)=>{
    let buffer='';
    const onData=chunk=>{
      buffer+=chunk.toString('utf8');
      const lines=buffer.split(/\r?\n/).filter(Boolean);
      if(!lines.length)return;
      const last=lines[lines.length-1];
      if(/^\d{3} /.test(last)){
        cleanup();
        resolve({code:Number(last.slice(0,3)),text:lines.join('\n')});
      }
    };
    const onError=error=>{cleanup();reject(error);};
    const onClose=()=>{cleanup();reject(Object.assign(new Error('SMTP connection closed'),{status:502}));};
    const cleanup=()=>{socket.off('data',onData);socket.off('error',onError);socket.off('close',onClose);};
    socket.on('data',onData);
    socket.on('error',onError);
    socket.on('close',onClose);
  });
}

async function expect(socket,command,codes){
  if(command!=null)socket.write(command+CRLF);
  const reply=await readReply(socket);
  if(!codes.includes(reply.code))fail('Не удалось отправить письмо. Попробуйте позже.');
  return reply;
}

function connectPlain(host,port){
  return new Promise((resolve,reject)=>{
    const socket=net.connect({host,port});
    socket.setTimeout(15000,()=>{socket.destroy();reject(Object.assign(new Error('SMTP timeout'),{status:502}));});
    socket.once('connect',()=>resolve(socket));
    socket.once('error',reject);
  });
}
function connectTls(host,port,socket){
  return new Promise((resolve,reject)=>{
    const secure=tls.connect({host,port,servername:host,socket,rejectUnauthorized:true});
    secure.setTimeout(15000,()=>{secure.destroy();reject(Object.assign(new Error('SMTP timeout'),{status:502}));});
    secure.once('secureConnect',()=>resolve(secure));
    secure.once('error',reject);
  });
}

export function smtpReady(env=process.env){
  return !!(env.SMTP_HOST&&env.SMTP_USER&&env.SMTP_PASS&&env.EMAIL_FROM);
}

export async function sendSmtp({env=process.env,email,subject,text}){
  if(!smtpReady(env))fail('Отправка email ещё не настроена',503);
  const host=String(env.SMTP_HOST).trim();
  const port=Number(env.SMTP_PORT|| (env.SMTP_SECURE==='0'?587:465));
  if(!host||!Number.isInteger(port)||port<1||port>65535)fail('Отправка email настроена некорректно',503);
  const implicit=env.SMTP_SECURE==='1'||(env.SMTP_SECURE!=='0'&&port===465);
  const from=mailbox(env.EMAIL_FROM);
  const to=mailbox(email);
  let socket=implicit?await connectTls(host,port):await connectPlain(host,port);
  try{
    await expect(socket,null,[220]);
    let hello=await expect(socket,'EHLO cipherion', [250]);
    const localTest=env.NODE_ENV==='test'&&(host==='127.0.0.1'||host==='localhost');
    if(!implicit&&!localTest){
      if(!/STARTTLS/i.test(hello.text))fail('Не удалось отправить письмо. Попробуйте позже.');
      await expect(socket,'STARTTLS',[220]);
      socket=await connectTls(host,port,socket);
      hello=await expect(socket,'EHLO cipherion',[250]);
    }
    await expect(socket,'AUTH LOGIN',[334]);
    await expect(socket,Buffer.from(String(env.SMTP_USER)).toString('base64'),[334]);
    await expect(socket,Buffer.from(String(env.SMTP_PASS)).toString('base64'),[235]);
    await expect(socket,'MAIL FROM:<'+from+'>',[250]);
    await expect(socket,'RCPT TO:<'+to+'>',[250,251]);
    await expect(socket,'DATA',[354]);
    const payload=[
      'From: '+encodeHeader(env.EMAIL_FROM),
      'To: '+to,
      'Subject: '+encodeHeader(subject),
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      dotStuff(text),
      '.'
    ].join(CRLF);
    await expect(socket,payload,[250]);
    socket.write('QUIT'+CRLF);
  }finally{
    socket.end();
    socket.destroy();
  }
}
