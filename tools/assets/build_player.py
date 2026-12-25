"""Builds RELIEF's athlete mesh: anatomy from the CC0 MakeHuman base, uniform shells cut and
tailored on top of it, plus rigid gear (cap, helmet, mask, glove, pads). Output: player.bin/json."""
import sys, trimesh, fast_simplification
from scipy.spatial import cKDTree
from scipy import sparse
from skimage import measure
from mhlib import *
OUT=sys.argv[1] if len(sys.argv)>1 else '../../public/assets/models'
os.makedirs(OUT,exist_ok=True)
R=dict(skin=0,jersey=1,pants=2,belt=3,shoe=4,sole=5,cap=6,brim=7,hair=8,under=9,eye=10,leather=11,helmet=12,metal=13,pad=14,mouth=15)

V,G=load_obj()
D='macrodetails/'
target(V,D+'caucasian-male-young',.55); target(V,D+'african-male-young',.25); target(V,D+'asian-male-young',.2)
target(V,D+'universal-male-young-maxmuscle-averageweight',.62)
target(V,D+'universal-male-young-averagemuscle-averageweight',.38)
target(V,D+'proportions/male-young-averagemuscle-averageweight-idealproportions',.45)
target(V,D+'height/male-young-averagemuscle-averageweight-maxheight',.35)
bodyi=np.unique(np.concatenate(G['body'])); 
lo=V[bodyi,1].min(); hi=V[bodyi,1].max(); S=1.86/(hi-lo)
V=(V-[0,lo,0])*S; V[:,1]+=.022
sk=json.load(open(f'{RAW}/default.mhskel')); J=lambda b,e:V[sk['joints'][sk['bones'][b][e]]].mean(0)
W=json.load(open(f'{RAW}/default_w.mhw'))['weights']

# ---- pose fingers into a relaxed grip, then bake -------------------------------------------
def rot(ax,a):
    ax=ax/np.linalg.norm(ax);K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]])
    return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def fw(n):
    a=np.zeros(len(V)); 
    for i,w in W.get(n,[]): a[int(i)]=w
    return a
hand={}
for s in 'LR':
    wr=J(f'wrist.{s}','head'); mid=J(f'finger3-1.{s}','head'); d=mid-wr; d/=np.linalg.norm(d)
    across=J(f'finger2-1.{s}','head')-J(f'finger5-1.{s}','head'); 
    n=np.cross(d,across); n/=np.linalg.norm(n)
    # palm side: thumb tip lies toward the palm
    if np.dot(J(f'finger1-3.{s}','tail')-wr,n)<0: n=-n
    sd=np.cross(n,d); sd*=np.sign(np.dot(sd,across))
    ax=np.cross(d,n)
    base=V.copy(); acc=np.zeros_like(V); tot=np.zeros(len(V))
    for f in range(1,6):
        M=np.eye(3);t=np.zeros(3)
        ang=[.62,.75,.5] if f>1 else [.25,.35,.35]
        for k in range(1,4):
            b=f'finger{f}-{k}.{s}'; p=J(b,'head')
            a_=ax if f>1 else np.cross(J(b,'tail')-p,n*.6+sd*-.8)
            Rk=rot(a_,ang[k-1]); 
            t=M@(p-Rk@p)+t; M=M@Rk
            w=fw(b); acc+=w[:,None]*((base@M.T)+t); tot+=w
    m=tot>0; V[m]=acc[m]+base[m]*(1-tot[m])[:,None]
    hand[s]=dict(o=wr,d=d,n=n,s=sd)

# ---- merged skeleton ------------------------------------------------------------------------
wm=np.zeros((len(V),len(BONES)))
for n,l in W.items():
    b=BONES.index(merge_bone(n))
    for i,w in l: wm[int(i),b]+=w
wm/=np.maximum(wm.sum(1,keepdims=True),1e-9)
jp={'hips':(J('upperleg01.L','head')+J('upperleg01.R','head'))/2+[0,.05,0],'spine':J('spine04','head'),'chest':J('spine02','head'),'neck':J('neck01','head'),'head':J('head','head')}
for s in 'LR':
    jp.update({f'clav{s}':J(f'clavicle.{s}','head'),f'uarm{s}':J(f'upperarm01.{s}','head'),f'farm{s}':J(f'lowerarm01.{s}','head'),f'hand{s}':J(f'wrist.{s}','head'),
     f'thigh{s}':J(f'upperleg01.{s}','head'),f'shin{s}':J(f'lowerleg01.{s}','head'),f'foot{s}':J(f'foot.{s}','head'),f'toe{s}':J(f'toe2-1.{s}','head')})
for k,v in jp.items(): print(k,np.round(v,3))

src=np.unique(np.concatenate([bodyi,np.unique(np.concatenate(G['helper-tights']))])); tree=cKDTree(V[src])
def weights(P,k=5):
    d,i=tree.query(P,k=k); w=1/(d+.004)**2; w/=w.sum(1,keepdims=True)
    return (wm[src][i]*w[:,:,None]).sum(1)

def smooth(m,it,lam=.5,mask=None):
    v=m.vertices.copy(); e=m.edges_unique; n=len(v)
    A=sparse.coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),shape=(n,n)).tocsr()
    dg=np.array(A.sum(1)).ravel(); 
    bnd=np.zeros(n,bool); c=np.bincount(m.edges_unique_inverse,minlength=len(e)); bnd[e[c==1].ravel()]=True
    f=np.where(bnd,0,1.)
    if mask is not None: f=f*mask
    for _ in range(it): v+=lam*f[:,None]*((A@v)/np.maximum(dg,1)[:,None]-v)
    m.vertices=v; return m
def mesh(fs,V=V):
    t=tris(fs); u,inv=np.unique(t,return_inverse=True); return trimesh.Trimesh(V[u],inv.reshape(-1,3),process=False),u
def sub(m,n=1):
    for _ in range(n): m=m.subdivide()
    m.merge_vertices(); return m
def cut(m,p,n): return trimesh.intersections.slice_mesh_plane(m,n,p)
def simp(m,t):
    if len(m.faces)<=t: return m
    m=m.copy(); m.merge_vertices()
    v,f=fast_simplification.simplify(np.asarray(m.vertices,np.float32),np.asarray(m.faces,np.int32),target_count=int(t),agg=4)
    return trimesh.Trimesh(v,f,process=True)

tights,_=mesh(G['helper-tights']); tights=sub(tights,1)
tw=weights(tights.vertices)
B={b:i for i,b in enumerate(BONES)}
waist=jp['hips'][1]+.075
rng=np.random.default_rng(3)
def fnoise(P,f,seed):  # cheap folded noise for cloth
    r=np.random.default_rng(seed); o=np.zeros(len(P))
    for _ in range(5):
        k=r.normal(size=3)*f; k[1]*=1.8; o+=np.sin(P@k+r.uniform(0,6.28))
    return o/5
def armcut(m,s,frac,keep_in=True):
    a,b=jp['uarm'+s],jp['farm'+s]; n=(b-a)/np.linalg.norm(b-a); p=a+(b-a)*frac
    # only affect that arm: split by x
    return cut(m,p,-n if keep_in else n)
def side(m,s): # arm-side slab
    return m
# jersey: torso + loose short sleeves
def jersey():
    m=tights.copy(); m=smooth(m,10); w=weights(m.vertices)
    arm=w[:,[B['uarmL'],B['uarmR'],B['farmL'],B['farmR']]].sum(1); tor=w[:,[B['hips'],B['spine'],B['chest']]].sum(1)
    P=m.vertices; N=m.vertex_normals.copy()
    inf=.010+.016*arm+.010*np.exp(-((P[:,1]-(waist+.055))/.05)**2)*(1-arm)
    inf+=.005*fnoise(P,22,1)*(.4+arm)+.0035*fnoise(P,45,2)
    m.vertices=P+N*inf[:,None]
    m=smooth(m,2,.4)
    for s in 'LR':
        a,b=jp['uarm'+s],jp['farm'+s]; n=(b-a)/np.linalg.norm(b-a); m=cut(m,a+(b-a)*.80,-n) if False else m
        # slice only faces on this arm
        c=m.triangles_center; onarm=((c-a)@n>0)&(np.sign(c[:,0])==np.sign(a[0]))&(np.abs(c[:,0])>abs(a[0])*.9)
        A=m.submesh([onarm],append=True); Bm=m.submesh([~onarm],append=True)
        m=trimesh.util.concatenate([cut(A,a+(b-a)*.80,-n),Bm])
    m=cut(m,[0,waist-.012,0],[0,1,0]); m=cut(m,[0,jp['neck'][1]+.012,-.02],[0,-1,.38]); m.merge_vertices()
    return m
def under(s):
    a,b=jp['uarm'+s],jp['farm'+s]; n=(b-a)/np.linalg.norm(b-a)
    m=tights.copy(); m=smooth(m,3); m.vertices=m.vertices+m.vertex_normals*.004
    c=m.triangles_center; m=m.submesh([(np.sign(c[:,0])==np.sign(a[0]))&(np.abs(c[:,0])>abs(a[0])*.85)],append=True)
    m=cut(m,a+(b-a)*.45,n); return cut(m,a+(b-a)*.97,-n)
def pants():
    m=tights.copy(); m=smooth(m,8); w=weights(m.vertices); P=m.vertices; N=m.vertex_normals.copy()
    sh=w[:,[B['shinL'],B['shinR'],B['footL'],B['footR']]].sum(1); th=w[:,[B['thighL'],B['thighR']]].sum(1)
    knee=np.exp(-((P[:,1]-jp['shinL'][1])/.08)**2)
    inf=.010+.012*th+.018*sh+.006*fnoise(P,20,5)*(.5+knee)+.003*fnoise(P,50,6)
    m.vertices=P+N*inf[:,None]
    m=cut(m,[0,waist,0],[0,-1,0]); m=cut(m,[0,jp['footL'][1]+.012,0],[0,1,0]); m.merge_vertices()
    m=smooth(m,2,.4)
    return m
def belt():
    m=tights.copy(); m=smooth(m,10); m.vertices=m.vertices+m.vertex_normals*.021
    m=m.submesh([np.abs(m.triangles_center[:,0])<.28],append=True)
    m=cut(m,[0,waist-.026,0],[0,1,0]); return cut(m,[0,waist+.016,0],[0,-1,0])
def sdfmesh(f,lo,hi,h):
    xs=[np.arange(lo[i],hi[i]+h,h) for i in range(3)]; g=np.stack(np.meshgrid(*xs,indexing='ij'),-1)
    val=f(g.reshape(-1,3)).reshape(g.shape[:3]); v,fc,_,_=measure.marching_cubes(val,0,spacing=(h,)*3)
    m=trimesh.Trimesh(v+[x[0] for x in xs],fc[:,::-1]); 
    if m.volume<0: m.invert()
    return m
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def caps(P,a,b,r,r2=None):
    a=np.asarray(a);b=np.asarray(b); r2=r if r2 is None else r2
    t=np.clip(((P-a)@(b-a))/max((b-a)@(b-a),1e-9),0,1); return np.linalg.norm(P-a-t[:,None]*(b-a),axis=1)-(r+(r2-r)*t)
def shoe(s):
    a=jp['foot'+s]; t=jp['toe'+s]; 
    foot=V[bodyi]; foot=foot[(foot[:,1]<a[1]+.03)&(np.sign(foot[:,0])==np.sign(a[0]))]
    heel=foot[foot[:,2].argmin()]; tip=foot[foot[:,2].argmax()]
    fx=(tip-heel)*[1,0,1]; L=np.linalg.norm(fx); fx/=L
    H=lambda k,y,w=0: np.array([heel[0],0,heel[2]])+fx*L*k+np.array([w,y,0])
    out=np.sign(a[0])
    def f(P):
        d=caps(P,H(.13,.052),H(.42,.05),.047,.050)
        d=smin(d,caps(P,H(.42,.043),H(.78,.042),.053,.055),.03)
        d=smin(d,caps(P,H(.78,.04,.0),H(.9,.036),.052,.045),.03)
        d=smin(d,caps(P,H(.17,.06),a+[0,.012,-.004],.044,.048),.03)
        d=smin(d,caps(P,H(.55,.075),H(.3,.1),.03,.034),.03)
        return np.maximum(d,.006-P[:,1])
    m=sdfmesh(f,[a[0]-.13,-.01,heel[2]-.05],[a[0]+.13,a[1]+.075,tip[2]+.06],.008)
    m=cut(m,a+[0,.028,0],[0,-1,0]); return m
# ---- head gear fits an ellipsoid measured from the skull
hd=V[bodyi]; hd=hd[hd[:,1]>jp['head'][1]+.09]; top=hd[:,1].max()
sc=np.array([0,top-.125,(hd[hd[:,1]>top-.09][:,2].max()+hd[hd[:,1]>top-.09][:,2].min())/2])
sr=np.array([np.abs(hd[hd[:,1]>top-.11][:,0]).max(),.125,(np.ptp(hd[hd[:,1]>top-.1][:,2]))/2]); sr=sr*[1.0,1.0,1.0]; print('skull',sc,sr)
eyY=mesh(G['helper-l-eye'])[0].vertices[:,1].mean(); brow=eyY+.040; print('eye',eyY)
def ell(P,c,r): q=(P-c)/r; k=np.linalg.norm(q,axis=1); return (k-1)*np.min(r)
def cap():
    r=sr+[.013,.016,.015]; c=sc
    th=np.linspace(0,2*np.pi,41)[:-1]; ph=np.linspace(.0,1,12); vs=[];fs=[]
    for i,p in enumerate(ph):
        for t in th:
            front=max(0,np.cos(t)); y0=brow-.012*(1-front)-.008
            e0=np.arcsin(np.clip((y0-c[1])/r[1],-1,1)); e=e0+(np.pi/2-e0)*p
            ce=np.cos(e)**.86 if np.cos(e)>0 else 0
            vs.append(c+[r[0]*np.sin(t)*ce,r[1]*np.sin(e)*(1+.05*front*np.sin(2*e)),r[2]*np.cos(t)*ce*(1+.03*front)])
    n=len(th)
    for i in range(len(ph)-1):
        for j in range(n):
            a=i*n+j;b=i*n+(j+1)%n; fs+= [[a,b,b+n],[a,b+n,a+n]]
    m=trimesh.Trimesh(vs,fs,process=True); btn=trimesh.creation.icosphere(1,.007); btn.apply_translation(c+[0,r[1]+.001,0])
    return trimesh.util.concatenate([m,btn])
def brim(ln=.070,wd=1.02,drop=.016,y=None):
    r=sr+[.013,.016,.015]; vs=[];fs=[];nu=17;nv=6; y=brow-.006 if y is None else y
    for v in range(nv):
        for u in range(nu):
            t=(u/(nu-1)*2-1)*wd; k=v/(nv-1); cy=np.sqrt(max(0,1-((y-sc[1])/r[1])**2))
            ext=ln*k*np.cos(t/wd*1.45)**.55
            vs.append([ (r[0]*cy)*np.sin(t)*(1+.10*k), y-.010*(1-np.cos(t))*1.2-drop*k*k-.013*k*(t/wd)**2-.004*k, sc[2]+r[2]*cy*np.cos(t)*1.03+ext])
    for v in range(nv-1):
        for u in range(nu-1):
            a=v*nu+u; fs+=[[a,a+1,a+nu+1],[a,a+nu+1,a+nu]]
    m=trimesh.Trimesh(vs,fs,process=False); d=m.copy(); d.vertices=d.vertices-[0,.004,0]; d.invert()
    return trimesh.util.concatenate([m,d])
def helmet(flap=1):
    r=sr+[.022,.024,.026]; c=sc+[0,.002,0]
    def f(P):
        q=ell(P,c,r); y=P[:,1];z=P[:,2]-c[2];x=P[:,0]
        low=np.where(z>.035,brow-.002,np.where(z<-.02,c[1]-.055,c[1]-.03))
        t=np.clip((z+.02)/.055,0,1); low=(c[1]-.058)*(1-t)+(brow+.0)*t
        ear=np.exp(-((z-.012)/.042)**4)*(np.sign(x)==flap)*(np.abs(x)>.03)
        low=np.minimum(low,brow-.0-ear*.098)
        d=np.maximum(np.maximum(q,-(q+.009)),(low-y)*.8)
        # let the ear flap hang straight rather than follow the ellipsoid inward
        wall=np.abs(np.abs(x)-(r[0]-.004))-.0045
        fl=np.maximum(np.maximum(wall,(np.linalg.norm(np.stack([z-.010,(y-(c[1]-.022))*.86],1),axis=1)-.052)),-(np.linalg.norm(np.stack([z-.004,y-(c[1]-.028)],1),axis=1)-.013))
        fl=np.where(np.sign(x)==flap,fl,1)
        return np.minimum(d,fl)
    m=sdfmesh(f,c-r-[.03,.06,.03],c+r+.02,.0055); return m
def cage():
    rs=[]; fz=sc[2]+sr[2]
    def tube(pts,r=.0042):
        for a,b in zip(pts[:-1],pts[1:]):
            c=trimesh.creation.cylinder(r,segment=[a,b],sections=6); rs.append(c)
    for y in [brow+.004,brow-.045,brow-.082,brow-.115,brow-.148]:
        k=1-max(0,(brow-.09-y))*4
        tube([[ (sr[0]+.022)*k*np.sin(t),y,sc[2]+.02+(sr[2]+.028)*np.cos(t)*(1.02 if y<brow else .98)] for t in np.linspace(-1.35,1.35,13)])
    for x in [-.045,0,.045]:
        tube([[x*(1-max(0,(brow-.09-y))*4),y,sc[2]+.02+(sr[2]+.028)*np.cos(np.arcsin(np.clip(x/(sr[0]+.022),-1,1)))*1.02] for y in np.linspace(brow+.004,brow-.148,7)])
    return trimesh.util.concatenate(rs)
def glove(s,mitt=False):
    h=hand[s]; o,d,n,sd=h['o'],h['d'],h['n'],h['s']; at=lambda a,b,c:o+d*a+n*b+sd*c
    k=1.12 if mitt else 1.
    def f(P):
        q=np.stack([(P-o)@d,(P-o)@n,(P-o)@sd],1)
        # palm pad
        pal=ell(q,np.array([.085,.012,-.004]),np.array([.085,.034,.062])*k)
        r=pal
        fan=[(-.048,-.075),(-.018,-.030),(.013,.014),(.042,.056)]
        for i,(b,t) in enumerate(fan):
            L=[.205,.232,.238,.225][i]*k
            c=np.minimum(caps(q,[.09,.0,b*k],[.165,.012,(b*.4+t*.6)*k],.021*k,.0195*k),caps(q,[.165,.012,(b*.4+t*.6)*k],[L,.055,t*k],.0195*k,.0145*k))
            r=smin(r,c,.010 if not mitt else .03)
        th=np.minimum(caps(q,[.035,.012,.052],[.10,.040,.098*k],.026,.022),caps(q,[.10,.040,.098*k],[.185*k,.070,.108*k],.022,.016))
        r=smin(r,th,.016)
        # web between index and thumb
        w=np.maximum(np.abs(q[:,1]-(.02+.26*np.clip(q[:,0]-.06,0,1)))-.0055,np.maximum(np.abs(q[:,2]-.078*k)-.036,np.abs(q[:,0]-.150)-.055))
        r=np.minimum(r,w)
        cuff=np.maximum(np.abs(np.linalg.norm(q[:,1:]*[1.15,1],axis=1)-.047)-.007,np.abs(q[:,0]-.002)-.030)
        r=smin(r,cuff,.012)
        # scooped pocket
        return np.maximum(r,-(np.linalg.norm((q-[.135,.072,.018])*[.8,1,.85],axis=1)-.050))
    m=sdfmesh(f,o-.30,o+.30,.007); return max(m.split(only_watertight=False),key=lambda x:len(x.faces))
def chestpad(jm):
    m=jm.copy(); c=m.triangles_center; k=(c[:,1]>waist-.0)&(np.abs(c[:,0])<.205)&(c[:,2]>jp['chest'][2]+.012)&(c[:,1]<jp['neck'][1]-.005)
    m=m.submesh([k],append=True); m.merge_vertices(); N=m.vertex_normals.copy(); ribs=.004*np.cos(m.vertices[:,1]*2*np.pi/.062)
    m.vertices=m.vertices+N*(.022+ribs)[:,None]; m=smooth(m,2,.4); return m
def shinpad(pm,s):
    c=pm.triangles_center; k=(np.sign(c[:,0])==np.sign(jp['shin'+s][0]))&(c[:,1]<jp['shin'+s][1]+.085)&(c[:,1]>.10)&(c[:,2]>jp['shin'+s][2]+(-.004))
    m=pm.submesh([k],append=True); m.merge_vertices(); N=m.vertex_normals.copy(); kn=np.exp(-((m.vertices[:,1]-jp['shin'+s][1])/.05)**2)
    m.vertices=m.vertices+N*(.014+.016*kn+.003*np.cos(m.vertices[:,1]*2*np.pi/.07))[:,None]; return m
def bat():
    prof=[(0,0),(.0,.024),(.012,.025),(.022,.0145),(.10,.0125),(.25,.0128),(.40,.0165),(.55,.0255),(.65,.0318),(.80,.033),(.845,.0315),(.86,.022),(.86,0)]
    m=trimesh.creation.revolve([(r,z) for z,r in prof],sections=16); return m

# ---- skin: keep only what the uniform leaves visible ---------------------------------------
sm,u=mesh(G['body']); w=wm[u]; c=sm.triangles_center; bw=w[sm.faces].mean(1)
dom=bw.argmax(1); keep=np.zeros(len(c),bool)
keep|=(dom==B['head'])|(dom==B['neck'])|(c[:,1]>jp['neck'][1]-.075)&(np.abs(c[:,0])<.11)
for s in 'LR':
    a,b=jp['uarm'+s],jp['farm'+s]; n=(b-a)/np.linalg.norm(b-a); keep|=((c-a)@n>np.linalg.norm(b-a)*.62)&(np.sign(c[:,0])==np.sign(a[0]))&(np.abs(c[:,0])>.2)&(c[:,1]>.85)
keep&=~(c[:,1]>brow+.016)
skin=sm.submesh([keep],append=True)
eyes=trimesh.util.concatenate([mesh(G['helper-l-eye'])[0],mesh(G['helper-r-eye'])[0]])
ey=eyes.vertices.mean(0); eyec=[list(mesh(G[g])[0].vertices.mean(0)) for g in('helper-l-eye','helper-r-eye')]
def hairshell():
    m=skin.copy(); P=m.triangles_center; z=P[:,2]-sc[2]; y=P[:,1]
    line=np.interp(z,[-.12,-.05,.0,.02,.05,.10],[sc[1]-.125,sc[1]-.115,sc[1]-.02,sc[1]-.02,sc[1]+.012,sc[1]+.055])
    ear=(np.abs(P[:,0])>sr[0]*.97)&(np.abs(y-(sc[1]-.035))<.035)&(np.abs(z)<.03)
    m=m.submesh([(y>line)&~ear&(y<brow+.002)],append=True); m.merge_vertices(); N=m.vertex_normals.copy()
    m.vertices=m.vertices+N*.005; return smooth(m,2)
jm=jersey(); pm=pants()
def headfocus(m,t):
    # preserve face and hands: decimate head/hands/arms separately
    c=m.triangles_center; hd=c[:,1]>jp['neck'][1]+.02; 
    hn=np.zeros(len(c),bool)
    for s in 'LR': hn|=((c-hand[s]['o'])@hand[s]['d']>-.01)&(np.linalg.norm(c-hand[s]['o'],axis=1)<.28)
    ot=~hd&~hn
    return trimesh.util.concatenate([simp(m.submesh([k],append=True),t*f) for k,f in((hd,.52),(hn,.36),(ot,.12))])
def assemble(q):
    P=[(headfocus(skin,7200*q),'skin'),(simp(eyes,240*max(q,.4)),'eye'),(simp(hairshell(),900*q),'hair'),
       (simp(jm,3400*q),'jersey'),(simp(pm,3200*q),'pants'),(simp(belt(),360*q),'belt')]
    for s in 'LR':
        P.append((simp(under(s),420*q),'under')); sh=simp(shoe(s),900*q); y=sh.triangles_center[:,1]
        P.append((sh.submesh([y>=.022],append=True),'shoe')); P.append((sh.submesh([y<.022],append=True),'sole'))
    return P
blobs=[];man={'bones':[dict(name=b,parent=BONES.index(PARENT[b]) if PARENT[b] else -1,pos=[round(float(x),5) for x in jp[b]]) for b in BONES],
  'regions':R,'meshes':{},'head':dict(c=list(map(float,sc)),r=list(map(float,sr)),brow=float(brow),eyes=[[float(x) for x in e] for e in eyec]),'waist':float(waist),
  'hands':{s:{k:[round(float(x),5) for x in v] for k,v in hand[s].items()} for s in hand}}
off=0
def add(a):
    global off
    b=a.tobytes(); b+=b'\0'*((4-len(b)%4)%4); blobs.append(b); o=off; off+=len(b); return o
def emit(name,parts,skinned):
    PV=[];PN=[];PR=[];PI=[];n=0
    for m,r in parts:
        if len(m.faces)==0: continue
        m=m.copy(); m.merge_vertices(); PV.append(m.vertices);PN.append(m.vertex_normals);PR.append(np.full(len(m.vertices),R[r],np.uint8));PI.append(m.faces+n);n+=len(m.vertices)
    P=np.concatenate(PV);N=np.nan_to_num(np.concatenate(PN));I=np.concatenate(PI).astype(np.uint16 if n<65536 else np.uint32)
    lo,hi=P.min(0),P.max(0); q=np.round((P-lo)/(hi-lo)*65535).astype(np.uint16)
    e=dict(n=n,tris=len(I),lo=lo.tolist(),hi=hi.tolist(),pos=add(np.c_[q,np.zeros(n,np.uint16)].astype(np.uint16)),nrm=add(np.c_[np.round(N*127),np.zeros(n)].astype(np.int8)),reg=add(np.concatenate(PR)),idx=add(I.ravel()))
    if skinned:
        w=weights(P); hy=P[:,1]>jp['neck'][1]+.10; w[hy]=0; w[hy,B['head']]=1
        o=np.argsort(-w,1)[:,:4]; ww=np.take_along_axis(w,o,1); ww/=ww.sum(1,keepdims=True); wi=np.round(ww*255).astype(int); wi[:,0]+=255-wi.sum(1)
        e['si']=add(o.astype(np.uint8)); e['sw']=add(wi.astype(np.uint8))
    man['meshes'][name]=e; print(name,n,len(I))
emit('body0',assemble(1),True); emit('body1',assemble(.36),True); emit('body2',assemble(.12),True)
emit('cap',[(cap(),'cap'),(brim(),'brim')],False)
emit('helmetL',[(simp(helmet(1),1500),'helmet'),(brim(.05,1.0,.010,brow+.002),'helmet')],False)
emit('helmetR',[(simp(helmet(-1),1500),'helmet'),(brim(.05,1.0,.010,brow+.002),'helmet')],False)
emit('mask',[(simp(helmet(0),1300),'helmet'),(cage(),'metal')],False)
for s in 'LR':
    emit('glove'+s,[(simp(glove(s),2200),'leather')],False); emit('mitt'+s,[(simp(glove(s,True),1800),'leather')],False)
    emit('shin'+s,[(simp(shinpad(pm,s),500),'pad')],False)
emit('chestpad',[(simp(chestpad(jm),700),'pad')],False)
emit('bat',[(bat(),'leather')],False)
open(f'{OUT}/player.bin','wb').write(b''.join(blobs)); json.dump(man,open(f'{OUT}/player.json','w'),separators=(',',':'))
print('bytes',off)
