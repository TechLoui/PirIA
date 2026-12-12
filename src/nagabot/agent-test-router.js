import express from 'express';
import rateLimit from 'express-rate-limit';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const directory=fileURLToPath(new URL('../../frontend-php/public/testar/',import.meta.url));
const noStore=(_req,res,next)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive'});next();};
export function createAgentTestRedirect({publicPageUrl}){
 const router=express.Router(),target=new URL(publicPageUrl);router.use(noStore);
 // The browser retains the original fragment when Location has none. Tokens
 // remain outside server logs; old shared links reach the same Hostinger page.
 router.get(['/', '/index.php'],(_req,res)=>res.redirect(302,target.href));
 for(const asset of ['client-chat.js','agent-test.css'])router.get('/'+asset,(_req,res)=>res.redirect(302,new URL(asset,target).href));
 return router;
}
// Local preview/test helper only. Production serves HTML and assets in PHP on
// Hostinger and mounts createAgentTestRedirect instead of this file server.
export function createAgentTestShell(){
 const router=express.Router();router.use(noStore);
 router.get('/',(_req,res)=>res.type('html').send(readFileSync(directory+'shell.html','utf8').replace('data-api="api.php"','data-api="/api/piria/agent-test"')));
 for(const name of ['client-chat.js','agent-test.css'])router.get('/'+name,(_req,res)=>res.sendFile(directory+name));
 return router;
}
export function createAgentTestApi({service,origins}){
 const router=express.Router(),allowed=new Set(origins),run=fn=>(req,res,next)=>Promise.resolve().then(()=>fn(req,res)).catch(next);
 router.use(noStore);
 router.use((req,res,next)=>{
  if(Object.keys(req.query).length||req.get('sec-fetch-site')==='cross-site'||req.get('origin')&&!allowed.has(req.get('origin'))||req.method==='POST'&&!allowed.has(req.get('origin')))return res.status(403).json({error:'Origem não autorizada.',code:'ORIGIN_REJECTED'});
  next();
 });
 const limit=value=>rateLimit({windowMs:60000,limit:value,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Aguarde um minuto para continuar.',code:'agent_test_rate_limit'}});
 router.get('/',limit(30),run(async(req,res)=>res.json(await service().describe(req.get('X-Agent-Test-Token')))));
 router.post('/',limit(12),(req,res,next)=>{if(!req.is('application/json'))return res.status(415).json({error:'Envie JSON.'});next();},express.json({limit:'16kb'}),run(async(req,res)=>{
  const body=req.body;
  if(!body||Array.isArray(body)||!['message','quote'].includes(body.action)||Object.keys(body).some(k=>!(body.action==='message'?['action','message','history','requestId']:['action','stay']).includes(k)))return res.status(422).json({error:'Confira a solicitação.',code:'agent_test_invalid'});
  const {action,...raw}=body,token=req.get('X-Agent-Test-Token');
  res.json(action==='message'?await service().message(token,raw):await service().quote(token,raw.stay));
 }));
 return router;
}
