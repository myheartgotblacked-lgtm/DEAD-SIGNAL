// شب زامبی‌ها ۸.۰ جنگل - سرور بازی (فقط Node.js لازم است، بدون npm install)
const http=require('http'),fs=require('fs'),crypto=require('crypto'),os=require('os');
const PORT=3002;
const html=fs.readFileSync(__dirname+'/index.html'),three=fs.readFileSync(__dirname+'/three.min.js');
const srv=http.createServer((q,r)=>{if(q.url.startsWith('/three.min.js')){r.writeHead(200,{'Content-Type':'text/javascript'});r.end(three)}else{r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});r.end(html)}});
const clients=new Set();let nid=0,zid=0;
const ADMIN_PASS='admin1111',admins=new Set();
// ---------- ذخیره‌ی دیتای بازیکن‌ها (داخل save.json کنار سرور) ----------
const SAVE=__dirname+'/save.json';let DB={};try{DB=JSON.parse(fs.readFileSync(SAVE,'utf8'))}catch(e){}
const MAX_PLAYERS=10,SKINS={default:0,santa:300,elf:300,frost:600,zombieslayer:800,golden:1500};
function saveProf(p){DB[p.name]={money:p.money,xp:p.xp,skin:p.skin,friends:p.friends,bought:p.bought}}
function autosave(){for(const p of Object.values(S.players))saveProf(p);try{fs.writeFileSync(SAVE,JSON.stringify(DB,null,1))}catch(e){}}
setInterval(autosave,20000);
// بتل پس: هر ۱۰۰ امتیاز یک سطح؛ هر سطح ۱۵۰$ جایزه
const lvl=p=>Math.floor((p.xp||0)/100)+1;
function addXP(p,n){const l0=lvl(p);p.xp=(p.xp||0)+n;const d=lvl(p)-l0;if(d>0){p.money+=150*d;say('🏅 '+p.name+' به سطح '+lvl(p)+' بتل‌پس رسید! +'+150*d+'$')}}

// ---------- WebSocket ساده ----------
srv.on('upgrade',(req,sock)=>{
  const k=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+k+'\r\n\r\n');
  sock.setNoDelay(true);
  if(clients.size>=MAX_PLAYERS){sock.end();return}
  const c={sock,buf:Buffer.alloc(0),id:++nid};clients.add(c);
  send(c,JSON.stringify({t:'init',id:c.id,walls:WALLS,wins:WINS.map(w=>[w.x,w.y,w.h,w.rm]),doors:DOORS.map(d=>[d.x,d.y,d.h,d.cost,d.secret]),buys:BUYS.map(b=>[b.w,b.x,b.y,b.f,WEP[b.w][0]]),box:[BOX.x,BOX.y],rooms:ROOMS,stars:STARS.map(a=>[a.x,a.y]),pres:PRES.map(a=>[a.x,a.y]),sn:[SN.x,SN.y]}));
  sock.on('data',d=>{c.buf=Buffer.concat([c.buf,d]);parse(c)});
  const bye=()=>{if(!clients.has(c))return;clients.delete(c);admins.delete(c.id);const p=S.players[c.id];if(p)say(p.name+' رفت');delete S.players[c.id]};
  sock.on('close',bye);sock.on('error',bye);
});
function parse(c){for(;;){const b=c.buf;if(b.length<2)return;const op=b[0]&15;let len=b[1]&127,o=2;
  if(len===126){if(b.length<4)return;len=b.readUInt16BE(2);o=4}else if(len===127){if(b.length<10)return;len=Number(b.readBigUInt64BE(2));o=10}
  const mk=(b[1]&128)?b.slice(o,o+4):null;if(mk)o+=4;if(b.length<o+len)return;
  const p=Buffer.from(b.slice(o,o+len));if(mk)for(let i=0;i<p.length;i++)p[i]^=mk[i&3];c.buf=b.slice(o+len);
  if(op===8){c.sock.end();return}if(op===1){try{onMsg(c,JSON.parse(p.toString()))}catch(e){}}}}
function send(c,s){const p=Buffer.from(s);let h;
  if(p.length<126)h=Buffer.from([129,p.length]);
  else if(p.length<65536){h=Buffer.alloc(4);h[0]=129;h[1]=126;h.writeUInt16BE(p.length,2)}
  else{h=Buffer.alloc(10);h[0]=129;h[1]=127;h.writeBigUInt64BE(BigInt(p.length),2)}
  if(!c.sock.destroyed)c.sock.write(Buffer.concat([h,p]))}

// ---------- بازی | نسخه ۷: ارسال شبکه بهینه‌شده ----------
const T=1/30,MW=4000,MH=3000,TH=20,OW=100,CS=25,GW=MW/CS,GH=MH/CS;
const rr=(x,y,h)=>h?[x-OW/2,y-TH/2,OW,TH]:[x-TH/2,y-OW/2,TH,OW];
// اتاق‌ها: 0 کتابخانه 1 سالن(شروع) 2 ناهارخوری 3 آشپزخانه 4 خواب 5 هال 6 کلیسا 7 گلخانه 8 مخفی
const ROOMS=[[1100,900,1500,1500],[1500,900,1900,1500],[1900,900,2400,1500],[2400,900,2900,1500],[1100,1500,1500,2100],[1500,1500,1900,2100],[1900,1500,2400,2100],[2400,1500,2900,2100],[1100,600,1500,900]];
// x,y,h,اتاقA,اتاقB,قیمت در (0=باز, -1=مخفی)
const PORTS=[[1500,1200,0,0,1,0],[1900,1200,0,1,2,750],[2400,1200,0,2,3,1250],[1700,1500,1,1,5,0],[1300,1500,1,0,4,1000],[1900,1800,0,5,6,1500],[2400,1800,0,6,7,2000],[2150,1500,1,2,6,1750],[2650,1500,1,3,7,2250],[1300,900,1,0,8,-1]]
  .map(([x,y,h,a,b,c])=>({x,y,h,a,b,cost:c,secret:c<0?1:0,open:c===0?1:0,r:rr(x,y,h)}));
const DOORS=PORTS.filter(p=>p.cost!==0),SECRET=PORTS[9];
const WINS=[[1100,1100,0,0],[1100,1350,0,0],[1700,900,1,1],[2050,900,1,2],[2250,900,1,2],[2650,900,1,3],[2900,1200,0,3],[2900,1800,0,7],[2650,2100,1,7],[2150,2100,1,6],[1700,2100,1,5],[1300,2100,1,4],[1100,1800,0,4]]
  .map(([x,y,h,rm])=>{const r=ROOMS[rm],s=h?(y===r[1]?-1:1):(x===r[0]?-1:1);return{x,y,h,rm,b:6,ox:h?x:x+s*45,oy:h?y+s*45:y,ix:h?x:x-s*45,iy:h?y-s*45:y,nx:h?0:s,ny:h?s:0,r:rr(x,y,h)}});
const WALLS=[];
for(const[x0,y0,x1,y1]of ROOMS){const ops=[...WINS,...PORTS];
  for(const[h,c,a,b]of[[1,y0,x0-TH/2,x1+TH/2],[1,y1,x0-TH/2,x1+TH/2],[0,x0,y0,y1],[0,x1,y0,y1]]){
    const gaps=ops.filter(o=>o.h==h&&(h?o.y:o.x)===c&&(h?o.x:o.y)>a&&(h?o.x:o.y)<b).map(o=>h?o.x:o.y).sort((p,q)=>p-q);
    let s=a;const push=(p,q)=>{if(q>p)WALLS.push(h?[p,c-TH/2,q-p,TH]:[c-TH/2,p,TH,q-p])};for(const g of gaps){push(s,g-OW/2);s=g+OW/2}push(s,b)}}
// قیمت دیوار، دمیج، سرعت، ساچمه، پخش، مهمات، نفوذ، برد، انفجار، اثر(1 کندی 2 آتش)
const WEP={pistol:[0,30,.3,1,.04,-1,0],revolver:[400,95,.45,1,.015,48,0],smg:[600,18,.08,1,.12,240,0],ak:[1500,34,.1,1,.06,210,0],shotgun:[800,20,.75,8,.28,48,0],rifle:[1200,55,.13,1,.02,180,0],
  sniper:[0,260,.9,1,0,30,1],minigun:[0,22,.045,1,.14,500,0],ray:[0,150,.35,1,0,60,1],flame:[0,9,.05,1,.18,400,1,300,0,2],launcher:[0,230,.9,1,.01,16,0,900,150,0],candy:[0,38,.07,1,.05,300,0,1100,0,1],golden:[1500,75,.07,1,.03,300,0]};
const BUYS=[{w:'revolver',x:1200,y:925,f:[0,1]},{w:'smg',x:1580,y:925,f:[0,1]},{w:'shotgun',x:2000,y:1475,f:[0,-1]},{w:'rifle',x:2885,y:1000,f:[-1,0]},{w:'ak',x:1515,y:1650,f:[1,0]},{w:'golden',x:1115,y:750,f:[1,0]}];
const BOX={x:1860,y:1380,t:0,res:null,who:0,l:0},BOXW=['sniper','minigun','ray','flame','launcher','rifle','ak','revolver','sniper','ray','minigun','flame','launcher'],SOLID=[[1830,1362,60,36]];
const STARS=[{x:1130,y:2070},{x:2860,y:935},{x:2380,y:2070}],SN={x:1000,y:1250,hits:0};
const PRES=[[1600,1400],[1700,1400],[1650,1430],[1130,1470],[2380,1470],[2870,1470],[1130,1560],[2870,2070],[1130,630],[1470,630]].map(([x,y])=>({x,y,got:0}));
const ZT=[[60,60,14,10,10],[30,120,11,7,15],[320,42,24,25,40],[2200,58,32,35,600]];
const COL=['#4cf','#fc4','#f6c','#6f6','#f84','#a8f','#fff','#4fa'];
let S,fx=[],msgs=[],BLK=null,GB=null,ACC=[];
function calcAcc(){ACC=ROOMS.map(()=>0);ACC[1]=1;let ch=1;while(ch){ch=0;for(const p of PORTS)if(p.open&&ACC[p.a]!==ACC[p.b]){ACC[p.a]=ACC[p.b]=1;ch=1}}}
function doorsChanged(){BLK=null;GB=null;calcAcc()}
reset();
const ENV={tod:.3,wx:4,wt:60,night:0},WX=['☀️ هوا صاف شد','🌧️ باران گرفت','⛈️ طوفان شد!','🌫️ مه غلیظ همه جا رو گرفت','❄️ برف می‌باره'];
const roomOf=(x,y)=>ROOMS.findIndex(r=>x>r[0]&&x<r[2]&&y>r[1]&&y<r[3]);
const blk=()=>BLK||(BLK=WALLS.concat(SOLID,DOORS.filter(d=>!d.open).map(d=>d.r)));
function reset(){const old=S&&S.players||{};S={players:old,z:[],items:[],wave:0,left:0,spawn:0,brk:10,over:0};
  for(const w of WINS)w.b=6;for(const d of PORTS)if(d.cost!==0)d.open=0;Object.assign(BOX,{t:0,res:null,who:0});Object.assign(SN,{hits:0});for(const a of[...STARS,...PRES])a.got=0;doorsChanged();for(const p of Object.values(old))Object.assign(p,fresh())}
function fresh(){return{x:1700+Math.random()*60-30,y:1200+Math.random()*80-40,a:0,hp:100,down:0,dead:0,bleed:0,rv:0,money:500,kills:0,wep:'pistol',own:['pistol'],am:{pistol:-1},cd:0,hurt:0,inp:{}}}
function say(s){msgs.push(s)}
function give(p,w){if(!p.own.includes(w)){if(p.own.length>=3)p.own[p.wep==='pistol'?2:p.own.indexOf(p.wep)]=w;else p.own.push(w)}p.am[w]=WEP[w][5];p.wep=w}
function onMsg(c,m){
  if(m.t==='join'&&!S.players[c.id]){const n=String(m.n||'بازیکن').slice(0,12),sv=DB[n]||{};
    S.players[c.id]=Object.assign({id:c.id,name:n,col:COL[c.id%COL.length],xp:sv.xp||0,skin:sv.skin||'default',friends:sv.friends||[],bought:sv.bought||['default']},fresh());
    S.players[c.id].money=sv.money!==undefined?sv.money:500;say(n+' وارد شد 🎄');return}
  // اسکین: خرید و انتخاب
  if(m.t==='skin'&&S.players[c.id]){const q=S.players[c.id];if(!SKINS.hasOwnProperty(m.s))return;
    if(q.bought.includes(m.s)){q.skin=m.s;return}
    if(q.money>=SKINS[m.s]){q.money-=SKINS[m.s];q.bought.push(m.s);q.skin=m.s;say('🛒 '+q.name+' اسکین '+m.s+' خرید')}return}
  // دوست: درخواست و پذیرش (با نام بازیکن)
  if(m.t==='friend'&&S.players[c.id]){const q=S.players[c.id],tg=Object.values(S.players).find(x=>x.name===m.n);if(!tg||tg===q)return;
    if(!q.friends.includes(tg.name)){q.friends.push(tg.name);if(!tg.friends.includes(q.name))tg.friends.push(q.name)}
    say('🤝 '+q.name+' و '+tg.name+' دوست شدن');return}
  if(m.t==='admin'){if(String(m.pw)===ADMIN_PASS){admins.add(c.id);send(c,JSON.stringify({t:'admin',ok:1}))}else send(c,JSON.stringify({t:'admin',ok:0}));return}
  if(m.t==='cheat'&&admins.has(c.id)){const q=S.players[c.id];if(!q)return;
    if(m.k==='money'){q.money+=1000;say('🛠️ '+q.name+': +1000$')}
    if(m.k==='hp'){q.hp=100;q.down=0;q.dead=0}
    if(m.k==='ammo'){for(const w of q.own)if(WEP[w][5]>0)q.am[w]=WEP[w][5]}
    if(m.k==='guns'){for(const w of Object.keys(WEP))if(!q.own.includes(w)){if(q.own.length<3)q.own.push(w);q.am[w]=WEP[w][5]}}
    return}
  const p=S.players[c.id];if(!p)return;if(m.t==='in')p.inp=m;if(m.t==='k'&&p.own[m.n])p.wep=p.own[m.n]}
function mv(o,dx,dy,r,sw){o.x=Math.max(r,Math.min(MW-r,o.x+dx));o.y=Math.max(r,Math.min(MH-r,o.y+dy));
  const f=(wx,wy,ww,wh)=>{const cx=Math.max(wx,Math.min(wx+ww,o.x)),cy=Math.max(wy,Math.min(wy+wh,o.y)),ex=o.x-cx,ey=o.y-cy,d=Math.hypot(ex,ey);if(d<r&&d>0){o.x=cx+ex/d*r;o.y=cy+ey/d*r}};
  for(const w of blk())f(w[0],w[1],w[2],w[3]);for(const w of WINS)if(sw||w.b>0)f(...w.r)}
function rayWall(x,y,dx,dy,best){for(const[wx,wy,ww,wh]of blk()){let t0=0,t1=best;
  for(const[o,d,a,b]of[[x,dx,wx,wx+ww],[y,dy,wy,wy+wh]]){if(Math.abs(d)<1e-9){if(o<a||o>b){t0=1e9;break}}else{let u=(a-o)/d,v=(b-o)/d;if(u>v)[u,v]=[v,u];t0=Math.max(t0,u);t1=Math.min(t1,v)}}
  if(t0<=t1&&t0<best)best=t0}return best}
// ---------- مسیریابی (جریان به سمت بازیکن‌ها) ----------
const DIST=new Float64Array(GW*GH),NEAR=new Uint8Array(GW*GH),WCELL=new Int8Array(GW*GH);
function buildGrid(){GB=new Uint8Array(GW*GH);NEAR.fill(0);WCELL.fill(-1);
  const mark=(arr,wx,wy,ww,wh,m,val)=>{for(let cy=Math.max(0,(wy-m)/CS|0);cy<=Math.min(GH-1,(wy+wh+m)/CS|0);cy++)for(let cx=Math.max(0,(wx-m)/CS|0);cx<=Math.min(GW-1,(wx+ww+m)/CS|0);cx++){const x=(cx+.5)*CS,y=(cy+.5)*CS;if(x>wx-m&&x<wx+ww+m&&y>wy-m&&y<wy+wh+m)arr[cy*GW+cx]=val}};
  for(const w of blk()){mark(NEAR,w[0],w[1],w[2],w[3],26,1);}for(const w of blk())mark(GB,w[0],w[1],w[2],w[3],4,1);
  WINS.forEach((w,i)=>mark(WCELL,w.r[0],w.r[1],w.r[2],w.r[3],14,i))}
function Heap(){const d=[],v=[];return{n:()=>d.length,push(a,b){let i=d.push(a)-1;v.push(b);while(i>0){const p=(i-1)>>1;if(d[p]<=a)break;d[i]=d[p];v[i]=v[p];i=p}d[i]=a;v[i]=b},
  pop(){const a=d[0],b=v[0],ld=d.pop(),lv=v.pop(),n=d.length;if(n){let i=0;for(;;){let c=2*i+1;if(c>=n)break;if(c+1<n&&d[c+1]<d[c])c++;if(d[c]>=ld)break;d[i]=d[c];v[i]=v[c];i=c}d[i]=ld;v[i]=lv}return[a,b]}}}
const NB=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
function field(P){if(!GB)buildGrid();DIST.fill(1e9);const h=Heap();
  for(const p of P)if(!p.dead&&!p.down){const i=(p.y/CS|0)*GW+(p.x/CS|0);DIST[i]=0;h.push(0,i)}
  while(h.n()){const[d,i]=h.pop();if(d>DIST[i])continue;const cx=i%GW,cy=i/GW|0;
    for(const[dx,dy]of NB){const nx=cx+dx,ny=cy+dy;if(nx<0||ny<0||nx>=GW||ny>=GH)continue;const ni=ny*GW+nx;if(GB[ni])continue;
      if(dx&&dy&&(GB[cy*GW+nx]||GB[ny*GW+cx]))continue;
      let c=dx&&dy?1.41:1;if(NEAR[ni])c+=2.5;const wi=WCELL[ni];if(wi>=0&&WINS[wi].b>0)c+=WINS[wi].b*2;
      const nd=d+c;if(nd<DIST[ni]){DIST[ni]=nd;h.push(nd,ni)}}}}
function flow(z){if(!GB)field(Object.values(S.players));const cx=Math.min(GW-1,z.x/CS|0),cy=Math.min(GH-1,z.y/CS|0);let best=DIST[cy*GW+cx],bx=-1,by=-1;
  const rad=best>=1e9?2:1;
  for(let dy=-rad;dy<=rad;dy++)for(let dx=-rad;dx<=rad;dx++){if(!dx&&!dy)continue;const nx=cx+dx,ny=cy+dy;if(nx<0||ny<0||nx>=GW||ny>=GH)continue;const d=DIST[ny*GW+nx];
    if(d<best-.01&&!(dx&&dy&&(GB[cy*GW+nx]||GB[ny*GW+cx]))){best=d;bx=nx;by=ny}}
  return bx<0?null:[(bx+.5)*CS,(by+.5)*CS]}
function spawnPt(P){const ws=WINS.filter(w=>ACC[w.rm]);if(!GB)buildGrid();
  for(let k=0;k<40;k++){const w=ws[Math.random()*ws.length|0],d=850+Math.random()*500,x=Math.max(80,Math.min(MW-80,w.ox+w.nx*d+(Math.random()-.5)*600)),y=Math.max(80,Math.min(MH-80,w.oy+w.ny*d+(Math.random()-.5)*600));
    if(GB[(y/CS|0)*GW+(x/CS|0)]||roomOf(x,y)>=0||P.some(p=>Math.hypot(p.x-x,p.y-y)<600))continue;return[x,y]}return[150,150]}
function shoot(p,w){const a=p.a+(Math.random()-.5)*w[4]*2,dx=Math.cos(a),dy=Math.sin(a),x=p.x+dx*22,y=p.y+dy*22,L=rayWall(x,y,dx,dy,w[7]||1100);let hits=[];
  for(const z of S.z){if(z.hp<=0)continue;const t=(z.x-x)*dx+(z.y-y)*dy;if(t>0&&t<L){const px=x+dx*t-z.x,py=y+dy*t-z.y;if(px*px+py*py<z.r*z.r)hits.push([t,z])}}
  hits.sort((a,b)=>a[0]-b[0]);if(!w[6])hits=hits.slice(0,1);const e=w[6]||!hits.length?L:hits[0][0];
  const code=p.wep==='ray'?1:p.wep==='flame'?2:p.wep==='candy'?3:p.wep==='launcher'?4:0;
  fx.push([0,x|0,y|0,(x+dx*e)|0,(y+dy*e)|0,p.id,code]);
  if(SN.hits<12){const t=(SN.x-x)*dx+(SN.y-y)*dy;if(t>0&&t<e){const px=x+dx*t-SN.x,py=y+dy*t-SN.y;if(px*px+py*py<26*26){SN.hits++;fx.push([11]);
    if(SN.hits>=12){say('⛄💥 آدم‌برفی ترکید! 🎅 هو هو هو — ۳۰۰$ برای همه');for(const q of Object.values(S.players))q.money+=300;for(let k=0;k<3;k++)S.items.push({x:1100+k*40,y:1250+k*25,t:2,l:40})}}}}
  if(w[8]){const ex=x+dx*e,ey=y+dy*e;fx.push([10,ex|0,ey|0]);for(const z of S.z){const d=Math.hypot(z.x-ex,z.y-ey);if(d<w[8]+z.r){z.hp-=w[1]*(1-d/(w[8]+z.r)*.6);fx.push([1,z.x|0,z.y|0,z.id]);if(z.hp<=0)kill(z,p)}}return}
  for(const[,z]of hits){z.hp-=w[1];if(w[9]===1)z.slow=2.5;if(w[9]===2){z.burn=3;z.bp=p.id}mv(z,dx*(w[9]?1:4),dy*(w[9]?1:4),z.r);fx.push([1,z.x|0,z.y|0,z.id]);if(z.hp<=0)kill(z,p)}}
function kill(z,p){if(z.dead)return;z.dead=1;p.money+=ZT[z.t][4];p.kills++;fx.push([2,z.x|0,z.y|0]);const r=Math.random();
  if(z.t===3){say('🎉 باس توسط '+p.name+' کشته شد!');S.items.push({x:z.x,y:z.y,t:2,l:30})}
  else if(r<.05)S.items.push({x:z.x,y:z.y,t:0,l:20});else if(r<.065)S.items.push({x:z.x,y:z.y,t:1,l:20});else if(r<.09)S.items.push({x:z.x,y:z.y,t:2,l:20})}
function nuke(p){for(const z of S.z)if(z.t<3){z.hp=0;p.money+=5;fx.push([2,z.x|0,z.y|0])}S.z=S.z.filter(z=>z.hp>0);say('☢️ '+p.name+' بمب اتم زد!')}
function reward(p){const r=Math.random();
  if(r<.4){const m=150+(Math.random()*250|0);p.money+=m;say('🎁 '+p.name+': '+m+'$ پول')}else if(r<.58){p.hp=100;say('🎁 '+p.name+': جان کامل')}
  else if(r<.72){for(const w of p.own)if(WEP[w][5]>0)p.am[w]=WEP[w][5];say('🎁 '+p.name+': مهمات پر شد')}else if(r<.82)nuke(p);
  else if(r<.93){give(p,'candy');say('🎁🍬 '+p.name+' تفنگ آبنباتی پیدا کرد!')}else{p.money+=1000;say('🎁✨ جکپات! ۱۰۰۰$ برای '+p.name)}}
function spawnZ(t){if(S.z.length>=100)return;const[x,y]=spawnPt(Object.values(S.players)),w=S.wave;
  if(t===undefined){const r=Math.random();t=r<Math.min(.04+w*.02,.25)?2:r<Math.min(.1+w*.05,.5)?1:0}
  const d=ZT[t],hp=d[0]*(1+w*.1)*(t===3?Object.keys(S.players).length:1);S.z.push({id:++zid,x,y,t,hp,mh:hp,sp:d[1]*(1+w*.015),r:d[2],dmg:d[3],a:0,cd:0,bc:0})}
let fieldT=0,netTick=0,needField=0;
setInterval(()=>{
  const P=Object.values(S.players);if(!P.length){if(S.wave)reset();return}
  ENV.tod=(ENV.tod+T/480)%1;if((ENV.wt-=T)<=0){ENV.wt=70+Math.random()*90;const r=Math.random(),n=r<.4?4:(r*4/.6|0)%4;if(n!==ENV.wx){ENV.wx=n;say(WX[n])}}
  const night=ENV.tod<.22||ENV.tod>.78?1:0;if(night!==ENV.night){ENV.night=night;say(night?'🌙 شب شد... زامبی‌ها سریع‌تر شدند':'🌅 صبح شد')}
  const zsp=(night?1.25:1)*(ENV.wx===4?.85:1);
  if(S.over>0){if((S.over-=T)<=0){reset();say('بازی از اول شروع شد')}}
  else if(S.left<=0&&!S.z.length){if((S.brk-=T)<=0){S.wave++;S.left=8+S.wave*5+P.length*3;S.brk=10;
    for(const p of P)if(p.dead)Object.assign(p,{dead:0,down:0,hp:60,x:1700,y:1200});
    say('🌙 موج '+S.wave+(S.wave%5?'':' - باس داره میاد!'));if(S.wave%5===0)spawnZ(3)}}
  else if(S.left>0&&(S.spawn-=T)<=0){S.spawn=Math.max(.18,1-S.wave*.06)/Math.sqrt(P.length);S.left--;spawnZ()}
  if(BOX.t>0&&(BOX.t-=T)<=0){BOX.res=BOXW[Math.random()*BOXW.length|0];BOX.l=8}
  if(BOX.res&&(BOX.l-=T)<=0)BOX.res=null;
  for(const p of P)p.br=0;
  for(const p of P){if(p.dead)continue;const i=p.inp;
    if(p.down){if((p.bleed-=T)<=0){p.dead=1;p.down=0;say(p.name+' مُرد 💀 (موج بعد برمی‌گرده)')}continue}
    let dx=+i.mx||0,dy=+i.my||0,l=Math.max(1,Math.hypot(dx,dy));const spd=i.sprint&&dy>0?290:190;mv(p,dx/l*spd*T,dy/l*spd*T,16,1);
    p.a=+i.ang||0;p.cd-=T;p.hurt-=T;if(p.hurt<=0&&p.hp<100)p.hp=Math.min(100,p.hp+4*T);
    if(i.f&&p.cd<=0){const w=WEP[p.wep];if(p.am[p.wep]!==0){p.cd=w[2];if(p.am[p.wep]>0)p.am[p.wep]--;for(let k=0;k<w[3];k++)shoot(p,w)}else{p.cd=.35;fx.push([9,p.id])}}
    const ed=i.r&&!p.lr;p.lr=i.r;
    if(i.r){let best=null,bd=85;const cand=(d,fn)=>{if(d<bd){bd=d;best=fn}};
      for(const d of DOORS)if(!d.open&&!d.secret)cand(Math.hypot(d.x-p.x,d.y-p.y),()=>{if(ed&&p.money>=d.cost){p.money-=d.cost;d.open=1;doorsChanged();needField=1;say('🚪 '+p.name+' در را باز کرد');fx.push([6])}});
      for(const b of BUYS)cand(Math.hypot(b.x-p.x,b.y-p.y),()=>{if(!ed)return;const w=WEP[b.w],c=p.own.includes(b.w)?w[0]/2|0:w[0];if(p.money>=c){p.money-=c;give(p,b.w);fx.push([7,p.id])}});
      cand(Math.hypot(BOX.x-p.x,BOX.y-p.y),()=>{if(!ed)return;if(BOX.res&&BOX.who===p.id){give(p,BOX.res);fx.push([7,p.id]);BOX.res=null}else if(BOX.t<=0&&!BOX.res&&p.money>=950){p.money-=950;BOX.t=3;BOX.who=p.id;fx.push([8])}});
      for(const s of STARS)if(!s.got)cand(Math.hypot(s.x-p.x,s.y-p.y),()=>{if(!ed)return;s.got=1;fx.push([7,p.id]);const n=STARS.filter(q=>q.got).length;say('⭐ '+p.name+' یک ستاره‌ی طلایی پیدا کرد ('+n+'/3)');
        if(n===3){SECRET.open=1;doorsChanged();needField=1;say('🔓 صدای قفلی از کتابخانه می‌آید... یک اتاق مخفی باز شد!');fx.push([6])}});
      for(const s of PRES)if(!s.got)cand(Math.hypot(s.x-p.x,s.y-p.y),()=>{if(!ed)return;s.got=1;fx.push([7,p.id]);reward(p)});
      for(const w of WINS)if(w.b<6&&ACC[w.rm])cand(Math.hypot(w.ix-p.x,w.iy-p.y),()=>{if((p.rp=(p.rp||0)+T)>.6){p.rp=0;w.b++;p.money+=10;fx.push([5])}});
      if(best)best()}
    if(i.e)for(const q of P)if(q.down&&Math.hypot(q.x-p.x,q.y-p.y)<55){q.br=1;q.rv+=T;if(q.rv>=3){q.down=0;q.hp=50;q.rv=0;say(p.name+' '+q.name+' رو نجات داد ❤️')}}}
  for(const p of P)if(!p.br)p.rv=0;
  if(needField){needField=0;field(P)}
  if((fieldT-=T)<=0){fieldT=.8;field(P)}
  for(const z of S.z){let tg=null,bd=1e9;for(const p of P)if(!p.dead&&!p.down){const d=Math.hypot(p.x-z.x,p.y-z.y);if(d<bd){bd=d;tg=p}}
    if(z.burn>0){z.burn-=T;z.hp-=9*T;if(z.hp<=0){kill(z,S.players[z.bp]||P[0]);continue}}
    if(z.slow>0)z.slow-=T;if(!tg)continue;
    const zr=roomOf(z.x,z.y);let gx=tg.x,gy=tg.y,atk=null;
    if(!(zr>=0&&bd<450&&rayWall(z.x,z.y,(tg.x-z.x)/bd,(tg.y-z.y)/bd,bd)>=bd-1)){const f=flow(z);if(f){gx=f[0];gy=f[1]}}
    if(zr<0)for(const w of WINS)if(w.b>0&&Math.hypot(z.x-w.x,z.y-w.y)<z.r+40){const ex=w.ix-w.ox,ey=w.iy-w.oy,gdx=gx-z.x,gdy=gy-z.y;if((ex*gdx+ey*gdy)/(45*(Math.hypot(gdx,gdy)||1))>.25){atk=w;break}}
    const gd=Math.hypot(gx-z.x,gy-z.y)||1;
    if(atk){z.a=Math.atan2(atk.iy-atk.oy,atk.ix-atk.ox);if((z.bc-=T)<=0){z.bc=1.3;atk.b--;fx.push([4,WINS.indexOf(atk)])}}
    else{const sp=z.sp*zsp*(z.slow>0?.45:1)*T,dx=(gx-z.x)/gd,dy=(gy-z.y)/gd;mv(z,dx*sp,dy*sp,z.r);z.a=Math.atan2(dy,dx);
      if((z.sk=(z.sk||0)+T)>=1){z.sk=0;if(Math.hypot(z.x-(z.px||0),z.y-(z.py||0))<10){z.stk=(z.stk||0)+1;if(z.stk<3)mv(z,(Math.random()-.5)*50,(Math.random()-.5)*50,z.r);
          else if(z.stk>=4){const[sx,sy]=spawnPt(P);z.x=sx;z.y=sy;z.stk=0}}else z.stk=0;z.px=z.x;z.py=z.y}}
    z.cd-=T;if(bd<z.r+20&&z.cd<=0){z.cd=.8;tg.hp-=z.dmg;tg.hurt=3;fx.push([3,tg.id]);if(tg.hp<=0){tg.hp=0;tg.down=1;tg.bleed=30;say(tg.name+' زمین خورد! با E نجاتش بدید 🆘')}}}
  S.z=S.z.filter(z=>z.hp>0);
  // برخورد زامبی‌ها با شبکه مکانی: به‌جای مقایسه همه جفت‌ها، فقط همسایه‌های نزدیک بررسی می‌شوند.
  const buckets=new Map(),cell=64;
  for(const z of S.z){const cx=Math.floor(z.x/cell),cy=Math.floor(z.y/cell),key=cx+','+cy;let a=buckets.get(key);if(!a)buckets.set(key,a=[]);a.push(z)}
  for(const z of S.z){const cx=Math.floor(z.x/cell),cy=Math.floor(z.y/cell);
    for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){const a=buckets.get((cx+ox)+','+(cy+oy));if(!a)continue;
      for(const q of a){if(q.id<=z.id)continue;const dx=q.x-z.x,dy=q.y-z.y,d=Math.hypot(dx,dy),m=z.r+q.r;
        if(d<m&&d>0){const k=(m-d)/d/2;z.x-=dx*k;z.y-=dy*k;q.x+=dx*k;q.y+=dy*k;}}
    }
  }
  for(const it of S.items){it.l-=T;for(const p of P)if(!p.dead&&!p.down&&it.l>0&&Math.hypot(p.x-it.x,p.y-it.y)<30){it.l=0;
    if(it.t===0){p.hp=Math.min(100,p.hp+50);say(p.name+' جان گرفت ➕')}if(it.t===1)nuke(p);
    if(it.t===2){for(const q of P)q.money+=100;say('💰 '+p.name+' پول پیدا کرد: +100 برای همه')}}}
  S.items=S.items.filter(i=>i.l>0);
  if(!S.over&&S.wave&&P.every(p=>p.dead||p.down)){S.over=7;say('☠️ همه مُردید! به موج '+S.wave+' رسیدید')}
  const st=JSON.stringify({p:P.map(p=>[p.id,p.name,p.x|0,p.y|0,+p.a.toFixed(2),p.hp|0,p.down?1:p.dead?2:0,p.money,p.kills,p.wep,p.col,+p.rv.toFixed(1),p.own.join(','),Math.ceil(p.bleed),p.am[p.wep]]),
    z:S.z.map(z=>[z.x|0,z.y|0,z.t,+(z.hp/z.mh).toFixed(2),+z.a.toFixed(1),z.r,z.id,z.burn>0?1:0]),i:S.items.map(i=>[i.x|0,i.y|0,i.t]),
    env:[+ENV.tod.toFixed(4),ENV.wx],win:WINS.map(w=>w.b),d:DOORS.map(d=>d.open),acc:ACC,st:STARS.map(a=>a.got),pr:PRES.map(a=>a.got),sn:SN.hits,bx:[BOX.t>0?1:0,BOX.res,BOX.who],
    w:S.wave,l:S.left+S.z.length,b:S.left<=0&&!S.z.length?Math.ceil(S.brk):0,o:S.over>0?1:0,fx,m:msgs});
  if(++netTick%2===0){for(const c of clients)send(c,st);fx=[];msgs=[];}
},1000/30);

srv.listen(PORT,'0.0.0.0',()=>{
  console.log('\n🎄 سرور شب زامبی‌ها v8.0 جنگل (ساخت آرین) روشن شد!\nخودت: http://localhost:'+PORT+'\nدوستانت یکی از این آدرس‌ها را در مرورگر باز کنند:')
  for(const l of Object.values(os.networkInterfaces()).flat())if(l.family==='IPv4'&&!l.internal)console.log('  http://'+l.address+':'+PORT);
});
