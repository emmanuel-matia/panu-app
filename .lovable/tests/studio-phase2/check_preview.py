import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
D=Path(__file__).parent
JS='''async()=>{
 const m=id=>globalThis.__rolldown_runtime__.moduleCache.get('src/lib/'+id+'.ts').exports;
 const er=m('editor-rules'),en=m('video-editor-engine'),tr=m('transition-library'),cg=m('color-grade');
 const make=(color)=>{let c=document.createElement('canvas');c.width=640;c.height=480;let cx=c.getContext('2d');cx.fillStyle=color;cx.fillRect(0,0,640,480);return c.toDataURL()};
 const a=make('#dd2020'),b=make('#2044ee'),cv=document.createElement('canvas');cv.setAttribute('aria-label','Transition au curseur');document.body.appendChild(cv);let p={...er.emptyProject('4:3'),quality:480,clips:[{...er.newClip('a',a,'a',4,'photo'),end:2},{...er.newClip('b',b,'b',4,'photo'),end:2,transition:'cube',transitionSeconds:1}]};
 const engine=new en.TimelineEngine(cv,()=>p);engine.watermark=false;
 await engine.preview(2.4);const mid=cv.toDataURL();await engine.preview(3.1);if(cv.toDataURL()===mid)throw Error('Transition au curseur absente');
 let ids=[];
 for(const d of tr.TRANSITIONS){p={...p,clips:[p.clips[0],{...p.clips[1],transition:d.id}]};await engine.preview(2.3);let x=cv.toDataURL();engine.refresh(0);if(x!==cv.toDataURL())throw Error('Rafraîchissement différent '+d.id);ids.push(d.id)}
 engine.compare=1;await engine.preview(2.3);const original=cv.toDataURL();engine.compare=0;await engine.preview(2.3);if(original===cv.toDataURL())throw Error('Comparaison inactive');
 engine.dispose();return {transitions:ids,curveNative:cg.gradeSupported()};
}'''
FALLBACK='''async()=>{
 const m=id=>globalThis.__rolldown_runtime__.moduleCache.get('src/lib/'+id+'.ts').exports;const en=m('video-editor-engine'),er=m('editor-rules'),cg=m('color-grade');
 if(cg.gradeSupported())throw Error('Pas en mode repli');
 const src=document.createElement('canvas');src.width=src.height=200;const sx=src.getContext('2d');sx.fillStyle='#808080';sx.fillRect(0,0,200,200);
 const out=document.createElement('canvas');out.width=out.height=200;const cx=out.getContext('2d',{willReadFrequently:true});
 const base={...er.emptyProject('1:1'),clips:[er.newClip('a','a','a',4,'photo')]};
 const frame=(g)=>{en.drawFrame(cx,{...base,clips:[{...base.clips[0],adjust:{brightness:1,contrast:1,saturation:1,...g}}]},1,{el:src,w:200,h:200},0,1,undefined,{size:{w:200,h:200}});return Array.from(cx.getImageData(90,90,1,1).data)};
 const flat=frame({}),graded=frame({shadows:1,tint:.4,sharpness:.5});if(graded[0]<=flat[0]||graded[1]>=graded[0])throw Error('Repli ne corrige pas les couleurs');
 return {flat,graded,native:cg.gradeSupported()};
}'''
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  for fallback in [False,True]:
   ctx=await signed_in_context(b);page=await ctx.new_page();await page.set_viewport_size({'width':1280,'height':1800});errors=[];page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR',e)))
   page.on('console',lambda m:print('CONSOLE ERROR',m.text[:600]) if m.type=='error' else None)
   if fallback:
    await page.add_init_script('''if(location.hostname==='localhost'){
    Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>4});Object.defineProperty(navigator,'deviceMemory',{get:()=>2});
    const d=Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype,'filter');Object.defineProperty(CanvasRenderingContext2D.prototype,'filter',{get:d.get,set(v){d.set.call(this,v.includes('url(')?'none':v)}});
    }''')
   try:
    await page.goto('http://localhost:8080/creer/montage',wait_until='domcontentloaded');await expect(page.get_by_role('button',name='Importer des vidéos et des photos',exact=True)).to_be_visible()
    result=await page.evaluate(FALLBACK if fallback else JS);print('Repli couleurs' if fallback else 'Aperçu des transitions',json.dumps(result));assert not errors,errors
    (D/('fallback-results.json' if fallback else 'preview-results.json')).write_text(json.dumps(result,indent=2))
   except:
    print('ERRORS',errors);print('URL',page.url);print(await page.locator('body').aria_snapshot());raise
   finally:await ctx.close()
  await b.close()
asyncio.run(main())
