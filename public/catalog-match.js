import {catalogModelIds,vehicleModels} from './vehicle-models.js';
// Family aliases are explicit. A matching family is an approximate representation,
// never evidence of the photograph's exact year or trim.
const families=[
 ['V-001',['byd'],['seal']],['V-006',['volkswagen','vw'],['polo']],
 ['V-007',['volkswagen','vw'],['jetta']],['V-008',['land rover','range rover'],['evoque']],
 ['V-009',['volkswagen','vw'],['saveiro']],['V-010',['bmw'],['x5']],
 ['V-011',['nissan'],['versa']],['V-012',['peugeot'],['206']],
 ['V-013',['hyundai'],['accent']],['V-014',['chevrolet','chevy'],['onix']],
 ['V-015',['honda'],['fit']],['V-016',['chevrolet','chevy'],['cobalt']],['V-017',['toyota'],['corolla']]
];
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const contains=(text,alias)=>(' '+normalize(text)+' ').includes(' '+normalize(alias)+' ');
export function findCatalogRepresentation(identity){
 if(!identity?.vehicleVisible)return null;
 const matches=families.filter(([id,makes,models])=>catalogModelIds.includes(id)&&makes.some(a=>contains(identity.make,a))&&models.some(a=>contains(identity.model,a)));
 if(matches.length!==1)return null;
 const id=matches[0][0];return {id,label:vehicleModels[id].label,preview:vehicleModels[id].preview,approximate:true};
}
