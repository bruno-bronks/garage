import {criarAdaptadorCore} from './core-adapter.mjs';
import {fonteDoPainel,SITUACOES_SEM_DADOS} from './patio-servidor.mjs';
import {normalizeReception} from './reception-state.js';
import {ensureVehicleModels} from './vehicle-models.js';
import {renderFleet} from './fleet-page.js';
import {demoData} from './demo-data.js';
import {normalizeServiceTime} from './service-time.js';
import {executeJobAction,vehicleTimingHTML} from './service-execution.js';
import {normalizeDamages} from './damage-state.js';
// ADR-019: com sessão no servidor, o painel mostra os carros do servidor; sem sessão, segue no navegador.
// Falha na carga mostra o erro e lista vazia, nunca os carros de demonstração no lugar dos reais.
const fonte=await fonteDoPainel(criarAdaptadorCore());
let fallback=normalizeServiceTime(normalizeDamages(ensureVehicleModels(structuredClone(demoData))));if(!fonte.servidor){try{if(!localStorage.getItem('bronks-garage-v1'))localStorage.setItem('bronks-garage-v1',JSON.stringify(fallback))}catch{}}
{const selo=document.querySelector('#selo-origem'),rodape=document.querySelector('#rodape-origem'),r=fonte.rotulo;selo.lastChild.textContent=' '+(fonte.servidor?'PAINEL · '+r.texto:r.texto);selo.title=r.titulo;if(r.acao){selo.classList.add('alerta');selo.setAttribute('role','link');selo.tabIndex=0;selo.onclick=()=>{location.href=r.acao.href}}if(fonte.servidor){rodape.textContent='Dados do servidor · Neste painel, só o primeiro nome do cliente';setInterval(()=>fonte.recarregar(),60000)}}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const getDataLocal=()=>{try{const db=JSON.parse(localStorage.getItem('bronks-garage-v1'));return Array.isArray(db?.vehicles)?normalizeReception(normalizeServiceTime(ensureVehicleModels(db))):fallback}catch{return fallback}};
const getData=fonte.servidor?()=>({vehicles:fonte.veiculos(),workOrders:[],damages:[],settings:{}}):getDataLocal;
renderFleet({host:document.querySelector('#fleet-root'),getData,standalone:true,origem:()=>!fonte.servidor?'dados deste navegador':fonte.erro?'falha ao carregar do servidor: '+fonte.erro:'dados do servidor',semDados:fonte.servidor?SITUACOES_SEM_DADOS:[],onJobAction:(jobId,action,refresh)=>{const db=getData();executeJobAction({db,jobId,action,commit:message=>{db.history=db.history||[];db.history.unshift({text:message,date:new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})});localStorage.setItem('bronks-garage-v1',JSON.stringify(db))},modal:(title,html)=>{document.querySelector('#fleet-dialog-title').textContent=title;document.querySelector('#fleet-dialog-body').innerHTML=html;document.querySelector('#fleet-dialog').showModal()},closeModal:()=>document.querySelector('#fleet-dialog').close(),notify:message=>{document.querySelector('#fleet-job-notice').textContent=message},onUpdated:refresh})},openInspection:v=>{location.href='./index.html?vehicle='+encodeURIComponent(v.id)+'#inspection'},openDetails:v=>{document.querySelector('#fleet-dialog-title').textContent=v.model;document.querySelector('#fleet-dialog-body').innerHTML=`<div class="stack"><p>${esc(v.client)} · ${esc(v.plate)} · ${v.year}</p><span class="badge blue">${esc(v.status)}</span>${vehicleTimingHTML(getData(),v.id)}<a class="btn orange wide" href="./index.html?vehicle=${encodeURIComponent(v.id)}#execution">Abrir execução deste veículo ↗</a><p>Representação 3D genérica da categoria.</p></div>`;document.querySelector('#fleet-dialog').showModal()}});
document.querySelector('#fleet-dialog-close').onclick=()=>document.querySelector('#fleet-dialog').close();
