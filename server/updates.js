// What's new: the official Cipherion account tells everyone about a release once — a message in each
// person's Cipherion chat and a set of stories — and posts seasonal event stories (shown in «События»).
// An event can open with a promo video: it is uploaded to media storage like any upload and posted first.
import {copyFile,unlink} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const DAY=86400000;
const ASSETS=resolve(dirname(fileURLToPath(import.meta.url)),'assets');

export const RELEASES=[{
  id:'2026-11-profile-themes',
  highlight:'Обновление',
  days:7,
  message:`🎉 Обновление Cipherion

✨ Новый профиль
• Цвета профиля заполняют весь экран: с VIP — цвета вашего оформления, без VIP — цвета вашего фото.
• Потяните профиль вниз или нажмите на фото — оно раскроется на всю ширину, а его цвета растекутся по профилю.

🎨 Яркие темы
• 8 новых тем: Закат, Океан, Киберпанк, Северное сияние, Тропики, Галактика, Лава и Сакура — с цветным фоном и градиентными сообщениями.
• Повторяющиеся темы убраны, VIP-темы стали ярче.

🖌 Оформление профиля
• Теперь в «Изменить профиль». 8 новых фонов: Лаванда, Закат, Океан, Роза, Мята, Золото, Вишня и Небо.

🔒 Конфиденциальность
• Код-пароль и ключи доступа — в Настройки → Конфиденциальность.

🤖 AI
• Поле ввода закреплено внизу и больше не закрывает сообщения, кнопки стали круглыми.`,
  stories:[
    ['🎉 Обновление Cipherion\n\nНовый профиль, яркие темы и удобный AI. Листайте →','night'],
    ['✨ Новый профиль\n\nЦвета на весь экран. Потяните профиль вниз — фото раскроется во всю ширину','sunset'],
    ['🎨 8 ярких тем\n\nЗакат · Океан · Киберпанк · Северное сияние · Тропики · Галактика · Лава · Сакура\n\nНастройки → Оформление','ocean'],
    ['🖌 Оформление профиля\n\nТеперь в «Изменить профиль». Новые фоны: Лаванда, Роза, Мята, Золото и другие','night'],
    ['🔒 Код-пароль и ключи доступа\n\nТеперь в Настройки → Конфиденциальность','ocean'],
    ['🤖 AI\n\nПоле ввода всегда внизу и не закрывает сообщения','aurora']
  ]
}];

// Seasonal events: stories that live until the event ends (Moscow time) and open from «События».
export const EVENTS=[{
  id:'halloween-2026',
  highlight:'Хэллоуин',
  emoji:'🎃',
  text:'Темы, призрачные сообщения, игра и стикеры — до 30 ноября',
  until:Date.UTC(2026,10,30,21,0),
  stories:[
    ['🎃 Хэллоуин в Cipherion\n\nДо 30 ноября включительно','sunset'],
    ['🌙 Темы «Ночь тыкв» и «Зелье»\n\nТуман и летучие мыши. Настройки → 🎃 Хэллоуин','night'],
    ['👻 Призрачные сообщения\n\nНажмите 👻 у поля ввода — сообщение исчезнет через минуту после прочтения','night'],
    ['🍬 «Сладость или гадость»\n\nМини-игра в личных чатах и группах — в меню 📎','sunset'],
    ['🦇 Жуткие стикеры\n\nНабор «Хэллоуин» уже в вашей панели стикеров','night']
  ]
},{
  // Opens on 1 December (Moscow time): `from` holds the stories back until then.
  id:'newyear-2026',
  highlight:'Новый год',
  emoji:'🎄',
  // Промо-ролик (docs/promo/newyear-2026). Поднимите version, когда меняете файл: прежняя история
  // с роликом удаляется, новая публикуется на её место.
  video:{file:'promo/cipherion-newyear-2026.mp4',name:'Новый год в Cipherion.mp4',duration:46,version:1},
  // Сообщение в чате Cipherion каждому пользователю — один раз, когда событие открывается.
  message:`Новый год в Cipherion!

С 1 декабря по 14 февраля в Cipherion праздник. Рассказываем, что мы приготовили.

Итоги 2026 года. Сколько сообщений вы отправили, в какой месяц писали больше всего, с кем общались чаще всего и кто вы в этом году: ночная сова, голос года или душа компании. Итоги откроются 28 декабря и будут доступны до 31 января. В конце вас ждёт карточка с салютом, которой можно поделиться с друзьями.

Снег и гирлянда. Над списком чатов загораются огоньки, а по экрану идёт снег. Баннер считает дни до Нового года, а ровно в полночь запускается салют.

Две новогодние темы. «Зимняя ночь» с ледяным сиянием и «Ёлка» с ёлочной зеленью и золотом. Включить их можно в разделе «Настройки → Новый год».

12 анимированных стикеров. Снеговик, ёлка, подарок, салют, мандаринка, Дед Мороз и другие. Набор «Новый год» уже в вашей панели стикеров и останется с вами после праздников.

Итоги считаются только по тому, когда и что вы отправляли. Текст ваших сообщений никто не читает: в зашифрованных чатах сервер его просто не видит.

Снег и гирлянду можно выключить в настройках, если хочется спокойнее.

С наступающим!`,
  text:'Снег, новогодние темы и стикеры — до 14 февраля, итоги 2026 года — с 28 декабря',
  from:Date.UTC(2026,10,30,21,0),
  until:Date.UTC(2027,1,14,21,0),
  stories:[
    ['🎄 Новый год в Cipherion\n\nС 1 декабря по 14 февраля','night'],
    ['✨ Итоги 2026 — с 28 декабря\n\nСколько сообщений, с кем больше всего общались и кто вы в этом году. Откроются до 31 января','aurora'],
    ['❄️ Снег и гирлянда\n\nТемы «Зимняя ночь» и «Ёлка». Настройки → 🎄 Новый год','ocean'],
    ['⛄ Стикеры «Новый год»\n\nСнеговик, ёлка, подарок, салют и мандаринка — уже в вашей панели стикеров','night'],
    ['🎆 Обратный отсчёт\n\nБаннер считает дни до Нового года, а в полночь — салют','sunset']
  ]
},{
  // «Итоги года» open on 28 December and close after 31 January (Moscow time).
  id:'year-review-2026',
  highlight:'Итоги года',
  emoji:'✨',
  text:'Ваши итоги 2026 года — до 31 января',
  from:Date.UTC(2026,11,27,21,0),
  until:Date.UTC(2027,0,31,21,0),
  stories:[
    ['✨ Итоги 2026 открыты!\n\nДо 31 января включительно','aurora'],
    ['💬 Сколько вы написали\n\nИ больше, чем какой процент пользователей','sunset'],
    ['💛 Люди года\n\nС кем вы общались чаще всего','night'],
    ['🦉 Кто вы в этом году?\n\nОткройте баннер над списком чатов','ocean']
  ]
}];

export function createUpdates({db,one,all,run,now,id,official,storage,data,assets=ASSETS}){
  db.exec('CREATE TABLE IF NOT EXISTS official_releases(id TEXT PRIMARY KEY,created INTEGER NOT NULL)');
  const design=gradient=>JSON.stringify({background:'#153d32',color:'#ffffff',font:'sans-serif',size:24,position:'center',muted:false,start:0,duration:7,gradient,textStyle:'plain'});
  function postStories(list,highlight,expires){
    const at=now(),ids=[];
    list.forEach(([caption,gradient],i)=>{const key=id();ids.push(key);
      run("INSERT INTO stories(id,user_id,media_id,kind,caption,design,created,expires,audience,targets,replies,highlight,deleted) VALUES(?,?,NULL,'text',?,?,?,?,'everyone','[]',0,?,0)",key,official.botId,caption,design(gradient),at+i,expires,highlight);});
    return ids;
  }
  // Marked before sending, so a crash halfway never sends the same release twice.
  const claim=key=>{if(one('SELECT id FROM official_releases WHERE id=?',key))return false;run('INSERT INTO official_releases(id,created) VALUES(?,?)',key,now());return true;};
  function publish(){
    const result={releases:[],events:[]};
    for(const r of RELEASES){if(!claim(r.id))continue;postStories(r.stories,r.highlight,now()+r.days*DAY);const sent=official.announce(r.message);result.releases.push({id:r.id,sent});}
    for(const e of EVENTS){if(e.until<=now()||(e.from&&e.from>now())||!claim(e.id))continue;postStories(e.stories,e.highlight,e.until);if(e.message)official.announce(e.message);result.events.push(e.id);}
    return result;
  }
  // Promo videos of running events. Claimed only after the file is stored, so a failed upload
  // (storage not ready yet) is simply tried again on the next run.
  let busy=false;
  async function publishVideos(){
    if(busy||!storage)return [];busy=true;const posted=[];
    try{
      for(const e of EVENTS){
        if(!e.video||e.until<=now()||(e.from&&e.from>now()))continue;
        const key=`${e.id}:video:${e.video.version||1}`;
        if(one('SELECT id FROM official_releases WHERE id=?',key))continue;
        const mediaId=id(),destination=resolve(data,'media',mediaId);
        let size;
        try{await copyFile(resolve(assets,e.video.file),destination);({size}=await storage.persist('media',mediaId,official.botId,destination,'video/mp4'));await storage.releaseLocal?.('media',mediaId);}
        catch(error){await unlink(destination).catch(()=>{});throw error;}
        // The video goes first in the event: just before its earliest text story.
        const first=one('SELECT MIN(created) n FROM stories WHERE user_id=? AND highlight=? AND deleted=0 AND expires>?',official.botId,e.highlight,now())?.n;
        const story=id(),design=JSON.stringify({background:'#03060f',color:'#ffffff',font:'sans-serif',size:24,position:'center',muted:false,start:0,duration:Math.min(60,e.video.duration||30),gradient:'',textStyle:'plain'});
        db.exec('BEGIN');
        try{
          run("UPDATE stories SET deleted=1 WHERE user_id=? AND highlight=? AND kind='video'",official.botId,e.highlight);
          run('INSERT INTO media VALUES(?,?,?,?,?,?)',mediaId,official.botId,e.video.name||'video.mp4','video/mp4',size,now());
          run("INSERT INTO stories(id,user_id,media_id,kind,caption,design,created,expires,audience,targets,replies,highlight,deleted) VALUES(?,?,?,'video','',?,?,?,'everyone','[]',0,?,0)",story,official.botId,mediaId,design,first?first-1:now(),e.until,e.highlight);
          run('INSERT INTO official_releases(id,created) VALUES(?,?)',key,now());
          db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error;}
        posted.push(key);
      }
    }finally{busy=false;}
    return posted;
  }
  // The running event, for the «События» card: when two overlap, the one that started last.
  function currentEvent(){
    const e=[...EVENTS].sort((a,b)=>(b.from||0)-(a.from||0)).find(x=>x.until>now()&&!(x.from>now())&&one('SELECT id FROM official_releases WHERE id=?',x.id));
    if(!e)return null;
    return {id:e.id,title:e.highlight,emoji:e.emoji,text:e.text,until:e.until,author:official.botId,stories:all("SELECT id FROM stories WHERE user_id=? AND highlight=? AND deleted=0 AND expires>? ORDER BY created",official.botId,e.highlight,now()).map(r=>r.id)};
  }
  return {publish,publishVideos,currentEvent};
}
