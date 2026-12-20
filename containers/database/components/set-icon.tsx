// Libraries
import { useState } from "react";

// Types
import { Set } from "@/types/mongodb";
import { cn } from "@/lib/utils";

// Folders of sets that have no logo, so it isn't requested
const WITHOUT_LOGO = new globalThis.Set(["base_set"]);

// Set logos live in public/sets/<set>/logo.png, the folder named after the set ("Base Set" → base_set). Not every set has one.
// In a list the empty box keeps the names in one column; with `collapse` (a set on its own: the header, a chip) it takes no room.
const SetIcon = ({ set, className, collapse }: { set: Set; className?: string; collapse?: boolean }) => {
  const [missing, setMissing] = useState<string | null>(null);
  const folder = set.name.toLowerCase().replaceAll(" ", "_");
  const src = WITHOUT_LOGO.has(folder) ? null : `/sets/${folder}/logo.png`;
  const shown = !!src && missing !== src;
  if (collapse && !shown) return null;

  return (
    <span className={cn("relative flex-none", className)}>
      {/* Slightly inside its box; the symbols are black, so they turn white in dark mode */}
      {shown && <img src={src} alt="" className="absolute inset-0 object-contain w-full h-full scale-[.8] dark:invert" onError={() => setMissing(src)} />}
    </span>
  );
};

export default SetIcon;
