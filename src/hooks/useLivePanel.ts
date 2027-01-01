import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { panelState, panelCommand, panelPublish, panelHeartbeat } from '@/lib/live-panel.functions';
import { toast } from 'sonner';
import type { PanelAction } from '@/lib/live-panel-rules';
import type { LiveRoom } from './useLiveRoom';

/** Panel seats and commands; media goes through the shared LiveKit room of the live. */
export function useLivePanel(streamId: string | null, userId: string | undefined, host = false, room?: LiveRoom) {
 const get=useServerFn(panelState),command=useServerFn(panelCommand),publish=useServerFn(panelPublish),beat=useServerFn(panelHeartbeat);
 const q=useQuery({queryKey:['live-panel',streamId,userId],enabled:Boolean(streamId&&userId),queryFn:()=>streamId?get({data:{streamId}}):Promise.resolve(null),refetchInterval:3000});
 const [error,setError]=useState(''),[connected,setConnected]=useState(false),[preparing,setPreparing]=useState(false);
 const mine=q.data?.members.find(m=>m.userId===userId);
 async function act(action:PanelAction,targetId?:string,extra:{muted?:boolean;layout?:'grid'|'panel';capacity?:number}={}) {
  if(!streamId)return false;setError('');
  try{await command({data:{streamId,action,...(targetId?{targetId}:{}),...extra}});await q.refetch();if(action==='leave'||action==='close')await release();return true;}
  catch(e){setError(e instanceof Error?e.message:'Action panel impossible.');return false;}
 }
 async function release(){setConnected(false);setPreparing(false);if(!host)await room?.disableDevices();}
 /** Guest: camera + mic join the same LiveKit room once the server has granted publish rights. */
 async function join(){
  if(!streamId||!room||host)return;setError('');setPreparing(true);
  try{await room.enableDevices();await publish({data:{streamId}});setConnected(true);void q.refetch();}
  catch(e){setError(e instanceof Error?(/Permission|NotAllowed/i.test(e.name+e.message)?'Autorisez la caméra et le micro pour rejoindre le panel.':e.message):'Connexion au panel impossible.');await room.disableDevices();}
  finally{setPreparing(false);}
 }
 const recovery = useRef(false);
 // Après une nouvelle connexion complète du spectateur, l'invité accepté récupère ses appareils ;
 // une simple reprise LiveKit garde déjà ses pistes et ne doit jamais rouvrir la caméra.
 useEffect(()=>{
  if(host||!connected||room?.state!=='connected'||mine?.status!=='connected'||recovery.current||preparing)return;
  const own=room.tiles.find(t=>t.isLocal);
  if(!own||own.audio||own.video||mine.muted||mine.cameraOff)return;
  recovery.current=true;
  void join().finally(()=>{recovery.current=false;});
 },[room?.state,room?.tiles,host,connected,mine?.status,mine?.muted,mine?.cameraOff,preparing]); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(!q.data||host)return;if((!q.data.open||['removed','rejected','left','expired'].includes(mine?.status??''))&&connected)void release();},[q.data?.open,mine?.status]); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{if(!streamId||!connected)return;const t=setInterval(()=>void beat({data:{streamId}}).catch(e=>setError(e instanceof Error?e.message:'Présence perdue.')),10000);return()=>clearInterval(t);},[streamId,connected,beat]);
 useEffect(()=>{
  if(!userId||!streamId)return;
  // The single private doorbell subscription lives in LiveInviteBridge; it re-dispatches here.
  const on=()=>{void q.refetch();};window.addEventListener('panu-panel-changed',on);
  return()=>window.removeEventListener('panu-panel-changed',on);
 },[streamId,userId]); // eslint-disable-line react-hooks/exhaustive-deps
 const oldStatuses=useRef(new Map<string,string>());
 useEffect(()=>{if(!host||!q.data)return;for(const m of q.data.members){const old=oldStatuses.current.get(m.userId);if(old&&old!==m.status&&['accepted','rejected','expired','connected'].includes(m.status))toast(`${m.displayName} : ${m.status==='accepted'?'invitation acceptée':m.status==='connected'?'a rejoint le panel':m.status==='expired'?'invitation expirée':'invitation refusée'}`);oldStatuses.current.set(m.userId,m.status);}},[host,q.data]);
 return {data:q.data,mine,error,act,join,release,preparing,connected,loading:q.isFetching};
}
