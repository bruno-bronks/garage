"""Remove unused UV attributes on untextured materials and compact a static GLB."""
from pathlib import Path
import json,struct,sys

def compact(path):
 path=Path(path);raw=path.read_bytes();n=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+n]);binary=raw[28+n:]
 if doc.get('animations') or doc.get('skins') or len(doc.get('buffers',[]))!=1:raise ValueError('Only static single-buffer assets are supported')
 removed=0
 for mesh in doc['meshes']:
  for primitive in mesh['primitives']:
   material=doc.get('materials',[])[primitive['material']] if 'material' in primitive else {}
   if 'Texture' not in json.dumps(material):
    for key in list(primitive['attributes']):
     if key.startswith('TEXCOORD_'):
      del primitive['attributes'][key];removed+=1
 used=set()
 for mesh in doc['meshes']:
  for p in mesh['primitives']:
   used.update(p['attributes'].values())
   if 'indices'in p:used.add(p['indices'])
   for t in p.get('targets',[]):used.update(t.values())
 amap={old:new for new,old in enumerate(sorted(used))}
 for mesh in doc['meshes']:
  for p in mesh['primitives']:
   p['attributes']={k:amap[v] for k,v in p['attributes'].items()}
   if 'indices'in p:p['indices']=amap[p['indices']]
   for t in p.get('targets',[]):
    for k,v in list(t.items()):t[k]=amap[v]
 accessors=[doc['accessors'][i] for i in sorted(used)];views=set()
 for a in accessors:
  if 'bufferView'in a:views.add(a['bufferView'])
  for item in a.get('sparse',{}).values():
   if isinstance(item,dict) and 'bufferView'in item:views.add(item['bufferView'])
 for image in doc.get('images',[]):
  if 'bufferView'in image:views.add(image['bufferView'])
 vmap={old:new for new,old in enumerate(sorted(views))};packed=bytearray();newviews=[]
 for index in sorted(views):
  v=dict(doc['bufferViews'][index]);start=v.get('byteOffset',0);payload=binary[start:start+v['byteLength']];packed.extend(b'\0'*((-len(packed))%4));v['byteOffset']=len(packed);packed.extend(payload);newviews.append(v)
 for a in accessors:
  if 'bufferView'in a:a['bufferView']=vmap[a['bufferView']]
  for item in a.get('sparse',{}).values():
   if isinstance(item,dict) and 'bufferView'in item:item['bufferView']=vmap[item['bufferView']]
 for image in doc.get('images',[]):
  if 'bufferView'in image:image['bufferView']=vmap[image['bufferView']]
 doc['accessors']=accessors;doc['bufferViews']=newviews;doc['buffers'][0]['byteLength']=len(packed);js=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode();js+=b' '*((-len(js))%4);packed.extend(b'\0'*((-len(packed))%4));out=struct.pack('<III',0x46546c67,2,28+len(js)+len(packed))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(packed),0x004e4942)+packed
 path.write_bytes(out);print({'file':path.name,'before':len(raw),'after':len(out),'unused_uv_attributes_removed':removed})
if __name__=='__main__':compact(sys.argv[1])
