import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pushConfig} from '../server/push-config.js';
import {DatabaseSync} from 'node:sqlite';

test('public pages and push fallback use https://cipherion.ru',async()=>{
  const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
  const robots=await readFile(new URL('../public/robots.txt',import.meta.url),'utf8');
  assert.match(html,/rel="canonical" href="https:\/\/cipherion\.ru\/"/);
  assert.match(html,/property="og:url" content="https:\/\/cipherion\.ru\/"/);
  assert.match(html,/property="og:image" content="https:\/\/cipherion\.ru\/brand\//);
  assert.match(html,/name="twitter:image" content="https:\/\/cipherion\.ru\/brand\//);
  assert.match(robots,/Sitemap: https:\/\/cipherion\.ru\/sitemap\.xml/);
  assert.equal(html.includes('onrender.com'),false);
  assert.equal(robots.includes('onrender.com'),false);
  const db=new DatabaseSync(':memory:');
  try{
    assert.equal(pushConfig(db,{}).subject,'https://cipherion.ru');
  }finally{db.close();}
});
