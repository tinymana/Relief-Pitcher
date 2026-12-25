"""Helpers for reading the CC0 MakeHuman base mesh (see ASSETS.md for sources)."""
import json, os, numpy as np
RAW = os.environ.get('RELIEF_RAW', '/home/claude/raw')
MH = f'{RAW}/mh/makehuman/data'

def load_obj():
    V=[];groups={};g=None
    for l in open(f'{RAW}/base.obj'):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('g '): g=l.split()[1]; groups.setdefault(g,[])
        elif l.startswith('f '): groups[g].append([int(t.split('/')[0])-1 for t in l.split()[1:]])
    return np.array(V),groups

def target(V,rel,w):
    p=f'{MH}/targets/{rel}.target'
    for l in open(p):
        if l[0]=='#' or not l.strip(): continue
        a=l.split(); V[int(a[0])]+=w*np.array([float(a[1]),float(a[2]),float(a[3])])

def tris(faces):
    out=[]
    for f in faces:
        out.append([f[0],f[1],f[2]])
        if len(f)==4: out.append([f[0],f[2],f[3]])
    return np.array(out)

BONES=['hips','spine','chest','neck','head',
 'clavL','uarmL','farmL','handL','thighL','shinL','footL','toeL',
 'clavR','uarmR','farmR','handR','thighR','shinR','footR','toeR']
PARENT={'hips':None,'spine':'hips','chest':'spine','neck':'chest','head':'neck'}
for s in 'LR':
    PARENT.update({f'clav{s}':'chest',f'uarm{s}':f'clav{s}',f'farm{s}':f'uarm{s}',f'hand{s}':f'farm{s}',
                   f'thigh{s}':'hips',f'shin{s}':f'thigh{s}',f'foot{s}':f'shin{s}',f'toe{s}':f'foot{s}'})

def merge_bone(n):
    s=n[-1] if n[-2:] in('.L','.R') else ''
    b=n[:-2] if s else n
    if b in('root','pelvis','spine05'): return 'hips'
    if b in('spine04','spine03'): return 'spine'
    if b in('spine02','spine01','breast'): return 'chest'
    if b.startswith('neck'): return 'neck'
    if b in('clavicle','shoulder01'): return 'clav'+s
    if b.startswith('upperarm'): return 'uarm'+s
    if b.startswith('lowerarm'): return 'farm'+s
    if b.startswith(('wrist','metacarpal','finger')): return 'hand'+s
    if b.startswith('upperleg'): return 'thigh'+s
    if b.startswith('lowerleg'): return 'shin'+s
    if b=='foot': return 'foot'+s
    if b.startswith('toe'): return 'toe'+s
    return 'head'
