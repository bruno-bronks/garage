export const fleetStatuses=['Em inspeção','Aguardando aprovação','Em serviço','Pronto para entrega'];
export function visibleVehicles(db,{query='',status=''}={}){const q=query.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');return (db?.vehicles||[]).filter(v=>v.status!=='Entregue'&&(!status||v.status===status)&&[v.model,v.plate,v.client].join(' ').toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(q))}
export function fleetCounts(db){const rows=visibleVehicles(db);return {total:rows.length,counts:Object.fromEntries(fleetStatuses.map(s=>[s,rows.filter(v=>v.status===s).length]))}}
export function categoryOf(v){return /golf|polo|onix|206|hatch/i.test(v.model)?'hatch':'sedan'}
