import {odometerKilometers} from '../public/vision-policy.js';
const object=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const bbox=object({x:{type:'number'},y:{type:'number'},width:{type:'number'},height:{type:'number'}});
export const contextSchema=object({sceneType:{type:'string',enum:['exterior','dashboard','interior','other','uncertain']},vehicleBounds:{anyOf:[bbox,{type:'null'}]},visibleSide:{type:'string',enum:['left','right','both','unknown']},sideConfidence:{type:'number'},odometer:object({readable:{type:'boolean'},value:{type:['integer','null']},unit:{type:'string',enum:['km','mi','unknown']},displayKind:{type:'string',enum:['total','trip','unknown']},rawText:{type:'string'},confidence:{type:'number'},reason:{type:'string'}})});
export const reviewSchema=object({reviews:{type:'array',items:object({index:{type:'integer'},verdict:{type:'string',enum:['confirmed','rejected','uncertain']},onVehicleSurface:{type:'boolean'},visibleDefect:{type:'boolean'},typeSupported:{type:'boolean'},side:{type:'string',enum:['left','right','unknown','not_applicable']},sideConfidence:{type:'number'},reason:{type:'string'}})}});
const confidence=x=>Number.isFinite(x)&&x>=0&&x<=1;
export function validBox(b){return !!b&&['x','y','width','height'].every(k=>Number.isFinite(b[k])&&b[k]>=0&&b[k]<=1)&&b.width>0&&b.height>0&&b.x+b.width<=1.001&&b.y+b.height<=1.001}
export function validateContext(c){if(!c||!contextSchema.properties.sceneType.enum.includes(c.sceneType)||!contextSchema.properties.visibleSide.enum.includes(c.visibleSide)||!confidence(c.sideConfidence)||(c.vehicleBounds!==null&&!validBox(c.vehicleBounds)))throw Error('Contexto visual inválido.');const o=c.odometer;if(!o||typeof o.readable!=='boolean'||!(o.value===null||Number.isInteger(o.value))||!['km','mi','unknown'].includes(o.unit)||!['total','trip','unknown'].includes(o.displayKind)||!confidence(o.confidence)||typeof o.rawText!=='string'||typeof o.reason!=='string')throw Error('Leitura do painel inválida.');const odometer={...o,rawText:o.rawText.slice(0,120),reason:o.reason.slice(0,500)};return {...c,odometer:{...odometer,kilometers:odometerKilometers(odometer)}};}
export function validateReviews(value,count){if(!value||!Array.isArray(value.reviews)||value.reviews.length!==count)throw Error('Revisão incompleta.');const ids=new Set();for(const r of value.reviews){if(!Number.isInteger(r.index)||r.index<0||r.index>=count||ids.has(r.index)||!['confirmed','rejected','uncertain'].includes(r.verdict)||typeof r.onVehicleSurface!=='boolean'||typeof r.visibleDefect!=='boolean'||typeof r.typeSupported!=='boolean'||!['left','right','unknown','not_applicable'].includes(r.side)||!confidence(r.sideConfidence)||typeof r.reason!=='string')throw Error('Revisão inválida.');ids.add(r.index);}return value.reviews.map(r=>({...r,reason:r.reason.slice(0,500)}));}
const sideOf=piece=>piece.endsWith('_esquerda')||piece.endsWith('_esquerdo')?'left':piece.endsWith('_direita')||piece.endsWith('_direito')?'right':null;
function coverage(b,vehicle){const x=Math.max(0,Math.min(b.x+b.width,vehicle.x+vehicle.width)-Math.max(b.x,vehicle.x)),y=Math.max(0,Math.min(b.y+b.height,vehicle.y+vehicle.height)-Math.max(b.y,vehicle.y));return x*y/(b.width*b.height)}
export function verifyDetections(damages,context,reviews){
 const accepted=[],discarded=[];
 for(const [index,d]of damages.entries()){
  const r=reviews.find(r=>r.index===index),reject=reason=>discarded.push({index,bbox:d.bbox,reason});
  if(context.sceneType!=='exterior'){reject('Foto de painel, interior ou contexto incerto: não comprova avaria externa.');continue}
  if(!context.vehicleBounds||coverage(d.bbox,context.vehicleBounds)<.9){reject('Região fora dos limites visíveis do veículo.');continue}
  if(!r){reject('Sem verificação visual independente.');continue}
  if(r.verdict==='rejected'||!r.onVehicleSurface||!r.visibleDefect||!r.typeSupported){reject(r.reason||'Não há evidência de dano na superfície do carro.');continue}
  const side=sideOf(d.piece),sideUncertain=side&&(r.side!==side||r.sideConfidence<.9||(context.sideConfidence>=.9&&['left','right'].includes(context.visibleSide)&&context.visibleSide!==side));
  accepted.push({...d,piece:sideUncertain?'nao_identificado':d.piece,verification:{status:sideUncertain?'uncertain':r.verdict,reason:sideUncertain?'Lado não confirmado. Selecione a peça na posição de quem está sentado no carro olhando para a frente.':r.reason,side:r.side,sideConfidence:r.sideConfidence},requiresReview:true});
 }
 return {damages:accepted,discarded};
}
