import { Ban, Check, Eye, type LucideIcon } from "lucide-react";
import type { PermLevel } from "@/lib/types/roles";

/** Icons for each permission level. Always beside its word or in its column. */
export const LEVEL_ICON: Record<PermLevel, LucideIcon> = {
  none: Ban,
  read: Eye,
  write: Check,
};
