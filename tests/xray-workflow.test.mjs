import {test} from 'node:test';
import assert from 'node:assert/strict';
import {vehicleIssues,issueMarkers,recordedArchitecture,demoIssue,demoSteps} from '../public/xray-workflow.js';
import {saveMechanicalCase,confirmMechanicalCase,planMechanicalRepair,validateMechanicalRepair} from '../public/mechanical-domain.js';
import {startJob,finishJob} from '../public/service-time.js';

const input={vehicleId:'A',powertrain:'ice',engineCode:'MOTOR DE FIXTURE',symptom:'Sintoma fictício',evidence:[{id:'E1',kind:'dtc',quote:'P0301',source:'Fixture',locator:'linha 1'}],report:{hypotheses:[{component:'ignition',evidenceIds:['E1']}]}};
const confirmation={component:'ignition',technician:'Técnico de fixture',cause:'Causa fictícia',why:'Mecanismo fictício',testName:'Teste de fixture',result:'Resultado fictício',criterion:'Critério fictício',reference:'Documento de fixture'};
const fresh=()=>saveMechanicalCase({vehicles:[{id:'A'},{id:'B'}],serviceJobs:[]},structuredClone(input));
test('destaque acompanha caso e serviço e só é removido após validação pós-reparo',()=>{
  let r=fresh();const states=()=>vehicleIssues(r.db,'A');
  assert.equal(states()[0].state,'investigation');assert.equal(issueMarkers(states(),'ice').length,1);
  r=confirmMechanicalCase(r.db,r.record.id,confirmation);assert.equal(states()[0].state,'confirmed');
  r=planMechanicalRepair(r.db,r.record.id,{name:'Reparo fictício',professional:'Técnico',durationMinutes:10});assert.equal(states()[0].state,'planned');
  startJob(r.job);assert.equal(states()[0].state,'running');finishJob(r.job);assert.equal(states()[0].state,'awaiting_validation');assert.equal(issueMarkers(states(),'ice').length,1);
  r=validateMechanicalRepair(r.db,r.record.id,{technician:'Técnico',test:'Teste fictício',result:'Resultado fictício',criterion:'Critério fictício',passed:true});
  assert.equal(states()[0].state,'validated');assert.equal(issueMarkers(states(),'ice').length,0);
});
test('caso de outro carro, arquitetura incompatível e hipótese sem evidência não produzem marcação',()=>{
  const r=fresh();assert.deepEqual(vehicleIssues(r.db,'B'),[]);assert.deepEqual(issueMarkers(vehicleIssues(r.db,'A'),'ev'),[]);assert.deepEqual(issueMarkers(vehicleIssues(r.db,'A'),'unknown'),[]);
  r.record.report.hypotheses[0].evidenceIds=['INVENTADA'];assert.deepEqual(issueMarkers(vehicleIssues(r.db,'A'),'ice'),[]);
  r.record.report.hypotheses=[{component:'hv_battery',evidenceIds:['E1']}];assert.deepEqual(issueMarkers(vehicleIssues(r.db,'A'),'ice'),[]);
});
test('validar um caso não apaga outro caso ativo no mesmo sistema',()=>{
  const r=fresh(),second=saveMechanicalCase(r.db,structuredClone(input));r.db=second.db;
  const older=r.db.mechanicalCases.find(c=>c.id===r.record.id);older.status='validated';older.confirmation={component:'ignition'};older.validation={passed:true};older.jobId='J';r.db.serviceJobs.push({id:'J',vehicleId:'A',mechanicalCaseId:older.id,status:'completed'});
  const marks=issueMarkers(vehicleIssues(r.db,'A'),'ice');assert.equal(marks.length,1);assert.equal(marks[0].caseId,second.record.id);
});
test('job de outro caso não altera o estado e etiqueta validated isolada não remove destaque',()=>{
  const r=fresh();r.record.confirmation={component:'ignition'};r.record.jobId='J';r.record.status='validated';r.db.serviceJobs=[{id:'J',vehicleId:'B',mechanicalCaseId:r.record.id,status:'completed'}];
  const [issue]=vehicleIssues(r.db,'A');assert.equal(issue.state,'confirmed');assert.equal(issue.active,true);assert.equal(issue.job,null);
});
test('arquitetura vem de registros coerentes e não é inferida pela carroceria',()=>{
  assert.equal(recordedArchitecture([]),'unknown');const r=fresh();assert.equal(recordedArchitecture(vehicleIssues(r.db,'A')),'ice');
  r.db.mechanicalCases.push({...structuredClone(r.record),id:'EV',powertrain:'ev'});assert.equal(recordedArchitecture(vehicleIssues(r.db,'A')),'unknown');
});
test('demonstração percorre estados sem alterar fichas nem manter destaque após validação',()=>{
  const r=fresh(),before=structuredClone(r.db);
  for(const profile of ['ice','ev'])for(let step=0;step<demoSteps.length;step++){const i=demoIssue(profile,step);assert.equal(i.simulation,true);assert.equal(issueMarkers([i],profile).length,step===demoSteps.length-1?0:1);}
  assert.deepEqual(r.db,before);assert.throws(()=>demoIssue('hybrid'));assert.throws(()=>demoIssue('ice',6));assert.throws(()=>demoIssue('ice',-1));
});
