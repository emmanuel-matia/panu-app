import { useEffect,useRef,useState,type ReactNode } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Phone,PhoneOff,Mic,MicOff,Video,VideoOff,SwitchCamera,Volume2,VolumeX,Maximize,MoreHorizontal,MonitorUp,UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import type { Room,LocalAudioTrack,LocalVideoTrack } from 'livekit-client';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { listCalls,commandCall,joinCall,heartbeatCall } from '@/lib/communication.functions';
import { activeCall,callDuration,callCamera,callEndNotice } from '@/lib/communication-rules';
import { useSettings } from '@/hooks/useSettings';
import { listDirectConversations } from '@/lib/messages.functions';
import { useAvatarUrl } from '@/components/profile/ProfileAvatar';
import { DropdownMenu,DropdownMenuContent,DropdownMenuItem,DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { PushBridge } from './PushBridge';
import { playMessageTone, startTone } from './ringtones';
import { callReachability } from '@/lib/push.functions';
import { nativeShell,acceptHash } from '@/lib/native-shell';
/** Message clair quand le téléphone refuse la caméra ou le micro. */
function mediaError(e:unknown,video:boolean){const n=e instanceof Error?e.name:'';
 if(n==='NotAllowedError'||n==='SecurityError')return `Autorisez ${video?'la caméra et le micro':'le micro'} pour PANU dans les réglages du téléphone, puis relancez l’appel.`;
 if(n==='NotFoundError'||n==='OverconstrainedError')return video?'Aucune caméra ou aucun micro trouvé sur cet appareil.':'Aucun micro trouvé sur cet appareil.';
 if(n==='NotReadableError'||n==='AbortError')return 'La caméra ou le micro est déjà utilisé par une autre application.';
 return e instanceof Error&&e.message?e.message:'Caméra ou microphone indisponible';}
export function CallBridge(){
 const {user}=useAuth();const qc=useQueryClient();const {prefs}=useSettings();const prefsRef=useRef(prefs);prefsRef.current=prefs;const list=useServerFn(listCalls),command=useServerFn(commandCall),join=useServerFn(joinCall),heartbeat=useServerFn(heartbeatCall);
 const calls=useQuery({queryKey:['private-calls',user?.id],queryFn:()=>list(),enabled:!!user,refetchInterval:15000});
 const convList=useServerFn(listDirectConversations);const convs=useQuery({queryKey:['direct-conversations',user?.id],queryFn:()=>convList(),enabled:!!user});const unreadRef=useRef<Map<string,number>|null>(null);const ringRef=useRef('');
 const call=calls.data?.find(c=>activeCall(c.status));const roomRef=useRef<Room|null>(null);const remote=useRef<HTMLDivElement>(null),local=useRef<HTMLDivElement>(null),container=useRef<HTMLDivElement>(null),audioBox=useRef<HTMLDivElement>(null);
 const [now,setNow]=useState(0),[mic,setMic]=useState(true),[camera,setCamera]=useState(false),[front,setFront]=useState(true),[sound,setSound]=useState(true),[network,setNetwork]=useState('Connexion…'),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[remoteVideo,setRemoteVideo]=useState(false),[sharing,setSharing]=useState(false),[outputs,setOutputs]=useState(0);
 const tracks=useRef<{audio?:LocalAudioTrack;video?:LocalVideoTrack}>({}),published=useRef(new Set<object>()),connected=useRef(false),soundRef=useRef(true);
 const showLocal=(t:LocalVideoTrack)=>{const el=t.attach();el.muted=true;el.setAttribute('playsinline','');el.className='h-full w-full object-cover';local.current?.replaceChildren(el);};
 // Les flux du téléphone sont ouverts dès le lancement de l'appel, puis envoyés quand la communication est établie.
 const publishLocal=async()=>{const r=roomRef.current;if(!r||!connected.current)return;for(const t of [tracks.current.audio,tracks.current.video]){if(!t||published.current.has(t))continue;published.current.add(t);try{await r.localParticipant.publishTrack(t);}catch(e){published.current.delete(t);setError(mediaError(e,t.kind==='video'));}}};
 const mine=!!call&&!!user&&(call.status!=='ringing'||call.caller_id===user.id);
 const avatar=useAvatarUrl(call?.avatar);const canShare=typeof navigator!=='undefined'&&!!navigator.mediaDevices&&'getDisplayMedia' in navigator.mediaDevices;
 useEffect(()=>{if(!user)return;let timer:ReturnType<typeof setTimeout>|undefined;let subscribed=false;
 const refresh=()=>{clearTimeout(timer);timer=setTimeout(()=>{void qc.invalidateQueries({queryKey:['private-calls']});void qc.invalidateQueries({queryKey:['direct-conversations']});void qc.invalidateQueries({queryKey:['direct-messages']});void qc.invalidateQueries({queryKey:['direct-voices']});},200);};
 const channel=supabase.channel(`communication:${user.id}`,{config:{private:true}}).on('broadcast',{event:'changed'},refresh).subscribe(status=>{if(status==='SUBSCRIBED'){if(subscribed)refresh();subscribed=true;}});
 return()=>{clearTimeout(timer);void supabase.removeChannel(channel);};
 },[user?.id,qc]);
 useEffect(()=>{if(!call)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[call?.id]);
 useEffect(()=>{
 if(!call||!mine)return;let disposed=false;const video=call.kind==='video';setError('');setMic(true);setCamera(false);setFront(true);
 void (async()=>{const lk=await import('livekit-client');let made:Awaited<ReturnType<typeof lk.createLocalTracks>>=[];
 try{made=await lk.createLocalTracks({audio:true,video:video&&prefsRef.current.call_camera_on?callCamera(prefsRef.current.call_video_quality):false});}
 catch(e){setError(mediaError(e,video));if(video){try{made=await lk.createLocalTracks({audio:true,video:false});}catch{/* micro refusé aussi : l'appel reste affiché */}}}
 if(disposed){made.forEach(t=>t.stop());return;}
 for(const t of made){if(t instanceof lk.LocalVideoTrack){tracks.current.video=t;showLocal(t);setCamera(true);}else if(t instanceof lk.LocalAudioTrack)tracks.current.audio=t;}
 if(!tracks.current.audio)setMic(false);
 await publishLocal();})();
 return()=>{disposed=true;tracks.current.audio?.stop();tracks.current.video?.stop();tracks.current={};local.current?.replaceChildren();};
 },[call?.id,mine]);
 useEffect(()=>{
 if(!call||call.status==='ringing')return;let disposed=false;let timer:ReturnType<typeof setInterval>|undefined;let room:Room|undefined;soundRef.current=true;setSound(true);setRemoteVideo(false);setSharing(false);
 void (async()=>{try{
 const lk=await import('livekit-client');const credentials=await join({data:{id:call.id}});if(disposed)return;
 room=new lk.Room({adaptiveStream:true,dynacast:true,stopLocalTrackOnUnpublish:false,videoCaptureDefaults:{resolution:callCamera(prefsRef.current.call_video_quality).resolution}});roomRef.current=room;
 const sync=()=>{const any=[...room!.remoteParticipants.values()].some(p=>[...p.videoTrackPublications.values()].some(v=>v.track&&!v.isMuted));setRemoteVideo(any);};
 const attach=(track:{kind:string;attach:()=>HTMLMediaElement})=>{const el=track.attach();el.autoplay=true;if(track.kind==='video'){el.className='h-full w-full object-cover';remote.current?.replaceChildren(el);}else{el.className='hidden';el.muted=!soundRef.current;audioBox.current?.append(el);}void el.play().catch(()=>setError('Touchez le haut-parleur pour écouter.'));sync();};
 room.on(lk.RoomEvent.TrackSubscribed,attach);room.on(lk.RoomEvent.TrackUnsubscribed,t=>{t.detach().forEach(el=>el.remove());sync();});room.on(lk.RoomEvent.TrackMuted,sync);room.on(lk.RoomEvent.TrackUnmuted,sync);
 room.on(lk.RoomEvent.LocalTrackUnpublished,pub=>{if(pub.source===lk.Track.Source.ScreenShare)setSharing(false);});
 room.on(lk.RoomEvent.Reconnecting,()=>setNetwork('Reconnexion…'));room.on(lk.RoomEvent.Reconnected,()=>setNetwork('Connecté'));room.on(lk.RoomEvent.Disconnected,()=>{connected.current=false;published.current.clear();if(disposed)return;setNetwork('Reconnexion…');setError('Connexion interrompue. Nouvelle tentative dès le retour d’Internet…');const retry=()=>{if(!disposed)setAttempt(a=>a+1);};if(navigator.onLine)setTimeout(retry,3000);else window.addEventListener('online',retry,{once:true});});
 await room.connect(credentials.url,credentials.token);if(disposed){await room.disconnect();return;}
 connected.current=true;if(attempt>0)setError('');await publishLocal();void lk.Room.getLocalDevices('audiooutput',false).then(d=>setOutputs(d.length)).catch(()=>undefined);
 setNetwork('Connecté');timer=setInterval(()=>void heartbeat({data:{id:call.id}}).catch(()=>undefined),5000);await heartbeat({data:{id:call.id}});
 }catch(e){setError(e instanceof Error?e.message:'Appel indisponible');}})();
 return()=>{disposed=true;clearInterval(timer);roomRef.current=null;connected.current=false;published.current.clear();void room?.disconnect(false);remote.current?.replaceChildren();audioBox.current?.replaceChildren();};
 },[call?.id,call?.status==='ringing',attempt]);
 useEffect(()=>{if(!call||call.status!=='ringing'||!user)return;
 // Dans l'application Android, la sonnerie du téléphone est jouée par le système : PANU n'ajoute que la vibration.
 const callee=call.callee_id===user.id,shell=callee?nativeShell():null;let done=false;const vibrate=prefsRef.current.call_vibrate;const ringSound=prefsRef.current.call_sound;let stop=startTone(callee?'ring':'ringback',callee?!shell&&ringSound:true,vibrate);
 // Si l'alerte du téléphone n'est pas arrivée (réseau lent, autorisation manquante), PANU ouvert sonne lui-même.
 const check=shell?setTimeout(()=>{void shell.callState({callId:call.id,ringing:true,active:true}).then(r=>{if(!done&&r?.notified===false){stop();stop=startTone('ring',ringSound,vibrate);}}).catch(()=>undefined);},3500):undefined;
 return()=>{done=true;clearTimeout(check);stop();};
 },[call?.id,call?.status,user?.id]);
 const [pendingAccept,setPendingAccept]=useState<string|null>(null);
 useEffect(()=>{
 const fromHash=()=>{const id=acceptHash(window.location.hash);if(!id)return;setPendingAccept(id);history.replaceState(null,'',window.location.pathname+window.location.search);void qc.invalidateQueries({queryKey:['private-calls']});};
 const fromWorker=(e:MessageEvent)=>{const d=e.data as {type?:string;callId?:string}|null;if(d?.type==='panu-accept-call'&&typeof d.callId==='string'){setPendingAccept(d.callId);void qc.invalidateQueries({queryKey:['private-calls']});}};
 fromHash();window.addEventListener('hashchange',fromHash);navigator.serviceWorker?.addEventListener('message',fromWorker);
 return()=>{window.removeEventListener('hashchange',fromHash);navigator.serviceWorker?.removeEventListener('message',fromWorker);};
 },[qc]);
 useEffect(()=>{if(!pendingAccept||!user||!calls.data)return;const target=calls.data.find(c=>c.id===pendingAccept);
 if(target&&target.status==='ringing'&&target.callee_id===user.id){setPendingAccept(null);void command({data:{id:target.id,action:'accept'}}).then(()=>qc.invalidateQueries({queryKey:['private-calls']})).catch(e=>toast.error(e instanceof Error?e.message:'Appel indisponible'));}
 else if(!calls.isFetching){setPendingAccept(null);if(!target||!activeCall(target.status))toast('Cet appel est déjà terminé.');}
 },[pendingAccept,calls.data,calls.isFetching,user?.id]);
 const reachFn=useServerFn(callReachability);const outgoing=!!call&&call.status==='ringing'&&call.caller_id===user?.id;
 const reach=useQuery({queryKey:['call-reach',call?.id],queryFn:()=>reachFn({data:{id:call?.id??''}}),enabled:outgoing,refetchInterval:3000}).data?.reach;
 // Fin d'appel : les deux personnes lisent le même état réel (refusé, sans réponse, manqué, terminé).
 const seen=useRef<{id:string;outgoing:boolean}|null>(null);
 useEffect(()=>{const prev=seen.current;seen.current=call&&user?{id:call.id,outgoing:call.caller_id===user.id}:null;
 if(!prev||call?.id===prev.id)return;const done=calls.data?.find(c=>c.id===prev.id);if(!done||activeCall(done.status))return;
 const notice=callEndNotice(done.status,prev.outgoing,done.name,callDuration(done.connected_at,done.ended_at,Date.now()));if(notice)toast(notice);
 },[call?.id,calls.data,user?.id]);
 const lastCall=useRef('');
 useEffect(()=>{
 const id=call?.id??lastCall.current;if(!id)return;lastCall.current=call?.id??'';const ringing=call?.status==='ringing';
 void nativeShell()?.callState({callId:id,ringing,active:!!call}).catch(()=>undefined);
 if(!ringing&&'serviceWorker' in navigator)void navigator.serviceWorker.getRegistration().then(r=>r?.getNotifications({tag:`call-${id}`})).then(list=>list?.forEach(n=>n.close())).catch(()=>undefined);
 },[call?.id,call?.status]);
 useEffect(()=>{const rows=convs.data;if(!rows)return;const prev=unreadRef.current;const next=new Map(rows.map(r=>[r.conversationId,r.unreadCount]));unreadRef.current=next;if(!prev)return;const open=new URLSearchParams(window.location.search).get('conversation');
 for(const r of rows){if(r.unreadCount>(prev.get(r.conversationId)??0)&&r.conversationId!==open){const text=r.lastBody?.trim()||'Nouveau message vocal ou partage';toast(`Message de ${r.displayName}`,{description:text.slice(0,80)});if(prefsRef.current.message_sound&&!nativeShell()&&document.visibilityState==='visible')playMessageTone();if(document.visibilityState==='hidden'&&'Notification' in window&&Notification.permission==='granted')new Notification(`PANU · ${r.displayName}`,{body:text.slice(0,80),tag:`msg-${r.conversationId}`});}}
 },[convs.data]);
 useEffect(()=>{if(!call||call.status!=='ringing'||call.callee_id!==user?.id||ringRef.current===call.id)return;ringRef.current=call.id;if('Notification' in window&&'serviceWorker' in navigator&&Notification.permission==='granted'&&document.visibilityState==='hidden')void navigator.serviceWorker.getRegistration().then(r=>r?.showNotification(call.name,{body:`Appel ${call.kind==='video'?'vidéo':'audio'} entrant`,icon:'/favicon.png',tag:`call-${call.id}`,requireInteraction:true,data:{type:'incoming-call',callId:call.id,path:'/communication'}})).catch(()=>undefined);},[call?.id,call?.status,user?.id]);
 if(!call)return <PushBridge/>;
 const incoming=call.callee_id===user?.id&&call.status==='ringing';const seconds=callDuration(call.connected_at,null,now||Date.now());
 async function act(action:'accept'|'decline'|'end'){if(!call)return;try{await command({data:{id:call.id,action}});await qc.invalidateQueries({queryKey:['private-calls']});}catch(e){toast.error(e instanceof Error?e.message:'Action impossible');}}
 async function toggle(kind:'mic'|'camera'){try{const lk=await import('livekit-client');
  if(kind==='mic'){const t=tracks.current.audio;if(!t){tracks.current.audio=await lk.createLocalAudioTrack();setMic(true);await publishLocal();}else{if(mic)await t.mute();else await t.unmute();setMic(!mic);}}
  else{const t=tracks.current.video;if(!t){const made=await lk.createLocalVideoTrack(callCamera(prefsRef.current.call_video_quality));tracks.current.video=made;showLocal(made);setFront(true);setCamera(true);await publishLocal();}else{if(camera)await t.mute();else await t.unmute();setCamera(!camera);}}
  setError('');}catch(e){setError(mediaError(e,kind==='camera'));}}
 async function flip(){const t=tracks.current.video;if(!t)return;try{await t.restartTrack({facingMode:front?'environment':'user'});setFront(!front);}catch{setError('Changement de caméra indisponible.');}}
 async function speaker(){const r=roomRef.current;if(r)void r.startAudio();
  if(r&&outputs>1){try{const lk=await import('livekit-client');const devs=await lk.Room.getLocalDevices('audiooutput',false);const cur=r.getActiveDevice('audiooutput');const idx=devs.findIndex(d=>d.deviceId===cur);const next=devs[(idx+1)%devs.length];if(next){await r.switchActiveDevice('audiooutput',next.deviceId);toast(`Sortie audio : ${next.label||'autre appareil'}`);}return;}catch{/* repli : couper le son */}}
  soundRef.current=!sound;audioBox.current?.querySelectorAll('audio').forEach(el=>{el.muted=!soundRef.current;});setSound(!sound);}
 async function share(){const r=roomRef.current;if(!r)return;try{await r.localParticipant.setScreenShareEnabled(!sharing);setSharing(!sharing);}catch(e){setError(e instanceof Error?e.message:'Partage d’écran refusé');}}
 const live=call.status!=='ringing';const ready=live||outgoing;const videoMode=camera||remoteVideo;const time=`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
 const state=incoming?`Appel ${call.kind==='video'?'vidéo':'audio'} entrant`:call.status==='ringing'?(reach==='ringing'?'Ça sonne…':'Appel…'):call.status==='connected'?(network==='Connecté'?time:network):network;
 const Ctl=({label,on=true,onClick,children,disabled}:{label:string;on?:boolean;onClick:()=>void;children:ReactNode;disabled?:boolean})=><button type="button" aria-label={label} aria-pressed={on} disabled={disabled} onClick={onClick} className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full transition disabled:opacity-40 ${on?'bg-white/15 text-white':'bg-white text-slate-900'}`}>{children}</button>;
 const Avatar=({big}:{big?:boolean})=>avatar.data?<img src={avatar.data} alt={call.name} className={big?'h-40 w-40 rounded-full object-cover ring-4 ring-primary/40 shadow-2xl':'h-full w-full object-cover'}/>:<div className={`flex items-center justify-center rounded-full bg-primary/30 font-semibold text-white ${big?'h-40 w-40 text-5xl':'h-full w-full text-2xl'}`}>{call.name.slice(0,1).toUpperCase()}</div>;
 return <><PushBridge/><div ref={container} role="dialog" aria-modal="true" aria-label="Appel PANU" className="fixed inset-0 z-50 overflow-hidden bg-[radial-gradient(ellipse_at_top,oklch(0.32_0.12_275),oklch(0.14_0.04_265)_70%)] text-white">
 <div ref={audioBox} className="hidden"/>
 <div ref={remote} className={`absolute inset-0 bg-black ${remoteVideo?'':'hidden'}`}/>
 {videoMode?null:avatar.data?<img src={avatar.data} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-2xl"/>:null}
 <div data-testid="call-self" className={camera?(remoteVideo?'absolute right-3 bottom-32 z-20 aspect-[3/4] w-28 overflow-hidden rounded-2xl border-2 border-white/30 bg-slate-900 shadow-xl sm:w-36':'absolute inset-0 bg-black'):'hidden'}><div ref={local} className={`h-full w-full ${front?'[&>video]:-scale-x-100':''}`}/></div>
 <header className="relative z-10 flex items-start justify-between gap-2 bg-linear-to-b from-black/70 to-transparent px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-8">
  <div className="min-w-0"><p className="text-xs font-medium tracking-wide text-white/70">🔒 PANU · Appel {call.kind==='video'?'vidéo':'audio'} privé</p>{videoMode?<><h2 className="truncate text-lg font-semibold">{call.name}</h2><p className="text-sm text-white/80" aria-live="polite">{state}</p></>:null}</div>
  <button type="button" aria-label="Plein écran" className="shrink-0 rounded-full p-2 hover:bg-white/10" onClick={()=>void container.current?.requestFullscreen().catch(()=>undefined)}><Maximize className="h-5 w-5"/></button>
 </header>
 {camera?<button type="button" aria-label="Basculer entre la caméra avant et arrière" onClick={()=>void flip()} className="absolute right-4 top-[max(5.5rem,calc(env(safe-area-inset-top)+4.5rem))] z-20 flex h-12 w-12 items-center justify-center rounded-full bg-slate-950/70 text-white shadow-lg backdrop-blur"><SwitchCamera/></button>:null}
 {videoMode?null:<div className="relative z-10 flex flex-col items-center gap-3 px-6 pt-[12vh] text-center"><Avatar big/><h2 className="text-2xl font-semibold">{call.name}</h2><p className="text-base text-white/80" aria-live="polite">{state}</p></div>}
 {outgoing&&reach==='none'?<p className="absolute inset-x-6 bottom-36 z-10 rounded-xl bg-slate-950/60 px-3 py-2 text-center text-sm text-white/85 backdrop-blur">{call.name} n’a pas encore autorisé la sonnerie sur son téléphone : l’appel s’affichera seulement si PANU est ouvert.</p>:null}
 {error?<p role="alert" className="absolute inset-x-4 top-[max(9.5rem,calc(env(safe-area-inset-top)+8.5rem))] z-30 rounded-xl bg-destructive/90 px-3 py-2 text-center text-sm">{error}</p>:null}
 <footer className="absolute inset-x-0 bottom-0 z-20 px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
  {incoming?<div className="mx-auto flex max-w-sm justify-around pb-8"><div className="flex flex-col items-center gap-2"><button type="button" aria-label="Refuser" onClick={()=>void act('decline')} className="flex h-16 w-16 items-center justify-center rounded-full bg-destructive"><PhoneOff/></button><span className="text-sm">Refuser</span></div><div className="flex flex-col items-center gap-2"><button type="button" aria-label="Accepter" onClick={()=>void act('accept')} className="flex h-16 w-16 animate-pulse items-center justify-center rounded-full bg-communication text-communication-foreground">{call.kind==='video'?<Video/>:<Phone/>}</button><span className="text-sm">Accepter</span></div></div>:
  <div className="mx-auto max-w-md rounded-[2rem] border border-white/10 bg-slate-950/70 p-3 shadow-2xl backdrop-blur-xl">
   <div className="flex items-center justify-between gap-1">
    <DropdownMenu><DropdownMenuTrigger asChild><button type="button" aria-label="Plus d’options" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/15"><MoreHorizontal/></button></DropdownMenuTrigger>
     <DropdownMenuContent align="start" side="top">
      <DropdownMenuItem disabled><UserPlus/>Ajouter un participant (appels à deux pour l’instant)</DropdownMenuItem>
      {canShare?<DropdownMenuItem disabled={!live} onSelect={()=>void share()}><MonitorUp/>{sharing?'Arrêter le partage d’écran':'Partager l’écran'}</DropdownMenuItem>:null}
      <DropdownMenuItem onSelect={()=>void container.current?.requestFullscreen().catch(()=>undefined)}><Maximize/>Plein écran</DropdownMenuItem>
     </DropdownMenuContent></DropdownMenu>
    <Ctl label={outputs>1?'Haut-parleur : changer de sortie audio':sound?'Haut-parleur : couper le son':'Haut-parleur : réactiver le son'} on={sound} onClick={()=>void speaker()}>{sound?<Volume2/>:<VolumeX/>}</Ctl>
    <Ctl label={camera?'Désactiver la caméra':'Activer la caméra'} on={!camera} onClick={()=>void toggle('camera')} disabled={!ready}>{camera?<Video/>:<VideoOff/>}</Ctl>
    <Ctl label={mic?'Couper le micro':'Activer le micro'} on={mic} onClick={()=>void toggle('mic')} disabled={!ready}>{mic?<Mic/>:<MicOff/>}</Ctl>
    <button type="button" aria-label="Terminer l’appel" onClick={()=>void act('end')} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-destructive text-white"><PhoneOff/></button>
   </div>
  </div>}
 </footer>
 </div></>;
}
