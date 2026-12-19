// Read-only media audit for a server move. It never writes to the database and prints no file
// contents, tokens or user data: only counts, dates and (with --ids) opaque media IDs.
//
//   node --env-file=.env scripts/media-audit.js                 summary
//   node --env-file=.env scripts/media-audit.js --ids           also list the IDs of local objects
//   PROBE_ORIGIN=https://old.host PROBE_COOKIE='name=value' \
//   node --env-file=.env scripts/media-audit.js --probe         ask the old server whether each
//                                                               local object still has its bytes
// The probe sends a Range request for one byte per object and reads only the status code:
// 206/200 = bytes exist there, 404 = bytes are gone, 403 = this account may not see the file.
import Libsql from 'libsql';
import {databaseConfig} from '../server/db.js';

const config=databaseConfig();
if(!config.remote)throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (for example with --env-file=.env)');
const db=new Libsql(config.url,{authToken:config.token});
const all=(sql,...p)=>db.prepare(sql).all(...p);
const day=ms=>ms?new Date(Number(ms)).toISOString().slice(0,16).replace('T',' '):'-';
// The release that moved Docker from temporary local files to database storage.
const DATABASE_MODE_RELEASE=Date.parse('2026-11-04T10:31:43Z');
try{
  const report={};
  report.byProvider=all(`SELECT namespace,provider,status,COUNT(*) n,SUM(size) bytes,MIN(created) first,MAX(created) last
    FROM media_objects GROUP BY namespace,provider,status ORDER BY namespace,provider`).map(r=>({...r,mb:+(r.bytes/1048576).toFixed(1),first:day(r.first),last:day(r.last),bytes:undefined}));
  const local=all(`SELECT o.namespace,o.media_id,o.mime_type,o.size,o.created,
      (SELECT COUNT(*) FROM messages m WHERE m.media_id=o.media_id AND m.deleted=0) live_messages
    FROM media_objects o WHERE o.provider='local' ORDER BY o.created`);
  report.local={
    count:local.length,
    createdBeforeDatabaseRelease:local.filter(r=>r.created<DATABASE_MODE_RELEASE).length,
    createdAfterDatabaseRelease:local.filter(r=>r.created>=DATABASE_MODE_RELEASE).length,
    referencedByLiveMessages:local.filter(r=>r.live_messages>0).length,
    byType:Object.entries(local.reduce((a,r)=>(a[r.mime_type.split('/')[0]]=(a[r.mime_type.split('/')[0]]||0)+1,a),{})),
    newest:day(local.at(-1)?.created),
  };
  // Every database object must have all its chunks, otherwise it is already broken.
  const CHUNK=512*1024;
  const broken=all(`SELECT o.namespace,o.media_id,o.size,(SELECT COUNT(*) FROM media_chunks c WHERE c.namespace=o.namespace AND c.media_id=o.media_id) chunks,
      (SELECT COALESCE(SUM(LENGTH(c.data)),0) FROM media_chunks c WHERE c.namespace=o.namespace AND c.media_id=o.media_id) stored
    FROM media_objects o WHERE o.provider='db'`).filter(r=>r.chunks!==Math.ceil(r.size/CHUNK)||r.stored!==r.size);
  report.databaseObjectsIncomplete=broken.length;
  report.mediaRowsWithoutObject=all(`SELECT COUNT(*) n FROM media m WHERE NOT EXISTS(SELECT 1 FROM media_objects o WHERE o.namespace='media' AND o.media_id=m.id)`)[0].n;
  console.log(JSON.stringify(report,null,2));
  if(process.argv.includes('--ids'))for(const r of local)console.log([r.namespace,r.media_id,r.mime_type,r.size,day(r.created),r.live_messages].join('\t'));
  if(process.argv.includes('--probe')){
    const origin=process.env.PROBE_ORIGIN,cookie=process.env.PROBE_COOKIE;
    if(!/^https:\/\//.test(origin||'')||!cookie)throw new Error('Set PROBE_ORIGIN (https://...) and PROBE_COOKIE');
    const tally={};
    for(const r of local.filter(r=>r.namespace==='media')){
      const res=await fetch(`${origin}/api/media/${encodeURIComponent(r.media_id)}`,{headers:{cookie,range:'bytes=0-0'},redirect:'manual'});
      await res.body?.cancel();tally[res.status]=(tally[res.status]||0)+1;
      if(process.argv.includes('--ids'))console.log('probe',r.media_id,res.status);
    }
    console.log(JSON.stringify({probe:tally,meaning:{206:'bytes still on old server',404:'bytes lost',403:'no access for this account',401:'cookie invalid'}},null,2));
  }
}finally{db.close();}
