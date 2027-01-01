const hour=3600000, day=24*hour, pageSize=20;
const bucket=(t,size)=>Math.floor(t/size)*size;
const vip='EXISTS(SELECT 1 FROM vip_grants v WHERE v.user_id=u.id AND revoked=0 AND starts<=? AND (expires IS NULL OR expires>?))';
const countMessage=ref=>`INSERT INTO stat_messages VALUES(coalesce(${ref}.created,0)/${hour}*${hour},1)
  ON CONFLICT(slot) DO UPDATE SET n=n+1;`;

// SQLite LIKE only folds ASCII. Use literal glob classes for Cyrillic as well.
function pattern(query){
  return '*'+Array.from(query,c=>{
    if('[]*?'.includes(c))return '['+c+']';
    const a=c.toLowerCase(),b=c.toUpperCase();
    return a===b||b.length!==1||a.length!==1?c:'['+a+b+']';
  }).join('')+'*';
}

export function createStatistics({db,one,all,run,now,streams}){
  // One row per active account/day. A bit records each distinct UTC hour,
  // independent of the number of sessions or requests.
  const touch=event=>`CREATE TRIGGER IF NOT EXISTS stat_session_${event} AFTER ${event==='login'?'INSERT':'UPDATE OF active'} ON sessions
    WHEN NEW.active IS NOT NULL BEGIN
      INSERT INTO stat_activity VALUES(NEW.active/${day}*${day},NEW.user_id,1 << ((NEW.active/${hour})%24),NEW.active)
      ON CONFLICT(slot,uid) DO UPDATE SET hours=hours|excluded.hours,last=max(last,excluded.last);
    END;`;
  db.exec(`
    CREATE TABLE IF NOT EXISTS stat_state(id INTEGER PRIMARY KEY,started INTEGER,pending INTEGER);
    CREATE TABLE IF NOT EXISTS stat_coverage(metric TEXT PRIMARY KEY,started INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS stat_cypher(slot INTEGER PRIMARY KEY,n INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS stat_messages(slot INTEGER PRIMARY KEY,n INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS stat_activity(slot INTEGER,uid TEXT REFERENCES users(id) ON DELETE CASCADE,
      hours INTEGER,last INTEGER,PRIMARY KEY(slot,uid)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS stat_last ON stat_activity(uid,last);
    CREATE INDEX IF NOT EXISTS stat_registered ON users(created,id);
    ${touch('login')}${touch('visit')}
    CREATE TRIGGER IF NOT EXISTS stat_sent AFTER INSERT ON messages
      WHEN NEW.rowid>(SELECT pending FROM stat_state WHERE id=1) BEGIN ${countMessage('NEW')} END;
    CREATE TRIGGER IF NOT EXISTS stat_pending_delete BEFORE DELETE ON messages
      WHEN OLD.rowid<=(SELECT pending FROM stat_state WHERE id=1) BEGIN ${countMessage('OLD')} END;
  `);
  if(!one('SELECT id FROM stat_state WHERE id=1')){
    db.exec('BEGIN IMMEDIATE');
    try{
      run('INSERT INTO stat_state SELECT 1,?,coalesce(max(rowid),0) FROM messages',now());
      // A session snapshot proves last seen, but cannot reconstruct a time series.
      run(`INSERT INTO stat_activity SELECT active/${day}*${day},user_id,0,max(active)
           FROM sessions WHERE active IS NOT NULL GROUP BY user_id,active/${day}`);
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  // ai_usage pools several assistants and features. Only count identified requests
  // from this point forward, even on databases that already have stat_state.
  run("INSERT OR IGNORE INTO stat_coverage VALUES('cypher',?)",now());
  const cypherStarted=one("SELECT started FROM stat_coverage WHERE metric='cypher'").started;
  function countCypher(){
    run('INSERT INTO stat_cypher VALUES(?,1) ON CONFLICT(slot) DO UPDATE SET n=n+1',bucket(now(),hour));
  }
  const history=new Map();
  // Backfill newest first in small resumable transactions. Never read message bodies.
  function backfill(){
    const {pending}=one('SELECT pending FROM stat_state WHERE id=1');
    if(!pending)return false;
    db.exec('BEGIN IMMEDIATE');
    try{
      const low=one('SELECT min(rowid) lo FROM (SELECT rowid FROM messages WHERE rowid<=? ORDER BY rowid DESC LIMIT 500)',pending).lo;
      if(low!=null)run(`INSERT INTO stat_messages SELECT coalesce(created,0)/${hour}*${hour},count(*) FROM messages
        WHERE rowid BETWEEN ? AND ? GROUP BY 1 ON CONFLICT(slot) DO UPDATE SET n=n+excluded.n`,low,pending);
      run('UPDATE stat_state SET pending=? WHERE id=1',low?low-1:0);
      db.exec('COMMIT');
      history.clear();
      summary=undefined;
      return low>1;
    }catch(error){db.exec('ROLLBACK');throw error;}
  }

  function series(period,time,started){
    const cached=history.get(period);
    if(cached&&time-cached.at<30000)return cached.points;
    const first=period==='all'?Math.min(started,one('SELECT min(created) t FROM users').t??time,
      one('SELECT min(slot) t FROM stat_messages WHERE slot>0').t??time):time;
    const step=period==='24h'?hour:day*Math.max(1,Math.ceil((time-first)/(120*day)));
    const end=bucket(time,step);
    const start=period==='all'?bucket(first,step):end-((period==='24h'?24:Number(period))-1)*step;
    const group=(table,col,value,filter='')=>new Map(all(
      `SELECT ${col}/${step}*${step} t,${value} n FROM ${table} WHERE ${col}>=? ${filter} GROUP BY 1`,start
    ).map(r=>[r.t,r.n]));
    const users=group('users','created','count(*)');
    const cypher=group('stat_cypher','slot','sum(n)');
    const sent=group('stat_messages','slot','sum(n)');
    const visits=step===hour?new Map(all(`WITH RECURSIVE h(i) AS (VALUES(0) UNION ALL SELECT i+1 FROM h WHERE i<23)
      SELECT slot+i*${hour} t,count(*) n FROM stat_activity CROSS JOIN h
      WHERE slot>=? AND hours & (1<<i) GROUP BY 1`,bucket(start,day)).map(r=>[r.t,r.n])):
      group('stat_activity','slot','count(distinct uid)','AND hours<>0');
    let total=one('SELECT count(*) n FROM users WHERE created<?',start).n;
    const points=[];
    for(let t=start;t<=end;t+=step){
      const registrations=users.get(t)||0;
      total+=registrations;
      points.push({t,total,registrations,messages:sent.get(t)||0,
        cypher:t+step<=cypherStarted?null:cypher.get(t)||0,active:t+step<=started?null:visits.get(t)||0});
    }
    history.set(period,{at:time,points});
    return points;
  }

  let summary;
  function report(params){
    const time=now(),period=params.get('period')||'7';
    if(!['24h','7','30','90','all'].includes(period))throw new RangeError('period');
    const online=new Set();
    for(const [uid,set] of streams)for(const stream of set){
      if(!stream.writableEnded&&!stream.destroyed){online.add(uid);break;}
    }
    const {started,pending}=one('SELECT started,pending FROM stat_state WHERE id=1');
    if(!summary||time-summary.at>=15000){
      summary={at:time,...one(`SELECT count(*) total,count(case when created>=? then 1 end) today,
        count(case when created>=? then 1 end) week,count(case when created>=? then 1 end) month,
        count(case when ${vip} then 1 end) vip,
        (SELECT count(*) FROM blocked_accounts) blocked,
        (SELECT coalesce(sum(n),0) FROM stat_cypher) cypher,
        (SELECT coalesce(sum(n),0) FROM stat_messages) messages FROM users u`,
        bucket(time,day),time-7*day,time-30*day,time,time),
        ...one(`SELECT count(*) mau,count(case when last>=? then 1 end) dau,count(case when last>=? then 1 end) wau
          FROM (SELECT uid,max(last) last FROM stat_activity WHERE slot>=? GROUP BY uid HAVING max(last)>=?)`,
          time-day,time-7*day,bucket(time-30*day,day),time-30*day),
        ...one(`SELECT count(case when kind='direct' then 1 end) direct,count(case when kind='group' then 1 end) groups,
          count(case when kind='channel' then 1 end) channels FROM chats`)};
    }
    const q=(params.get('q')||'').trim().replace(/^@/,'').slice(0,64);
    const order=params.get('order')==='asc'?'ASC':'DESC';
    const offset=Math.min(1e8,Math.max(0,parseInt(params.get('offset'))||0));
    const rows=all(`SELECT u.id,u.name,u.username,u.created,${vip} vip,
      (SELECT max(last) FROM stat_activity WHERE uid=u.id) last FROM users u
      ${q?'WHERE u.name GLOB ? OR u.username GLOB ? OR EXISTS(SELECT 1 FROM user_usernames a WHERE a.user_id=u.id AND a.username GLOB ?)':''}
      ORDER BY created ${order},id ${order} LIMIT ? OFFSET ?`,time,time,...(q?Array(3).fill(pattern(q)):[]),pageSize+1,offset);
    return {started,cypherStarted,pending:!!pending,summary:{...summary,online:online.size,messages:pending?null:summary.messages},
      points:series(period,time,started),more:rows.length>pageSize,pageSize,
      rows:rows.slice(0,pageSize).map(({id,...r})=>({...r,online:online.has(id)}))};
  }
  return {report,backfill,countCypher};
}
