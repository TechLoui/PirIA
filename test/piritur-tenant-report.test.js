import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTenantReport } from '../src/nagabot/tenant-report.js';

function fixture() {
  return {
    tenant:{id:'tenant-example',name:'Pousada Exemplo - Pirenópolis'},
    period:{from:'2026-12-01',to:'2026-12-03',timeZone:'America/Sao_Paulo'},
    metrics:{leads:18,conversations:25,openRequests:6,confirmedExternalRequests:4,properties:8,manualInventory:12},
    series:[
      {date:'2026-12-01',leads:4,conversations:5,requests:2,aiRequests:3},
      {date:'2026-12-02',leads:8,conversations:12,requests:5,aiRequests:6},
      {date:'2026-12-03',leads:6,conversations:8,requests:3,aiRequests:4},
    ],
    leadStages:{new:5,contacted:6,qualified:3,won:3,lost:1},
    readiness:{ai:{configured:true,enabled:true},whatsapp:{configured:true,status:'connected'},booking:{mode:'external_link',url:'https://example.test/reservar',liveInventory:false},checkout:{available:false}},
    generatedAt:'2026-12-03T18:00:00.000Z',
  };
}

function assertPdf(buffer) {
  assert.ok(Buffer.isBuffer(buffer));
  const raw=buffer.toString('latin1');
  assert.ok(raw.startsWith('%PDF-1.7'));
  assert.match(raw,/%%EOF\s*$/);
  assert.equal((raw.match(/\/Type\s*\/Page\b/g)||[]).length,2,'exactly two real PDF pages');
  assert.match(raw,/\/Subtype\s*\/Image/,'brand and generated icons are embedded');
  assert.match(raw,/\/FontFile2/,'portable embedded fonts');
  assert.ok(buffer.length>100_000&&buffer.length<8*1024*1024);
}

test('builds the branded two-page aggregate report in memory',async()=>{
  assertPdf(await buildTenantReport(fixture()));
});

test('renders an empty period and all unavailable channels without fabricating movement',async()=>{
  const input=fixture();input.series=[];
  for(const key of Object.keys(input.metrics))input.metrics[key]=0;
  for(const key of Object.keys(input.leadStages))input.leadStages[key]=0;
  input.readiness={};
  assertPdf(await buildTenantReport(input));
});

test('ignores PII, provider credentials and raw errors outside the aggregate contract',async()=>{
  const input=fixture(),expected=await buildTenantReport(input);
  input.tenant.email='private@example.test';input.contacts=[{document:'private-document',phone:'private-phone'}];
  input.conversations=[{messages:[{text:'private-transcript'}]}];input.secret='never-include-secret';
  input.readiness.ai.reason='private-provider-key';input.readiness.whatsapp.lastError='private-stack-trace';
  input.readiness.booking.url='https://private.invalid/token=private-key';
  assert.deepEqual(await buildTenantReport(input),expected,'unknown private fields do not alter the PDF');
});

test('sorts series deterministically and keeps independent reports separate',async()=>{
  const input=fixture(),expected=await buildTenantReport(input);
  input.series.reverse();assert.deepEqual(await buildTenantReport(input),expected);
  input.tenant.name='Outro estabelecimento';
  const changed=await buildTenantReport(input);assertPdf(changed);assert.notDeepEqual(changed,expected);
});

test('accepts long business names, large safe totals and a full leap-year range',async()=>{
  const input=fixture();input.tenant.name=('Pousada de Pirenópolis ').repeat(8).slice(0,160);
  input.period={from:'2028-01-01',to:'2028-12-31'};
  for(const key of Object.keys(input.metrics))input.metrics[key]=Number.MAX_SAFE_INTEGER;
  for(const key of Object.keys(input.leadStages))input.leadStages[key]=Number.MAX_SAFE_INTEGER;
  input.series=Array.from({length:366},(_,index)=>({date:new Date(Date.UTC(2028,0,index+1)).toISOString().slice(0,10),leads:900_000_000,conversations:800_000_000,requests:700_000_000,aiRequests:600_000_000}));
  assertPdf(await buildTenantReport(input));
});

test('rejects invalid or unbounded input before producing a document',async()=>{
  const changes=[
    value=>{value.tenant.name='';},value=>{value.tenant.name='x'.repeat(161);},
    value=>{value.tenant.name='Pousada\nprivada';},value=>{value.tenant.id='../other';},
    value=>{value.period.from='2026-02-30';},value=>{value.period.to='2025-01-01';},
    value=>{value.period.to='2028-12-31';},value=>{value.metrics.leads=-1;},
    value=>{value.metrics.conversations=1.5;},value=>{value.leadStages.new=NaN;},
    value=>{delete value.metrics.properties;},value=>{value.series[0].date='2026-12-04';},
    value=>{value.series.push({...value.series[0]});},value=>{value.series[0].requests=Infinity;},
    value=>{value.generatedAt='not-a-date';},
    value=>{value.series[0].leads=Number.MAX_SAFE_INTEGER;value.series[1].leads=Number.MAX_SAFE_INTEGER;},
  ];
  for(const change of changes){const input=fixture();change(input);await assert.rejects(buildTenantReport(input),error=>error.code==='TENANT_REPORT_INVALID_DATA'&&error.status===422);}
  await assert.rejects(buildTenantReport(null),{code:'TENANT_REPORT_INVALID_DATA'});
});

test('does not mutate the supplied aggregate snapshot',async()=>{
  const input=fixture(),snapshot=structuredClone(input);await buildTenantReport(input);assert.deepEqual(input,snapshot);
});
