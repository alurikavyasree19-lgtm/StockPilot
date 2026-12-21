import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronUp } from 'lucide-react';

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: 0 | 1 | 2 | 3 | 4;
}

export function Reveal({ children, className = '', delay = 0 }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -24px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const delayClass = delay > 0 ? `sp-reveal-delay-${delay}` : '';

  return (
    <div
      ref={ref}
      data-visible={visible ? 'true' : 'false'}
      className={`sp-reveal ${delayClass} ${className}`}
    >
      {children}
    </div>
  );
}

interface ScrollSectionTarget {
  id: string;
  label: string;
}

interface FloatingScrollControlsProps {
  sections?: ScrollSectionTarget[];
  showProgressBar?: boolean;
}

export function FloatingScrollControls({
  sections = [],
  showProgressBar = true,
}: FloatingScrollControlsProps) {
  const [progress, setProgress] = useState(0);
  const [showTop, setShowTop] = useState(false);
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? '');

  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      setProgress(pct);
      setShowTop(scrollTop > 260);

      if (sections.length > 0) {
        let current = sections[0].id;
        for (const sec of sections) {
          const el = document.getElementById(sec.id);
          if (el) {
            const rect = el.getBoundingClientRect();
            if (rect.top <= window.innerHeight * 0.38) {
              current = sec.id;
            }
          }
        }
        setActiveId(current);
      }
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, [sections]);

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  const scrollToBottom = () =>
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - progress);

  return (
    <>
      {/* Top animated scroll-progress line using GPU transform scaleX */}
      {showProgressBar && (
        <div
          className="fixed top-0 left-0 right-0 h-[3px] z-50 pointer-events-none bg-transparent"
          aria-hidden="true"
        >
          <div
            className="h-full origin-left bg-gradient-to-r from-blue-600 via-indigo-500 to-sky-500"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      )}

      {/* Animated right-edge section jump buttons (desktop only) */}
      {sections.length > 0 && (
        <nav
          aria-label="Page sections"
          className="hidden xl:flex fixed right-3 top-1/2 -translate-y-1/2 z-40 flex-col gap-2 bg-white/85 backdrop-blur-md border border-slate-200/90 rounded-full py-2.5 px-1.5 shadow-lg"
        >
          {sections.map((sec) => {
            const isActive = activeId === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                title={sec.label}
                aria-label={`Jump to ${sec.label}`}
                className="group relative flex items-center justify-center w-6 h-6 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span
                  className={`block rounded-full transition-all duration-200 ${
                    isActive
                      ? 'w-2.5 h-5 bg-gradient-to-b from-blue-600 to-indigo-600 shadow-sm'
                      : 'w-2 h-2 bg-slate-300 group-hover:bg-blue-500 group-hover:scale-125'
                  }`}
                />
                <span className="pointer-events-none absolute right-8 px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900 rounded-md whitespace-nowrap opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shadow-md">
                  {sec.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Animated floating bottom-right scroll-up (with SVG progress ring) and scroll-down buttons */}
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-center gap-2.5">
        <button
          type="button"
          onClick={scrollToTop}
          aria-label="Scroll to top"
          title="Scroll to top"
          className={`relative w-12 h-12 rounded-full bg-white/95 backdrop-blur text-slate-900 border border-slate-200 shadow-lg flex items-center justify-center sp-scroll-btn ${
            showTop
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 translate-y-4 pointer-events-none'
          }`}
        >
          <svg
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
            viewBox="0 0 44 44"
            aria-hidden="true"
          >
            <circle
              cx="22"
              cy="22"
              r={radius}
              fill="none"
              stroke="rgba(226, 232, 240, 0.9)"
              strokeWidth="2.5"
            />
            <circle
              cx="22"
              cy="22"
              r={radius}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
            />
          </svg>
          <ArrowUp className="w-4 h-4 relative z-10 text-blue-600" />
        </button>

        {progress < 0.96 && (
          <button
            type="button"
            onClick={scrollToBottom}
            aria-label="Scroll to bottom"
            title="Scroll to bottom"
            className="w-10 h-10 rounded-full bg-slate-900/90 backdrop-blur text-white border border-slate-700 shadow-lg flex items-center justify-center sp-scroll-btn sp-gentle-float"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        )}
      </div>
    </>
  );
}

interface InlineBackToTopProps {
  label?: string;
}

export function InlineScrollTopButton({ label = 'Back to Top' }: InlineBackToTopProps) {
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-blue-600 hover:text-white border border-slate-200 rounded-md transition-colors sp-btn-sheen whitespace-nowrap shrink-0"
    >
      <ChevronUp className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  );
}
