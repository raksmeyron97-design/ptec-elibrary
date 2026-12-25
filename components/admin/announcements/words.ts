import { Bell, PanelTop, Smartphone, type LucideIcon } from "lucide-react";
import type { AnnouncementStatus, Priority } from "@/lib/admin/announcements/shared";

/** How a status and a priority are coloured, everywhere they are written. */
export const STATUS_WORD: Record<AnnouncementStatus, string> = {
  draft: "adm-word",
  awaiting_approval: "adm-word adm-word--wait",
  scheduled: "adm-word adm-word--go",
  publishing: "adm-word adm-word--go",
  active: "adm-word adm-word--ok",
  partially_delivered: "adm-word adm-word--wait",
  completed: "adm-word adm-word--ok",
  expired: "adm-word",
  failed: "adm-word adm-word--bad",
  cancelled: "adm-word",
  archived: "adm-word adm-word--plain",
};
export const PRIORITY_WORD: Record<Priority, string> = {
  normal: "adm-word",
  important: "adm-word adm-word--go",
  urgent: "adm-word adm-word--bad",
};

export type Place = "inApp" | "banner" | "push";
export type PlacesOn = Record<Place, boolean>;
export const PLACES: Place[] = ["inApp", "banner", "push"];
export const PLACE_ICON: Record<Place, LucideIcon> = { inApp: Bell, banner: PanelTop, push: Smartphone };
export const firstPlace = (on: PlacesOn): Place => PLACES.find((place) => on[place]) ?? "inApp";
