import {compatibleComponent,engineComponents} from './mechanical-domain.js';

export const issueStates={
  investigation:{label:'Em investigação',color:'#e4b458'},
  confirmed:{label:'Causa confirmada pelo mecânico',color:'#ed8585'},
  planned:{label:'Reparo programado',color:'#b2a0ec'},
  running:{label:'Em reparo',color:'#76b9f6'},
  awaiting_validation:{label:'Execução concluída · aguarda validação',color:'#e4b458'},
  validated:{label:'Reparo validado pelo mecânico',color:'#79d4ac'}
};

// Derive the display from the actual case and its own job, never from a vehicle-wide status.
export function vehicleIssues(db,vehicleId){
  const cases=Array.isArray(db.mechanicalCases)?db.mechanicalCases:[];
  return cases.map((c,index)=>({c,number:cases.length-index})).filter(({c})=>c.vehicleId===vehicleId).map(({c,number})=>{
    const job=(db.serviceJobs||[]).find(j=>j.id===c.jobId&&j.vehicleId===vehicleId&&j.mechanicalCaseId===c.id)||null;
    const validated=c.status==='validated'&&!!c.confirmation&&c.validation?.passed===true&&job?.status==='completed';
    const state=validated?'validated':!c.confirmation?'investigation':job?.status==='completed'?'awaiting_validation':job?.status==='running'?'running':job?.status==='planned'?'planned':'confirmed';
    const hypotheses=(c.report?.hypotheses||[]).filter(h=>h.component!=='unknown'&&compatibleComponent(h.component,c.powertrain)&&(h.evidenceIds||[]).length>0&&h.evidenceIds.every(id=>(c.evidence||[]).some(e=>e.id===id)));
    const components=c.confirmation?[c.confirmation.component]:[...new Set(hypotheses.map(h=>h.component))];
    return {id:c.id,number,case:c,job,state,label:issueStates[state].label,color:issueStates[state].color,active:!validated,components:components.filter(x=>x!=='unknown'&&compatibleComponent(x,c.powertrain)),powertrain:c.powertrain,simulation:false};
  });
}

export function issueMarkers(issues,profile){
  if(!['ice','ev','hybrid'].includes(profile))return [];
  return issues.filter(i=>i.active&&i.powertrain===profile).flatMap(i=>i.components.filter(c=>compatibleComponent(c,profile)).map(component=>({component,state:i.state,color:i.color,label:i.label,number:i.number,caseId:i.id,simulation:i.simulation===true})));
}

export function recordedArchitecture(issues){
  const profiles=[...new Set(issues.filter(i=>i.active).map(i=>i.powertrain).filter(p=>['ice','ev','hybrid'].includes(p)))];
  return profiles.length===1?profiles[0]:'unknown';
}

export const demoSteps=[
  {state:'investigation',action:'Simular confirmação do teste'},
  {state:'confirmed',action:'Simular programação do reparo'},
  {state:'planned',action:'Simular início do serviço'},
  {state:'running',action:'Simular término do serviço'},
  {state:'awaiting_validation',action:'Simular aprovação pós-reparo'},
  {state:'validated',action:null}
];

export function demoIssue(profile,step=0){
  if(!['ice','ev'].includes(profile)||!Number.isInteger(step)||!demoSteps[step])throw Error('Etapa demonstrativa inválida.');
  const state=demoSteps[step].state,component=profile==='ev'?'charging':'ignition';
  return {id:'DEMO-XRAY',number:'DEMO',state,label:issueStates[state].label,color:issueStates[state].color,active:state!=='validated',components:[component],powertrain:profile,simulation:true,componentLabel:engineComponents[component]};
}
