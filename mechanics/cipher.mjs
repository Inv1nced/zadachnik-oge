const utf = new TextEncoder();
export async function derive(password,salt){
 const base=await crypto.subtle.importKey('raw',utf.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:1000000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export function decrypt(key,file,bytes){
 return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:utf.encode(file)},key,bytes.slice(12));
}
