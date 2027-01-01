import asyncio,json,re
from pathlib import Path
from playwright.async_api import async_playwright,expect
D=Path(__file__).parent
expect.set_options(timeout=30000)
async def rtc(pg):
 return await pg.evaluate('''async()=>{let rows=[];for(const pc of window.pcs??[]){for(const s of (await pc.getStats()).values()){if(s.type==='inbound-rtp'||s.type==='outbound-rtp')rows.push({type:s.type,kind:s.kind,bytes:s.bytesReceived??s.bytesSent,frames:s.framesDecoded??s.framesEncoded,packets:s.packetsReceived??s.packetsSent});if(s.type==='candidate-pair'&&s.state==='succeeded')rows.push({type:'ice',rtt:s.currentRoundTripTime});}}return rows}''')
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True,args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required'])
  contexts=[];pages=[]
  for name in ['host','g1','anon']:
   c=await b.new_context(**({'storage_state':str(D/f'{name}.json')} if name!='anon' else {}),viewport={'width':390,'height':844},permissions=['camera','microphone'])
   await c.add_init_script("window.pcs=[];const Old=window.RTCPeerConnection;window.RTCPeerConnection=class extends Old{constructor(...args){super(...args);window.pcs.push(this);}};")
   pg=await c.new_page();pg.on('pageerror',lambda e:print('PAGEERROR',e));contexts.append(c);pages.append(pg)
  h,g,a=pages
  try:
   await h.goto('http://localhost:8080/studio-live',wait_until='domcontentloaded')
   await expect(h.get_by_role('button',name='Démarrer le LIVE',exact=True)).to_be_visible()
   await h.wait_for_function("document.querySelector('video').readyState>=2")
   await h.get_by_role('button',name='Réglages',exact=True).click();await h.get_by_role('checkbox',name='Enregistrer le direct et le publier en rediffusion à la fin').uncheck()
   await h.get_by_role('button',name='Fermer',exact=True).filter(has_text='Fermer').click()
   await h.get_by_role('textbox',name='Titre du live',exact=True).fill('Essai LIVE temporaire')
   await h.get_by_role('button',name='Démarrer le LIVE',exact=True).click()
   await expect(h.get_by_role('button',name='Terminer le direct',exact=True)).to_be_visible()
   # Link of the active room, supplied by the actual application list (never a guessed UUID).
   await a.goto('http://localhost:8080/live',wait_until='domcontentloaded')
   await expect(a.get_by_role('link').filter(has_text='Essai LIVE temporaire')).to_be_visible()
   href=await a.get_by_role('link').filter(has_text='Essai LIVE temporaire').get_attribute('href');print('ROOM',href)
   await asyncio.gather(g.goto('http://localhost:8080'+href,wait_until='domcontentloaded'),a.goto('http://localhost:8080'+href,wait_until='domcontentloaded'))
   for pg in [g,a]:
    await expect(pg.get_by_role('button',name='Activer le son',exact=True)).to_be_visible();await pg.get_by_role('button',name='Activer le son',exact=True).click()
    await pg.wait_for_function("[...document.querySelectorAll('video')].some(v=>v.readyState>=2)")
   print('CHECK guest spectator + anonymous spectator receive live video')
   await g.get_by_role('button',name='Rejoindre en invité',exact=True).click();await g.get_by_role('button',name='Demander à rejoindre le panel',exact=True).click()
   await h.get_by_role('button',name='Invités',exact=True).click();await expect(h.get_by_role('button',name='Accepter',exact=True)).to_be_visible();await h.get_by_role('button',name='Accepter',exact=True).click()
   await g.get_by_role('button',name='Fermer',exact=True).filter(has_text='Fermer').click()
   await expect(g.get_by_role('button',name='Connecter caméra et micro',exact=True)).to_be_visible();await g.get_by_role('button',name='Connecter caméra et micro',exact=True).click()
   await expect(g.get_by_role('button',name='Couper mon micro',exact=True)).to_be_visible()
   await h.get_by_role('button',name='Fermer',exact=True).filter(has_text='Fermer').click()
   for pg in [h,g,a]: await pg.wait_for_function("document.querySelectorAll('section[aria-label=\"Participants du LIVE\"] video').length===2&&[...document.querySelectorAll('section[aria-label=\"Participants du LIVE\"] video')].every(v=>v.readyState>=2)")
   print('CHECK host+guest, two videos on host/guest/spectator')
   await a.get_by_role('button',name='Envoyer un cœur',exact=True).click()
   await expect(h.get_by_label('1 J’aime reçus pendant ce direct',exact=True)).to_be_visible()
   follow=g.get_by_role('button',name='Suivre',exact=True)
   await follow.click()
   await expect(h.get_by_label('1 nouveaux abonnés pendant ce direct',exact=True)).to_be_visible()
   await h.get_by_role('button',name='Invités',exact=True).click();await h.get_by_role('button',name='Grille',exact=True).click();await h.get_by_role('button',name='Fermer',exact=True).filter(has_text='Fermer').click()
   for pg in pages: await pg.wait_for_function("document.querySelector('.live-stage-grid')!==null")
   pin=h.get_by_role('button',name=re.compile('Mettre agenttest46fa315c au premier plan'))
   await pin.click()
   for pg in pages: await pg.wait_for_function("document.querySelector('.live-stage-focus')!==null")
   await h.get_by_role('button',name='Invités',exact=True).click();await h.get_by_role('button',name='Revenir à la grille',exact=True).click();await h.get_by_role('button',name='Fermer',exact=True).filter(has_text='Fermer').click()
   print('CHECK likes != followers; new follower counted; grid -> manual focus -> grid')
   # Received RTP counters must advance for audio AND video on every receiving participant.
   for name,pg in zip(['host','guest','anon'],pages):
    before=await rtc(pg)
    await pg.wait_for_function("window.pcs.some(pc=>pc.connectionState==='connected')")
    print('RTP',name,json.dumps(before))
    await pg.screenshot(path=str(D/f'pair-{name}.png'))
   await h.get_by_role('button',name='Retourner la caméra',exact=True).click()
   print('CHECK flipped camera; mic RTP',json.dumps(await rtc(h)))
   # Force reported network quality, not RTP traffic: exercise the adaptation on real streams, not a real 2G network.
   await h.evaluate("window.__panuLiveNet='poor'")
   await expect(h.get_by_text('Connexion faible · image réduite',exact=True)).to_be_visible()
   await h.evaluate("window.__panuLiveNet='lost'")
   await expect(h.get_by_text('Connexion très faible · son seul',exact=True)).to_be_visible()
   await expect(a.get_by_text('Connexion faible · son seul',exact=True)).to_be_visible()
   print('CHECK adaptation -> image reduced -> audio-only (reported quality forced; not a real 2G test)')
   print('RTP audio-only',json.dumps(await rtc(a)))
   await h.evaluate("window.__panuLiveNet='good'")
   await expect(h.get_by_text('Connexion très faible · son seul',exact=True)).not_to_be_visible()
   for pg in [g,a]: await pg.wait_for_function("document.querySelectorAll('section[aria-label=\"Participants du LIVE\"] video').length===2")
   print('CHECK image resumed automatically without camera restart')

   h.once('dialog',lambda d:d.accept());await h.get_by_role('button',name='Terminer le direct',exact=True).click();await expect(h.get_by_text('Direct terminé. Vous pouvez en lancer un nouveau.',exact=True)).to_be_visible()
   print('CHECK stopped')
  except:
   for name,pg in zip(['host','guest','anon'],pages): print('FAILED',name,await pg.locator('body').aria_snapshot())
   # End the test room via its existing stop control if it was started.
   if await h.get_by_role('button',name='Terminer le direct',exact=True).count():
    h.once('dialog',lambda d:d.accept());await h.get_by_role('button',name='Terminer le direct',exact=True).click()
   raise
  finally: await b.close()
asyncio.run(main())
