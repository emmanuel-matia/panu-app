import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Send, Heart, Trash2, UserRound, Ban } from 'lucide-react';
import { liveComments } from '@/lib/live.functions';
import { publicInteraction, moderatePublicComment } from '@/lib/public-interactions.functions';
import { moderateLegacyLiveComment } from '@/lib/live-experience.functions';
import { LIVE_COMMENT_MAX } from '@/lib/live-rules';
import { liveModerationCommand } from '@/lib/live-control.functions';
type Arrival={id:string;name:string};
export function LiveChat({streamId,overlay=false,onHeart,actions,arrivals}:{streamId:string;overlay?:boolean;onHeart?:()=>void;actions?:React.ReactNode;arrivals?:Arrival[]}) {
 const qc=useQueryClient(), read=useServerFn(liveComments), post=useServerFn(publicInteraction), moderate=useServerFn(moderatePublicComment), legacy=useServerFn(moderateLegacyLiveComment),exclude=useServerFn(liveModerationCommand);
 const [body,setBody]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false); const scroll=useRef<HTMLDivElement>(null), atBottom=useRef(true);
 const key=['live-comments',streamId];const query=useQuery({queryKey:key,queryFn:()=>read({data:{streamId}}),refetchInterval:10000}); // les nouveaux commentaires sont annoncés par la salle du direct
 useEffect(()=>{if(atBottom.current&&scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;},[query.data,arrivals]);
 async function send(){if(!body.trim()||busy)return;setBusy(true);setError('');try{await post({data:{kind:'live',id:streamId,action:'comment',body:body.trim()}});setBody('');atBottom.current=true;await qc.invalidateQueries({queryKey:key});}catch(e){setError(e instanceof Error?e.message:'Commentaire non envoyé.');}finally{setBusy(false);}}
 async function remove(id:string,isLegacy:boolean){try{if(isLegacy)await legacy({data:{streamId,id}});else await moderate({data:{id}});await qc.invalidateQueries({queryKey:key});}catch(e){setError(e instanceof Error?e.message:'Modération impossible.');}}
 async function ban(userId:string|null,sessionId:string|null){if(!window.confirm('Exclure cet auteur de ce direct ?'))return;try{await exclude({data:{streamId,action:'exclude',...(userId?{targetId:userId}:sessionId?{sessionId}:{})}});await qc.invalidateQueries({queryKey:key});}catch(e){setError(e instanceof Error?e.message:'Exclusion impossible.');}}
 const tiny='grid size-6 shrink-0 place-items-center rounded-full opacity-70';
 return <section className={overlay?'live-chat text-on-media':'border-t border-border p-4'}><h2 className="sr-only">Commentaires</h2>
  <div ref={scroll} aria-live="polite" aria-relevant="additions" onScroll={e=>{const el=e.currentTarget;atBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<40;}} className="live-comment-scroll">
   {query.data?.map(c=><div key={c.id} className="live-comment live-text-shadow flex items-start gap-2 py-1">{c.avatarUrl?<img src={c.avatarUrl} alt="" className="size-7 shrink-0 rounded-full object-cover"/>:<UserRound className="size-7 shrink-0 rounded-full bg-media-scrim p-1.5"/>}<div className="min-w-0 flex-1 break-words text-sm leading-snug">{c.username?<Link to="/@{$username}" params={{username:c.username}} target="_blank" className="text-xs font-semibold opacity-75">{c.display_name}</Link>:<b className="text-xs opacity-75">{c.display_name}</b>}{c.role!=='viewer'?<span className={'ml-1 rounded px-1 text-[10px] [text-shadow:none] '+(c.role==='host'?'bg-primary text-primary-foreground':'bg-electric text-electric-foreground')}>{c.role==='host'?'Hôte':c.role==='moderator'?'Modérateur':'Invité'}</span>:null}<p className="whitespace-pre-wrap font-medium">{c.body}</p></div>{c.canExclude?<button type="button" className={tiny} aria-label={'Exclure '+c.display_name} onClick={()=>void ban(c.userId,'sessionId' in c?String(c.sessionId):null)}><Ban className="size-3.5"/></button>:null}{c.canDelete?<button type="button" className={tiny} aria-label={'Supprimer le commentaire de '+c.display_name} onClick={()=>void remove(c.id,c.legacy)}><Trash2 className="size-3.5"/></button>:null}</div>)}
   {arrivals?.map(a=><p key={a.id} className="live-comment live-text-shadow flex items-center gap-2 py-1 text-sm"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-media-scrim" aria-hidden="true">👋</span><span className="min-w-0 truncate"><span className="opacity-75">{a.name}</span> a rejoint</span></p>)}
   {query.isError?<p role="alert" className="text-xs text-destructive">Commentaires indisponibles.</p>:null}
  </div>
  {error?<p role="alert" className="live-chip mt-1 text-xs">{error}</p>:null}
  <form className="mt-2 flex items-center gap-1.5" onSubmit={e=>{e.preventDefault();void send();}}>
   <input aria-label="Votre commentaire" placeholder="Commenter…" maxLength={LIVE_COMMENT_MAX} value={body} onChange={e=>setBody(e.target.value)} className="h-10 min-w-0 flex-1 rounded-full bg-media-scrim px-4 text-sm text-on-media outline-hidden backdrop-blur-md placeholder:text-on-media/70"/>
   {body.trim()?<button className="live-round bg-primary text-primary-foreground" aria-label="Envoyer" disabled={busy}><Send className="size-4"/></button>:<>{actions}{onHeart?<button type="button" aria-label="Envoyer un cœur" onClick={onHeart} className="live-round text-live-rose"><Heart className="size-5 fill-current"/></button>:null}</>}
  </form>
 </section>;
}
