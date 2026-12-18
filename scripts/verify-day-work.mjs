import {dayWorkerId} from '../src/nagabot/day-work.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import express from 'express';
import {createMemoryRepository} from '../src/nagabot/repository.js';
import {createVault} from '../src/nagabot/vault.js';
import {createTenantCrmService} from '../src/nagabot/crm.js';
import {createNagabotApp} from '../src/nagabot/app.js';
import {normalizeBusiness} from '../src/nagabot/catalogue.js';
const require=createRequire(import.meta.url),{chromium}=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'));
const output=path.resolve('output/piria-diarias-20261218');await fs.mkdir(output,{recursive:true});
const repository=createMemoryRepository(),vault=createVault({masterKey:randomBytes(32)}),now=()=>Date.parse('2026-12-15T15:00:00Z');
await repository.putUser('root',{uid:'root',status:'active',platformRole:'superadmin',memberships:{}});
await repository.createTenant({id:'a',name:'Parceiro de demonstração',status:'active',modules:{},businessProfile:{businessName:'Parceiro de demonstração',status:'published'}});
await repository.putBusiness('tenant-a',normalizeBusiness({id:'tenant-a',tenantId:'a',name:'Parceiro de demonstração',category:'servicos',summary:'Empresa fictícia para testar oportunidades.',publicationStatus:'published',sources:[{url:'https://example.test',title:'Fonte fictícia',checkedAt:'2026-12-15'}],verifiedAt:'2026-12-15'},'tenant-a'));
await createTenantCrmService({repository,vault,now}).saveAdmin('root','a',{partnerStatus:'active',startTrial:true,personType:'pf',document:'52998224725'});
const parent=express(),server=parent.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const origin='http://127.0.0.1:'+server.address().port;
const {app,dayWork}=createNagabotApp({repository,vault,auth:{demo:true,verify:async()=>({uid:'root'})},publicUrl:origin,publicChatOptions:{now,demo:true},catalogueOptions:{seed:[]}});
parent.get('/diarias/',(_,r)=>r.type('html').send(execFileSync('C:/Users/Lenovo/Documents/ChatGPT/PiriIA/.tools/php/php.exe',['frontend-php/public/diarias/index.php'],{encoding:'utf8'})));
parent.get('/diarias/api.php',async(q,r)=>r.json(await dayWork.findJobs(q.query)));
parent.use('/assets/piritur',express.static('frontend-php/public/assets/piritur'));parent.use('/piria/assets',express.static('frontend-php/public/piria/assets'));
parent.get('/harness',(_,r)=>r.type('html').send(`<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/piritur-panel.css"><link rel="stylesheet" href="/day-work.css"><script src="/day-work-panel.js"></script></head><body><main id="test-root"></main><dialog id="editor-dialog" class="editor-dialog"><div class="dialog-header"><div><p id="eyebrow" class="eyebrow"></p><h2 id="title"></h2></div><button id="close" type="button" class="icon-button">×</button></div><div id="dialog-body"></div></dialog></body></html>`));
parent.use(app);
const browser=await chromium.launch({headless:true,executablePath:'C:/Users/Lenovo/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe'}),errors=[],measurements=[];
try{
 for(const [width,height] of [[1440,1000],[390,844],[360,740],[812,375]]){
  const page=await browser.newPage({viewport:{width,height}});page.on('pageerror',e=>{errors.push(e.message);console.error('UI:',e.message);});page.setDefaultTimeout(10000);
  await page.goto(origin+'/harness');await page.evaluate(()=>{document.getElementById('test-root').append(window.PiriaDayWork.create({isSuper:true,tenantId:'a',api:async(p,o={})=>{const r=await fetch('/api/nagabot'+p,{method:o.method||'GET',headers:{'Content-Type':'application/json'},...(o.data?{body:JSON.stringify(o.data)}:{})});const d=await r.json();if(!r.ok)throw Error(d.error);return d;},dialog:{open:(t,b,e)=>{document.getElementById('title').textContent=t;document.getElementById('eyebrow').textContent=e;document.getElementById('dialog-body').replaceChildren(b);document.getElementById('editor-dialog').showModal();},close:()=>document.getElementById('editor-dialog').close()},toast:()=>{}}));document.getElementById('close').onclick=()=>document.getElementById('editor-dialog').close();});
  await page.getByRole('button',{name:'Abrir uma vaga',exact:true}).click();
  await page.getByLabel('Função',{exact:true}).selectOption('limpeza');await page.getByLabel('Data da diária').fill('2026-12-20');await page.getByLabel('Início',{exact:true}).fill('08:00');await page.getByLabel('Fim',{exact:true}).fill('16:00');
  for(let step=1;step<=5;step++){
   const measure=await page.locator('.dw-form').evaluate(el=>({width:innerWidth,height:innerHeight,horizontal:document.documentElement.scrollWidth>innerWidth+1,actionsVisible:(()=>{const r=el.querySelector('.dw-form-actions').getBoundingClientRect();return r.bottom<=innerHeight+1&&r.top>=0;})()}));measurements.push({step,...measure});assert.equal(measure.horizontal,false);assert.equal(measure.actionsVisible,true);
   if(step===1)await page.getByRole('button',{name:'Continuar',exact:true}).click();
   if(step===2){await page.getByLabel('Região',{exact:true}).selectOption('centro');await page.getByLabel('Local e referência').fill('Endereço fictício no Centro');await page.getByLabel('Valor por pessoa').fill('150');await page.getByLabel('Quantidade de vagas').fill('2');await page.getByRole('button',{name:'Continuar',exact:true}).click();}
   if(step===4){
     await page.getByLabel('Como receber candidaturas?').selectOption('auto');
     await page.getByLabel(/Até duas perguntas/).fill('Que materiais de limpeza você conhece?');
     await page.getByRole('button',{name:'Continuar',exact:true}).click();
   }
   if(step===3){await page.getByLabel('Atividades e requisitos profissionais').fill('Limpeza de quartos. Vaga fictícia para validação local.');await page.getByLabel('WhatsApp para combinar').fill('62999990003');await page.getByRole('button',{name:'Continuar',exact:true}).click();}
  }
  if(width===1440||width===390)await page.screenshot({path:path.join(output,`painel-revisao-${width}.png`)});
  await page.getByRole('button',{name:'Publicar vaga',exact:true}).click();await page.waitForFunction(()=>!document.getElementById('editor-dialog').open);
  if(width===1440){const job=(await dayWork.workspace('root','a')).jobs[0];const {id,token}=await dayWork.identity.issue(dayWorkerId('5562999990001'));
  const {code}=await dayWork.identity.confirm({token,document:'52998224725',personType:'pf',confirmed:true});
  await dayWork.saveProfile('5562999990001',{name:'Diarista fictício',roles:['limpeza'],weekdays:[0,1,2,3,4,5,6],shifts:['integral'],areas:['centro'],experience:'Experiência fictícia em limpeza de quartos.',adultConfirmed:true,shareOnApply:true},{id,code});
  const {offer}=(await dayWork.jobForCandidate(job.id)).job;
  await dayWork.apply('5562999990001',job.id,{offer,answers:['Sim','Sim','Trabalhei em pousadas.','Detergente neutro']});await page.getByRole('button',{name:'Atualizar vagas',exact:true}).click();await page.getByText(/1 candidatura\(s\)/).first().waitFor();await page.getByRole('button',{name:'Ver candidatos',exact:true}).first().click();await page.getByRole('heading',{name:'Diarista fictício',exact:true}).waitFor();await page.getByLabel('Cumpre o horário?').selectOption('Parcial');
  assert.equal(await page.locator('.dw-applicant:visible').count(),0);
  await page.getByLabel('Cumpre o horário?').selectOption('Sim');
  await page.getByLabel('Buscar nas respostas').fill('detergente');
  await page.getByText(/Ver entrevista/).click();
  await page.getByText('Detergente neutro').waitFor();
  await page.screenshot({path:path.join(output,'painel-candidatos-1440.png')});await page.getByRole('button',{name:'Escolher',exact:true}).click();await page.waitForFunction(()=>!document.getElementById('editor-dialog').open);assert.equal((await dayWork.applications('5562999990001')).jobs[0].applicationStatus,'selected');await page.getByRole('button',{name:'Diaristas cadastrados',exact:true}).click();await page.getByRole('heading',{name:'Diarista fictício',exact:true}).waitFor();await page.screenshot({path:path.join(output,'painel-diaristas-1440.png')});}
  await page.goto(origin+'/diarias/');await page.getByRole('heading',{name:'Oportunidades em aberto.'}).waitFor();await page.waitForFunction(()=>document.querySelector('.dw-job'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);const href=await page.getByRole('link',{name:'Candidatar-me pela PirIA ↗'}).first().getAttribute('href');assert.match(href,/https:\/\/wa.me\/556292188519\?text=CANDIDATAR/);
  if(width===1440||width===390)await page.screenshot({path:path.join(output,`oportunidades-${width}.png`),fullPage:true});await page.close();
 }
 assert.deepEqual(errors,[]);await fs.writeFile(path.join(output,'validacao-layout.json'),JSON.stringify({screens:4,wizardSteps:20,errors,measurements,fixturesOnly:true,noExternalMessages:true},null,2));console.log(JSON.stringify({screens:4,wizardSteps:20,errors:0,output}));
}finally{await browser.close();await new Promise(r=>{server.closeAllConnections();server.close(r);});}
