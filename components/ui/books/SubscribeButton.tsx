"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import { toggleSubscription, type SubscriptionFilterType } from "@/app/actions/subscriptions";

type Props = {
  filterType:         SubscriptionFilterType;
  filterValue:        string;
  displayLabel:       string;
  initialSubscribed:  boolean;
  tooltipSubscribed?:   string;
  tooltipUnsubscribed?: string;
  /** Replaces the pill's box classes (state colours are kept). */
  className?: string;
};

export default function SubscribeButton({
  filterType, filterValue, displayLabel, initialSubscribed,
  tooltipSubscribed,
  tooltipUnsubscribed,
  className,
}: Props) {
  const t = useTranslations("bookDetail.subscribe");
  const [subscribed, setSubscribed] = useState(initialSubscribed);
  const [flash, setFlash]           = useState<string | null>(null);
  const [pending, start]            = useTransition();

  const handleClick = () => {
    start(async () => {
      const { subscribed: next } = await toggleSubscription(filterType, filterValue, displayLabel);
      setSubscribed(next);
      setFlash(next ? t("doneOn", { name: displayLabel }) : t("doneOff"));
      setTimeout(() => setFlash(null), 2500);
    });
  };

  return (
    <div className="relative inline-block group">
      <button
        onClick={handleClick}
        disabled={pending}
        className={`${className ?? "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border"} transition-all duration-150 cursor-pointer disabled:opacity-50 ${
          className
            ? subscribed
              ? "text-brand"
              : "text-text-muted hover:text-brand"
            : subscribed
            ? "border-brand/30 bg-brand/10 text-brand hover:bg-red-50 hover:text-red-600 hover:border-red-300"
            : "border-divider bg-paper text-text-muted hover:border-brand/30 hover:text-brand hover:bg-brand/5"
        }`}
      >
        <Bell className={`h-3 w-3 ${subscribed ? "fill-current" : ""}`} />
        {subscribed ? t("on") : t("off")}
      </button>

      {!flash && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 w-max max-w-[220px] whitespace-normal rounded-[8px] bg-gray-900 px-3 py-2 text-center text-[11.5px] leading-[1.4] font-medium text-white shadow-xl opacity-0 transition-opacity duration-150 pointer-events-none group-hover:opacity-100 dark:bg-gray-800">
          {subscribed ? (tooltipSubscribed ?? t("tipOn")) : (tooltipUnsubscribed ?? t("tipOff"))}
          <div className="absolute -top-[4px] left-1/2 -translate-x-1/2 border-[5px] border-transparent border-b-gray-900 dark:border-b-gray-800"></div>
        </div>
      )}

      {flash && (
        <div className="absolute top-full left-0 mt-1.5 z-10 whitespace-nowrap rounded-lg border border-divider bg-bg-surface px-2.5 py-1.5 text-[11px] font-medium text-text-body shadow-md pointer-events-none">
          {flash}
        </div>
      )}
    </div>
  );
}
