// Permanent account removal used when a username transfer absorbs the source account.
// Sessions, push devices and membership rows go with the user so the account
// disappears from login and from the multi-account switcher.

const USER_COLUMNS=['user_id','from_user','to_user','owner_id','author','actor','viewer','inviter','host_id','reporter','target','parent_id'];

function tables(all){
  return all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map(r=>r.name);
}
function columns(all,table){
  return all(`PRAGMA table_info(${table})`).map(c=>c.name);
}
function has(all,table){
  return !!all("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",table).length;
}

export function deleteAccountData({db,one,all,run,userId,streams}){
  if(!userId||!one('SELECT id FROM users WHERE id=?',userId))return false;
  const chatIds=has(all,'members')?all('SELECT chat_id FROM members WHERE user_id=?',userId).map(r=>r.chat_id):[];
  const owned=has(all,'members')?all("SELECT chat_id FROM members WHERE user_id=? AND role='owner'",userId).map(r=>r.chat_id):[];

  if(has(all,'messages')){
    const messageIds=all('SELECT id FROM messages WHERE user_id=?',userId).map(r=>r.id);
    for(const id of messageIds){
      for(const table of ['votes','reactions','mentions','message_requests','post_comments','poll_comments','poll_attempts','read_log']){
        if(!has(all,table))continue;
        const cols=columns(all,table);
        if(cols.includes('message_id'))run(`DELETE FROM ${table} WHERE message_id=?`,id);
      }
    }
    run('DELETE FROM messages WHERE user_id=?',userId);
  }

  for(const chatId of owned){
    const successor=one("SELECT user_id FROM members WHERE chat_id=? AND user_id!=? AND role!='banned' ORDER BY CASE role WHEN 'admin' THEN 0 ELSE 1 END, user_id LIMIT 1",chatId,userId);
    if(successor)run("UPDATE members SET role='owner' WHERE chat_id=? AND user_id=?",chatId,successor.user_id);
  }

  if(has(all,'members'))run('DELETE FROM members WHERE user_id=?',userId);

  for(const chatId of chatIds){
    const left=one('SELECT COUNT(*) n FROM members WHERE chat_id=?',chatId)?.n||0;
    if(left)continue;
    if(has(all,'messages')){
      const ids=all('SELECT id FROM messages WHERE chat_id=?',chatId).map(r=>r.id);
      for(const id of ids){
        for(const table of ['votes','reactions','mentions','message_requests','post_comments','poll_comments','poll_attempts']){
          if(has(all,table)&&columns(all,table).includes('message_id'))run(`DELETE FROM ${table} WHERE message_id=?`,id);
        }
      }
      run('DELETE FROM messages WHERE chat_id=?',chatId);
    }
    for(const table of ['public_chats','chat_mutes','drafts','calls','audit','topics']){
      if(has(all,table)&&columns(all,table).includes('chat_id'))run(`DELETE FROM ${table} WHERE chat_id=?`,chatId);
    }
    run('DELETE FROM chats WHERE id=?',chatId);
  }

  if(has(all,'stories')){
    const storyIds=all('SELECT id FROM stories WHERE user_id=?',userId).map(r=>r.id);
    if(has(all,'story_views')){
      run('DELETE FROM story_views WHERE viewer=?',userId);
      for(const id of storyIds)run('DELETE FROM story_views WHERE story_id=?',id);
    }
    run('DELETE FROM stories WHERE user_id=?',userId);
  }

  if(has(all,'bots')){
    const bots=all('SELECT user_id FROM bots WHERE owner_id=?',userId).map(r=>r.user_id);
    for(const botId of bots){
      run('DELETE FROM bots WHERE user_id=?',botId);
      if(botId!==userId)deleteAccountData({db,one,all,run,userId:botId,streams});
    }
  }

  if(has(all,'children')){
    run('UPDATE children SET parent_id=NULL WHERE parent_id=?',userId);
    run('DELETE FROM children WHERE user_id=?',userId);
  }

  for(const table of tables(all)){
    if(['users','chats','messages','members','sqlite_sequence'].includes(table))continue;
    const cols=columns(all,table);
    for(const col of USER_COLUMNS){
      if(cols.includes(col))run(`DELETE FROM ${table} WHERE ${col}=?`,userId);
    }
  }

  run('DELETE FROM users WHERE id=?',userId);
  if(streams)for(const stream of streams.get(userId)||[])try{stream.end();}catch{}
  return true;
}
