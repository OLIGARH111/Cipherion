// The same allowlist is used by the viewer and the stories API. Only the
// built-in, public Сифа pack is offered here. No user-supplied media URLs.
export const storyEmoji=['❤️','🔥','😂','😍','😮','😢','👏','👍'];
export const storyStickers=new Map([
  'Привет','Люблю','Ахаха','Рыдаю','Злюсь','Сплю','Спасибо','Ура',
  'Кофе','Огонь','Шок','Думаю','Деньги','Класс','Скучаю','Обнимаю'
].map((label,i)=>['v4-sifa-'+i,{label,src:'/stickers-v4/sifa-'+String(i).padStart(2,'0')+'-still.svg'}]));
