import test from 'node:test';
import assert from 'node:assert/strict';
import {nextReservationQuestion,reservationStepInstructions} from '../src/nagabot/reservation-steps.js';
import {vagafogoExperienceIcon} from '../src/nagabot/vagafogo.js';
const now=Date.parse('2026-12-11T12:00:00Z'),dates={arrival:'2026-12-15',departure:'2026-12-17'};
test('booking clarification asks only the next missing group and keeps explicit zero children',()=>{
 const first=nextReservationQuestion({},now);assert.match(first,/Etapa 1/);assert.doesNotMatch(first,/adultos|crianças|idade/);
 const party=nextReservationQuestion(dates,now);assert.match(party,/Etapa 2/);assert.doesNotMatch(party,/data de entrada|data de saída|idade/);
 const children=nextReservationQuestion({...dates,adults:2,kids:2,ages:[0]},now);assert.match(children,/Idades/);assert.doesNotMatch(children,/quantos adultos|data de entrada/);
 assert.match(nextReservationQuestion({...dates,adults:2,kids:0,ages:[]},now),/Conferência/);
 assert.match(nextReservationQuestion({...dates,adults:2,kids:1,ages:[0]},now),/Conferência/);
 assert.match(nextReservationQuestion({...dates,departure:'2026-02-31'},now),/Etapa 1/);
 assert.match(reservationStepInstructions,/formulário progressivo/);assert.match(reservationStepInstructions,/catálogo oficial/);
});
test('experience icons come only from the official catalogue image path and cannot introduce foreign URLs or active markup',()=>{
 assert.equal(vagafogoExperienceIcon('/icons/reservas/brunch-gastronomico.png'),'https://vagafogo.com.br/icons/reservas/brunch-gastronomico.png');
 assert.equal(vagafogoExperienceIcon('https://vagafogo.com.br/icons/reservas/trilha-ecologica.png'),'https://vagafogo.com.br/icons/reservas/trilha-ecologica.png');
 for(const value of ['https://attacker.example/icons/reservas/brunch.png','javascript:alert(1)','//attacker.example/icons/reservas/p.png','/icons/reservas/p.svg','/icons/reservas/p.png?token=private','/icons/reservas/../private.png','data:image/png;base64,test'])assert.equal(vagafogoExperienceIcon(value),'');
});
