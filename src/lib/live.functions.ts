import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { createPublicServerClient, createViewerServerClient, signStoragePaths } from './supabase-public.server';
import { closeSession, liveDb, ownStream, authorizedWatch, watchHash, leaveWatch, audienceCounts } from './live.server';
import { liveDetailsSchema } from './live-control-rules';
const idInput=z.object({streamId:z.string().uuid()});
export type LiveSummary={id:string;title:string;status:'live'|'paused'|'ended';startedAt:string;hostId:string;hostUsername:string;hostDisplayName:string;hostAvatarUrl:string|null;coverUrl:string|null;sourceKind:'camera'|'prerecorded';viewersCount:number;totalViews:number};
export const publicLives=createServerFn({method:'GET'}).inputValidator((i:unknown)=>z.object({streamId:z.string().uuid().optional()}).parse(i??{})).handler(async({data}):Promise<LiveSummary[]>=>{
 const db=createPublicServerClient();const {data:rows,error}=await db.rpc('get_live_public',{...(data.streamId?{_id:data.streamId}:{})});
 if(error) throw new Error('Impossible de charger les directs.');
 const avatars=await signStoragePaths('avatars',(rows??[]).map(r=>({path:r.host_avatar_url,ownerId:r.host_id})),600);
 const covers=await signStoragePaths('videos',(rows??[]).map(r=>({path:r.cover_path,ownerId:r.host_id})),600);
 return (rows??[]).map(r=>({id:r.id,title:r.title,status:r.status as LiveSummary['status'],startedAt:r.started_at,hostId:r.host_id,hostUsername:r.host_username,hostDisplayName:r.host_display_name,hostAvatarUrl:avatars.get(r.host_avatar_url??'')??null,coverUrl:covers.get(r.cover_path??'')??null,sourceKind:r.source_kind as LiveSummary['sourceKind'],viewersCount:Number(r.viewers_count),totalViews:Number(r.total_views)}));
});
export const startLive=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>liveDetailsSchema.extend({coverPath:z.string().max(300).optional(),sourceKind:z.enum(['camera','prerecorded']).default('camera'),streamId:z.string().uuid().optional()}).parse(i)).handler(async({data,context})=>{
 const {data:profile}=await context.supabase.from('profiles').select('is_locked,deactivated_at,display_name,username').eq('id',context.userId).single();
 if(!profile || profile.deactivated_at || profile.is_locked) throw new Error('Un compte public actif est nécessaire pour diffuser.');
 if(data.coverPath && (!data.coverPath.startsWith(`${context.userId}/`) || data.coverPath.includes('..'))) throw new Error('Miniature non autorisée.');
 const db=await liveDb();
 let scheduled=false;
 if(data.streamId) {const {data:existing}=await db.from('live_streams').select('host_id,status,scheduled_at,ended_at').eq('id',data.streamId).single();if(!existing||existing.host_id!==context.userId)throw new Error('Direct non autorisé.');scheduled=Boolean(existing.scheduled_at&&!existing.ended_at);if(!scheduled)await ownStream(data.streamId,context.userId);}
 const now=new Date().toISOString();
 const values={title:data.title,description:data.description,category:data.category,cf_session_id:null,video_track:null,audio_track:null,last_heartbeat_at:now,status:'live',source_kind:data.sourceKind,...(scheduled?{scheduled_at:null,started_at:now,panel_open:true}:{}),...(data.coverPath?{cover_path:data.coverPath}:{})};
 const result=data.streamId?await db.from('live_streams').update(values).eq('id',data.streamId).eq('host_id',context.userId).select('id,started_at').single():await db.from('live_streams').insert({...values,host_id:context.userId}).select('id,started_at').single();
 if(result.error || !result.data) throw new Error('Impossible d’enregistrer le direct.');
 const lk=await import('./livekit.server');const room=lk.liveRoomName(result.data.id);
 try{await lk.ensureRoom(room);}catch{await db.from('live_streams').update({status:'ended',ended_at:new Date().toISOString()}).eq('id',result.data.id);throw new Error('Salle LiveKit indisponible. Réessayez.');}
 const token=await lk.mintToken({room,identity:context.userId,name:profile.display_name||profile.username||'Hôte PANU',grant:{publish:true,data:true}});
 return {streamId:result.data.id,startedAt:result.data.started_at??now,url:lk.liveKitUrl(),token};
});
/** La miniature est envoyée après le démarrage, pour qu'une connexion lente ne retarde pas le direct. */
export const setLiveCover=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>idInput.extend({coverPath:z.string().min(1).max(300)}).parse(i)).handler(async({data,context})=>{
 if(!data.coverPath.startsWith(`${context.userId}/`)||data.coverPath.includes('..')) throw new Error('Miniature non autorisée.');
 const {db}=await ownStream(data.streamId,context.userId);
 const {error}=await db.from('live_streams').update({cover_path:data.coverPath}).eq('id',data.streamId).eq('host_id',context.userId);
 if(error) throw new Error('Miniature non enregistrée.');return {ok:true};
});
export const liveHeartbeat=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>idInput.extend({status:z.enum(['live','paused'])}).parse(i)).handler(async({data,context})=>{
 const {db,stream}=await ownStream(data.streamId,context.userId); const counts=await audienceCounts(data.streamId);
 const {error}=await db.from('live_streams').update({status:data.status,last_heartbeat_at:new Date().toISOString(),peak_viewers:Math.max(stream.peak_viewers,counts.viewersCount)}).eq('id',data.streamId);if(error) throw new Error('Statut non enregistré.');return counts;
});
export const endLive=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>idInput.parse(i)).handler(async({data,context})=>{
 const {db,stream}=await ownStream(data.streamId,context.userId);const {error}=await db.from('live_streams').update({status:'ended',ended_at:new Date().toISOString(),panel_open:false}).eq('id',data.streamId);if(error) throw new Error('Arrêt non enregistré.');const {closePanelMembers}=await import('./live-panel.server');await closePanelMembers(data.streamId);await closeSession(stream.cf_session_id);const lk=await import('./livekit.server');await lk.closeRoom(lk.liveRoomName(data.streamId));return {ok:true};
});
const watchInput=z.object({watchToken:z.string().regex(/^[a-f0-9]{64}$/)});
export const joinLive=createServerFn({method:'POST'}).inputValidator((i:unknown)=>idInput.parse(i)).handler(async({data})=>{
 const {visitorSession,verifiedPublicUser}=await import('./public-interactions.server');
 const visitor=await visitorSession();const userId=await verifiedPublicUser();
 const {assertLiveNotExcluded}=await import('./live-control.server');await assertLiveNotExcluded(data.streamId,userId,visitor.id);
 const viewer=createViewerServerClient();
 const {data:rows}=await viewer.rpc('get_live_public',{_id:data.streamId});
 if(!rows?.some(s=>s.status==='live'||s.status==='paused')) throw new Error('Direct terminé ou accès refusé.');
 const db=await liveDb();const {count:open}=await db.from('live_watch_sessions').select('token_hash',{count:'exact',head:true}).eq('stream_id',data.streamId).eq('visitor_session_id',visitor.id).is('left_at',null).gt('created_at',new Date(Date.now()-60_000).toISOString());if((open??0)>=3) throw new Error('Trop de connexions, réessayez dans un instant.');
 const token=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 const {error}=await db.from('live_watch_sessions').insert({token_hash:await watchHash(token),stream_id:data.streamId,rtc_session_id:`lk-${crypto.randomUUID()}`,user_id:userId,visitor_session_id:visitor.id});if(error) throw new Error('Connexion non enregistrée.');
 const {recordLiveView}=await import('./live.server');const visit=await recordLiveView(db,data.streamId,userId,visitor.id);
 let name='Visiteur';let grant={publish:false,data:true,mic:true,camera:true};
 if(userId){const [{data:p},{data:m}]=await Promise.all([db.from('profiles').select('display_name,username').eq('id',userId).single(),db.from('live_panel_members').select('status,muted_by_host,camera_off_by_host').eq('stream_id',data.streamId).eq('user_id',userId).maybeSingle()]);name=p?.display_name||p?.username||'Membre PANU';
  if(m&&['accepted','connected'].includes(m.status)) grant={publish:true,data:true,mic:!m.muted_by_host,camera:!m.camera_off_by_host};}
 const lk=await import('./livekit.server');
 // Arrival alert for everyone in the room: members only, sent by the server so nobody can forge one.
 const {shouldAnnounceArrival,safeArrivalName}=await import('./live-rules');
 const announce=userId&&shouldAnnounceArrival(visit.previousSeenAt,Date.now())?lk.roomBroadcast(lk.liveRoomName(data.streamId),{t:'arrival',key:userId,name:safeArrivalName(name)}):Promise.resolve();
 // Spectators receive only; publishing is granted solely to accepted panel guests.
 const [lkToken]=await Promise.all([lk.mintToken({room:lk.liveRoomName(data.streamId),identity:userId??`v-${(await watchHash(token)).slice(0,20)}`,name,grant}),announce]);
 return {watchToken:token,url:lk.liveKitUrl(),token:lkToken};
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
 const {verifiedPublicUser,assertPublicTarget}=await import('./public-interactions.server');await assertPublicTarget('live',data.streamId);
 const uid=await verifiedPublicUser();const db=await liveDb();
 const {data:stream}=await db.from('live_streams').select('host_id').eq('id',data.streamId).single();
 const viewer=createViewerServerClient();const {data:staff}=uid?await viewer.rpc('my_staff_role'):{data:null};
 const {data:old}=uid?await viewer.rpc('list_live_comments',{_id:data.streamId}):{data:[]};
 const legacyIds=(old??[]).map(c=>c.id);
 // Le RPC public ne retourne pas author_id : compléter uniquement les commentaires qu’il autorise.
 const {data:legacyAuthors,error:legacyError}=legacyIds.length?await db.from('live_comments').select('id,author_id').eq('stream_id',data.streamId).in('id',legacyIds):{data:[],error:null};
 if(legacyError) throw new Error('Commentaires indisponibles.');
 const legacyAuthorById=new Map((legacyAuthors??[]).map(c=>[c.id,c.author_id]));
 const {data:extra,error:commentsError}=await db.from('public_engagement').select('id,body,created_at,user_id,session_id').eq('target_kind','live').eq('target_id',data.streamId).eq('action','comment').is('hidden_at',null).order('created_at',{ascending:false}).limit(100);
 if(commentsError) throw new Error('Commentaires indisponibles.');
 const ids=[...new Set([...(extra??[]).flatMap(c=>c.user_id?[c.user_id]:[]),...(legacyAuthors??[]).map(c=>c.author_id)])];
 const {data:profiles}=ids.length?await db.from('profiles').select('id,username,display_name,avatar_url').in('id',ids):{data:[]};
 const avatars=await signStoragePaths('avatars',(profiles??[]).map(p=>({path:p.avatar_url,ownerId:p.id})),600,128);
 const {data:members}=await db.from('live_panel_members').select('user_id').eq('stream_id',data.streamId).eq('status','connected').limit(10);
 const {data:moderators}=await db.from('live_moderators').select('user_id').eq('stream_id',data.streamId).limit(100);
 const moderating=Boolean(uid&&moderators?.some(m=>m.user_id===uid));
 const sessions=[...new Set((extra??[]).map(c=>c.session_id))];
 const {data:labels}=sessions.length?await db.from('visitor_sessions').select('id,label').in('id',sessions):{data:[]};
 const {visitorLabel}=await import('./public-interaction-rules');
 const mapped=[...(old??[]).map(c=>({id:c.id,body:c.body,created_at:c.created_at,userId:legacyAuthorById.get(c.id)??null,legacy:true})),...(extra??[]).map(c=>({id:c.id,body:c.body??'',created_at:c.created_at,userId:c.user_id,legacy:false,sessionId:c.session_id}))];
 return mapped.sort((a,b)=>a.created_at.localeCompare(b.created_at)).slice(-100).map(c=>{const p=profiles?.find(p=>p.id===c.userId);return {...c,username:p?.username??'',display_name:p?.display_name??visitorLabel(labels?.find(l=>'sessionId' in c&&l.id===c.sessionId)?.label??0),avatarUrl:avatars.get(p?.avatar_url??'')??null,role:c.userId===stream?.host_id?'host':moderators?.some(m=>m.user_id===c.userId)?'moderator':members?.some(m=>m.user_id===c.userId)?'guest':'viewer',canExclude:Boolean(uid&&(stream?.host_id===uid||moderating)&&c.userId!==stream?.host_id&&c.userId!==uid),canDelete:Boolean(uid&&(c.userId===uid||stream?.host_id===uid||staff||moderating))};});
});
export const stopReportedLive=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>idInput.parse(i)).handler(async({data,context})=>{
 const {data:staff}=await context.supabase.rpc('my_staff_role');if(!staff) throw new Error('Accès refusé.');const db=await liveDb();const {data:s}=await db.from('live_streams').select('host_id,cf_session_id').eq('id',data.streamId).single();if(!s) throw new Error('Direct introuvable.');const {data:founder}=await context.supabase.rpc('is_founder',{_uid:s.host_id});if(founder && staff!=='founder') throw new Error('Réservé au fondateur.');const {error}=await db.from('live_streams').update({status:'ended',ended_at:new Date().toISOString(),panel_open:false}).eq('id',data.streamId);if(error) throw new Error('Arrêt impossible.');const {closePanelMembers}=await import('./live-panel.server');await closePanelMembers(data.streamId);await closeSession(s.cf_session_id);{const lk=await import('./livekit.server');await lk.closeRoom(lk.liveRoomName(data.streamId));}await db.from('admin_audit_log').insert({actor_id:context.userId,action:'live_stopped',target_user_id:s.host_id,details:{streamId:data.streamId}});return {ok:true};
});
