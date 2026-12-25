"""Retargets public CMU motion capture (subjects 07, 16, 124, 143) onto the RELIEF skeleton."""
import sys
from mocap import *
OUT='../../public/assets/models'
SW={b:(b[:-1]+('R' if b[-1]=='L' else 'L') if b not in('hips','spine','chest','neck','head') else b) for b in BONES}
def mirror(H,r):
    M={}
    for b in BONES:
        q=H[SW[b]].as_quat(); M[b]=Ro.from_quat(q*[1,-1,-1,1])
    return M,r*[-1,1,1]
def yaw(H,r,a):
    q=Ro.from_euler('y',a); return {b:q*H[b] for b in BONES},q.apply(r)
def cutr(H,r,a,b,step=1): return {k:v[a:b:step] for k,v in H.items()},r[a:b:step].copy()
def low(H,r):
    P=fk(H,r); return np.min([P[k][:,1] for k in('toe_L','toe_R','heelL','heelR')],0)
def local(H):
    return np.stack([(H[b] if PARENT[b] is None else H[PARENT[b]].inv()*H[b]).as_quat() for b in BONES],1)
def smooth1(x,n):
    k=np.hanning(n+2)[1:-1];k/=k.sum(); p=np.pad(x,(n//2,n//2),mode='edge'); return np.convolve(p,k,'valid')[:len(x)]
clips={};blob=[];off=0
def emit(name,H,r,fps,ground=True,**meta):
    global off
    if ground:
        l=low(H,r); r=r.copy(); r[:,1]-=smooth1(l,15) if ground=='foot' else np.percentile(l,4)
    q=local(H)
    for i in range(1,len(q)): 
        s=np.sign((q[i]*q[i-1]).sum(-1,keepdims=True)); s[s==0]=1; q[i]*=s
    a=np.round(q*32767).astype(np.int16).tobytes(); b=r.astype(np.float32).tobytes()
    clips[name]=dict(fps=fps,n=len(r),q=off,r=off+len(a),**meta); blob.extend([a,b]); off+=len(a)+len(b); print(name,len(r),meta)
def heading(d): return -np.arctan2(d[0],d[2])
# pitch: +Z is home plate
H,r=load(f'{RAW}/p124_01.bvh'); P=fk(H,r); rel=446
d=P['tipR'][rel+2]-P['tipR'][rel-3]; H,r=yaw(H,r,heading(d)); P=fk(H,r)
H,r=yaw(H,r,np.radians(20)); H,r=cutr(H,r,250,580); r=r-[r[0,0],0,r[0,2]]; r[:,0]*=.3; print('stride',r[191],fk(H,r)['tipR'][191])
emit('pitch',H,r,120,'foot',release=191)
# swing: batter faces ... keep yaw so the pre-swing pelvis->hands line is stable; +Z toward pitcher
H,r=load(f'{RAW}/p124_07.bvh'); P=fk(H,r); f=300; d=P['toe_L'][f]-P['toe_R'][f]; print('feet line',d)
H,r=yaw(H,r,heading(d)); H,r=cutr(H,r,262,440); r=r-[r[0,0],0,r[0,2]]; P=fk(H,r)
v=np.linalg.norm(np.gradient(P['tipR'],axis=0),axis=1); print('swing peak',v[20:120].argmax()+20); 
for k in(38,60,70,76,80,86,92): print(k,'handsR',P['tipR'][k].round(2),'L',P['tipL'][k].round(2),'hips',r[k].round(2))
emit('swing',H,r,120,'foot',contact=int(v[20:120].argmax()+20))
# throw (left-handed capture mirrored to right-handed)
H,r=load(f'{RAW}/p143_20.bvh'); H,r=mirror(H,r); P=fk(H,r); v=np.linalg.norm(np.gradient(P['tipR'],axis=0),axis=1); rel=450+v[450:560].argmax(); d=P['tipR'][rel+2]-P['tipR'][rel-3]
H,r=yaw(H,r,heading(d)); H,r=cutr(H,r,rel-60,rel+50,2); r=r-[r[0,0],0,r[0,2]]; emit('throw',H,r,60,'foot',release=30)
def loop(f,name,lo,hi,a=0,b=None,mir=False):
    H,r=load(f'{RAW}/p{f}.bvh'); 
    d=r[-10]-r[10]; H,r=yaw(H,r,heading(d)); q=np.stack([H[b_].as_quat() for b_ in BONES],1); n=len(r); best=(9e9,)
    for s in range(a or 5,n-lo-6):
        for p in range(lo,min(hi,n-s-6)):
            e=sum((1-np.abs((q[s+k]*q[s+p+k]).sum(-1))).sum() for k in(0,5)); best=min(best,(e,s,p))
    e,s,p=best; sp=np.linalg.norm((r[s+p]-r[s])*[1,0,1])/(p/120); print(name,'loop',best,'speed',sp)
    H2,r2=cutr(H,r,s,s+p); bl=min(12,s)
    for b_ in BONES:
        Q=H2[b_].as_quat()
        for k in range(bl):
            t=(k+1)/(bl+1); i=p-bl+k; o=H[b_][s-bl+k].as_quat(); o=o if o@Q[i]>0 else -o; Q[i]=Q[i]*(1-t)+o*t; Q[i]/=np.linalg.norm(Q[i])
        H2[b_]=Ro.from_quat(Q)
    t=np.arange(p)/p; r2=r2-r2[0]*[1,0,1]; dr=(r[s+p]-r[s])*[1,0,1]; r2=r2-t[:,None]*dr; r2[:,1]+=-(t*(r[s+p,1]-r[s,1]))
    r2[:,0]-=r2[:,0].mean(); r2[:,2]-=r2[:,2].mean()
    H2={k:v[::2] for k,v in H2.items()}; emit(name,H2,r2[::2],60,True,speed=round(float(sp),3),loop=1)
loop('143_01','run',70,90); loop('16_35','jog',75,110); loop('07_01','walk',110,160)
open(f'{OUT}/anims.bin','wb').write(b''.join(blob)); json.dump(dict(bones=BONES,clips=clips),open(f'{OUT}/anims.json','w')); print(off)
