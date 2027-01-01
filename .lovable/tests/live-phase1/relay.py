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
   await c.add_init_script("window.pcs=[];const Old=window.RTCPeerConnection;window.RTCPeerConnection=class extends Old{constructor(...args){super({...args[0],iceTransportPolicy:'relay'});window.pcs.push(this);}setConfiguration(c){return super.setConfiguration({...c,iceTransportPolicy:'relay'})}};")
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
   for name,pg in zip(['host','guest','anon'],pages):
    stats=await rtc(pg);assert any(r['kind']=='audio' and r['bytes']>1000 for r in stats if 'kind' in r)
    ice=await pg.evaluate("async()=>{let rows=[];for(const pc of window.pcs){let stats=await pc.getStats();for(const s of stats.values())if(s.type==='candidate-pair'&&s.state==='succeeded'&&s.nominated){const local=stats.get(s.localCandidateId),remote=stats.get(s.remoteCandidateId);rows.push({local:local?.candidateType,remote:remote?.candidateType,protocol:local?.protocol});}}return rows}")
    print('ICE',name,json.dumps(ice));print('POLICY',await pg.evaluate("window.pcs.map(pc=>({policy:pc.getConfiguration().iceTransportPolicy,servers:pc.getConfiguration().iceServers?.length}))"))
    assert ice and all(i['local']=='relay' for i in ice)
    print('CHECK TURN relay',name,json.dumps(ice))
    audio=await pg.evaluate("async()=>{const el=document.querySelector('audio');if(!el?.srcObject)return null;const ctx=new AudioContext();await ctx.resume();const src=ctx.createMediaStreamSource(el.srcObject),a=ctx.createAnalyser();a.fftSize=512;src.connect(a);const b=new Uint8Array(a.fftSize);const started=performance.now();let max=0;while(performance.now()-started<500){a.getByteTimeDomainData(b);let sum=0;for(const v of b)sum+=(v-128)**2;max=Math.max(max,Math.sqrt(sum/b.length));await new Promise(r=>requestAnimationFrame(r));}src.disconnect();await ctx.close();return max;}")
    assert audio and audio>0.05
    print('CHECK decoded audio signal',name,audio)
   print('CHECK host+guest+anonymous spectator, real relay transmission and decoded audio signal')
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
