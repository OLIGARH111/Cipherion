// Audio helpers shared by the chat player, profile music and tests.
// Metadata is read on the device from ID3, MP4 and Vorbis tags; the file name is the fallback.

const AUDIO_EXT=/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba)$/i;
const AUDIO_TYPES=/^audio\/(mpeg|mp3|mp4|x-m4a|m4a|aac|ogg|opus|wav|x-wav|wave|flac|x-flac|webm)$/i;

export function isAudioType(type,name=''){
  const mime=String(type||'').split(';')[0].trim();
  if(AUDIO_TYPES.test(mime)||mime.startsWith('audio/'))return true;
  return AUDIO_EXT.test(String(name||''));
}

export function isMusicMessage(m){
  if(!m||m.deleted||m.kind==='voice'||m.kind==='round')return false;
  if(m.kind!=='file'&&m.kind!=='audio')return false;
  const type=m.file?.m||m.media?.type||'';
  const name=m.file?.n||m.media?.name||m.attachmentName||'';
  if(type==='application/x-cipherion-sealed')return isAudioType(m.file?.m,m.file?.n);
  return isAudioType(type,name);
}

export function fileTitle(name){
  const base=String(name||'').split(/[/\\]/).pop()||'';
  return base.replace(/\.[^.]+$/,'').trim()||base||'';
}

export function formatDuration(seconds){
  const n=Math.max(0,Math.round(Number(seconds)||0));
  const m=Math.floor(n/60),s=n%60;
  return m+':'+String(s).padStart(2,'0');
}

const latin1=bytes=>{let s='';for(let i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);return s;};
const utf8=bytes=>{try{return new TextDecoder('utf-8').decode(bytes);}catch{return latin1(bytes);}};
const utf16=(bytes,le)=>{
  const start=bytes.length>=2&&((bytes[0]===0xff&&bytes[1]===0xfe)||(bytes[0]===0xfe&&bytes[1]===0xff))?2:0;
  const little=bytes[0]===0xff&&bytes[1]===0xfe?true:bytes[0]===0xfe&&bytes[1]===0xff?false:le;
  let s='';
  for(let i=start;i+1<bytes.length;i+=2)s+=String.fromCharCode(little?bytes[i]|bytes[i+1]<<8:bytes[i]<<8|bytes[i+1]);
  return s;
};
function decodeText(bytes){
  if(!bytes.length)return '';
  const enc=bytes[0],data=bytes.subarray(1);
  const text=enc===1?utf16(data,true):enc===2?utf16(data,false):enc===3?utf8(data):latin1(data);
  return text.replace(/\0+$/,'').trim();
}
function synchsafe(bytes,at){return (bytes[at]&0x7f)<<21|(bytes[at+1]&0x7f)<<14|(bytes[at+2]&0x7f)<<7|(bytes[at+3]&0x7f);}
function u32(bytes,at){return (bytes[at]<<24|bytes[at+1]<<16|bytes[at+2]<<8|bytes[at+3])>>>0;}
function u24(bytes,at){return bytes[at]<<16|bytes[at+1]<<8|bytes[at+2];}

function pictureFromAPIC(bytes){
  if(bytes.length<4)return null;
  const enc=bytes[0];
  let i=1;
  while(i<bytes.length&&bytes[i])i++;
  const mime=latin1(bytes.subarray(1,i))||'image/jpeg';
  i+=2; // skip mime NUL and picture type
  if(enc===1||enc===2){while(i+1<bytes.length&&(bytes[i]||bytes[i+1]))i+=2;i+=2;}
  else{while(i<bytes.length&&bytes[i])i++;i++;}
  if(i>=bytes.length)return null;
  const data=bytes.subarray(i);
  if(data.length<24||data.length>2_000_000)return null;
  return {mime:/^image\/(jpeg|png|webp|gif)$/i.test(mime)?mime:'image/jpeg',data};
}

function parseID3(bytes){
  if(bytes.length<10||latin1(bytes.subarray(0,3))!=='ID3')return null;
  const ver=bytes[3],size=Math.min(bytes.length-10,synchsafe(bytes,6));
  const end=10+size;let at=10;const out={};
  const idLen=ver===2?3:4,sizeLen=ver===2?3:4,head=idLen+sizeLen+(ver===2?0:2);
  while(at+head<=end){
    const id=latin1(bytes.subarray(at,at+idLen));
    if(!id.trim()||id.charCodeAt(0)===0)break;
    const frameSize=ver===4?synchsafe(bytes,at+idLen):ver===3?u32(bytes,at+idLen):u24(bytes,at+idLen);
    at+=head;
    if(frameSize<=0||at+frameSize>end)break;
    const frame=bytes.subarray(at,at+frameSize);at+=frameSize;
    if(id==='TIT2'||id==='TT2')out.title=decodeText(frame);
    else if(id==='TPE1'||id==='TP1')out.artist=decodeText(frame);
    else if(id==='TALB'||id==='TAL')out.album=decodeText(frame);
    else if((id==='APIC'||id==='PIC')&&!out.cover)out.cover=pictureFromAPIC(ver===2?rebuildPIC(frame):frame);
  }
  return out;
}
function rebuildPIC(bytes){
  // ID3v2.2 PIC: encoding, 3-char format, type, description, data.
  if(bytes.length<6)return bytes;
  const format=latin1(bytes.subarray(1,4)).toLowerCase();
  const mime=format==='png'?'image/png':format==='jpg'||format==='jpeg'?'image/jpeg':'image/'+format;
  const rest=bytes.subarray(4);
  const mimeBytes=new TextEncoder().encode(mime);
  const out=new Uint8Array(1+mimeBytes.length+1+rest.length);
  out[0]=bytes[0];out.set(mimeBytes,1);out[1+mimeBytes.length]=0;out.set(rest,2+mimeBytes.length);
  return out;
}

function findBox(bytes,start,end,type){
  let at=start;
  while(at+8<=end){
    let size=u32(bytes,at);const name=latin1(bytes.subarray(at+4,at+8));
    if(size===1&&at+16<=end){size=Number((BigInt(u32(bytes,at+8))<<32n)+BigInt(u32(bytes,at+12)));}
    if(size<8)break;
    const next=Math.min(end,at+size);
    if(name===type)return {start:at,end:next,body:at+8};
    at=next;
  }
  return null;
}
function walkBoxes(bytes,start,end,visit){
  let at=start;
  while(at+8<=end){
    let size=u32(bytes,at);const name=latin1(bytes.subarray(at+4,at+8));
    let header=8;
    if(size===1&&at+16<=end){size=Number((BigInt(u32(bytes,at+8))<<32n)+BigInt(u32(bytes,at+12)));header=16;}
    if(size<8)break;
    const next=Math.min(end,at+size);
    visit(name,at+header,next);
    at=next;
  }
}
function mp4Text(bytes,start,end){
  const data=findBox(bytes,start,end,'data');
  if(!data||data.body+8>data.end)return '';
  return utf8(bytes.subarray(data.body+8,data.end)).replace(/\0+$/,'').trim();
}
function mp4Cover(bytes,start,end){
  const data=findBox(bytes,start,end,'data');
  if(!data||data.body+8>data.end)return null;
  const kind=u32(bytes,data.body)&0xff;
  const payload=bytes.subarray(data.body+8,data.end);
  if(payload.length<24||payload.length>2_000_000)return null;
  return {mime:kind===14?'image/png':'image/jpeg',data:payload};
}
function parseMP4(bytes){
  if(bytes.length<12||latin1(bytes.subarray(4,8))!=='ftyp')return null;
  const moov=findBox(bytes,0,bytes.length,'moov');if(!moov)return {};
  const out={};
  const readIlst=(start,end)=>{
    walkBoxes(bytes,start,end,(name,body,boxEnd)=>{
      if(name==='©nam'||name==='\xa9nam')out.title=mp4Text(bytes,body,boxEnd);
      else if(name==='©ART'||name==='\xa9ART'||name==='aART')out.artist=mp4Text(bytes,body,boxEnd);
      else if(name==='©alb'||name==='\xa9alb')out.album=mp4Text(bytes,body,boxEnd);
      else if(name==='covr'&&!out.cover)out.cover=mp4Cover(bytes,body,boxEnd);
    });
  };
  walkBoxes(bytes,moov.body,moov.end,(name,body,end)=>{
    if(name==='udta'){
      const meta=findBox(bytes,body,end,'meta');
      if(meta){const ilst=findBox(bytes,meta.body+4,meta.end,'ilst')||findBox(bytes,meta.body,meta.end,'ilst');if(ilst)readIlst(ilst.body,ilst.end);}
      const ilst=findBox(bytes,body,end,'ilst');if(ilst)readIlst(ilst.body,ilst.end);
    }
    if(name==='meta'){const ilst=findBox(bytes,body+4,end,'ilst')||findBox(bytes,body,end,'ilst');if(ilst)readIlst(ilst.body,ilst.end);}
  });
  return out;
}

function parseVorbisComment(bytes,start){
  const view=bytes;
  let at=start;
  const read32=()=>{const n=view[at]|view[at+1]<<8|view[at+2]<<16|view[at+3]<<24;at+=4;return n>>>0;};
  if(at+4>view.length)return {};
  const vendor=read32();at+=vendor;
  if(at+4>view.length)return {};
  const count=Math.min(read32(),200);const out={};
  for(let i=0;i<count&&at+4<=view.length;i++){
    const len=read32();if(at+len>view.length)break;
    const line=utf8(view.subarray(at,at+len));at+=len;
    const eq=line.indexOf('=');if(eq<1)continue;
    const key=line.slice(0,eq).toUpperCase(),value=line.slice(eq+1).trim();
    if(key==='TITLE'&&!out.title)out.title=value;
    else if((key==='ARTIST'||key==='ALBUMARTIST')&&!out.artist)out.artist=value;
    else if(key==='ALBUM'&&!out.album)out.album=value;
    else if(key==='METADATA_BLOCK_PICTURE'&&!out.cover)out.cover=flacPicture(value);
  }
  return out;
}
function flacPicture(b64){
  try{
    const raw=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    if(raw.length<32)return null;
    const mimeLen=u32(raw,4);const mime=latin1(raw.subarray(8,8+mimeLen))||'image/jpeg';
    let at=8+mimeLen;const desc=u32(raw,at);at+=4+desc+16;
    const size=u32(raw,at);at+=4;
    const data=raw.subarray(at,at+size);
    if(data.length<24||data.length>2_000_000)return null;
    return {mime:/^image\/(jpeg|png|webp|gif)$/i.test(mime)?mime:'image/jpeg',data};
  }catch{return null;}
}
function parseOGG(bytes){
  if(bytes.length<4||latin1(bytes.subarray(0,4))!=='OggS')return null;
  const limit=Math.min(bytes.length,256*1024);
  for(let i=0;i<limit-8;i++){
    if(bytes[i]===3&&latin1(bytes.subarray(i+1,i+7))==='vorbis')return parseVorbisComment(bytes,i+7);
    if(latin1(bytes.subarray(i,i+8))==='OpusTags')return parseVorbisComment(bytes,i+8);
  }
  return {};
}
function parseFLAC(bytes){
  if(bytes.length<8||latin1(bytes.subarray(0,4))!=='fLaC')return null;
  let at=4;const out={};
  while(at+4<=bytes.length){
    const last=bytes[at]&0x80,type=bytes[at]&0x7f,size=u24(bytes,at+1);at+=4;
    if(at+size>bytes.length)break;
    if(type===4)Object.assign(out,parseVorbisComment(bytes,at));
    if(type===6&&!out.cover){
      const block=bytes.subarray(at,at+size);
      if(block.length>32){
        const mimeLen=u32(block,4),mime=latin1(block.subarray(8,8+mimeLen));
        let p=8+mimeLen;const desc=u32(block,p);p+=4+desc+16;const psz=u32(block,p);p+=4;
        const data=block.subarray(p,p+psz);
        if(data.length>=24)out.cover={mime:/^image\/(jpeg|png|webp)$/i.test(mime)?mime:'image/jpeg',data};
      }
    }
    at+=size;if(last)break;
  }
  return out;
}

export function parseAudioMeta(buffer,filename=''){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer||[]);
  const tags=parseID3(bytes)||parseMP4(bytes)||parseOGG(bytes)||parseFLAC(bytes)||{};
  const title=String(tags.title||'').trim()||fileTitle(filename);
  const artist=String(tags.artist||'').trim();
  const album=String(tags.album||'').trim();
  return {title,artist,album,cover:tags.cover||null};
}

export function coverBlob(cover){
  if(!cover?.data)return null;
  return new Blob([cover.data],{type:cover.mime||'image/jpeg'});
}
