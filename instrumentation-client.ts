// instrumentation-client.ts
// Runs in the browser before hydration, on every page — keep it to this.
import { announceNavigationStart } from "@/lib/nav/navigation-start";

export function onRouterTransitionStart(url: string) {
  announceNavigationStart(url);
}
