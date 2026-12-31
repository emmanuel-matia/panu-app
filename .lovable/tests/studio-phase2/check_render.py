import asyncio,json,base64
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
D=Path(__file__).parent
async def main():
 errors=[]
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  ctx=await signed_in_context(b)
  page=await ctx.new_page();await page.set_viewport_size({'width':1280,'height':1800})
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('response',lambda r:errors.append(f'HTTP {r.status} {r.url}') if r.status>=400 and urlsplit(r.url).netloc=='localhost:8080' and not(r.status==504 and '/node_modules/.vite/' in r.url) else None)
  page.on('requestfailed',lambda r:errors.append(f'REQ {r.url} {r.failure}') if 'ERR_ABORTED' not in (r.failure or '') and urlsplit(r.url).netloc=='localhost:8080' else None)
  try:
   await page.goto('http://localhost:8080/creer/montage',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Importer des vidéos et des photos',exact=True)).to_be_visible()
   result=await page.evaluate((D/'render-check.js').read_text())
   print(json.dumps(result,ensure_ascii=False))
   (D/'render-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
   await page.get_by_label('Banc d’essai du moteur PANU Studio',exact=True).screenshot(path=str(D/'render.png'))
   print('Rendu individuel validé')
   exp=await page.evaluate((D/'export-check.js').read_text())
   (D/'composed.webm').write_bytes(base64.b64decode(exp.pop('file').split(',')[1]))
   print('Export composé :',json.dumps(exp))
   (D/'export-results.json').write_text(json.dumps(exp,indent=2))
   # Réouverture dans l'écran existant (sans ajouter de commandes phase 2).
   await page.goto('http://localhost:8080/creer/montage?projet='+exp['id'],wait_until='domcontentloaded')
   await expect(page.get_by_label('Nom du projet',exact=True)).to_have_value('Essai moteur Phase 2')
   await expect(page.get_by_test_id('etat-sauvegarde')).to_contain_text('Projet enregistré sur cet appareil.')
   await page.get_by_label('Position dans le montage',exact=True).fill('2.4')
   await expect(page.get_by_test_id('temps')).to_contain_text('00:02')
   await page.get_by_label('Aperçu du montage',exact=True).screenshot(path=str(D/'reopened.png'))
   print('Réouverture du projet dans le Studio : validée')
   # Le banc de test se réinstalle après la navigation (il n'est pas un écran ajouté au projet).
   await page.goto('http://localhost:8080/creer/montage',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='Importer des vidéos et des photos',exact=True)).to_be_visible()
   await page.evaluate((D/'render-check.js').read_text())
   stab=await page.evaluate((D/'stab-check.js').read_text(),base64.b64encode(Path('/tmp/p2-media/shake.mp4').read_bytes()).decode())
   (D/'stabilized.webm').write_bytes(base64.b64decode(stab.pop('file').split(',')[1]))
   frames=D/'stabilized-frames';frames.mkdir(exist_ok=True)
   for i,data in enumerate(stab.pop('frames')):(frames/f'{i:03d}.png').write_bytes(base64.b64decode(data.split(',')[1]))
   (D/'stab-results.json').write_text(json.dumps(stab,indent=2))
   print('Stabilisation :',stab['elapsed'],'s analyse,',stab['exportSeconds'],'s export')
   assert not errors,errors
  except:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(D/'failure.png'));raise
  finally:await b.close()
asyncio.run(main())
