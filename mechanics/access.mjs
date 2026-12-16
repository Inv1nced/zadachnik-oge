import {derive,decrypt} from './cipher.mjs';
if(!document.querySelector('#unlock')){
 document.documentElement.setAttribute('data-locked','');
 document.body.insertAdjacentHTML('afterbegin', "<style>\nhtml[data-locked] body>:not(#unlock){display:none!important}\nhtml:not([data-locked]) #unlock{display:none!important}\n#unlock{max-width:390px;margin:12vh auto 0;padding:26px;display:grid;gap:18px;font:16px/1.45 Onest,system-ui,sans-serif}\n#unlock strong{color:#8960ed;letter-spacing:.13em;font-size:13px}\n#unlock h1{font-size:32px;line-height:1.15;margin:0}\n#unlock input[type=password],#unlock button{width:100%;padding:14px;border:1px solid #9893b2;border-radius:12px;box-sizing:border-box;font:inherit}\n#unlock button{background:#633fd0;color:white;cursor:pointer;border:none}\n#unlock output{font-size:14px}#signout{background:none;color:inherit;font:inherit;border:none;cursor:pointer;padding:6px}\n</style>\n<form id=\"unlock\" method=\"post\">\n<strong>INVARIANT</strong><h1>Задачник ЕГЭ</h1>\n<label>Пароль для учеников<input name=\"pass\" type=\"password\" autocomplete=\"current-password\" required></label>\n<label><input name=\"keep\" type=\"checkbox\"> Запомнить меня на 30 дней</label>\n<button disabled type=\"submit\">Войти</button><output role=\"status\"></output>\n<a href=\"/zadachnik-oge/index.html?choose=1\">Выбрать экзамен</a>\n</form>");
}
let done;
export const unlocked=new Promise(resolve=>{done=resolve});
const form=document.querySelector('#unlock'), msg=form.querySelector('output'), submit=form.querySelector('button');
const id='invariant-mechanics-access';
const salt=Uint8Array.from('6008932f4b7305d5e310b3fd6e466c3c4a3cb4df0809571c'.match(/../g),s=>parseInt(s,16));
let active;
function remember(value){
 return new Promise((resolve,reject)=>{
  const conn=indexedDB.open(id,1);
  conn.onupgradeneeded=()=>conn.result.createObjectStore('access');
  conn.onerror=()=>reject(conn.error);
  conn.onsuccess=()=>{
   const db=conn.result, tx=db.transaction('access','readwrite'), store=tx.objectStore('access');
   const request=value===undefined?store.get('current'):value?store.put(value,'current'):store.delete('current');
   tx.oncomplete=()=>{db.close();resolve(request.result)};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 });
}
async function read(name,key){
 const url=new URL('./data/'+name,import.meta.url);
 let bytes;
 for(let attempt=0;attempt<2;attempt++){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),attempt?45000:18000);
  try{
   if(attempt)url.searchParams.set('retry','1');
   const response=await fetch(url,{signal:controller.signal});
   if(!response.ok)throw Error('fetch');
   bytes=new Uint8Array(await response.arrayBuffer());
   break;
  }catch(error){
   if(attempt)throw error;
  }finally{clearTimeout(timer)}
 }
 const data=await decrypt(key,name,bytes);
 return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}
export const unpack=name=>read(name,active);
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(id):null;
function reset(){
 try{sessionStorage.removeItem(id)}catch{}
 location.reload();
}
if(channel)channel.onmessage=reset;
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
document.querySelector('#signout')?.addEventListener('click',async()=>{
 try{await remember(null)}catch{alert('Не удалось удалить сохранённый ключ. Очистите данные сайта в браузере.')}
 channel?.postMessage('exit');reset();
});
async function enter(saved){
 submit.disabled=true;
 msg.textContent='Открываем задачи…';
 try{
  const key=saved?.key??await derive(form.elements.pass.value,salt);
  const main=!!document.querySelector('#ege-bank-content');
  const subjects=await read('subjects.bin',key);
  const bank=main?await read('bank.bin',key):null;
  if(!saved){
   const keep=form.elements.keep.checked;
   try{
    const token=crypto.randomUUID();
    sessionStorage.setItem(id,token);
    await remember({key,token,keep,until:Date.now()+(keep?30*86400000:12*3600000)});
   }catch{if(keep)alert('Браузер не разрешил запомнить вход.')}
  }
  active=key;
  form.reset();
  document.documentElement.removeAttribute('data-locked');
  done();
  if(main){
   const url=new URL(location.href);
   const compact=url.searchParams.get('lite')==='1';
   const view=document.querySelector('#ege-bank-content');
   const initial=view.firstElementChild;
   const retry=()=>{
    if(!compact){
     url.searchParams.set('lite','1');
     location.replace(url.href);
    }else{
     url.searchParams.delete('lite');
     view.innerHTML='<p>Не удалось загрузить ЕГЭ.</p><a class="btn">Попробовать снова</a>';
     view.querySelector('a').href=url.href;
    }
   };
   const timer=setTimeout(()=>{if(initial===view.firstElementChild)retry()},compact?45000:15000);
   try{
    const app=await (compact?import('../bank/ege/compact.mjs?v=thermal1'):import('../bank/ege/app.mjs?v=thermal1'));
    await app.start(bank,subjects);
   }catch{retry()}finally{clearTimeout(timer)}
  }
 }catch(e){
  if(active){document.querySelector('#ege-bank-content').textContent='Ошибка загрузки. Обновите страницу.';return}
  if(saved&&e.name==='OperationError')await remember(null).catch(()=>{});
  msg.textContent=e.name==='OperationError'?(saved?'Введите пароль заново.':'Неверный пароль или повреждены данные.'):'Не удалось загрузить задачи. Проверьте соединение и обновите браузер.';
  form.elements.pass.value='';
 }finally{submit.disabled=false}
}
form.onsubmit=e=>{e.preventDefault();if(!submit.disabled)enter()};
async function restore(){try{
 const saved=await Promise.race([remember(),new Promise(resolve=>setTimeout(resolve,3000))]);
 if(saved&&saved.until>Date.now()&&(saved.keep||saved.token===sessionStorage.getItem(id)))await enter(saved);
 else if(saved?.until<=Date.now())await remember(null);
}catch{}
submit.disabled=false;}
restore();
