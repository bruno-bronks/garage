import {analyzeAgents} from './vision-agents.mjs';
export const pieces = ['teto','porta_dianteira_esquerda','porta_dianteira_direita','porta_traseira_esquerda','porta_traseira_direita','para_choque_dianteiro','para_choque_traseiro','capo','retrovisor_direito','retrovisor_esquerdo','nao_identificado'];
export const types = ['Amassado','Risco','Trinca','Quebra','Corrosão','Pintura danificada'];
const bbox={type:'object',additionalProperties:false,properties:{x:{type:'number'},y:{type:'number'},width:{type:'number'},height:{type:'number'}},required:['x','y','width','height']};
export const schema={type:'object',additionalProperties:false,properties:{vehicleVisible:{type:'boolean'},summary:{type:'string'},warnings:{type:'array',items:{type:'string'}},damages:{type:'array',items:{type:'object',additionalProperties:false,properties:{piece:{type:'string',enum:pieces},type:{type:'string',enum:types},severity:{type:'string',enum:['Leve','Moderada','Grave']},confidence:{type:'number'},description:{type:'string'},bbox},required:['piece','type','severity','confidence','description','bbox']}}},required:['vehicleVisible','summary','warnings','damages']};
export function validateResult(v){
 if(!v||typeof v.vehicleVisible!=='boolean'||typeof v.summary!=='string'||!Array.isArray(v.warnings)||!v.warnings.every(x=>typeof x==='string')||!Array.isArray(v.damages)||v.damages.length>20)throw Error('Resposta de análise inválida.');
 const damages=v.damages.map(d=>{
 if(!pieces.includes(d.piece)||!types.includes(d.type)||!['Leve','Moderada','Grave'].includes(d.severity)||!Number.isFinite(d.confidence)||d.confidence<0||d.confidence>1||typeof d.description!=='string')throw Error('Avaria inválida.');
 const b=d.bbox;if(!b||!['x','y','width','height'].every(k=>Number.isFinite(b[k])&&b[k]>=0&&b[k]<=1)||b.width<=0||b.height<=0||b.x+b.width>1.001||b.y+b.height>1.001)throw Error('Região da fotografia inválida.');
 return {...d,description:d.description.slice(0,600)};
 });
 if(!v.vehicleVisible&&damages.length)throw Error('Resposta inconsistente.');
 return {vehicleVisible:v.vehicleVisible,summary:v.summary.slice(0,1000),warnings:v.warnings.slice(0,6).map(s=>s.slice(0,300)),damages};
}
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function visionRequest(request,env,fetcher=fetch){
 const path=new URL(request.url).pathname;
 if(path==='/api/vision/status')return json({configured:!!env.OPENAI_API_KEY,provider:'OpenAI',model:env.VISION_MODEL||'gpt-4.1-mini'});
 if(request.method!=='POST')return json({error:'Método não permitido.'},405);
 const origin=request.headers.get('Origin');if(!origin||origin!==new URL(request.url).origin)return json({error:'Origem não permitida.'},403);
 if(!env.OPENAI_API_KEY)return json({error:'Análise por IA ainda não ativada. Configure a conexão de visão no servidor. Suas fotos continuam salvas localmente.'},503);
 if(!request.headers.get('Content-Type')?.includes('application/json'))return json({error:'Formato inválido.'},415);
 let data;
 try{if(Number(request.headers.get('Content-Length'))>6000000)return json({error:'Imagem muito grande.'},413);const reader=request.body?.getReader();if(!reader)return json({error:'Envie uma fotografia.'},400);let size=0;const chunks=[];for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>6000000){await reader.cancel();return json({error:'Imagem muito grande.'},413)}chunks.push(value)}const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length}data=JSON.parse(new TextDecoder().decode(bytes));}catch{return json({error:'Requisição inválida.'},400)}
 if(typeof data.image!=='string'||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.image)||data.image.length<100)return json({error:'Envie uma fotografia JPEG, PNG ou WebP.'},400);
 const angle=['front','front-left','left','back-left','back','back-right','right','front-right','dashboard','interior'].includes(data.angle)?data.angle:'desconhecido';
 try{return json(await analyzeAgents({image:data.image,angle,env,fetcher,damageSchema:schema,validateDamage:validateResult}));}
 catch(e){return json({error:e.safe?e.message:e.name==='TimeoutError'?'A análise demorou demais. Tente novamente.':'Não foi possível validar os agentes de análise. Nenhuma avaria foi aplicada.'},502)}
}
