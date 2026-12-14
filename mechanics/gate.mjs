import {derive,decrypt} from './cipher.mjs';
const form=document.querySelector('#unlock'), msg=form.querySelector('output'), submit=form.querySelector('button');
const id='invariant-mechanics-access';
const salt=Uint8Array.from(document.querySelector('meta[name=edition]').content.match(/../g),s=>parseInt(s,16));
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
 const response=await fetch(new URL('./data/'+name,import.meta.url));
 if(!response.ok)throw Error('fetch');
 const data=await decrypt(key,name,new Uint8Array(await response.arrayBuffer()));
 return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}
export const unpack=name=>read(name,active);
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel(id):null;
function reset(){
 try{sessionStorage.removeItem(id)}catch{}
 location.replace(location.pathname+'?block=mechanics');
}
if(channel)channel.onmessage=reset;
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
document.querySelector('#signout').onclick=async()=>{
 try{await remember(null)}catch{alert('Не удалось удалить сохранённый ключ. Очистите данные сайта в браузере.')}
 channel?.postMessage('exit');reset();
};
async function enter(saved){
 submit.disabled=true;
 msg.textContent='Открываем задачи…';
 try{
  const key=saved?.key??await derive(form.elements.pass.value,salt);
  const bank=await read('bank.bin',key);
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
  const app=await import('./bank/ege/app.mjs');
  await app.start(bank);
 }catch(e){
  if(active){document.querySelector('#ege-bank-content').textContent='Ошибка загрузки. Обновите страницу.';return}
  if(saved)await remember(null).catch(()=>{});
  msg.textContent=e.name==='OperationError'?(saved?'Введите пароль заново.':'Неверный пароль или повреждены данные.'):'Не удалось загрузить задачи. Проверьте соединение и обновите браузер.';
  form.elements.pass.value='';
 }finally{submit.disabled=false}
}
form.onsubmit=e=>{e.preventDefault();if(!submit.disabled)enter()};
async function restore(){try{
 const saved=await remember();
 if(saved&&saved.until>Date.now()&&(saved.keep||saved.token===sessionStorage.getItem(id)))await enter(saved);
 else if(saved?.until<=Date.now())await remember(null);
}catch{}
submit.disabled=false;}
restore();
