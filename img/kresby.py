"""Štětec, kterým jsou nakreslené všechny obrázky v téhle složce.

Tah je křivka z bodů (x, y, tloušťka). Tloušťka kolísá, okraj je hrubý a barva ke konci tahu vysychá.
"k" je zelená, "r" antuka. Velké kresby se po otevření s #draw samy namalují tah po tahu.
Spuštění: pip install numpy opencv-python-headless potracer && python3 img/kresby.py
"""
import pathlib
import cv2
import numpy as np
import potrace

OUT = pathlib.Path(__file__).parent
GREEN, CLAY = '#01503b', '#c75a19'


def path(m,turd=12,tol=.6):
    pl=potrace.Bitmap((~m.astype(bool))).trace(turdsize=turd,opttolerance=tol,alphamax=1.0)
    f=lambda p:f'{p.x:.0f} {p.y:.0f}'
    out=[]
    for c in pl:
        d='M'+f(c.start_point)
        for s in c.segments:
            d+=('L'+f(s.c)+'L'+f(s.end_point)) if s.is_corner else 'C'+f(s.c1)+' '+f(s.c2)+' '+f(s.end_point)
        out.append(d+'z')
    return ''.join(out)
DRAW={'hero':1.7,'umpire':1.3,'cup':1.3,'shoe':1.0,'band':1.2,'ball':.7}
def painting(T,x0,y0,total):
    """Masky pro obě barvy: osa každého tahu se postupně obtáhne, nakonec se odkryjí i stříkance."""
    w=[]
    for C,_ in T: w.append(max(60.,np.hypot(*np.diff(C[:,:2],axis=0).T).sum())**.6)
    out={'k':'','r':''}; t=0.
    for (C,c),q in zip(T,w):
        d=max(.16,total*q/sum(w)*1.7); i=np.unique(np.linspace(0,len(C)-1,max(4,min(18,len(C)//40))).astype(int)); p=C[i]
        out[c]+=f'<path pathLength="1" stroke-width="{C[:,2].max()*1.9:.0f}" style="animation-duration:{d:.2f}s;animation-delay:{t:.2f}s" d="M'+'L'.join(f'{x-x0:.0f} {y-y0:.0f}' for x,y in p[:,:2])+'"/>'
        t+=total*q/sum(w)
    m=''.join(f'<mask id="m{c}" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">{v}<rect width="100%" height="100%" style="animation-delay:{total:.2f}s"/></mask>' for c,v in out.items())
    css='mask path{fill:none;stroke:#fff;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1 2}mask rect{fill:#fff}@media(prefers-reduced-motion:no-preference){#draw:target .k{mask:url(#mk)}#draw:target .r{mask:url(#mr)}#draw:target mask path{animation:t .3s cubic-bezier(.45,.05,.35,1) both}#draw:target mask rect{animation:s .25s both}}@keyframes t{0%{stroke-dashoffset:1;opacity:0}1%{opacity:1}to{stroke-dashoffset:0}}@keyframes s{from{opacity:0}}'
    return f'<style>{css}</style>{m}'
def svg(K,R,pad=6,green=GREEN,clay=CLAY,turd=12,T=None,total=0):
    ys,xs=np.where(K|R); x0,x1,y0,y1=max(0,xs.min()-pad),xs.max()+pad,max(0,ys.min()-pad),ys.max()+pad
    K=K[y0:y1,x0:x1];R=R[y0:y1,x0:x1];h,w=K.shape
    if total: return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><g id="draw">{painting(T,x0,y0,total)}<path class="r" fill="{clay}" fill-rule="evenodd" d="{path(R,turd)}"/><path class="k" fill="{green}" fill-rule="evenodd" d="{path(K,turd)}"/></g></svg>',w,h
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><path fill="{clay}" fill-rule="evenodd" d="{path(R,turd)}"/><path fill="{green}" fill-rule="evenodd" d="{path(K,turd)}"/></svg>',w,h
def noise1(n,scale,rng):
    k=max(4,int(n/scale)+4); v=rng.normal(size=k); x=np.linspace(0,k-1.001,n); i=np.clip(x.astype(int),0,k-2); f=x-i; f=f*f*(3-2*f)
    return v[i]*(1-f)+v[i+1]*f
def curve(P):
    P=np.array(P,float); 
    if len(P)==2: P=np.array([P[0],(P[0]+P[1])/2,P[1]])
    Q=np.vstack([2*P[0]-P[1],P,2*P[-1]-P[-2]]); out=[]
    for i in range(1,len(Q)-2):
        p0,p1,p2,p3=Q[i-1:i+3]; n=max(8,int(np.hypot(*(p2-p1)[:2])*1.6)); t=np.linspace(0,1,n,endpoint=False)[:,None]
        out.append(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t**2+(-p0+3*p1-3*p2+p3)*t**3))
    return np.vstack(out+[P[-1:]])
class Ink:
    def __init__(s,w,h,seed=1): s.w,s.h=w,h; s.L={'k':np.zeros((h,w),np.float32),'r':np.zeros((h,w),np.float32)}; s.r=np.random.default_rng(seed); s.T=[]
    def stroke(s,P,c='k',dry=.25,rough=1.,wob=.10,blob=(1.1,1.0),spl=0):
        r=s.r; C=curve(P); s.T.append((C,c)); n=len(C); d=np.gradient(C[:,:2],axis=0); L=np.hypot(d[:,0],d[:,1])+1e-6; N=np.c_[-d[:,1]/L,d[:,0]/L]
        W=np.maximum(C[:,2],2)/2; mw=W.max()
        W=W*np.clip(1+1.7*wob*noise1(n,mw*5,r)+wob*.42*noise1(n,mw*1.3,r)+.022*noise1(n,mw*.25,r),.35,1.8)
        t=np.linspace(0,1,n); arc=np.cumsum(L)
        # kapka na začátku a na konci
        for e,b in ((0,blob[0]),(1,blob[1])):
            a=arc if e==0 else arc[-1]-arc; W=W*(1+(b-1)*np.exp(-(a/(mw*1.1))**2))
        ctr=C[:,:2]+N*(noise1(n,mw*5,r)*mw*.15)[:,None]
        m=int(mw*2.6)+4; V=np.linspace(-1,1,m)
        # suché stopy: šum protažený podél tahu
        sc=max(mw*7,60); sl=int(arc[-1]/sc)+3; vb=max(6,int(mw*.55)+3)
        T=cv2.resize(r.normal(size=(sl,vb)).astype(np.float32),(m,n),interpolation=cv2.INTER_CUBIC)
        T2=cv2.resize(r.normal(size=(max(4,int(arc[-1]/(mw*1.6+8))),max(6,m//3))).astype(np.float32),(m,n),interpolation=cv2.INTER_CUBIC)
        F=.72*T+.5*T2
        D=dry*(.25+1.25*np.clip((t-.35)/.65,0,1)**1.3+.35*np.clip(noise1(n,sc*1.3,r),0,2))
        thr=2.0-2.75*D
        g1=.02+.09*np.clip(noise1(n,mw*4,r),0,2); g2=.02+.09*np.clip(noise1(n,mw*4,r),0,2); edge=1-g1*rough*np.abs(noise1(n,4,r)); edge2=1-g2*rough*np.abs(noise1(n,4,r))
        on=(F<thr[:,None]+.5*(1-np.abs(V))[None,:])&(V[None,:]<edge[:,None])&(V[None,:]>-edge2[:,None])
        X=ctr[:,0,None]+N[:,0,None]*V*W[:,None]; Y=ctr[:,1,None]+N[:,1,None]*V*W[:,None]
        A=np.zeros((s.h,s.w),np.float32); xi=np.round(X[on]).astype(int); yi=np.round(Y[on]).astype(int); ok=(xi>=0)&(xi<s.w)&(yi>=0)&(yi<s.h); A[yi[ok],xi[ok]]=1
        # zaoblené konce
        for k,q in ((0,0),(n-1,1)):
            rad=W[k]*.98
            if rad>3:
                a=np.linspace(0,2*np.pi,26,endpoint=False); rr=rad*(1+.10*r.normal(size=26)); p=np.c_[ctr[k,0]+np.cos(a)*rr,ctr[k,1]+np.sin(a)*rr].astype(np.int32)
                if q==0 or dry<.45: cv2.fillPoly(A,[p],1.)
        A=cv2.morphologyEx(A,cv2.MORPH_CLOSE,np.ones((3,3)))
        s.L[c]=np.maximum(s.L[c],A)
        for _ in range(spl):
            k=int(r.uniform(.55,1)*(n-1)); q=ctr[k]+N[k]*r.choice([-1,1])*W[k]*r.uniform(1.2,3.2)+d[k]/L[k]*r.uniform(0,mw*2); s.dot(*q,r.uniform(1.5,max(2.5,mw*.16)),c)
    def dot(s,x,y,rad,c='k',j=.16):
        a=np.linspace(0,2*np.pi,22,endpoint=False); rr=rad*(1+j*s.r.normal(size=22)); cv2.fillPoly(s.L[c],[np.c_[x+np.cos(a)*rr,y+np.sin(a)*rr].astype(np.int32)],1.)
    def loop(s,cx,cy,rx,ry,rot,w,c='r',start=-90,over=18,sweep=360,n=11,wj=.18,j=.02,**k):
        a=np.radians(start+np.linspace(0,sweep+over,n)); th=np.radians(rot); P=[]
        for i,q in enumerate(a):
            e=1+j*s.r.normal(); x,y=rx*np.cos(q)*e,ry*np.sin(q)*e; ww=w*(1+wj*s.r.normal()) if not callable(w) else w(q)
            P.append((cx+x*np.cos(th)-y*np.sin(th),cy+x*np.sin(th)+y*np.cos(th),ww))
        s.stroke(P,c,**k)
    def masks(s,soft=1.6,grain=.13):
        out=[]
        for c in 'kr':
            A=cv2.GaussianBlur(s.L[c],(0,0),soft); g=cv2.GaussianBlur(s.r.normal(size=A.shape).astype(np.float32),(0,0),soft*1.1); g/=g.std()
            out.append(A+grain*g*(A>.02)*(A<.98)>.5)
        return out
    def save(s,name,soft=1.6,turd=10,pad=6):
        K,R=s.masks(soft); R=R&~K|(cv2.dilate((R&~K).astype(np.uint8),np.ones((5,5),np.uint8)).astype(bool)&K)
        v,w,h=svg(K,R,pad,turd=turd,T=s.T,total=DRAW.get(name,0)); v=v.replace('<svg ','<svg preserveAspectRatio="none" ',1) if name in ('stroke','under','ring') else v; open(OUT/f'{name}.svg','w').write(v); return f'{name} {w}x{h} {len(v)//1024}kB'


def hero():
    import math
    s=Ink(1320,1560,21)
    # vzadu menší raketa
    s.loop(330,560,150,350,9,lambda a:46+14*math.sin(a+1),'r',start=-110,over=14,dry=.5,spl=3)
    for P in ([(262,300,9),(250,560,13),(290,830,9)],[(350,250,9),(338,560,13),(372,860,9)],[(210,470,9),(330,440,12),(462,470,9)],[(205,640,9),(330,618,12),(450,650,9)]): s.stroke(P,'k',dry=.6,wob=.2)
    s.stroke([(256,860,34),(330,960,40),(404,1040,46)],dry=.3); s.stroke([(446,820,34),(430,930,40),(410,1050,46)],dry=.3)
    s.stroke([(408,1030,56),(452,1190,62),(520,1420,70)],dry=.42,blob=(1.2,1.25),spl=4)
    # vpředu velká, letí na nás
    s.stroke([(500,130,92),(566,250,74),(640,372,70)],dry=.28,blob=(1.25,1.2),spl=2)
    s.stroke([(474,176,30),(540,150,34),(590,170,26)],dry=.4); s.stroke([(512,262,26),(570,232,32),(622,250,24)],dry=.4)
    s.stroke([(636,360,58),(596,500,46),(560,640,58)],dry=.3); s.stroke([(640,356,60),(760,420,46),(890,430,60)],dry=.3)
    s.stroke([(590,520,36),(680,474,40),(790,430,34)],dry=.45)
    s.loop(850,960,318,520,-19,lambda a:92+34*math.sin(a+.4),'r',start=-128,over=14,dry=.5,wob=.10,spl=7)
    for P in ([(640,690,14),(760,1000,20),(960,1390,13)],[(740,580,14),(880,900,21),(1070,1290,13)],[(860,510,14),(990,780,20),(1140,1130,12)],
              [(600,860,13),(790,760,20),(1010,640,13)],[(630,1080,14),(850,960,22),(1090,840,13)],[(700,1280,13),(900,1180,20),(1130,1050,12)]): s.stroke(P,'k',dry=.62,wob=.22)
    s.loop(1080,210,104,98,0,30,'r',start=-30,over=26,dry=.4,spl=4); s.stroke([(1010,160,16),(1078,214,22),(1064,300,13)],'k',dry=.45)
    print(s.save('hero'))
def umpire():
    s=Ink(1060,1560,4)
    s.stroke([(500,560,30),(530,900,26),(585,1270,30)],dry=.5); s.stroke([(712,565,40),(780,960,34),(880,1360,44)],dry=.4,spl=3)
    s.stroke([(505,1080,26),(660,1040,28),(800,1000,24)],dry=.5); s.stroke([(560,1190,20),(700,1180,24),(836,1180,20)],dry=.55)
    s.stroke([(292,600,52),(250,960,44),(150,1470,56)],dry=.3); s.stroke([(530,640,52),(500,1000,44),(452,1500,56)],dry=.34,spl=3)
    for y,a,b in ((790,268,520),(940,244,506),(1100,220,494),(1270,186,480)): s.stroke([(a,y,32),((a+b)/2,y+20,40),(b,y+10,28)],dry=.42)
    s.stroke([(478,540,40),(468,400,34),(462,240,40)],dry=.3); s.stroke([(706,560,40),(722,410,34),(726,250,40)],dry=.35)
    s.stroke([(424,262,48),(590,252,60),(764,272,46)],'r',dry=.45,spl=3)
    s.stroke([(300,590,34),(286,450,30),(470,404,32)],dry=.35); s.stroke([(528,630,34),(530,486,30),(724,430,32)],dry=.4)
    s.stroke([(276,592,50),(520,646,58),(724,572,48),(480,530,40),(290,586,40)],'r',dry=.36)
    print(s.save('umpire'))
def cup():
    s=Ink(1100,1240,9)
    s.stroke([(300,250,54),(320,430,66),(390,590,60),(540,690,54),(690,590,60),(770,420,66),(790,240,52)],'r',dry=.38,spl=3)
    s.stroke([(270,250,46),(520,290,58),(820,232,44)],'r',dry=.35)
    s.stroke([(300,320,44),(150,300,46),(110,430,44),(190,540,42),(350,560,38)],dry=.3); s.stroke([(790,310,44),(940,270,44),(990,400,42),(900,530,42),(740,560,36)],dry=.4,spl=3)
    s.stroke([(544,690,70),(530,800,56),(548,920,74)],dry=.25); s.stroke([(350,980,70),(540,952,84),(760,985,66)],dry=.35)
    s.loop(530,170,120,116,0,32,'k',start=160,over=0,sweep=222,dry=.35); s.stroke([(470,86,18),(530,160,22),(520,250,14)],'r',dry=.4)
    print(s.save('cup'))
def net():
    s=Ink(2200,760,12)
    s.stroke([(150,110,52),(160,380,58),(150,680,56)],dry=.25); s.stroke([(2060,90,50),(2050,360,58),(2066,690,54)],dry=.3)
    s.stroke([(150,150,46),(640,206,56),(1120,232,60),(1600,204,52),(2060,136,46)],'r',dry=.5,spl=5)
    for y in (280,366,452,540): s.stroke([(165,y-20,10),(640,y+34,14),(1120,y+56,13),(1600,y+30,14),(2050,y-28,9)],dry=.62,wob=.25)
    r=s.r
    for i in range(1,24):
        x=150+i*80+r.normal()*10; u=(x-150)/1910; top=150+330*u*(1-u); s.stroke([(x,top+20,10),(x+r.normal()*8,top+190,14),(x+r.normal()*14,top+400+r.normal()*16,8)],dry=.6,wob=.25)
    s.loop(1380,640,58,54,0,22,'r',start=20,over=20,dry=.25)
    print(s.save('net'))
def shoe():
    s=Ink(1200,800,5)
    s.stroke([(120,610,66),(400,640,80),(760,640,78),(1060,570,60)],'r',dry=.5,spl=5)
    s.stroke([(170,580,50),(140,400,46),(190,250,52),(320,230,44)],dry=.3)
    s.stroke([(330,250,40),(400,120,46),(470,240,40)],dry=.35)
    s.stroke([(450,240,50),(640,370,46),(860,420,50),(1050,530,54)],dry=.4,spl=3)
    for x,y in ((510,300),(590,350),(676,392)): s.stroke([(x-62,y+50,22),(x,y,26),(x+34,y-54,20)],dry=.4)
    s.stroke([(250,470,30),(420,520,44),(620,480,30)],'r',dry=.5)
    print(s.save('shoe'))
def band():
    s=Ink(2600,330,31); r=s.r
    s.stroke([(60,40,34),(70,170,40),(62,300,38)],dry=.25); s.stroke([(2540,34,36),(2530,170,40),(2542,300,36)],dry=.3)
    s.stroke([(62,62,30),(700,98,36),(1300,112,38),(1900,96,34),(2538,54,28)],'r',dry=.5,spl=5)
    for y in (170,232): s.stroke([(76,y-26,7),(700,y+10,10),(1300,y+22,10),(1900,y+8,10),(2526,y-30,6)],dry=.66,wob=.3)
    for i in range(1,42):
        x=60+i*60+r.normal()*9; u=(x-60)/2480; t=70+190*u*(1-u); s.stroke([(x,t+10,7),(x+r.normal()*7,t+100,10),(x+r.normal()*12,t+185+r.normal()*18,5)],dry=.62,wob=.3)
    print(s.save('band',soft=1.3))
def icons():
    def I2(n,f):
        s=Ink(300,300,sum(map(ord,n))); f(s); print(s.save(n,soft=1.3,turd=6,pad=4))
    def racket(s): s.loop(176,112,74,92,28,28,'r',dry=.3); s.stroke([(126,190,26),(84,232,28),(44,278,32)],dry=.25); s.stroke([(150,70,8),(190,160,9)],dry=.4); s.stroke([(120,130,8),(226,96,9)],dry=.4); s.stroke([(196,56,7),(226,130,7)],dry=.4)
    I2('i-racket',racket)
    def ladder(s): 
        s.stroke([(92,24,28),(74,150,26),(50,278,30)],dry=.25); s.stroke([(206,20,28),(220,150,26),(250,278,30)],dry=.28)
        s.stroke([(84,84,20),(150,90,24),(212,82,18)],'r',dry=.3)
        for y,a,b in ((150,76,220),(216,64,234)): s.stroke([(a,y,20),((a+b)/2,y+6,24),(b,y-2,18)],dry=.35)
    I2('i-ladder',ladder)
    def person(s): s.loop(150,84,52,58,0,28,'r',dry=.25); s.stroke([(38,274,30),(62,200,32),(150,176,34),(238,204,32),(262,274,30)],dry=.3)
    I2('i-person',person)
    def plus(s): s.stroke([(150,34,36),(146,150,40),(154,268,34)],dry=.4); s.stroke([(34,156,36),(150,146,40),(268,154,32)],'r',dry=.45)
    I2('i-plus',plus)
    def printer(s): 
        s.stroke([(88,110,22),(86,30,22),(210,34,22),(212,108,22)],dry=.3); s.stroke([(70,214,26),(32,206,26),(34,116,28),(150,110,28),(266,118,28),(264,208,26),(230,214,26)],dry=.3)
        s.stroke([(90,176,22),(86,272,24),(150,276,24),(214,270,24),(210,176,22),(92,178,20)],'r',dry=.35)
    I2('i-print',printer)
    def court(s):
        s.stroke([(60,26,24),(56,150,24),(62,276,24),(150,272,24),(240,276,24),(244,150,24),(238,28,24),(62,30,22)],dry=.35); s.stroke([(24,152,26),(150,146,30),(278,154,24)],'r',dry=.4); s.stroke([(150,96,16),(150,206,16)],dry=.4)
    I2('i-court',court)
    def cupi(s): 
        s.stroke([(84,40,28),(92,120,30),(150,178,28),(208,120,30),(216,38,28)],'r',dry=.3); s.stroke([(80,46,24),(150,54,26),(222,42,22)],'r',dry=.3)
        s.stroke([(80,66,20),(28,70,22),(44,130,20),(98,142,18)],dry=.3); s.stroke([(218,64,20),(274,66,22),(256,130,20),(202,142,18)],dry=.35); s.stroke([(150,180,28),(150,254,28)],dry=.25); s.stroke([(82,264,28),(150,254,34),(222,268,26)],dry=.3)
    I2('i-cup',cupi)
    def key(s): s.loop(98,100,62,60,0,28,'r',dry=.25); s.stroke([(142,144,26),(204,206,28),(268,270,28)],dry=.25); s.stroke([(196,200,22),(232,164,22)],dry=.3); s.stroke([(236,240,20),(268,208,20)],dry=.3)
    I2('i-key',key)
    def bfull(s): s.dot(150,150,112,'k',.05)
    I2('i-hrac',bfull)
    def bhalf(s): s.loop(150,150,96,96,0,32,'k',start=-90,over=10,dry=.1); s.L['k'][:, :150]=np.maximum(s.L['k'][:, :150],(np.hypot(*(np.mgrid[0:300,0:150]-150))<100))
    I2('i-hraten',bhalf)
    def bring(s): s.loop(150,150,96,96,0,32,'k',start=-60,over=14,dry=.15)
    I2('i-kreten',bring)
    s=Ink(420,320,33); s.loop(205,160,150,112,-6,22,'r',start=-120,over=34,dry=.5,j=.03); print(s.save('ring',soft=1.3,turd=5))
    s=Ink(1500,110,8); s.stroke([(30,58,52),(420,46,60),(960,60,56),(1460,50,44)],'r',dry=.62,wob=.08); print(s.save('stroke',soft=1.3,turd=6,pad=0))
    s=Ink(520,70,6); s.stroke([(16,36,24),(180,28,30),(500,38,16)],'r',dry=.5); print(s.save('under',soft=1.2,turd=5,pad=2))
    s=Ink(520,500,14); s.loop(260,250,200,190,0,52,'r',start=-40,over=22,dry=.45,spl=4); s.stroke([(150,96,26),(262,250,34),(226,420,22)],'k',dry=.45); print(s.save('ball'))
if __name__=='__main__':
    from multiprocessing import Pool
    p=Pool(4); [x.get() for x in [p.apply_async(f) for f in (hero,umpire,cup,shoe,icons,band)]]
