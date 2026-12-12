import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { Dialog,DialogContent,DialogHeader,DialogTitle } from '@/components/ui/dialog';
/** Invitation à créer un compte pour suivre un créateur (action gratuite) ; `trigger` remplace le bouton par défaut. */
export function MemberPrompt({label="Suivre",className,trigger}:{label?:string;className?:string;trigger?:(open:()=>void)=>ReactNode}) {
  const [open,setOpen]=useState(false);
  return <>{trigger?trigger(()=>setOpen(true)):<Button variant="outline" className={className} onClick={()=>setOpen(true)}>{label}</Button>}<Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Rejoindre PANU</DialogTitle></DialogHeader><p>Un compte est nécessaire pour suivre un créateur ou participer à un panel. Suivre est gratuit.</p><Button asChild><Link to="/inscription" target="_blank">Créer un compte</Link></Button><Button asChild variant="outline"><Link to="/connexion" target="_blank">J’ai déjà un compte</Link></Button><Button variant="ghost" onClick={()=>setOpen(false)}>Continuer à regarder</Button></DialogContent></Dialog></>;
}
