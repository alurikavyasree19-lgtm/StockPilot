import type { ReactNode } from 'react';

interface SectionBannerProps {
  kicker: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  actions?: ReactNode;
}

export function SectionBanner({
  kicker,
  title,
  subtitle,
  imageUrl,
  actions,
}: SectionBannerProps) {
  return (
    <section className="relative overflow-hidden rounded-xl border border-slate-300 bg-slate-800 text-white shadow-sm sp-fade-up">
      <img
        src={imageUrl}
        alt=""
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover brightness-105 sp-bg-drift"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-slate-900/80 via-slate-900/46 to-slate-900/12" />

      <div className="relative p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="max-w-xl">
          <p className="text-xs font-mono text-blue-300">{kicker}</p>
          <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-white">{title}</h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-300 leading-relaxed">{subtitle}</p>
        </div>

        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </section>
  );
}
