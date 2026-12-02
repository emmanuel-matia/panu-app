import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { createPublicServerClient, createViewerServerClient, signStoragePaths } from './supabase-public.server';
import { cf, closeSession, liveDb, ownStream, authorizedWatch, watchHash, leaveWatch, audienceCounts } from './live.server';
import { validLiveTracks } from './live-rules';
const idInput=z.object({streamId:z.string().uuid()});
const sdp=z.object({type:z.enum(['offer','answer']),sdp:z.string().min(10).max(40000)});
export type LiveSummary={id:string;title:string;status:'live'|'paused'|'ended';startedAt:string;hostId:string;hostUsername:string;hostDisplayName:string;hostAvatarUrl:string|null;coverUrl:string|null;sourceKind:'camera'|'prerecorded';viewersCount:number;totalViews:number};
export const publicLives=createServerFn({method:'GET'}).inputValidator((i:unknown)=>z.object({streamId:z.string().uuid().optional()}).parse(i??{})).handler(async({data}):Promise<LiveSummary[]>=>{
 const db=createPublicServerClient();const {data:rows,error}=await db.rpc('get_live_public',{...(data.streamId?{_id:data.streamId}:{})});
 if(error) throw new Error('Impossible de charger les directs.');
 const avatars=await signStoragePaths('avatars',(rows??[]).map(r=>({path:r.host_avatar_url,ownerId:r.host_id})),600);
 const covers=await signStoragePaths('videos',(rows??[]).map(r=>({path:r.cover_path,ownerId:r.host_id})),600);
 return (rows??[]).map(r=>({id:r.id,title:r.title,status:r.status as LiveSummary['status'],startedAt:r.started_at,hostId:r.host_id,hostUsername:r.host_username,hostDisplayName:r.host_display_name,hostAvatarUrl:avatars.get(r.host_avatar_url??'')??null,coverUrl:covers.get(r.cover_path??'')??null,sourceKind:r.source_kind as LiveSummary['sourceKind'],viewersCount:Number(r.viewers_count),totalViews:Number(r.total_views)}));
});
export const startLive=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>z.object({title:z.string().trim().max(80).default(''),offer:sdp,tracks:z.array(z.object({mid:z.string().min(1).max(10).regex(/^\d+$/),kind:z.enum(['video','audio'])})).min(1).max(2).refine(validLiveTracks),coverPath:z.string().max(300).optional(),sourceKind:z.enum(['camera','prerecorded']).default('camera'),streamId:z.string().uuid().optional()}).parse(i)).handler(async({data,context})=>{
 const {data:profile}=await context.supabase.from('profiles').select('is_locked,deactivated_at').eq('id',context.userId).single();
 if(!profile || profile.deactivated_at || profile.is_locked) throw new Error('Un compte public actif est nécessaire pour diffuser.');
 if(data.coverPath && (!data.coverPath.startsWith(`${context.userId}/`) || data.coverPath.includes('..'))) throw new Error('Miniature non autorisée.');
 const db=await liveDb(); let oldSession:string|null=null;
 if(data.streamId) {const own=await ownStream(data.streamId,context.userId);oldSession=own.stream.cf_session_id;}
 const session=await cf('/sessions/new'); if(!session.sessionId) throw new Error('Session de diffusion indisponible.');
 const sessionId=session.sessionId;const names={video:`v-${crypto.randomUUID()}`,audio:`a-${crypto.randomUUID()}`};
 try {
  const pushed=await cf(`/sessions/${sessionId}/tracks/new`,{sessionDescription:data.offer,tracks:data.tracks.map(t=>({location:'local',mid:t.mid,trackName:names[t.kind]}))});
  if(!pushed.sessionDescription) throw new Error('Connexion vidéo non établie.');
  const values={title:data.title||'Live PANU',cf_session_id:sessionId,video_track:names.video,audio_track:data.tracks.some(t=>t.kind==='audio')?names.audio:null,last_heartbeat_at:new Date().toISOString(),status:'live',cover_path:data.coverPath??null,source_kind:data.sourceKind};
  const result=data.streamId?await db.from('live_streams').update(values).eq('id',data.streamId).eq('host_id',context.userId).select('id').single():await db.from('live_streams').insert({...values,host_id:context.userId}).select('id').single();
  if(result.error || !result.data) throw new Error('Impossible d’enregistrer le direct.');
  await closeSession(oldSession);return {streamId:result.data.id,answer:pushed.sessionDescription};
 } catch(error) {await closeSession(sessionId);throw error;}
});
export const liveHeartbeat=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>idInput.extend({status:z.enum(['live','paused'])}).parse(i)).handler(async({data,context})=>{
 const {db,stream}=await ownStream(data.streamId,context.userId); const counts=await audienceCounts(data.streamId);
 const {error}=await db.from('live_streams').update({status:data.status,last_heartbeat_at:new Date().toISOString(),peak_viewers:Math.max(stream.peak_viewers,counts.viewersCount)}).eq('id',data.streamId);if(error) throw new Error('Statut non enregistré.');return counts;
});
export const endLive=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>idInput.parse(i)).handler(async({data,context})=>{
 const {db,stream}=await ownStream(data.streamId,context.userId);const {error}=await db.from('live_streams').update({status:'ended',ended_at:new Date().toISOString(),panel_open:false}).eq('id',data.streamId);if(error) throw new Error('Arrêt non enregistré.');const {closePanelMembers}=await import('./live-panel.server');await closePanelMembers(data.streamId);await closeSession(stream.cf_session_id);return {ok:true};
});
const watchInput=z.object({watchToken:z.string().regex(/^[a-f0-9]{64}$/)});
export const joinLive=createServerFn({method:'POST'}).inputValidator((i:unknown)=>idInput.parse(i)).handler(async({data})=>{
 const {visitorSession,verifiedPublicUser}=await import('./public-interactions.server');
 const visitor=await visitorSession();const verifiedId=await verifiedPublicUser();
 const viewer=createViewerServerClient();
 const {data:rows}=await viewer.rpc('get_live_public',{_id:data.streamId});
 if(!rows?.some(s=>s.status==='live'||s.status==='paused')) throw new Error('Direct terminé ou accès refusé.');
 const bearer=getRequestHeader('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 const userId=verifiedId;
 const db=await liveDb();const {count:open}=await db.from('live_watch_sessions').select('token_hash',{count:'exact',head:true}).eq('stream_id',data.streamId).eq('visitor_session_id',visitor.id).is('left_at',null).gt('created_at',new Date(Date.now()-60_000).toISOString());if((open??0)>=3) throw new Error('Trop de connexions, réessayez dans un instant.');const {data:s}=await db.from('live_streams').select('cf_session_id,video_track,audio_track').eq('id',data.streamId).single();if(!s?.cf_session_id) throw new Error('Direct indisponible.');
 const session=await cf('/sessions/new');if(!session.sessionId) throw new Error('Session indisponible.');
 const token=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 try {const pulled=await cf(`/sessions/${session.sessionId}/tracks/new`,{tracks:[s.video_track,s.audio_track].filter(Boolean).map(trackName=>({location:'remote',sessionId:s.cf_session_id,trackName}))});if(!pulled.sessionDescription) throw new Error('Flux indisponible.');
 const {error}=await db.from('live_watch_sessions').insert({token_hash:await watchHash(token),stream_id:data.streamId,rtc_session_id:session.sessionId,user_id:userId,visitor_session_id:visitor.id});if(error) throw new Error('Connexion non enregistrée.');
 const {recordLiveView}=await import('./live.server');await recordLiveView(db,data.streamId,userId,visitor.id);
 return {watchToken:token,offer:pulled.sessionDescription};} catch(e){await closeSession(session.sessionId);throw e;}
});
export const liveAnswer=createServerFn({method:'POST'}).inputValidator((i:unknown)=>watchInput.extend({answer:sdp}).parse(i)).handler(async({data})=>{
 const {session}=await authorizedWatch(data.watchToken);
 await cf(`/sessions/${session.rtc_session_id}/renegotiate`,{sessionDescription:data.answer},'PUT');return {ok:true};
});
export const viewerPresence=createServerFn({method:'POST'}).inputValidator((i:unknown)=>watchInput.extend({leave:z.boolean().default(false),playing:z.boolean().default(true)}).parse(i)).handler(async({data})=>{
 if(data.leave){await leaveWatch(data.watchToken);return {ok:true};}
 const {db,hash}=await authorizedWatch(data.watchToken);
 const {error}=await db.from('live_watch_sessions').update({last_seen_at:data.playing?new Date().toISOString():null}).eq('token_hash',hash).is('left_at',null);
 if(error) throw new Error('Présence non enregistrée.');return {ok:true};
});
export const hostAudience=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>idInput.parse(i)).handler(async({data,context})=>{
 await ownStream(data.streamId,context.userId);
 const {data:rows,error}=await context.supabase.rpc('live_host_audience',{_id:data.streamId});if(error) throw new Error('Spectateurs indisponibles.');
 const avatars=await signStoragePaths('avatars',(rows??[]).map(r=>({path:r.avatar_url,ownerId:r.user_id})),60,256);
 const db=await liveDb();
 const {data:visits,error:visitsError}=await db.from('live_view_visits').select('viewer_key,user_id,first_viewed_at').eq('stream_id',data.streamId).order('first_viewed_at',{ascending:false}).limit(100);
 if(visitsError) throw new Error('Arrivées indisponibles.');
 const ids=[...new Set((visits??[]).flatMap(v=>v.user_id?[v.user_id]:[]))];
 const {data:profiles}=ids.length?await db.from('profiles').select('id,display_name').in('id',ids):{data:[]};
 return {...await audienceCounts(data.streamId),users:(rows??[]).map(r=>({id:r.user_id,username:r.username,displayName:r.display_name,avatarUrl:avatars.get(r.avatar_url??'')??null})),arrivals:(visits??[]).map(v=>({key:v.viewer_key,displayName:profiles?.find(p=>p.id===v.user_id)?.display_name??null,at:v.first_viewed_at}))};
});
export const liveComments=createServerFn({method:'GET'}).inputValidator((i:unknown)=>idInput.parse(i)).handler(async({data})=>{
 const {publicCommentRows,verifiedPublicUser,assertPublicTarget}=await import('./public-interactions.server');await assertPublicTarget('live',data.streamId);
 const uid=await verifiedPublicUser();const db=await liveDb();
 const {data:stream}=await db.from('live_streams').select('host_id').eq('id',data.streamId).single();
 const viewer=createViewerServerClient();const {data:staff}=uid?await viewer.rpc('my_staff_role'):{data:null};
 const {data:old}=uid?await viewer.rpc('list_live_comments',{_id:data.streamId}):{data:[]};
 const extra=await publicCommentRows('live',data.streamId);
 return [...(old??[]).map(c=>({...c,canDelete:false})),...extra.map(c=>({id:c.id,body:c.body??'',created_at:c.created_at,username:c.username??'',display_name:c.display_name,canDelete:Boolean(uid&&(c.user_id===uid||stream?.host_id===uid||staff))}))].sort((a,b)=>a.created_at.localeCompare(b.created_at));
});
export const stopReportedLive=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>idInput.parse(i)).handler(async({data,context})=>{
 const {data:staff}=await context.supabase.rpc('my_staff_role');if(!staff) throw new Error('Accès refusé.');const db=await liveDb();const {data:s}=await db.from('live_streams').select('host_id,cf_session_id').eq('id',data.streamId).single();if(!s) throw new Error('Direct introuvable.');const {data:founder}=await context.supabase.rpc('is_founder',{_uid:s.host_id});if(founder && staff!=='founder') throw new Error('Réservé au fondateur.');const {error}=await db.from('live_streams').update({status:'ended',ended_at:new Date().toISOString(),panel_open:false}).eq('id',data.streamId);if(error) throw new Error('Arrêt impossible.');const {closePanelMembers}=await import('./live-panel.server');await closePanelMembers(data.streamId);await closeSession(s.cf_session_id);await db.from('admin_audit_log').insert({actor_id:context.userId,action:'live_stopped',target_user_id:s.host_id,details:{streamId:data.streamId}});return {ok:true};
});
