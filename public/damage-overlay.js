import * as THREE from 'three';
import {damageRegions} from './damage-state.js';
// Visual inspection regions, not structural deformation or exact semantic panels.
export function damageOverlay(initial,{imported=false}={}){
 const max=32,centers=Array.from({length:max},()=>new THREE.Vector3()),half=Array.from({length:max},()=>new THREE.Vector3(1,1,1)),strengths=new Float32Array(max),targets=new Float32Array(max),current=new Map(),uniforms={uDamageCenters:{value:centers},uDamageHalf:{value:half},uDamageStrength:{value:strengths},uDamageCount:{value:0},uDamageVisible:{value:1}};let regions=[];
 function set(damages,immediate=false){regions=damageRegions(damages,imported);uniforms.uDamageCount.value=Math.min(regions.length,max);for(let i=0;i<max;i++){const r=regions[i];if(!r){targets[i]=strengths[i]=0;continue}centers[i].set(...r.center);half[i].set(...r.half);targets[i]=r.strength;strengths[i]=immediate?r.strength:(current.get(r.key)??r.strength)} }
 set(initial,true);
 return{attach(material){const before=material.onBeforeCompile;material.onBeforeCompile=(shader,renderer)=>{before?.call(material,shader,renderer);Object.assign(shader.uniforms,uniforms);shader.vertexShader='varying vec3 vDamageWorld;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
vec4 damageWorldPosition=vec4(transformed,1.0);
#ifdef USE_INSTANCING
 damageWorldPosition=instanceMatrix*damageWorldPosition;
#endif
vDamageWorld=(modelMatrix*damageWorldPosition).xyz;`);shader.fragmentShader=`varying vec3 vDamageWorld;
uniform vec3 uDamageCenters[32];
uniform vec3 uDamageHalf[32];
uniform float uDamageStrength[32];
uniform int uDamageCount;
uniform float uDamageVisible;\n`+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float damageMask=0.0;
for(int di=0;di<32;di++){
 if(di>=uDamageCount)break;
 vec3 distanceToRegion=abs(vDamageWorld-uDamageCenters[di])-uDamageHalf[di];
 float outside=max(distanceToRegion.x,max(distanceToRegion.y,distanceToRegion.z));
 float regionMask=1.0-smoothstep(-0.025,0.025,outside);
 damageMask=max(damageMask,regionMask*uDamageStrength[di]);
}
float baseLuminance=dot(diffuseColor.rgb,vec3(0.2126,0.7152,0.0722));
vec3 damageTint=baseLuminance>0.25?vec3(0.018,0.026,0.041):vec3(0.88,0.92,0.98);
diffuseColor.rgb=mix(diffuseColor.rgb,damageTint,damageMask*0.88*uDamageVisible);`)};material.customProgramCacheKey=()=> 'bronks-damage-regions-v1';material.needsUpdate=true},set,visible(v){uniforms.uDamageVisible.value=v?1:0},update(delta){const k=1-Math.exp(-Math.min(delta,.1)*7);for(let i=0;i<regions.length&&i<max;i++){strengths[i]+=(targets[i]-strengths[i])*k;if(Math.abs(targets[i]-strengths[i])<.0005)strengths[i]=targets[i];current.set(regions[i].key,strengths[i])}}};
}
