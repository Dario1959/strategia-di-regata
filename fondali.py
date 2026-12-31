# Fondali EMODnet in tessere da 2 gradi: 960 x 960 quadretti, sempre il punto meno profondo, un byte per quadretto.
from scipy.ndimage import label
import sys,os,glob,json,zlib,base64,numpy as np,tifffile
da,a=sys.argv[1:3]; os.makedirs(a,exist_ok=True); tot=0
for f in glob.glob(da+'/*.tif'):
    k=os.path.basename(f)[:-4]; o=f'{a}/{k}.json'
    if os.path.exists(a+'/'+k+'.vuota'): continue
    if os.path.exists(o): tot+=os.path.getsize(o); continue
    z=tifffile.TiffFile(f).pages[0].asarray().astype('f4')
    if z.shape!=(1920,1920): print('forma strana',k,z.shape); continue
    z=np.where(np.isfinite(z),z,0).reshape(960,2,960,2).max(axis=(1,3)) # quota piu alta = meno acqua
    m=-z; c=np.where(m<=0,0,np.where(m<20,1+np.floor(m*5),np.where(m<326,101+np.floor((m-20)/2),255))).astype('u1')
    if not c.any(): open(a+'/'+k+'.vuota','w'); continue
    # isolotti: gruppi piccoli e isolati di terra, che spesso mancano nella linea di costa. Valore 254.
    et,n=label(c==0,np.ones((3,3))); gr=np.bincount(et.ravel()); bordo=set(np.unique(np.r_[et[0],et[-1],et[:,0],et[:,-1]]))
    pic=[i for i in range(1,n+1) if gr[i]<200 and i not in bordo]; c[np.isin(et,pic)]=254
    c=c[::-1] # riga 0 a sud
    # differenze orizzontali: si comprime meglio
    d=np.diff(c.astype('i2'),axis=1,prepend=0).astype('u1')
    s='[{"n":960,"z":"'+base64.b64encode(zlib.compress(d.tobytes(),9)).decode()+'"}]'; open(o,'w').write(s); tot+=len(s)
ks=sorted(os.path.basename(x)[:-5] for x in glob.glob(a+'/*.json') if 'indice' not in x)
vu=sorted(os.path.basename(x)[:-6] for x in glob.glob(a+'/*.vuota'))
json.dump([ks,vu],open(a+'/indice.json','w')); print(len(ks),'tessere',round(tot/1e6,1),'MB')
