// Private review only. Run after collect-piri-businesses.py. Never publish the result.
import fs from 'node:fs';
import {fold} from '../src/nagabot/city-navigation.js';
const read=name=>JSON.parse(fs.readFileSync('.nagabot/'+name+'.json','utf8'));
const {resumo,estabelecimentos,revisar}=read('piri-registry');
const catalog=read('catalogue-dec17');
const byId=new Map(),byName=new Map();
function add(map,key,r){if(key)map.set(key,[...(map.get(key)||[]),r]);}
for(const r of catalog){
  for(const id of r.cnpj)add(byId,id,r);
  add(byName,fold(r.name),r);
}
const groups=['CNPJ encontrado','Mesmo nome, conferir','Sem vínculo identificado','Revisar situação','Catálogo PiriTur'];
const stats=groups.map(()=>0);
const rows=estabelecimentos.map(r=>{
 const matches=byId.get(r.cnpj)||[], names=byName.get(fold(r.nome))||[];
 const group=matches.length?0:names.length?1:2;
 stats[group]++;
 return {...r,grupo:groups[group],fichas:(matches.length?matches:names).map(f=>f.id+' · '+f.name),nome:r.nome||r.turismo[0]?.['nome fantasia']||''};
});
for(const {cnpj,...t} of revisar){stats[3]++;rows.push({nome:t['nome fantasia'],cnpj,grupo:groups[3],turismo:[t]});}
for(const {id,name,web,instagram,category,photos,contact,location,publication,cnpj} of catalog){
 stats[4]++;rows.push({grupo:groups[4],nome:name,cnpj:cnpj.join(' / '),categoria:category,id,site:web,instagram,fotos:photos,contato:contact?'Sim':'Sem registro',coordenadas:location?'Sim':'Sem registro',estado:publication});
}
const data=JSON.stringify({resumo,rows,stats,groups}).replaceAll('<','\\u003c');
const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PirIA · Pesquisa de estabelecimentos</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f2f6fc;color:#102349;font:15px/1.55 system-ui}header{background:#081e51;color:white}main,header div{max-width:1180px;margin:auto;padding:24px}h1{font-size:clamp(24px,4vw,37px);line-height:1.2;margin:7px 0}p{margin:6px 0}small{font-size:13px}header b{color:#8edaff;letter-spacing:.1em}section,nav{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-bottom:18px}section span,article{padding:15px;background:white;border:1px solid #d6e0ee;border-radius:12px}section span{flex:auto}strong{color:#074cc0;font-size:23px;display:block}input,select,button{font:inherit;border:1px solid #c3d1e4;padding:10px;border-radius:9px;max-width:100%;background:white;color:inherit}button:enabled{cursor:pointer;color:#084dbd}button:disabled{opacity:.45}input{flex:1;min-width:min(280px,100%)}article{padding:0;overflow:hidden}summary{padding:13px;cursor:pointer;overflow-wrap:anywhere}details+details{border-top:1px solid #dae1ef}details[open]{background:#f8fbff}summary small{display:block;color:#46608a;margin-left:18px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:0;padding:0 32px 20px}footer{margin-top:24px}a{color:#1656a6}</style>
<header><div><b>PirIA　/　PESQUISA INTERNA</b><h1>Estabelecimentos de Pirenópolis</h1><p id="corte"></p><small>Listas sobrepostas. O registro de uma atividade não confirma funcionamento ou parceria.</small></div></header>
<main><section></section><nav><input type="search" placeholder="Buscar nome, CNPJ, CNAE ou site" aria-label="Busca"><select aria-label="Situação"></select><label><input type="checkbox" style="min-width:0"> Só Cadastur</label></nav>
<nav><button id="prev">Anterior</button><b id="count"></b><button id="next">Próxima</button></nav><article></article>
<footer><p>O grupo de revisão contém atividades do Cadastur sem correspondência no recorte ativo. Nomes iguais são pistas. Confira a identidade e a validade antes de usar uma ficha. A ausência de nome fantasia é comum. Os registros do catálogo têm estados editoriais independentes da exibição comercial.</p>
<details><summary>Fontes e recortes</summary><pre id="sources"></pre></details></footer></main>
<script>const {resumo,rows,stats,groups}=${data};
const el=s=>document.querySelector(s),clean=s=>s.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();
const entries=rows.map(r=>clean(JSON.stringify(r)));let page=0;
el('#corte').textContent=resumo.ativos.toLocaleString('pt-BR')+' CNPJs ativos em '+resumo.competencia+' · '+resumo.comCadastur+' com atividades identificadas no Cadastur · Consulta em '+resumo.consultado;
el('#sources').textContent=resumo.fonte+'\\n'+resumo.url+'\\nMinistério do Turismo · Cadastur\\n'+resumo.cadastur.map(s=>s.id+' · '+s.periodo+' · '+s.registros+'\\n'+s.url).join('\\n');
const sel=el('select');sel.add(new Option('Todos os CNPJs ativos',''));
groups.forEach((g,i)=>{sel.add(new Option(g,g));let card=document.createElement('span'),n=document.createElement('strong');n.textContent=stats[i].toLocaleString('pt-BR');card.append(n,g);el('section').append(card)});
function describe(r){return Object.entries(r).filter(([k,v])=>v!==''&&v!=null&&(!Array.isArray(v)||v.length)).map(([k,v])=>k==='turismo'?v.map(describe).join('\\n\\n'):k+' · '+v).join('\\n')}
function paint(){let s=clean(el('input').value.trim());if(/^[0-9 .\\/-]+$/.test(s))s=s.replace(/\\D/g,'');
const list=rows.filter((r,i)=>(sel.value?r.grupo===sel.value:groups.indexOf(r.grupo)<3)&&(!el('[type=checkbox]').checked||r.turismo?.length)&&entries[i].includes(s));const at=page*25;
el('#count').textContent=list.length?(at+1)+'–'+Math.min(at+25,list.length)+' de '+list.length:'Nenhum registro';
el('#prev').disabled=page===0;el('#next').disabled=at+25>=list.length;const box=el('article');box.replaceChildren();
for(const r of list.slice(at,at+25)){const d=document.createElement('details'),h=document.createElement('summary'),sm=document.createElement('small'),p=document.createElement('pre');
sm.textContent=[r.grupo,r.cnpj,r.cnae||r.categoria,r.turismo?.length?'Cadastur':''].filter(Boolean).join(' · ');h.append(r.nome||'Sem nome fantasia',sm);p.textContent=describe(r);d.append(h,p);box.append(d)}}
document.addEventListener('input',()=>{page=0;paint()});el('#next').onclick=()=>{page++;paint()};el('#prev').onclick=()=>{page--;paint()};paint()</script></html>`;
fs.writeFileSync('.nagabot/Empresas-Pirenopolis.html',html);
console.log(Object.fromEntries(groups.map((g,i)=>[g,stats[i]])));
