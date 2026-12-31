async (fixture) => {
 const {mod}=window.p2,er=mod('editor-rules'),en=mod('video-editor-engine'),ma=mod('motion-analysis');
 const bytes=Uint8Array.from(atob(fixture),c=>c.charCodeAt(0));const file=new File([bytes],'shake.mp4',{type:'video/mp4'});const url=URL.createObjectURL(file);
 const began=performance.now();const measured=await ma.measureShake(url,0,3,()=>{},()=>true);
 if(!measured||measured.path.length<80)throw Error('Analyse vide');
 const elapsed=(performance.now()-began)/1000;
 if(!measured.times?.length)throw Error('Horodatages manquants');
 const p={...er.emptyProject('4:3'),quality:480,clips:[{...er.newClip('s',url,'Secousses',3),stab:{level:'fort',amount:1,from:measured.from,step:measured.step,path:measured.path,times:measured.times}}]};
 const cv=document.createElement('canvas');cv.setAttribute('aria-label','Stabilisation Phase 2');document.body.appendChild(cv);const engine=new en.TimelineEngine(cv,()=>p);engine.watermark=false;
 const frames=[];
 for(let i=0;i<90;i++){await engine.preview(i/30+.014);frames.push(cv.toDataURL('image/png'))}
 const started=performance.now(),out=await engine.play(0,{record:true});if(!out)throw Error('Stabilisation non exportée');
 const data=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(out)});
 engine.dispose();URL.revokeObjectURL(url);
 return {elapsed,exportSeconds:(performance.now()-started)/1000,step:measured.step,times:measured.times,path:measured.path,file:data,frames};
}
