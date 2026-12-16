const assert = require('node:assert/strict');
const fs = require('node:fs');
const {randomUUID,randomBytes,pbkdf2Sync,createCipheriv} = require('node:crypto');
const {gzipSync} = require('node:zlib');

// Use an isolated test key and generated exercises. No student credentials in CI.
async function installTestBank(page) {
  const password=randomUUID();
  const salt=Buffer.from(fs.readFileSync('ege-bank.html','utf8').match(/edition" content="(.*?)"/)[1],'hex');
  const key=pbkdf2Sync(password,salt,1000000,32,'sha256');
  const {buildCatalog}=await import('../../bank/ege/catalog.mjs');
  const read=file=>JSON.parse(fs.readFileSync(file));
  const c=buildCatalog(...['lessons/ege','mocks/data/ege-01-v1','ege-data/v1/practice-catalog','ege-data/v1/verified-keys'].map(k=>read(k+'.json')));
  const tasks=c.tasks.filter(t=>t.block!=='mechanics');
  assert.equal(tasks.length,226);
  const modules=c.practiceModules.filter(m=>m.section!=='mechanics').map(m=>({...m,blocks:m.blocks.map(b=>({...b,tasks:b.tasks.map(t=>t.id)}))}));
  const subjects={tasks,modules,cards:Object.fromEntries(tasks.filter(t=>t.cardPath).map(t=>[t.id,read(t.cardPath)])),labels:[...c.labels],byTopic:[...c.byTopic],blocks:c.blocks};
  const mechanics=Array.from({length:2270},(_,i)=>({id:'ege-shkolkovo-'+(9000000+i),topic:'linear',sourceId:String(9000000+i),line:1,prompt:'Путь за 1 с при скорости 2 м/с?',level:'basic',answerType:'short',type:'number',key:{rule:'number',accepted:['2']}}));
  const lesson={id:'test-motion',number:1,title:'Движение',overview:'Тест',topics:[{id:'linear',title:'Прямолинейное движение'}]};
  const tree=[{id:'mechanics',title:'Механика',modules:[{id:'kinematics',title:'Кинематика',lessons:[lesson]}]}];
  const bank={packs:{},cards:Object.fromEntries(mechanics.map(t=>[t.id,{id:t.id,html:'<p>'+t.prompt+'</p>'}])),curriculum:{version:1,year:2027,tree,tasks:{},tags:{},formats:{},mechanics}};
  const id='ege-shkolkovo-8000000';
  const topic={id:'mkt',title:'Основы МКТ'};
  const thermalLesson={id:'thermal-test',block:'thermodynamics',title:'Газ',topics:[topic],number:'2.1',program:true};
  const section='thermodynamics';
  const sample={...mechanics[0],id,block:section,topic:topic.id,lesson:thermalLesson.id,sourceId:'8000000',line:7,
    localMechanics:true,group:'Газ',firstStep:'Определи температуру.',prompt:'Переведи 2 К в кельвины.',cardPath:'test.json'};
  const thermal={tasks:[sample],lessons:[thermalLesson],cards:{[id]:{id,html:'<p>'+sample.prompt+'</p>'}},packs:{},
    modules:[{section,id:'ideal-gas',title:'Газ',blocks:[{...topic,section,module:'ideal-gas',lesson:thermalLesson.id,tasks:[id]}]}]};
  for(const [name,value] of [['subjects.bin',subjects],['bank.bin',bank],['thermal.bin',thermal]]){
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(name));
    const body=Buffer.concat([iv,cipher.update(gzipSync(JSON.stringify(value))),cipher.final(),cipher.getAuthTag()]);
    await page.route('**/mechanics/data/'+name,route=>route.fulfill({body,contentType:'application/octet-stream'}));
  }
  return async()=>{
    await page.fill('#unlock input[type=password]',password);
    await page.click('#unlock button');
    await page.locator('#unlock').waitFor({state:'hidden',timeout:8000});
  };
}

async function checkEgeBank(browser,baseURL) {
  for(const width of [360,390,1200]){
    const context=await browser.newContext({baseURL,viewport:{width,height:850}});
    try{
      const page=await context.newPage();
      page.setDefaultTimeout(9000);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto('mechanics/ege-bank.html?block=mechanics');
      await page.waitForURL(baseURL+'ege-bank.html?block=mechanics');
      await page.fill('#unlock input[type=password]','invalid-test-password');
      await page.click('#unlock button');
      await page.locator('#unlock output').filter({hasText:'Неверный пароль'}).waitFor();
      assert.equal(await page.locator('[data-task-card]').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const login=await installTestBank(page);
      await login();
      await page.click('[data-topic-toggle="linear"]');
      await page.locator('[data-ege-board]:enabled').first().waitFor();
      await page.reload();
      await page.locator('[data-task-card]').first().waitFor();
      for(const block of ['thermodynamics','electrodynamics','optics','quantum','methods']){
        await page.goto('ege-bank.html?block='+block);
        await page.locator('[data-topic-toggle]').first().click();
        await page.locator('[data-task-card]').first().waitFor();
        if(block==='thermodynamics'){
          await page.locator('[data-collapse-topic]').press('Enter');
          assert.equal(await page.locator('[data-task-card]').count(),0);
          assert.equal(await page.locator('[data-topic-toggle]:focus').count(),1);
        }
      }
      await page.click('#signout');
      await page.locator('#unlock button:enabled').waitFor();
      for(const route of ['lessons.html?exam=ege','mocks.html?exam=ege','trial/?branch=ege&task=KIN-01']){
        await page.goto(route.replace('trial/?','trial/index.html?'));
        await page.locator('#unlock button:enabled').waitFor();
      }
      assert.deepEqual(errors,[]);
    }finally{await context.close()}
  }
}
module.exports={checkEgeBank,installTestBank};
