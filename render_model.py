import bpy,math
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='/workspace/sites/bronks-garage-3d/dist/assets/byd-studio.glb')
for obj in list(bpy.context.scene.objects):
 if obj.type=='MESH':
  for p in obj.data.polygons:p.use_smooth=True
bpy.ops.mesh.primitive_cylinder_add(vertices=160,radius=3.7,depth=.08,location=(0,0,-.09));platform=bpy.context.object
m=bpy.data.materials.new('Platform');m.diffuse_color=(.018,.027,.042,1);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.018,.027,.042,1);bs.inputs['Metallic'].default_value=.3;bs.inputs['Roughness'].default_value=.43;platform.data.materials.append(m)
bpy.ops.mesh.primitive_torus_add(major_radius=3.65,minor_radius=.009,major_segments=160,minor_segments=8,location=(0,0,-.042));ring=bpy.context.object;m=bpy.data.materials.new('Ring');m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.2,.38,.6,1);bs.inputs['Emission Color'].default_value=(.15,.29,.48,1);bs.inputs['Emission Strength'].default_value=1;ring.data.materials.append(m)
def area(name,loc,power,size,color):
 bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.name=name;o.data.energy=power;o.data.shape='RECTANGLE';o.data.size=size;o.data.size_y=size*.5;o.data.color=color;o.rotation_euler=(Vector((0,0,.6))-o.location).to_track_quat('-Z','Y').to_euler()
area('Key softbox',(3,-4,7),1000,5,(.82,.9,1));area('Fill',(-4,-1,4),850,5,(.5,.66,1));area('Rim',(1,4,5),1350,5,(1,.81,.65));area('Top',(0,0,7),650,4,(1,1,1))
bpy.ops.object.camera_add(location=(7.2,-8.5,4.5));cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,.5))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='PERSP';cam.data.lens=45;bpy.context.scene.camera=cam
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=128;sc.cycles.use_denoising=False;sc.world.color=(.15,.18,.23);sc.render.resolution_x=1200;sc.render.resolution_y=850;sc.render.resolution_percentage=100;sc.render.film_transparent=True;sc.render.image_settings.file_format='PNG';sc.render.filepath='/workspace/sites/bronks-garage-3d/dist/assets/byd-fallback.png';bpy.ops.wm.save_as_mainfile(filepath='/workspace/sites/bronks-garage-3d/byd-studio.blend');bpy.ops.render.render(write_still=True)
