const groups=['Еда','Напитки','Другое'];
const seed=[
 ['s1','Черри','Еда'],['s2','Нарезка колбасы','Еда'],
 ['s3','Водка','Напитки'],['s4','Егермейстер','Напитки'],['s5','Джин Barrister','Напитки'],
 ['s6','Chester с персиком (2 шт.)','Напитки'],
 ['s7','Чипсы','Еда'],['s8','Сухарики','Еда'],['s9','Нарезка сыра','Еда'],
 ['s10','Кока-Кола','Напитки'],['s11','Спрайт','Напитки'],
 ['s12','Грейпфрутовый сок','Напитки'],['s13','Вишнёвый сок','Напитки'],
 ['s14','Апельсиновый сок','Напитки'],['s15','Яблочный сок','Напитки'],
 ['s16','Виноград','Еда'],['s17','Мандарины','Еда'],['s18','Красная рыба','Еда']
].map(([id,name,category])=>({id,name,category}));
const norm=s=>s.toLocaleLowerCase('ru').replace(/ё/g,'е');
const clean=(s,max)=>typeof s==='string'?s.normalize('NFKC').replace(/[\u0000-\u001F\u007F]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const ownerDigest='79769792334715e12088b4636e3e91082de8a51eef13cc7a0dd8d3481a8a2047';
async function ownerOK(key){
 if(!/^[a-f0-9]{48}$/.test(key||''))return false;
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')===ownerDigest;
}
const tokenOK=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
const headers={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'};
const reply=(body,status=200)=>Response.json(body,{status,headers});
const error=(message,status=400)=>reply({error:message},status);
export default {async fetch(req,env){
 const url=new URL(req.url);
 if(url.pathname==='/robots.txt')return new Response('User-agent: *\nDisallow: /\n',{headers:{'content-type':'text/plain'}});
 if(url.pathname==='/'&&req.method==='GET')return new Response(page,{headers:{...headers,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
 if(url.pathname!=='/api/table')return error('Страница не найдена',404);
 try{
 const db=env.DB;
 const token=req.headers.get('x-voter');
 if(req.method==='GET'){
  const prep=[db.prepare('SELECT id,name,category FROM items ORDER BY rowid'),db.prepare('SELECT item, COUNT(*) AS n FROM party_votes GROUP BY item')];
  if(tokenOK(token))prep.push(db.prepare('SELECT nickname FROM participants WHERE token=?').bind(token),db.prepare('SELECT item FROM party_votes WHERE participant=?').bind(token));
  const [added,counts,profile,mine]=await db.batch(prep);
  return reply({canReset:await ownerOK(req.headers.get('x-owner')),items:[...seed,...added.results],counts:Object.fromEntries(counts.results.map(r=>[r.item,r.n])),nickname:profile?.results[0]?.nickname||'',mine:mine?.results.map(r=>r.item)||[]});
 }
 if(req.method!=='POST')return error('Метод не поддерживается',405);
 if(req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return error('Недопустимый источник',403);
 if(!req.headers.get('content-type')?.startsWith('application/json'))return error('Неверный формат');
 if(!tokenOK(token))return error('Сначала введи ник');
 const raw=await req.text();if(raw.length>1024)return error('Слишком длинный запрос');
 let data;try{data=JSON.parse(raw)}catch{return error('Неверный формат')};
 if(data?.action==='reset'){
  if(!await ownerOK(req.headers.get('x-owner')))return error('Сброс доступен только организатору',403);
  await db.prepare('DELETE FROM party_votes').run();
  return reply({ok:true});
 }
 if(data?.action==='join'){
  const nickname=clean(data.nickname,28);if(!nickname)return error('Введи ник');
  await db.prepare('INSERT INTO participants(token,nickname) VALUES(?,?) ON CONFLICT(token) DO UPDATE SET nickname=excluded.nickname').bind(token,nickname).run();
  return reply({ok:true});
 }
 if(!(await db.prepare('SELECT 1 FROM participants WHERE token=?').bind(token).first()))return error('Сначала введи ник');
 if(data?.action==='vote'){
  const id=data.id;if(typeof id!=='string'||id.length>50||typeof data.checked!=='boolean')return error('Неверный вариант');
  if(!seed.some(x=>x.id===id)&&!(await db.prepare('SELECT 1 FROM items WHERE id=?').bind(id).first()))return error('Такого продукта нет',404);
  const statement=data.checked?'INSERT OR IGNORE INTO party_votes(participant,item) VALUES(?,?)':'DELETE FROM party_votes WHERE participant=? AND item=?';
  await db.prepare(statement).bind(token,id).run(); return reply({ok:true});
 }
 if(data?.action==='add'){
  const name=clean(data.name,60);const category=groups.includes(data.category)?data.category:'Другое';
  if(!name)return error('Введи название продукта');
  const key=norm(name);let id=seed.find(i=>norm(i.name)===key)?.id;
  if(!id){
   const newId=crypto.randomUUID();
   await db.prepare('INSERT OR IGNORE INTO items (id,name,norm,category) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM items)<300').bind(newId,name,key,category).run();
   id=(await db.prepare('SELECT id FROM items WHERE norm=?').bind(key).first())?.id;
   if(!id)return error('Список заполнен');
  }
  await db.prepare('INSERT OR IGNORE INTO party_votes(participant,item) VALUES(?,?)').bind(token,id).run();
  return reply({ok:true});
 }
 return error('Неизвестное действие');
 }catch(e){console.error('Table error',e.message);return error('Не удалось связаться с общим списком. Попробуй ещё раз.',503)}
}};
const page=`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#191118"><title>Новогодний стол</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#191118;color:#fff4e8;font:1rem/1.5 system-ui,sans-serif}main{max-width:680px;margin:auto;padding:28px 16px 56px}header{padding:25px;border:1px solid #6f4352;background:linear-gradient(125deg,#4c2036,#482923);border-radius:24px;margin-bottom:16px}h1{font-family:Georgia,serif;font-size:clamp(2rem,7vw,3.8rem);line-height:1.04;margin:8px 0 12px;font-weight:normal}h2{font-size:1.25rem;margin:0 0 8px}p{margin:4px 0 12px}.muted{color:#e1c4cb}nav{display:flex;gap:8px;margin:16px 0}button,input,select{font:inherit}button{cursor:pointer;border:1px solid #86566a;background:#3c2334;color:#fff4e8;padding:10px 14px;border-radius:12px;min-height:44px}button.primary,button[aria-pressed=true]{background:#e8bd92;color:#261621;border-color:#e8bd92;font-weight:650}button:disabled{opacity:.55;cursor:default}.panel{background:#291e2b;border:1px solid #53364d;padding:16px;border-radius:16px;margin-bottom:12px}.line{display:flex;gap:8px;flex-wrap:wrap;align-items:center}input:not([type=checkbox]),select{border:1px solid #86566a;background:#201521;color:#fff4e8;padding:10px;border-radius:10px;min-width:0;min-height:44px}input:not([type=checkbox]){flex:1;min-width:140px}input[type=checkbox]{accent-color:#e8bd92;width:20px;height:20px;flex:none;margin:0}.row{display:flex;gap:12px;align-items:center;padding:11px 1px;border-top:1px solid #52384b;min-height:46px}.row label{display:flex;gap:12px;align-items:center;flex:1;cursor:pointer;min-height:30px;overflow-wrap:anywhere}.row span:first-child{overflow-wrap:anywhere}.count{margin-left:auto;color:#e8bd92;white-space:nowrap;font-size:.95rem}#status{min-height:24px;color:#ffdbab;margin:4px 1px 12px}summary{cursor:pointer}details{margin-top:8px}footer{margin-top:12px;color:#e1c4cb;font-size:.93rem}[hidden]{display:none!important}:focus-visible{outline:2px solid #f3c6a9;outline-offset:3px}
/* Phone-first controls, with safe space for the iPhone home indicator. */
@media(max-width:600px){
 body{-webkit-text-size-adjust:100%}
 main{padding: max(14px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) calc(108px + env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
 header{padding:22px 18px;border-radius:20px;margin-bottom:12px}
 h1{font-size:clamp(2rem,10vw,3rem)}
 nav{position:fixed;z-index:5;left:0;right:0;bottom:0;margin:0;padding:8px max(12px,env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));background:#221624;border-top:1px solid #6f4352;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));box-shadow:0 -4px 18px #120b1390}
 nav button{min-height:50px;padding:8px;font-size:1rem}
 .panel{padding:12px 14px}
 .row{padding:0;min-height:54px}
 .row label{min-height:54px;padding:5px 0}
 .row input[type=checkbox]{width:24px;height:24px}
 .row>span:first-child{padding-block:10px}
 button,input:not([type=checkbox]),select{min-height:48px;font-size:1rem}
 #add{display:grid;grid-template-columns:minmax(0,1fr) auto}
 #add input{grid-column:1/-1;width:100%}
 #actions button{width:100%}
}
</style></head>
<body><main><header><span class="muted">31 декабря · собираемся вместе</span><h1>Новогодний стол</h1><p>Отметь, что будешь есть и пить. Из отметок соберётся общий список покупок.</p><button type="button" id="reset" hidden>Сбросить все отметки</button></header>
<nav aria-label="Разделы"><button type="button" id="choice" aria-pressed="true">Мой выбор</button><button type="button" id="summary" aria-pressed="false">Что купить <span id="total"></span></button></nav>
<section id="profile" class="panel"><form id="join" class="line"><input id="nick" aria-label="Твой ник" placeholder="Твой ник" maxlength="28" required><button class="primary">Начать</button></form><div id="signed" hidden><div class="line"><strong id="who"></strong><button type="button" id="rename">Изменить ник</button></div><details><summary>Открыть свои отметки на другом устройстве</summary><p class="muted">Эта ссылка личная: не отправляй её в общий чат.</p><div class="line"><input id="personalUrl" readonly aria-label="Личная ссылка"><button type="button" id="personal">Скопировать</button></div></details></div></section>
<div id="status" role="status" aria-live="polite">Загружаю список…</div>
<section id="list" aria-label="Продукты"></section>
<section class="panel" id="addPanel"><h2>Добавить свой вариант</h2><form id="add" class="line"><input id="name" aria-label="Название продукта" placeholder="Например, мандарины" maxlength="60" required><select id="category" aria-label="Категория"><option>Еда</option><option>Напитки</option><option>Другое</option></select><button class="primary">Добавить</button></form><p class="muted">Добавленный продукт увидят все. Ты сразу голосуешь за него.</p></section>
<section id="actions" class="line" hidden><button type="button" id="copy">Скопировать список</button></section>
<footer>Доступ по общей ссылке открыт всем. Используй ник, не пиши личные данные.</footer></main>
<script>
const $=id=>document.getElementById(id);
const valid=x=>/^[a-f0-9]{32}$/.test(x||'');
const make=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const remembered=()=>{try{return localStorage.getItem('table-voter')}catch{return null}};
const params=new URLSearchParams(location.hash.slice(1));
const incoming=params.get('me');
const ownerIncoming=params.get('owner');
const validOwner=x=>/^[a-f0-9]{48}$/.test(x||'');
let owner=validOwner(ownerIncoming)?ownerIncoming:null;
try{if(owner)localStorage.setItem('table-owner',owner);else owner=localStorage.getItem('table-owner')}catch{}

let token=valid(incoming)?incoming:remembered();if(!valid(token))token=make();
try{localStorage.setItem('table-voter',token)}catch{}
if(valid(incoming)||validOwner(ownerIncoming))history.replaceState(null,'',location.pathname+location.search);
let state={items:[],counts:{},mine:[],nickname:''},mode='choice',busy=false,active=false,editing=false,noticeTimer,epoch=0;
const categories=['Еда','Напитки','Другое'];
function msg(s,clear=false){clearTimeout(noticeTimer);$('status').textContent=s;if(clear)noticeTimer=setTimeout(()=>{$('status').textContent=''},2600)}
async function call(data){const response=await fetch('/api/table',{method:data?'POST':'GET',headers:{'x-voter':token,...(validOwner(owner)?{'x-owner':owner}:{}),...(data?{'content-type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{})});const res=await response.json();if(!response.ok)throw Error(res.error||'Ошибка загрузки');return res}
function el(tag,txt){const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;return x}
const picked=()=>state.items.filter(x=>state.counts[x.id]>0);
function draw(){
 const isSummary=mode==='summary';
 $('reset').hidden=!state.canReset;
 $('choice').setAttribute('aria-pressed',String(!isSummary));$('summary').setAttribute('aria-pressed',String(isSummary));
 $('total').textContent=picked().length?'('+picked().length+')':'';
 $('profile').hidden=isSummary;$('addPanel').hidden=isSummary;$('actions').hidden=!isSummary||!picked().length;
 $('join').hidden=Boolean(state.nickname)&&!editing;$('signed').hidden=!state.nickname||editing;$('who').textContent=state.nickname;
 $('personalUrl').value=location.origin+location.pathname+'#me='+token;
 const all=isSummary?picked():state.items;
 const focus=document.activeElement?.dataset.item;
 const frag=document.createDocumentFragment();
 if(isSummary&&!all.length){const empty=el('p','Пока ничего не выбрали. Как только появится первая галочка, продукт попадёт сюда.');empty.className='panel muted';frag.append(empty)}
 for(const group of categories){
  const found=all.filter(x=>x.category===group);if(!found.length)continue;
  const section=el('section');section.className='panel';section.append(el('h2',group));
  for(const item of found){const row=el('div');row.className='row';
   if(isSummary)row.append(el('span',item.name));else{
    const label=el('label');const cb=el('input');cb.type='checkbox';cb.dataset.item=item.id;cb.checked=state.mine.includes(item.id);
    cb.onchange=()=>{if(!state.nickname){cb.checked=false;msg('Сначала введи ник и нажми «Начать».');$('nick').focus();return}if(busy){cb.checked=!cb.checked;return}write({action:'vote',id:item.id,checked:cb.checked},'Сохранено')};
    label.append(cb,el('span',item.name));row.append(label);
   }
   const count=el('span',(state.counts[item.id]||0)+' чел.');count.className='count';row.append(count);section.append(row)
  }
  frag.append(section)
 }
 $('list').replaceChildren(frag);
 if(focus&&!isSummary)$('list').querySelector('[data-item="'+focus+'"]')?.focus({preventScroll:true});
}
async function refresh(){if(active||busy)return;active=true;const snapshot=epoch;try{let fresh=await call();if(!busy&&snapshot===epoch){state=fresh;draw()}}catch(e){msg(e.message)}finally{active=false}}
async function write(data,success){
 if(busy)return false;busy=true;epoch++;msg('Сохраняю…');
 try{await call(data);state=await call();editing=false;draw();msg(success,true);return true}catch(e){draw();msg(e.message);return false}finally{busy=false}
}
function openMode(next){if(mode!==next){mode=next;draw();window.scrollTo(0,0)}refresh()}
$('choice').onclick=()=>openMode('choice');
$('summary').onclick=()=>openMode('summary');
$('join').onsubmit=e=>{e.preventDefault();write({action:'join',nickname:$('nick').value},'Можно отмечать продукты')};
$('rename').onclick=()=>{editing=true;draw();$('nick').value=state.nickname;$('nick').focus()};
$('add').onsubmit=async e=>{e.preventDefault();if(!state.nickname){msg('Сначала введи ник и нажми «Начать».');$('nick').focus();return}if(await write({action:'add',name:$('name').value,category:$('category').value},'Вариант сохранён'))$('name').value=''};
async function copy(t){try{await navigator.clipboard.writeText(t);msg('Скопировано',true)}catch{$('personalUrl').select();msg('Не удалось скопировать автоматически')}}
$('reset').onclick=()=>{if(confirm('Снять галочки у всех участников? Продукты останутся в списке.'))write({action:'reset'},'Все отметки сброшены')};
$('personal').onclick=()=>copy($('personalUrl').value);
$('copy').onclick=()=>copy('Что купить к Новому году:\\n'+picked().map(x=>x.name+' ('+state.counts[x.id]+' чел.)').join('\\n'));
refresh().then(()=>{if($('status').textContent==='Загружаю список…')msg('')});
setInterval(()=>{if(!document.hidden)refresh()},8000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
</script></body></html>`;
