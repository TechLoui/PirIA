import { PDFDocument } from 'pdfkit';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const C = Object.freeze({ forest:'#294c3a', green:'#5b8153', clay:'#b65c3c', gold:'#b98c42', ink:'#2d4434', muted:'#65745e', line:'#dce4d5', paper:'#fbf9f0', white:'#ffffff', soft:'#eef4e7' });
const STAGES = Object.freeze([['new','Novos contatos'],['contacted','Em conversa'],['qualified','Interessados'],['won','Concluídos'],['lost','Sem interesse']]);
const METRICS = Object.freeze([['leads','Novos contatos','no período escolhido','contacts'],['conversations','Conversas','atendimentos registrados','chat'],['openRequests','Solicitações em aberto','solicitações do período','calendar'],['confirmedExternalRequests','Confirmadas externamente','conferidas pela equipe','calendar'],['properties','Acomodações ativas','cadastro atual','home'],['manualInventory','Unidades cadastradas','inventário manual atual','overview']]);
const WIDTH=595.28, HEIGHT=841.89, MARGIN=42, INNER=WIDTH-MARGIN*2;
const fail = () => Object.assign(new Error('Não foi possível preparar o relatório com os dados informados.'),{code:'TENANT_REPORT_INVALID_DATA',status:422});
const plain = value => value && typeof value==='object'&&!Array.isArray(value);
const integer = value => Number.isSafeInteger(value)&&value>=0;
const validDate = value => typeof value==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const dateLabel = value => value.split('-').reverse().join('/');
const counter = value => new Intl.NumberFormat('pt-BR',value>=1_000_000?{notation:'compact',maximumFractionDigits:1}:{maximumFractionDigits:0}).format(value);
const generatedLabel = value => new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
let assetsPromise;
async function assets() {
  if(!assetsPromise)assetsPromise=(async()=>{
    const [logo,font,bold,...icons]=await Promise.all([
      sharp(fileURLToPath(new URL('../../public/nagabot/assets/brand/piritur-matriz-assinatura-v10.webp',import.meta.url))).png().toBuffer(),
      readFile(new URL('../../public/nagabot/assets/report-fonts/LiberationSans-Regular.ttf',import.meta.url)),
      readFile(new URL('../../public/nagabot/assets/report-fonts/LiberationSans-Bold.ttf',import.meta.url)),
      ...METRICS.map(([, , ,name])=>{const slots={contacts:3,chat:10,calendar:14,home:13,clients:2,overview:0},slot=slots[name];return sharp(fileURLToPath(new URL('../../public/nagabot/assets/icons/piritur-ui-atlas.webp',import.meta.url))).extract({left:(slot%4)*192,top:Math.floor(slot/4)*192,width:192,height:192}).resize(80,80,{fit:'contain'}).png().toBuffer();}),
    ]);
    return {logo,font,bold,icons};
  })().catch(error=>{assetsPromise=undefined;throw error;});
  return assetsPromise;
}
function normalize(raw) {
  if(!plain(raw)||!plain(raw.tenant)||typeof raw.tenant.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(raw.tenant.id)||typeof raw.tenant.name!=='string'||!raw.tenant.name.trim()||raw.tenant.name.length>160||/[\x00-\x1f\x7f]/.test(raw.tenant.name))throw fail();
  if(!plain(raw.period)||!validDate(raw.period.from)||!validDate(raw.period.to)||raw.period.to<raw.period.from||(Date.parse(raw.period.to)-Date.parse(raw.period.from))/86400000>365)throw fail();
  if(!plain(raw.metrics)||METRICS.some(([key])=>!integer(raw.metrics[key]))||!plain(raw.leadStages)||STAGES.some(([key])=>!integer(raw.leadStages[key])))throw fail();
  if(!Array.isArray(raw.series)||raw.series.length>366||typeof raw.generatedAt!=='string'||raw.generatedAt.length>40||!/^\d{4}-\d{2}-\d{2}T/.test(raw.generatedAt)||!Number.isFinite(Date.parse(raw.generatedAt)))throw fail();
  const seen=new Set(),series=raw.series.map(row=>{
    if(!plain(row)||!validDate(row.date)||row.date<raw.period.from||row.date>raw.period.to||seen.has(row.date)||['leads','conversations','requests','aiRequests'].some(key=>!integer(row[key])))throw fail();
    seen.add(row.date);return {date:row.date,leads:row.leads,conversations:row.conversations,requests:row.requests,aiRequests:row.aiRequests};
  }).sort((a,b)=>a.date.localeCompare(b.date));
  if(['leads','conversations','requests','aiRequests'].some(key=>!Number.isSafeInteger(series.reduce((sum,row)=>sum+row[key],0))))throw fail();
  const readiness=plain(raw.readiness)?raw.readiness:{};
  return {tenant:{id:raw.tenant.id,name:raw.tenant.name.trim()},period:{from:raw.period.from,to:raw.period.to,timeZone:'America/Sao_Paulo'},metrics:Object.fromEntries(METRICS.map(([key])=>[key,raw.metrics[key]])),leadStages:Object.fromEntries(STAGES.map(([key])=>[key,raw.leadStages[key]])),series,
    readiness:{ai:{configured:readiness.ai?.configured===true,enabled:readiness.ai?.enabled===true},whatsapp:{status:typeof readiness.whatsapp?.status==='string'?readiness.whatsapp.status:'not_configured'},booking:{external:readiness.booking?.mode==='external_link'},checkout:{available:readiness.checkout?.available===true}},generatedAt:new Date(raw.generatedAt).toISOString()};
}

/** Aggregate-only PDF: no contact details, transcript, credential, payment claim or remote request. */
export async function buildTenantReport(input) {
  const report=normalize(input),visuals=await assets();
  const doc=new PDFDocument({size:'A4',margin:0,bufferPages:true,compress:true,pdfVersion:'1.7',info:{Title:'PiriTur - Relatório operacional de '+report.tenant.name,Author:'PiriTur',Subject:'Resumo privado da operação do estabelecimento',Creator:'PiriTur',CreationDate:new Date(report.generatedAt),ModDate:new Date(report.generatedAt)}});
  doc.registerFont('Body',visuals.font);
  doc.registerFont('BodyBold',visuals.bold);
  const chunks=[];let length=0;
  const output=new Promise((resolve,reject)=>{
    doc.on('data',chunk=>{length+=chunk.length;if(length>8*1024*1024){doc.destroy(fail());return;}chunks.push(chunk);});
    doc.on('error',reject);doc.on('end',()=>resolve(Buffer.concat(chunks,length)));
  });
  function box(x,y,width,height,fill=C.white,border=C.line,radius=13){doc.save().roundedRect(x,y,width,height,radius).fillAndStroke(fill,border).restore();}
  function write(value,x,y,{size=11,color=C.ink,bold=false,width=INNER,align='left',lineGap=2,height}={}){doc.font(bold?'BodyBold':'Body').fontSize(size).fillColor(color).text(String(value),x,y,{width,align,lineGap,...(height?{height}:{})});}
  function fit(value,width,size=28,bold=true){doc.font(bold?'BodyBold':'Body');while(size>12&&doc.fontSize(size).widthOfString(String(value))>width)size-=.5;return size;}
  function section(title,subtitle,x,y,width=INNER){write(title,x,y,{size:15,bold:true,width});if(subtitle)write(subtitle,x,y+23,{size:10,color:C.muted,width});}
  function pageBase(number){doc.save().rect(0,0,WIDTH,HEIGHT).fill(C.paper).restore();doc.image(visuals.logo,MARGIN,30,{fit:[142,39]});write('RELATÓRIO DO CLIENTE',WIDTH-MARGIN-178,43,{size:9,bold:true,color:C.forest,width:178,align:'right'});doc.save().moveTo(MARGIN,86).lineTo(WIDTH-MARGIN,86).lineWidth(.7).strokeColor(C.line).stroke().restore();doc.save().moveTo(MARGIN,777).lineTo(WIDTH-MARGIN,777).lineWidth(.7).strokeColor(C.line).stroke().restore();write('Uso privado da empresa - dados do PiriTur',MARGIN,789,{size:8.2,color:C.muted,width:245});write('Gerado em '+generatedLabel(report.generatedAt),MARGIN,804,{size:8.2,color:C.muted,width:300});write(number+' / 2',WIDTH-MARGIN-50,796,{size:9,color:C.forest,bold:true,width:50,align:'right'});}
  try {
    pageBase(1);
    write('Sua operação, em perspectiva.',MARGIN,110,{size:25,bold:true,width:INNER});
    doc.font('Body').fontSize(14);
    const nameHeight=doc.heightOfString(report.tenant.name,{width:INNER,lineGap:2});
    write(report.tenant.name,MARGIN,151,{size:14,width:INNER});
    const periodY=151+nameHeight+9;
    write(dateLabel(report.period.from)+' a '+dateLabel(report.period.to)+'  |  Horário de Brasília',MARGIN,periodY,{size:10,color:C.muted,width:INNER});
    const cardsY=Math.max(212,periodY+34),gap=12,cardW=(INNER-gap*2)/3,cardH=88;
    METRICS.forEach(([key,label,note],index)=>{
      const x=MARGIN+(index%3)*(cardW+gap),y=cardsY+Math.floor(index/3)*(cardH+gap),primary=index===0;
      box(x,y,cardW,cardH,primary?C.forest:C.white,primary?C.forest:C.line,13);
      doc.image(visuals.icons[index],x+cardW-33,y+10,{fit:[22,22]});
      write(label,x+12,y+11,{size:9.2,bold:true,color:primary?'#e6efdd':C.muted,width:cardW-48,lineGap:1});
      write(counter(report.metrics[key]),x+12,y+34,{size:fit(counter(report.metrics[key]),cardW-24,28),bold:true,color:primary?C.white:C.forest,width:cardW-24});
      write(note,x+12,y+71,{size:7.9,color:primary?'#d9e6d1':C.muted,width:cardW-24,lineGap:1});
    });
    const chartY=cardsY+cardH*2+gap+27;
    section('O movimento no período',report.series.length>14?'Contatos e solicitações, agrupados em até 14 faixas de datas.':'Contatos e solicitações registrados por data.',MARGIN,chartY);
    const chartX=MARGIN+42,chartW=INNER-52,plotY=chartY+62,plotH=122;
    for(let row=0;row<4;row++){const y=plotY+row*plotH/3;doc.save().moveTo(chartX,y).lineTo(chartX+chartW,y).strokeColor(C.line).lineWidth(.5).stroke().restore();}
    const chunk=Math.max(1,Math.ceil(report.series.length/14)),points=[];
    for(let index=0;index<report.series.length;index+=chunk){const group=report.series.slice(index,index+chunk);points.push({date:group[0].date,leads:group.reduce((sum,row)=>sum+row.leads,0),requests:group.reduce((sum,row)=>sum+row.requests,0)});}
    const maximum=Math.max(1,...points.flatMap(point=>[point.leads,point.requests]));
    if(!points.some(point=>point.leads||point.requests))write('Sem movimentações registradas no período.',chartX,plotY+46,{size:11,color:C.muted,width:chartW,align:'center'});
    else {
      [0,.5,1].forEach(factor=>write(counter(Math.ceil(maximum*factor)),MARGIN,plotY+plotH-plotH*factor-5,{size:7.5,color:C.muted,width:37,align:'right'}));
      const slot=chartW/points.length,barW=Math.min(11,slot*.29);
      points.forEach((point,index)=>[['leads',C.green],['requests',C.clay]].forEach(([key,color],position)=>{const barH=point[key]/maximum*plotH;if(barH>0)doc.save().roundedRect(chartX+index*slot+slot/2+(position?1:-barW-1),plotY+plotH-barH,barW,Math.max(1,barH),Math.min(2,barH/2)).fill(color).restore();}));
    }
    if(points.length){write(dateLabel(report.series[0].date),chartX,plotY+plotH+9,{size:8.2,color:C.muted,width:110});write(dateLabel(report.series.at(-1).date),chartX+chartW-110,plotY+plotH+9,{size:8.2,color:C.muted,width:110,align:'right'});}
    const legendY=plotY+plotH+33;doc.save().roundedRect(MARGIN+163,legendY+2,7,7,2).fill(C.green).roundedRect(MARGIN+270,legendY+2,7,7,2).fill(C.clay).restore();write('Contatos',MARGIN+178,legendY,{size:9,color:C.muted,width:85});write('Solicitações',MARGIN+285,legendY,{size:9,color:C.muted,width:110});
    write('Acomodações e quantidades refletem o cadastro atual. Os outros indicadores correspondem ao período selecionado.',MARGIN,legendY+35,{size:9.5,color:C.muted,width:INNER,lineGap:3});

    doc.addPage();pageBase(2);
    write('Contatos, canais e próximos passos.',MARGIN,110,{size:23,bold:true,width:INNER});
    write('De '+dateLabel(report.period.from)+' a '+dateLabel(report.period.to),MARGIN,145,{size:10,color:C.muted,width:INNER});
    const stageY=180;box(MARGIN,stageY,INNER,206,C.white,C.line,15);section('Os contatos em cada etapa','Situação atual dos contatos criados no período.',MARGIN+18,stageY+18,INNER-36);
    const stageMax=Math.max(1,...STAGES.map(([key])=>report.leadStages[key]));
    STAGES.forEach(([key,label],index)=>{const y=stageY+72+index*23,barX=MARGIN+155,barW=INNER-245;write(label,MARGIN+18,y,{size:10,color:C.muted,width:128});doc.save().roundedRect(barX,y+2,barW,9,4).fill('#edf2e7').restore();const value=report.leadStages[key];if(value>0)doc.save().roundedRect(barX,y+2,Math.max(3,value/stageMax*barW),9,4).fill(key==='won'?C.clay:C.green).restore();write(counter(value),MARGIN+INNER-78,y-1,{size:10,bold:true,color:C.forest,width:60,align:'right'});});
    section('Canais e integrações','Estado no momento da geração deste relatório.',MARGIN,412);
    const connection=report.readiness.whatsapp.status,channels=[['Assistente PirIA',report.readiness.ai.configured?(report.readiness.ai.enabled?'Ativa':'Pausada'):'A configurar','Orientações e limite próprios.'],['WhatsApp',connection==='connected'?'Conectado':['qr','connecting'].includes(connection)?'Conectando':'Não conectado','Sessão exclusiva da empresa.'],['Reservas',report.readiness.booking.external?'Motor externo':'Solicitações manuais','Confirmação no sistema do negócio.']];
    channels.forEach(([label,status,note],index)=>{const x=MARGIN+index*(cardW+gap),y=464;box(x,y,cardW,87,C.soft,C.line,12);write(label,x+13,y+13,{size:10,bold:true,color:C.forest,width:cardW-26});write(status,x+13,y+35,{size:10.5,bold:true,color:C.clay,width:cardW-26});write(note,x+13,y+58,{size:8.2,color:C.muted,width:cardW-26,lineGap:2});});
    const noteY=568;section('Como ler este relatório','Dados da operação, com suas fontes e limites.',MARGIN,noteY);
    const notes=[
      'Origem: registros deste estabelecimento no PiriTur. O recorte utiliza o horário de Brasília e não inclui conteúdo das conversas nem dados pessoais dos contatos.',
      'Acomodações e quantidades são manuais. Este relatório não consulta vagas livres por data e não altera o inventário do PMS.',
      'Confirmações externas são registros da equipe. Elas não comprovam pagamento nem emissão de reserva pelo PiriTur.',
      report.readiness.checkout.available?'A situação de um conector não comprova receita. Recebimentos dependem da confirmação autoritativa do provedor.':'O checkout não está liberado para emissão por esta interface. Valores, reservas e pagamentos devem ser confirmados nos sistemas do estabelecimento.',
    ];
    let cursor=noteY+50;
    for(const note of notes){doc.save().circle(MARGIN+3,cursor+5,2).fill(C.clay).restore();doc.font('Body').fontSize(9);const height=doc.heightOfString(note,{width:INNER-17,lineGap:1.6});write(note,MARGIN+16,cursor,{size:9,color:C.muted,width:INNER-17,lineGap:1.6});cursor+=height+7;}
    if(cursor>765)throw fail();
    if(doc.bufferedPageRange().count!==2)throw fail();
    doc.end();return await output;
  }catch(error){doc.destroy(error);try{await output;}catch{}throw error;}
}
