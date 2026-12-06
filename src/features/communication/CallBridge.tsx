import { useEffect,useRef,useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Phone,PhoneOff,Mic,MicOff,Video,VideoOff,SwitchCamera,Volume2,VolumeX,Maximize } from 'lucide-react';
import { toast } from 'sonner';
import type { Room } from 'livekit-client';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { listCalls,commandCall,joinCall,heartbeatCall } from '@/lib/communication.functions';
import { activeCall,callDuration } from '@/lib/communication-rules';
import { listDirectConversations } from '@/lib/messages.functions';
import { Button } from '@/components/ui/button';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { PushBridge } from './PushBridge';
export function CallBridge(){
 const {user}=useAuth();const qc=useQueryClient();const list=useServerFn(listCalls),command=useServerFn(commandCall),join=useServerFn(joinCall),heartbeat=useServerFn(heartbeatCall);
 const calls=useQuery({queryKey:['private-calls',user?.id],queryFn:()=>list(),enabled:!!user,refetchInterval:15000});
 const convList=useServerFn(listDirectConversations);const convs=useQuery({queryKey:['direct-conversations',user?.id],queryFn:()=>convList(),enabled:!!user});const unreadRef=useRef<Map<string,number>|null>(null);const ringRef=useRef('');
 const call=calls.data?.find(c=>activeCall(c.status));const roomRef=useRef<Room|null>(null);const remote=useRef<HTMLDivElement>(null),local=useRef<HTMLDivElement>(null),container=useRef<HTMLDivElement>(null);
 const [now,setNow]=useState(0),[mic,setMic]=useState(true),[camera,setCamera]=useState(true),[sound,setSound]=useState(true),[network,setNetwork]=useState('Connexion…'),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{if(!user)return;let timer:ReturnType<typeof setTimeout>|undefined;let subscribed=false;
 const refresh=()=>{clearTimeout(timer);timer=setTimeout(()=>{void qc.invalidateQueries({queryKey:['private-calls']});void qc.invalidateQueries({queryKey:['direct-conversations']});void qc.invalidateQueries({queryKey:['direct-messages']});void qc.invalidateQueries({queryKey:['direct-voices']});},200);};
 const channel=supabase.channel(`communication:${user.id}`,{config:{private:true}}).on('broadcast',{event:'changed'},refresh).subscribe(status=>{if(status==='SUBSCRIBED'){if(subscribed)refresh();subscribed=true;}});
 return()=>{clearTimeout(timer);void supabase.removeChannel(channel);};
 },[user?.id,qc]);
 useEffect(()=>{if(!call)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[call?.id]);
 useEffect(()=>{
 if(!call||call.status==='ringing')return;let disposed=false;let timer:ReturnType<typeof setInterval>|undefined;let room:Room|undefined;setError('');setMic(true);setCamera(call.kind==='video');setSound(true);
 void (async()=>{try{
 const lk=await import('livekit-client');const credentials=await join({data:{id:call.id}});if(disposed)return;
 room=new lk.Room({adaptiveStream:true,dynacast:true,videoCaptureDefaults:{resolution:{width:640,height:360,frameRate:24}}});roomRef.current=room;
 const attach=(track: {attach:()=>HTMLMediaElement})=>{const el=track.attach();el.className='h-full w-full object-contain';el.autoplay=true;remote.current?.append(el);void el.play().catch(()=>setError('Touchez Activer le son pour écouter.'));};
 room.on(lk.RoomEvent.TrackSubscribed,attach);room.on(lk.RoomEvent.TrackUnsubscribed,t=>t.detach().forEach(el=>el.remove()));
 room.on(lk.RoomEvent.Reconnecting,()=>setNetwork('Reconnexion…'));room.on(lk.RoomEvent.Reconnected,()=>setNetwork('Connecté'));room.on(lk.RoomEvent.Disconnected,()=>{if(disposed)return;setNetwork('Reconnexion…');setError('Connexion interrompue. Nouvelle tentative dès le retour d’Internet…');const retry=()=>{if(!disposed)setAttempt(a=>a+1);};if(navigator.onLine)setTimeout(retry,3000);else window.addEventListener('online',retry,{once:true});});
 await room.connect(credentials.url,credentials.token);if(disposed){await room.disconnect();return;}
 await room.localParticipant.setMicrophoneEnabled(true);if(call.kind==='video'){await room.localParticipant.setCameraEnabled(true);const t=room.localParticipant.getTrackPublication(lk.Track.Source.Camera)?.track;if(t){const el=t.attach();el.muted=true;el.className='h-full w-full object-cover';local.current?.replaceChildren(el);}}
 setNetwork('Connecté');timer=setInterval(()=>void heartbeat({data:{id:call.id}}).catch(()=>undefined),5000);await heartbeat({data:{id:call.id}});
 }catch(e){setError(e instanceof Error?e.message:'Caméra ou microphone indisponible');}})();
 return()=>{disposed=true;clearInterval(timer);roomRef.current=null;void room?.disconnect();remote.current?.replaceChildren();local.current?.replaceChildren();};
 },[call?.id,call?.status==='ringing',attempt]);
 useEffect(()=>{if(!call||call.status!=='ringing'||call.callee_id!==user?.id)return;
 let audio:AudioContext|undefined;try{audio=new AudioContext();const beep=()=>{if(!audio||audio.state!=='running')return;const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=440;g.gain.value=.08;o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.3);};beep();const t=setInterval(beep,2000);return()=>{clearInterval(t);void audio?.close();};}catch{return;}
 },[call?.id,call?.status,user?.id]);
 useEffect(()=>{const rows=convs.data;if(!rows)return;const prev=unreadRef.current;const next=new Map(rows.map(r=>[r.conversationId,r.unreadCount]));unreadRef.current=next;if(!prev)return;const open=new URLSearchParams(window.location.search).get('conversation');
 for(const r of rows){if(r.unreadCount>(prev.get(r.conversationId)??0)&&r.conversationId!==open){const text=r.lastBody?.trim()||'Nouveau message vocal ou partage';toast(`Message de ${r.displayName}`,{description:text.slice(0,80)});if(document.visibilityState==='hidden'&&'Notification' in window&&Notification.permission==='granted')new Notification(`PANU · ${r.displayName}`,{body:text.slice(0,80),tag:r.conversationId});}}
 },[convs.data]);
 useEffect(()=>{if(!call||call.status!=='ringing'||call.callee_id!==user?.id||ringRef.current===call.id)return;ringRef.current=call.id;if('Notification' in window&&'serviceWorker' in navigator&&Notification.permission==='granted'&&document.visibilityState==='hidden')void navigator.serviceWorker.getRegistration().then(r=>r?.showNotification(`PANU · Appel ${call.kind==='video'?'vidéo':'audio'}`,{body:'Un appel PANU vous attend.',tag:call.id,requireInteraction:true,data:{callId:call.id}})).catch(()=>undefined);},[call?.id,call?.status,user?.id]);
 if(!call)return <PushBridge/>;
 const incoming=call.callee_id===user?.id&&call.status==='ringing';const seconds=callDuration(call.connected_at,null,now||Date.now());
 async function act(action:'accept'|'decline'|'end'){if(!call)return;try{await command({data:{id:call.id,action}});await qc.invalidateQueries({queryKey:['private-calls']});}catch(e){toast.error(e instanceof Error?e.message:'Action impossible');}}
 async function toggle(kind:'mic'|'camera'){const r=roomRef.current;if(!r)return;try{if(kind==='mic'){await r.localParticipant.setMicrophoneEnabled(!mic);setMic(!mic);}else{await r.localParticipant.setCameraEnabled(!camera);setCamera(!camera);}}catch(e){setError(e instanceof Error?e.message:'Autorisation refusée');}}
 return <><PushBridge/><div ref={container} role="dialog" aria-modal="true" aria-label="Appel PANU" className="fixed inset-0 z-50 flex flex-col bg-background text-foreground p-4">
 <header className="flex items-center justify-between"><span className="font-semibold">PANU · Appel {call.kind==='video'?'vidéo':'audio'}</span><Button variant="ghost" size="icon" aria-label="Plein écran" onClick={()=>void container.current?.requestFullscreen().catch(()=>undefined)}><Maximize/></Button></header>
 <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3"><div ref={remote} className="absolute inset-0 overflow-hidden"/><div className="z-10 flex flex-col items-center gap-2 pointer-events-none"><ProfileAvatar url={call.avatar} alt={call.name} size="lg"/><h2 className="text-xl font-semibold">{call.name}</h2><p>{incoming?'Appel entrant':call.status==='ringing'?'Appel en cours…':call.status==='connected'?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:network}</p></div>{call.kind==='video'&&call.status!=='ringing'?<div ref={local} className="absolute right-0 bottom-2 w-28 aspect-[3/4] overflow-hidden rounded-lg border border-border bg-surface"/>:null}</div>
 {error?<p role="alert" className="py-2 text-sm text-destructive">{error}</p>:null}
 <footer className="flex flex-wrap justify-center gap-3 py-4">{incoming?<><Button onClick={()=>void act('accept')} className="bg-communication text-communication-foreground"><Phone/>Accepter</Button><Button variant="destructive" onClick={()=>void act('decline')}><PhoneOff/>Refuser</Button></>:<>
 {call.status!=='ringing'?<><Button variant="outline" size="icon" aria-label={mic?'Couper le micro':'Activer le micro'} onClick={()=>void toggle('mic')}>{mic?<Mic/>:<MicOff/>}</Button>{call.kind==='video'?<><Button variant="outline" size="icon" aria-label={camera?'Couper la caméra':'Activer la caméra'} onClick={()=>void toggle('camera')}>{camera?<Video/>:<VideoOff/>}</Button><Button variant="outline" size="icon" aria-label="Changer de caméra" onClick={async()=>{try{const lk=await import('livekit-client');const t=roomRef.current?.localParticipant.getTrackPublication(lk.Track.Source.Camera)?.track;if(t instanceof lk.LocalVideoTrack)await t.restartTrack({facingMode:t.mediaStreamTrack.getSettings().facingMode==='environment'?'user':'environment'});}catch{setError('Changement de caméra indisponible.');}}}><SwitchCamera/></Button></>:null}<Button variant="outline" size="icon" aria-label={sound?'Couper le son':'Activer le son'} onClick={()=>{void roomRef.current?.startAudio();remote.current?.querySelectorAll('audio,video').forEach(el=>{(el as HTMLMediaElement).muted=sound;});setSound(!sound);}}>{sound?<Volume2/>:<VolumeX/>}</Button></>:null}<Button variant="destructive" onClick={()=>void act('end')}><PhoneOff/>Terminer</Button></>}</footer>
 </div></>;
}
