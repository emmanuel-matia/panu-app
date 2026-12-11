import { BadgeCheck } from "lucide-react";

/** Blue Panu Verified badge; shown only when the server says the account is certified. */
export function VerifiedBadge({ label = "Panu Verified" }: { label?: string }) {
  return <span className="inline-flex items-center gap-1 rounded-full bg-linear-to-r from-indigo-500 to-blue-500 px-2.5 py-1 text-[0.6875rem] font-bold text-white"><BadgeCheck className="size-3.5" aria-hidden="true" /> {label}</span>;
}
