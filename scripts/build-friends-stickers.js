// «Друзья» — an exclusive animated pack, the reward for the first friend who joined by your invite
// link and became active. Two round friends, Мята and Персик, drawn from scratch for Cipherion.
// Like the other vector packs every sticker is a self-contained SVG with CSS keyframes; the "-still"
// twin is the poster and the reduced-motion frame. Run: node scripts/build-friends-stickers.js
import {writeFileSync,mkdirSync} from 'node:fs';
const out='public/stickers-v6';
mkdirSync(out,{recursive:true});

const css=`<style>
.a{transform-box:fill-box;transform-origin:center;animation-timing-function:ease-in-out;animation-iteration-count:infinite}
.bob{animation-name:bob;animation-duration:2.4s}.bob2{animation-name:bob;animation-duration:2.4s;animation-delay:-1.2s}
.shadow{animation-name:shadow;animation-duration:2.4s}.blink{animation-name:blink;animation-duration:3.6s}
.wave{animation-name:wave;animation-duration:.9s;transform-origin:20% 90%}.twinkle{animation-name:twinkle;animation-duration:1.4s}
.beat{animation-name:beat;animation-duration:1.1s}.hug{animation-name:hug;animation-duration:2s}.hugR{animation-name:hugR;animation-duration:2s}
.clapL{animation-name:clapL;animation-duration:1.2s}.clapR{animation-name:clapR;animation-duration:1.2s}.flash{animation-name:flash;animation-duration:1.2s}
.tear{animation-name:tear;animation-duration:2.2s;animation-timing-function:ease-in}.rise{animation-name:rise;animation-duration:2s;animation-timing-function:ease-out}
.burst{animation-name:burst;animation-duration:1.8s;animation-timing-function:ease-out}.ring{animation-name:ring;animation-duration:.5s}
.waves{animation-name:waves;animation-duration:1.4s;animation-timing-function:ease-out}.bow{animation-name:bow;animation-duration:2.2s;transform-origin:50% 100%}
@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
@keyframes shadow{0%,100%{transform:scaleX(1);opacity:.22}50%{transform:scaleX(.85);opacity:.12}}
@keyframes blink{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
@keyframes wave{0%,100%{transform:rotate(0)}50%{transform:rotate(-28deg)}}
@keyframes twinkle{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.4);opacity:.3}}
@keyframes beat{0%,100%{transform:scale(1)}15%{transform:scale(1.18)}30%{transform:scale(.96)}45%{transform:scale(1.1)}}
@keyframes hug{0%,100%{transform:translateX(0) rotate(0)}50%{transform:translateX(14px) rotate(4deg)}}
@keyframes hugR{0%,100%{transform:translateX(0) rotate(0)}50%{transform:translateX(-14px) rotate(-4deg)}}
@keyframes clapL{0%,100%{transform:translateX(0) rotate(0)}45%,55%{transform:translateX(22px) rotate(8deg)}}
@keyframes clapR{0%,100%{transform:translateX(0) rotate(0)}45%,55%{transform:translateX(-22px) rotate(-8deg)}}
@keyframes flash{0%,40%{transform:scale(.2);opacity:0}50%{transform:scale(1);opacity:1}80%,100%{transform:scale(1.25);opacity:0}}
@keyframes tear{0%{transform:translateY(0);opacity:0}15%{opacity:1}100%{transform:translateY(46px);opacity:0}}
@keyframes rise{0%{transform:translateY(0) scale(.5);opacity:0}25%{opacity:1}100%{transform:translateY(-120px) scale(1);opacity:0}}
@keyframes burst{0%{transform:scale(.15);opacity:0}25%{opacity:1}100%{transform:scale(1.1);opacity:0}}
@keyframes ring{0%,100%{transform:rotate(-12deg)}50%{transform:rotate(12deg)}}
@keyframes waves{0%{transform:scale(.6);opacity:0}30%{opacity:.9}100%{transform:scale(1.25);opacity:0}}
@keyframes bow{0%,60%,100%{transform:rotate(0)}75%,85%{transform:rotate(14deg)}}
</style>`;
const still='<style>*{animation:none!important}</style>';
const svg=(body,{motion=true}={})=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${css}${motion?'':still}<defs>
<radialGradient id="mint" cx="38%" cy="32%" r="78%"><stop offset="0" stop-color="#b9f7dc"/><stop offset=".6" stop-color="#4fd8a0"/><stop offset="1" stop-color="#1f9f70"/></radialGradient>
<radialGradient id="peach" cx="38%" cy="32%" r="78%"><stop offset="0" stop-color="#ffe2cc"/><stop offset=".6" stop-color="#ffab7d"/><stop offset="1" stop-color="#ee7a4f"/></radialGradient>
<radialGradient id="heart" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#ff9fb4"/><stop offset="1" stop-color="#e5385d"/></radialGradient>
<radialGradient id="gold" cx="38%" cy="32%" r="80%"><stop offset="0" stop-color="#fff1b0"/><stop offset="1" stop-color="#f0ac35"/></radialGradient>
<radialGradient id="halo"><stop offset="0" stop-color="#7ef0c0" stop-opacity=".45"/><stop offset="1" stop-color="#7ef0c0" stop-opacity="0"/></radialGradient>
</defs>${body}</svg>`;

// ---------- helpers ----------
const shadow=(x=256,y=470,w=150)=>`<ellipse class="a shadow" cx="${x}" cy="${y}" rx="${w}" ry="16" fill="#000" opacity=".2"/>`;
const sparkle=(x,y,s,color='#fff',delay=0)=>`<path class="a twinkle" style="animation-delay:${delay}s" d="M${x} ${y-s}Q${x+s*.18} ${y-s*.18} ${x+s} ${y}Q${x+s*.18} ${y+s*.18} ${x} ${y+s}Q${x-s*.18} ${y+s*.18} ${x-s} ${y}Q${x-s*.18} ${y-s*.18} ${x} ${y-s}z" fill="${color}"/>`;
const heart=(x,y,s,cls='',style='')=>`<path class="${cls}" style="${style}" d="M${x} ${y+s*.9}C${x-s*1.6} ${y-s*.1} ${x-s*.9} ${y-s*1.3} ${x} ${y-s*.45}C${x+s*.9} ${y-s*1.3} ${x+s*1.6} ${y-s*.1} ${x} ${y+s*.9}z" fill="url(#heart)"/>`;
const eyes=(x,y,gap=22,r=10,mood='open')=>mood==='happy'
  ?`<path d="M${x-gap-10} ${y+4}Q${x-gap} ${y-10} ${x-gap+10} ${y+4}M${x+gap-10} ${y+4}Q${x+gap} ${y-10} ${x+gap+10} ${y+4}" stroke="#1e2a40" stroke-width="7" fill="none" stroke-linecap="round"/>`
  :mood==='sad'
  ?`<g class="a blink"><circle cx="${x-gap}" cy="${y}" r="${r+2}" fill="#1e2a40"/><circle cx="${x+gap}" cy="${y}" r="${r+2}" fill="#1e2a40"/><circle cx="${x-gap+4}" cy="${y-4}" r="${r*.45}" fill="#fff"/><circle cx="${x+gap+4}" cy="${y-4}" r="${r*.45}" fill="#fff"/><circle cx="${x-gap-3}" cy="${y+4}" r="${r*.22}" fill="#fff"/><circle cx="${x+gap-3}" cy="${y+4}" r="${r*.22}" fill="#fff"/></g><path d="M${x-gap-14} ${y-20}L${x-gap+8} ${y-26}M${x+gap+14} ${y-20}L${x+gap-8} ${y-26}" stroke="#1e2a40" stroke-width="5" stroke-linecap="round"/>`
  :`<g class="a blink"><circle cx="${x-gap}" cy="${y}" r="${r}" fill="#1e2a40"/><circle cx="${x+gap}" cy="${y}" r="${r}" fill="#1e2a40"/><circle cx="${x-gap+3}" cy="${y-3}" r="${r*.35}" fill="#fff"/><circle cx="${x+gap+3}" cy="${y-3}" r="${r*.35}" fill="#fff"/></g>`;
const cheeks=(x,y,gap=44)=>`<ellipse cx="${x-gap}" cy="${y}" rx="13" ry="8" fill="#ff7f9a" opacity=".55"/><ellipse cx="${x+gap}" cy="${y}" rx="13" ry="8" fill="#ff7f9a" opacity=".55"/>`;
const mouth=(x,y,kind='smile')=>kind==='open'
  ?`<path d="M${x-18} ${y-4}Q${x} ${y+30} ${x+18} ${y-4}z" fill="#7a2a3a"/><path d="M${x-9} ${y+10}Q${x} ${y+18} ${x+9} ${y+10}" fill="#ff8aa0"/>`
  :kind==='sad'?`<path d="M${x-14} ${y+8}Q${x} ${y-6} ${x+14} ${y+8}" stroke="#1e2a40" stroke-width="6" fill="none" stroke-linecap="round"/>`
  :kind==='o'?`<ellipse cx="${x}" cy="${y+4}" rx="8" ry="10" fill="#7a2a3a"/>`
  :`<path d="M${x-16} ${y}Q${x} ${y+16} ${x+16} ${y}" stroke="#1e2a40" stroke-width="6" fill="none" stroke-linecap="round"/>`;
// A round friend: body, a little leaf (Мята) or a fuzzy tuft (Персик), face and optional arms.
function friend(kind,x,y,{r=92,eye='open',mouthKind='smile',cls='',style='',arms=''}={}){
  const fill=kind==='mint'?'url(#mint)':'url(#peach)',edge=kind==='mint'?'#178a60':'#d9663e';
  const top=kind==='mint'
    ?`<path d="M${x} ${y-r+4}C${x-6} ${y-r-36} ${x+34} ${y-r-46} ${x+44} ${y-r-30}C${x+30} ${y-r-12} ${x+12} ${y-r-6} ${x} ${y-r+4}z" fill="#3cc98d" stroke="#178a60" stroke-width="4"/>`
    :`<path d="M${x-16} ${y-r+8}Q${x-10} ${y-r-24} ${x} ${y-r+2}Q${x+8} ${y-r-28} ${x+16} ${y-r+8}" fill="none" stroke="#d9663e" stroke-width="7" stroke-linecap="round"/>`;
  return `<g class="${cls}" style="${style}">${top}<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r*.94}" fill="${fill}" stroke="${edge}" stroke-width="5"/><ellipse cx="${x-r*.38}" cy="${y-r*.5}" rx="${r*.2}" ry="${r*.12}" fill="#fff" opacity=".55" transform="rotate(-30 ${x-r*.38} ${y-r*.5})"/>${arms}${eyes(x,y-12,r*.25,r*.11,eye)}${cheeks(x,y+14,r*.48)}${mouth(x,y+16,mouthKind)}</g>`;
}
const arm=(x1,y1,x2,y2,color)=>`<path d="M${x1} ${y1}Q${(x1+x2)/2} ${Math.min(y1,y2)-10} ${x2} ${y2}" stroke="${color}" stroke-width="20" fill="none" stroke-linecap="round"/>`;
const label=(text,color='#1b5e45')=>`<g><rect x="${256-text.length*13-20}" y="404" width="${text.length*26+40}" height="58" rx="29" fill="#fff" stroke="${color}" stroke-width="5"/><text x="256" y="443" text-anchor="middle" font-family="'Nunito','Trebuchet MS','Segoe UI',sans-serif" font-size="34" font-weight="800" fill="${color}">${text}</text></g>`;

const stickers=[
  ['Привет, друг!','👋',()=>`${shadow(256,440,120)}<g class="a bob">${friend('mint',256,250,{r:118,mouthKind:'open',arms:`<g class="a wave">${arm(350,240,410,150,'#2fbf86')}<circle cx="414" cy="146" r="18" fill="#4fd8a0" stroke="#178a60" stroke-width="4"/></g>`})}</g>${sparkle(110,140,20,'#ffd166')}${sparkle(420,330,14,'#7ef0c0',.5)}${label('Привет!')}`],
  ['Обнимашки','🤗',()=>`${shadow()}<circle cx="256" cy="240" r="190" fill="url(#halo)"/><g class="a hug">${friend('mint',190,260,{r:96,eye:'happy',arms:arm(260,270,300,250,'#2fbf86')})}</g><g class="a hugR">${friend('peach',322,262,{r:96,eye:'happy',arms:arm(252,272,214,252,'#f08a5d')})}</g>${heart(256,120,30,'a beat')}${label('Обнимаю')}`],
  ['Дай пять','✋',()=>`${shadow()}<g class="a clapL">${friend('mint',150,270,{r:90,mouthKind:'open',arms:arm(226,250,250,170,'#2fbf86')})}</g><g class="a clapR">${friend('peach',362,270,{r:90,mouthKind:'open',arms:arm(286,250,262,170,'#f08a5d')})}</g><g class="a flash">${[0,45,90,135,180,225,270,315].map(a=>{const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);return `<path d="M${256+c*26} ${150+s*26}L${256+c*52} ${150+s*52}" stroke="#ffd166" stroke-width="9" stroke-linecap="round"/>`;}).join('')}</g>${label('Дай пять!')}`],
  ['Скучаю','🥺',()=>`${shadow(256,440,110)}<g class="a bob">${friend('peach',256,250,{r:118,eye:'sad',mouthKind:'sad'})}</g><path class="a tear" d="M202 262q-9 16 0 24q9-8 0-24z" fill="#7cc8ff"/><path class="a tear" style="animation-delay:-1.1s" d="M310 262q-9 16 0 24q9-8 0-24z" fill="#7cc8ff"/>${heart(410,120,22,'a beat')}${label('Скучаю…','#b9542f')}`],
  ['Лучшие друзья','💞',()=>`${shadow()}<g class="a bob">${friend('mint',176,262,{r:92,eye:'happy',arms:arm(250,280,286,300,'#2fbf86')})}</g><g class="a bob2">${friend('peach',336,262,{r:92,eye:'happy',arms:arm(262,300,228,282,'#f08a5d')})}</g>${heart(256,128,26,'a rise')}${heart(200,150,18,'a rise','animation-delay:-.7s')}${heart(316,150,18,'a rise','animation-delay:-1.3s')}${label('Лучшие друзья')}`],
  ['Ура, ты здесь!','🎉',()=>`${shadow(256,440,120)}<g class="a bob">${friend('mint',256,262,{r:112,eye:'happy',mouthKind:'open',arms:`${arm(160,250,110,160,'#2fbf86')}${arm(352,250,402,160,'#2fbf86')}`})}</g>${[[110,120,'#ffd166'],[402,118,'#ff8fb1'],[256,70,'#7ef0c0']].map(([x,y,c],i)=>`<g class="a burst" style="animation-delay:${-i*.6}s">${[0,60,120,180,240,300].map(a=>{const cs=Math.cos(a*Math.PI/180),sn=Math.sin(a*Math.PI/180);return `<circle cx="${x+cs*40}" cy="${y+sn*40}" r="8" fill="${c}"/>`;}).join('')}</g>`).join('')}${label('Ты здесь!')}`],
  ['Созвонимся?','📞',()=>`${shadow(256,440,110)}<g class="a bob">${friend('peach',236,262,{r:108,mouthKind:'o',arms:arm(320,280,352,226,'#f08a5d')})}</g><g class="a ring" style="transform-origin:380px 200px"><rect x="356" y="150" width="50" height="92" rx="14" fill="#1e2a40"/><rect x="362" y="160" width="38" height="66" rx="6" fill="#7ef0c0"/></g><path class="a waves" d="M420 150q24 30 0 60" stroke="#4fd8a0" stroke-width="7" fill="none" stroke-linecap="round" style="transform-origin:410px 180px"/><path class="a waves" style="animation-delay:-.7s;transform-origin:410px 180px" d="M438 132q36 48 0 96" stroke="#4fd8a0" stroke-width="7" fill="none" stroke-linecap="round"/>${label('Созвонимся?','#b9542f')}`],
  ['Спасибо!','🙏',()=>`${shadow()}<g class="a bow">${friend('mint',256,262,{r:114,eye:'happy',arms:`${arm(180,300,240,330,'#2fbf86')}${arm(332,300,272,330,'#2fbf86')}`})}</g>${heart(120,140,20,'a beat')}${heart(392,140,20,'a beat','animation-delay:-.5s')}${sparkle(256,86,18,'#ffd166',.3)}${label('Спасибо!')}`]
];

const meta=[];
stickers.forEach(([labelText,emoji,draw],n)=>{
  const name='fr-'+String(n).padStart(2,'0');
  writeFileSync(`${out}/${name}.svg`,svg(draw()));
  writeFileSync(`${out}/${name}-still.svg`,svg(draw(),{motion:false}));
  meta.push({label:labelText,emoji});
});
writeFileSync(`${out}/packs.json`,JSON.stringify({friends:meta},null,2)+'\n');
console.log(`«Друзья»: ${meta.length} stickers → ${out}`);
