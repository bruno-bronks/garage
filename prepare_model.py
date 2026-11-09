import json,struct,numpy as np
from pathlib import Path
src=Path('dist/assets/byd-original.glb')
with src.open('rb') as f:
 f.read(12);n,t=struct.unpack('<II',f.read(8));d=json.loads(f.read(n));n,t=struct.unpack('<II',f.read(8));b=f.read(n)
def arr(i):
 a=d['accessors'][i];v=d['bufferViews'][a['bufferView']];dt={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']];sz={'VEC3':3,'VEC4':4,'SCALAR':1}[a['type']];return np.frombuffer(b,dtype=dt,count=a['count']*sz,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,sz)
p=d['meshes'][0]['primitives'][0];pos=arr(p['attributes']['POSITION']).copy();cols=arr(p['attributes']['COLOR_0']);idx=arr(p['indices']).reshape(-1,3)
pos=pos[:,[0,2,1]];pos[:,2]*=-1
lo=pos.min(0);hi=pos.max(0);pos-=(lo+hi)/2;pos*=4.8/(hi-lo)[2];pos[:,1]-=pos[:,1].min()
colors=np.array([[188,188,188,255],[0,0,0,255],[75,88,130,255],[255,255,255,255],[136,0,21,255]],dtype=np.uint8)
labels=np.argmin(np.sum((cols.astype(float)[:,None,:]-colors[None,:,:])**2,axis=2),axis=1)
tlabels=labels[idx];labs=np.array([np.bincount(row,minlength=5).argmax() for row in tlabels])
buf=bytearray();views=[];access=[]
def add(a,ctype,typ,limits=False):
 while len(buf)%4:buf.append(0)
 off=len(buf);raw=a.tobytes();buf.extend(raw);views.append({'buffer':0,'byteOffset':off,'byteLength':len(raw)})
 ac={'bufferView':len(views)-1,'componentType':ctype,'count':len(a),'type':typ}
 if limits:ac.update(min=a.min(0).tolist(),max=a.max(0).tolist())
 access.append(ac);return len(access)-1
pa=add(pos.astype('<f4'),5126,'VEC3',True)
face_normals=np.cross(pos[idx[:,1]]-pos[idx[:,0]],pos[idx[:,2]]-pos[idx[:,0]])
normals=np.zeros_like(pos)
for corner in range(3):np.add.at(normals,idx[:,corner],face_normals)
normals/=np.maximum(np.linalg.norm(normals,axis=1,keepdims=True),1e-12)
na=add(normals.astype('<f4'),5126,'VEC3')
# Original vertex palette: gray = trim/interior; blue = body paint.
# Source GLB contains inconsistent winding. Keep geometry intact and render both sides.
mats=[
 {'name':'Acabamento claro e interior','pbrMetallicRoughness':{'baseColorFactor':[.48,.52,.58,1],'metallicFactor':.35,'roughnessFactor':.38}},
 {'name':'Borracha e superficies escuras','pbrMetallicRoughness':{'baseColorFactor':[.012,.016,.022,1],'metallicFactor':.03,'roughnessFactor':.58}},
 {'name':'Pintura azul da carroceria','pbrMetallicRoughness':{'baseColorFactor':[.24,.43,.65,1],'metallicFactor':.7,'roughnessFactor':.28},'extensions':{'KHR_materials_clearcoat':{'clearcoatFactor':1,'clearcoatRoughnessFactor':.15}}},
 {'name':'Elementos claros','pbrMetallicRoughness':{'baseColorFactor':[.82,.85,.9,1],'metallicFactor':.25,'roughnessFactor':.3}},
 {'name':'Elementos vermelhos','pbrMetallicRoughness':{'baseColorFactor':[.36,.004,.012,1],'metallicFactor':.1,'roughnessFactor':.3},'emissiveFactor':[.08,.001,.003]},
 {'name':'Teto e superficies escuras superiores — opacas','pbrMetallicRoughness':{'baseColorFactor':[.008,.015,.024,1],'metallicFactor':.08,'roughnessFactor':.22},'extensions':{'KHR_materials_clearcoat':{'clearcoatFactor':.7,'clearcoatRoughnessFactor':.14}}}
]
for material in mats:material.update(doubleSided=True,alphaMode='OPAQUE')
# Separate upper dark surfaces from tires by height only; no invented semantic segmentation.
centers=pos[idx].mean(axis=1)
labs[(labs==1)&(centers[:,1]>.95)]=5
prims=[]
for i in range(len(mats)):
 ids=idx[labs==i].reshape(-1,1).astype('<u4')
 if len(ids):prims.append({'attributes':{'POSITION':pa,'NORMAL':na},'indices':add(ids,5125,'SCALAR'),'material':i})
out={'asset':{'version':'2.0','generator':'Bronks demo material preparation; source Nazh Design'},'extensionsUsed':['KHR_materials_clearcoat'],'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':'BYD Seal — regioes por cor, pecas nao segmentadas','mesh':0}],'meshes':[{'primitives':prims}],'materials':mats,'buffers':[{'byteLength':len(buf)}],'bufferViews':views,'accessors':access}
j=json.dumps(out,separators=(',',':')).encode();j+=b' '*((-len(j))%4);buf+=b'\0'*((-len(buf))%4)
body=struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(buf),0x004e4942)+buf
Path('dist/assets/byd-studio.glb').write_bytes(struct.pack('<4sII',b'glTF',2,len(body)+12)+body)
print('Prepared model',len(body)+12,'bytes;',len(idx),'triangles; material counts',np.bincount(labs).tolist())
