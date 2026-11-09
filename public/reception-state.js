import {instantFromLocal,localDateTime} from './service-time.js';
const clean=(value,max=120)=>String(value??'').trim().slice(0,max);
export const normalizePlate=value=>String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export function normalizeReception(db){db.clients=Array.isArray(db.clients)?db.clients:[];db.workOrders=Array.isArray(db.workOrders)?db.workOrders:[];db.nextWorkOrderNumber=Math.max(0,Number(db.nextWorkOrderNumber)||0,...db.workOrders.map(o=>Number(o.sequence)||0));return db;}
export function receptionSnapshot(db,order){const vehicle=db.vehicles.find(v=>v.id===order.vehicleId),client=db.clients.find(c=>c.id===order.clientId);return {order,vehicle,client};}
export function validateReception(db,input,{now=new Date().toISOString(),editingId=null,catalogIds=[]}={}){
 normalizeReception(db);const old=editingId?db.workOrders.find(o=>o.id===editingId):null;if(editingId&&!old)throw Error('Ordem de serviço não encontrada.');
 if(old&&db.vehicles.find(v=>v.id===old.vehicleId)?.status==='Entregue')throw Error('A entrada de um veículo entregue fica preservada. Abra um novo atendimento.');
 const clientId=clean(input.clientId),existing=clientId?db.clients.find(c=>c.id===clientId):null;if(clientId&&!existing)throw Error('Cliente não encontrado.');
 const name=clean(input.name),phoneText=clean(input.phone,30),digits=phoneText.replace(/\D/g,''),phone=(digits.length===12||digits.length===13)&&digits.startsWith('55')?digits.slice(2):digits,email=clean(input.email,160).toLowerCase();
 if(name.length<2)throw Error('Informe o nome do cliente.');if(!/^\d{10,11}$/.test(phone)||/^(\d)\1+$/.test(phone))throw Error('Informe um telefone com DDD (10 ou 11 dígitos).');if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Confira o e-mail informado.');
 const plate=normalizePlate(input.plate);if(!/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(plate))throw Error('Informe uma placa válida, como ABC1234 ou ABC1D23.');
 const active=db.vehicles.find(v=>normalizePlate(v.plate)===plate&&v.status!=='Entregue'&&v.id!==old?.vehicleId);if(active)throw Error('Esta placa já possui um atendimento no pátio. Abra o cadastro existente.');
 const brand=clean(input.brand,60),model=clean(input.model,100),color=clean(input.color,40),year=Number(input.year),km=Number(input.km),currentYear=Number(new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric'}).format(new Date(now)));
 if(!brand||!model||!color)throw Error('Informe marca, modelo e cor do veículo.');if(!Number.isInteger(year)||year<1950||year>currentYear+1)throw Error('Confira o ano do veículo.');if(String(input.km??'').trim()===''||!Number.isInteger(km)||km<0||km>2000000)throw Error('Informe a quilometragem de entrada entre 0 e 2.000.000.');
 const enteredAt=instantFromLocal(clean(input.enteredLocal,16));if(!enteredAt)throw Error('Informe data e hora da entrada.');if(new Date(enteredAt)>new Date(new Date(now).getTime()+300000))throw Error('A entrada não pode ficar no futuro.');
 const complaint=clean(input.complaint,3000),receivedBy=clean(input.receivedBy,100);if(complaint.length<5)throw Error('Descreva o motivo da visita ou a reclamação do cliente.');if(!receivedBy)throw Error('Informe quem recebeu o veículo.');
 const modelRefId=clean(input.modelRefId);if(modelRefId&&!catalogIds.includes(modelRefId))throw Error('Selecione uma representação 3D válida.');
 const keys=Number(input.keys);if(!Number.isInteger(keys)||keys<0||keys>10)throw Error('Informe de 0 a 10 chaves recebidas.');
 const fuel=['Não informado','Reserva','1/4','1/2','3/4','Cheio','Não se aplica'].includes(input.fuel)?input.fuel:'Não informado';
 return {clientId:existing?.id||null,name,phone,email,plate,brand,model,year,km,color,enteredAt,complaint,receivedBy,modelRefId:modelRefId||null,keys,fuel,belongings:clean(input.belongings,1000),notes:clean(input.notes,2000),old};
}
export function saveReception(source,input,options={}){
 const db=normalizeReception(structuredClone(source)),now=options.now||new Date().toISOString(),data=validateReception(db,input,{...options,now}),uuid=options.uuid||(()=>crypto.randomUUID()),old=data.old;
 let client=data.clientId?db.clients.find(c=>c.id===data.clientId):null;if(!client){client={id:'CLI-'+uuid(),createdAt:now};db.clients.push(client)}Object.assign(client,{name:data.name,phone:data.phone,email:data.email,updatedAt:now});
 // Update the contact label without rewriting past order intake snapshots.
 for(const v of db.vehicles)if(v.clientId===client.id)v.client=client.name;
 let vehicle=old?db.vehicles.find(v=>v.id===old.vehicleId):null;if(old&&!vehicle)throw Error('Veículo desta OS não encontrado.');
 if(!vehicle){vehicle={id:'V-'+uuid(),status:'Em inspeção',createdAt:now};db.vehicles.push(vehicle)}
 Object.assign(vehicle,{clientId:client.id,client:client.name,plate:data.plate,brand:data.brand,model:data.model,year:data.year,km:data.km,color:data.color,modelRefId:data.modelRefId,enteredAt:data.enteredAt});
 let order=old;if(!order){const sequence=++db.nextWorkOrderNumber,year=localDateTime(data.enteredAt).slice(0,4);order={id:'OS-'+uuid(),sequence,number:`OS-${year}-${String(sequence).padStart(5,'0')}`,createdAt:now,vehicleId:vehicle.id};db.workOrders.push(order)}
 Object.assign(order,{clientId:client.id,enteredAt:data.enteredAt,complaint:data.complaint,receivedBy:data.receivedBy,keys:data.keys,fuel:data.fuel,belongings:data.belongings,notes:data.notes,updatedAt:now,clientSnapshot:{name:client.name,phone:client.phone,email:client.email}});vehicle.workOrderId=order.id;
 db.history.unshift({text:`${old?'Entrada atualizada':'Recepção concluída'}: ${order.number} · ${vehicle.plate}`,date:new Date(now).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})});return {db,order,vehicle,client};
}
