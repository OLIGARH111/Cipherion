// Profile music: tracks a user pins to their profile, like Telegram profile music.
// Playback files stay in the media store; this table only records who may show them.

const AUDIO_NAME=/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba)$/i;
export const MUSIC_LIMIT=30;

export function isAudioMedia(media){
  if(!media)return false;
  const type=String(media.type||'').split(';')[0];
  if(type.startsWith('audio/'))return true;
  if(type==='application/octet-stream'||!type)return AUDIO_NAME.test(media.name||'');
  return AUDIO_NAME.test(media.name||'');
}

export function createMusic({db,one,all,run,fail,now,id,rate,privacy,family,emit}){
  db.exec(`CREATE TABLE IF NOT EXISTS profile_music(
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    media_id TEXT NOT NULL,
    cover_id TEXT,
    title TEXT NOT NULL DEFAULT '',
    artist TEXT NOT NULL DEFAULT '',
    duration REAL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0,
    created INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS profile_music_owner ON profile_music(user_id,position);
  CREATE INDEX IF NOT EXISTS profile_music_media ON profile_music(media_id);
  CREATE INDEX IF NOT EXISTS profile_music_cover ON profile_music(cover_id);`);

  const clip=(value,max)=>String(value??'').trim().slice(0,max);
  const canSeeMedia=(userId,mediaId)=>!!(
    one('SELECT id FROM media WHERE id=? AND user_id=?',mediaId,userId)
    || one("SELECT m.id FROM messages m JOIN members p ON p.chat_id=m.chat_id WHERE m.media_id=? AND m.deleted=0 AND p.user_id=? AND p.role!='banned'",mediaId,userId)
  );
  function mediaVisible(mediaId,viewer){
    const rows=all('SELECT user_id FROM profile_music WHERE media_id=? OR cover_id=?',mediaId,mediaId);
    for(const row of rows){
      if(row.user_id===viewer)return true;
      try{family.contact(viewer,row.user_id);}catch{continue;}
      if(privacy.permits(row.user_id,viewer,'music'))return true;
    }
    return false;
  }
  function project(row){
    const media=one('SELECT id,name,type,size FROM media WHERE id=?',row.media_id);
    return {id:row.id,media:row.media_id,cover:row.cover_id||'',title:row.title||media?.name||'',artist:row.artist||'',duration:Number(row.duration)||0,name:media?.name||'',type:media?.type||'',size:media?.size||0,position:row.position};
  }
  function list(owner,viewer){
    if(owner!==viewer){
      family.contact(viewer,owner);
      if(!privacy.permits(owner,viewer,'music'))return [];
    }
    return all('SELECT * FROM profile_music WHERE user_id=? ORDER BY position,created',owner).map(project);
  }
  function owned(userId,trackId){
    const row=one('SELECT * FROM profile_music WHERE id=? AND user_id=?',trackId,userId);
    if(!row)fail(404,'Трек не найден');
    return row;
  }
  function touch(userId){
    emit?.(userId,'settings',{});
    for(const peer of all("SELECT DISTINCT b.user_id FROM members a JOIN members b ON b.chat_id=a.chat_id WHERE a.user_id=? AND a.role!='banned' AND b.role!='banned'",userId))
      emit?.(peer.user_id,'profile-updated',{user:userId});
  }

  async function route({path,req,b,user,json,url}){
    if(path==='/api/profile/music'&&req.method==='GET'){
      const target=url.searchParams.get('user')||user.id;
      if(!one('SELECT id FROM users WHERE id=?',target))fail(404,'Профиль не найден');
      json({tracks:list(target,user.id),own:target===user.id,limit:MUSIC_LIMIT});
      return true;
    }
    if(path==='/api/profile/music/library'&&req.method==='GET'){
      const rows=all(`SELECT media.id,media.name,media.type,media.size,MAX(messages.created) created
        FROM messages JOIN members ON members.chat_id=messages.chat_id
        JOIN media ON media.id=messages.media_id
        WHERE members.user_id=? AND members.role!='banned' AND messages.deleted=0 AND messages.kind='file'
        GROUP BY media.id ORDER BY created DESC LIMIT 80`,user.id);
      json(rows.filter(isAudioMedia).map(r=>({id:r.id,name:r.name,type:r.type,size:r.size,created:r.created})));
      return true;
    }
    if(path==='/api/profile/music'&&req.method==='POST'){
      rate('profile-music:'+user.id,40,3600000);
      const mediaId=clip(b.media,80);const media=one('SELECT * FROM media WHERE id=?',mediaId);
      if(!media||!canSeeMedia(user.id,mediaId))fail(403,'Нет доступа к файлу');
      if(media.type==='application/x-cipherion-sealed')fail(400,'Сначала сохраните расшифрованный файл');
      if(!isAudioMedia(media))fail(400,'В профиль можно добавить только аудио');
      if(one('SELECT id FROM profile_music WHERE user_id=? AND media_id=?',user.id,mediaId))fail(409,'Этот трек уже есть в профиле');
      const count=one('SELECT COUNT(*) n FROM profile_music WHERE user_id=?',user.id).n;
      if(count>=MUSIC_LIMIT)fail(400,'В профиле может быть до 30 треков');
      let cover=clip(b.cover,80);
      if(cover){
        const image=one("SELECT id FROM media WHERE id=? AND user_id=? AND type IN ('image/png','image/jpeg','image/webp','image/gif')",cover,user.id);
        if(!image)fail(400,'Недопустимая обложка');
      }else cover=null;
      const title=clip(b.title,120)||clip(media.name,120).replace(/\.[^.]+$/,'')||'Трек';
      const artist=clip(b.artist,120);
      const duration=Math.max(0,Math.min(24*3600,Number(b.duration)||0));
      const position=(one('SELECT MAX(position) n FROM profile_music WHERE user_id=?',user.id).n??-1)+1;
      const trackId=id();
      run('INSERT INTO profile_music(id,user_id,media_id,cover_id,title,artist,duration,position,created) VALUES(?,?,?,?,?,?,?,?,?)',trackId,user.id,mediaId,cover,title,artist,duration,position,now());
      touch(user.id);json(project(one('SELECT * FROM profile_music WHERE id=?',trackId)),201);return true;
    }
    if(path==='/api/profile/music'&&req.method==='PATCH'){
      const order=Array.isArray(b.order)?b.order.map(v=>String(v)):[];
      const current=all('SELECT id FROM profile_music WHERE user_id=? ORDER BY position,created',user.id).map(r=>r.id);
      if(order.length!==current.length||new Set(order).size!==order.length||order.some(trackId=>!current.includes(trackId)))fail(400,'Некорректный порядок треков');
      db.exec('BEGIN');try{order.forEach((trackId,i)=>run('UPDATE profile_music SET position=? WHERE id=? AND user_id=?',i,trackId,user.id));db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
      touch(user.id);json({tracks:list(user.id,user.id)});return true;
    }
    const oneTrack=/^\/api\/profile\/music\/([^/]+)$/.exec(path);
    if(oneTrack&&req.method==='PATCH'){
      const row=owned(user.id,oneTrack[1]);
      const title=b.title===undefined?row.title:clip(b.title,120)||row.title;
      const artist=b.artist===undefined?row.artist:clip(b.artist,120);
      run('UPDATE profile_music SET title=?,artist=? WHERE id=?',title,artist,row.id);
      touch(user.id);json(project(one('SELECT * FROM profile_music WHERE id=?',row.id)));return true;
    }
    if(oneTrack&&req.method==='DELETE'){
      owned(user.id,oneTrack[1]);
      run('DELETE FROM profile_music WHERE id=? AND user_id=?',oneTrack[1],user.id);
      const left=all('SELECT id FROM profile_music WHERE user_id=? ORDER BY position,created',user.id);
      left.forEach((row,i)=>run('UPDATE profile_music SET position=? WHERE id=?',i,row.id));
      touch(user.id);json({ok:true});return true;
    }
    return false;
  }
  return {route,mediaVisible,list,isAudioMedia};
}
