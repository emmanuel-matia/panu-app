from pathlib import Path
from PIL import Image
import numpy as np,json
from scipy.signal import fftconvolve
D=Path('/tmp/browser/p2'); ref=np.array(Image.open('/tmp/p2-media/reference.png').convert('L').resize((640,480)),float)
# Recalage par corrélation de phase, sur la zone centrale (le zoom de recadrage est remis à l'échelle de la référence).
def phase(a,b):
 a=a-a.mean();b=b-b.mean();F=np.fft.fft2(a);G=np.fft.fft2(b);C=F*np.conj(G);C/=np.maximum(np.abs(C),1e-9);cc=np.fft.ifft2(C).real
 y,x=np.unravel_index(np.argmax(cc),cc.shape)
 if x>cc.shape[1]//2:x-=cc.shape[1]
 if y>cc.shape[0]//2:y-=cc.shape[0]
 return [float(x),float(y)]
st=json.loads((D/'stab-results.json').read_text());path=np.array(st['path']);r=round(1.6/st['step'])
# Deux moyennes glissantes, comme smoothPath ; STAB_LEVELS fort seconds confirmed in source.
for _ in range(2):path=np.array([path[max(0,i-r):min(len(path),i+r+1)].mean(0) for i in range(len(path))])
fix=np.clip(path-np.array(st['path']),-.13,.13);zoom=1+2*np.max(np.abs(fix))
# retrouver le zoom exact est lu depuis le moteur dans le script ; valeur de secours si absent.
zoom=st.get('zoom',float(zoom)); print('zoom',zoom)
refscaled=Image.open('/tmp/p2-media/reference.png').convert('L').resize((round(640*zoom),round(480*zoom)),Image.Resampling.BILINEAR)
x0=(refscaled.width-640)//2;y0=(refscaled.height-480)//2;rr=np.array(refscaled.crop((x0,y0,x0+640,y0+480)),float)[60:-60,60:-60]
raw=[];corrected=[]
for i,f in enumerate(sorted((D/'stabilized-frames').glob('*.png'))):
 a=np.array(Image.open(f).convert('L').resize((640,480)),float)
 corrected.append(phase(rr,a[60:-60,60:-60]))
 raw.append(phase(ref[60:-60,60:-60],np.array(Image.open(f'/tmp/p2-media/frames/{i:03d}.png').convert('L'),float)[60:-60,60:-60]))
def stats(x):
 d=np.array(x);d-=np.median(d,axis=0);mag=np.linalg.norm(d,axis=1);return {'median':round(float(np.median(mag)),2),'p95':round(float(np.percentile(mag,95)),2),'max':round(float(np.max(mag)),2),'over20':int((mag>20).sum())}
result={'raw':stats(raw),'stabilized':stats(corrected),'zoom':zoom,'frames':len(corrected)}
print(json.dumps(result));(D/'stab-measurements.json').write_text(json.dumps(result,indent=2))
