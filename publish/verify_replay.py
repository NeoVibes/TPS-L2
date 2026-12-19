"""Check evaluated Blender objects against the exact exported time series."""
import bpy,math,sys,json
from pathlib import Path
from mathutils import Vector, Matrix, Quaternion
root = Path(__file__).resolve().parents[1] / "rebuild"
sys.path.insert(0,str(root / 'tools'))
from transport_preview import inputs as saved_inputs
from replay_receipt import verified_exports, require
import replay as R
from replay import child,quat
C=Matrix(((1000,0,0,0),(0,0,1000,0),(0,-1000,0,0),(0,0,0,1)))
def error(q,p):
    return 2*math.atan2(Vector((q.conjugated()@p)[1:]).length,abs(q.dot(p)))
def as_local(v):return Matrix([v['local'][i:i+4] for i in range(0,16,4)]).transposed()
def pose(t):return Matrix.LocRotScale(Vector(t['position']),quat(t),Vector(t['scale']))
def rigid(a,b,u):
    # These frames are rigid. A matrix interpolation can introduce shear
    # and scale drift for nearby orientations. Interpolate the unit rotation.
    x,q,k=a.decompose();y,r,l=b.decompose()
    return Matrix.LocRotScale(x.lerp(y,u),q.slerp(r,u).normalized(),k.lerp(l,u))
def wanted(a,b,spin,u):
    # Halfway between samples interpolate the moving bearing, then apply
    # HALF THE UNWRAPPED ARC. A shortest quaternion arc can reverse the motor.
    if not u:return pose(a)
    if not spin:return rigid(pose(a),pose(b),u)
    p=Vector(spin['pivot']);axis=Vector(spin['axis'])
    def base(v):
        r=quat(v)@Quaternion(axis,-math.remainder(v['angle'],math.tau))
        return Matrix.LocRotScale(pose(v)@p,r,Vector(v['scale']))
    angle=a['angle']+(b['angle']-a['angle'])*u
    return rigid(base(a),base(b),u)@Matrix.Rotation(math.remainder(angle,math.tau),4,axis)@Matrix.Translation(-p)
def rig():
    data=bpy.data
    blocks=[*data.objects,*data.shape_keys,*data.materials,*data.scenes,*[m.node_tree for m in data.materials if m.node_tree]]
    return sorted((o.name,fc.data_path,fc.array_index,fc.driver.expression,fc.mute) for o in blocks if o.animation_data for fc in o.animation_data.drivers)
def verify(header,rows,hashes):
    name=header['scenario']
    action=bpy.data.actions[R.PREFIX+name.upper()]
    t=R.Playback()
    s=bpy.context.scene
    before=rig()
    metrics={};at={};checks=0; events=[]
    def track(key,x):
        nonlocal checks
        assert math.isfinite(x)
        checks+=1
        if x>=metrics.get(key,0):metrics[key]=x;at[key]=(id,time)
    def compare(m,r,key):
        track(key+' mm',(m.translation-r.translation).length)
        track(key+' rad',error(m.to_quaternion(),r.to_quaternion()))
        track('scale',(m.to_scale()-r.to_scale()).length)
        if (m.to_scale()-r.to_scale()).length>.00002:print('Bad scale',id,time,list(m.to_scale()),list(r.to_scale()),flush=True)
    times={0,len(rows)-1,1,2,5,10,15,len(rows)//2, min(60,len(rows)-1)}
    for i,r in enumerate(rows):
        if r['events'] or r.get('action'):
            times.update(x for x in (i-1,i,i+1) if 0<=x<len(rows))
            events.append([i+1,r['events']])
    times.update(range(0,len(rows),30))
    if name=="play":times.update([102,113])
    selected=sorted(times)
    current={};expected={}
    for i,r in enumerate(rows):
        current.update(r['changes'])
        if i in times or i-1 in times:expected[i]=current.copy()
    try:
        t.start(action,hashes)
        # Check every shaft key and all switch transitions independently of
        # the sparse full graph checks, including the intervals on either side of a transition.
        rotors={id:t.strip.channelbag(t.slots['R '+id]).fcurves[0] for id in t.shaft}
        children={(id,k):t.strip.channelbag(t.slots['C '+id+' '+k]).fcurves[0] for id,cfg in t.cfg.items() for k in cfg.get('children',[])}
        shape_curves={(id,mi):t.strip.channelbag(t.slots['K '+id+' '+str(mi)]).fcurves for id,cfg in t.cfg.items() for mi in range(cfg.get('shape',0))}
        switch=t.strip.channelbag(t.slots['Events']).fcurves
        for time,values in enumerate(R.tracks(rows),1):
            for id,curve in rotors.items():track('shaft rad',abs(curve.evaluate(time)-values[id]['angle']))
            for (id,k),curve in children.items():
                track('child unwrapped rad',abs(curve.evaluate(time)-child(values[id],k)['angle']))
            for (id,mi),curves in shape_curves.items():
                source=values[id]
                w=child(source,'wire')['weights'] if id=='FRL-021' else source['shapes'][mi]
                for j,curve in enumerate(curves):
                    diff=abs(curve.evaluate(time)-R.keymap[id+' '+str(mi)][j][1]-w[j])
                    track('weight',diff);track('morph mm',diff*max_delta[id,j])
            for curve in switch:
                field=json.loads(curve.data_path[1:-1])
                assert bool(curve.evaluate(time))==bool(rows[time-1]['status'][field])
        for i in selected:
            for u in ([0,.5] if i+1<len(rows) else [0]):
                time=i+1+u
                s.frame_set(i+1,subframe=u)
                assert all(bool(t.events[k])==bool(rows[i]['status'][k]) for k in ('s901','stall','camRelease','latch'))
                for id,cfg in t.cfg.items():
                    a=expected[i][id];b=expected[i+1][id] if u else a
                    root=R.objects[id];m=C@root.matrix_world
                    target=wanted(a,b,cfg.get('spin'),u)
                    if id=='FRL-021':
                        target=target@rigid(as_local(child(a,'wire')),as_local(child(b,'wire')),u)
                    if 'scale' in cfg:compare(m,target,'owner')
                    if id in t.shaft:
                        r=t.shaft[id].rotation_axis_angle[0]
                        track('shaft rad',abs(r-(a['angle']*(1-u)+b['angle']*u)))
                    for mi in range(cfg.get('shape',0)):
                        label=id+' '+str(mi)
                        get=lambda t:child(t,'wire')['weights'] if id=='FRL-021' else t['shapes'][mi]
                        for j,(wa,wb) in enumerate(zip(get(a),get(b))):
                            key,init=R.keymap[label][j]
                            diff=abs(R.keys[label].key_blocks[key].value-init-wa*(1-u)-wb*u)
                            track('weight',diff)
                            track('morph mm',diff*max_delta[id,j])
                    for k in cfg.get('children',[]):
                        ma,mb=child(a,k),child(b,k)
                        obj=R.children[id,k]
                        local=root.matrix_world.inverted()@obj.matrix_world
                        track('child unwrapped rad',abs(obj.rotation_euler.z-ma['angle']*(1-u)-mb['angle']*u))
                        compare(local,rigid(as_local(ma),as_local(mb),u),'child')
    finally:t.stop()
    assert rig()==before
    print('VERIFY',name,len(selected),checks,metrics,at,flush=True)
    for k,val in metrics.items():
        limit=.004 if k.endswith('mm') else .0002 if k.endswith('rad') else .00002
        assert val<=limit,(name,k,val,at[k])
    return dict(maxima=metrics,locations=at,checks=checks,events=events,frames=[i+1 for i in selected])
def inputs(path):
    global max_delta
    verified_exports(root)
    hashes=saved_inputs(root,path)
    model=json.loads((root/'build/exports/model.json').read_text())
    R.load_model(model)
    max_delta={}
    for p in model['parts']:
        for m in p['meshes']:
            if d:=m.get('deformation'):
                for j,t in enumerate(d['targets']):
                    a=t['positions']
                    max_delta[p['id'],j]=max(max_delta.get((p['id'],j),0),max(math.dist((0,0,0),a[i:i+3]) for i in range(0,len(a),3)))
    return hashes
def negative_controls(action,hashes,rows):
    from hashlib import sha256
    file='viewer/part-motion.mjs'
    edited=(root/file).read_bytes()+b'\n// deliberate change to solver input\n'
    altered=R.manifest({**hashes[1],file:sha256(edited).hexdigest()})
    def reject(a,inputs):
        try:R.current(a,inputs)
        except ValueError:return
        raise AssertionError('Stale bake accepted')
    reject(action,altered)
    reject(action,R.manifest({**hashes[1],'samples':'0'*64}))
    # A frozen face must fail even when the wing action is untouched.
    clone=action.copy()
    slot=next(s for s in clone.slots if s.name_display=='C CLT-041 disc')
    fc=clone.layers[0].strips[0].channelbag(slot).fcurves[0]
    def match():
        return all(abs(fc.evaluate(i)-child(v['CLT-041'],'disc')['angle'])<.0002 for i,v in enumerate(R.tracks(rows),1))
    assert match()
    for point in fc.keyframe_points:point.co.y=0
    fc.update()
    assert not match()
    bpy.data.actions.remove(clone)
    print('Stale recording, altered solver and frozen disc detected',flush=True)


def main():
    if not __debug__:
        raise RuntimeError('Enable Python assertions for this test')
    recording, = sys.argv[sys.argv.index('--')+1:]
    model = root.parent / 'edit/Portable Tape Player.blend'
    bpy.ops.wm.open_mainfile(filepath=str(model), load_ui=False, use_scripts=False)
    require(not any(o.name.startswith('Replay | ') for o in bpy.data.objects), 'Stop preview before saving')
    hashes = inputs(Path(recording).resolve())
    original = rig()
    results = {}
    for header, rows in R.scenarios(recording):
        name = header['scenario']
        action = bpy.data.actions[R.PREFIX+name.upper()]
        require(action.use_fake_user and action.users == 1, 'Unexpected playback binding')
        require(name not in results, 'Duplicate recording')
        if name == 'play':
            negative_controls(action, hashes, rows)
        results[name] = verify(header, rows, hashes)
    require(set(results) == set(R.SCENES), 'Missing actions')
    require(R.Playback.active is None and rig() == original, 'Driver restoration failed')
    print('Verified', len(results), 'actions and', sum(r['checks'] for r in results.values()), 'channel comparisons')


if __name__ == '__main__':
    main()
