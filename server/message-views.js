// Unique message views: a view is stored once per (message, viewer).
// The author is counted like anyone else when the message is actually shown on their screen,
// matching Telegram channel posts. Repeat views by the same person never increase the count.
// Only the number is returned; who viewed is not exposed.

export function createMessageViews({db, one, all, run, fail, now, rate, membership, family, broadcast}) {
  db.exec(`CREATE TABLE IF NOT EXISTS message_views(
    message_id TEXT NOT NULL REFERENCES messages(id),
    viewer TEXT NOT NULL REFERENCES users(id),
    viewed INTEGER NOT NULL,
    PRIMARY KEY(message_id, viewer)
  )`);

  function counts(ids) {
    const map = new Map();
    const unique = [...new Set((ids || []).filter(Boolean))];
    for (let i = 0; i < unique.length; i += 400) {
      const part = unique.slice(i, i + 400);
      for (const row of all(`SELECT message_id, COUNT(*) n FROM message_views WHERE message_id IN (${part.map(() => '?').join(',')}) GROUP BY message_id`, ...part))
        map.set(row.message_id, row.n);
    }
    return map;
  }

  function record(chatId, userId, ids) {
    membership(chatId, userId);
    family.chatAccess(chatId, userId);
    rate('message-views:' + userId, 40);
    const wanted = [...new Set((Array.isArray(ids) ? ids : []).map(id => String(id || '')).filter(id => id && id.length <= 100))].slice(0, 80);
    if (!wanted.length) return {ok: true, views: []};
    const found = [];
    for (let i = 0; i < wanted.length; i += 400) {
      const part = wanted.slice(i, i + 400);
      found.push(...all(`SELECT id FROM messages WHERE chat_id=? AND deleted=0 AND id IN (${part.map(() => '?').join(',')})`, chatId, ...part));
    }
    const allowed = [...new Set(found.map(row => row.id))];
    const already = new Set();
    for (let i = 0; i < allowed.length; i += 400) {
      const part = allowed.slice(i, i + 400);
      for (const row of all(`SELECT message_id FROM message_views WHERE viewer=? AND message_id IN (${part.map(() => '?').join(',')})`, userId, ...part))
        already.add(row.message_id);
    }
    const fresh = allowed.filter(id => !already.has(id));
    db.exec('BEGIN');
    try {
      for (const id of fresh) run('INSERT OR IGNORE INTO message_views(message_id,viewer,viewed) VALUES(?,?,?)', id, userId, now());
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    const viewMap = counts(allowed);
    const views = allowed.map(id => ({id, views: viewMap.get(id) || 0}));
    if (fresh.length) broadcast(chatId, 'views', {chat: chatId, views: fresh.map(id => ({id, views: viewMap.get(id) || 0}))});
    return {ok: true, views};
  }

  async function route({path, req, b, user, json}) {
    const match = /^\/api\/chats\/([^/]+)\/views$/.exec(path);
    if (!match || req.method !== 'POST') return false;
    json(record(match[1], user.id, b.messages));
    return true;
  }

  return {counts, record, route};
}
