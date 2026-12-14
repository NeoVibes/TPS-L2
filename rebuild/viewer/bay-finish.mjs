import * as T from "three";

export function applyBayFinish(mesh, owner) {
  const foil = owner.id === "BAY-011", [pos, rot, scl] = owner.poses.stop;
  const g = mesh.geometry, mat = mesh.material, attr = g.getAttribute("position");
  const mx = new T.Matrix4().compose(new T.Vector3().fromArray(pos),new T.Quaternion().fromArray(rot),new T.Vector3().fromArray(scl));
  const uv = new Float32Array(2*attr.count), point = new T.Vector3();
  for (let i = 0; i < attr.count; i++) {
    point.fromBufferAttribute(attr,i).applyMatrix4(mx);
    uv[2*i] = point.x / (foil ? .415 : .91);
    uv[2*i+1] = point.y / (foil ? .285 : .91);
  }
  g.setAttribute("uv",new T.BufferAttribute(uv,2));
  if (mat.bumpMap) return;
  const n = 64, data = new Uint8Array(n*n);
  const wave = x => .5 + .5*Math.cos((x+.5)*2*Math.PI/n);
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const x=wave(i), y=wave(j);
    data[j*n+i]=Math.round(255*(foil ? .32*x+.68*y : (x*y)**1.65));
  }
  const tex = new T.DataTexture(data,n,n,T.RedFormat);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.magFilter=T.LinearFilter;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  mat.bumpMap=tex;
  mat.bumpScale=foil ? .025 : .064;
  mat.needsUpdate=true;
}
