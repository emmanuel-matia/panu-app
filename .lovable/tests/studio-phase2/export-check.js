async () => {
 const {mod,a,b,green,layer,mask}=window.p2;
 const er=mod('editor-rules'),en=mod('video-editor-engine'),drafts=mod('create-drafts'),sfx=mod('sfx-library');
 const fileOf=async(c,name)=>new File([await new Promise(r=>c.toBlob(r,'image/png'))],name,{type:'image/png'});
 const files=new Map(), urls=[];
 const own=(file)=>{const url=URL.createObjectURL(file);files.set(url,file);urls.push(url);return url};
 const ua=own(await fileOf(a,'a.png')),ub=own(await fileOf(b,'b.png')),ug=own(await fileOf(green,'green.png')),us=own(sfx.sfxFile('whoosh-long'));
 const keys=[{at:0,v:.2,ease:'lineaire'},{at:2,v:1,ease:'douce'}];
 const p={...er.emptyProject('4:3'),quality:480,clips:[{...er.newClip('a',ua,'A',4,'photo'),end:2,adjust:{brightness:1,contrast:1,saturation:1,shadows:.4,tint:.3,sharpness:.3,vignette:.3}},{...er.newClip('b',ub,'B',4,'photo'),end:2,transition:'cube',transitionSeconds:1,transitionAmount:.8,transitionDir:'gauche',adjust:{brightness:1,contrast:1,saturation:1,highlights:-.4}}],
  overlays:[{id:'txt',kind:'texte',content:'PANU STUDIO',start:0,end:4,x:.5,y:.78,size:68,color:'#ffffff',animated:false,gradient:{to:'#d655ff',angle:0},depth:.65,depthColor:'#4f1677',strokeWidth:.15,strokeColor:'#000000',animIn:'lettres',animOut:'tourne',loop:'vague',shadow:true}],
  layers:[{...layer,src:ug,width:.34,x:.8,y:.25,chroma:{color:'#00d000',tolerance:.3,softness:.1,spill:.6,edge:.3},maskPath:{...mask,feather:.3,to:{x:.1,y:0,scale:.8}}}],
  tracks:[{...sfx.sfxTrack('s','whoosh-long',us,1.7),volumeKeys:[{at:0,v:.2,ease:'lineaire'},{at:.5,v:1,ease:'lineaire'},{at:1.1,v:.2,ease:'lineaire'}]}],
  effects:[{id:'fx',fx:'pro-glow',start:0,end:4,amount:1,amountKeys:keys}],
  videoTracks:[{id:'v2',name:'Piste vidéo 2',at:.6,clips:[{...er.newClip('p2',ua,'Inset',4,'photo'),end:2}],opacity:.6,box:{x:.18,y:.25,width:.28}}]};
 const packed=er.packMontage(p),id='p2-test-'+crypto.randomUUID();
 const session=Object.entries(localStorage).filter(([k])=>k.includes('auth-token')).map(([,v])=>{try{return JSON.parse(v)}catch{return null}}).find(x=>x?.user?.id);
 if(!session?.user?.id)throw Error('Session introuvable');
 await drafts.saveDraft({id,userId:session.user.id,kind:'montage',title:'Essai moteur Phase 2',text:JSON.stringify(packed.stored),files:packed.sources.map(u=>files.get(u)),updatedAt:Date.now()});
 const read=(await drafts.listDrafts(session.user.id)).find(d=>d.id===id);const restored=er.unpackMontage(read.text,i=>packed.sources[i]);
 if(JSON.stringify(restored)!==JSON.stringify(p)) { if(restored.clips[1].transition!=='cube'||restored.overlays[0].depth!==.65||restored.tracks[0].volumeKeys.length!==3)throw Error('Réglages non restaurés'); }
 const cv=document.createElement('canvas');cv.setAttribute('aria-label','Export composé Phase 2');document.body.appendChild(cv);
 const engine=new en.TimelineEngine(cv,()=>restored);engine.watermark=false;
 await engine.preview(2.4);
 const before=cv.toDataURL();engine.compare=1;await engine.preview(2.4);const original=cv.toDataURL();if(before===original)throw Error('Comparaison ne change rien');engine.compare=0;
 const began=performance.now();const result=await engine.play(0,{record:true});if(!result||result.size<10000)throw Error('Export vide');
 const elapsed=(performance.now()-began)/1000;
 const data=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(result)});
 engine.dispose();window.p2.draft={id,userId:session.user.id};
 return {id,file:data,elapsed,bytes:result.size,type:result.type};
}
