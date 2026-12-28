"""Explicitly switch a saved-off rehearsal between authoring and one action.

Only temporary empty targets carry world transforms. Springs and child
angles get their own local channels. Nothing runs on file open.
"""
import bpy, json, math
from mathutils import Matrix, Vector, Quaternion
from pathlib import Path
from hashlib import sha256

PREFIX='Transport · '
SCENES=('play','ff','rew','stop','cue','review','side_end','ff_to_rew')
def digest(file):return sha256(Path(file).read_bytes()).hexdigest()
def fingerprint(folder,recording):
    root=Path(folder)
    files=[*root.glob('viewer/*.mjs'),*root.glob('viewer/*.js'),*root.glob('config/*.json'), *root.glob('../view/geometry/*.js'),
           root/'../edit/Portable Tape Player.blend',root/'../edit/targets.json',
           root/'tools/motion-export.mjs',root/'tools/motion-data.mjs',root/'tools/export_model.py',
           root/'tools/pack_geometry.py',root/'tools/motion_samples.py',root/'package-lock.json']
    hashes={str(p.relative_to(root)):digest(p) for p in sorted(files)}
    hashes['baker']=digest(__file__)
    hashes['samples']=digest(recording)
    hashes['scenario_order']=list(SCENES)
    return manifest(hashes)

def manifest(hashes):
    return sha256(json.dumps(hashes,sort_keys=True).encode()).hexdigest(),hashes

def scenarios(path):
    header=None
    for line in Path(path).open():
        r=json.loads(line)
        if 'scenario' in r:
            if header:yield header,rows
            header=r if r['scenario'] in SCENES else None
            rows=[]
        elif header:
            frame=round(r['time']*header['fps'])
            assert abs(frame-r['time']*header['fps'])<1e-6
            if frame==len(rows)-1:
                assert not r['changes'] and r.get('action')
                rows[-1]['status']=r['status']
                rows[-1]['events']+=r['events']
                rows[-1]['action']=r['action']
            else:
                assert frame==len(rows)
                rows.append(r)
    if header:yield header,rows

def flags(id,info):
    return info[id].get('spin')
def quat(v):
    x,y,z,w=v['quaternion']
    return Quaternion((w,x,y,z)).normalized()
def child(v,key):
    return next(c for c in v.get('children',[]) if c['key']==key)
def select(rows):
    moving=set()
    for r in rows[1:]:moving.update(r['changes'])
    start=rows[0]['changes']
    # Include keys initially loaded or held even if the whole stroke is static.
    return sorted(moving|{i for i,v in start.items() if v.get('children') or v.get('shapes')})
def tracks(rows):
    current={}
    for row in rows:
        current.update(row['changes'])
        yield current

def bake(header,rows,hashes):
    assert header['source']==hashes[1]['../edit/Portable Tape Player.blend']
    name=header['scenario']
    action=bpy.data.actions.new(PREFIX+name.upper())
    action.use_fake_user=True
    action['samples_sha256']=hashes[1]['samples'];action['input_sha256']=hashes[0]
    action['fps']=header['fps'];action['last']=len(rows)
    strip=action.layers.new('Sampled motion').strips.new(type='KEYFRAME')
    bags={};keys=0
    def curve(label,path,index,sequence,step=False):
        nonlocal keys
        if label not in bags:
            slot=action.slots.new(id_type='KEY' if label.startswith('K ') else 'OBJECT',name=label)
            bags[label]=strip.channelbag(slot,ensure=True)
        fc=bags[label].fcurves.new(data_path=path,index=index)
        # Preserve both ends of each hold including command boundaries.
        pts=[(i+1,v) for i,v in enumerate(sequence) if i==0 or i==len(sequence)-1 or sequence[i-1]!=v or sequence[i+1]!=v]
        fc.keyframe_points.add(len(pts));keys+=len(pts)
        fc.keyframe_points.foreach_set('co',[v for p in pts for v in p])
        for p in fc.keyframe_points:p.interpolation='CONSTANT' if step else 'LINEAR'
        fc.update()
    def vector(label,path,seq):
        for i,col in enumerate(zip(*seq)):curve(label,path,i,col)
    meta=header['owners'];active=select(rows)
    cfg={}
    for id in active:
        seq=[t[id] for t in tracks(rows)]
        v=seq[0];info={};cfg[id]=info
        wire=id=='FRL-021'
        spin=flags(id,meta)
        if wire or spin or any(t['position']!=v['position'] or t['quaternion']!=v['quaternion'] for t in seq):
            pivot=Vector(spin['pivot']) if spin else Vector()
            loc=[];rots=[]
            for t in seq:
                q=quat(t);p=Vector(t['position']);s=Vector(t['scale'])
                assert (s-Vector(v['scale'])).length<1e-5
                if spin:
                    p+=q@(s*pivot)
                    # Reduce the reference in double precision before converting
                    # to float. The separate shaft curve retains all whole turns.
                    q=q@Quaternion(Vector(spin['axis']),-math.remainder(t['angle'],math.tau))
                elif wire:
                    m=Matrix([child(t,'wire')['local'][i:i+4] for i in range(0,16,4)]).transposed()
                    p+=q@(s*m.translation);q=q@m.to_quaternion()
                if rots and q.dot(rots[-1])<0:q.negate()
                loc.append(p);rots.append(q)
            info['scale']=v['scale']
            vector('B '+id,'location',loc);vector('B '+id,'rotation_quaternion',rots)
            if spin:
                info['spin']=spin
                curve('R '+id,'rotation_axis_angle',0,[t['angle'] for t in seq])
        for c in v.get('children',[]):
            k=c['key']
            if k in ('disc','index','strip'):
                info.setdefault('children',[]).append(k)
                curve('C '+id+' '+k,'rotation_euler',2,[child(t,k)['angle'] for t in seq])
        if wire or v.get('shapes'):
            info['shape']=1 if wire else len(v['shapes'])
            for mi in range(info['shape']):
                label=id+' '+str(mi)
                weights=[child(t,'wire')['weights'] if wire else t['shapes'][mi] for t in seq]
                assert len(keymap[label])==len(weights[0])
                for j,w in enumerate(zip(*weights)):
                    curve('K '+label,'key_blocks[%s].value'%json.dumps(keymap[label][j][0],ensure_ascii=False),0,
                          [x+keymap[label][j][1] for x in w])
    for k in ('s901','stall','camRelease','latch'):
        curve('Events','["'+k+'"]',0,[int(r['status'][k]) for r in rows],True)
    action['recipe']=json.dumps(cfg,separators=(',',':'))
    print('BAKE',name,'frames',len(rows),'slots',len(bags),'keys',keys,flush=True)
    return action

def load_model(model):
    global keymap,objects,keys,children
    keymap={};objects={};keys={};children={}
    for p in model['parts']:
        id=p['id'];objects[id]=bpy.data.objects[p['native_object_name']]
        mi=0
        for m in p['meshes']:
            if d:=m.get('deformation'):
                label=id+' '+str(mi);mi+=1
                keys[label]=bpy.data.objects[d['source_object']].data.shape_keys
                keymap[label]=[(t['name'],t['initial']) for t in d['targets']]
            if a:=m.get('articulation'):
                children[id,a.get('childKey','tongue')]=bpy.data.objects[a['source_object']]
    assert len(objects)==len(model['parts']) and all(o.get('part_id')==id for id,o in objects.items())

def current(action,hashes):
    if action['input_sha256']!=hashes[0] or action['samples_sha256']!=hashes[1]['samples']:
        raise ValueError('Stale replay. Rebuild and resample the edited inputs.')

class Playback:
    active=None
    def __init__(self):
        self.undo=[];self.temps=[];self.constraints=[]
    def set(self,obj,k,value):
        old=getattr(obj,k)
        if hasattr(old,'copy') and not isinstance(old,bpy.types.ID):old=old.copy()
        self.undo.append(lambda:setattr(obj,k,old))
        setattr(obj,k,value)
    def empty(self,name,parent=None):
        o=bpy.data.objects.new('Replay | '+name,None)
        o.empty_display_size=.00001;o.hide_render=True
        o['release_role']='helper';o['export_enabled']=False
        bpy.context.scene.collection.objects.link(o);self.temps.append(o)
        o.parent=parent
        return o
    def bind(self,label,obj):
        slot=self.slots[label]
        ad=obj.animation_data
        if ad is None:
            ad=obj.animation_data_create()
            self.undo.append(obj.animation_data_clear)
        assert ad.action is None,(label,obj.name)
        paths={(fc.data_path,fc.array_index) for fc in self.strip.channelbag(slot).fcurves}
        for fc in ad.drivers:
            if (fc.data_path,fc.array_index) in paths:self.set(fc,'mute',True)
        assert not any((fc.data_path,fc.array_index) in paths and not fc.mute for fc in ad.drivers)
        self.set(ad,'action',self.action)
        ad.action_slot=slot
        assert ad.action_slot==slot
    def start(self,action,hashes):
        current(action,hashes)
        assert Playback.active is None
        Playback.active=self
        self.action=action;self.slots={slot.name_display:slot for slot in action.slots}
        self.strip=action.layers[0].strips[0]
        self.cfg=json.loads(action['recipe'])
        s=bpy.context.scene
        self.previous=(s.frame_current,s.frame_subframe)
        self.set(s.render,'fps',int(action['fps']));self.set(s.render,'fps_base',1.)
        self.set(s,'frame_start',1);self.set(s,'frame_end',action['last'])
        ctrl=next(o for o in bpy.data.objects if o.get('controller_id')=='CTRL-TRANSPORT')
        for k in ['Run Demo','Transport','Shut off','Door','Cassette','STOP EJECT','Eject stroke','Service view','Exploded view']:
            if k in ctrl:
                value=ctrl[k]
                self.undo.append(lambda k=k,v=value:ctrl.__setitem__(k,v))
                ctrl[k]=0*value
        ctrl.update_tag()
        # The native rig stays at STOP. Keyed targets, in world space,
        # replace the evaluated owner pose only while this switch is on.
        self.coord=self.empty('Assembly')
        self.coord.rotation_euler.x=math.pi/2;self.coord.scale=(.001,)*3
        self.events=self.empty('Switches')
        for k in ('s901','stall','camRelease','latch'):self.events[k]=0.
        self.bind('Events',self.events)
        self.shaft={}
        for id,spec in self.cfg.items():
            root=objects[id]
            if 'scale' in spec:
                carrier=self.empty(id,self.coord)
                carrier.rotation_mode='QUATERNION';carrier.scale=spec['scale']
                self.bind('B '+id,carrier)
                target=carrier
                if spin:=spec.get('spin'):
                    rotor=self.empty(id+' axis',carrier);self.shaft[id]=rotor
                    rotor.rotation_mode='AXIS_ANGLE';rotor.rotation_axis_angle=[0.,*spin['axis']]
                    self.bind('R '+id,rotor)
                    target=self.empty(id+' origin',rotor);target.location=-Vector(spin['pivot'])
                con=root.constraints.new('COPY_TRANSFORMS')
                con.name='Replay world pose';con.target=target;self.constraints.append((root,con))
            for k in spec.get('children',[]):
                obj=children[id,k]
                self.set(obj,'rotation_mode','XYZ');self.set(obj,'rotation_euler',obj.rotation_euler.copy())
                self.bind('C '+id+' '+k,obj)
            for mi in range(spec.get('shape',0)):
                label=id+' '+str(mi)
                block=keys[label]
                for key in list(block.key_blocks)[1:]:self.set(key,'value',key.value)
                self.bind('K '+label,block)
        s.frame_set(1)
    def stop(self):
        if Playback.active is not self:return
        for root,c in self.constraints:root.constraints.remove(c)
        for fn in reversed(self.undo):fn()
        bpy.data.batch_remove(self.temps)
        for o in bpy.data.objects:
            if o.get("controller_id")=="CTRL-TRANSPORT":o.update_tag()
        bpy.context.scene.frame_set(self.previous[0],subframe=self.previous[1])
        Playback.active=None
