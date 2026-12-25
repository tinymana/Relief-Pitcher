import numpy as np, json, sys
from mhlib import RAW,BONES,PARENT
from scipy.spatial.transform import Rotation as Ro
MAP=dict(hips='Hips',spine='LowerBack',chest='Spine1',neck='Neck',head='Head')
for s,L in(('L','Left'),('R','Right')):
    MAP.update({f'clav{s}':L+'Shoulder',f'uarm{s}':L+'Arm',f'farm{s}':L+'ForeArm',f'hand{s}':L+'Hand',f'thigh{s}':L+'UpLeg',f'shin{s}':L+'Leg',f'foot{s}':L+'Foot',f'toe{s}':L+'ToeBase'})
MAN=json.load(open('../../public/assets/models/player.json')); JP={b['name']:np.array(b['pos']) for b in MAN['bones']}
def bvh(p):
    names=[];par=[];off=[];st=[];it=iter(open(p).read().split('\n'))
    for l in it:
        t=l.split()
        if not t: continue
        if t[0] in('ROOT','JOINT'): names.append(t[1]);par.append(st[-1] if st else -1);st.append(len(names)-1)
        elif t[0]=='End': st.append(-9)
        elif t[0]=='OFFSET' and st[-1]!=-9: off.append([float(x) for x in t[1:4]])
        elif t[0]=='}': st.pop()
        elif t[0]=='MOTION': break
    next(it);next(it); D=np.array([[float(x) for x in l.split()] for l in it if l.strip()])
    return names,par,np.array(off),D
def align(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b); v=np.cross(a,b);c=a@b
    if np.linalg.norm(v)<1e-8: return Ro.identity()
    return Ro.from_rotvec(v/np.linalg.norm(v)*np.arctan2(np.linalg.norm(v),c))
def frame(d,n): 
    d=d/np.linalg.norm(d); n=n-d*(n@d); n/=np.linalg.norm(n); return np.stack([d,n,np.cross(d,n)],1)
A={}
for b in BONES: A[b]=Ro.identity()
for s,x in(('L',1),('R',-1)):
    h={k:np.array(v) for k,v in MAN['hands'][s].items()}; X=np.array([x,0,0.])
    A['uarm'+s]=align(JP['farm'+s]-JP['uarm'+s],X); A['clav'+s]=Ro.identity()
    A['farm'+s]=Ro.from_matrix(frame(X,np.array([0,-1,0.]))@frame(JP['hand'+s]-JP['farm'+s],h['n']).T)
    A['hand'+s]=Ro.from_matrix(frame(X,np.array([0,-1,0.]))@frame(h['d'],h['n']).T)
def load(p):
    N,par,off,D=bvh(p); F=len(D); ix={n:i for i,n in enumerate(N)}
    G=[]
    for j in range(len(N)):
        e=D[:,3+3*j:6+3*j]; r=Ro.from_euler('ZYX',e,degrees=True); G.append(r if par[j]<0 else G[par[j]]*r)
    leg=np.linalg.norm(off[ix['LeftLeg']])+np.linalg.norm(off[ix['LeftFoot']])
    my=np.linalg.norm(JP['shinL']-JP['thighL'])+np.linalg.norm(JP['footL']-JP['shinL']); k=my/leg
    root=D[:,:3]*k
    for s,L in(('L','Left'),('R','Right')):
        o=off[ix[L+'Leg']]; A['thigh'+s]=align(JP['shin'+s]-JP['thigh'+s],o); A['shin'+s]=align(JP['foot'+s]-JP['shin'+s],off[ix[L+'Foot']])
        A['foot'+s]=align(JP['toe'+s]-JP['foot'+s],off[ix[L+'ToeBase']])
    H={b:G[ix[MAP[b]]]*A[b] for b in BONES}
    return H,root
def fk(H,root):
    P={}
    for b in BONES:
        p=PARENT[b]; P[b]=root if p is None else P[p]+H[p].apply(JP[b]-JP[p])
    for s in 'LR':
        h=MAN['hands'][s]; P['tip'+s]=P['hand'+s]+H['hand'+s].apply(np.array(h['d'])*.09)
        P['toe_'+s]=P['toe'+s]+H['toe'+s].apply(np.array([0,-.04,.07])); P['heel'+s]=P['foot'+s]+H['foot'+s].apply(np.array([0,-.085,-.05]))
    return P
if __name__=='__main__':
    for f in sys.argv[1:]:
        H,r=load(f'{RAW}/p{f}.bvh'); P=fk(H,r); v=lambda a:np.linalg.norm(np.gradient(P[a],axis=0),axis=1)*120
        print(f,'frames',len(r),'root',r[1].round(2),r[-1].round(2))
        for a in('tipL','tipR'): 
            s=v(a); s[:3]=0; print('  ',a,'peak',s.argmax(),s.max().round(1),[ (int(i),round(float(s[i:i+30].max()),1)) for i in range(0,len(s),max(30,len(s)//24))])
        low=np.minimum(np.minimum(P['toe_L'][:,1],P['toe_R'][:,1]),np.minimum(P['heelL'][:,1],P['heelR'][:,1])); print('   low',np.percentile(low,[0,5,50,95]).round(3),'hipsY',np.percentile(r[:,1],[2,50,98]).round(2))
