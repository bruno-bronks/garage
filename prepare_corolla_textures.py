"""Create a web texture derivative without changing the original GLB geometry."""
from pathlib import Path
from PIL import Image
from io import BytesIO
import json,struct,sys

def prepare(source,target):
 raw=Path(source).read_bytes();n=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+n]);binary=raw[28+n:];roles={}
 def visit(value,path=''):
  if isinstance(value,dict):
   if 'index' in value and path.lower().endswith('texture'):roles.setdefault(doc['textures'][value['index']]['source'],set()).add(path)
   for key,item in value.items():visit(item,path+'.'+key)
  elif isinstance(value,list):
   for item in value:visit(item,path)
 visit(doc.get('materials',[]));replacements={};report=[]
 for i,record in enumerate(doc.get('images',[])):
  view=doc['bufferViews'][record['bufferView']];image=Image.open(BytesIO(binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]))
  original=image.size;linear=any('normalTexture' in role or 'metallicRoughnessTexture' in role or 'occlusionTexture' in role for role in roles.get(i,[]))
  alpha=image.convert('RGBA').getchannel('A').getextrema()[0]<255
  image=image.convert('RGBA' if alpha else 'RGB');image.thumbnail((1024,1024) if linear else (2048,2048),Image.Resampling.LANCZOS);output=BytesIO()
  if linear or alpha:image.save(output,format='PNG',optimize=True);record['mimeType']='image/png'
  else:image.save(output,format='JPEG',quality=95,subsampling=0,optimize=True);record['mimeType']='image/jpeg'
  replacements[record['bufferView']]=output.getvalue();report.append({'image':i,'from':original,'to':image.size,'format':record['mimeType'],'roles':sorted(roles.get(i,[]))})
 packed=bytearray()
 for i,view in enumerate(doc['bufferViews']):
  start=view.get('byteOffset',0);payload=replacements.get(i,binary[start:start+view['byteLength']]);packed.extend(b'\0'*((-len(packed))%4));view['byteOffset']=len(packed);view['byteLength']=len(payload);packed.extend(payload)
 doc['buffers'][0]['byteLength']=len(packed);js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*((-len(js))%4);packed.extend(b'\0'*((-len(packed))%4));out=struct.pack('<III',0x46546c67,2,28+len(js)+len(packed))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(packed),0x004e4942)+packed
 target=Path(target);target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(out);print(json.dumps({'before':len(raw),'after':len(out),'textures':report}))
if __name__=='__main__':prepare(sys.argv[1],sys.argv[2])
