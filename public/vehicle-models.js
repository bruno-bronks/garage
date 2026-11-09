export const POLO_ID='V-006';
const providedDetails='Modelo fornecido · Materiais e texturas incorporados';
export const vehicleModels={
 'V-001':{id:'demo',url:'./assets/byd-studio.glb?v=3',preview:'./assets/byd-fallback.png?v=3',label:'BYD Seal · 2024',details:'Azul metálico · 18.200 km · Elétrico'},
 'V-006':{id:'polo-2011',url:'./assets/polo-gti-2011.glb?v=1',preview:'./assets/polo-fallback.png?v=1',label:'Volkswagen Polo GTI · 2011',details:providedDetails,rearDoors:false},
 'V-007':{id:'jetta-2024',url:'./assets/jetta-2024.glb?v=1',preview:'./assets/jetta-2024-preview.png',label:'Volkswagen Jetta · 2024',model:'Volkswagen Jetta',year:2024,details:providedDetails},
 'V-008':{id:'evoque-2011',url:'./assets/evoque-2011.glb?v=1',preview:'./assets/evoque-2011-preview.png',label:'Range Rover Evoque · 2011',model:'Land Rover Range Rover Evoque',year:2011,details:providedDetails},
 'V-009':{id:'saveiro-2022',url:'./assets/saveiro-2022.glb?v=1',preview:'./assets/saveiro-2022-preview.png',label:'Volkswagen Saveiro 1.6 Robust · 2022',model:'Volkswagen Saveiro 1.6 Robust',year:2022,details:providedDetails,rearDoors:false},
 'V-010':{id:'bmw-x5-2019',url:'./assets/bmw-x5-2019.glb?v=1',preview:'./assets/bmw-x5-2019-preview.png',label:'BMW X5 xDrive30d · 2019',model:'BMW X5 xDrive30d',year:2019,details:providedDetails},
 'V-011':{id:'versa-2015',url:'./assets/versa-2015.glb?v=1',preview:'./assets/versa-2015-preview.png',label:'Nissan Versa Sedan 1.6 · 2015',model:'Nissan Versa Sedan 1.6',year:2015,details:providedDetails},
 'V-012':{id:'peugeot-206-2000',url:'./assets/peugeot-206-2000.glb?v=1',preview:'./assets/peugeot-206-2000-preview.png',label:'Peugeot 206 · 2000',model:'Peugeot 206',year:2000,details:providedDetails,rearDoors:false},
 'V-013':{id:'accent-2013',url:'./assets/accent-2013.glb',preview:'./assets/accent-2013-preview.png',label:'Hyundai Accent · 2013',model:'Hyundai Accent',year:2013,details:providedDetails},
 'V-014':{id:'chevrolet-onix',url:'./assets/chevrolet-onix.glb',preview:'./assets/chevrolet-onix-preview.png',label:'Chevrolet Onix · Ano não informado',model:'Chevrolet Onix',year:null,details:providedDetails},
 'V-015':{id:'fit-sport-2009',url:'./assets/fit-sport-2009.glb',preview:'./assets/fit-sport-2009-preview.png',label:'Honda Fit Sport · 2009',model:'Honda Fit Sport',year:2009,details:providedDetails},
 'V-016':{id:'cobalt-ltz-2014',url:'./assets/cobalt-ltz-2014.glb',preview:'./assets/cobalt-ltz-2014-preview.png',label:'Chevrolet Cobalt LTZ · 2014',model:'Chevrolet Cobalt LTZ',year:2014,details:providedDetails},
 'V-017':{id:'corolla-e180-2014',url:'./assets/corolla-e180-2014.glb',preview:'./assets/corolla-e180-2014-preview.png',label:'Toyota Corolla E180 EU · 2014',model:'Toyota Corolla E180 EU',year:2014,details:'Modelo fornecido · Interior incluído · Versão europeia'}
};
export const catalogModelIds=Object.keys(vehicleModels);
export function ensureVehicleModels(db){
 if(!db.vehicles.some(v=>v.id===POLO_ID))db.vehicles.push({id:POLO_ID,model:'Volkswagen Polo GTI',plate:'DEM0F06',client:'Cliente de demonstração',year:2011,km:0,status:'Em inspeção'});
 for(const [id,spec] of catalogModelIds.map(id=>[id,vehicleModels[id]])){if(!spec.model||db.vehicles.some(v=>v.id===id))continue;db.vehicles.push({id,model:spec.model,year:spec.year??'Ano não informado',plate:{'V-007':'DEM0G07','V-008':'DEM0H08','V-009':'DEM0I09','V-010':'DEM0J10','V-011':'DEM0K11','V-012':'DEM0L12','V-013':'DEM0M13','V-014':'DEM0N14','V-015':'DEM0O15','V-016':'DEM0P16','V-017':'DEM0Q17'}[id],client:'Cliente de demonstração',km:0,status:'Em inspeção'})}
 for(const d of db.damages||[])if(!d.vehicleId)d.vehicleId=db.vehicles[0]?.id||'V-001';
 db.quotes=db.quotes||{};
 // A received car can reuse a catalog asset without reusing its demo records.
 for(const id of Object.keys(vehicleModels))if(!catalogModelIds.includes(id)){delete vehicleModels[id];delete modelPositions[id]}
 for(const v of db.vehicles){if(!catalogModelIds.includes(v.id)&&catalogModelIds.includes(v.modelRefId)){const spec=vehicleModels[v.modelRefId];vehicleModels[v.id]={...spec,catalogRefId:v.modelRefId,label:v.model+' · '+v.year,details:[v.color,Number(v.km||0).toLocaleString('pt-BR')+' km','Representação: '+spec.label].filter(Boolean).join(' · ')};if(modelPositions[v.modelRefId])modelPositions[v.id]=modelPositions[v.modelRefId];}}
 return db;
}
export const damagesFor=(db,id)=> (db.damages||[]).filter(d=>(d.vehicleId||db.vehicles[0]?.id)===id);
export const modelKey=id=>id==='V-001'?'main-model':'model-'+id;

// Approximate exterior anchors in the studio coordinate system: front is +Z.
export const modelPositions={
 'V-006':{teto:[0,1.91,-.15],capo:[0,1.05,1.65],porta_dianteira_esquerda:[1.02,1,.2],porta_dianteira_direita:[-1.02,1,.2],para_choque_dianteiro:[.55,.48,2.35],para_choque_traseiro:[.5,.5,-2.35],retrovisor_direito:[-1.04,1.2,.65],retrovisor_esquerdo:[1.04,1.2,.65]},
 'V-007':anchors(1.49,2.09),
 'V-008':anchors(1.75,2.33),
 'V-009':{...anchors(1.797,2.026),teto:[0,1.70,.65],capo:[0,1.06,1.65],porta_dianteira_esquerda:[.92,1,.45],porta_dianteira_direita:[-.92,1,.45]},
 'V-010':anchors(1.735,2.186),
 'V-011':{...anchors(1.65,2.1175),teto:[0,1.61,-.15]},
 'V-012':{...anchors(1.80,2.306),teto:[0,1.73,-.15]},
 'V-013':anchors(1.737,2.1942),
 'V-014':anchors(1.8198,2.1979),
 'V-015':anchors(1.9571,2.3744),
 'V-016':anchors(1.6496,2.0655),
 'V-017':anchors(1.5267,2.2508)
};
function anchors(height,width){const side=width*.44,mid=height*.51;return {teto:[0,height*.96,-.15],capo:[0,height*.60,1.6],porta_dianteira_esquerda:[side,mid,.35],porta_dianteira_direita:[-side,mid,.35],porta_traseira_esquerda:[side,mid,-.85],porta_traseira_direita:[-side,mid,-.85],para_choque_dianteiro:[.5,height*.27,2.3],para_choque_traseiro:[.5,height*.28,-2.3],retrovisor_direito:[-width*.48,height*.65,.6],retrovisor_esquerdo:[width*.48,height*.65,.6]}}
export function supportsPiece(vehicleId,piece){return vehicleModels[vehicleId]?.rearDoors!==false||!piece.startsWith('porta_traseira')}
export function approximateRegions(vehicleId){if(!modelPositions[vehicleId]||vehicleId==='V-006')return null;return Object.fromEntries(Object.entries(modelPositions[vehicleId]).filter(([key])=>supportsPiece(vehicleId,key)).map(([key,center])=>[key,[center,key==='teto'?[.82,.15,.75]:key==='capo'?[.88,.24,.6]:key.startsWith('retrovisor')?[.18,.15,.2]:key.startsWith('porta')?[.23,.46,.55]:[1,.38,.26]]]))}
