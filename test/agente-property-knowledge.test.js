import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { migrateAgentData, sanitizeProperty, propertySnapshot } from '../src/reservapiri/properties.js';
import { jardimPiriProperty } from '../src/reservapiri/jardim-piri.js';

const legacy=JSON.parse(fs.readFileSync(new URL('./fixtures/jardim-piri-v1.json',import.meta.url)));
const state=property=>({settings:{},properties:[property],conversations:[],bookings:[{id:'preserved',propertyId:property.id,property:{id:property.id,brief:'Snapshot de reserva já criada.'}}],leads:[],messageIds:[]});
test('default Jardim knowledge upgrades persisted canonical data and preserves booking snapshots and settings',()=>{
 const property=JSON.parse(JSON.stringify(legacy,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value));
 property.enabled=false;property.priceSource='demo';property.createdAt='2026-11-01';
 const data=state(property);migrateAgentData(data);
 for(const field of ['brief','description','photos','policies','sources'])assert.deepEqual(property[field],jardimPiriProperty[field]);
 assert.equal(property.enabled,false);assert.equal(property.priceSource,'demo');assert.equal(property.createdAt,'2026-11-01');
 assert.equal(data.bookings[0].property.brief,'Snapshot de reserva já criada.');
 const once=JSON.stringify(data);migrateAgentData(data);assert.equal(JSON.stringify(data),once);
});
test('Jardim knowledge upgrade preserves each operator-customized field',()=>{
 const property=structuredClone(legacy);
 property.brief='Instruções próprias da operação.';property.photos=[{url:'https://images.example.com/custom.jpg',caption:'Personalizada'}];property.policies={checkIn:'Confirmar com nossa equipe.'};
 const data=state(property);migrateAgentData(data);
 assert.equal(property.brief,'Instruções próprias da operação.');assert.equal(property.photos[0].caption,'Personalizada');assert.deepEqual(property.policies,{checkIn:'Confirmar com nossa equipe.'});
 assert.equal(property.description,jardimPiriProperty.description);
});

test('property keeps institutional website and Instagram without accepting a reservation engine field',()=>{
 const property=sanitizeProperty({name:'Propriedade Teste',capacity:4,brief:'Cadastro de teste',websiteUrl:'https://site.example.com',instagramUrl:'https://www.instagram.com/casa_teste/?igsh=tracking'});
 assert.equal(property.instagramUrl,'https://www.instagram.com/casa_teste');
 const snapshot=propertySnapshot(property);
 assert.equal(snapshot.websiteUrl,'https://site.example.com');assert.equal(snapshot.website,'https://site.example.com');assert.equal(Object.hasOwn(snapshot,'publicBookingUrl'),false);
 assert.throws(()=>sanitizeProperty({name:'Teste',publicBookingUrl:'https://casa-teste.artaxnet.com'}),{status:422});
 assert.throws(()=>sanitizeProperty({name:'Teste',websiteUrl:'https://casa-teste.artaxnet.com'}),{status:422});
 for(const instagram of ['https://instagram.com','https://instagram.com.evil.example/perfil','http://instagram.com/perfil','https://instagram.com/p/exemplo','https://user:secret@instagram.com/perfil'])assert.throws(()=>sanitizeProperty({name:'Teste',instagramUrl:instagram}),{status:422});
 assert.throws(()=>sanitizeProperty({name:'Teste',websiteUrl:'https://127.0.0.1/private'}),{status:422});
 assert.equal(sanitizeProperty({websiteUrl:'',instagramUrl:''},property).websiteUrl,'');
 const data=state({...structuredClone(legacy),websiteUrl:'https://custom.example.com',instagramUrl:''});migrateAgentData(data);
 assert.equal(data.properties[0].websiteUrl,'https://custom.example.com');assert.equal(data.properties[0].instagramUrl,'');
});

test('migration removes active reservation engine links while preserving provenance and historical booking snapshots',()=>{
 const property={...structuredClone(legacy),websiteUrl:legacy.publicBookingUrl};
 const data=state(property);data.bookings[0].property=structuredClone(property);const historical=structuredClone(data.bookings[0].property);
 migrateAgentData(data);
 assert.equal(Object.hasOwn(property,'publicBookingUrl'),false);assert.equal(property.websiteUrl,'');
 assert.ok(property.sources.some(source=>source.url==='https://casa-jardim-piri.artaxnet.com'));
 assert.deepEqual(data.bookings[0].property,historical);
 assert.equal(Object.hasOwn(propertySnapshot(property),'publicBookingUrl'),false);
});
