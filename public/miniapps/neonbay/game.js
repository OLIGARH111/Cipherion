// «Залив Неона» — 3D-игра про открытый город (мини-приложение бота Неон-Бэй).
// Хранилище (ZS), размеры экрана (VW/VH), касания (PX/PY) и Cipherion — в boot.js.
{
const $=id=>document.getElementById(id);
const N=7,B=70,H=N*B/2,SW=27,LANE=3,WALK=24.5;
const L=i=>-H+i*B, BC=i=>-H+i*B+B/2;
const rnd=(a,b)=>a+Math.random()*(b-a), pick=a=>a[Math.random()*a.length|0];
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const wrapA=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};
const fwd=h=>[-Math.sin(h),-Math.cos(h)];
const D4=[[1,0],[-1,0],[0,1],[0,-1]];

// ---------- state ----------
let money=0; try{money=+ZS.getItem('zn.money')||0}catch(e){}
let started=false, wanted=0, calm=0, bustT=0, policeCD=0, shake=0, time=0;
const vehicles=[], peds=[], npcs=[], pickups=[], rects=[];
const K={}, joy={id:null,x:0,y:0,ox:0,oy:0}, cam={id:null,lx:0,ly:0,yaw:0,pitch:.32,drag:-9};
const btn={act:false,fire:false,jump:false};

// ---------- renderer & quality ----------
let Q='high';try{Q=ZS.getItem('zn.q')||(matchMedia('(pointer:coarse)').matches?'mid':'high')}catch(e){}
const HIGH=Q==='high',SHADOWS=Q!=='low',TRAF=HIGH?16:Q==='mid'?13:10;
THREE.ColorManagement.legacyMode=false;
const renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:Q!=='low'&&devicePixelRatio<2.5,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,HIGH?2:Q==='mid'?1.5:1));
renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
renderer.shadowMap.enabled=SHADOWS;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();
scene.fog=new THREE.Fog(0xf0a27a,150,620);
const camera=new THREE.PerspectiveCamera(62,1,.3,2000);
function resize(){renderer.setSize(VW(),VH());camera.aspect=VW()/VH();camera.updateProjectionMatrix()}
addEventListener('resize',resize);resize();

const SUN=new THREE.Vector3(-.75,.48,-.45).normalize(),MOON=new THREE.Vector3(.35,.8,.45).normalize();
const skyU={sun:{value:SUN},moon:{value:MOON},t:{value:0},top:{value:new THREE.Color(.10,.22,.46)},hor:{value:new THREE.Color(1,.6,.4)},sunC:{value:new THREE.Color(1,.55,.3)},cloudC:{value:new THREE.Color(.95,.5,.45)},night:{value:0},cover:{value:0}};
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,
 vertexShader:'varying vec3 vd;void main(){vd=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
 fragmentShader:`varying vec3 vd;uniform vec3 sun,moon,top,hor,sunC,cloudC;uniform float t,night,cover;
 float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
 float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}
 void main(){vec3 d=normalize(vd);float y=max(d.y,0.),s=max(dot(d,sun),0.),m=max(dot(d,moon),0.);
  vec3 c=mix(hor,top,pow(y,.42));
  c+=sunC*(pow(s,6.)*.55+pow(s,700.)*8.)*(1.-cover*.8);
  if(d.y>0.){
   vec2 g=floor(d.xz/(d.y+.3)*260.);c+=vec3(step(.9965,h(g))*night*smoothstep(0.,.25,d.y)*(1.-cover));
   c+=(vec3(.9,.93,1.)*smoothstep(.99955,.9998,m)*1.6+vec3(.25,.3,.5)*pow(m,60.)*.35)*night*(1.-cover*.7);
   vec2 uv=d.xz/(d.y+.15)*1.4+vec2(t*.004,0.);float cl=smoothstep(.5-cover*.42,.85-cover*.3,fbm(uv));
   vec3 cc=(cloudC+sunC*.35*pow(s,3.))*(.75+.25*y);c=mix(c,cc,cl*(.75+cover*.22)*smoothstep(0.,.12,d.y));}
  else c=mix(hor*.75,hor*.3+vec3(.02,.05,.07),min(1.,-d.y*4.));
  gl_FragColor=vec4(c,1.);}`});
const sky=new THREE.Mesh(new THREE.SphereGeometry(900,32,16),skyMat);sky.frustumCulled=false;sky.renderOrder=-1;scene.add(sky);
const envScene=new THREE.Scene();envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50,32,16),skyMat));const pmrem=new THREE.PMREMGenerator(renderer);
function buildEnv(){const old=scene.environment;scene.environment=pmrem.fromScene(envScene,0,.1,200).texture;if(old)old.dispose()}
buildEnv();
const hemi=new THREE.HemisphereLight(0xffd9c0,0x40506a,.3);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffc49a,3);scene.add(sun,sun.target);
if(SHADOWS){sun.castShadow=true;const S=HIGH?70:50,sc=sun.shadow.camera;sun.shadow.mapSize.set(HIGH?2048:1024,HIGH?2048:1024);sc.left=sc.bottom=-S;sc.right=sc.top=S;sc.near=1;sc.far=500;sun.shadow.bias=-.0004;sun.shadow.normalBias=.04}

// ---------- textures ----------
function canvasTex(w,h,draw,srgb,rx,ry){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);
 t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(srgb)t.encoding=THREE.sRGBEncoding;if(rx)t.repeat.set(rx,ry||rx);return t}
function noise(g,w,h,n,a,lo,hi){for(let k=0;k<n;k++){const v=lo+Math.random()*(hi-lo)|0;g.fillStyle=`rgba(${v},${v},${v},${a})`;g.fillRect(Math.random()*w,Math.random()*h,1+Math.random()*3,1+Math.random()*3)}}
const asphalt=canvasTex(512,512,(g,w,h)=>{g.fillStyle='#4a4d52';g.fillRect(0,0,w,h);noise(g,w,h,22000,.35,20,120);noise(g,w,h,600,.25,130,170);
 g.strokeStyle='rgba(25,25,28,.5)';g.lineWidth=1.5;for(let k=0;k<6;k++){g.beginPath();let x=Math.random()*w,y=Math.random()*h;g.moveTo(x,y);for(let s=0;s<8;s++){x+=rnd(-30,30);y+=rnd(-30,30);g.lineTo(x,y)}g.stroke()}},true,(2*H+30)/10);
const pavers=canvasTex(256,256,(g,w,h)=>{g.fillStyle='#b4ada2';g.fillRect(0,0,w,h);noise(g,w,h,5000,.18,60,200);g.fillStyle='rgba(70,64,58,.55)';for(let k=0;k<=4;k++){g.fillRect(k*64-1,0,2,h);g.fillRect(0,k*64-1,w,2)}},true,SW);
const grass=canvasTex(256,256,(g,w,h)=>{g.fillStyle='#5f8f45';g.fillRect(0,0,w,h);for(let k=0;k<9000;k++){g.fillStyle=`hsl(${rnd(80,115)},${rnd(35,55)}%,${rnd(25,45)}%)`;g.fillRect(Math.random()*w,Math.random()*h,1,rnd(2,5))}},true,SW/2);
const gravel=canvasTex(256,256,(g,w,h)=>{g.fillStyle='#5b5e63';g.fillRect(0,0,w,h);noise(g,w,h,9000,.4,40,150)},true,4);
const waterN=canvasTex(256,256,(g,w,h)=>{const hs=new Float32Array(w*h),waves=[...Array(7)].map(()=>[rnd(1,6)|0,rnd(1,6)|0,rnd(0,6.3),rnd(.4,1)]);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0;for(const [a,b,p,m] of waves)s+=Math.sin((a*x+b*y)/w*6.283+p)*m;hs[y*w+x]=s}
 const im=g.createImageData(w,h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=hs[y*w+(x+1)%w]-hs[y*w+(x+w-1)%w],dy=hs[((y+1)%h)*w+x]-hs[((y+h-1)%h)*w+x],i=(y*w+x)*4;
  im.data[i]=128-dx*40;im.data[i+1]=128-dy*40;im.data[i+2]=255;im.data[i+3]=255}g.putImageData(im,0,0)},false,220);
const blobTex=canvasTex(64,64,g=>{const r=g.createRadialGradient(32,32,2,32,32,31);r.addColorStop(0,'rgba(0,0,0,.6)');r.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=r;g.fillRect(0,0,64,64)});
const blobGeo=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),blobMat=new THREE.MeshBasicMaterial({map:blobTex,transparent:true,depthWrite:false,opacity:SHADOWS?.55:1});
const blob=(sx,sz)=>{const m=new THREE.Mesh(blobGeo,blobMat);m.scale.set(sx,1,sz);m.position.y=.03;return m};
const std=(c,r=.8,m=0,o={})=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:r,metalness:m,envMapIntensity:.5},o));
const lam=c=>std(c,.85);
function mergeGeos(list){let n=0;const gs=list.map(g=>{g=g.index?g.toNonIndexed():g;n+=g.attributes.position.count;return g});
 const pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv=new Float32Array(n*2);let o=0;
 for(const g of gs){pos.set(g.attributes.position.array,o*3);nor.set(g.attributes.normal.array,o*3);if(g.attributes.uv)uv.set(g.attributes.uv.array,o*2);o+=g.attributes.position.count}
 let colA=null;if(gs.every(g=>g.attributes.color)){const col=new Float32Array(n*3);let q=0;for(const g of gs){col.set(g.attributes.color.array,q*3);q+=g.attributes.position.count}colA=new THREE.BufferAttribute(col,3)}
 const m=new THREE.BufferGeometry();if(colA)m.setAttribute('color',colA);m.setAttribute('position',new THREE.BufferAttribute(pos,3));m.setAttribute('normal',new THREE.BufferAttribute(nor,3));m.setAttribute('uv',new THREE.BufferAttribute(uv,2));return m}
const bx=(w,h,d,x,y,z)=>new THREE.BoxGeometry(w,h,d).translate(x,y,z);
function shadowy(m,cast=true,recv=true){m.castShadow=cast&&SHADOWS;m.receiveShadow=recv&&SHADOWS;return m}

// facades: colour, roughness/metalness and lit-window maps share one layout
function facade(base,glass){
 const mk=()=>{const c=document.createElement('canvas');c.width=256;c.height=512;return [c,c.getContext('2d')]};
 const [c1,g]=mk(),[c2,r]=mk(),[c3,e]=mk();
 e.fillStyle='#000';e.fillRect(0,0,256,512);
 if(glass){const gr=g.createLinearGradient(0,0,0,512);gr.addColorStop(0,base);gr.addColorStop(1,'#1d3340');g.fillStyle=gr;g.fillRect(0,0,256,512);
  r.fillStyle='rgb(0,28,235)';r.fillRect(0,0,256,512);
  for(let y=0;y<8;y++)for(let x=0;x<4;x++)if(Math.random()<.12){g.fillStyle='rgba(255,210,150,.55)';g.fillRect(x*64+4,y*64+4,56,56);e.fillStyle='#b8783a';e.fillRect(x*64+4,y*64+4,56,56)}
  g.fillStyle='#9aa4ab';r.fillStyle='rgb(0,90,255)';for(let k=0;k<=4;k++){g.fillRect(k*64-2,0,4,512);r.fillRect(k*64-2,0,4,512)}for(let k=0;k<=8;k++){g.fillRect(0,k*64-3,256,6);r.fillRect(0,k*64-3,256,6)}}
 else{g.fillStyle=base;g.fillRect(0,0,256,512);noise(g,256,512,7000,.12,40,220);
  r.fillStyle='rgb(0,232,0)';r.fillRect(0,0,256,512);
  for(let y=0;y<8;y++){g.fillStyle='rgba(0,0,0,.13)';g.fillRect(0,y*64+58,256,6);
   for(let x=0;x<4;x++){const X=x*64+12,Y=y*64+12,lit=Math.random()<.16;
    g.fillStyle='rgba(235,232,225,.9)';g.fillRect(X-3,Y-3,46,44);
    const gr=g.createLinearGradient(0,Y,0,Y+38);gr.addColorStop(0,lit?'#ffe0a8':'#5f7f9c');gr.addColorStop(1,lit?'#f2b26a':'#22384c');g.fillStyle=gr;g.fillRect(X,Y,40,38);
    g.fillStyle='rgba(230,228,220,.9)';g.fillRect(X+19,Y,2,38);
    r.fillStyle=lit?'rgb(0,160,0)':'rgb(0,25,200)';r.fillRect(X,Y,40,38);
    if(lit){e.fillStyle='#ffae55';e.fillRect(X,Y,40,38)}}}}
 const T=(c,s)=>{const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();if(s)t.encoding=THREE.sRGBEncoding;return t};
 const rm=T(c2);return new THREE.MeshStandardMaterial({map:T(c1,1),roughnessMap:rm,metalnessMap:rm,emissiveMap:T(c3,1),emissive:0xffffff,emissiveIntensity:.8,envMapIntensity:glass?1.1:.5})}

// ---------- city ----------
const concrete=std(0x9d968c,.9);
const ground=shadowy(new THREE.Mesh(new THREE.BoxGeometry(2*H+30,4,2*H+30),[concrete,concrete,std(0xffffff,.92,0,{map:asphalt}),concrete,concrete,concrete]),false);ground.position.y=-2;scene.add(ground);
const sea=new THREE.Mesh(new THREE.PlaneGeometry(4000,4000).rotateX(-Math.PI/2),std(0x0f4a5c,.12,.2,{normalMap:waterN,normalScale:new THREE.Vector2(.5,.5),envMapIntensity:1.2}));sea.position.y=-1.3;scene.add(sea);
// road markings, instanced per segment
{const seg=B-16,dum=new THREE.Object3D();
 const dashT=canvasTex(64,8,g=>{g.fillStyle='#f2efe6';g.fillRect(0,0,32,8)},true,seg/6,1);
 const zebT=canvasTex(8,64,g=>{g.fillStyle='#f2efe6';g.fillRect(0,0,8,32)},true,1,4);
 const mk=(w,d,mat,cnt)=>new THREE.InstancedMesh(new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2),mat,cnt);
 const dash=mk(seg,.2,std(0xffffff,.6,0,{map:dashT,transparent:true}),112),edge=mk(seg,.15,std(0xe7c34a,.6),224),zeb=mk(3.2,15,std(0xffffff,.6,0,{map:zebT,transparent:true}),224);
 let a=0,b=0,c=0;
 for(let i=0;i<=N;i++)for(let k=0;k<N;k++)for(const vert of [0,1]){
  const along=L(k)+B/2,line=L(i),put=(m,idx,off,u)=>{const x=vert?line+off:along+u,z=vert?along+u:line+off;dum.position.set(x,.025,z);dum.rotation.set(0,vert?Math.PI/2:0,0);dum.updateMatrix();m.setMatrixAt(idx,dum.matrix)};
  put(dash,a++,0,0);put(edge,b++,-.2,0);put(edge,b++,.2,0);put(zeb,c++,0,-seg/2+1.8);put(zeb,c++,0,seg/2-1.8)}
 dash.material.depthWrite=zeb.material.depthWrite=false;
 for(const m of [dash,edge,zeb]){m.receiveShadow=SHADOWS;scene.add(m)}}

const pal=['#d9a28a','#efd6b0','#86b5ad','#d8d2c4','#b98a9b','#93a7c4','#e3c47a','#bf6c5a'];
const sideMats=pal.map(c=>facade(c)),glassMats=['#2f5d73','#3b6f6a','#4a5f80'].map(c=>facade(c,true)),roofMat=std(0xffffff,.95,0,{map:gravel});
const roofProps=[];
function addBox(x,z,w,d,y0,h,sm){
 const g=new THREE.BoxGeometry(w,h,d),uv=g.attributes.uv;
 for(let f=0;f<6;f++){const sw=(f<2?d:w)/16,sh=h/24;for(let k=0;k<4;k++){const n=f*4+k;uv.setXY(n,uv.getX(n)*sw,uv.getY(n)*sh)}}
 const m=shadowy(new THREE.Mesh(g,[sm,sm,roofMat,roofMat,sm,sm]));m.position.set(x,y0+h/2,z);scene.add(m)}
const blds=[],garLots=[],houseLots=[];let curB=null;
function addBuilding(x,z,w,d,h,glass){
 h=Math.max(9,h);const sm=glass?pick(glassMats):pick(sideMats);
 if(h>42){const h1=Math.round(h*.6/3)*3;addBox(x,z,w,d,.3,h1,sm);addBox(x,z,w*.72,d*.72,.3+h1,h-h1,sm);roofProps.push([x,z,w*.72,d*.72,h+.3])}
 else{addBox(x,z,w,d,.3,h,sm);roofProps.push([x,z,w,d,h+.3])}
 rects.push({x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2,h:h+.3});if(curB)blds.push({x,z,w,d,h,cx:curB[0],cz:curB[1],big:curB[2]})}
const parks=new Set(['3,3','1,5','5,1']),m4=new THREE.Matrix4(),dum=new THREE.Object3D(),trees=[],lamps=[];
const curbs=new THREE.InstancedMesh(new THREE.BoxGeometry(SW*2,.3,SW*2),concrete,N*N);
const walks=new THREE.InstancedMesh(new THREE.BoxGeometry(SW*2-.5,.31,SW*2-.5),std(0xffffff,.9,0,{map:pavers}),N*N-parks.size);
const lawns=new THREE.InstancedMesh(new THREE.BoxGeometry(SW*2-.5,.31,SW*2-.5),std(0xffffff,1,0,{map:grass}),parks.size);
let ci=0,wi=0,li=0;const GAR=new Set();while(GAR.size<3){const i=Math.random()*N|0,j=Math.random()*N|0;if(!parks.has(i+','+j)&&Math.hypot(BC(i),BC(j))>60)GAR.add(i+','+j)}const HSE=new Set();while(HSE.size<4){const i=Math.random()*N|0,j=Math.random()*N|0,k=i+','+j;if(!parks.has(k)&&!GAR.has(k)&&Math.hypot(BC(i),BC(j))>90)HSE.add(k)}
for(let i=0;i<N;i++)for(let j=0;j<N;j++){
 const cx=BC(i),cz=BC(j),park=parks.has(i+','+j);
 m4.makeTranslation(cx,.15,cz);curbs.setMatrixAt(ci++,m4);m4.makeTranslation(cx,.155,cz);(park?lawns:walks).setMatrixAt(park?li++:wi++,m4);
 for(const s of [-13,13])for(const [ax,az] of D4)lamps.push([cx+(ax?ax*25.6:s),cz+(az?az*25.6:s),Math.atan2(ax,az)]);
 if(park){for(let k=0;k<12;k++)trees.push([cx+rnd(-21,21),cz+rnd(-21,21),0]);continue}
 const centre=Math.max(0,1-Math.hypot(cx,cz)/(H*1.25));
 const gar=GAR.has(i+','+j),hs=HSE.has(i+','+j),gl=gar||hs?[pick([-11,11]),pick([-11,11])]:null;if(gar)garLots.push({cx,cz,ox:gl[0],oz:gl[1]});if(hs)houseLots.push({cx,cz,ox:gl[0],oz:gl[1]});
 curB=[cx,cz,1];if(!gar&&!hs&&Math.random()<.2)addBuilding(cx,cz,rnd(34,42),rnd(34,42),rnd(14,28)+centre*rnd(30,90),centre>.45&&Math.random()<.7);
 else for(const ox of [-11,11])for(const oz of [-11,11])if(!gl||gl[0]!==ox||gl[1]!==oz)curB=[cx,cz,0],addBuilding(cx+ox,cz+oz,rnd(12,19),rnd(12,19),rnd(9,18)+centre*rnd(8,60),centre>.5&&Math.random()<.35);
}
for(const m of [curbs,walks,lawns]){shadowy(m,false);scene.add(m)}
curB=null;
// ---------- paint garages and shops ----------
const garages=[],shops=[];
for(const G0 of garLots){const {cx,cz,ox,oz}=G0,sx=Math.sign(ox),gx=cx+ox,gz=cz+oz,D=14,Wd=11,Ht=5.6,th=.4;
 for(let k=lamps.length-1;k>=0;k--){const [lx,lz]=lamps[k];if(Math.sign(lx-cx)===sx&&Math.abs(lx-cx)>20&&Math.abs(lz-gz)<8)lamps.splice(k,1)}
 const wallM=std(0xd9d3c7,.85),back=gx-sx*D/2,front=gx+sx*D/2,parts=[];
 parts.push(bx(th,Ht,Wd,back,.3+Ht/2,gz));for(const s of [-1,1])parts.push(bx(D,Ht,th,gx,.3+Ht/2,gz+s*Wd/2));
 parts.push(bx(D+.4,.35,Wd+.4,gx,.3+Ht+.17,gz),bx(.5,1.2,Wd,front,.3+Ht-.6,gz));
 const m=shadowy(new THREE.Mesh(mergeGeos(parts),wallM));scene.add(m);
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(Wd-.6,1.05),new THREE.MeshBasicMaterial({map:canvasTex(512,64,g=>{g.fillStyle='#e8b923';g.fillRect(0,0,512,64);g.fillStyle='#1b1b1b';for(let x=-40;x<512;x+=40){g.beginPath();g.moveTo(x,64);g.lineTo(x+20,64);g.lineTo(x+40,52);g.lineTo(x+20,52);g.fill()}
  g.font='bold 40px "Russo One",Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('АВТОПОКРАСКА',256,28)},true)}));
 sign.rotation.y=sx>0?Math.PI/2:-Math.PI/2;sign.position.set(front+sx*.27,.3+Ht-.6,gz);scene.add(sign);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(D-1,Wd-1.2).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:canvasTex(256,192,g=>{g.fillStyle='#3a3d42';g.fillRect(0,0,256,192);g.strokeStyle='#ffd23f';g.lineWidth=8;g.setLineDash([22,14]);g.strokeRect(20,20,216,152);g.setLineDash([]);
  g.fillStyle='rgba(255,210,63,.85)';g.font='bold 34px Arial';g.textAlign='center';g.fillText('$250',128,108)},true)}));
 floor.position.set(gx,.33,gz);scene.add(floor);
 const lamp=new THREE.Mesh(bx(D-2,.08,.5,gx,.3+Ht-.05,gz),new THREE.MeshBasicMaterial({color:0xfff4d6}));scene.add(lamp);
 rects.push({x0:back-th/2,x1:back+th/2,z0:gz-Wd/2,z1:gz+Wd/2,h:Ht+.3});
 for(const s of [-1,1])rects.push({x0:gx-D/2,x1:gx+D/2,z0:gz+s*Wd/2-th/2,z1:gz+s*Wd/2+th/2,h:Ht+.3});
 garages.push({gx,gz,sx,lock:false})}
{const KIND={gun:['ОРУЖИЕ','#2f343b','#ff5a4d','О'],pharm:['АПТЕКА','#18884a','#ffffff','А'],cafe:['КАФЕ','#7a3f22','#ffd8a8','К'],clothes:['ОДЕЖДА','#5b3590','#f2e6ff','Д'],cars:['АВТОСАЛОН','#123f70','#ffffff','С']};
 const DECOR=[['ПРОДУКТЫ','#2c6e3f'],['ЦВЕТЫ','#c2416d'],['ЭЛЕКТРОНИКА','#1d2f4f'],['ПИЦЦА','#b8321f'],['БУРГЕРЫ','#d77a14'],['КНИГИ','#4b3a2a'],['ПЕКАРНЯ','#a8743a'],['САЛОН СВЯЗИ','#2363b8'],['БАР','#3b1730'],['ОБУВЬ','#3f4d5a'],['СУШИ','#20262e']];
 const ROWS=[...Object.keys(KIND).map(k=>[KIND[k][0],KIND[k][1],KIND[k][2]]),...DECOR.map(d=>[d[0],d[1],'#ffffff'])],R=ROWS.length;
 const atlas=canvasTex(512,64*R,g=>{ROWS.forEach(([n,bg,fg],k)=>{const y=k*64;g.fillStyle=bg;g.fillRect(0,y,512,64);g.fillStyle='rgba(255,255,255,.15)';g.fillRect(0,y,512,4);g.fillStyle=fg;
  g.font='bold 40px "Russo One",Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';const w=g.measureText(n).width;g.save();g.translate(256,y+34);if(w>470)g.scale(470/w,1);g.fillText(n,0,0);g.restore()})},true);
 const winTex=canvasTex(256,128,g=>{const gr=g.createLinearGradient(0,0,0,128);gr.addColorStop(0,'#fff1cf');gr.addColorStop(1,'#c99a62');g.fillStyle=gr;g.fillRect(0,0,256,128);
  for(let r=0;r<3;r++){g.fillStyle='#6b4e33';g.fillRect(0,30+r*34,256,5);for(let x=4;x<252;x+=rnd(10,22)){g.fillStyle=`hsl(${Math.random()*360|0},55%,${45+Math.random()*25|0}%)`;g.fillRect(x,30+r*34-rnd(10,24),rnd(6,14),24)}}
  g.fillStyle='rgba(255,255,255,.25)';g.beginPath();g.moveTo(0,0);g.lineTo(90,0);g.lineTo(30,128);g.lineTo(0,128);g.fill();g.fillStyle='#22252a';for(const x of [0,84,170,252])g.fillRect(x,0,4,128);g.fillRect(0,0,256,4);g.fillRect(0,124,256,4)},true);
 const faces=[];
 for(const b of blds){const opts=b.big?[[1,0],[-1,0],[0,1],[0,-1]]:[[Math.sign(b.x-b.cx),0],[0,Math.sign(b.z-b.cz)]];
  for(const [nx,nz] of opts){if(Math.random()>.5)continue;const len=nx?b.d:b.w;if(len<9)continue;
   const wx=b.x+nx*b.w/2,wz=b.z+nz*b.d/2;if(garages.some(g=>Math.hypot(g.gx-wx,g.gz-wz)<12))continue;faces.push({wx,wz,nx,nz,len,cx:b.cx,cz:b.cz})}}
 for(let i=faces.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[faces[i],faces[j]]=[faces[j],faces[i]]}
 const want=['gun','gun','gun','pharm','pharm','pharm','cafe','cafe','cafe','clothes','clothes','cars'];
 const signs=[],wins=[],doors=[],awn=[];
 faces.forEach((f,i)=>{const kind=want[i]||null,row=kind?Object.keys(KIND).indexOf(kind):5+(Math.random()*DECOR.length|0),sw=Math.min(f.len-2,8.5),a=Math.atan2(f.nx,f.nz);
  const put=(geo,y,off)=>geo.rotateY(a).translate(f.wx+f.nx*off,y,f.wz+f.nz*off);
  const s=new THREE.PlaneGeometry(sw,.9),uv=s.attributes.uv;for(let k=0;k<uv.count;k++)uv.setY(k,1-(row+1)/R+uv.getY(k)/R);signs.push(put(s,3.55,.08));
  wins.push(put(new THREE.PlaneGeometry(sw,2.3),1.6,.05));
  doors.push(put(new THREE.PlaneGeometry(1.25,2.35).translate(sw/2-1.1,0,0),1.5,.08));
  const ac=row<5?ROWS[row][1]:pick(['#b8321f','#2c6e3f','#1d4f8f','#e0a21b','#f2f2ee','#7a2a5a']);
  const aw=new THREE.BoxGeometry(sw+.2,.08,1.5).rotateX(.38).translate(0,0,.72);awn.push(put(tint(aw,new THREE.Color(ac).getHex()),3.05,0));
  if(kind){const dx=f.wx+f.nx*1.7+f.nz*(sw/2-1.1),dz=f.wz+f.nz*1.7-f.nx*(sw/2-1.1);
   const ring=new THREE.Mesh(new THREE.RingGeometry(.7,.95,28).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:KIND[kind][2]==='#ffffff'?0x8ff0ff:new THREE.Color(KIND[kind][2]).getHex(),transparent:true,opacity:.85,toneMapped:false}));ring.position.set(dx,.36,dz);scene.add(ring);
   shops.push({kind,name:KIND[kind][0],letter:KIND[kind][3],col:KIND[kind][2]==='#ffffff'?'#8ff0ff':KIND[kind][2],x:dx,z:dz,ring,...f})}});
 const mk=(list,mat)=>{if(!list.length)return;const m=new THREE.Mesh(mergeGeos(list),mat);m.receiveShadow=SHADOWS;scene.add(m)};
 mk(signs,new THREE.MeshBasicMaterial({map:atlas}));mk(wins,new THREE.MeshBasicMaterial({map:winTex,color:0xd8d8d8}));mk(doors,std(0x1c2a33,.15,.6,{envMapIntensity:1.2}));
 if(awn.length){const m=shadowy(new THREE.Mesh(mergeGeos(awn),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85})),true,false);scene.add(m)}}
// ---------- houses for sale ----------
const houses=[],HPRICE=[2500,6000,12000,25000];
let homeData={};try{homeData=JSON.parse(ZS.getItem('zn.homes'))||{}}catch(e){}
const saveHomes=()=>{try{ZS.setItem('zn.homes',JSON.stringify(homeData))}catch(e){}};
houseLots.forEach((Lt,id)=>{const {cx,cz,ox,oz}=Lt,sx=Math.sign(ox),gx=cx+ox,gz=cz+oz,big=id>=2,Dp=big?12:9,Wd=big?15:12,Ht=big?7.5:5.6,hx=gx-sx*2;
 for(let k=lamps.length-1;k>=0;k--){const [lx,lz]=lamps[k];if(Math.sign(lx-cx)===sx&&Math.abs(lx-cx)>20&&Math.abs(lz-gz)<5)lamps.splice(k,1)}
 const wallM=std([0xf1e6d2,0xe8d5c0,0xdfe7ea,0xf4efe6][id],.85),roofM=std([0x8a3b2b,0x5b5f66,0x3f4a5a,0x2d2f33][id],.7),trim=std(0xffffff,.6),glassH=std(0x26384a,.1,.6,{envMapIntensity:1.4});
 const walls=shadowy(new THREE.Mesh(new THREE.BoxGeometry(Dp,Ht,Wd).translate(hx,.3+Ht/2,gz),wallM));scene.add(walls);
 const rg=new THREE.CylinderGeometry(.01,Dp*.62,2.6,4,1).rotateY(Math.PI/4).scale(1,1,Wd/Dp*1.05).translate(hx,.3+Ht+1.3,gz);if(!big){const r=shadowy(new THREE.Mesh(rg,roofM));scene.add(r)}
 else{scene.add(shadowy(new THREE.Mesh(bx(Dp+.8,.4,Wd+.8,hx,.3+Ht+.2,gz),roofM)),shadowy(new THREE.Mesh(bx(Dp*.55,3,Wd*.5,hx-sx*1.5,.3+Ht+1.9,gz-2),wallM)))}
 const fx0=hx+sx*(Dp/2+.03),a=sx>0?Math.PI/2:-Math.PI/2,pl=(w,h,y,z,m)=>{const p=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m);p.rotation.y=a;p.position.set(fx0,y,z);scene.add(p);return p};
 pl(1.3,2.4,1.5,gz-2,std(0x5a3a22,.6));pl(3.6,2.6,1.6,gz+3.2,std(0xcfd3d6,.5,.4));
 for(const z of [gz-Wd/2+1.6,gz+.2])pl(1.8,1.3,Ht*.72+.3,z,glassH);if(big)for(const z of [gz-Wd/2+1.6,gz+.2,gz+3.4])pl(1.8,1.3,2.2,z===gz+3.4?gz+6:z,glassH);
 scene.add(new THREE.Mesh(bx(.15,.6,Wd,gx+sx*8.6,.6,gz),trim));
 rects.push({x0:hx-Dp/2,x1:hx+Dp/2,z0:gz-Wd/2,z1:gz+Wd/2,h:Ht+.3});
 const door={x:fx0+sx*1.6,z:gz-2},spot={x:cx+sx*29.4,z:gz+1};
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(3,1.1),new THREE.MeshBasicMaterial({map:canvasTex(256,96,g=>{g.fillStyle='#c0182a';g.fillRect(0,0,256,96);g.fillStyle='#fff';g.font='bold 34px "Russo One",Arial,sans-serif';g.textAlign='center';g.fillText('ПРОДАЁТСЯ',128,42);g.font='bold 30px Rubik,Arial';g.fillText('$'+HPRICE[id].toLocaleString('ru-RU'),128,82)},true),side:THREE.DoubleSide}));
 sign.rotation.y=a;sign.position.set(gx+sx*8.7,2.1,gz+4.5);scene.add(sign);
 const ring=new THREE.Mesh(new THREE.RingGeometry(.7,.95,28).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0x5fe08a,transparent:true,opacity:.85,toneMapped:false}));ring.position.set(door.x,.36,door.z);scene.add(ring);
 const pad=new THREE.Mesh(new THREE.PlaneGeometry(2.6,5.6).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0x5fe08a,transparent:true,opacity:.35,depthWrite:false}));pad.position.set(spot.x,.03,spot.z);pad.visible=false;scene.add(pad);
 const h={id,kind:'house',price:HPRICE[id],title:'Дом №'+(id+1),x:door.x,z:door.z,spot,sign,pad,ring,letter:'⌂',col:'#ffffff',owned:!!homeData[id],nx:sx,nz:0,cx,cz,wx:fx0,wz:gz};
 houses.push(h);shops.push(h)});
function homeRefresh(){for(const h of houses){h.owned=!!homeData[h.id];h.sign.visible=!h.owned;h.pad.visible=h.owned;h.col=h.owned?'#5fe08a':'#ffffff'}}
homeRefresh();
function homeOf(){return houses.find(h=>h.owned)}
function parkAtHome(h,type,col){for(const v of [...vehicles])if(v!==P.car&&Math.hypot(v.p.x-h.spot.x,v.p.z-h.spot.z)<4)removeCar(v);const v=makeCar('parked',h.spot.x,h.spot.z,0,type,col);v.owned=true;homeData[h.id].car=[type,col];saveHomes();return v}
function homeStep(){const v=P.car;for(const h of houses){if(!h.owned)continue;const inside=v&&!P.dead&&!v.dead&&Math.hypot(v.p.x-h.spot.x,v.p.z-h.spot.z)<2.5;
 if(!inside){h.lock=false;continue}if(h.lock||Math.abs(v.speed)>2)continue;h.lock=true;homeData[h.id].car=[v.type,v.col];v.owned=true;saveHomes();banner('Машина сохранена у дома','#5fe08a')}}
// rooftop units
{const n=roofProps.length*2,ac=shadowy(new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),std(0xb9bcc0,.6,.4),n));let k=0;
 for(const [x,z,w,d,y] of roofProps)for(let q=0;q<2;q++){dum.position.set(x+rnd(-w/3,w/3),y+.6,z+rnd(-d/3,d/3));dum.scale.set(rnd(1.5,3.5),rnd(1,2),rnd(1.5,3));dum.rotation.set(0,0,0);dum.updateMatrix();ac.setMatrixAt(k++,dum.matrix)}scene.add(ac)}
// street lamps
{const pole=shadowy(new THREE.InstancedMesh(mergeGeos([new THREE.CylinderGeometry(.07,.11,6.5,6).translate(0,3.25,0),bx(.08,.08,1.6,0,6.4,.75)]),std(0x30343a,.5,.6),lamps.length),true,false);
 const head=new THREE.InstancedMesh(bx(.35,.12,.6,0,6.35,1.5),new THREE.MeshBasicMaterial({color:0xffe2a8}),lamps.length);
 lamps.forEach(([x,z,a],k)=>{dum.position.set(x,.3,z);dum.rotation.set(0,a+Math.PI,0);dum.scale.set(1,1,1);dum.updateMatrix();pole.setMatrixAt(k,dum.matrix);head.setMatrixAt(k,dum.matrix);rects.push({x0:x-.2,x1:x+.2,z0:z-.2,z1:z+.2})});scene.add(pole,head)}
// trees and palms
for(let k=0;k<30;k++){const s=rnd(-H,H),e=pick([-1,1])*(H+11);trees.push(Math.random()<.5?[s,e,1]:[e,s,1])}
for(let k=trees.length-1;k>=0;k--)for(const [px,pz] of [[BC(3),BC(3)],[BC(1),BC(5)]])if(Math.hypot(trees[k][0]-px,trees[k][1]-pz)<10){trees.splice(k,1);break}
{const tr=shadowy(new THREE.InstancedMesh(new THREE.CylinderGeometry(.2,.35,1,6).translate(0,.5,0),std(0x6e5139,.9),trees.length),true,false);
 const crown=shadowy(new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),std(0xffffff,.85),trees.length*2),true,false);
 const palms=trees.filter(t=>t[2]),frond=shadowy(new THREE.InstancedMesh(new THREE.ConeGeometry(.5,4,4).rotateX(Math.PI/2).translate(0,0,2).scale(1,.15,1),std(0x4f8a3c,.8,0,{side:THREE.DoubleSide}),palms.length*7),true,false);
 const col=new THREE.Color();let c=0,f=0;
 trees.forEach(([x,z,palm],k)=>{const y=palm?0:.3,ht=palm?rnd(6,8):rnd(2.5,3.5);dum.rotation.set(0,0,palm?rnd(-.12,.12):0);dum.position.set(x,y,z);dum.scale.set(1,ht,1);dum.updateMatrix();tr.setMatrixAt(k,dum.matrix);
  rects.push({x0:x-.4,x1:x+.4,z0:z-.4,z1:z+.4});
  if(palm){for(let q=0;q<7;q++){dum.position.set(x,y+ht,z);dum.rotation.set(rnd(.25,.6),q/7*6.28+rnd(0,.5),0,'YXZ');dum.scale.set(1,1,rnd(.8,1.1));dum.updateMatrix();frond.setMatrixAt(f++,dum.matrix)}
   for(let q=0;q<2;q++){dum.scale.set(0,0,0);dum.updateMatrix();crown.setMatrixAt(c,dum.matrix);crown.setColorAt(c++,col.set(0x4a7d3b))}}
  else for(let q=0;q<2;q++){const s=rnd(1.8,2.8);dum.rotation.set(0,0,0);dum.position.set(x+rnd(-.6,.6),y+ht+s*.6+q*1.2,z+rnd(-.6,.6));dum.scale.set(s,s*.85,s);dum.updateMatrix();crown.setMatrixAt(c,dum.matrix);crown.setColorAt(c++,col.setHSL(rnd(.22,.32),rnd(.35,.55),rnd(.22,.34)))}});
 scene.add(tr,crown,frond)}

function groundY(x,z){const i=Math.floor((x+H)/B),j=Math.floor((z+H)/B);if(i<0||j<0||i>=N||j>=N)return 0;return Math.abs(x-BC(i))<SW&&Math.abs(z-BC(j))<SW?.3:0}
function rectPos(cx,cz,h,s){const P=8*h;s=((s%P)+P)%P;const sd=Math.floor(s/(2*h)),u=s-sd*2*h-h;
 return sd===0?[cx+u,cz-h,1,0]:sd===1?[cx+h,cz+u,0,1]:sd===2?[cx-u,cz+h,-1,0]:[cx-h,cz-u,0,-1]}
const randSide=()=>rectPos(BC(Math.random()*N|0),BC(Math.random()*N|0),WALK+2,rnd(0,999));

// ---------- collisions ----------
function pushRect(p,r,R){
 if(p.x<R.x0-r||p.x>R.x1+r||p.z<R.z0-r||p.z>R.z1+r)return false;
 const cx=clamp(p.x,R.x0,R.x1),cz=clamp(p.z,R.z0,R.z1),dx=p.x-cx,dz=p.z-cz,d2=dx*dx+dz*dz;
 if(d2>=r*r)return false;
 if(d2>1e-6){const d=Math.sqrt(d2);p.x+=dx/d*(r-d);p.z+=dz/d*(r-d)}
 else{const a=p.x-R.x0,b=R.x1-p.x,c=p.z-R.z0,e=R.z1-p.z,m=Math.min(a,b,c,e);
  if(m===a)p.x=R.x0-r;else if(m===b)p.x=R.x1+r;else if(m===c)p.z=R.z0-r;else p.z=R.z1+r}
 return true}
function bound(p){const e=H+9;if(Math.abs(p.x)<=e&&Math.abs(p.z)<=e)return;if(p.x>H&&p.x<=AX0+6&&Math.abs(p.z-BRZ)<=5.6)return;if(p.x>=AX0+3&&p.x<=AX1-3&&Math.abs(p.z)<=AZ-3)return;
 const c=[[clamp(p.x,-e,e),clamp(p.z,-e,e)],[clamp(p.x,H,AX0+6),clamp(p.z,BRZ-5.6,BRZ+5.6)],[clamp(p.x,AX0+3,AX1-3),clamp(p.z,-AZ+3,AZ-3)]];let b=c[0],bd=1e9;for(const q of c){const d=(q[0]-p.x)**2+(q[1]-p.z)**2;if(d<bd){bd=d;b=q}}p.x=b[0];p.z=b[1]}
function collideCarWorld(v){let hit=false;const f=fwd(v.heading),o=v.hl-v.hw;
 for(const s of [o,-o]){const c={x:v.p.x+f[0]*s,z:v.p.z+f[1]*s},ox=c.x,oz=c.z;for(const R of rects)if(pushRect(c,v.hw+.1,R))hit=true;v.p.x+=c.x-ox;v.p.z+=c.z-oz}
 bound(v.p);return hit}
function collideCars(v,list){let hit=null;const f=fwd(v.heading);
 for(const o of list){if(o===v)continue;const dx0=o.p.x-v.p.x,dz0=o.p.z-v.p.z;if(dx0*dx0+dz0*dz0>49)continue;const g=fwd(o.heading),rr=v.hw+o.hw+.2;
  for(const a of [v.hl-v.hw,v.hw-v.hl])for(const b of [o.hl-o.hw,o.hw-o.hl]){const ax=v.p.x+f[0]*a,az=v.p.z+f[1]*a,bx=o.p.x+g[0]*b,bz=o.p.z+g[1]*b;
   let dx=ax-bx,dz=az-bz;const d=Math.hypot(dx,dz)||.01;if(d<rr){const k=(rr-d)/d,mine=o.kind==='traffic'?1:.5;
    v.p.x+=dx*k*mine;v.p.z+=dz*k*mine;if(mine<1){o.p.x-=dx*k*.5;o.p.z-=dz*k*.5}hit=o}}}
 return hit}
function pushFromCar(p,r,v){const c=Math.cos(v.heading),s=Math.sin(v.heading),dx=p.x-v.p.x,dz=p.z-v.p.z;
 const lx=dx*c-dz*s,lf=-dx*s-dz*c,ex=v.hw+r,ef=v.hl+r;if(Math.abs(lx)>=ex||Math.abs(lf)>=ef)return;
 const px=ex-Math.abs(lx),pf=ef-Math.abs(lf);
 if(px<pf){const k=Math.sign(lx)*px;p.x+=c*k;p.z-=s*k}else{const k=Math.sign(lf)*pf;p.x-=s*k;p.z-=c*k}}

// ---------- vehicles ----------
const CT={
 sedan:{L:4.8,W:1.86,clear:.28,wr:.36,wb:1.42,hood:.86,belt:1.0,roof:1.46,ws:1.0,rf:.08,rb:-.92,rs:-1.4,trunk:1.0,doors:4},
 hatch:{L:4.15,W:1.8,clear:.28,wr:.35,wb:1.3,hood:.84,belt:.98,roof:1.5,ws:.88,rf:0,rb:-1.55,rs:-1.88,trunk:0,doors:4},
 suv:{L:4.85,W:1.96,clear:.42,wr:.43,wb:1.46,hood:1.04,belt:1.18,roof:1.82,ws:1.17,rf:.5,rb:-1.96,rs:-2.17,trunk:0,doors:4,rails:1},
 sport:{L:4.5,W:1.97,clear:.18,wr:.36,wb:1.38,hood:.7,belt:.84,roof:1.2,ws:.8,rf:-.28,rb:-1.0,rs:-1.66,trunk:.86,doors:2,wing:1}};
const carCache={},CSEG=HIGH?14:10;
function carGeo(type){
 if(carCache[type])return carCache[type];const t=CT[type],hl=t.L/2,c=t.clear,ar=t.wr+.07,W=t.W;
 const ext=(shape,width,bev,bs)=>new THREE.ExtrudeGeometry(shape,{depth:width-2*bev,bevelEnabled:true,bevelThickness:bev,bevelSize:bev*.8,bevelSegments:bs||(HIGH?6:4),curveSegments:CSEG}).translate(0,0,-(width-2*bev)/2).rotateY(Math.PI/2);
 const bs=.104;
 const sh=(()=>{const hl=t.L/2-bs,c=t.clear+bs,ar=t.wr+.07+bs,hood=t.hood-bs,belt=t.belt-bs,trunk=t.trunk?t.trunk-bs:0,s=new THREE.Shape();s.moveTo(-hl+.2,c);
 s.lineTo(-t.wb-ar,c);s.absarc(-t.wb,t.wr,ar,Math.PI,0,true);s.lineTo(-t.wb+ar,c);s.lineTo(t.wb-ar,c);s.absarc(t.wb,t.wr,ar,Math.PI,0,true);s.lineTo(t.wb+ar,c);s.lineTo(hl-.2,c);
 s.quadraticCurveTo(hl,c,hl,c+.15);s.lineTo(hl+.02,hood-.2);s.quadraticCurveTo(hl+.01,hood-.02,hl-.4,hood);s.quadraticCurveTo(t.ws+.3,hood+.1,t.ws,hood+.1);s.lineTo(t.ws-.06,belt);s.lineTo(t.rs,belt);
 if(trunk){s.lineTo(t.rs-.15,trunk);s.quadraticCurveTo(-hl+.1,trunk+.02,-hl+.02,trunk-.12);s.lineTo(-hl,trunk-.25)}else{s.lineTo(-hl+.06,belt-.02);s.quadraticCurveTo(-hl,belt-.04,-hl,belt-.25)}
 s.lineTo(-hl,c+.15);s.quadraticCurveTo(-hl,c,-hl+.2,c);return s})();
 // body taper: tumblehome near the top, rounded corners in plan view
 const taper=(geo,y0,y1,amt,ends)=>{const p=geo.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);let f=1-amt*Math.pow(clamp((y-y0)/(y1-y0),0,1),2);
  if(ends){const e=clamp((Math.abs(z)-(hl-.7))/.7,0,1);f*=1-.13*e*e}p.setX(i,x*f)}geo.computeVertexNormals();return geo};
 const gs=new THREE.Shape();gs.moveTo(t.ws-.04,t.belt-.02);gs.quadraticCurveTo(t.rf+.35,t.roof-.12,t.rf+.05,t.roof-.01);gs.lineTo(t.rb+.15,t.roof);gs.quadraticCurveTo(t.rb-.08,t.roof-.03,t.rb-.15,t.roof-.12);gs.lineTo(t.rs,t.belt-.02);gs.lineTo(t.ws-.04,t.belt-.02);
 const rs=new THREE.Shape();rs.moveTo(t.rf-.02,t.roof-.02);rs.lineTo(t.rb+.12,t.roof-.02);rs.quadraticCurveTo(t.rb,t.roof+.02,t.rb+.14,t.roof+.04);rs.lineTo(t.rf-.05,t.roof+.04);
 const top=t.trunk||t.belt,Z=x=>-x; // shape x -> local z
 // trim: grille, lower bumper intake, side skirts, arch liners, mirrors, pillars, window frames
 const trim=[bx(W*.5,.18,.06,0,t.hood-.36,-hl-.02),bx(W*.74,.12,.06,0,c+.2,-hl-.02),bx(W*.8,.1,.05,0,c+.17,hl-.01),bx(W+.03,.09,2*(t.wb-ar)-.12,0,c+.05,0)];
 for(const sx of [-1,1]){for(const u of [-t.wb,t.wb])trim.push(bx(W-.4,ar*.8,ar*2,0,t.wr+ar*.4,-u));
  
  trim.push(bx(.06,(t.roof-t.belt)*.92,.07,sx*(W/2-.2),(t.roof+t.belt)/2,Z(t.rf-.25)));}
 // mirrors (paint caps go in body list)
 const mir=[];for(const sx of [-1,1]){mir.push(new THREE.SphereGeometry(.12,10,8).scale(.9,.7,1.1).translate(sx*(W/2+.1),t.belt+.1,Z(t.ws-.22)));trim.push(bx(.16,.04,.06,sx*(W/2+.02),t.belt+.04,Z(t.ws-.2)))}
 // lights
 const head=[],tail=[bx(W-.4,.05,.05,0,top-.12,hl+.01)],liv=[];
 for(const sx of [-1,1]){
  head.push(new THREE.SphereGeometry(.2,14,8).scale(1.35,.45,.35).translate(sx*(W/2-.38),t.hood-.13,-hl+.08));
  head.push(bx(.5,.025,.04,sx*(W/2-.4),t.hood-.22,-hl+.02));
  tail.push(new THREE.SphereGeometry(.2,12,8).scale(1.35,.55,.25).translate(sx*(W/2-.34),top-.17,hl-.035));
  liv.push(bx(.03,.2,t.L*.62,sx*(W/2+.07),(c+t.belt)/2,0))}
 // details: door seams (dark), chrome handles, exhaust, plates
 const seam=[],chrome=[],door=[];
 const fd=Math.min(t.ws-.12,t.wb-ar-.08),bp=t.rf-.42,rd=t.doors===4?-t.wb+ar+.1:null,hY=(c+t.belt)/2+.12,dh=t.belt-c-.1;
 door.push(fd,t.doors===4?bp:null,t.doors===4?rd:bp);
 for(const sx of [-1,1]){for(const x of door)if(x!=null)seam.push(bx(.012,dh,.014,sx*(W/2+.012),c+.07+dh/2,Z(x)));
  chrome.push(bx(.03,.035,.18,sx*(W/2+.02),hY,Z(fd-.42)));if(t.doors===4)chrome.push(bx(.03,.035,.18,sx*(W/2+.02),hY,Z(bp-.42)));
  chrome.push(bx(.035,.02,(t.ws-t.rs)*.9,sx*(W/2*.92-.03),t.belt+.01,Z((t.ws+t.rs)/2)))}
 for(const sx of type==='sport'?[-.35,.35]:[.55])chrome.push(new THREE.CylinderGeometry(.045,.05,.22,10).rotateX(Math.PI/2).translate(sx*W/2,c+.1,hl+.02));
 chrome.push(bx(W*.5+.04,.02,.07,0,t.hood-.26,-hl-.015),bx(W*.5+.04,.02,.07,0,t.hood-.46,-hl-.015));
 if(t.rails)for(const sx of [-1,1])trim.push(bx(.05,.06,(t.rf-t.rb)+.3,sx*(W/2-.22),t.roof+.07,Z((t.rf+t.rb)/2)));
 const body=[taper(ext(sh,W,.13),c+.3,t.belt,.08,1),taper(ext(rs,W-.36,.03,3),t.belt,t.roof,.18),...mir];
 if(t.wing){body.push(bx(W*.86,.04,.28,0,t.trunk+.26,Z(-hl+.22)));for(const sx of [-.3,.3])trim.push(bx(.04,.22,.1,sx*W,t.trunk+.12,Z(-hl+.22)))}
 // interior
 const intr=[bx(W-.36,.24,.4,0,t.belt-.12,Z(t.ws-.28)),bx(W-.3,.06,(t.ws-t.rs)*.95,0,c+.32,Z((t.ws+t.rs)/2))];
 const fs=t.rf-.45;for(const sx of [-1,1]){intr.push(bx(.5,.14,.5,sx*.4,t.belt-.38,Z(fs)),bx(.48,.62,.12,sx*.4,t.belt-.06,Z(fs-.28)),bx(.26,.14,.08,sx*.4,t.belt+.32,Z(fs-.3)))}
 if(t.doors===4){const r=Math.max(t.rs+.5,fs-1.0);intr.push(bx(W-.5,.14,.5,0,t.belt-.38,Z(r)),bx(W-.5,.58,.12,0,t.belt-.08,Z(r-.28)))}
 intr.push(new THREE.TorusGeometry(.17,.025,6,18).rotateX(-1.1).translate(-.4,t.belt+.06,Z(t.ws-.55)));
 const rimR=t.wr*.66,tp=[[rimR,-.13],[t.wr-.05,-.135],[t.wr-.01,-.1],[t.wr,-.04],[t.wr,.04],[t.wr-.01,.1],[t.wr-.05,.135],[rimR,.13]].map(([x,y])=>new THREE.Vector2(x,y));
 const r=carCache[type]={t,body:mergeGeos(body),glass:taper(ext(gs,W-.24,.05,3),t.belt,t.roof,.18),trim:mergeGeos(trim),head:mergeGeos(head),tail:mergeGeos(tail),liv:mergeGeos(liv),
  seam:mergeGeos(seam),chrome:mergeGeos(chrome),intr:mergeGeos(intr),
  plate:new THREE.PlaneGeometry(.52,.12),
  tire:new THREE.LatheGeometry(tp,HIGH?28:20).rotateZ(Math.PI/2),rim:new THREE.CylinderGeometry(rimR,rimR,.2,HIGH?28:20).rotateZ(Math.PI/2),
  disc:new THREE.CylinderGeometry(rimR*.8,rimR*.8,.04,16).rotateZ(Math.PI/2)};return r}
const rimTex=canvasTex(256,256,g=>{const c=128;g.fillStyle='#161616';g.fillRect(0,0,256,256);
 const gr=g.createRadialGradient(c-20,c-20,10,c,c,124);gr.addColorStop(0,'#f4f6f8');gr.addColorStop(1,'#7d838b');g.fillStyle=gr;g.beginPath();g.arc(c,c,124,0,7);g.fill();
 g.strokeStyle='#4d5257';g.lineWidth=4;g.beginPath();g.arc(c,c,118,0,7);g.stroke();
 g.fillStyle='#1c1f23';for(let k=0;k<5;k++){const a=k*1.2566+.63;g.beginPath();g.moveTo(c+Math.cos(a-.28)*34,c+Math.sin(a-.28)*34);g.arc(c,c,110,a-.42,a+.42);g.lineTo(c+Math.cos(a+.28)*34,c+Math.sin(a+.28)*34);g.closePath();g.fill()}
 g.fillStyle='#8f2020';g.fillRect(c+60,c-14,28,28);
 g.fillStyle='#b0b4ba';g.beginPath();g.arc(c,c,24,0,7);g.fill();g.fillStyle='#2a2d31';for(let k=0;k<5;k++){const a=k*1.2566;g.beginPath();g.arc(c+Math.cos(a)*15,c+Math.sin(a)*15,3.5,0,7);g.fill()}g.beginPath();g.arc(c,c,6,0,7);g.fill()},true);
const tyreTex=canvasTex(256,32,(g,w,h)=>{g.fillStyle='#1b1b1c';g.fillRect(0,0,w,h);g.fillStyle='#111';for(let x=0;x<w;x+=8){g.fillRect(x,4,4,h-8)}},true,8,1);
const glassM=std(0x0a1015,.03,.4,{transparent:true,opacity:.82,envMapIntensity:1.6}),trimM=std(0x121315,.55,.2),tyreM=std(0xffffff,.9,0,{map:tyreTex,side:THREE.DoubleSide}),rimM=std(0xffffff,.25,.9,{map:rimTex}),rimSideM=std(0x5d6268,.35,.8),
 discM=std(0x6b6e72,.5,.7),seamM=new THREE.MeshBasicMaterial({color:0x050505}),chromeM=std(0xe8ecf0,.12,1,{envMapIntensity:1.3}),intrM=std(0x1d1c1b,.85),
 headM=std(0xdde4ea,.05,.2,{emissive:0xfff1d0,emissiveIntensity:2.2,envMapIntensity:1.2}),tailBase=std(0x500000,.15,0,{emissive:0xff1020,emissiveIntensity:1}),
 livM=std(0x1846c8,.4,.3),redM=new THREE.MeshBasicMaterial({color:0xff2340}),blueM=new THREE.MeshBasicMaterial({color:0x2a7bff}),offM=std(0x333333,.4);
const plateMs=[...Array(6)].map(()=>{const L='АВЕКМНОРСТУХ',s=pick(L)+' '+(100+Math.random()*900|0)+' '+pick(L)+pick(L);
 return new THREE.MeshStandardMaterial({roughness:.4,side:THREE.DoubleSide,map:canvasTex(208,48,g=>{g.fillStyle='#f4f4f0';g.fillRect(0,0,208,48);g.strokeStyle='#111';g.lineWidth=3;g.strokeRect(2,2,204,44);
  g.fillStyle='#111';g.font='bold 30px Rubik,Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(s,92,26);g.fillStyle='#2a5bd7';g.fillRect(170,4,34,40);g.fillStyle='#fff';g.font='bold 12px Arial';g.fillText('ZN',187,30)},true)})});
const paints={},paintMat=c=>paints[c]||(paints[c]=HIGH?new THREE.MeshPhysicalMaterial({color:c,metalness:.6,roughness:.3,clearcoat:1,clearcoatRoughness:.03,envMapIntensity:1.1}):std(c,.26,.6,{envMapIntensity:1.05}));
const carCols=[0xb3121b,0x163a78,0xd9d9d6,0x0d0e10,0x8a8f96,0x2e5e4e,0xe0a21b,0x5b2a86,0x1f8fb5,0xf2f2ee,0x6b1d1d,0x3c4046,0xc4b9a3];
const barGeo=new THREE.BoxGeometry(.55,.14,.3);
function makeCar(kind,x,z,h,type,color){
 if(type==='moto')return makeMoto(kind,x,z,h,color);
 const police=kind==='police';type=type||(police?'sedan':pick(['sedan','sedan','hatch','suv','suv','sport']));
 const G=carGeo(type),t=G.t,g=new THREE.Group(),tail=tailBase.clone();
 const add=(geo,mat,sh)=>{const m=new THREE.Mesh(geo,mat);if(sh)shadowy(m,true,false);g.add(m);return m};
 const col=color!=null?color:police?0xf3f3f3:pick(carCols);
 const body=add(G.body,paintMat(col),1);const glass=add(G.glass,glassM);glass.renderOrder=2;add(G.trim,trimM);const head=add(G.head,headM);const tailM=add(G.tail,tail);if(police)add(G.liv,livM);
 const extras=[add(G.seam,seamM),add(G.chrome,chromeM),add(G.intr,intrM)];
 const pm=pick(plateMs);for(const [zz,ry,yy] of [[-t.L/2-.03,Math.PI,t.clear+.28],[t.L/2+.03,0,(t.trunk||t.belt)-.4]]){const pl=add(G.plate,pm);pl.position.set(0,yy,zz);pl.rotation.y=ry;extras.push(pl)}
 const wheels=[[-1,1],[1,1],[-1,-1],[1,-1]].map(([sx,sz])=>{const w=new THREE.Group();w.rotation.order='YXZ';w.position.set(sx*(t.W/2-.16),t.wr,-sz*t.wb);
  const ty=new THREE.Mesh(G.tire,tyreM),rm=new THREE.Mesh(G.rim,[rimSideM,rimM,rimM]);rm.position.x=sx*.01;w.add(ty,rm);if(HIGH){const d=new THREE.Mesh(G.disc,discM);d.position.x=-sx*.08;w.add(d)}shadowy(ty,true,false);g.add(w);return w});
 let bar=null;if(police){bar=[-.3,.3].map((bx,k)=>{const m=add(barGeo,k?blueM:redM);m.position.set(bx,t.roof+.13,-(t.rf+t.rb)/2);return m})}
 g.add(blob(t.W+.7,t.L+.8));g.position.set(x,0,z);g.rotation.y=h;scene.add(g);
 const mh=police?130:100,v={g,p:g.position,kind,heading:h,speed:0,prev:0,wheels,spin:0,steer:0,bar,tail,body,head,tailM,wait:0,stuck:0,rev:0,hl:t.L/2,hw:t.W/2,hp:mh,maxHp:mh,police,glass,t,ct:t,G,type,col,extras,push:[0,0],yawV:0};g.rotation.order='YXZ';vehicles.push(v);return v}
function removeCar(v){scene.remove(v.g);vehicles.splice(vehicles.indexOf(v),1)}
// ---------- motorcycles ----------
CT.moto={L:2.15,W:.8,clear:.3,wr:.33,wb:.72,hood:.92,belt:.95,roof:1.25,ws:.5,rf:0,rb:-.5,rs:-.8,trunk:0,doors:0};
let motoG=null;
function motoGeo(){if(motoG)return motoG;const t=CT.moto;
 const sp=(rx,ry,rz,x,y,z)=>new THREE.SphereGeometry(1,16,10).scale(rx,ry,rz).translate(x,y,z);
 const cyl=(r,l,x,y,z,ax,ay)=>{const g=new THREE.CylinderGeometry(r,r,l,10);if(ax)g.rotateX(ax);if(ay)g.rotateZ(ay);return g.translate(x,y,z)};
 const body=mergeGeos([sp(.2,.15,.36,0,.98,-.12),sp(.2,.2,.3,0,.92,-.62).scale(1,1,1),sp(.15,.1,.36,0,.98,.58),bx(.3,.18,.3,0,.84,-.62)]);
 const frame=mergeGeos([cyl(.03,.85,-.1,.68,-.62,.38),cyl(.03,.85,.1,.68,-.62,.38),cyl(.025,.66,0,1.12,-.5,0,Math.PI/2),cyl(.04,.9,0,.6,.35,-1.1),bx(.06,.06,.8,0,.72,-.05)]);
 const chrome=mergeGeos([cyl(.05,.75,.2,.45,.45,Math.PI/2+.12),bx(.3,.34,.42,0,.52,-.05),cyl(.06,.32,0,.58,-.05,0,Math.PI/2)]);
 const seat=mergeGeos([bx(.27,.09,.6,0,1.04,.22),sp(.14,.06,.22,0,1.09,.38)]);
 const glass=new THREE.SphereGeometry(1,12,8,0,Math.PI*2,0,1.1).scale(.2,.22,.08).rotateX(-.5).translate(0,1.12,-.78);
 const head=sp(.09,.08,.05,0,.95,-.93),tail=sp(.07,.04,.04,0,1.0,.94);
 const tp=[[.2,-.07],[t.wr-.03,-.075],[t.wr,-.03],[t.wr,.03],[t.wr-.03,.075],[.2,.07]].map(([x,y])=>new THREE.Vector2(x,y));
 return motoG={t,body,frame,chrome,seat,glass,head,tail,plate:new THREE.PlaneGeometry(.22,.12),tire:new THREE.LatheGeometry(tp,18).rotateZ(Math.PI/2),rim:new THREE.CylinderGeometry(.2,.2,.08,18).rotateZ(Math.PI/2)}}
function seatPose(m,lean){m.legL.rotation.x=m.legR.rotation.x=1.35;m.legL.shin.rotation.x=m.legR.shin.rotation.x=-1.45;m.legL.rotation.z=-.12;m.legR.rotation.z=.12;m.armL.rotation.x=m.armR.rotation.x=1.05;m.g.rotation.x=.14}
function makeMoto(kind,x,z,h,color){
 const G=motoGeo(),t=G.t,g=new THREE.Group(),tail=tailBase.clone();
 const add=(geo,mat,sh)=>{const m=new THREE.Mesh(geo,mat);if(sh)shadowy(m,true,false);g.add(m);return m};
 const col=color!=null?color:pick(carCols);
 const body=add(G.body,paintMat(col),1),glass=add(G.glass,glassM),head=add(G.head,headM),tailM=add(G.tail,tail);
 const extras=[add(G.frame,seamM,1),add(G.chrome,chromeM,1),add(G.seat,intrM),add(G.plate,pick(plateMs))];extras[3].position.set(0,.78,1.02);
 const hidden=add(G.plate,plateMs[0]);hidden.visible=false;extras.push(hidden);
 const wheels=[-1,1].map(sz=>{const w=new THREE.Group();w.rotation.order='YXZ';w.position.set(0,t.wr,sz*t.wb);const ty=new THREE.Mesh(G.tire,tyreM),rm=new THREE.Mesh(G.rim,[rimSideM,rimM,rimM]);w.add(ty,rm);shadowy(ty,true,false);g.add(w);return w});
 g.add(blob(1,2.4));g.position.set(x,0,z);g.rotation.y=h;g.rotation.order='YXZ';scene.add(g);
 const v={g,p:g.position,kind,heading:h,speed:0,prev:0,wheels,spin:0,steer:0,bar:null,tail,body,head,tailM,wait:0,stuck:0,rev:0,hl:t.L/2,hw:.45,hp:60,maxHp:60,police:false,glass,t,ct:t,G,type:'moto',col,extras,push:[0,0],yawV:0,moto:true};
 if(kind==='traffic'){const r=makePerson(pick(SHIRTS),pick(SKIN),pick(PANTS),pick(HAIR),false);r.g.children.forEach(c=>{if(c.material===blobMat)c.visible=false});g.add(r.g);r.g.position.set(0,.2,.18);seatPose(r);
  const hm=new THREE.Mesh(new THREE.SphereGeometry(.19,12,8),paintMat(pick(carCols)));hm.position.set(0,1.8,0);r.g.add(hm);v.rider=r}
 else v.tiltZ=.13;
 vehicles.push(v);return v}
function bikeFall(v,sp){if(P.car!==v)return;eject();const f=fwd(v.heading);P.g.position.x+=f[0]*2;P.g.position.z+=f[1]*2;P.vy=5;hurtPlayer(Math.min(60,sp*1.6));v.tiltZ=1.4;banner('Слетел с мотоцикла!','#ff8a3d')}
function repairCar(v,col){v.extras[0].material=seamM;v.extras[1].material=chromeM;v.extras[2].material=intrM;v.extras[3].material=v.extras[4].material=pick(plateMs);v.wheels.forEach(w=>{w.children[0].material=tyreM;w.children[1].material=[rimSideM,rimM,rimM];if(w.children[2])w.children[2].material=discM});v.dead=false;if(v.hood){v.g.remove(v.hood);v.hood=null}v.body.geometry=v.G.body;v.col=col;v.body.material=paintMat(col);v.dmg=0;v.bumper=0;v.wheelOff=0;v.tiltX=v.tiltZ=0;
 v.glass.material=glassM;v.glass.visible=true;v.head.visible=v.tailM.visible=true;v.wheels.forEach(w=>w.visible=true);v.hp=v.maxHp;v.burn=null}
function spinWheels(v,dt){v.spin+=v.speed*dt/v.ct.wr;v.wheels.forEach((w,k)=>{w.rotation.x=-v.spin;w.rotation.y=k<(v.moto?1:2)?v.steer:0});
 const brake=Math.abs(v.prev)-Math.abs(v.speed)>2*dt||Math.abs(v.speed)<.3;v.tail.emissiveIntensity+=((brake?3.2:1)-v.tail.emissiveIntensity)*Math.min(1,10*dt);v.prev=v.speed}
const validDirs=(i,j)=>D4.filter(([dx,dz])=>i+dx>=0&&i+dx<=N&&j+dz>=0&&j+dz<=N);
function nodeFar(min,max){let best=null;for(let k=0;k<30;k++){const i=Math.random()*(N+1)|0,j=Math.random()*(N+1)|0,pp=ppos(),d=Math.hypot(L(i)-pp.x,L(j)-pp.z);best=[i,j];if(d>min&&d<max)break}return best}
function spawnTraffic(i,j,type,col){const d=pick(validDirs(i,j)),t=rnd(0,B*.8),x=L(i)+d[0]*t-d[1]*LANE,z=L(j)+d[1]*t+d[0]*LANE;
 const v=makeCar('traffic',x,z,Math.atan2(-d[0],-d[1]),type,col);v.node=[i,j];v.dir=d;v.t=t;v.speed=10;return v}
function trafficStep(v,dt){
 const [fx,fz]=v.dir;let target=v.cruise||(v.cruise=rnd(9,14));
 if(v.wait<6&&!v.fast){const obs=vehicles.map(o=>o.p);if(!P.car)obs.push(P.g.position);for(const q of peds)if(q.state==='cross')obs.push(q.g.position);
  for(const o of obs){if(o===v.p)continue;const dx=o.x-v.p.x,dz=o.z-v.p.z,ah=dx*fx+dz*fz;if(ah>0&&ah<9.5&&Math.abs(dx*-fz+dz*fx)<2.6){target=0;break}}}
 v.wait=target===0?v.wait+dt:v.wait>6&&v.wait<8?v.wait+dt:0;
 v.speed+=clamp(target-v.speed,-22*dt,6*dt);v.t+=v.speed*dt;
 if(v.t>=B){v.t-=B;v.node=[v.node[0]+fx,v.node[1]+fz];const opts=validDirs(...v.node).filter(d=>!(d[0]===-fx&&d[1]===-fz));v.dir=opts.length?pick(opts):[-fx,-fz]}
 const [dx,dz]=v.dir,tx=L(v.node[0])+dx*v.t-dz*LANE,tz=L(v.node[1])+dz*v.t+dx*LANE,k=1-Math.exp(-7*dt);
 v.p.x+=(tx-v.p.x)*k;v.p.z+=(tz-v.p.z)*k;const th=Math.atan2(-dx,-dz);v.heading+=wrapA(th-v.heading)*Math.min(1,5*dt);
}
// police: road navigation, interception and ramming
function navTarget(v,tx,tz){const px=v.p.x,pz=v.p.z,i=clamp(Math.round((px+H)/B),0,N),j=clamp(Math.round((pz+H)/B),0,N),nx=L(i),nz=L(j);
 if(Math.hypot(nx-px,nz-pz)>8){
  if(Math.abs(px-nx)<7){const jj=tz>pz+5?Math.floor((pz+H)/B)+1:tz<pz-5?Math.ceil((pz+H)/B)-1:j;return[nx,L(clamp(jj,0,N))]}
  if(Math.abs(pz-nz)<7){const ii=tx>px+5?Math.floor((px+H)/B)+1:tx<px-5?Math.ceil((px+H)/B)-1:i;return[L(clamp(ii,0,N)),nz]}
  return[nx,nz]}
 const dx=tx-nx,dz=tz-nz;let di=0,dj=0;if(Math.abs(dx)>Math.abs(dz))di=Math.sign(dx);else dj=Math.sign(dz);
 if(i+di<0||i+di>N){di=0;dj=Math.sign(dz)||1}if(j+dj<0||j+dj>N){dj=0;di=Math.sign(dx)||1}
 return[L(clamp(i+di,0,N)),L(clamp(j+dj,0,N))]}
function policeStep(v,dt){
 const t=ppos(),pc=P.car;let tx=t.x,tz=t.z;const d0=Math.hypot(tx-v.p.x,tz-v.p.z);
 if(pc){const f=fwd(pc.heading),lead=clamp(d0/45,0,1.1);tx+=f[0]*pc.speed*lead;tz+=f[1]*pc.speed*lead}
 const los=rayBlock(v.p.x,v.p.z,tx,tz)>=.999;if(!los){[tx,tz]=navTarget(v,tx,tz)}
 const dx=tx-v.p.x,dz=tz-v.p.z,dist=Math.hypot(dx,dz),diff=wrapA(Math.atan2(-dx,-dz)-v.heading);
 const top=34+wanted*3+(v.heavy?2:0);
 if(!v.deployed&&d0<16&&(!pc||Math.abs(pc.speed)<4||wanted<2&&Math.abs(pc.speed)<7)&&!P.dead){v.speed+=clamp(-v.speed,-38*dt,38*dt);if(Math.abs(v.speed)<1.5){deployCops(v);return}}
 else if(v.rev>0){v.rev-=dt;v.speed+=clamp(-10-v.speed,-34*dt,34*dt);v.heading-=Math.sign(diff)*1.8*dt}
 else{let ts=los&&d0<35?top+9:dist>12||!los?top:Math.max(12,dist*1.8);if(Math.abs(diff)>1.2)ts*=.5;v.speed+=clamp(ts-v.speed,-34*dt,(v.heavy?20:24)*dt);v.heading+=clamp(diff,-2.6*dt,2.6*dt)}
 const f=fwd(v.heading),ox=v.p.x,oz=v.p.z;v.p.x+=f[0]*v.speed*dt;v.p.z+=f[1]*v.speed*dt;
 if(collideCarWorld(v)){if(Math.abs(v.speed)>12)carDamage(v,4,false,false,v.p.x+f[0]*v.hl,v.p.z+f[1]*v.hl);v.speed*=.6}
 const o=collideCars(v,vehicles);v.ramCD=(v.ramCD||0)-dt;
 if(o&&o===pc&&v.ramCD<=0&&Math.abs(v.speed)>4)ram(v,pc);
 else if(o&&o.kind==='traffic'&&Math.abs(v.speed)>10&&v.ramCD<=0){carDamage(o,8,false,false,(v.p.x+o.p.x)/2,(v.p.z+o.p.z)/2);v.ramCD=.5}
 const moved=Math.hypot(v.p.x-ox,v.p.z-oz)/dt;v.stuck=moved<2&&d0>8&&v.rev<=0?v.stuck+dt:0;if(v.stuck>1.1){v.rev=1;v.stuck=0}}
function ram(v,pc){
 const f=fwd(v.heading),pf=fwd(pc.heading),rel=Math.abs(v.speed-pc.speed*(f[0]*pf[0]+f[1]*pf[1])),pw=clamp(rel+10,10,46)*(v.heavy?1.3:1);
 pc.push[0]+=f[0]*pw*.85;pc.push[1]+=f[1]*pw*.85;
 const ox=v.p.x-pc.p.x,oz=v.p.z-pc.p.z,along=ox*pf[0]+oz*pf[1],side=ox*-pf[1]+oz*pf[0];
 pc.yawV=clamp(pc.yawV+Math.sign(along||1)*Math.sign(side||1)*pw*.07,-3.5,3.5);pc.speed*=.55;
 const mx=(v.p.x+pc.p.x)/2,mz=(v.p.z+pc.p.z)/2;carDamage(pc,pw*.55,false,false,mx,mz);carDamage(v,pw*.2,false,false,mx,mz);
 for(let k=0;k<6;k++)fx('spark',mx,.9,mz);sfxCrash(pw);shake=Math.min(1.4,.5+pw/40);v.ramCD=.9;v.speed*=.75}
function deployCops(v){v.deployed=true;v.kind='parked';v.speed=0;const r=[Math.cos(v.heading),-Math.sin(v.heading)];for(const s of [-1,1])spawnNpc('cop',v.p.x+r[0]*s*1.9,v.p.z+r[1]*s*1.9)}
function roadblock(){const pc=P.car;if(!pc||Math.abs(pc.speed)<12)return false;const f=fwd(pc.heading),ax=Math.abs(f[0])>Math.abs(f[1]),sg=Math.sign(ax?f[0]:f[1]);
 const line=ax?L(Math.round((pc.p.z+H)/B)):L(Math.round((pc.p.x+H)/B));if(Math.abs((ax?pc.p.z:pc.p.x)-line)>8)return false;
 const ahead=clamp((ax?pc.p.x:pc.p.z)+sg*120,-H+10,H-10),mid=L(clamp(Math.floor((ahead+H)/B),0,N-1))+B/2;
 if(Math.abs(mid-(ax?pc.p.x:pc.p.z))<60)return false;
 for(const o of [-5.2,0,5.2]){const x=ax?mid:line+o,z=ax?line+o:mid,v=makeCar('police',x,z,(ax?0:Math.PI/2)+rnd(-.25,.25),'suv');v.deployed=true;v.kind='parked';v.heavy=true;v.hp=v.maxHp=200}
 for(let k=0;k<3;k++){const x=ax?mid+sg*4.5:line+rnd(-6,6),z=ax?line+rnd(-6,6):mid+sg*4.5;spawnNpc('cop',x,z)}
 banner('Впереди заслон!','#ff6b6b');return true}

// ---------- people ----------
const cap_=(r,l,y,z=0)=>new THREE.CapsuleGeometry(r,l,4,10).translate(0,y,z);
const sph=(r,sx,sy,sz,x,y,z,ws=14,hs=10)=>new THREE.SphereGeometry(r,ws,hs).scale(sx,sy,sz).translate(x,y,z);
const PG={
 thigh:mergeGeos([cap_(.085,.3,-.21),sph(.1,1,.8,1,0,-.02,0)]),
 shin:cap_(.064,.32,-.2),shoe:new THREE.CapsuleGeometry(.052,.15,4,8).rotateX(Math.PI/2).scale(1,.85,1).translate(0,-.43,-.05),
 upper:mergeGeos([cap_(.06,.2,-.14),sph(.07,1,1,1,0,0,0)]),fore:cap_(.048,.19,-.42,-.015),hand:mergeGeos([sph(.05,.85,1.25,.6,0,-.62,-.025),sph(.022,1,1.6,1,.035,-.6,-.04)]),
 chest:new THREE.CylinderGeometry(.2,.15,.46,16,2).scale(1,1,.6).translate(0,1.23,0),shoulders:sph(1,.235,.095,.135,0,1.45,0,16,8),pecs:sph(1,.17,.1,.1,0,1.33,-.02,12,8),
 pelvis:new THREE.CylinderGeometry(.155,.165,.2,16).scale(1,1,.68).translate(0,.97,0),belt:new THREE.CylinderGeometry(.158,.158,.04,16).scale(1,1,.68).translate(0,1.06,0),
 neck:new THREE.CylinderGeometry(.048,.056,.13,10).translate(0,1.53,0),head:sph(.112,1,1.16,1.06,0,1.67,0,18,14),jaw:sph(.088,1,.75,1,0,1.6,-.025,12,8),
 nose:new THREE.ConeGeometry(.022,.06,4).rotateX(-Math.PI/2-.4).translate(0,1.655,-.12),ears:mergeGeos([sph(.03,.45,1,.75,-.112,1.67,0,8,6),sph(.03,.45,1,.75,.112,1.67,0,8,6)]),
 eyes:mergeGeos([sph(.016,1,.8,.6,-.042,1.695,-.103,8,6),sph(.016,1,.8,.6,.042,1.695,-.103,8,6)]),brows:mergeGeos([bx(.05,.012,.02,-.042,1.722,-.108),bx(.05,.012,.02,.042,1.722,-.108)]),
 mouth:bx(.045,.008,.012,0,1.608,-.104),
 hair:new THREE.SphereGeometry(.122,16,8,0,6.29,0,1.5).scale(1,1.12,1.1).translate(0,1.685,.012),hairLong:mergeGeos([new THREE.SphereGeometry(.125,16,8,0,6.29,0,1.6).scale(1,1.15,1.12).translate(0,1.685,.015),new THREE.CylinderGeometry(.12,.1,.3,14,1,true,-1.6,3.2+1.6).scale(1,1,.8).translate(0,1.55,.04)]),
 cap:new THREE.CylinderGeometry(.13,.13,.08,14).translate(0,.04,0),brim:new THREE.BoxGeometry(.24,.02,.13).translate(0,0,-.13),
 gun:mergeGeos([bx(.055,.3,.09,0,-.7,.02),bx(.05,.1,.16,0,-.58,.06)])};
const SKIN=[0xf1c9a5,0xe0ac82,0xc68e65,0x8d5a3b,0x5e3a26],HAIR=[0x1b1410,0x3a2616,0x6b4a2a,0xc9a46a,0x8a8a8a,0x7a2a1a],
 PANTS=[0x2d3a55,0x3b3b3b,0x5a4632,0x6b7a8f,0x1f2a3a,0xc8b89a,0x2f4a2f,0x111111],
 SHIRTS=[0xf2f2f2,0x1c1c1c,0x2b4c7e,0x8b1e2d,0x3c6e47,0xd9c27a,0x6d4c8a,0xe07a5f,0x9aa5b1,0x264653,0xf4a261,0x5c3d2e,0xc9d6df,0xff9eb5,0x3a86c8];
const copPants=std(0x121a2e,.85),gunM=std(0x1a1b1e,.35,.8),redCloth=std(0xc0182a,.8);
const personM=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,envMapIntensity:.4}),gcache={};
function tint(geo,hex){const g=geo.index?geo.toNonIndexed():geo.clone(),c=new THREE.Color(hex),n=g.attributes.position.count,a=new Float32Array(n*3);
 for(let i=0;i<n;i++){a[i*3]=c.r;a[i*3+1]=c.g;a[i*3+2]=c.b}g.setAttribute('color',new THREE.BufferAttribute(a,3));return g}
const tinted=(k,geo,hex)=>gcache[k+hex]||(gcache[k+hex]=tint(geo,hex));
function makePerson(shirt,skin,pant,hair,sh,longHair){
 const g=new THREE.Group();g.rotation.order='YXZ';const key=['t',shirt,skin,pant,hair,longHair?1:0].join('_');
 const torso=gcache[key]||(gcache[key]=mergeGeos([tint(PG.chest,shirt),tint(PG.shoulders,shirt),tint(PG.pecs,shirt),tint(PG.pelvis,pant),tint(PG.belt,0x1a1612),tint(PG.neck,skin),tint(PG.head,skin),tint(PG.jaw,skin),tint(PG.nose,skin),tint(PG.ears,skin),
  tint(PG.eyes,0x16130f),tint(PG.brows,hair),tint(PG.mouth,0x7a3d34),tint(longHair?PG.hairLong:PG.hair,hair)]));
 const piv=(x,y,geo,par)=>{const o=new THREE.Mesh(geo,personM);o.position.set(x,y,0);if(sh)shadowy(o,true,false);(par||g).add(o);return o};
 piv(0,0,torso);
 const legGeo=tinted('th',PG.thigh,pant),shinKey='sh'+pant,shinGeo=gcache[shinKey]||(gcache[shinKey]=mergeGeos([tint(PG.shin,pant),tint(PG.shoe,0x1b1b1d)]));
 const armKey='ar'+shirt+'_'+skin,armGeo=gcache[armKey]||(gcache[armKey]=mergeGeos([tint(PG.upper,shirt),tint(PG.fore,skin),tint(PG.hand,skin)]));
 const legL=piv(-.09,.92,legGeo),legR=piv(.09,.92,legGeo);legL.shin=piv(0,-.44,shinGeo,legL);legR.shin=piv(0,-.44,shinGeo,legR);
 const armL=piv(-.225,1.44,armGeo),armR=piv(.225,1.44,armGeo);armL.rotation.z=-.07;armR.rotation.z=.07;
 g.add(blob(1,1));scene.add(g);return{g,legL,legR,armL,armR,walk:0,aim:0,punch:0}}
function animWalk(m,amt,dt,rate){m.walk+=dt*rate;const w=m.walk,s=Math.sin(w)*.62*amt,c=Math.cos(w);m.legL.rotation.x=s;m.legR.rotation.x=-s;
 m.legL.shin.rotation.x=-(Math.max(0,c)*1.15*amt+.04);m.legR.shin.rotation.x=-(Math.max(0,-c)*1.15*amt+.04);
 m.armL.rotation.x=-s*.85;m.armR.rotation.x=m.aim>0?1.5:m.punch>0?1.6:s*.85}
const PEDN=HIGH?64:Q==='mid'?46:30;
const isAlive=a=>a.kind==='ped'?a.state!=='fly'&&a.state!=='down':a.alive;
for(let k=0;k<PEDN;k++){const p=makePerson(pick(SHIRTS),pick(SKIN),pick(PANTS),pick(HAIR),HIGH,Math.random()<.4);p.kind='ped';p.state='down';p.g.scale.setScalar(rnd(.92,1.08));peds.push(p)}
function nearBlock(){const p=ppos(),pi=clamp(Math.floor((p.x+H)/B),0,N-1),pj=clamp(Math.floor((p.z+H)/B),0,N-1);return[clamp(pi+(Math.random()*5|0)-2,0,N-1),clamp(pj+(Math.random()*5|0)-2,0,N-1)]}
function placePed(p,far){let i,j;const pp=ppos();for(let k=0;k<12;k++){[i,j]=nearBlock();if(!far||Math.hypot(BC(i)-pp.x,BC(j)-pp.z)>75)break}
 Object.assign(p,{cx:BC(i),cz:BC(j),bi:i,bj:j,park:parks.has(i+','+j),s:rnd(0,999),dir:Math.random()<.5?1:-1,spd:rnd(1.1,1.8),hp:50,wait:0,tx:null,sd:-1,alive:true});
 p.state=p.park&&Math.random()<.8?'park':'walk';p.g.rotation.x=0;if(p.state==='park')p.g.position.set(p.cx+rnd(-20,20),.3,p.cz+rnd(-20,20))}
function knock(p,vx,vz,up){p.state='fly';p.vel=[vx,up,vz];p.t=10;p.alive=false;p.aim=0;p.g.visible=true}
function fallStep(p,dt){const g=p.g.position;
 if(p.state==='fly'){g.x+=p.vel[0]*dt;g.y+=p.vel[1]*dt;g.z+=p.vel[2]*dt;p.vel[1]-=25*dt;p.g.rotation.x=Math.min(Math.PI/2,p.g.rotation.x+7*dt);
  const q={x:g.x,z:g.z};for(const R of rects)pushRect(q,.4,R);bound(q);g.x=q.x;g.z=q.z;const gy=groundY(g.x,g.z)+.2;if(g.y<=gy){g.y=gy;p.state='down';p.g.rotation.x=Math.PI/2}}
 else p.t-=dt}
const cornerS=(a,b)=>a<0&&b<0?0:a>0&&b<0?2*WALK:a>0&&b>0?4*WALK:6*WALK;
function startCross(p){const g=p.g.position,sx=Math.sign(g.x-p.cx),sz=Math.sign(g.z-p.cz),opts=[];
 if(p.bi+sx>=0&&p.bi+sx<N)opts.push([sx,0]);if(p.bj+sz>=0&&p.bj+sz<N)opts.push([0,sz]);if(!opts.length)return;const [ax,az]=pick(opts);
 p.nb=[p.bi+ax,p.bj+az];p.to=ax?[p.cx+ax*(B-WALK),g.z]:[g.x,p.cz+az*(B-WALK)];p.ns=ax?cornerS(-sx,sz):cornerS(sx,-sz);p.state='cross'}
function pedStep(p,dt,vis){const g=p.g.position;
 if(p.state==='walk'){p.s+=p.spd*p.dir*dt;const [x,z,tx,tz]=rectPos(p.cx,p.cz,WALK,p.s);g.set(x,.3,z);p.g.rotation.y=Math.atan2(-tx*p.dir,-tz*p.dir);if(vis)animWalk(p,1,dt,p.spd*4.2);
  const P8=8*WALK,sd=Math.floor((((p.s%P8)+P8)%P8)/(2*WALK));if(p.sd>=0&&sd!==p.sd&&Math.random()<.25)startCross(p);p.sd=sd;return}
 if(p.state==='cross'){const dx=p.to[0]-g.x,dz=p.to[1]-g.z,d=Math.hypot(dx,dz);
  if(d<.3){Object.assign(p,{cx:BC(p.nb[0]),cz:BC(p.nb[1]),bi:p.nb[0],bj:p.nb[1],s:p.ns,sd:-1,state:'walk'});return}
  g.x+=dx/d*p.spd*1.3*dt;g.z+=dz/d*p.spd*1.3*dt;g.y=groundY(g.x,g.z);p.g.rotation.y=Math.atan2(-dx,-dz);if(vis)animWalk(p,1,dt,p.spd*5.5);return}
 if(p.state==='park'){if(p.wait>0){p.wait-=dt;if(vis)animWalk(p,0,dt,0);return}if(!p.tx)p.tx=[p.cx+rnd(-21,21),p.cz+rnd(-21,21)];
  const dx=p.tx[0]-g.x,dz=p.tx[1]-g.z,d=Math.hypot(dx,dz);if(d<.4){p.tx=null;p.wait=rnd(2,8);return}
  g.x+=dx/d*p.spd*dt;g.z+=dz/d*p.spd*dt;for(const R of rects)pushRect(g,.4,R);p.g.rotation.y=Math.atan2(-dx,-dz);if(vis)animWalk(p,1,dt,p.spd*4.2);return}
 if(p.state==='flee'){const t=ppos(),dx=g.x-t.x,dz=g.z-t.z,d=Math.hypot(dx,dz)||1;g.x+=dx/d*5.5*dt;g.z+=dz/d*5.5*dt;for(const R of rects)pushRect(g,.4,R);bound(g);g.y=groundY(g.x,g.z);
  p.g.rotation.y=Math.atan2(-dx,-dz);animWalk(p,1,dt,10);if((p.fleeT-=dt)<0){if(d>45)placePed(p,true);else p.fleeT=2}return}
 fallStep(p,dt);if(p.state==='down'&&p.t<0)placePed(p,true)}
function alertPeds(x,z,r){for(const p of peds)if(p.state==='walk'&&Math.hypot(p.g.position.x-x,p.g.position.z-z)<r){p.state='flee';p.fleeT=rnd(5,8)}}

// ---------- NPC: police officers and gangsters ----------
function spawnNpc(kind,x,z,o){
 const cop=kind==='cop',m=makePerson(cop?0x1e3260:pick([0x9e1b24,0x2a2a2c,0x7a1430]),pick(SKIN),cop?0x121a2e:0x3b3b3b,pick(HAIR),HIGH);
 const hat=new THREE.Mesh(PG.cap,cop?copPants:redCloth);hat.position.y=1.77;m.g.add(hat);if(cop){const b=new THREE.Mesh(PG.brim,copPants);b.position.y=1.78;m.g.add(b)}
 m.armR.add(new THREE.Mesh(PG.gun,gunM));
 const n=Object.assign(m,{kind,hp:cop?100:80,alive:true,state:'run',fireCD:rnd(.8,1.8),heading:0},o||{});m.g.position.set(x,groundY(x,z),z);npcs.push(n);return n}
function removeNpc(n){scene.remove(n.g);const i=npcs.indexOf(n);if(i>=0)npcs.splice(i,1)}
function npcStep(n,dt){
 if(!n.alive){fallStep(n,dt);if(n.state==='down'&&n.t<0)removeNpc(n);return}
 const g=n.g.position,t=ppos(),dx=t.x-g.x,dz=t.z-g.z,dist=Math.hypot(dx,dz)||1;
 if(n.kind==='gang'&&!n.aggro&&dist<26&&!P.dead)for(const o of npcs)if(o.grp===n.grp)o.aggro=true;
 const hostile=!P.dead&&(n.kind==='cop'?wanted>0:n.aggro);
 if(!hostile){n.aim=0;animWalk(n,0,dt,0);if(n.kind==='cop'&&dist>50)removeNpc(n);return}
 const shoot=n.kind==='gang'||wanted>=2,los=rayBlock(g.x,g.z,t.x,t.z)>=.999,stopR=shoot?(n.kind==='gang'?9:13):1.1;
 n.heading+=wrapA(Math.atan2(-dx,-dz)-n.heading)*Math.min(1,8*dt);n.g.rotation.y=n.heading;
 if(dist>stopR||!los){const sp=shoot&&los&&dist<28?3:5.6;g.x+=dx/dist*sp*dt;g.z+=dz/dist*sp*dt;for(const R of rects)pushRect(g,.4,R);for(const v of vehicles)pushFromCar(g,.4,v);bound(g);animWalk(n,1,dt,sp*1.6)}
 else animWalk(n,0,dt,0);
 g.y=groundY(g.x,g.z);
 if(shoot&&los&&dist<32){n.aim=.5;if((n.fireCD-=dt)<=0){npcShoot(n,dist);n.fireCD=rnd(.7,1.4)}}else n.aim=0;
 if(dist>110&&n.kind==='cop')removeNpc(n)}
function npcShoot(n,dist){
 const g=n.g.position,f=fwd(n.heading),ox=g.x+f[0]*.6-f[1]*.3,oy=g.y+1.45,oz=g.z+f[1]*.6+f[0]*.3,t=ppos();
 let acc=n.kind==='cop'?.26+wanted*.05:.33;if(P.car)acc*=Math.max(.3,1-Math.abs(P.car.speed)/30);acc*=dist<10?1.2:1;
 let ex=t.x,ey=t.y+(P.car?1:1.3),ez=t.z;
 if(Math.random()<acc){if(P.plane){planeDamage(P.plane,4)}else if(P.air){airDamage(P.air,6);if(Math.random()<.2)hurtPlayer(3)}else if(P.car&&!P.car.moto){carDamage(P.car,6,false,false,ex,ez);if(Math.random()<.3)hurtPlayer(rnd(3,6))}else hurtPlayer(rnd(5,9))}else{ex+=rnd(-2,2);ey+=rnd(-.6,1.2);ez+=rnd(-2,2);fx('spark',ex,ey,ez)}
 tracer(ox,oy,oz,ex,ey,ez);fx('flash',ox,oy,oz);sfxShot(dist)}
function hurtActor(a,dmg,vx,vz,up,byPlayer){
 if(!isAlive(a))return;a.hp-=dmg;const g=a.g.position;for(let k=0;k<3;k++)fx('blood',g.x,g.y+1.2,g.z);
 if(a.hp<=0){knock(a,vx,vz,up);
  if(byPlayer){if(a.kind==='ped')addWanted(1);if(a.kind==='cop'){setWanted(Math.max(wanted,2));addWanted(1)}}
  if(a.kind==='cop')addPickup('ammo',g.x+.8,g.z,12);
  if(a.kind==='gang'){addPickup('cash',g.x,g.z+.8,30+(Math.random()*60|0));addPickup('ammo',g.x+.8,g.z,12)}
  if(a.kind==='ped'&&Math.random()<.35)addPickup('cash',g.x,g.z,5+(Math.random()*25|0))}
 else{if(a.kind==='ped'){a.state='flee';a.fleeT=7}if(a.kind==='cop'&&byPlayer)setWanted(Math.max(wanted,2));if(a.kind==='gang')for(const o of npcs)if(o.grp===a.grp)o.aggro=true}}

// ---------- player ----------
const P=Object.assign(makePerson(0x1f8f87,0xe0ac82,0x22252b,0x1b1410,true),{vy:0,heading:0,car:null,hp:100,armor:0,dead:false,deadT:0});
const GUNG=[null,PG.gun,mergeGeos([bx(.06,.42,.09,0,-.74,.03),bx(.05,.12,.07,0,-.62,.1),bx(.04,.16,.05,0,-.56,-.04)]),mergeGeos([bx(.06,.7,.08,0,-.86,.04),bx(.07,.2,.1,0,-.58,.02),bx(.05,.08,.06,0,-.75,.11)])];
const pGun=new THREE.Mesh(PG.gun,gunM);P.armR.add(pGun);
const WEAP=[{n:'Кулаки'},{n:'Пистолет',clip:12,rate:.26,dmg:40,spread:.012,rel:1.1,pel:1},{n:'Автомат',clip:30,rate:.095,dmg:24,spread:.03,rel:1.7,pel:1},{n:'Дробовик',clip:6,rate:.85,dmg:20,spread:.075,rel:2.2,pel:8}];
const W={sel:1,own:[1,1,0,0],clip:[0,12,0,0],ammo:[0,88,0,0],cd:0,rel:0,aim:false};
try{const s=JSON.parse(ZS.getItem('zn.w'));if(s&&s.own){W.own=s.own;W.clip=s.clip;W.ammo=s.ammo;W.sel=s.sel||1}if(!ZS.getItem('zn.a100')){W.clip[1]=12;W.ammo[1]=88;ZS.setItem('zn.a100','1')}}catch(e){}
let wSaved='';function saveW(){const s=JSON.stringify({own:W.own,clip:W.clip,ammo:W.ammo,sel:W.sel});if(s!==wSaved){wSaved=s;try{ZS.setItem('zn.w',s)}catch(e){}}}
const SPAWN=[L(3)+8.5,-10],HOSP=[BC(1)+WALK,BC(5)],JAIL=[BC(5)-WALK,BC(1)];
P.g.position.set(SPAWN[0],.3,SPAWN[1]);
const ppos=()=>P.plane?P.plane.p:P.air?P.air.g.position:P.car?P.car.p:P.g.position;
function footStep(dt,mv){
 const g=P.g.position,f=fwd(cam.yaw),rx=-f[1],rz=f[0],run=mv.m>.92||K.ShiftLeft||K.ShiftRight,spd=mv.m*(run?10:6)*(P.aim>0?.6:1);
 const vx=(f[0]*-mv.y+rx*mv.x),vz=(f[1]*-mv.y+rz*mv.x),vl=Math.hypot(vx,vz);
 if(vl>.05){g.x+=vx/vl*spd*dt;g.z+=vz/vl*spd*dt;if(P.aim<=0)P.heading+=wrapA(Math.atan2(-vx,-vz)-P.heading)*Math.min(1,12*dt)}
 P.g.rotation.y=P.heading;
 for(const R of rects)pushRect(g,.45,R);for(const v of vehicles)pushFromCar(g,.45,v);bound(g);
 const gy=groundY(g.x,g.z);P.vy-=24*dt;g.y+=P.vy*dt;if(g.y<=gy){g.y=gy;P.vy=0}
 P.punch-=dt;P.aim-=dt;animWalk(P,g.y>gy+.05?.3:Math.min(1,spd/6),dt,spd*1.6+.01);
 if(vl<=.05&&P.punch<=0){P.legL.rotation.x*=.8;P.legR.rotation.x*=.8;P.legL.shin.rotation.x*=.8;P.legR.shin.rotation.x*=.8;P.armL.rotation.x*=.8;if(P.aim<=0)P.armR.rotation.x*=.8}
}
function jump(){if(!started||P.car||P.air||P.plane||P.dead)return;const g=P.g.position;if(g.y<=groundY(g.x,g.z)+.02)P.vy=8}
function punch(){if(!started||P.car||P.air||P.plane||P.dead||P.punch>0)return;P.punch=.3;const g=P.g.position,f=fwd(P.heading);
 for(const a of peds.concat(npcs)){if(!isAlive(a))continue;const dx=a.g.position.x-g.x,dz=a.g.position.z-g.z;
  if(Math.hypot(dx,dz)<2.2&&dx*f[0]+dz*f[1]>0)hurtActor(a,30,f[0]*5,f[1]*5,4,true)}}
function hurtPlayer(n){if(P.dead||!started)return;const a=Math.min(P.armor,n*.7);P.armor-=a;P.hp-=n-a;hurtFx=Math.min(.8,hurtFx+.35);if(P.hp<=0)die()}
// visible car damage: dents, cracked glass, lost lights, popped hood, falling parts and wheels
const boxG=new THREE.BoxGeometry(1,1,1),crackM=std(0xa9bcc8,.45,.2,{transparent:true,opacity:.7}),dirtC=new THREE.Color(0x2a2522);
const hash3=(x,y,z)=>{const s=Math.sin(x*12.9898+y*78.233+z*37.719)*43758.5453;return s-Math.floor(s)};
const debris=[...Array(40)].map(()=>{const m=new THREE.Mesh(boxG,trimM);m.visible=false;shadowy(m,true,false);scene.add(m);return{m,life:0,v:[0,0,0],w:[0,0,0],h:0}});
let dI=0;function spawnDebris(geo,mat,x,y,z,sx,sy,sz,vx,vy,vz){const d=debris[dI++%debris.length],m=d.m;m.geometry=geo;m.material=mat;m.scale.set(sx,sy,sz);m.position.set(x,y,z);
 m.rotation.set(rnd(0,6),rnd(0,6),rnd(0,6));m.visible=true;Object.assign(d,{v:[vx,vy,vz],w:[rnd(-9,9),rnd(-9,9),rnd(-9,9)],life:35,h:Math.min(sx,sy,sz)*.5})}
function debrisStep(dt){for(const d of debris){if(d.life<=0)continue;d.life-=dt;const m=d.m;if(d.life<=0){m.visible=false;continue}if(!d.v[1]&&!d.v[0]&&!d.v[2])continue;
 d.v[1]-=20*dt;m.position.x+=d.v[0]*dt;m.position.y+=d.v[1]*dt;m.position.z+=d.v[2]*dt;const gy=groundY(m.position.x,m.position.z)+d.h;
 if(m.position.y<gy){m.position.y=gy;d.v[1]*=-.3;d.v[0]*=.55;d.v[2]*=.55;d.w=d.w.map(w=>w*.4);if(Math.abs(d.v[1])<1.2){d.v=[0,0,0];m.rotation.x=Math.round(m.rotation.x/1.5708)*1.5708;m.rotation.z=Math.round(m.rotation.z/1.5708)*1.5708}}
 m.rotation.x+=d.w[0]*dt;m.rotation.y+=d.w[1]*dt;m.rotation.z+=d.w[2]*dt}}
function deformCar(v,wx,wz,amt){
 if(amt<3||!v.body)return;
 if(!v.dmg){v.dmg=1;v.body.geometry=v.body.geometry.clone();v.body.material=v.body.material.clone();v.base=v.body.material.color.clone()}
 tmpV.set(wx,v.p.y+.85,wz);v.g.worldToLocal(tmpV);const lx=tmpV.x,ly=tmpV.y,lz=tmpV.z,dl=Math.hypot(lx,lz)||1,R=1+Math.min(amt,45)*.02,k=Math.min(.34,amt*.012);
 const pos=v.body.geometry.attributes.position;
 for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),d=Math.hypot(x-lx,(y-ly)*.8,z-lz);if(d>=R)continue;
  const f=(1-d/R)*(1-d/R)*k,n=.5+hash3(x,y,z);pos.setXYZ(i,x-lx/dl*f*n,y-f*.45*n,z-lz/dl*f*n)}
 pos.needsUpdate=true;v.body.geometry.computeVertexNormals();
 if(!v.dead)v.body.material.color.copy(v.base).lerp(dirtC,clamp(1-v.hp/v.maxHp,0,1)*.45);
 if(v.hp<v.maxHp*.7&&v.glass.material!==crackM){v.glass.material=crackM;for(let q=0;q<10;q++)fx('glass',v.p.x,v.p.y+1.3,v.p.z)}
 if(lz<-v.hl*.4&&amt>12&&v.head.visible){v.head.visible=false;for(let q=0;q<6;q++)fx('glass',wx,v.p.y+.8,wz)}
 if(lz>v.hl*.4&&amt>12&&v.tailM.visible){v.tailM.visible=false;for(let q=0;q<4;q++)fx('glass',wx,v.p.y+.8,wz)}
 const n=amt>25?3:amt>10?1:0;for(let q=0;q<n;q++)spawnDebris(boxG,Math.random()<.6?v.body.material:trimM,wx,v.p.y+.8,wz,rnd(.2,.55),.05,rnd(.2,.45),(wx-v.p.x)*rnd(1,3),rnd(2,5),(wz-v.p.z)*rnd(1,3));
 partsCheck(v)}
function partsCheck(v){if(v.moto)return;const t=v.ct,f=fwd(v.heading);
 if(!v.hood&&v.hp<v.maxHp*.55){v.hood=new THREE.Mesh(boxG,v.body.material);v.hood.scale.set(t.W*.78,.05,1.15);v.hood.position.set(0,t.hood+.28,-(t.L/2-.8));v.hood.rotation.x=.6;shadowy(v.hood,true,false);v.g.add(v.hood)}
 if(!v.bumper&&v.hp<v.maxHp*.4){v.bumper=1;spawnDebris(boxG,trimM,v.p.x+f[0]*v.hl,v.p.y+.45,v.p.z+f[1]*v.hl,t.W*.9,.22,.2,f[0]*4+rnd(-2,2),3,f[1]*4+rnd(-2,2))}
 if(!v.wheelOff&&v.hp<v.maxHp*.22){const k=Math.random()*4|0,w=v.wheels[k];v.wheelOff=1;w.visible=false;const q=w.getWorldPosition(new THREE.Vector3());
  spawnDebris(v.G.tire,tyreM,q.x,q.y+.3,q.z,1,1,1,rnd(-5,5),5,rnd(-5,5));v.tiltX=(k<2?-1:1)*.05;v.tiltZ=(k%2?-1:1)*.08}}
function driveStep(v,dt,raw){
 const t=clamp(-raw.y,-1,1),s=clamp(raw.x,-1,1),hb=btn.act||K.Space,mx=v.moto?52:v.wheelOff?24:44;
 if(t>.05)v.speed+=(v.speed<0?32:(v.moto?25:17)*(1-v.speed/mx))*t*dt;
 else if(t<-.05)v.speed+=(v.speed>0?32:11)*t*dt;
 else v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),(3+Math.abs(v.speed)*.25)*dt);
 if(hb)v.speed-=Math.sign(v.speed)*Math.min(Math.abs(v.speed),(v.moto?20:6)*dt);
 v.speed=clamp(v.speed,-13,mx);
 const lat0=v.lat||0,drift=!v.moto&&Math.abs(lat0)>2.2&&v.speed>7,f0=fwd(v.heading),vx0=f0[0]*v.speed-f0[1]*lat0,vz0=f0[1]*v.speed+f0[0]*lat0;
 v.heading-=s*2.1*clamp(v.speed/7,-1,1)*(hb?(v.moto?1.4:2.4):drift?(t>.3?2.1:1.6):1)*(1-Math.min(Math.abs(v.speed)/90,.45))*dt;
 if(drift&&t>.3)v.heading+=Math.sign(lat0)*Math.min(1.2,Math.abs(lat0)*.09)*t*dt;
 {const f1=fwd(v.heading);let fs=vx0*f1[0]+vz0*f1[1],ls=-vx0*f1[1]+vz0*f1[0];
  if(v.moto||v.speed<3)ls*=Math.exp(-12*dt);
  else{const grip=hb?.5:drift?(t>.3?.9:2):7,keep=Math.exp(-grip*dt),lost=Math.abs(ls)*(1-keep);ls*=keep;fs+=lost*.45}
  v.speed=Math.min(fs,mx);v.lat=ls}
 if(v.wheelOff)v.heading+=Math.sign(v.tiltZ)*.15*dt*Math.min(1,Math.abs(v.speed)/10);
 v.heading+=v.yawV*dt;v.yawV*=Math.exp(-2.2*dt);
 v.steer+=(-s*.5-v.steer)*Math.min(1,10*dt);
 const f=fwd(v.heading),lt=v.lat||0;v.p.x+=(f[0]*v.speed-f[1]*lt+v.push[0])*dt;v.p.z+=(f[1]*v.speed+f[0]*lt+v.push[1])*dt;driftFx(v,dt);const dp=Math.exp(-2.6*dt);v.push[0]*=dp;v.push[1]*=dp;
 const sp=Math.abs(v.speed),dir=Math.sign(v.speed)||1;
 if(collideCarWorld(v)&&(sp>3||Math.hypot(v.push[0],v.push[1])>4)){if(v.moto&&sp>18)bikeFall(v,sp);shake=Math.min(1,sp/30);if(sp>9){carDamage(v,sp*.7,false,false,v.p.x+f[0]*v.hl*dir,v.p.z+f[1]*v.hl*dir);sfxCrash(sp)}
  v.speed*=sp>8?-.3:.4;v.lat=(v.lat||0)*-.2;v.push[0]*=-.3;v.push[1]*=-.3;if(driftPts>0){driftPts=0;banner('Дрифт сорван','#ff6b6b')}}
 const o=collideCars(v,vehicles);if(o&&sp>3){shake=Math.min(1,sp/30);const cx=(v.p.x+o.p.x)/2,cz=(v.p.z+o.p.z)/2;
  if(sp>9){carDamage(v,sp*.5,false,false,cx,cz);carDamage(o,sp*.9,false,true,cx,cz);sfxCrash(sp)}v.speed*=.5;if(o.kind==='police'&&sp>12)setWanted(Math.max(wanted,2));if(v.moto&&sp>15)bikeFall(v,sp)}
 for(const a of peds.concat(npcs)){if(!isAlive(a))continue;const dx=a.g.position.x-v.p.x,dz=a.g.position.z-v.p.z,d2=dx*dx+dz*dz;
  if(sp>5&&d2<6.5){hurtActor(a,sp*8,f[0]*v.speed*.7+dx,f[1]*v.speed*.7+dz,6+sp*.15,true);v.speed*=.85}
  else if(a.kind==='ped'&&sp>8&&d2<100&&a.state!=='flee'){const ah=(dx*f[0]+dz*f[1])*dir;if(ah>0&&Math.abs(dx*-f[1]+dz*f[0])<3){a.state='flee';a.fleeT=2.5}}}
 if(v.moto&&P.car===v){v.tiltZ=v.steer*1.1*Math.min(1,sp/12);const q=P.g.position;q.set(v.p.x,v.p.y+.2,v.p.z);const fq=fwd(v.heading);q.x-=fq[0]*.18;q.z-=fq[1]*.18;P.g.rotation.y=P.heading=v.heading;P.g.rotation.z=v.tiltZ;seatPose(P)}
}
function unseat(){P.g.rotation.x=P.g.rotation.z=0;P.legL.rotation.z=P.legR.rotation.z=0;P.legL.shin.rotation.x=P.legR.shin.rotation.x=0}
// ---------- drift: skid marks, smoke, score ----------
const SKN=500,skids=new THREE.InstancedMesh(new THREE.PlaneGeometry(.24,1).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:0x0c0c0c,transparent:true,opacity:.6,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),SKN);
skids.frustumCulled=false;{dum.scale.set(0,0,0);dum.updateMatrix();for(let k=0;k<SKN;k++)skids.setMatrixAt(k,dum.matrix)}scene.add(skids);let skI=0,driftPts=0,driftT=0,driftShow=0;
function skidMark(a,b){const dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz);if(l<.05)return;dum.position.set((a.x+b.x)/2,groundY(b.x,b.z)+.025,(a.z+b.z)/2);dum.rotation.set(0,Math.atan2(dx,dz),0);dum.scale.set(1,1,l+.05);dum.updateMatrix();skids.setMatrixAt(skI++%SKN,dum.matrix);skids.instanceMatrix.needsUpdate=true}
function driftFx(v,dt){const lt=Math.abs(v.lat||0),on=!v.moto&&lt>2.6&&Math.abs(v.speed)>5&&!v.wheelOff;
 if(!on){v.skid=null}else{const f=fwd(v.heading),rx=-f[1],rz=f[0],t=v.ct,w=[-1,1].map(sx=>({x:v.p.x-f[0]*t.wb+rx*sx*(t.W/2-.16),z:v.p.z-f[1]*t.wb+rz*sx*(t.W/2-.16)}));
  if(v.skid){for(let k=0;k<2;k++)if(Math.hypot(w[k].x-v.skid[k].x,w[k].z-v.skid[k].z)>.45){skidMark(v.skid[k],w[k]);v.skid[k]=w[k]}}else v.skid=w;
  v.smT=(v.smT||0)-dt;if(v.smT<=0&&lt>3.5){v.smT=.05;for(const q of w)fx('smoke',q.x,v.p.y+.25,q.z)}}
 if(v!==P.car)return;
 if(on&&v.speed>8){driftPts+=lt*v.speed*dt*.5;driftT=0}else if(driftPts>0&&(driftT+=dt)>.9){const n=Math.floor(driftPts/35);if(n>=3){addMoney(n);banner('Дрифт '+Math.round(driftPts)+' · +$'+n,'#ffd23f')}driftPts=0}}
function toggleCar(){
 if(!started||P.dead)return;
 if(P.plane){exitPlane();return}
 if(P.air){exitAir();return}
 if(!P.car){const g=P.g.position;const pl=planes.find(pl=>!pl.dead&&Math.hypot(pl.p.x-g.x,pl.p.z-g.z)<16&&pl.ground);if(pl){enterPlane(pl);return}}
 if(!P.car&&nearShop){openShop(nearShop);return}
 if(!P.car){const g=P.g.position;const a=airs.find(a=>!a.dead&&Math.hypot(a.g.position.x-g.x,a.g.position.z-g.z)<5.5&&Math.abs(a.g.position.y-g.y)<3);if(a){enterAir(a);return}}
 if(P.car){const v=P.car;if(Math.abs(v.speed)>9&&v.burn==null)return;v.kind='parked';v.speed=0;v.steer=0;const rx=Math.cos(v.heading),rz=-Math.sin(v.heading);
  P.g.position.set(v.p.x-rx*(v.moto?1.2:2.4),groundY(v.p.x,v.p.z),v.p.z-rz*(v.moto?1.2:2.4));P.heading=v.heading;P.g.visible=true;P.car=null;if(v.moto){v.tiltZ=.13;unseat()}return}
 let best=null,bd=4.6;const g=P.g.position;
 for(const v of vehicles){if(v.dead||v.fast)continue;const d=Math.hypot(v.p.x-g.x,v.p.z-g.z);if(d<bd){bd=d;best=v}}
 if(!best)return;
 if(best.kind==='traffic'&&Math.random()<.5)addWanted(1);if(best.kind==='police')setWanted(Math.max(wanted,2));
 if(best.rider){best.rider.g.visible=false;best.rider=null}best.kind='player';best.speed=Math.min(best.speed,4);P.car=best;P.g.visible=!!best.moto;if(best.moto)setAim(false);
}

// ---------- weapons, damage, effects ----------
function rayBlock(ax,az,bx,bz){let tm=1;const dx=bx-ax,dz=bz-az;
 for(const R of rects){if(R.x1-R.x0<1.5&&R.z1-R.z0<1.5)continue;let t0=0,t1=tm;
  if(Math.abs(dx)<1e-6){if(ax<R.x0||ax>R.x1)continue}else{let u=(R.x0-ax)/dx,w=(R.x1-ax)/dx;if(u>w)[u,w]=[w,u];t0=Math.max(t0,u);t1=Math.min(t1,w);if(t0>t1)continue}
  if(Math.abs(dz)<1e-6){if(az<R.z0||az>R.z1)continue}else{let u=(R.z0-az)/dz,w=(R.z1-az)/dz;if(u>w)[u,w]=[w,u];t0=Math.max(t0,u);t1=Math.min(t1,w);if(t0>t1)continue}
  if(t0<tm)tm=t0}return tm}
function segT(ax,az,bx,bz,cx,cz,r){const dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz||1,t=clamp(((cx-ax)*dx+(cz-az)*dz)/l2,0,1);return Math.hypot(ax+dx*t-cx,az+dz*t-cz)<r?t:null}
function autoAim(){
 const o=ppos(),f=fwd(cam.yaw);let best=null,bs=1e9;
 const consider=(pos,y,ent,type,maxA)=>{const dx=pos.x-o.x,dz=pos.z-o.z,d=Math.hypot(dx,dz);if(d>48)return;
  const a=d<1?0:Math.acos(clamp((dx*f[0]+dz*f[1])/d,-1,1));if(a>maxA)return;if(type!=='heli'&&rayBlock(o.x,o.z,pos.x,pos.z)<.999)return;
  const s=d+a*25+({hostile:0,heli:4,npc:10,ped:28,car:22})[type];if(s<bs){bs=s;best={ent,type,x:pos.x,y,z:pos.z}}};
 for(const n of npcs)if(n.alive)consider(n.g.position,n.g.position.y+1.3,n,(n.kind==='gang'&&n.aggro)||(n.kind==='cop'&&wanted>=2)?'hostile':'npc',.65);
 for(const p of peds)if(isAlive(p))consider(p.g.position,p.g.position.y+1.3,p,'ped',.4);
 for(const v of vehicles)if(!v.dead&&v!==P.car&&(v.kind==='police'||v.mis))consider(v.p,v.p.y+.9,v,'car',.6);
 if(heli&&!heli.falling)consider(heli.g.position,heli.g.position.y,heli,'heli',1.3);
 return best}
function playerShoot(){
 const wp=WEAP[W.sel];if(!started||P.dead||!W.sel||W.cd>0||W.rel>0)return;
 if(W.clip[W.sel]<=0){reload();return}
 W.clip[W.sel]--;W.cd=wp.rate;const car=P.car||P.air||P.plane,o=ppos(),aim=W.aim&&!car;let ox,oy,oz,tg=null;
 if(!aim)tg=autoAim();
 if(car){ox=o.x;oy=o.y+(P.air?-1.3:P.plane?-4.5:1.5);oz=o.z}
 else{P.heading=aim?cam.yaw:tg?Math.atan2(-(tg.x-o.x),-(tg.z-o.z)):cam.yaw;P.g.rotation.y=P.heading;P.aim=.7;P.armR.rotation.x=1.5;const f=fwd(P.heading);ox=o.x+f[0]*.75-f[1]*.3;oy=o.y+1.45;oz=o.z+f[1]*.75+f[0]*.3}
 // base ray
 let ro,rd;
 if(aim){ro=camera.position.clone();rd=new THREE.Vector3();camera.getWorldDirection(rd)}
 else{ro=new THREE.Vector3(ox,oy,oz);if(tg)rd=new THREE.Vector3(tg.x-ox,tg.y-oy,tg.z-oz).normalize();else{const f=car?fwd(cam.yaw):fwd(P.heading);rd=new THREE.Vector3(f[0],-.004,f[1])}}
 const spread=wp.spread*(aim?.5:1)*(car?1.6:1)*(P.g&&!aim&&!tg?1:1);
 for(let k=0;k<wp.pel;k++){const d=rd.clone();d.x+=rnd(-spread,spread);d.y+=rnd(-spread,spread)*.7;d.z+=rnd(-spread,spread);d.normalize();
  const h=fireRay(ro,d,120,car);
  if(h.ent){if(h.type==='car')carDamage(h.ent,wp.dmg*.27,false,true,h.x,h.z);else if(h.type==='heli')heliDamage(wp.dmg*.3);else if(h.type==='air')airDamage(h.ent,wp.dmg*.3);else if(h.type==='plane')planeDamage(h.ent,wp.dmg*.2);else hurtActor(h.ent,wp.dmg*(h.head?2.5:1),d.x*2.4,d.z*2.4,2,true)}
  if(h.ent&&h.type!=='actor'||h.wall)fx('spark',h.x,h.y,h.z);if(h.ent&&h.type==='actor'&&h.head)fx('spark',h.x,h.y,h.z);
  if(k<3)tracer(ox,oy,oz,h.x,h.y,h.z)}
 fx('flash',ox,oy,oz);sfxShot(W.sel===3?-30:0);shake=Math.max(shake,W.sel===3?.35:.12);
 alertPeds(o.x,o.z,40);
 if(!wanted&&(npcs.some(n=>n.kind==='cop'&&n.alive&&Math.hypot(n.g.position.x-o.x,n.g.position.z-o.z)<60)||peds.some(p=>isAlive(p)&&Math.hypot(p.g.position.x-o.x,p.g.position.z-o.z)<25)))setWanted(1)}
// 3D ray test against world, people, cars, helicopter
function rayBox(o,d,x0,x1,y0,y1,z0,z1,tm){let t0=0,t1=tm;const lo=[x0,y0,z0],hi=[x1,y1,z1],oo=[o.x,o.y,o.z],dd=[d.x,d.y,d.z];
 for(let a=0;a<3;a++){if(Math.abs(dd[a])<1e-7){if(oo[a]<lo[a]||oo[a]>hi[a])return null;continue}let u=(lo[a]-oo[a])/dd[a],w=(hi[a]-oo[a])/dd[a];if(u>w)[u,w]=[w,u];t0=Math.max(t0,u);t1=Math.min(t1,w);if(t0>t1)return null}return t0}
function raySphere(o,d,cx,cy,cz,r){const ox=o.x-cx,oy=o.y-cy,oz=o.z-cz,b=ox*d.x+oy*d.y+oz*d.z,c=ox*ox+oy*oy+oz*oz-r*r,h=b*b-c;if(h<0)return null;const t=-b-Math.sqrt(h);return t>0?t:null}
function fireRay(o,d,max,skip){let tm=max,res={};
 if(d.y<-1e-4){const t=-o.y/d.y;if(t<tm){tm=t;res={wall:1}}}
 for(const R of rects){if(R.x1-R.x0<1.5&&R.z1-R.z0<1.5)continue;const t=rayBox(o,d,R.x0,R.x1,0,R.h||7,R.z0,R.z1,tm);if(t!==null&&t<tm){tm=t;res={wall:1}}}
 const actor=a=>{const q=a.g.position;if(Math.abs(q.x-o.x)>tm+2||Math.abs(q.z-o.z)>tm+2)return;
  if(a.state==='down'||a.dead){const t=raySphere(o,d,q.x,q.y+.25,q.z,.45);if(t!==null&&t<tm){tm=t;res={ent:a,type:'actor'}}return}
  let t=raySphere(o,d,q.x,q.y+1.74,q.z,.2);if(t!==null&&t<tm){tm=t;res={ent:a,type:'actor',head:1}}
  for(const y of [1.3,.95,.55]){t=raySphere(o,d,q.x,q.y+y,q.z,.3);if(t!==null&&t<tm){tm=t;res={ent:a,type:'actor'}}}};
 for(const n of npcs)if(n.alive)actor(n);
 for(const p of peds)if(isAlive(p))actor(p);
 for(const v of vehicles){if(v===skip||v.dead)continue;const dx=v.p.x-o.x,dz=v.p.z-o.z;if(Math.abs(dx)>tm+4||Math.abs(dz)>tm+4)continue;
  const c=Math.cos(v.heading),s=Math.sin(v.heading),lo={x:(o.x-v.p.x)*c-(o.z-v.p.z)*s,y:o.y-v.p.y,z:(o.x-v.p.x)*s+(o.z-v.p.z)*c},ld={x:d.x*c-d.z*s,y:d.y,z:d.x*s+d.z*c};
  const t=rayBox(lo,ld,-v.hw,v.hw,.15,v.ct.roof,-v.hl,v.hl,tm);if(t!==null&&t<tm){tm=t;res={ent:v,type:'car'}}}
 if(heli&&!heli.falling){const q=heli.g.position,t=raySphere(o,d,q.x,q.y,q.z,2.6);if(t!==null&&t<tm){tm=t;res={ent:heli,type:'heli'}}}
 for(const pl of planes){if(pl===P.plane)continue;const q=pl.p,t=raySphere(o,d,q.x,q.y,q.z,7);if(t!==null&&t<tm){tm=t;res={ent:pl,type:'plane'}}}
 for(const a of airs){if(a===P.air||a.dead)continue;const q=a.g.position,t=raySphere(o,d,q.x,q.y,q.z,2.4);if(t!==null&&t<tm){tm=t;res={ent:a,type:'air'}}}
 res.x=o.x+d.x*tm;res.y=o.y+d.y*tm;res.z=o.z+d.z*tm;res.t=tm;return res}
function reload(){const wp=WEAP[W.sel];if(!W.sel||W.rel>0||W.ammo[W.sel]<=0||W.clip[W.sel]>=wp.clip)return;W.rel=wp.rel}
function finishReload(){const s=W.sel;if(!s)return;const n=Math.min(WEAP[s].clip-W.clip[s],W.ammo[s]);W.clip[s]+=n;W.ammo[s]-=n}
function selWeapon(i){if(!W.own[i])return;if(W.sel!==i){W.sel=i;W.rel=0;W.cd=.2;if(!i)setAim(false)}}
function nextWeapon(){let i=W.sel;for(let k=0;k<4;k++){i=(i+1)%4;if(W.own[i])break}selWeapon(i)}
function swapWeapon(){nextWeapon()}
function setAim(on){W.aim=!!on&&!!W.sel&&!P.car&&!P.air&&!P.plane&&!P.dead;$('xh').style.display=W.aim?'block':'none';$('bAim').classList.toggle('on',W.aim);if(W.aim)cam.aimP=clamp(cam.pitch-.25,-.5,.6)}
// car damage, fire, explosions
const burntM=std(0x1b1715,.95,.1);
function carDamage(v,d,fast,byPlayer,wx,wz){if(!v||v.dead)return;v.hp-=d;if(wx!=null)deformCar(v,wx,wz,d);if(byPlayer&&v.kind==='police')setWanted(Math.max(wanted,2));
 if(v.hp<=0&&v.burn==null){v.burn=fast?.25:3.5;if(v===P.car)banner('Машина горит! Выходи!','#ff8a3d')}}
function explodeCar(v){for(let q=0;q<3;q++)deformCar(v,v.p.x+rnd(-2,2),v.p.z+rnd(-2,2),35);v.hp=-1;partsCheck(v);if(v.hood)v.hood.material=burntM;v.glass.visible=false;v.dead=true;v.burn=null;v.kind='wreck';v.speed=0;v.wt=40;v.body.material=burntM;v.extras.forEach(e=>e.material=burntM);v.wheels.forEach(w=>w.children.forEach(c=>c.material=burntM));v.head.visible=v.tail.visible=false;if(v.bar)v.bar.forEach(b=>b.visible=false);
 if(v.police)addWanted(1);explode(v.p.x,1,v.p.z,v);if(P.car===v)die()}
function explode(x,y,z,src){
 for(let k=0;k<16;k++)fx('boom',x,y,z);for(let k=0;k<10;k++)fx('black',x+rnd(-1,1),y+1,z+rnd(-1,1));
 const p=ppos(),d=Math.hypot(p.x-x,p.z-z);sfxBoom(d);shake=Math.max(shake,1.3-d/50);
 for(const a of peds.concat(npcs)){if(!isAlive(a))continue;const dx=a.g.position.x-x,dz=a.g.position.z-z,e=Math.hypot(dx,dz);if(e<7)hurtActor(a,300,dx/e*12,dz/e*12,9,true)}
 if((!P.car||P.car.moto)&&!P.air&&!P.plane&&d<7)hurtPlayer(90*(1-d/7));
 for(const pl of planes){const e=Math.hypot(pl.p.x-x,pl.p.z-z);if(e<14&&Math.abs(pl.p.y-y)<10)planeDamage(pl,90)}
 for(const a of airs){const e=a.g.position.distanceTo(tmpV.set(x,y,z));if(e<8)airDamage(a,120*(1-e/8))}
 for(const v of vehicles)if(v!==src&&!v.dead){const e=Math.hypot(v.p.x-x,v.p.z-z);if(e<6.5)carDamage(v,80*(1-e/6.5)+10,true,false,x,z)}}
// particles, tracers
const fxGeo=new THREE.IcosahedronGeometry(1,1),fxPool=[...Array(90)].map(()=>{const m=new THREE.Mesh(fxGeo,new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false}));m.visible=false;scene.add(m);return{m,life:0}});
let fxI=0;
const FXT={spark:[0xffe08a,.07,.18,1,.9],flash:[0xffcf70,.22,.06,.5,1],blood:[0x7a0c10,.1,.4,1,.9],smoke:[0x5a5a5a,.45,2.2,3,.45],black:[0x1c1c1c,.7,2.6,3.5,.6],fire:[0xff7a1a,.45,.55,2,.9],boom:[0xffa53a,1.1,.75,4,.95],glass:[0xd6eef8,.05,.7,0,.9]};
function fx(type,x,y,z){const p=fxPool[fxI++%fxPool.length],T=FXT[type],m=p.m,sp=type==='boom'?7:type==='spark'||type==='glass'?3:1;
 m.visible=true;m.position.set(x,y,z);m.material.color.set(T[0]);m.material.opacity=T[4];m.scale.setScalar(T[1]);
 Object.assign(p,{life:T[2],max:T[2],s0:T[1],grow:T[3],o0:T[4],v:[rnd(-1,1)*sp,type==='smoke'||type==='black'?rnd(1.5,3):type==='fire'?rnd(2,4):rnd(-.3,1)*sp,rnd(-1,1)*sp]})}
function fxStep(dt){for(const p of fxPool){if(p.life<=0)continue;p.life-=dt;const m=p.m,k=1-p.life/p.max;m.position.x+=p.v[0]*dt;m.position.y+=p.v[1]*dt;m.position.z+=p.v[2]*dt;p.v[0]*=.95;p.v[2]*=.95;
 m.scale.setScalar(p.s0*(1+k*p.grow));m.material.opacity=p.o0*(1-k);if(p.life<=0)m.visible=false}}
const tracers=[...Array(12)].map(()=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));
 const l=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xfff0b0,transparent:true,opacity:.85,toneMapped:false}));l.visible=false;l.frustumCulled=false;scene.add(l);return{l,t:0}});
let trI=0;function tracer(ax,ay,az,bx,by,bz){const T=tracers[trI++%tracers.length],a=T.l.geometry.attributes.position;a.setXYZ(0,ax,ay,az);a.setXYZ(1,bx,by,bz);a.needsUpdate=true;T.l.visible=true;T.t=.06}

// ---------- helicopter ----------
let heli=null,heliCD=0;
function makeHeli(x,z){const g=new THREE.Group(),m1=std(0x1d2733,.35,.4),m2=std(0xf3f3f3,.35,.3);
 const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);shadowy(m,true,false);g.add(m);return m};
 add(new THREE.SphereGeometry(1,18,12).scale(1.2,1.1,2.1),m1,0,0,0);add(new THREE.SphereGeometry(1,16,12).scale(1.02,.75,1.2),glassM,0,.2,-1.15);
 add(new THREE.BoxGeometry(2.45,.35,1.6),m2,0,-.15,.3);add(new THREE.BoxGeometry(.35,.35,4.3),m1,0,.3,3.4);add(new THREE.BoxGeometry(.08,1.2,.7),m2,0,.8,5.3);
 for(const s of [-1,1]){add(new THREE.BoxGeometry(.1,.1,3.2),m1,s*.95,-1.3,0);add(new THREE.BoxGeometry(.08,.5,.08),m1,s*.9,-1,-.8);add(new THREE.BoxGeometry(.08,.5,.08),m1,s*.9,-1,.8)}
 const rotor=new THREE.Group();rotor.position.y=1.25;for(const r of [0,Math.PI/2]){const b=new THREE.Mesh(new THREE.BoxGeometry(10,.05,.3),m1);b.rotation.y=r;rotor.add(b)}g.add(rotor);
 const tr=add(new THREE.BoxGeometry(.05,1.4,.18),m1,.2,.4,5.4),lights=[add(new THREE.SphereGeometry(.15,8,6),redM,-.6,-.9,0),add(new THREE.SphereGeometry(.15,8,6),blueM,.6,-.9,0)];
 const spot=new THREE.Mesh(new THREE.CylinderGeometry(.3,5,1,20,1,true).translate(0,-.5,0),new THREE.MeshBasicMaterial({color:0xfff2c0,transparent:true,opacity:.06,depthWrite:false,side:THREE.DoubleSide,toneMapped:false}));
 scene.add(spot);g.position.set(x,60,z);scene.add(g);return{g,rotor,tr,spot,lights,hp:200,ang:Math.random()*6,cd:2.5,vy:0}}
function removeHeli(){if(!heli)return;scene.remove(heli.g,heli.spot);heli=null}
function heliDamage(d){if(!heli||heli.falling)return;heli.hp-=d;if(heli.hp<=0){heli.falling=true;addWanted(1);banner('Вертолёт сбит!','#ffd23f')}}
const DOWN=new THREE.Vector3(0,-1,0),tmpV=new THREE.Vector3();
function heliStep(h,dt){const g=h.g.position,p=ppos();h.rotor.rotation.y+=dt*28;h.tr.rotation.x+=dt*30;h.lights[0].visible=(time*5|0)%2===0;h.lights[1].visible=!h.lights[0].visible;
 if(h.falling){h.vy-=14*dt;g.y+=h.vy*dt;h.g.rotation.y+=5*dt;fx('black',g.x,g.y,g.z);h.spot.visible=false;if(g.y<groundY(g.x,g.z)+1){explode(g.x,1,g.z);removeHeli();heliCD=30}return}
 const leave=!wanted||P.dead;h.ang+=dt*.3;const tx=leave?g.x+(g.x-p.x):p.x+Math.cos(h.ang)*22,tz=leave?g.z+(g.z-p.z):p.z+Math.sin(h.ang)*22,ty=leave?90:26,k=1-Math.exp(-1.1*dt);
 g.x+=(tx-g.x)*k;g.y+=(ty-g.y)*k;g.z+=(tz-g.z)*k;h.g.rotation.y=Math.atan2(-(p.x-g.x),-(p.z-g.z));h.g.rotation.x=-.12;
 if(leave&&g.y>80){removeHeli();return}
 tmpV.set(p.x-g.x,p.y-g.y,p.z-g.z);const len=tmpV.length();tmpV.normalize();h.spot.position.copy(g);h.spot.quaternion.setFromUnitVectors(DOWN,tmpV);h.spot.scale.set(1,len,1);h.spot.visible=!leave;
 if(!leave&&wanted>=4&&(h.cd-=dt)<=0){h.cd=rnd(.9,1.5);let ex=p.x,ey=p.y+1.2,ez=p.z;if(Math.random()<.3){if(P.plane){planeDamage(P.plane,8)}else if(P.air){airDamage(P.air,10)}else if(P.car&&!P.car.moto){carDamage(P.car,8,false,false,ex,ez);if(Math.random()<.3)hurtPlayer(5)}else hurtPlayer(rnd(6,10))}else{ex+=rnd(-2.5,2.5);ez+=rnd(-2.5,2.5);fx('spark',ex,ey,ez)}
  tracer(g.x,g.y-1,g.z,ex,ey,ez);sfxShot(len)}}

// ---------- audio ----------
let AC=null,AM,NB,engO,engG,sirO,sirG;
function audioInit(){if(AC)return;try{AC=new(window.AudioContext||window.webkitAudioContext)();AM=AC.createGain();AM.gain.value=.6;AM.connect(AC.destination);
 NB=AC.createBuffer(1,AC.sampleRate,AC.sampleRate);const d=NB.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
 const chain=(type,f,lp)=>{const o=AC.createOscillator();o.type=type;o.frequency.value=f;const l=AC.createBiquadFilter();l.type='lowpass';l.frequency.value=lp;const g=AC.createGain();g.gain.value=0;o.connect(l);l.connect(g);g.connect(AM);o.start();return[o,g]};
 [engO,engG]=chain('sawtooth',40,420);[sirO,sirG]=chain('square',700,1800)}catch(e){AC=null}}
function noiseHit(dur,freq,vol){if(!AC||vol<=.01)return;const s=AC.createBufferSource();s.buffer=NB;const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=freq;const g=AC.createGain(),t=AC.currentTime;
 g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);s.connect(f);f.connect(g);g.connect(AM);s.start(t,Math.random()*.5);s.stop(t+dur)}
const sfxShot=d=>noiseHit(.2,Math.max(500,3000-d*30),clamp(.8-d/100,0,.8)),sfxBoom=d=>noiseHit(1.6,300,clamp(1.5-d/150,0,1.5)),sfxCrash=p=>noiseHit(.45,900,clamp(p/40,.15,.9));
let scrG=null;
function audioStep(){if(!AC)return;if(!scrG){const s=AC.createBufferSource();s.buffer=NB;s.loop=true;const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=1500;f.Q.value=6;scrG=AC.createGain();scrG.gain.value=0;s.connect(f);f.connect(scrG);scrG.connect(AM);s.start()}
 {const c=P.car,l=c&&!c.moto?Math.abs(c.lat||0):0;scrG.gain.setTargetAtTime(clamp((l-2.6)/7,0,1)*.32,AC.currentTime,.05)}const t=AC.currentTime,car=P.car,air=P.air,pln=P.plane;if(pln){engG.gain.setTargetAtTime(.04+.08*pln.thr,t,.1);engO.frequency.setTargetAtTime(70+pln.thr*60+pln.speed*.3,t,.1)}else if(air){engG.gain.setTargetAtTime(.1*air.rpm*(.55+.45*Math.abs(Math.sin(time*36))),t,.01);engO.frequency.setTargetAtTime(24+air.rpm*16,t,.05)}else{engG.gain.setTargetAtTime(car&&!P.dead?.06:0,t,.1);if(car)engO.frequency.setTargetAtTime((car.moto?55:38)+Math.abs(car.speed)*(car.moto?4.5:3.2),t,.05)}
 let d=1e9;const p=ppos();for(const v of vehicles)if(v.kind==='police'||(v.deployed&&!v.dead))d=Math.min(d,Math.hypot(v.p.x-p.x,v.p.z-p.z));
 sirG.gain.setTargetAtTime(wanted&&d<90?.035*(1-d/90):0,t,.2);sirO.frequency.setTargetAtTime(760+Math.sin(time*2.4)*230,t,.05)}

// ---------- pickups, money, wanted ----------
const PKG={cash:[new THREE.OctahedronGeometry(.6),new THREE.MeshBasicMaterial({color:0x39ff8a})],ammo:[new THREE.BoxGeometry(.7,.45,.5),std(0xd9a520,.4,.6)],
 hp:[mergeGeos([bx(.8,.26,.26,0,0,0),bx(.26,.8,.26,0,0,0)]),new THREE.MeshBasicMaterial({color:0xff3b4a})],armor:[new THREE.OctahedronGeometry(.6).scale(1,1.2,.5),std(0x3f8cff,.3,.7)],bag:[new THREE.SphereGeometry(.55,12,10).scale(1,.8,1),std(0x2e5a2e,.8)]};
function addPickup(type,x,z,val,keep){const [g,m]=PKG[type],mesh=new THREE.Mesh(g,m);mesh.position.set(x,1.2,z);scene.add(mesh);const k={m:mesh,type,val,keep,t:0};pickups.push(k);return k}
function removePickup(k){scene.remove(k.m);const i=pickups.indexOf(k);if(i>=0)pickups.splice(i,1)}
function collect(k){if(k.type==='hp'&&P.hp>=100||k.type==='armor'&&P.armor>=100)return false;
 if(k.type==='cash')addMoney(k.val);if(k.type==='ammo'){const i=W.sel||1,n=Math.round(k.val*(i===2?2:i===3?.5:1));W.ammo[i]+=n;banner('+'+n+' патронов','#ffd23f')}if(k.type==='hp'){P.hp=Math.min(100,P.hp+k.val)}if(k.type==='armor'){P.armor=Math.min(100,P.armor+k.val)}
 k.taken=true;return true}
for(let k=0;k<14;k++){const [x,z]=randSide();addPickup('cash',x,z,25,true)}
for(let k=0;k<7;k++){const [x,z]=randSide();addPickup('ammo',x,z,24,true)}
for(let k=0;k<5;k++){const [x,z]=randSide();addPickup('hp',x,z,50,true)}
for(let k=0;k<3;k++){const [x,z]=randSide();addPickup('armor',x,z,100,true)}
function addMoney(n){money=Math.max(0,Math.round(money+n));$('money').textContent='$'+money.toLocaleString('ru-RU');try{ZS.setItem('zn.money',money)}catch(e){}}
function setWanted(w){w=clamp(w,0,5);if(w!==wanted){if(w>wanted)calm=0;wanted=w;drawStars()}}
function addWanted(n){setWanted(wanted+n)}
function drawStars(){const s=$('stars');if(!wanted)s.classList.remove('flash');s.innerHTML='<b>'+'★'.repeat(wanted)+'</b>'+'★'.repeat(5-wanted)}
let bannerT=0,hurtFx=0;function banner(t,c){const b=$('banner');b.textContent=t;b.style.color=c;b.classList.add('on');bannerT=2.2}
let mtT=0;function bigTitle(t,s){$('mt').innerHTML='<h2></h2><p></p>';$('mt').firstChild.textContent=t;$('mt').lastChild.textContent=s||'';$('mt').classList.add('on');mtT=3.2}
const subQ=[];let subT=0;function say(lines){for(const l of lines)subQ.push(l);if(subT<=0)subT=.01}
function subStep(dt){if(subT<=0)return;if((subT-=dt)>0)return;const e=$('sub');if(subQ.length){e.innerHTML='<b>Рико:</b> ';e.appendChild(document.createTextNode(subQ.shift()));e.style.display='block';subT=3.8}else{e.style.display='none';subT=0}}

// ---------- missions ----------
const marker=new THREE.Group(),beamMat=new THREE.MeshBasicMaterial({color:0xffd23f,transparent:true,opacity:.3,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
marker.add(new THREE.Mesh(new THREE.CylinderGeometry(2.6,2.6,90,20,1,true).translate(0,45,0),beamMat));
marker.add(new THREE.Mesh(new THREE.RingGeometry(2.4,3.2,32).rotateX(-Math.PI/2).translate(0,.35,0),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.8,side:THREE.DoubleSide})));
scene.add(marker);
const arrows=[...Array(4)].map(()=>{const m=new THREE.Mesh(new THREE.ConeGeometry(.45,1.1,4).rotateX(Math.PI),new THREE.MeshBasicMaterial({color:0xff3344,toneMapped:false}));m.visible=false;scene.add(m);return m});
function setMarker(x,z,c){marker.position.set(x,0,z);beamMat.color.set(c);marker.visible=true}
function hideMarker(){marker.visible=false}
const atMarker=r=>{const p=ppos();return marker.visible&&Math.hypot(p.x-marker.position.x,p.z-marker.position.z)<r};
function farPoint(min,max){const p=ppos();let x,z,k=0;do{[x,z]=randSide();k++}while((Math.hypot(x-p.x,z-p.z)<min||Math.hypot(x-p.x,z-p.z)>max)&&k<80);return[x,z]}
function curbSpot(min,max){const p=ppos();let r;for(let k=0;k<80;k++){const i=Math.random()*N|0,j=Math.random()*N|0,s=pick(D4),t=rnd(-18,18),x=BC(i)+(s[0]?s[0]*29:t),z=BC(j)+(s[1]?s[1]*29:t);r=[x,z,s[0]?0:Math.PI/2];const d=Math.hypot(x-p.x,z-p.z);if(d>min&&d<max)break}return r}
function dockPoint(){const p=ppos();let best=null;for(let k=0;k<20;k++){const s=rnd(-H+20,H-20),e=pick([-1,1])*(H+5),c=Math.random()<.5?[s,e]:[e,s];if(!best||Math.hypot(c[0]-p.x,c[1]-p.z)>Math.hypot(best[0]-p.x,best[1]-p.z))best=c}return best}
function misCar(x,z,h,type,col,hp){const v=makeCar('parked',x,z,h,type,col);v.mis=true;v.hp=v.maxHp=hp||100;return v}
function inCarObj(m,c,go,back){if(P.car!==c){m.targets=[c];m.obj='Вернись в <em>'+back+'</em>';return false}m.targets=[];m.obj=go;return true}
const hp=c=>Math.max(0,Math.round(c.hp/c.maxHp*100))+'%';
const STORY=[
 {title:'Посылка',reward:300,intro:['Слышал, тебе нужна работа. Начнём с простого.','Забери посылку и доставь её, пока клиент не передумал.'],
  start(m){const [x,z]=farPoint(50,150);setMarker(x,z,0x38e1ff);m.obj='Забери <em>посылку</em> у голубого маяка'},
  step(m,dt){if(m.stage===0){if(atMarker(5.5)){const p=ppos(),[x,z]=farPoint(170,420);setMarker(x,z,0x38e1ff);m.t=Math.round(Math.hypot(x-p.x,z-p.z)/10)+20;m.stage=1;banner('Посылка у тебя','#5fe4ff')}}
   else{m.t-=dt;m.obj='Доставь посылку · <em>'+Math.ceil(m.t)+' с</em>';if(m.t<=0)return'Время вышло';if(atMarker(5.5))return'ok'}}},
 {title:'Новые колёса',reward:600,garage:1,intro:['Один богач оставил свой оранжевый спорткар без присмотра.','Пригони его в мой гараж. И постарайся не разбить.'],
  start(m){const [x,z,h]=curbSpot(80,220);m.car=misCar(x,z,h,'sport',0xff6a00,100);m.targets=[m.car];hideMarker();m.obj='Угони <em>оранжевый спорткар</em>'},
  step(m){const c=m.car;if(c.dead)return'Машина уничтожена';
   if(m.stage===0&&P.car===c){m.stage=1;setWanted(Math.max(wanted,1));banner('Сработала сигнализация','#ffd23f');const [x,z]=farPoint(160,400);setMarker(x,z,0x38e1ff)}
   if(m.stage===1&&inCarObj(m,c,'Отгони машину в гараж · кузов <em>'+hp(c)+'</em>','спорткар')){if(wanted&&atMarker(25))m.obj='Сначала оторвись от полиции';else if(atMarker(6))return'ok'}}},
 {title:'Разборка',reward:800,intro:['Банда с южной стороны торгует на моей территории.','Вот тебе патроны. Объясни им, что они неправы.'],
  start(m){W.ammo[1]+=24;const [x,z]=farPoint(120,300);m.spot=[x,z];setMarker(x,z,0xff4d4d);const grp=Math.random();m.gang=[...Array(4)].map(()=>spawnNpc('gang',x+rnd(-5,5),z+rnd(-5,5),{grp,aggro:false}));m.obj='Найди банду у <em>красного маяка</em>'},
  step(m){const left=m.gang.filter(n=>n.alive);if(!left.length)return'ok';const p=ppos();if(m.stage===0&&Math.hypot(p.x-m.spot[0],p.z-m.spot[1])<40){m.stage=1;hideMarker()}
   if(m.stage===1){m.targets=left;m.obj='Устрани бандитов · осталось <em>'+left.length+'</em>'}}},
 {title:'Хвост',reward:900,intro:['Чёрный внедорожник везёт человека, который сдал нас копам.','Останови его. Любыми способами: стреляй или тарань.'],
  start(m){const [i,j]=nodeFar(70,140);m.car=spawnTraffic(i,j,'suv',0x0d0e10);Object.assign(m.car,{fast:true,cruise:19,hp:150,maxHp:150,mis:true});m.targets=[m.car];hideMarker();m.t=110},
  step(m,dt){const c=m.car;if(c.dead)return'ok';m.t-=dt;const p=ppos();if(m.t<=0||Math.hypot(c.p.x-p.x,c.p.z-p.z)>320)return'Он ушёл';m.obj='Уничтожь <em>чёрный внедорожник</em> · '+hp(c)+' · '+Math.ceil(m.t)+' с'}},
 {title:'Горячий груз',reward:1200,intro:['В этом фургоне товар, который ищет вся полиция города.','Забери его и довези до причала. Будет жарко.'],
  start(m){const [x,z,h]=curbSpot(60,180);m.car=misCar(x,z,h,'suv',0xe8e3d8,180);m.targets=[m.car];hideMarker();m.obj='Забери <em>белый фургон</em> с грузом'},
  step(m){const c=m.car;if(c.dead)return'Груз уничтожен';
   if(m.stage===0&&P.car===c){m.stage=1;setWanted(Math.max(wanted,3));banner('Копы на хвосте!','#ff6b6b');const [x,z]=dockPoint();setMarker(x,z,0x38e1ff)}
   if(m.stage===1&&inCarObj(m,c,'Довези груз до <em>причала</em> · кузов '+hp(c),'фургон')&&atMarker(7))return'ok'}},
 {title:'Инкассатор',reward:3000,intro:['Сегодня броневик везёт выручку всего района.','Взорви его, забери деньги и уйди от погони. Это большое дело.'],
  start(m){const [i,j]=nodeFar(80,160);m.car=spawnTraffic(i,j,'suv',0x6d737b);Object.assign(m.car,{fast:true,cruise:12,hp:250,maxHp:250,mis:true});m.targets=[m.car];hideMarker();m.t=160},
  step(m,dt){if(m.stage===0){m.t-=dt;if(m.car.dead){m.stage=1;m.bag=addPickup('bag',m.car.p.x+2.5,m.car.p.z+2.5,0);m.targets=[];setMarker(m.bag.m.position.x,m.bag.m.position.z,0x39ff8a)}
    else{if(m.t<=0)return'Броневик уехал';m.obj='Подорви <em>броневик</em> · '+hp(m.car)+' · '+Math.ceil(m.t)+' с'}}
   if(m.stage===1){m.obj='Забери <em>деньги</em>';if(m.bag.taken){m.stage=2;hideMarker();setWanted(Math.max(wanted,4));banner('Деньги у тебя!','#8dffb4')}}
   if(m.stage===2){m.obj='Оторвись от полиции';if(!wanted)return'ok'}}}];
let misIdx=0,mis=null,giverT=0,giverOn=false;try{misIdx=+ZS.getItem('zn.mis')||0}catch(e){}
function setGiver(){const [x,z]=farPoint(50,170);setMarker(x,z,0xffd23f);giverOn=true}
function startMission(){giverOn=false;hideMarker();const def=STORY[misIdx%STORY.length];mis={def,stage:0,t:0,targets:[],obj:''};bigTitle(def.title,misIdx>=STORY.length?'Повтор':'Миссия '+(misIdx+1)+' из '+STORY.length);say(def.intro);def.start(mis)}
function endMission(ok,reason){const m=mis;if(!m)return;mis=null;
 if(ok){const r=Math.round(m.def.reward*(1+Math.floor(misIdx/STORY.length)*.5));addMoney(r);bigTitle('Миссия пройдена','+$'+r.toLocaleString('ru-RU'));misIdx++;try{ZS.setItem('zn.mis',misIdx)}catch(e){}
  if(misIdx===STORY.length)say(['Ты сделал всё, о чём я просил. Город теперь твой.','Заходи, если снова понадобятся деньги.'])}
 else bigTitle('Миссия провалена',reason);
 const c=m.car;if(c&&!c.dead){if(ok&&m.def.garage&&P.car===c){eject();removeCar(c)}else{c.mis=false;c.fast=false}}
 if(m.gang)for(const n of m.gang)if(n.alive)removeNpc(n);if(m.bag&&!m.bag.taken)removePickup(m.bag);
 hideMarker();arrows.forEach(a=>a.visible=false);giverT=4}
function missionStep(dt){
 if(mis){const r=mis.def.step(mis,dt);setJob(mis.obj);if(r==='ok')endMission(true);else if(r)endMission(false,r);return}
 if(giverT>0){if((giverT-=dt)<=0)setGiver();setJob('Свободный режим');return}
 if(!giverOn)setGiver();
 if(wanted){setJob('Оторвись от полиции, чтобы встретиться с <em>Рико</em>');return}
 setJob('Встреться с <em>Рико</em> у жёлтого маяка');if(atMarker(5)&&!P.dead)startMission()}
let jobText='';function setJob(t){if(t!==jobText){jobText=t;$('job').innerHTML=t}}

// ---------- death, arrest, law ----------
function clearLaw(){setWanted(0);calm=0;bustT=0;for(const v of vehicles.filter(v=>v.kind==='police'))removeCar(v);for(const n of npcs.filter(n=>n.kind==='cop'))removeNpc(n);removeHeli()}
function eject(){if(P.plane){const g=P.plane.p;P.plane=null;P.g.position.set(g.x,groundY(g.x,g.z),g.z);P.g.visible=true;return}if(P.air){const g=P.air.g.position;P.air=null;P.g.position.set(g.x,groundY(g.x,g.z),g.z);P.g.visible=true;return}if(!P.car)return;const v=P.car;v.kind=v.dead?'wreck':'parked';v.speed=0;P.car=null;P.g.position.set(v.p.x+2.4,groundY(v.p.x,v.p.z),v.p.z);P.g.visible=true;if(v.moto){unseat();if(!v.dead)v.tiltZ=.13}}
function die(){if(P.dead)return;P.dead=true;P.deadT=3.2;P.hp=0;eject();unseat();P.g.rotation.x=Math.PI/2;banner('Ты погиб','#ff4d4d');if(mis)endMission(false,'Ты погиб')}
function respawn(pt,cost,label){P.dead=false;P.g.rotation.x=0;P.hp=100;P.armor=0;P.vy=0;P.g.position.set(pt[0],.3,pt[1]);clearLaw();const c=Math.min(money,cost);addMoney(-c);if(c)banner(label+' −$'+c,'#ffffff')}
function bust(){banner('Арестован','#ff6b6b');if(mis)endMission(false,'Тебя арестовали');eject();respawn(JAIL,Math.round(money*.1),'Штраф')}
let rbCD=12;
function lawStep(dt){
 const pol=vehicles.filter(v=>v.kind==='police'),p=ppos();
 if(!wanted){for(const v of pol){v.kind='parked';v.speed=0}return}
 const want=[0,1,2,3,3,4][wanted],foot=npcs.filter(n=>n.kind==='cop'&&n.alive).length;
 if((policeCD-=dt)<0&&pol.length+foot/2<want){const [i,j]=nodeFar(90,210);const hv=wanted>=3&&Math.random()<.5,v=makeCar('police',L(i),L(j),0,hv?'suv':'sedan');if(hv){v.heavy=true;v.hp=v.maxHp=200}v.heading=Math.atan2(-(p.x-v.p.x),-(p.z-v.p.z));policeCD=wanted>=3?2:3.5}
 if(wanted>=3&&(rbCD-=dt)<0)rbCD=roadblock()?28:4;
 let near=1e9;for(const v of pol){policeStep(v,dt);near=Math.min(near,Math.hypot(v.p.x-p.x,v.p.z-p.z))}
 for(const n of npcs)if(n.kind==='cop'&&n.alive)near=Math.min(near,Math.hypot(n.g.position.x-p.x,n.g.position.z-p.z));
 if(wanted>=4&&!heli&&(heliCD-=dt)<0){heli=makeHeli(p.x+rnd(-120,120),p.z+rnd(-120,120))}
 if(heli&&!heli.falling)near=Math.min(near,Math.hypot(heli.g.position.x-p.x,heli.g.position.z-p.z)*.5);
 const slow=P.air||P.plane?false:P.car?Math.abs(P.car.speed)<3:true;let grab=false;
 if(wanted<=1&&slow&&!P.dead){if(near<5&&pol.some(v=>Math.hypot(v.p.x-p.x,v.p.z-p.z)<5))grab=true;if(npcs.some(n=>n.kind==='cop'&&n.alive&&Math.hypot(n.g.position.x-p.x,n.g.position.z-p.z)<1.8))grab=true}
 if(grab){if((bustT+=dt)>1.4)return bust()}else bustT=Math.max(0,bustT-dt);
 calm=near>80?calm+dt:0;$('stars').classList.toggle('flash',calm>1.5);
 if(calm>7+wanted*2){calm=0;addWanted(-1);if(!wanted)banner('Ушёл от погони','#ffd23f')}}

// ---------- time of day, weather, night lights ----------
let tod=17,rain=0,rainT=0,wet=0,weatherT=rnd(70,140),envE=9,envR=0,envT=0,thunderT=8,flash=0,nightK=0;
try{const s=+ZS.getItem('zn.tod');if(s>=0&&s<24)tod=s}catch(e){}
const PAL={day:[[.16,.38,.78],[.7,.82,.94],[1,.95,.85],[1,1,1]],dusk:[[.10,.22,.46],[1,.6,.4],[1,.55,.3],[.95,.5,.45]],night:[[.008,.016,.05],[.05,.07,.13],[0,0,0],[.07,.08,.12]],rain:[[.34,.37,.42],[.5,.53,.57],[.25,.25,.25],[.42,.44,.48]]};
const roadM=ground.material[2],wetCol=new THREE.Color(),tc=new THREE.Color();
// lamp glow: halos and light pools
const glowTex=canvasTex(64,64,g=>{const r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.25,'rgba(255,255,255,.55)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,64,64)});
const haloM=(c,s)=>new THREE.PointsMaterial({map:glowTex,color:c,size:s,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0,toneMapped:false});
const lampHalo=new THREE.Points(new THREE.BufferGeometry().setFromPoints(lamps.map(([x,z,a])=>new THREE.Vector3(x-Math.sin(a)*1.5,6.55,z-Math.cos(a)*1.5))),haloM(0xffcf8a,7));scene.add(lampHalo);
const pools=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({map:glowTex,color:0xffb866,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0}),lamps.length);
lamps.forEach(([x,z,a],k)=>{dum.position.set(x-Math.sin(a)*2.5,groundY(x-Math.sin(a)*2.5,z-Math.cos(a)*2.5)+.04,z-Math.cos(a)*2.5);dum.rotation.set(0,0,0);dum.scale.set(13,1,13);dum.updateMatrix();pools.setMatrixAt(k,dum.matrix)});pools.renderOrder=1;scene.add(pools);
const MAXC=60,headPts=new THREE.Points(new THREE.BufferGeometry(),haloM(0xfff0d0,2.6)),tailPts=new THREE.Points(new THREE.BufferGeometry(),haloM(0xff2030,1.5));
for(const P2 of [headPts,tailPts]){P2.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(MAXC*2*3),3));P2.frustumCulled=false;scene.add(P2)}
const beam=Q!=='low'?new THREE.SpotLight(0xfff0d0,0,70,.42,.55,1):null;if(beam){scene.add(beam,beam.target)}
// rain
const RN=HIGH?2200:Q==='mid'?1300:600,rainPos=new Float32Array(RN*6),rainGeo=new THREE.BufferGeometry();rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPos,3));
for(let i=0;i<RN;i++){const x=rnd(-30,30),y=rnd(0,26),z=rnd(-30,30);rainPos.set([x,y,z,x+.05,y+.9,z],i*6)}
const rainL=new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0xb8c4d2,transparent:true,opacity:0,depthWrite:false}));rainL.frustumCulled=false;scene.add(rainL);
let rainN=null;
function mixPal(k,d,n,r){const a=PAL.dusk[k],b=PAL.day[k],c=PAL.night[k],w=PAL.rain[k];let x=[0,1,2].map(i=>a[i]+(b[i]-a[i])*d);x=x.map((v,i)=>v+(c[i]-v)*n);const rr=r*(1-n*.6);return x.map((v,i)=>v+(w[i]*(1-n*.85)-v)*rr*.75)}
function dayStep(dt){
 tod=(tod+dt*(nightK>.6?.05:.022))%24;
 const az=(tod-6)/12*Math.PI;SUN.set(.75*Math.cos(az),Math.sin(az)*.95+.12,-.45).normalize();
 const e=SUN.y,d=clamp((e-.14)/.3,0,1),n=clamp((.06-e)/.18,0,1);nightK=clamp((.22-e)/.3,0,1);
 // weather
 if((weatherT-=dt)<0){weatherT=rnd(80,170);rainT=rainT>0?0:Math.random()<.35?rnd(.5,1):0}
 rain+=(rainT-rain)*Math.min(1,dt*.15);wet+=((rain>.15?1:0)-wet)*Math.min(1,dt*(rain>.15?.08:.02));
 const p=mixPal(0,d,n,rain),hr=mixPal(1,d,n,rain),sc=mixPal(2,d,n,rain),cc=mixPal(3,d,n,rain);
 skyU.top.value.setRGB(...p);skyU.hor.value.setRGB(...hr);skyU.sunC.value.setRGB(...sc);skyU.cloudC.value.setRGB(...cc);skyU.night.value=n;skyU.cover.value=rain;
 scene.fog.color.setRGB(hr[0]*.9,hr[1]*.9,hr[2]*.9);scene.fog.far=620-rain*380;scene.fog.near=150-rain*110;
 const sunUp=clamp((e+.02)/.12,0,1)*(1-rain*.65);
 if(sunUp>.02){sun.intensity=3*sunUp;sun.color.setRGB(1,.77+.2*d,.6+.33*d)}else{sun.intensity=.45*n*(1-rain*.5);sun.color.setRGB(.55,.65,1)}
 hemi.intensity=.3+.25*d+.2*rain*(1-n)+flash;hemi.color.setRGB(1-.4*n,.85-.3*n,.75-.1*n);
 renderer.toneMappingExposure=1.05+.45*n;
 const lit=.25+2.1*nightK;for(const m of sideMats.concat(glassMats))m.emissiveIntensity=lit;
 lampHalo.material.opacity=nightK*.9;pools.material.opacity=nightK*.85;headPts.material.opacity=tailPts.material.opacity=Math.max(nightK,rain*.6)*.9;
 headM.emissiveIntensity=2.2+3*nightK;
 wetCol.setRGB(1,1,1).lerp(tc.setRGB(.55,.57,.6),wet);roadM.color.copy(wetCol);roadM.roughness=.92-.62*wet;roadM.envMapIntensity=.5+1.3*wet;
 rainL.material.opacity=rain*.38;rainL.visible=rain>.02;
 if((envT-=dt)<0&&(Math.abs(e-envE)>.035||Math.abs(rain-envR)>.12)){envT=1.5;envE=e;envR=rain;buildEnv()}
 // thunder
 flash=Math.max(0,flash-dt*3);if(rain>.7&&(thunderT-=dt)<0){thunderT=rnd(12,35);flash=1.6;setTimeout(()=>sfxBoom(rnd(90,160)),rnd(400,1800))}
 // rain sound
 if(AC){if(!rainN){const s=AC.createBufferSource();s.buffer=NB;s.loop=true;const f=AC.createBiquadFilter();f.type='bandpass';f.frequency.value=2500;f.Q.value=.4;rainN=AC.createGain();rainN.gain.value=0;s.connect(f);f.connect(rainN);rainN.connect(AM);s.start()}
  rainN.gain.setTargetAtTime(rain*.13*(P.car?.6:1),AC.currentTime,.3)}}
function lightsStep(dt,cx,cy,cz){
 // rain follows camera
 if(rainL.visible){const fall=dt*(28+wind),pos=rainGeo.attributes.position.array;
  for(let i=0;i<RN;i++){const o=i*6;let y=pos[o+1]-fall;if(y<-2){y+=28;const x=rnd(-30,30),z=rnd(-30,30);pos[o]=x;pos[o+2]=z}pos[o+1]=y;pos[o+3]=pos[o]+.05;pos[o+4]=y+.9;pos[o+5]=pos[o+2]}
  rainL.position.set(Math.round(cx/2)*2,Math.max(0,cy-8),Math.round(cz/2)*2);rainGeo.attributes.position.needsUpdate=true}
 const on=headPts.material.opacity>.02;headPts.visible=tailPts.visible=on;
 if(on){const hp=headPts.geometry.attributes.position,tp=tailPts.geometry.attributes.position;let k=0;
  for(const v of vehicles){if(k>=MAXC)break;if(v.dead||v.kind==='parked'||v.kind==='wreck')continue;const dx=v.p.x-cx,dz=v.p.z-cz;if(dx*dx+dz*dz>160*160)continue;
   const t=v.ct,c=Math.cos(v.heading),s=Math.sin(v.heading),put=(attr,lx,ly,lz,vis)=>{if(!vis){attr.setXYZ(k*2+(lx>0?1:0),0,-50,0);return}attr.setXYZ(k*2+(lx>0?1:0),v.p.x+lx*c+lz*s,v.p.y+ly,v.p.z-lx*s+lz*c)};
   for(const sx of [-1,1]){put(hp,sx*(t.W/2-.38),t.hood-.13,-t.L/2-.15,v.head.visible);put(tp,sx*(t.W/2-.34),(t.trunk||t.belt)-.17,t.L/2+.1,v.tailM.visible)}k++}
  for(let q=k*2;q<MAXC*2;q++){hp.setXYZ(q,0,-50,0);tp.setXYZ(q,0,-50,0)}hp.needsUpdate=tp.needsUpdate=true}
 if(beam){const v=P.car;if(v&&!v.dead&&v.head.visible&&nightK>.05){const f=fwd(v.heading);beam.intensity=nightK*4;beam.position.set(v.p.x+f[0]*v.hl,v.p.y+.8,v.p.z+f[1]*v.hl);beam.target.position.set(v.p.x+f[0]*26,0,v.p.z+f[1]*26)}else beam.intensity=0}}
let wind=0;
function clockText(){const h=tod|0,m=(tod-h)*60|0;return (h<10?'0':'')+h+':'+(m<10?'0':'')+m+(rain>.3?' · дождь':'')}

// ---------- car radio: generated music ----------
const STATIONS=[null,
 {name:'Неон FM',bpm:104,root:45,scale:[0,3,7,10,12,15,19,22],prog:[0,-4,-2,-5],kick:[0,4,8,12],snare:[4,12],hat:[2,6,10,14],arp:1,bassW:'sawtooth',leadW:'square'},
 {name:'Бит 808',bpm:88,root:41,scale:[0,3,5,7,10,12,15,17],prog:[0,0,-4,-2],kick:[0,7,10],snare:[4,12],hat:[0,2,4,6,8,10,12,14],arp:0,bassW:'sine',leadW:'triangle'},
 {name:'Закат Радио',bpm:118,root:48,scale:[0,4,7,11,12,14,16,19],prog:[0,5,-3,-1],kick:[0,4,8,12],snare:[4,12],hat:[2,6,10,14,15],arp:1,bassW:'square',leadW:'sawtooth'}];
let station=0,radioG=null,rStep=0,rNext=0,rBar=0;try{const r=ZS.getItem('zn.radio');station=r==null?1:+r;if(!(station>=0&&station<STATIONS.length))station=1}catch(e){station=1}
const mtof=m=>440*Math.pow(2,(m-69)/12);
function rTone(type,freq,t,dur,vol,cut,glide){const o=AC.createOscillator(),g=AC.createGain(),f=AC.createBiquadFilter();o.type=type;o.frequency.setValueAtTime(freq,t);if(glide)o.frequency.exponentialRampToValueAtTime(glide,t+dur);
 f.type='lowpass';f.frequency.setValueAtTime(cut,t);f.frequency.exponentialRampToValueAtTime(Math.max(80,cut*.3),t+dur);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.005);g.gain.exponentialRampToValueAtTime(.0008,t+dur);
 o.connect(f);f.connect(g);g.connect(radioG);o.start(t);o.stop(t+dur+.02)}
function rNoise(t,dur,vol,hp){const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();s.buffer=NB;f.type='highpass';f.frequency.value=hp;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0008,t+dur);s.connect(f);f.connect(g);g.connect(radioG);s.start(t,Math.random()*.5);s.stop(t+dur+.02)}
function radioStep(){
 if(!AC)return;if(!radioG){radioG=AC.createGain();radioG.gain.value=0;radioG.connect(AM)}
 const on=!!((P.car||P.air||P.plane)&&!P.dead&&station&&!shopOpen);radioG.gain.setTargetAtTime(on?.32:0,AC.currentTime,.15);if(!on){rNext=0;return}
 const S=STATIONS[station],sp=60/S.bpm/4,now=AC.currentTime;if(rNext<now)rNext=now+.05;
 while(rNext<now+.25){const st=rStep%16,t=rNext,ch=S.prog[rBar%4],rt=S.root+ch;
  if(S.kick.includes(st))rTone('sine',150,t,.32,.9,900,40);
  if(S.snare.includes(st)){rNoise(t,.18,.35,1800);rTone('triangle',190,t,.1,.25,2000)}
  if(S.hat.includes(st))rNoise(t,.04,.12,7000);
  if(st%4===0||(S.arp&&st%4===3))rTone(S.bassW,mtof(rt-12),t,sp*(st%4===0?3:1),.32,600);
  if(st===0)for(const k of [0,2,4])rTone('sawtooth',mtof(rt+12+S.scale[k]),t,sp*15,.045,1400);
  if(S.arp){if(st%2===0)rTone(S.leadW,mtof(rt+24+S.scale[(st/2+rBar)%S.scale.length]),t,sp*1.6,.06,3000)}
  else if(st===0||st===6||st===10)rTone(S.leadW,mtof(rt+24+S.scale[(rBar*3+st)%S.scale.length]),t,sp*3,.08,2500);
  rNext+=sp;rStep++;if(rStep%16===0)rBar++}}
function nextStation(){station=(station+1)%STATIONS.length;try{ZS.setItem('zn.radio',station)}catch(e){}banner(station?'📻 '+STATIONS[station].name:'Радио выключено','#c49bff');rNext=0}

// ---------- flyable helicopters ----------
const PADS=[[BC(3),BC(3)],[BC(1),BC(5)]],airs=[];
const padM=new THREE.MeshBasicMaterial({map:canvasTex(256,256,g=>{g.fillStyle='#3b3f45';g.beginPath();g.arc(128,128,126,0,7);g.fill();g.strokeStyle='#ffd23f';g.lineWidth=10;g.beginPath();g.arc(128,128,104,0,7);g.stroke();
 g.fillStyle='#fff';g.fillRect(70,60,26,136);g.fillRect(160,60,26,136);g.fillRect(70,115,116,26)},true),transparent:true});
function spawnAir(k){const [x,z]=PADS[k],h=makeHeli(x,z);scene.remove(h.spot);h.lights.forEach(l=>l.visible=false);h.g.children[0].material=paintMat(pick([0xb3121b,0x1f8fb5,0xe0a21b,0xf2f2ee]));
 const a={...h,pad:k,vel:new THREE.Vector3(),yaw:Math.random()*6,rpm:0,hp:160,maxHp:160,air:true,landed:true,dead:false};a.g.rotation.order='YXZ';a.g.position.set(x,groundY(x,z)+1.45,z);airs.push(a);return a}
PADS.forEach(([x,z],k)=>{const m=new THREE.Mesh(new THREE.CircleGeometry(7,32).rotateX(-Math.PI/2),padM);m.position.set(x,groundY(x,z)+.05,z);scene.add(m);spawnAir(k)});
function airFloor(x,z,y){let f=planeFloor(x,z)+1.45;for(const R of rects){if(x<R.x0-.5||x>R.x1+.5||z<R.z0-.5||z>R.z1+.5)continue;const top=(R.h||7)+1.45;if(y>=top-1.2&&top>f)f=top}return f}
function airDamage(a,d){if(a.dead)return;a.hp-=d;if(a.hp<=0){a.dead=true;a.vel.y=Math.min(a.vel.y,-2);if(P.air===a)banner('Вертолёт падает!','#ff8a3d')}}
function flyStep(a,dt,raw){
 const g=a.g.position,on=P.air===a&&!a.dead,up=btn.jump||K.Space,down=btn.act||K.ShiftLeft||K.ShiftRight;
 a.rpm=clamp(a.rpm+(on?.55:-.35)*dt,0,1);a.rotor.rotation.y+=dt*30*a.rpm;a.tr.rotation.x+=dt*34*a.rpm;
 const lift=a.rpm>.85&&!a.dead;
 if(lift){const ty=up?9:down?-7:0;a.vel.y+=(ty-a.vel.y)*Math.min(1,2.2*dt)}else a.vel.y-=9.8*dt*(a.dead?1:1-a.rpm*.9);
 const th=on&&!a.landed?clamp(-raw.y,-1,1):0,turn=on?clamp(raw.x,-1,1):0;
 if(on)a.yaw-=turn*(a.landed?.6:1.5)*dt;
 const f=fwd(a.yaw);a.vel.x+=f[0]*th*20*dt;a.vel.z+=f[1]*th*20*dt;const dmp=Math.exp(-(a.landed?6:.7)*dt);a.vel.x*=dmp;a.vel.z*=dmp;
 const hs=Math.hypot(a.vel.x,a.vel.z);if(hs>42){a.vel.x*=42/hs;a.vel.z*=42/hs}
 if(a.dead){a.yaw+=4*dt;fx('black',g.x,g.y,g.z)}
 const py=g.y;g.x+=a.vel.x*dt;g.y+=a.vel.y*dt;g.z+=a.vel.z*dt;g.y=Math.min(g.y,230);
 // buildings: push out sideways when below roof level
 let hit=0;for(const R of rects){if(!R.h||R.x1-R.x0<1.5&&R.z1-R.z0<1.5)continue;if(g.y-1.2<R.h&&py-1.2<R.h-.3){const c={x:g.x,z:g.z};if(pushRect(c,3,R)){g.x=c.x;g.z=c.z;hit=1}}}
 g.x=clamp(g.x,-1500,1500);g.z=clamp(g.z,-1500,1500);
 if(hit){const sp=Math.hypot(a.vel.x,a.vel.z);if(sp>10){airDamage(a,sp*1.2);shake=Math.min(1,sp/25);sfxCrash(sp)}a.vel.x*=-.3;a.vel.z*=-.3}
 const fl=airFloor(g.x,g.z,g.y);
 if(g.y<=fl){if(a.vel.y<-9||a.dead||planeFloor(g.x,g.z)<-1){explode(g.x,g.y-1,g.z);a.dead=true;if(P.air===a){P.air=null;P.g.visible=true;die()}removeAir(a);return}
  g.y=fl;a.vel.y=Math.max(0,a.vel.y);a.landed=true}else a.landed=g.y>fl+.3?false:a.landed;
 a.g.rotation.y=a.yaw;a.g.rotation.x+=((a.landed?0:-th*.22-.02)-a.g.rotation.x)*Math.min(1,4*dt);a.g.rotation.z+=((a.landed?0:-turn*.22)-a.g.rotation.z)*Math.min(1,4*dt);
 if(on&&!a.landed){for(const q of peds.concat(npcs)){if(!isAlive(q))continue;const dx=q.g.position.x-g.x,dz=q.g.position.z-g.z;if(dx*dx+dz*dz<30&&g.y-q.g.position.y<4)hurtActor(q,200,dx*3,dz*3,8,true)}}
 if(a.hp<a.maxHp*.4&&!a.dead&&Math.random()<dt*8)fx('smoke',g.x,g.y+.5,g.z+.0)}
function removeAir(a){scene.remove(a.g);airs.splice(airs.indexOf(a),1);const k=a.pad;setTimeout(()=>{if(!airs.some(o=>o.pad===k))spawnAir(k)},60000)}
function enterAir(a){P.air=a;P.g.visible=false;setAim(false);a.landed=g0(a);banner('Вверх — подъём, Вниз — спуск','#38e1ff')}
const g0=a=>a.g.position.y<=airFloor(a.g.position.x,a.g.position.z,a.g.position.y)+.3;
function exitAir(){const a=P.air;if(!a)return;const g=a.g.position;if(!a.landed&&!a.dead&&g.y>airFloor(g.x,g.z,g.y)+3){banner('Сначала приземлись','#ffd23f');return}
 if(g.y-1.45>groundY(g.x,g.z)+1){banner('Выйти можно только на земле','#ffd23f');return}
 P.air=null;const f=fwd(a.yaw);P.g.position.set(g.x-f[1]*3.2,g.y-1.45,g.z+f[0]*3.2);P.heading=a.yaw;P.g.visible=true;P.vy=0}

// ---------- airport island and airliner ----------
const AX0=H+70,AX1=H+340,AZ=340,BRZ=L(3),RWX=H+270;
{const isl=shadowy(new THREE.Mesh(new THREE.BoxGeometry(AX1-AX0,4,AZ*2),[concrete,concrete,std(0x8d8f8a,.95,0,{map:gravel}),concrete,concrete,concrete]),false);isl.position.set((AX0+AX1)/2,-2,0);scene.add(isl);
 const brd=shadowy(new THREE.Mesh(new THREE.BoxGeometry(AX0-H+10,1,14),std(0x55595f,.9,0,{map:asphalt})),false);brd.position.set((H+AX0)/2,-.5,BRZ);scene.add(brd);
 for(let x=H+22;x<AX0;x+=14)scene.add(shadowy(new THREE.Mesh(bx(1.6,6,1.6,x,-3.5,BRZ),concrete)));
 for(const s of [-1,1])scene.add(new THREE.Mesh(bx(AX0-H+10,.7,.3,(H+AX0)/2,.35,BRZ+s*7),concrete));
 const rw=new THREE.Mesh(new THREE.PlaneGeometry(46,AZ*2-30).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({roughness:.9,map:canvasTex(128,1024,(g,w,h)=>{g.fillStyle='#34363a';g.fillRect(0,0,w,h);noise(g,w,h,6000,.25,20,110);g.fillStyle='#f2f2f2';
  for(let y=40;y<h-40;y+=60)g.fillRect(w/2-2,y,4,30);g.fillRect(6,0,3,h);g.fillRect(w-9,0,3,h);for(const y0 of [8,h-38])for(let x=14;x<w-14;x+=10)g.fillRect(x,y0,6,30)},true)}));
 rw.position.set(RWX,.02,0);rw.receiveShadow=SHADOWS;scene.add(rw);
 const apron=new THREE.Mesh(new THREE.PlaneGeometry(110,AZ*2-60).rotateX(-Math.PI/2),std(0x6c6e70,.92,0,{map:asphalt}));apron.position.set(AX0+105,.015,0);apron.receiveShadow=SHADOWS;scene.add(apron);
 const term=std(0x2e5770,.1,.7,{envMapIntensity:1.4});addBox(AX0+28,0,26,14,0,16,term);addBox(AX0+28,0,30,150,0,10,glassMats[0]);rects.push({x0:AX0+13,x1:AX0+43,z0:-75,z1:75,h:16});
 const sg=new THREE.Mesh(new THREE.PlaneGeometry(40,5),new THREE.MeshBasicMaterial({map:canvasTex(512,64,g=>{g.fillStyle='#14324a';g.fillRect(0,0,512,64);g.fillStyle='#fff';g.font='bold 40px "Russo One",Arial,sans-serif';g.textAlign='center';g.fillText('АЭРОПОРТ ЗАЛИВ',256,46)},true)}));
 sg.rotation.y=Math.PI/2;sg.position.set(AX0+43.2,7.5,0);scene.add(sg);
 scene.add(shadowy(new THREE.Mesh(new THREE.CylinderGeometry(2.5,3.2,42,14).translate(AX0+30,21,150),std(0xd8d4cc,.8))),new THREE.Mesh(new THREE.CylinderGeometry(6,4.5,5,12).translate(AX0+30,44,150),term));
 rects.push({x0:AX0+27,x1:AX0+33,z0:147,z1:153,h:46});
 for(const z of [-220,-160]){const hg=shadowy(new THREE.Mesh(new THREE.CylinderGeometry(18,18,42,20,1,false,0,Math.PI).rotateZ(Math.PI/2).rotateY(Math.PI/2).scale(1,.8,1).translate(AX0+40,0,z),std(0x9aa3ab,.5,.6)));scene.add(hg);rects.push({x0:AX0+19,x1:AX0+61,z0:z-18,z1:z+18,h:14})}
 const rl=new THREE.Points(new THREE.BufferGeometry().setFromPoints([...Array(48)].map((_,k)=>new THREE.Vector3(RWX+(k%2?24:-24),.4,-AZ+30+(k>>1)*27))),new THREE.PointsMaterial({color:0x9fd8ff,size:1.4,toneMapped:false}));scene.add(rl)}
function inIsland(x,z){return x>AX0&&x<AX1&&Math.abs(z)<AZ}
function inBridge(x,z){return x>H&&x<=AX0+1&&Math.abs(z-BRZ)<6.2}
// airliner
const fuseTex=canvasTex(512,1024,(g,w,h)=>{g.fillStyle='#f4f5f7';g.fillRect(0,0,w,h);g.fillStyle='#1b4fa0';for(const u of [.25,.75]){g.fillRect(u*w-40,0,80,h);g.fillStyle='#f2b01e';g.fillRect(u*w-40,0,10,h);g.fillStyle='#1b4fa0'}
 g.fillStyle='#bfc4ca';g.fillRect(.5*w-60,0,120,h);g.fillStyle='#1d2630';for(const u of [.25,.75])for(let y=90;y<h-140;y+=26)g.fillRect(u*w-6+(u<.5?-30:30)*0,y,14,16)},true);
const planeM=std(0xffffff,.35,.3,{map:fuseTex,envMapIntensity:1}),wingM=std(0xd9dde2,.35,.5,{side:THREE.DoubleSide}),engM=std(0x9aa1a8,.3,.8),darkM=std(0x15181c,.5,.3);
function trap(root0,root1,tx,tip0,tip1,th){const s=new THREE.Shape();s.moveTo(0,root0);s.lineTo(tx,tip0);s.lineTo(tx,tip1);s.lineTo(0,root1);s.lineTo(0,root0);return new THREE.ExtrudeGeometry(s,{depth:th,bevelEnabled:false}).rotateX(Math.PI/2)}
let planes=[];
function makePlane(x,z,yaw){const g=new THREE.Group();g.rotation.order='YXZ';
 const add=(geo,m,px=0,py=0,pz=0)=>{const o=shadowy(new THREE.Mesh(geo,m),true,false);o.position.set(px,py,pz);g.add(o);return o};
 add(new THREE.CylinderGeometry(2.7,2.7,40,24,1,true).rotateX(Math.PI/2),planeM,0,0,0);
 add(new THREE.SphereGeometry(2.7,24,14,0,Math.PI*2,0,Math.PI/2).rotateX(-Math.PI/2).scale(1,.92,2),planeM,0,0,-20);
 add(new THREE.SphereGeometry(1.6,16,8,0,Math.PI*2,0,1).rotateX(-Math.PI/2-.35).scale(1,.6,1),darkM,0,1.2,-23.6);
 add(new THREE.CylinderGeometry(.5,2.7,12,24,1,true).rotateX(Math.PI/2).translate(0,0,26).rotateX(-.08),planeM,0,.6,0);
 for(const s of [-1,1]){const w=add(trap(-4,5,23,7,10.5,.6),wingM,0,-1.2,0);w.scale.x=s;const hs=add(trap(-1.5,3,9,4.5,6,.3),wingM,0,1.4,27);hs.scale.x=s;
  add(new THREE.CylinderGeometry(1.5,1.3,5.5,18).rotateX(Math.PI/2),engM,s*8.5,-2.6,-1.5);add(new THREE.CircleGeometry(1.35,18).rotateY(Math.PI),darkM,s*8.5,-2.6,-4.26);
  add(new THREE.CylinderGeometry(.55,.55,.5,12).rotateZ(Math.PI/2),darkM,s*2.2,-3.6,2)}
 const fin=add(trap(-.5,5,10,6.5,9.5,.4).rotateZ(Math.PI/2),wingM,.2,1.6,25);
 add(new THREE.CylinderGeometry(.45,.45,.4,12).rotateZ(Math.PI/2),darkM,0,-3.6,-15);
 const lights=[new THREE.Mesh(new THREE.SphereGeometry(.3,8,6),redM),new THREE.Mesh(new THREE.SphereGeometry(.3,8,6),new THREE.MeshBasicMaterial({color:0x22ff66}))];lights[0].position.set(-23,-1.1,9);lights[1].position.set(23,-1.1,9);g.add(...lights);
 const sh=blob(40,44);sh.position.y=-PGEAR+.05;g.add(sh);g.position.set(x,PGEAR,z);scene.add(g);
 const pl={g,p:g.position,yaw,pitch:0,roll:0,speed:0,thr:0,ground:true,hp:300,maxHp:300,dead:false,home:[x,z,yaw]};planes.push(pl);return pl}
const PGEAR=3.85;
function planeDamage(pl,d){if(pl.dead)return;pl.hp-=d;if(pl.hp<=0)crashPlane(pl)}
function crashPlane(pl){if(pl.dead)return;pl.dead=true;const g=pl.p;for(let k=0;k<5;k++)explode(g.x+rnd(-12,12),Math.max(1,g.y),g.z+rnd(-12,12));if(P.plane===pl){P.plane=null;P.g.visible=true;P.g.position.set(g.x,groundY(g.x,g.z),g.z);die()}
 scene.remove(pl.g);planes.splice(planes.indexOf(pl),1);setTimeout(()=>{if(!planes.length)makePlane(...pl.home)},45000)}
function planeFloor(x,z){return inIsland(x,z)||Math.abs(x)<H+15&&Math.abs(z)<H+15||inBridge(x,z)?groundY(x,z):-1.3}
function planeStep(pl,dt,raw){
 const on=P.plane===pl&&!P.dead,g=pl.p;
 if(on){if(btn.jump||K.Space)pl.thr=Math.min(1,pl.thr+.45*dt);if(btn.act||K.ShiftLeft||K.ShiftRight)pl.thr=Math.max(0,pl.thr-.6*dt)}else pl.thr=Math.max(0,pl.thr-dt*.3);
 const sx=on?clamp(raw.x,-1,1):0,sy=on?clamp(raw.y,-1,1):0;
 pl.speed+=(pl.thr*11-pl.speed*.085-9.8*Math.sin(pl.pitch)-(pl.ground&&pl.thr<.05?4:0))*dt;pl.speed=Math.max(0,pl.speed);
 if(pl.ground){pl.yaw-=sx*.45*dt*Math.min(1,pl.speed/6);pl.roll*=.9;
  if(pl.speed>42&&sy>.2)pl.pitch=Math.min(.28,pl.pitch+.3*dt);else pl.pitch=Math.max(0,pl.pitch-.4*dt);
  const f=fwd(pl.yaw);g.x+=f[0]*pl.speed*dt;g.z+=f[1]*pl.speed*dt;g.y=planeFloor(g.x,g.z)+PGEAR;
  if(pl.pitch>.12&&pl.speed>44){pl.ground=false;if(on)banner('Взлёт!','#38e1ff')}
  if(g.y<PGEAR-1){crashPlane(pl);return}}
 else{pl.roll+=(sx*.85-pl.roll)*Math.min(1,1.6*dt);pl.yaw-=9.8*Math.tan(pl.roll)/Math.max(pl.speed,35)*dt*1.4;
  pl.pitch=clamp(pl.pitch+sy*.55*dt,-.75,.7);
  if(pl.speed<40){pl.pitch-=(40-pl.speed)*.012*dt;g.y-=(40-pl.speed)*.35*dt}
  const cp=Math.cos(pl.pitch),f=fwd(pl.yaw);g.x+=f[0]*cp*pl.speed*dt;g.z+=f[1]*cp*pl.speed*dt;g.y+=Math.sin(pl.pitch)*pl.speed*dt;g.y=Math.min(g.y,700);
  g.x=clamp(g.x,-1800,1800);g.z=clamp(g.z,-1800,1800);
  for(const R of rects){if(!R.h)continue;if(g.x>R.x0-14&&g.x<R.x1+14&&g.z>R.z0-14&&g.z<R.z1+14&&g.y-2<R.h){crashPlane(pl);return}}
  const fl=planeFloor(g.x,g.z);
  if(g.y<=fl+PGEAR){const vs=Math.sin(pl.pitch)*pl.speed;if(fl>-1&&vs>-9&&Math.abs(pl.roll)<.4&&pl.pitch>-.2){pl.ground=true;g.y=fl+PGEAR;pl.pitch=Math.max(0,pl.pitch);if(on)banner('Посадка','#5fe08a')}else{crashPlane(pl);return}}}
 pl.g.rotation.set(pl.pitch,pl.yaw,-pl.roll);
 if(pl.hp<pl.maxHp*.4&&Math.random()<dt*10)fx('black',g.x,g.y,g.z+0);
 if(pl.speed>3&&pl.ground)for(const a of peds.concat(npcs)){if(!isAlive(a))continue;const dx=a.g.position.x-g.x,dz=a.g.position.z-g.z;if(dx*dx+dz*dz<70)hurtActor(a,300,dx,dz,6,true)}
 if(pl.ground&&pl.speed>4)for(const v of vehicles){if(v.dead)continue;const dx=v.p.x-g.x,dz=v.p.z-g.z;if(dx*dx+dz*dz<60)carDamage(v,200,true,true,v.p.x,v.p.z)}}
function enterPlane(pl){P.plane=pl;P.g.visible=false;setAim(false);if(wanted<2)setWanted(2);bigTitle('Самолёт угнан!','Газ + до 160 км/ч, потом джойстик на себя');}
function exitPlane(){const pl=P.plane;if(!pl)return;if(!pl.ground||pl.speed>3){banner('Сначала приземлись и остановись','#ffd23f');return}
 P.plane=null;const f=fwd(pl.yaw);P.g.position.set(pl.p.x-f[1]*6,groundY(pl.p.x,pl.p.z),pl.p.z+f[0]*6);P.g.visible=true}
makePlane(RWX,AZ-40,0);

// ---------- world setup ----------
for(let k=0;k<TRAF;k++){const [i,j]=[Math.random()*(N+1)|0,Math.random()*(N+1)|0];spawnTraffic(i,j,k%7===3?'moto':undefined)}
for(let k=0;k<12;k++){const i=Math.random()*N|0,j=Math.random()*N|0,side=pick(D4),t=rnd(-18,18);
 const x=BC(i)+(side[0]?side[0]*29:t),z=BC(j)+(side[1]?side[1]*29:t);makeCar('parked',x,z,side[0]?0:Math.PI/2)}
for(const h of houses){const c=h.owned&&homeData[h.id].car;if(c){const v=makeCar('parked',h.spot.x,h.spot.z,0,c[0],c[1]);v.owned=true}}
makeCar('parked',L(3)+6,-10,0);makeCar('parked',L(3)+5.5,-3,0,'moto');
for(let k=0;k<5;k++){const i=Math.random()*N|0,j=Math.random()*N|0,side=pick(D4),t=rnd(-18,18);makeCar('parked',BC(i)+(side[0]?side[0]*28.6:t),BC(j)+(side[1]?side[1]*28.6:t),side[0]?0:Math.PI/2,'moto')}
for(const p of peds)placePed(p);
addMoney(0);drawStars();

// ---------- input ----------
const cv=$('c'),joyEl=$('joy'),knob=$('knob');
cv.addEventListener('pointerdown',e=>{
 if(PX(e)<VW()*.45&&joy.id===null){joy.id=e.pointerId;joy.ox=PX(e);joy.oy=PY(e);joy.x=joy.y=0;joyEl.style.left=PX(e)+'px';joyEl.style.top=PY(e)+'px';joyEl.style.display='block';knob.style.transform=''}
 else if(cam.id===null){cam.id=e.pointerId;cam.lx=PX(e);cam.ly=PY(e);if(e.pointerType==='mouse'&&W.aim&&e.button===0){btn.fire=true;playerShoot()}}
 $('hint').style.display='none';if(AC&&AC.state==='suspended')AC.resume();e.preventDefault()});
addEventListener('pointermove',e=>{
 if(e.pointerId===joy.id){let dx=PX(e)-joy.ox,dy=PY(e)-joy.oy;const d=Math.hypot(dx,dy);if(d>55){dx*=55/d;dy*=55/d}joy.x=dx/55;joy.y=dy/55;knob.style.transform=`translate(${dx}px,${dy}px)`}
 else if(e.pointerId===cam.id){if(W.aim){cam.yaw-=(PX(e)-cam.lx)*.0035;cam.aimP=clamp(cam.aimP+(PY(e)-cam.ly)*.003,-.7,.9)}else{cam.yaw-=(PX(e)-cam.lx)*.006;cam.pitch=clamp(cam.pitch+(PY(e)-cam.ly)*.004,.05,1.2)}cam.lx=PX(e);cam.ly=PY(e);cam.drag=time}});
const up=e=>{if(e.pointerType==='mouse')btn.fire=false;if(e.pointerId===joy.id){joy.id=null;joy.x=joy.y=0;joyEl.style.display='none'}if(e.pointerId===cam.id)cam.id=null};
addEventListener('pointerup',up);addEventListener('pointercancel',up);
function hold(id,down,upf){const b=$(id);b.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();b.classList.add('down');down()});
 const u=()=>{b.classList.remove('down');upf&&upf()};b.addEventListener('pointerup',u);b.addEventListener('pointercancel',u);b.addEventListener('pointerleave',u)}
hold('bEnter',toggleCar);hold('bAct',()=>{btn.act=true;punch()},()=>btn.act=false);hold('bJump',()=>{btn.jump=true;jump()},()=>btn.jump=false);
hold('bFire',()=>{btn.fire=true;playerShoot()},()=>btn.fire=false);hold('bWeap',swapWeapon);hold('bAim',()=>setAim(!W.aim));hold('bRadio',nextStation);
addEventListener('keydown',e=>{if(e.repeat)return;K[e.code]=true;const c=e.code;if(c==='KeyE')toggleCar();if(c==='Space'){jump();e.preventDefault()}if(c==='KeyQ')punch();
 if(c==='KeyR')reload();if(c==='Digit1')selWeapon(0);if(c==='Digit2')selWeapon(1);if(c==='Digit3')selWeapon(2);if(c==='Digit4')selWeapon(3);if(c==='KeyC')setAim(!W.aim);if(c==='KeyT'&&(P.car||P.air||P.plane))nextStation();if(c==='Escape'&&shopOpen)closeShop();if(c==='Tab'){swapWeapon();e.preventDefault()}});
addEventListener('keyup',e=>K[e.code]=false);
cv.addEventListener('contextmenu',e=>{e.preventDefault();setAim(!W.aim)});
addEventListener('blur',()=>{for(const k in K)K[k]=false;btn.fire=btn.act=btn.jump=false});
document.addEventListener('touchmove',e=>{if(!(e.target.closest&&e.target.closest('#start,#shop .sc')))e.preventDefault()},{passive:false});
document.addEventListener('gesturestart',e=>e.preventDefault());
document.querySelectorAll('#qual button').forEach(b=>{b.classList.toggle('on',b.dataset.q===Q);b.addEventListener('click',()=>{if(b.dataset.q===Q)return;try{ZS.setItem('zn.q',b.dataset.q)}catch(e){}reloadGame()})});
$('play').addEventListener('click',()=>{goLandscape();audioInit();started=true;document.body.classList.remove('pre');$('start').style.display='none';cam.yaw=Math.PI/2;setTimeout(()=>$('hint').style.display='none',9000)});
function input(){let x=joy.x,y=joy.y;if(K.KeyA||K.ArrowLeft)x-=1;if(K.KeyD||K.ArrowRight)x+=1;if(K.KeyW||K.ArrowUp)y-=1;if(K.KeyS||K.ArrowDown)y+=1;
 const raw={x:clamp(x,-1,1),y:clamp(y,-1,1)},m=Math.hypot(raw.x,raw.y),n=m>1?m:1;return{raw,mv:{x:raw.x/n,y:raw.y/n,m:m<.12?0:Math.min(1,m)}}}

// ---------- shops, outfits, paint garage ----------
let shopOpen=null,nearShop=null,painting=null;
const OUTFITS=[[0x1f8f87,'Бирюзовая куртка'],[0xb3121b,'Красная куртка'],[0x1c1c1c,'Чёрный костюм'],[0xf2f2f2,'Белая рубашка'],[0xe0a21b,'Жёлтая толстовка'],[0x3a86c8,'Синяя рубашка'],[0x5b6b3a,'Хаки'],[0xff9eb5,'Розовая гавайка']];
function setOutfit(hex){const t=makePerson(hex,0xe0ac82,0x22252b,0x1b1410,true);P.g.children[0].geometry=t.g.children[0].geometry;P.armL.geometry=t.armL.geometry;P.armR.geometry=t.armR.geometry;scene.remove(t.g);P.outfit=hex;try{ZS.setItem('zn.outfit',hex)}catch(e){}}
try{const o=+ZS.getItem('zn.outfit');if(o)setOutfit(o)}catch(e){}
const giveAmmo=(i,n)=>{W.ammo[i]+=n};
const SHOPS={
 gun:{t:'Оружейный магазин',items:()=>[
  {n:'Патроны для пистолета ×24',p:60,buy:()=>giveAmmo(1,24)},
  W.own[2]?{n:'Патроны для автомата ×60',p:150,buy:()=>giveAmmo(2,60)}:{n:'Автомат + 90 патронов',p:1200,buy:()=>{W.own[2]=1;giveAmmo(2,90);selWeapon(2);finishReload()}},
  W.own[3]?{n:'Патроны для дробовика ×12',p:120,buy:()=>giveAmmo(3,12)}:{n:'Дробовик + 18 патронов',p:900,buy:()=>{W.own[3]=1;giveAmmo(3,18);selWeapon(3);finishReload()}},
  {n:'Бронежилет',p:300,ok:()=>P.armor<100,buy:()=>P.armor=100}]},
 pharm:{t:'Аптека',items:()=>[{n:'Бинт: +30 здоровья',p:30,ok:()=>P.hp<100,buy:()=>P.hp=Math.min(100,P.hp+30)},{n:'Аптечка: полное здоровье',p:100,ok:()=>P.hp<100,buy:()=>P.hp=100},{n:'Лёгкая броня: +50',p:200,ok:()=>P.armor<100,buy:()=>P.armor=Math.min(100,P.armor+50)}]},
 cafe:{t:'Кафе',items:()=>[{n:'Кофе: +15 здоровья',p:10,ok:()=>P.hp<100,buy:()=>P.hp=Math.min(100,P.hp+15)},{n:'Бургер: +40 здоровья',p:25,ok:()=>P.hp<100,buy:()=>P.hp=Math.min(100,P.hp+40)},{n:'Большой обед: полное здоровье',p:50,ok:()=>P.hp<100,buy:()=>P.hp=100}]},
 clothes:{t:'Магазин одежды',items:()=>OUTFITS.map(([c,n])=>({n,p:80,col:c,ok:()=>P.outfit!==c&&!(c===0x1f8f87&&!P.outfit),buy:()=>setOutfit(c)}))},
 house:{t:'Дом',items:()=>{const h=shopOpen;return h.owned?[{n:'Отдохнуть: здоровье и броня',p:0,ok:()=>P.hp<100||P.armor<50,buy:()=>{P.hp=100;P.armor=Math.max(P.armor,50)}},{n:'Поспать до утра',p:0,buy:()=>{tod=8;closeShop();banner('Доброе утро','#ffd23f')}}]:[{n:'Купить '+h.title.toLowerCase(),p:h.price,buy:()=>{homeData[h.id]={};saveHomes();homeRefresh()},done:'Дом твой! Машину ставь на зелёную площадку у дороги — она сохранится'}]}},
 cars:{t:'Автосалон',items:()=>[{n:'Мотоцикл',p:900,buy:()=>buyCar('moto')},{n:'Хэтчбек',p:1500,buy:()=>buyCar('hatch')},{n:'Седан',p:2000,buy:()=>buyCar('sedan')},{n:'Внедорожник',p:3000,buy:()=>buyCar('suv')},{n:'Спорткар',p:6000,buy:()=>buyCar('sport')}]}};
function buyCar(type){const hm=homeOf();if(hm){parkAtHome(hm,type,pick(carCols));closeShop();banner('Машина ждёт у твоего дома','#5fe08a');return}const s=shopOpen;let x,z,h;if(s.nx){x=s.cx+s.nx*29.4;z=s.wz;h=0}else{x=s.wx;z=s.cz+s.nz*29.4;h=Math.PI/2}
 for(const v of [...vehicles])if(v.kind==='parked'&&!v.mis&&Math.hypot(v.p.x-x,v.p.z-z)<6)removeCar(v);
 const v=makeCar('parked',x,z,h,type,pick(carCols));v.owned=true;closeShop();banner('Машина ждёт у дороги','#5fe08a')}
function openShop(s){shopOpen=s;setAim(false);btn.fire=btn.act=false;for(const k in K)K[k]=false;joy.id=null;joy.x=joy.y=0;$('joy').style.display='none';$('shT').textContent=s.title||SHOPS[s.kind].t;renderShop('');$('shop').style.display='grid'}
function closeShop(){shopOpen=null;$('shop').style.display='none';last=performance.now()}
function renderShop(msg){const L=$('shL');L.innerHTML='';$('shM').textContent=msg||'Деньги: $'+money.toLocaleString('ru-RU');
 for(const it of SHOPS[shopOpen.kind].items()){const b=document.createElement('button'),ok=(!it.ok||it.ok()),cash=money>=it.p;b.disabled=!ok||!cash;
  if(it.col!=null){const sw=document.createElement('i');sw.style.background='#'+new THREE.Color(it.col).getHexString();b.appendChild(sw)}
  b.appendChild(document.createTextNode(it.n));const pr=document.createElement('b');pr.textContent=!ok?'есть':it.p?'$'+it.p:'бесплатно';b.appendChild(pr);
  b.addEventListener('click',()=>{if(money<it.p||(it.ok&&!it.ok()))return;addMoney(-it.p);it.buy();saveW();if(shopOpen)renderShop(it.done||'Куплено: '+it.n)});L.appendChild(b)}}
$('shX').addEventListener('click',closeShop);
function garageStep(dt){
 const car=P.car;
 if(painting){painting.t-=dt;car&&(car.speed=0);if(painting.t<=0){const v=painting.v,cols=carCols.filter(c=>c!==v.col);repairCar(v,pick(cols));clearLaw();painting.g.lock=true;painting=null;$('fade').classList.remove('on');banner('Новый цвет. Розыск снят!','#5fe08a')}return}
 for(const g of garages){const inside=car&&!P.dead&&Math.abs(car.p.x-(g.gx))<6&&Math.abs(car.p.z-g.gz)<4.6;
  if(!inside){g.lock=false;continue}if(g.lock||Math.abs(car.speed)>3)continue;
  g.lock=true;if(money<250){banner('Покраска стоит $250','#ff6b6b');continue}
  if(car.dead||car.burn!=null)continue;addMoney(-250);painting={t:2.2,v:car,g};$('fade').classList.add('on')}}

// ---------- minimap: radar centred on the player ----------
const mm=$('map').getContext('2d'),MS=256,BX0=-H-80,BZ0=-AZ-120,BSPAN=Math.max(AX1+80-BX0,2*AZ+240),BPX=1536,BK=BPX/BSPAN,bp=(x,z)=>[(x-BX0)*BK,(z-BZ0)*BK];
let mcx=0,mcz=0,RK=1;const mp=(x,z)=>[(x-mcx)*RK+MS/2,(z-mcz)*RK+MS/2];
const mapBase=document.createElement('canvas');mapBase.width=mapBase.height=BPX;{
 const g=mapBase.getContext('2d'),fr=(x0,z0,x1,z1,c)=>{const a=bp(x0,z0),b=bp(x1,z1);g.fillStyle=c;g.fillRect(a[0],a[1],b[0]-a[0],b[1]-a[1])};
 fr(BX0,BZ0,BX0+BSPAN,BZ0+BSPAN,'#2b7c99');fr(-H-15,-H-15,H+15,H+15,'#4a4f57');fr(H,BRZ-7,AX0,BRZ+7,'#4a4f57');fr(AX0,-AZ,AX1,AZ,'#8a8c88');fr(AX0+50,-AZ+30,AX0+160,AZ-30,'#6c6e70');fr(RWX-23,-AZ+15,RWX+23,AZ-15,'#34363a');
 for(let i=0;i<N;i++)for(let j=0;j<N;j++)fr(BC(i)-SW,BC(j)-SW,BC(i)+SW,BC(j)+SW,parks.has(i+','+j)?'#6fae5a':'#b9b1a3');
 for(const R of rects){if(R.x1-R.x0<2&&R.z1-R.z0<2)continue;fr(R.x0,R.z0,Math.max(R.x1,R.x0+1.5),Math.max(R.z1,R.z0+1.5),'#857b6e')}}
const PKC={cash:'#39ff8a',ammo:'#ffcc33',hp:'#ff4d5a',armor:'#4f9bff',bag:'#39ff8a'};
const edge=([a,b])=>[clamp(a,8,MS-8),clamp(b,8,MS-8)];
function drawMap(){
 const p=ppos(),R=P.plane?650:P.air?320:200;mcx=p.x;mcz=p.z;RK=MS/(2*R);
 mm.fillStyle='#2b7c99';mm.fillRect(0,0,MS,MS);
 {let sx=(mcx-R-BX0)*BK,sy=(mcz-R-BZ0)*BK,sw=2*R*BK,dx=0,dy=0,dw=MS,dh=MS,sh=sw;const k=MS/sw;
  if(sx<0){dx-=sx*k;dw+=sx*k;sw+=sx;sx=0}if(sy<0){dy-=sy*k;dh+=sy*k;sh+=sy;sy=0}if(sx+sw>BPX){const c=sx+sw-BPX;sw-=c;dw-=c*k}if(sy+sh>BPX){const c=sy+sh-BPX;sh-=c;dh-=c*k}
  if(sw>1&&sh>1)mm.drawImage(mapBase,sx,sy,sw,sh,dx,dy,dw,dh)}
 const dot=(x,z,r,c,s,clampE)=>{let q=mp(x,z);if(clampE)q=edge(q);const [a,b]=q;mm.fillStyle=c;mm.beginPath();mm.arc(a,b,r,0,7);mm.fill();if(s){mm.strokeStyle='#111';mm.lineWidth=2;mm.stroke()}};
 const icon=(x,z,bg,fg,t,clampE)=>{let q=mp(x,z);if(clampE)q=edge(q);else if(q[0]<-10||q[1]<-10||q[0]>MS+10||q[1]>MS+10)return;mm.fillStyle=bg;mm.beginPath();mm.arc(q[0],q[1],8,0,7);mm.fill();mm.fillStyle=fg;mm.fillText(t,q[0],q[1]+4)};
 for(const k of pickups)if(k.m.visible)dot(k.m.position.x,k.m.position.z,k.type==='bag'?6:2.5,PKC[k.type]);
 for(const n of npcs)if(n.alive)dot(n.g.position.x,n.g.position.z,3.5,n.kind==='cop'?'#4f8bff':'#ff3b3b');
 for(const v of vehicles)if(v.kind==='police')dot(v.p.x,v.p.z,6,(time*6|0)%2?'#ff2340':'#2a7bff',1);
 if(heli)dot(heli.g.position.x,heli.g.position.z,8,'#2a7bff',1);
 mm.font='bold 11px Rubik,sans-serif';mm.textAlign='center';
 for(const s of shops)icon(s.x,s.z,'#111',s.col,s.letter,s.kind==='house'&&s.owned);
 for(const a0 of airs)icon(a0.g.position.x,a0.g.position.z,'#38e1ff','#111','В');
 for(const g of garages)icon(g.gx,g.gz,'#ffd23f','#111','П');
 for(const pl of planes)if(pl!==P.plane)icon(pl.p.x,pl.p.z,'#ffffff','#14324a','✈',true);
 if(marker.visible){dot(marker.position.x,marker.position.z,9,'#'+beamMat.color.getHexString(),1,true);if(giverOn){const [a,b]=edge(mp(marker.position.x,marker.position.z));mm.fillStyle='#1b1b1b';mm.font='bold 12px Rubik,sans-serif';mm.fillText('Р',a,b+4)}}
 if(mis)for(const t of mis.targets){const q=t.p||t.g.position;dot(q.x,q.z,6,'#ff3344',1,true)}
 const h=P.plane?P.plane.yaw:P.air?P.air.yaw:P.car?P.car.heading:P.heading,f=fwd(h),x=MS/2,y=MS/2;
 mm.fillStyle='#fff';mm.strokeStyle='#111';mm.lineWidth=3;mm.beginPath();mm.moveTo(x+f[0]*13,y+f[1]*13);mm.lineTo(x-f[0]*8+f[1]*8,y-f[1]*8-f[0]*8);mm.lineTo(x-f[0]*8-f[1]*8,y-f[1]*8+f[0]*8);mm.closePath();mm.stroke();mm.fill();
}

// ---------- loop ----------
const camPos=new THREE.Vector3(),look=new THREE.Vector3(),lockM=new THREE.Mesh(new THREE.OctahedronGeometry(.16),new THREE.MeshBasicMaterial({color:0xff3344,toneMapped:false}));scene.add(lockM);
let last=performance.now(),uiT=0,lastLabels='';
function frame(now){
 requestAnimationFrame(frame);if(shopOpen){last=now;return}const dt=Math.min(.05,(now-last)/1000);last=now;time+=dt;
 const {raw,mv}=input();
 for(const v of [...vehicles]){
  if(v.kind==='traffic')trafficStep(v,dt);if(v.kind!=='parked'&&v.kind!=='wreck')spinWheels(v,dt);v.g.rotation.y=v.heading;v.g.rotation.x=v.tiltX||0;v.g.rotation.z=v.tiltZ||0;v.p.y+=(groundY(v.p.x,v.p.z)-v.p.y)*Math.min(1,10*dt);
  if(v.bar&&!v.dead&&(v.kind==='police'||v.deployed)){const on=(time*6|0)%2;v.bar[0].visible=!!on;v.bar[1].visible=!on}
  if(!v.dead){v.fxT=(v.fxT||0)-dt;const f=fwd(v.heading);
   if(v.burn!=null){v.burn-=dt;if(v.fxT<=0){fx('fire',v.p.x+f[0]*v.hl*.6,v.p.y+1,v.p.z+f[1]*v.hl*.6);fx('black',v.p.x,v.p.y+1.4,v.p.z);v.fxT=.06}if(v.burn<=0)explodeCar(v)}
   else if(v.hp<v.maxHp*.45&&v.fxT<=0){fx(v.hp<v.maxHp*.2?'black':'smoke',v.p.x+f[0]*v.hl*.6,v.p.y+1.1,v.p.z+f[1]*v.hl*.6);v.fxT=.14}}
  else if((v.wt-=dt)<0&&v!==P.car&&Math.hypot(v.p.x-ppos().x,v.p.z-ppos().z)>60)removeCar(v)}
 {const pp=ppos();for(const p of peds){const d=Math.hypot(p.g.position.x-pp.x,p.g.position.z-pp.z),vis=d<150;p.g.visible=vis;pedStep(p,dt,vis);if(d>240&&p.state!=='fly')placePed(p,true)}}
 debrisStep(dt);
 for(const n of [...npcs])npcStep(n,dt);
 fxStep(dt);for(const T of tracers)if(T.t>0&&(T.t-=dt)<=0)T.l.visible=false;
 if(started){
  W.cd-=dt;if(W.rel>0&&(W.rel-=dt)<=0)finishReload();if(W.aim&&(P.car||P.dead||!W.sel))setAim(false);garageStep(dt);homeStep();
  if(P.dead){if((P.deadT-=dt)<0)respawn(HOSP,250,'Больница')}
  else{if(P.air||P.plane){}else if(P.car)driveStep(P.car,dt,raw);else footStep(dt,mv);if(btn.fire||K.KeyF||K.ControlLeft)playerShoot()}
  for(const a of [...airs])flyStep(a,dt,raw);for(const pl of [...planes])planeStep(pl,dt,raw);
  lawStep(dt);if(heli)heliStep(heli,dt);radioStep();missionStep(dt);subStep(dt);audioStep();
  const p=ppos();
  for(const k of [...pickups]){if(k.t>0){if((k.t-=dt)<=0){const [x,z]=randSide();k.m.position.set(x,1.2,z);k.m.visible=true;k.taken=false}continue}
   if(!P.dead&&Math.hypot(k.m.position.x-p.x,k.m.position.z-p.z)<2.6&&collect(k)){if(k.keep){k.t=30;k.m.visible=false}else removePickup(k)}}
  const traffic=vehicles.filter(v=>v.kind==='traffic').length;if(traffic<TRAF){const [i,j]=nodeFar(80,400);spawnTraffic(i,j,Math.random()<.14?'moto':undefined)}
  const parked=vehicles.filter(v=>v.kind==='parked'&&!v.mis&&!v.owned);if(parked.length>20){let far=parked[0];for(const v of parked)if(Math.hypot(v.p.x-p.x,v.p.z-p.z)>Math.hypot(far.p.x-p.x,far.p.z-p.z))far=v;removeCar(far)}
  // mission target arrows and auto-aim lock
  arrows.forEach((a,k)=>{const t=mis&&mis.targets[k];a.visible=!!t;if(t){const q=t.p||t.g.position;a.position.set(q.x,q.y+(t.p?3.2:2.8)+Math.sin(time*4)*.2,q.z);a.rotation.y+=dt*2}});
  const lk=W.sel&&!W.aim&&!P.dead?autoAim():null;lockM.visible=!!lk;if(lk){lockM.position.set(lk.x,lk.y+(lk.type==='car'?1.6:lk.type==='heli'?2:.9),lk.z);lockM.rotation.y+=dt*4}
 }
 for(const k of pickups){k.m.rotation.y+=dt*2;k.m.position.y=1.2+Math.sin(time*3+k.m.position.x)*.2}
 marker.children[1].scale.setScalar(1+Math.sin(time*4)*.08);
 // camera
 const p=ppos(),car=P.car,air=P.air,pln=P.plane;
 if(!started){cam.yaw+=dt*.08;look.set(0,10,0);camPos.set(Math.sin(cam.yaw)*230,120,Math.cos(cam.yaw)*230)}
 else{
  if(pln&&time-cam.drag>1.3&&cam.id===null){cam.yaw+=wrapA(pln.yaw-cam.yaw)*Math.min(1,1.5*dt);cam.pitch+=((pln.ground?.16:.2-pln.pitch*.6)-cam.pitch)*Math.min(1,1.5*dt)}
  if(air&&time-cam.drag>1.3&&cam.id===null){cam.yaw+=wrapA(air.yaw-cam.yaw)*Math.min(1,1.8*dt);cam.pitch+=(.33-cam.pitch)*Math.min(1,dt)}
  if(car&&time-cam.drag>1.3&&cam.id===null){const target=car.heading+(car.speed<-2?Math.PI:car.speed>4?-Math.atan2(car.lat||0,car.speed)*.75:0);cam.yaw+=wrapA(target-cam.yaw)*Math.min(1,2.6*dt);cam.pitch+=(.27-cam.pitch)*Math.min(1,dt)}
  const AIM=W.aim&&!car&&!P.dead,dist=AIM?2.4:pln?62:air?17:car?(car.moto?6.5:10.5)+Math.abs(car.speed)*.06:P.dead?9:6.5,pit=AIM?cam.aimP:cam.pitch;look.set(p.x,p.y+(pln?3:car?1.3:1.6),p.z);
  if(AIM){const f=fwd(cam.yaw);look.x+=-f[1]*.6;look.z+=f[0]*.6;P.heading=cam.yaw;P.g.rotation.y=P.heading;P.aim=Math.max(P.aim,.2)}
  const cp=Math.cos(pit);let tx=look.x+Math.sin(cam.yaw)*cp*dist,ty=look.y+Math.sin(pit)*dist+(AIM?.15:.8),tz=look.z+Math.cos(cam.yaw)*cp*dist;
  const k=1-Math.exp(-(AIM?22:pln?6:car||air?9:14)*dt);camPos.x+=(tx-camPos.x)*k;camPos.y+=(Math.max(1,ty)-camPos.y)*k;camPos.z+=(tz-camPos.z)*k;
  if(shake>0){shake=Math.max(0,shake-dt*2.5);camPos.x+=(Math.random()-.5)*shake;camPos.y+=(Math.random()-.5)*shake}
 }
 dayStep(dt);lightsStep(dt,camPos.x,camPos.y,camPos.z);
 camera.position.copy(camPos);camera.lookAt(look);sky.position.copy(camPos);sun.position.set(look.x+SUN.x*200,look.y+SUN.y*200,look.z+SUN.z*200);sun.target.position.copy(look);skyMat.uniforms.t.value=time;waterN.offset.set(time*.01,time*.006);
 const fov=W.aim&&!car?(camera.aspect<1?60:48):(camera.aspect<1?74:62)+(car?Math.abs(car.speed)*.25:0);if(Math.abs(camera.fov-fov)>.1){camera.fov+=(fov-camera.fov)*Math.min(1,4*dt);camera.updateProjectionMatrix()}
 renderer.render(scene,camera);
 // HUD
 if((bannerT-=dt)<0)$('banner').classList.remove('on');
 if((mtT-=dt)<0)$('mt').classList.remove('on');
 if(hurtFx>0){hurtFx=Math.max(0,hurtFx-dt*.8);$('hurt').style.opacity=hurtFx}
 pGun.visible=W.sel>0;if(W.sel)pGun.geometry=GUNG[W.sel];
 if((uiT-=dt)<0&&started){uiT=.1;drawMap();
  $('clock').textContent=clockText();{const d=$('drift');if(driftPts>25&&car){d.style.display='block';d.innerHTML='ДРИФТ '+Math.round(driftPts)+'<small>×'+Math.max(1,Math.floor(driftPts/35))+' $</small>'}else d.style.display='none'}if((time%4)<dt*2)try{ZS.setItem('zn.tod',tod.toFixed(2))}catch(e){}
  $('hpb').style.width=Math.max(0,P.hp)+'%';$('arb').style.width=P.armor+'%';$('arw').style.display=P.armor>0?'block':'none';
  const sp=$('speed');sp.style.display=car||air||pln?'block':'none';if(pln){sp.firstChild.nodeValue=Math.round(pln.speed*3.6);sp.lastChild.textContent='км/ч · высота '+Math.max(0,Math.round(pln.p.y-PGEAR))+' м · газ '+Math.round(pln.thr*100)+'%'+(pln.ground&&pln.speed<44?' · взлёт с 160 км/ч':'')}if(air){sp.firstChild.nodeValue=Math.round(Math.hypot(air.vel.x,air.vel.z)*3.6);sp.lastChild.textContent='км/ч · высота '+Math.max(0,Math.round(air.g.position.y-1.45))+' м · корпус '+Math.max(0,Math.round(air.hp/air.maxHp*100))+'%'}if(car){sp.firstChild.nodeValue=Math.round(Math.abs(car.speed)*3.6);sp.lastChild.textContent='км/ч · кузов '+Math.max(0,Math.round(car.hp/car.maxHp*100))+'%'}
  $('ammo').textContent=W.sel?WEAP[W.sel].n+' · '+(W.rel>0?'перезарядка…':W.clip[W.sel]+' / '+W.ammo[W.sel]):'кулаки';saveW();
  nearShop=null;if(!car&&!P.dead){const g=P.g.position;for(const s of shops)if(Math.hypot(s.x-g.x,s.z-g.z)<2.2)nearShop=s}
  if(W.aim){const d=new THREE.Vector3();camera.getWorldDirection(d);const h=fireRay(camera.position,d,120,null);$('xh').classList.toggle('hit',!!h.ent)}
  let near=false;if(!car&&!air&&!pln){const g=P.g.position;near=vehicles.some(v=>!v.dead&&!v.fast&&Math.hypot(v.p.x-g.x,v.p.z-g.z)<4.6)||airs.some(a=>!a.dead&&Math.hypot(a.g.position.x-g.x,a.g.position.z-g.z)<5.5)||planes.some(pl=>Math.hypot(pl.p.x-g.x,pl.p.z-g.z)<16)}
  const labels=[!!car,!!air,!!pln,near,W.sel,!!nearShop,W.aim,W.own.join('')].join();
  if(labels!==lastLabels){lastLabels=labels;$('bEnter').textContent=car||air||pln?'Выйти':nearShop?'Войти':'Сесть';$('bEnter').classList.toggle('off',!car&&!air&&!pln&&!near&&!nearShop);$('bAct').textContent=pln?'Газ −':air?'Вниз':car?'Ручник':'Удар';
   $('bJump').style.display=car?'none':'block';$('bJump').textContent=pln?'Газ +':air?'Вверх':'Прыжок';$('bRadio').style.display=car&&!air?'block':'none';$('bFire').style.display=W.sel?'block':'none';$('bAim').style.display=!car&&!air&&!pln&&W.sel?'block':'none';$('bAim').textContent=W.aim?'Отмена':'Прицел';
   {let i=W.sel;for(let k=0;k<4;k++){i=(i+1)%4;if(W.own[i])break}$('bWeap').textContent=WEAP[i].n}}}
}
window.gameResult=()=>({money,wanted,missions:misIdx}); // boot.js → «Итог»
$('loading').remove();requestAnimationFrame(frame);
}
