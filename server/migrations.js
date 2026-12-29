import {DatabaseSync, backup} from 'node:sqlite';
import {existsSync, mkdirSync, chmodSync} from 'node:fs';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';

export const schemaVersion = 4;
// This registry covers new RC migrations. Legacy module initialization remains intact.
export async function backupBeforeMigration(directory) {
  const source=resolve(directory,'cipherion.sqlite');
  if(!existsSync(source))return null;
  const db=new DatabaseSync(source,{readOnly:true});
  try {
    const registry=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get();
    const version=registry?db.prepare('SELECT COALESCE(MAX(version),0) AS version FROM schema_migrations').get().version:0;
    if(version>schemaVersion)throw new Error('Database schema is newer than this application');
    if(version===schemaVersion)return null;
    const target=resolve(process.env.BACKUP_DIR || resolve(directory,'backups'));
    mkdirSync(target,{recursive:true,mode:0o700});
    const file=resolve(target,`pre-rc-${Date.now()}-${randomUUID()}.sqlite`);
    await backup(db,file);chmodSync(file,0o600);
    const snapshot=new DatabaseSync(file);try{snapshot.exec('PRAGMA journal_mode=DELETE');}finally{snapshot.close();}
    const check=new DatabaseSync(file,{readOnly:true});
    try{if(check.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw new Error('Backup integrity check failed');}finally{check.close();}
    return file;
  }finally{db.close();}
}
function applyReleaseFoundation(db){
  db.exec(`CREATE TABLE message_requests(user_id TEXT NOT NULL REFERENCES users(id),client_id TEXT NOT NULL,message_id TEXT NOT NULL REFERENCES messages(id),fingerprint TEXT NOT NULL,PRIMARY KEY(user_id,client_id));
      CREATE INDEX IF NOT EXISTS members_user_chat ON members(user_id,chat_id);
      CREATE INDEX IF NOT EXISTS sessions_user_expires ON sessions(user_id,expires);
      CREATE INDEX IF NOT EXISTS messages_media ON messages(media_id) WHERE media_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS media_owner ON media(user_id);
      CREATE INDEX IF NOT EXISTS ai_history_owner_created ON ai_history(user_id,created);
      CREATE INDEX IF NOT EXISTS vip_grants_owner ON vip_grants(user_id,revoked,expires);
      CREATE INDEX IF NOT EXISTS push_devices_owner ON push_devices(user_id);
      CREATE TABLE IF NOT EXISTS admin_audit(id TEXT PRIMARY KEY,actor TEXT NOT NULL REFERENCES users(id),action TEXT NOT NULL,created INTEGER NOT NULL);`);
}
function applyUsernamesAndPinnedChannel(db){
  db.exec(`CREATE TABLE IF NOT EXISTS user_usernames(
      username TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      position INTEGER NOT NULL DEFAULT 0,
      hidden INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS user_usernames_owner ON user_usernames(user_id,position);
    CREATE TABLE IF NOT EXISTS username_transfers(
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      from_user TEXT NOT NULL REFERENCES users(id),
      to_user TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'pending',
      created INTEGER NOT NULL,
      expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS username_transfers_from ON username_transfers(from_user,status);
    CREATE INDEX IF NOT EXISTS username_transfers_to ON username_transfers(to_user,status);`);
  const details=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='profile_details'").get();
  if(details&&!db.prepare('PRAGMA table_info(profile_details)').all().some(c=>c.name==='pinned_channel'))
    db.exec("ALTER TABLE profile_details ADD COLUMN pinned_channel TEXT DEFAULT ''");
  const users=db.prepare("SELECT id,username,created FROM users WHERE username IS NOT NULL AND username NOT LIKE 'deleted:%'").all();
  const insert=db.prepare('INSERT OR IGNORE INTO user_usernames(username,user_id,position,hidden,created) VALUES(?,?,0,0,?)');
  for(const user of users){
    const name=String(user.username||'').trim().toLowerCase();
    if(!/^[a-z0-9_]{3,32}$/.test(name))continue;
    insert.run(name,user.id,user.created||Date.now());
  }
}
function applyMessageViews(db){
  const messages=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='messages'").get();
  if(!messages)return;
  db.exec(`CREATE TABLE IF NOT EXISTS message_views(
      message_id TEXT NOT NULL REFERENCES messages(id),
      viewer TEXT NOT NULL REFERENCES users(id),
      viewed INTEGER NOT NULL,
      PRIMARY KEY(message_id, viewer)
    );`);
}
function applyPasswordRecovery(db){
  db.exec(`CREATE TABLE IF NOT EXISTS recovery_secrets(id INTEGER PRIMARY KEY CHECK(id=1),secret TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS password_recovery(
      id TEXT PRIMARY KEY,
      user_id TEXT,
      login_hash TEXT NOT NULL,
      email TEXT,
      code_hash TEXT NOT NULL,
      token_hash TEXT,
      code_box TEXT,
      agent TEXT,
      payload TEXT NOT NULL DEFAULT '{}',
      expires INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS password_recovery_user ON password_recovery(user_id,created);
    CREATE INDEX IF NOT EXISTS password_recovery_login ON password_recovery(login_hash,created);
    CREATE TABLE IF NOT EXISTS password_recovery_cooldowns(login_hash TEXT PRIMARY KEY,last_sent INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery_email_challenges(
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER,
      created INTEGER NOT NULL
    );`);
}
export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY,name TEXT NOT NULL,applied_at INTEGER NOT NULL)');
  const version=db.prepare('SELECT COALESCE(MAX(version),0) AS version FROM schema_migrations').get().version;
  if(version>schemaVersion)throw new Error('Database schema is newer than this application');
  if(version>=schemaVersion)return;
  db.exec('BEGIN IMMEDIATE');
  try {
    if(version<1){applyReleaseFoundation(db);db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(1,'release-foundation',Date.now());}
    if(version<2){applyUsernamesAndPinnedChannel(db);db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(2,'usernames-and-pinned-channel',Date.now());}
    if(version<3){applyMessageViews(db);db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(3,'message-views',Date.now());}
    if(version<4){applyMessageViews(db);applyPasswordRecovery(db);db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(4,'password-recovery',Date.now());}
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
}
