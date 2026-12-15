import {createWriteStream} from 'node:fs';
import {unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {makePoster} from './video-compress.js';

// Videos uploaded before posters existed get one in the background, one video per step, newest first,
// so old chats stop downloading the start of every video just to draw a bubble. Each video is tried
// once (a failure is remembered), very large files are skipped, and once nothing is left the job stops
// querying the database for good.
export function createPosterBackfill({db,one,run,storage,data,log=()=>{},make=makePoster,maxBytes=150*1024*1024}){
  db.exec('CREATE TABLE IF NOT EXISTS media_poster_attempts(media_id TEXT PRIMARY KEY,at INTEGER NOT NULL)');
  let busy=false,finished=false;
  async function step(){
    if(busy||finished)return false;
    try{storage.writable();}catch{return false;}
    busy=true;
    const source=resolve(data,'previews','source-'+Date.now()+'-'+Math.random().toString(36).slice(2));
    try{
      const media=one(`SELECT id,user_id,size FROM media m WHERE type LIKE 'video/%'
        AND NOT EXISTS(SELECT 1 FROM media_objects o WHERE o.namespace='previews' AND o.media_id=m.id AND o.status='ready')
        AND NOT EXISTS(SELECT 1 FROM media_poster_attempts a WHERE a.media_id=m.id) ORDER BY created DESC LIMIT 1`);
      if(!media){finished=true;return false;}
      // Remembered before the work, so a crash in the middle never makes it loop on the same file.
      run('INSERT OR REPLACE INTO media_poster_attempts(media_id,at) VALUES(?,?)',media.id,Date.now());
      if(media.size>maxBytes)return true;
      await pipeline(await storage.get('media',media.id),createWriteStream(source));
      const destination=resolve(data,'previews',media.id);
      if(await make(source,destination)){await storage.persist('previews',media.id,media.user_id,destination,'image/jpeg');await storage.releaseLocal('previews',media.id);}
      return true;
    }catch(error){log('poster_backfill_failed',error);return true;}
    finally{await unlink(source).catch(()=>{});busy=false;}
  }
  return {step,get finished(){return finished;}};
}
