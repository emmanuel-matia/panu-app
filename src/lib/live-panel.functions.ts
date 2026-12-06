import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
const id=z.object({streamId:z.string().uuid()});
export const panelState=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>id.parse(i)).handler(async({data,context})=>{
 const {panelStateFor}=await import('./live-panel.server');return panelStateFor(data.streamId,context.userId);
});
export const panelCommand=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>id.extend({action:z.enum(['request','invite','accept','reject','mute','camera','capacity','remove','leave','layout','close','open']),targetId:z.string().uuid().optional(),muted:z.boolean().default(true),layout:z.enum(['grid','panel']).default('grid'),capacity:z.number().int().min(1).max(10).default(10)}).parse(i)).handler(async({data,context})=>{
 const {panelCommandFor}=await import('./live-panel.server');const result=await panelCommandFor(data.streamId,context.userId,data.action,data.targetId??context.userId,data.muted,data.layout,data.capacity);
 if(data.action==='invite'&&data.targetId){const {error}=await context.supabase.rpc('live_invite_member',{_stream:data.streamId,_target:data.targetId});if(error)throw new Error('Place réservée, mais notification non envoyée. Réessayez.');}
 return result;
});
export const panelPublish=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>id.parse(i)).handler(async({data,context})=>{
 const {publishPanel}=await import('./live-panel.server');return publishPanel(data.streamId,context.userId);
});
export const panelHeartbeat=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>id.parse(i)).handler(async({data,context})=>{const {panelBeat}=await import('./live-panel.server');return panelBeat(data.streamId,context.userId);});
