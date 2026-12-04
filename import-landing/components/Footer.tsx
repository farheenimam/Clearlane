import { APP_HOME_HREF, BRAND_NAME, GET_STARTED_HREF, LOGIN_HREF, NAV_LINKS } from "@/lib/config";
import ScrollLink from "./ScrollLink";

const APP_LINKS = [
  { label: "Sign in", href: LOGIN_HREF },
  { label: "Create account", href: GET_STARTED_HREF },
  { label: "Dashboard", href: APP_HOME_HREF },
] as const;

export default function Footer() {
  return (
    <footer className="section px-6 pb-12 pt-16">
      <div className="mx-auto max-w-content">
        <div className="flex flex-col gap-10 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <p className="flex items-center gap-2.5">
              <span className="relative block h-[18px] w-[18px]" aria-hidden="true">
                <span className="absolute inset-0 border border-ivory/80" />
                <span className="absolute left-[5px] top-[5px] h-[8px] w-[8px] bg-copper" />
              </span>
              <span className="font-serif text-[19px] tracking-tight text-ivory">{BRAND_NAME}</span>
            </p>
            <p className="mt-4 text-[14px] leading-relaxed text-ivory/55">
              Import document verification for Pakistani importers and clearing agents.
            </p>
          </div>
          <nav aria-label="Footer">
            <ul className="grid grid-cols-2 gap-x-12 gap-y-3 text-[14px] sm:grid-cols-3">
              {NAV_LINKS.map((l) => (
                <li key={l.href}>
                  <ScrollLink href={l.href} className="text-ivory/60 transition-colors hover:text-copper-light">
                    {l.label}
                  </ScrollLink>
                </li>
              ))}
              {APP_LINKS.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="text-ivory/75 transition-colors hover:text-copper-light">
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="mt-14 flex flex-col gap-4 border-t border-white/10 pt-6 text-[12.5px] leading-relaxed text-ivory/45 md:flex-row md:items-start md:justify-between">
          <p className="max-w-[46rem]">
            Independent tool. Not affiliated with or integrated into any government system. It does not provide legal
            advice and does not guarantee clearance. Rule and permit content reflects checks against the requirements,
            not official requirements.
          </p>
          <p className="shrink-0 font-mono">&copy; {new Date().getFullYear()} {BRAND_NAME}</p>
        </div>
      </div>
    </footer>
  );
}
