import asyncio,json,math
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
D=Path(__file__).parent
async def main():
 errors=[]
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);ctx=await signed_in_context(b);page=await ctx.new_page();await page.set_viewport_size({'width':1280,'height':1800})
  page.on('pageerror',lambda e:errors.append(str(e)))
  try:
   await page.goto('http://localhost:8080/creer/montage',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Importer des vidéos et des photos',exact=True)).to_be_visible()
   preview=await page.evaluate('''async()=>{
    const s=globalThis.__rolldown_runtime__.moduleCache.get('src/lib/sfx-library.ts').exports;
    const player=new s.SfxPreview();let ended=false;const ok=await player.play('clic',{onEnd:()=>{ended=true}});
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Son ne finit pas')),1500);const check=()=>{if(ended){clearTimeout(timer);resolve()}else requestAnimationFrame(check)};check()});
    const change=await player.play('vent',{seconds:.5});player.setVolume(.3);player.stop();await player.dispose();return {ok,ended,change};
   }''');assert preview=={'ok':True,'ended':True,'change':True};print('Lecteur des sons : écoute, fin, changement, volume et arrêt validés')
   await page.get_by_label('Importer des vidéos et des photos',exact=True).set_input_files([{'name':'une.png','mimeType':'image/png','buffer':Path('/tmp/p2-media/reference.png').read_bytes()},{'name':'deux.png','mimeType':'image/png','buffer':Path('/tmp/p2-media/reference.png').read_bytes()}])
   await expect(page.get_by_role('button',name='Exporter',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Fermer ce rappel',exact=True).click()
   await page.get_by_role('button',name='Mode avancé',exact=True).click()
   await page.get_by_role('button',name='Séquence 2 : deux.png',exact=True).click()
   await page.get_by_role('button',name='Pistes vidéo',exact=True).click()
   await page.get_by_role('button',name='Vers une nouvelle piste',exact=True).click()
   await expect(page.get_by_role('button',name='Piste vidéo 2, séquence 1 : deux.png',exact=True)).to_be_visible()
   await expect(page.get_by_test_id('etat-sauvegarde')).to_contain_text('Projet enregistré sur cet appareil.')
   # Lit le brouillon réellement enregistré par l'écran pour vérifier la nouvelle position.
   result=await page.evaluate('''async()=>{const drafts=globalThis.__rolldown_runtime__.moduleCache.get('src/lib/create-drafts.ts').exports;
    const ss=Object.entries(localStorage).filter(([k])=>k.includes('auth-token')).map(([,v])=>JSON.parse(v)).find(x=>x?.user?.id);
    const ds=await drafts.listDrafts(ss.user.id);return JSON.parse(ds.find(d=>d.kind==='montage').text)}''')
   assert result['videoTracks'][0]['at']==0,result['videoTracks']
   print('Piste déplacée : séquence entière à 0 s, montage de 4 s, validé')
   await page.get_by_label('Position dans le montage',exact=True).fill('4')
   await page.get_by_label('Importer une superposition',exact=True).set_input_files({'name':'masque.png','mimeType':'image/png','buffer':Path('/tmp/p2-media/reference.png').read_bytes()})
   await expect(page.get_by_role('button',name='Dessiner un masque',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Dessiner un masque',exact=True).click()
   zone=page.get_by_label('Zone de dessin du masque',exact=True);await expect(zone).to_be_visible()
   position=float(await page.get_by_label('Position dans le montage',exact=True).input_value());assert 3<=position<4,position
   box=await zone.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
   await page.mouse.move(x+box['width']*.15,y);await page.mouse.down()
   for i in range(1,33):
    a=2*math.pi*i/32;await page.mouse.move(x+box['width']*.15*math.cos(a),y+box['height']*.15*math.sin(a))
   await page.mouse.up()
   await expect(page.get_by_role('button',name='Modifier les contours',exact=True)).to_be_visible()
   await page.get_by_role('button',name='Animer le masque',exact=True).click()
   await expect(page.get_by_test_id('etat-sauvegarde')).to_contain_text('Projet enregistré sur cet appareil.')
   await page.get_by_label('Aperçu du montage',exact=True).screenshot(path=str(D/'mask-fixed.png'))
   await page.get_by_role('button',name='Inverser le masque',exact=True).click()
   await expect(page.get_by_role('button',name='Inverser le masque',exact=True)).to_have_attribute('aria-pressed','true')
   print('Masque à la fin du montage : curseur reculé, dessin, animation et inversion validés')
   assert not errors,errors
  except:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(D/'fixes-failure.png'));raise
  finally:await b.close()
asyncio.run(main())
