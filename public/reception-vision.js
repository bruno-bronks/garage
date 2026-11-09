import {odometerKilometers,detectionKey} from './vision-policy.js';
import {findCatalogRepresentation} from './catalog-match.js';
import {catalogModelIds,vehicleModels,modelPositions,supportsPiece} from './vehicle-models.js';
import {regionBounds,progressOf} from './damage-state.js';
const norm=s=>String(s||'').trim().toLocaleLowerCase('pt-BR').replace(/\s+/g,' ');
// Suggestions may be uncertain; automatic catalog association keeps its stricter threshold.
const meaningful=s=>typeof s==='string'&&s.trim()&&!/^(indefinid[oa]|desconhecid[oa]|não identificado|nao identificado|unknown|n\/a)$/i.test(s.trim());
export function receptionSuggestions(photos){
 const usable=photos.filter(p=>p.analysis?.vehicleVisible===true),identities=usable.map(p=>p.analysis.identity).filter(i=>i?.vehicleVisible&&i.confidence>=.5&&(meaningful(i.make)||meaningful(i.model)));
 const families=new Set(identities.map(i=>findCatalogRepresentation(i)?.id||norm(i.make)+'|'+norm(i.model))),conflict=families.size>1;
 const fields={},warnings=[];let confidence=null,catalogMatch=null;
 if(conflict)warnings.push('As fotos parecem mostrar modelos diferentes. Remova a foto incorreta antes de salvar.');
 if(!conflict&&identities.length){const i=[...identities].sort((a,b)=>b.confidence-a.confidence)[0];confidence=i.confidence;
  if(meaningful(i.make))fields.brand=i.make.trim();if(meaningful(i.model))fields.model=i.model.trim();
  const years=[...new Set(identities.map(i=>i.yearEstimate).filter(y=>Number.isInteger(y)&&y>=1950&&y<=new Date().getFullYear()+1))];
  if(years.length===1)fields.year=years[0];else warnings.push('O ano não pôde ser definido com segurança. Confira no documento.');
  catalogMatch=findCatalogRepresentation(i);if(catalogMatch){fields.modelRefId=catalogMatch.id;warnings.push('Representação 3D encontrada por marca e família: '+catalogMatch.label+'. Confirme a compatibilidade; o ano e a versão da foto podem ser diferentes.');}
  if(i.confidence<.9)warnings.push('Marca, modelo e representação disponível foram preenchidos como sugestões da IA. Confira os dados antes de salvar.');
 }
 const colors=usable.map(p=>p.analysis.paint).filter(c=>c?.confidence>=.85&&c.name!=='Indefinida'),names=new Set(colors.map(c=>c.name));let paint=null;
 if(names.size===1){paint=colors[0];fields.color=paint.name}else if(names.size>1)warnings.push('As fotos apresentam cores diferentes. Confirme a cor da carroceria.');
 if(!identities.length&&photos.some(p=>p.analysis))warnings.push('Não há identificação suficiente para sugerir marca e modelo. Informe esses campos manualmente.');
 const readings=photos.map(p=>({photoId:p.id,km:odometerKilometers(p.analysis?.odometer)})).filter(r=>r.km!==null),kms=[...new Set(readings.map(r=>r.km))];if(kms.length===1)fields.km=kms[0];else if(kms.length>1)warnings.push('Leituras de hodômetro divergentes entre as fotos. Confira a quilometragem manualmente.');
 return {fields,paint,conflict,warnings,confidence,catalogMatch,mileageSource:kms.length===1?readings[0].photoId:null};
}
export function fillReceptionSuggestions(form,suggestions,autofilled,{force=false}={}){
 const changed=[];
 for(const key of ['brand','model','year','color','modelRefId','km']){
  const el=form.elements.namedItem(key);if(!el)continue;const value=suggestions.fields[key];
  if(value===undefined||value===null){if(Object.hasOwn(autofilled,key)&&String(el.value)===autofilled[key]){el.value='';delete el.dataset.aiSuggestion;delete autofilled[key];}continue}
  if(force||!el.value||(Object.hasOwn(autofilled,key)&&String(el.value)===autofilled[key])){el.value=String(value);autofilled[key]=String(value);el.dataset.aiSuggestion='true';changed.push(key)}
 }
 return changed;
}
// Only modifies the cloned saveReception result before the app commits it.
export function attachReceptionVision(result,photos,{imported=false,now=new Date().toISOString(),uuid=()=>crypto.randomUUID()}={}){
 const {db,vehicle,order}=result,suggestions=receptionSuggestions(photos);if(suggestions.conflict)throw Error(suggestions.warnings[0]);
 const ref=vehicle.modelRefId,spec=catalogModelIds.includes(ref)?vehicleModels[ref]:null;
 const pending=[],confirmed=[];db.nextDamageNumber=Math.max(Number(db.nextDamageNumber)||0,...db.damages.map(d=>Number(d.number)||0));
 for(const photo of photos){if(!photo.analysis)continue;photo.analysisTarget={vehicleId:vehicle.id,label:vehicle.model,autoAllowed:false,hasModel:!!spec};photo.hasImportedModel=imported;
  if(!photo.analysis.vehicleVisible)continue;
  for(const [index,d]of photo.analysis.damages.entries()){if(!d.intakeConfirmed||d.dismissed||d.verification?.status==='rejected')continue;
   const evidence={photoId:photo.id,index,piece:d.piece,type:d.type,severity:d.severity,description:d.description,confidence:d.confidence};
   if(!spec||imported||!Object.hasOwn(regionBounds,d.piece)||!supportsPiece(ref,d.piece)){pending.push(evidence);continue}
   const detectionId=detectionKey(photo.id,index,photo.analysis.analysisId);
   let damage=db.damages.find(x=>x.vehicleId===vehicle.id&&(x.visionDetectionId===detectionId||(x.modelId===spec.id&&x.piece===d.piece&&x.type===d.type&&progressOf(x)<100)));
   if(!damage){damage={id:'AV-'+uuid(),number:++db.nextDamageNumber,vehicleId:vehicle.id,piece:d.piece,type:d.type,severity:d.severity,description:d.description,services:[],point:[...(modelPositions[ref]?.[d.piece]||regionBounds[d.piece][0])],modelId:spec.id,repairProgress:0,repairStatus:'Pendente',source:'vision',sourcePhotoId:photo.id,visionDetectionId:detectionId,verification:d.verification||null,confirmedByUser:true,confidence:d.confidence,photoRegion:d.bbox,mapping:'semantic-part'};db.damages.push(damage)}
   damage.sourcePhotoIds=[...new Set([...(damage.sourcePhotoIds||[damage.sourcePhotoId]),photo.id])];d.appliedId=damage.id;d.appliedNumber=damage.number;confirmed.push(evidence);
  }
 }
 if(photos.length){order.photoIds=[...new Set([...(order.photoIds||[]),...photos.map(p=>p.id)])];order.visionIntake={reviewedAt:now,photoIds:[...new Set([...(order.visionIntake?.photoIds||[]),...photos.filter(p=>p.analysis).map(p=>p.id)])],confirmed:[...(order.visionIntake?.confirmed||[]),...confirmed],pending:[...(order.visionIntake?.pending||[]),...pending]};}
 const paint=suggestions.paint;if(paint&&norm(paint.name)===norm(vehicle.color)&&/^#[0-9a-f]{6}$/i.test(paint.hex||'')){db.settings.vehicleColors??={};db.settings.vehicleColors[vehicle.id]={hex:paint.hex,name:vehicle.color,sourcePhotoId:photos.find(p=>p.analysis?.paint?.name===paint.name)?.id};}
 return {mapped:confirmed.length,pending:pending.length};
}
