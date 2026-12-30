import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import NavigationSkeleton from "@/components/layout/NavigationSkeleton";
import AssistantLauncher from "@/components/ui/assistant/AssistantLauncher";
import AnnouncementBanner from "@/components/ui/notifications/AnnouncementBanner";
import AnnouncementDismissScript from "@/components/ui/notifications/AnnouncementDismissScript";
import IntlProvider from "@/components/providers/IntlProvider";
import SessionProvider from "@/components/providers/SessionProvider";
import ReadingProgress from "@/components/ui/animations/ReadingProgress";
import ConnectivityBanner from "@/components/ui/pwa/ConnectivityBanner";
import { setRequestLocale, getMessages, getTranslations } from "next-intl/server";
import { pickMessages, PUBLIC_NAMESPACES } from "@/i18n/pick-messages";
import { getActiveBannerAnnouncements } from "@/lib/announcements-public";

// Nothing in this layout may touch cookies() or headers(). The whole public
// tree is prerendered and served from the CDN, and a single dynamic API call
// here opts every public route back into per-request rendering — which is
// exactly what the old hasSessionCookie() call did. The viewer's identity is
// loaded client-side by <SessionProvider> instead (app/api/me/route.ts).
//
// getActiveBannerAnnouncements() is safe here too: it's a cached (unstable_cache,
// tag "announcement-banner") service-role read with no cookies/headers, same
// pattern as getSiteConfig() — the page stays prerenderable/ISR.
export default async function PublicLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [messages, banners, tOffline] = await Promise.all([
    getMessages({ locale }).then((m) => pickMessages(m, PUBLIC_NAMESPACES)),
    getActiveBannerAnnouncements(locale),
    getTranslations({ locale, namespace: "offline" }),
  ]);

  return (
    <IntlProvider locale={locale} messages={messages}>
      <SessionProvider>
        <div data-site-shell className="flex min-h-screen flex-col overflow-x-clip">
          <ReadingProgress />
          <Navbar />
          {banners.length > 0 && (
            <>
              {/* Runs while the parser is still above the banner, so a row this
                  browser already dismissed is never painted. Must stay BEFORE
                  the banner: after it, the hiding is a second paint, which is
                  the layout shift this replaced. */}
              <AnnouncementDismissScript />
              <AnnouncementBanner announcements={banners} />
            </>
          )}
          <main id="main-content" tabIndex={-1} className="flex-grow outline-none">{children}</main>
          {/* Browser only, between a tap and the page it leads to. After <main>
              and before <AssistantLauncher>: same z-index, so it covers the old page's
              docks and stays under the assistant's button. */}
          <NavigationSkeleton />
          <Footer />
          <AssistantLauncher />
          {/* Draws nothing while online; says so when the connection drops. */}
          <ConnectivityBanner
            offlineText={tOffline("bannerOffline")}
            onlineText={tOffline("bannerOnline")}
            actionLabel={tOffline("bannerAction")}
          />
        </div>
      </SessionProvider>
    </IntlProvider>
  );
}
