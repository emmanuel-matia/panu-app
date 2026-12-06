import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { ensureRoom,callRoomName,mintToken,liveKitUrl,roomService } from './livekit.server';
import { signStoragePaths } from './supabase-public.server';
import { voiceValid } from './communication-rules';
const idInput = z.object({id:z.string().uuid()});
export const openConversation = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({recipient:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 const r=await context.supabase.rpc('open_direct_conversation',{_recipient:data.recipient});if(r.error||!r.data)throw new Error(r.error?.message??'Conversation indisponible');return r.data;
});
export const startCall=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({recipient:z.string().uuid(),kind:z.enum(['audio','video'])}).parse(v)).handler(async({data,context})=>{
 liveKitUrl(); const r=await context.supabase.rpc('start_private_call',{_recipient:data.recipient,_kind:data.kind});if(r.error||!r.data)throw new Error(r.error?.message??'Appel indisponible');
 const {sendIncomingCallPush}=await import('./push.server');
 try{await sendIncomingCallPush(r.data,context.userId);}catch(e){console.error('Notification appel non envoyée',e);}
 return r.data;
});
export const listCalls=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const r=await context.supabase.rpc('list_private_calls');if(r.error)throw new Error(r.error.message);
 const people=await context.supabase.rpc('list_direct_conversations');if(people.error)throw new Error(people.error.message);
 const paths=(people.data??[]).map(p=>({path:p.avatar_url,ownerId:p.other_id}));const urls=await signStoragePaths('avatars',paths,300,256);
 return (r.data??[]).map(c=>{const other=(people.data??[]).find(p=>p.other_id===(c.caller_id===context.userId?c.callee_id:c.caller_id));return {...c,name:other?.display_name??'Membre PANU',avatar:other?.avatar_url?urls.get(other.avatar_url)??null:null};});
});
export const commandCall=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>idInput.extend({action:z.enum(['accept','decline','end'])}).parse(v)).handler(async({data,context})=>{
 const r=await context.supabase.rpc('command_private_call',{_id:data.id,_action:data.action});if(r.error)throw new Error(r.error.message);
 if(data.action==='end'||data.action==='decline'){const {closeRoom}=await import('./livekit.server');await closeRoom(callRoomName(data.id));}
});
export const joinCall=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>idInput.parse(v)).handler(async({data,context})=>{
 const r=await context.supabase.from('private_calls').select('*').eq('id',data.id).maybeSingle();const c=r.data;
 if(r.error||!c||!['accepted','connected'].includes(c.status))throw new Error('Appel terminé ou non autorisé');
 const blocked=await context.supabase.rpc('is_blocked_between',{_a:c.caller_id,_b:c.callee_id});if(blocked.error||blocked.data)throw new Error('Appel indisponible');
 await ensureRoom(callRoomName(c.id),2);
 return {url:liveKitUrl(),token:await mintToken({room:callRoomName(c.id),identity:context.userId,name:'PANU',grant:{publish:true,camera:c.kind==='video',data:false},ttlSeconds:120})};
});
export const heartbeatCall=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>idInput.parse(v)).handler(async({data,context})=>{
 const r=await context.supabase.from('private_calls').select('*').eq('id',data.id).maybeSingle();const c=r.data;
 if(r.error||!c||!['accepted','connected'].includes(c.status))throw new Error('Appel terminé');
 const participants=await roomService().listParticipants(callRoomName(c.id));
 if(!participants.some(p=>p.identity===context.userId))return;
 const connected=participants.some(p=>p.identity===c.caller_id)&&participants.some(p=>p.identity===c.callee_id);
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const result=await supabaseAdmin.rpc('confirm_private_call',{_id:c.id,_user:context.userId,_connected:connected});if(result.error)throw new Error(result.error.message);
});
export const sendVoice=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({recipient:z.string().uuid(),path:z.string().max(200),mime:z.enum(['audio/webm','audio/ogg','audio/mp4']),duration:z.number().positive().max(300)}).parse(v)).handler(async({data,context})=>{
 if(!data.path.startsWith(`${context.userId}/voice-`))throw new Error('Audio non autorisé');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const folder=context.userId;const name=data.path.slice(folder.length+1);const info=await supabaseAdmin.storage.from('ai-audio').list(folder,{search:name,limit:1});const file=info.data?.find(f=>f.name===name);
 if(info.error||!file||!voiceValid(data.duration,Number(file.metadata?.['size'])))throw new Error('Audio absent ou trop volumineux');
 const r=await context.supabase.rpc('send_voice_message',{_recipient:data.recipient,_path:data.path,_mime:data.mime,_duration:data.duration});if(r.error||!r.data)throw new Error(r.error?.message??'Audio non envoyé');return r.data;
});
export const listVoices=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>idInput.parse(v)).handler(async({data,context})=>{
 const r=await context.supabase.rpc('list_voice_messages',{_conversation:data.id});if(r.error)throw new Error(r.error.message);
 const urls=await signStoragePaths('ai-audio',(r.data??[]).map(v=>({path:v.voice_path,ownerId:v.sender_id})),300);
 return (r.data??[]).map(v=>({id:v.id,url:urls.get(v.voice_path)??null,duration:v.voice_duration}));
});
export const matchSelectedContacts=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({numbers:z.array(z.string().regex(/^\+[1-9]\d{7,14}$/)).max(1000)}).parse(v)).handler(async({data,context})=>{
 const r=await context.supabase.rpc('match_selected_contacts',{_numbers:data.numbers});if(r.error)throw new Error(r.error.message);const urls=await signStoragePaths('avatars',(r.data??[]).map(p=>({path:p.avatar_url,ownerId:p.id})),300,256);return(r.data??[]).map(p=>({...p,avatar: p.avatar_url?urls.get(p.avatar_url)??null:null}));
});
export const listPresence=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const r=await context.supabase.rpc('list_direct_presence');if(r.error)throw new Error(r.error.message);
 return (r.data??[]).map(p=>({id:p.other_id,online:Boolean(p.online),lastSeen:p.last_seen_at}));
});
