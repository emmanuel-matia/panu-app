async () => {
 const mod=(id)=>globalThis.__rolldown_runtime__.moduleCache.get('src/lib/'+id+'.ts').exports;
 const er=mod('editor-rules'), en=mod('video-editor-engine'), tr=mod('transition-library'), cg=mod('color-grade'), ef=mod('effect-engine'), fx=mod('fx-render'), pro=mod('pro-effects'), sfx=mod('sfx-library');
 const assert=(x,msg)=>{if(!x)throw new Error(msg)};
 const W=320,H=240;
 const canvas=(name)=>{const c=document.createElement('canvas');c.width=W;c.height=H;if(name){c.setAttribute('aria-label',name);document.body.appendChild(c)}return c};
 const source=(alt=false)=>{let c=canvas();let x=c.getContext('2d');let g=x.createLinearGradient(0,0,W,H);g.addColorStop(0,alt?'#2244ff':'#e64220');g.addColorStop(.5,alt?'#28ddcc':'#e6c820');g.addColorStop(1,alt?'#aa22cc':'#dd6022');x.fillStyle=g;x.fillRect(0,0,W,H);x.fillStyle=alt?'#f8f8f8':'#161622';x.fillRect(alt?200:30,20,50,90);x.font='bold 40px sans-serif';x.fillText(alt?'B':'A',80,180);return c};
 const a=source(),b=source(true), out=canvas('Banc d’essai du moteur PANU Studio'), ctx=out.getContext('2d',{willReadFrequently:true});
 const pixels=()=>ctx.getImageData(0,0,W,H).data;
 const delta=(x,y)=>{let s=0;for(let i=0;i<x.length;i++)if(i%4!==3)s+=Math.abs(x[i]-y[i]);return s/(x.length*.75)};
 const src=(c)=>({el:c,w:W,h:H});
 const base={...er.emptyProject('4:3'),quality:480,clips:[{...er.newClip('a',a.toDataURL(),'a',4,'photo'),end:2},{...er.newClip('b',b.toDataURL(),'b',4,'photo'),end:2}]};
 function frame(p,t=2.3,prev=a,extra={}){const i=t<2?0:1,l=t<2?t:t-2; en.drawFrame(ctx,p,t,src(i===0?a:b),i,l,prev,{size:{w:W,h:H},...extra});return new Uint8ClampedArray(pixels())}
 const baseline=frame(base);
 const transitions=[];
 for(const d of tr.TRANSITIONS){
  const p={...base,clips:[base.clips[0],{...base.clips[1],transition:d.id,transitionSeconds:1,transitionAmount:.8}]};
  const middle=frame(p,2.4);
  assert(delta(middle,baseline)>.3,'Transition sans rendu '+d.id);
  const end=frame(p,3.01);assert(delta(end,baseline)<.1,'Transition ne finit pas '+d.id);
  if(d.amount){const lo=frame({...p,clips:[p.clips[0],{...p.clips[1],transitionAmount:.2}]},2.3),hi=frame(p,2.3);assert(delta(lo,hi)>.03,'Intensité inactive '+d.id)}
  if(d.dirs.length>1){const x=frame({...p,clips:[p.clips[0],{...p.clips[1],transitionDir:d.dirs[0]}]},2.35);const y=frame({...p,clips:[p.clips[0],{...p.clips[1],transitionDir:d.dirs[1]}]},2.35);assert(delta(x,y)>.05,'Sens inactif '+d.id)}
  transitions.push(d.id);
 }
 const effects=[];
 for(const d of pro.PRO_FX){
  frame(base);assert(fx.drawFx(ctx,d.id,.73,W,H,1,null,'aucun'),'Rendu pro absent '+d.id);const hi=new Uint8ClampedArray(pixels());assert(delta(hi,baseline)>.25,'Effet invisible '+d.id);
  frame(base);fx.drawFx(ctx,d.id,.73,W,H,.2,null,'aucun');assert(delta(hi,pixels())>.1,'Intensité inactive '+d.id);effects.push(d.id);
 }
 const oldEffects=['cine-large','flare','fuites','rayons','bokeh','vhs','vieux-film','glitch-pro','lucioles','confettis','kaleido','duotone','pop-art','flash-photo','rgb','zoom-vivant'];
 for(const id of oldEffects){frame(base);fx.drawFx(ctx,id,.73,W,H,1,null,'aucun');assert(delta(pixels(),baseline)>.1,'Effet existant invisible '+id)}
 const curves=cg.gradeSupported();assert(curves,'Courbes de couleur non prises en charge');
 const colors=[];
 for(const [key,v] of [['tint',1],['shadows',1],['highlights',-1],['sharpness',1],['vignette',1],['brightness',1.4],['contrast',1.4],['saturation',.2],['temperature',1],['exposure',.6]]){
  const p={...base,clips:[base.clips[0],{...base.clips[1],adjust:{...base.clips[1].adjust,[key]:v}}]};const x=frame(p);assert(delta(x,baseline)>.12,'Couleur inactive '+key);colors.push(key);
 }
 const text={id:'txt',kind:'texte',content:'PANU\nSTUDIO',start:0,end:4,x:.5,y:.5,size:130,color:'#ffffff',animated:false,outline:false};
 const textBase=frame({...base,overlays:[text]});
 const texts=[];
 for(const patch of [{gradient:{to:'#d628ff',angle:0}},{strokeColor:'#ff00ff',strokeWidth:.6},{shadowColor:'#ff0000',shadowBlur:.2,shadowX:1,shadowY:1},{glow:'#00ffff'},{depth:1,depthColor:'#aa00ff'},{spacing:.2},{bgColor:'#880044',background:true},{animIn:'lettres',start:2.2},{loop:'vague'},{loop:'arc-en-ciel'},{loop:'tremble'}]){
  const img=frame({...base,overlays:[{...text,...patch}]});assert(delta(img,textBase)>.03,'Habillage inactif '+JSON.stringify(patch));texts.push(Object.keys(patch)[0]);
 }
 const green=canvas();const gx=green.getContext('2d');gx.fillStyle='#00d000';gx.fillRect(0,0,W,H);gx.fillStyle='#ff3333';gx.fillRect(100,70,120,100);
 const layer={id:'green',kind:'photo',src:'green',name:'green',start:0,end:4,x:.5,y:.5,width:1,aspect:W/H,rotation:0,opacity:1,inPoint:0,duration:0,volume:0,chroma:{color:'#00d000',tolerance:.3,softness:.1,spill:.6,edge:.3}};
 const layered={...base,layers:[layer]};const extras={layers:new Map([['green',src(green)]])};const keyed=frame(layered,2.3,a,extras);assert(Math.abs(keyed[3*W*4+8]-baseline[3*W*4+8])<3,'Fond vert encore visible');assert(keyed[(120*W+160)*4]>180,'Sujet du fond vert supprimé');
 const mask={pts:[[.25,.25],[.75,.25],[.75,.75],[.25,.75]],x:0,y:0,scale:1,feather:0};
 const mp={...base,layers:[{...layer,chroma:undefined,maskPath:mask}]};const masked=frame(mp,2.3,a,extras);assert(delta(masked,keyed)>1,'Masque inactif');assert(masked[20*W*4+20*4]===baseline[20*W*4+20*4],'Masque laisse les pixels extérieurs');assert(masked[(120*W+160)*4]>180,'Masque perd la zone intérieure');
 const inverted=frame({...mp,layers:[{...mp.layers[0],maskPath:{...mask,invert:true}}]},2.3,a,extras);assert(inverted[(120*W+160)*4]===baseline[(120*W+160)*4],'Masque inversé ne retire pas le centre');
 const before=frame({...base,clips:[base.clips[0],{...base.clips[1],adjust:{...base.clips[1].adjust,tint:1}}]},2.3,a,{compare:1});assert(delta(before,baseline)<.1,'Comparaison original altérée');
 const decoded=[];const ac=new AudioContext();
 for(const d of sfx.SFX_LIBRARY){const f=sfx.sfxFile(d.id);const buf=await ac.decodeAudioData(await f.arrayBuffer());assert(Math.abs(buf.duration-d.seconds)<.01,'Durée WAV '+d.id);assert(buf.numberOfChannels===1,'Canaux WAV '+d.id);decoded.push(d.id)}
 await ac.close();
 window.p2={mod,base,a,b,out,frame,src,green,layer,mask,ctx,results:{transitions,effects,oldEffects,colors,texts,sounds:decoded,curves,mask:true,chroma:true,compare:true}};
 frame({...base,clips:[base.clips[0],{...base.clips[1],transition:'cube',transitionSeconds:1,adjust:{...base.clips[1].adjust,shadows:.4,tint:.3}}],overlays:[{...text,gradient:{to:'#9933ff'},depth:.5,depthColor:'#6622aa',strokeWidth:.15,loop:'vague'}]},2.45);
 return window.p2.results;
}
