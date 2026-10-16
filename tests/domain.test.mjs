import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,normalize,dateKey,validDate,weekStats,elapsed,saveState} from '../dist/domain.js';

test('le minuteur exclut les pauses et ne dépend pas des ticks',()=>{
  const active={elapsed:15000,running:true,resumedAt:100000};
  assert.equal(elapsed(active,110000),25000);
  active.elapsed=elapsed(active,110000);active.running=false;
  assert.equal(elapsed(active,999000),25000);
  active.running=true;active.resumedAt=999000;
  assert.equal(elapsed(active,1004000),30000);
});
test('les statistiques incluent uniquement la semaine locale du lundi au dimanche',()=>{
  const sessions=[{date:'2026-10-11',minutes:20},{date:'2026-10-12',minutes:5},{date:'2026-10-12',minutes:10},{date:'2026-10-18',minutes:15},{date:'2026-10-19',minutes:20}];
  assert.deepEqual(weekStats(sessions,new Date(2026,9,13,1)),{sessions:3,minutes:30,days:2});
  assert.equal(dateKey(new Date(2026,9,13,23,59)),'2026-10-13');
});
test('une sauvegarde ne peut pas introduire une image SVG ou une URL exécutable',()=>{
  const data=defaults();data.sessions=[{id:'entry-1',date:'2026-10-13',title:'Étude',minutes:15,image:'data:image/svg+xml,<svg onload="alert(1)"/>'}];
  const restored=normalize(data);assert.equal(restored.sessions[0].image,'');
  data.sessions[0].image='javascript:alert(1)';assert.equal(normalize(data).sessions[0].image,'');
});
test('la restauration rejette les dates impossibles, identifiants injectés et durées invalides',()=>{
  assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2026-99-01'),false);assert.equal(validDate('2024-02-29'),true);
  const data=defaults();data.sessions=[{id:'x',date:'2026-02-30',title:'Essai',minutes:2},{id:'x" onclick="bad()',date:'2026-10-13',title:'Essai',minutes:2},{id:'safe',date:'2026-10-13',title:'Essai',minutes:-1}];
  assert.equal(normalize(data).sessions.length,0);
});
test('une erreur de quota est remontée, jamais transformée en succès',()=>{
  assert.throws(()=>saveState({setItem(){throw new Error('QuotaExceededError');}},defaults()),/QuotaExceededError/);
});
test('la routine ne restaure que des jours et heures valides',()=>{
  const data=defaults();data.routine={days:[1,1,9,'2',-1,6],time:'29:99',target:99};
  const restored=normalize(data);assert.deepEqual(restored.routine.days,[1,6]);assert.equal(restored.routine.time,'19:00');assert.equal(restored.routine.target,3);
});
