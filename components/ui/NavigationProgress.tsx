'use client'

// components/ui/NavigationProgress.tsx
// The thin line across the top of the page while a client-side navigation is
// under way: it starts with the tap, creeps while the next page is fetched,
// and completes when the page arrives.
//
// It used to be keyed on the URL, which changes only once the new page is
// ready — so on a slow connection it stayed away for the whole wait and swept
// across after it. The start now comes from Next's router
// (lib/nav/navigation-start.ts).
//
// One element, one attribute. CSS transitions `transform` and `opacity`
// (`.nav-progress` in app/globals.css), so the line runs on from wherever it
// had got to, on the compositor, with no React render. Hidden under reduced
// motion.

import { useEffect, useRef } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { NAVIGATION_GIVE_UP_MS, onNavigationStart } from '@/lib/nav/navigation-start'

export default function NavigationProgress() {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const line = useRef<HTMLDivElement>(null)
  const giveUp = useRef<number | undefined>(undefined)
  const onScreen = useRef('')

  useEffect(() => {
    const stop = onNavigationStart((target) => {
      const el = line.current
      // The page already on screen (or an anchor in it): nothing to wait for.
      if (!el || `${target.pathname}?${target.searchParams}` === onScreen.current) return
      el.dataset.phase = 'idle'
      void el.offsetWidth // back to zero before it sets off again
      el.dataset.phase = 'run'
      window.clearTimeout(giveUp.current)
      giveUp.current = window.setTimeout(() => (el.dataset.phase = 'done'), NAVIGATION_GIVE_UP_MS)
    })
    return () => {
      stop()
      window.clearTimeout(giveUp.current)
    }
  }, [])

  useEffect(() => {
    onScreen.current = `${pathname}?${search}`
    window.clearTimeout(giveUp.current)
    if (line.current?.dataset.phase === 'run') line.current.dataset.phase = 'done'
  }, [pathname, search])

  return <div ref={line} data-phase="idle" aria-hidden className="nav-progress" />
}
