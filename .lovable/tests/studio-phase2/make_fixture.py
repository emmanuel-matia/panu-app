from PIL import Image,ImageDraw,ImageFont
import numpy as np, json,math
from pathlib import Path
D=Path('/tmp/p2-media'); w,h=640,480
rng=np.random.default_rng(42)
# Motif structuré : blocs de texture contrastés, repères et lettres.
a=rng.integers(35,220,(75,95,3),dtype=np.uint8)
im=Image.fromarray(a).resize((760,600),Image.Resampling.BILINEAR)
d=ImageDraw.Draw(im)
for i in range(12):
 x=20+i*60;d.rectangle((x,20,x+15,575),fill=(20,20,30));d.rectangle((20,30+i*47,735,37+i*47),fill=(230,230,240))
d.rectangle((300,220,470,370),fill=(40,40,65));d.text((325,270),'PANU STUDIO',fill=(245,210,50),font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',20) if Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf').exists() else None)
shifts=[]
for i in range(90):
 x=round(17*math.sin(i*.83)+8*math.sin(i*1.7));y=round(12*math.cos(i*.71)+6*math.sin(i*1.4));shifts.append([x,y]);im.crop((60+x,60+y,60+x+w,60+y+h)).save(D/'frames'/f'{i:03d}.png')
(D/'shifts.json').write_text(json.dumps(shifts))
im.crop((60,60,700,540)).save(D/'reference.png')
