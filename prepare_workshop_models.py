import bpy,json,sys,math
from mathutils import Vector,Matrix
from pathlib import Path
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
source=Path(sys.argv[sys.argv.index('--')+1])
assets=root/'public/assets'
models=[('2013_hyundai_accent','accent-2013'),('chevrolet_onix','chevrolet-onix'),('2009_honda_fit_sport','fit-sport-2009'),('chevrolet_cobalt_ltz_2014','cobalt-ltz-2014')]
reports={}
for filename,key in models:
 bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
 # Clear orphaned materials/images between imports to keep names and memory stable.
 for collection in [bpy.data.meshes,bpy.data.materials,bpy.data.images]:
  for item in list(collection):
   if item.users==0:collection.remove(item)
 bpy.ops.import_scene.gltf(filepath=str(source/(filename+'.glb')))
 meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
 if key in ['chevrolet-onix','cobalt-ltz-2014']:
  rotation=Matrix.Rotation(math.pi,4,'Z')
  for o in meshes:o.matrix_world=rotation@o.matrix_world
 pts=[o.matrix_world@Vector(v) for o in meshes for v in o.bound_box]
 lo=Vector([min(v[i] for v in pts) for i in range(3)]);hi=Vector([max(v[i] for v in pts) for i in range(3)]);factor=4.8/max(hi-lo);offset=Vector((-(hi.x+lo.x)/2,-(hi.y+lo.y)/2,-lo.z))
 for o in meshes:
  o.data=o.data.copy()
  world=o.matrix_world.copy();o.parent=None;o.matrix_world=Matrix.Identity(4)
  for v in o.data.vertices:v.co=(world@v.co+offset)*factor
  o.data.update();o.select_set(True)
 for o in list(bpy.context.scene.objects):
  if o.type!='MESH':bpy.data.objects.remove(o,do_unlink=True)
 bpy.ops.export_scene.gltf(filepath=str(assets/(key+'.glb')),export_format='GLB',use_selection=True)
 from compact_glb import compact
 compact(assets/(key+'.glb'))
 if (assets/(key+'.glb')).stat().st_size>=25*1024*1024:raise ValueError(key+' exceeds hosting asset limit')
 dimensions=(hi-lo)*factor
 reports[key]={'width':round(dimensions.x,4),'height':round(dimensions.z,4),'length':round(dimensions.y,4),'meshes':len(meshes),'source':filename+'.glb'}
 bpy.ops.mesh.primitive_cylinder_add(vertices=100,radius=3.7,depth=.08,location=(0,0,-.09))
 m=bpy.data.materials.new('StudioPlatform');m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.018,.027,.042,1);bs.inputs['Metallic'].default_value=.3;bs.inputs['Roughness'].default_value=.43;bpy.context.object.data.materials.append(m)
 bpy.ops.mesh.primitive_torus_add(major_radius=3.65,minor_radius=.009,major_segments=100,minor_segments=6,location=(0,0,-.042));m=bpy.data.materials.new('StudioRing');m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.2,.38,.6,1);bs.inputs['Emission Color'].default_value=(.15,.29,.48,1);bs.inputs['Emission Strength'].default_value=1;bpy.context.object.data.materials.append(m)
 def area(loc,power,size,color):
  bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.data.energy=power;o.data.shape='RECTANGLE';o.data.size=size;o.data.size_y=size*.5;o.data.color=color;o.rotation_euler=(Vector((0,0,.6))-o.location).to_track_quat('-Z','Y').to_euler()
 area((3,-4,7),1000,5,(.82,.9,1));area((-4,-1,4),850,5,(.5,.66,1));area((1,4,5),1350,5,(1,.81,.65));area((0,0,7),650,4,(1,1,1))
 bpy.ops.object.camera_add(location=(7.2,-8.5,4.5));cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,.6))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=45;bpy.context.scene.camera=cam
 sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=24;sc.cycles.use_denoising=False;sc.world.color=(.15,.18,.23);sc.render.resolution_x=800;sc.render.resolution_y=560;sc.render.resolution_percentage=100;sc.render.film_transparent=True;sc.render.image_settings.file_format='PNG';sc.render.filepath=str(assets/(key+'-preview.png'));bpy.ops.render.render(write_still=True)
 print('PREPARED '+key,flush=True)
(assets/'workshop-model-dimensions.json').write_text(json.dumps(reports,indent=2)+'\n')

