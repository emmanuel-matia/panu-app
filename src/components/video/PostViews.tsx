import { Eye } from 'lucide-react';
import { viewsLabel } from '@/lib/view-rules';
/** Total des lectures réelles uniquement ; les interactions ne sont jamais ajoutées. */
export function PostViews({total,compact=false}:{total:number;unique?:number;compact?:boolean}) {
 return <span className={'flex items-center gap-1 '+(compact?'text-[10px]':'text-xs font-semibold')}><Eye className="size-3.5 shrink-0"/>{viewsLabel(total)}</span>;
}
