// Figma: Design System / Card (11:43) — Type: Service / News / Lawyer / Case
import Link from 'next/link';
import { ArrowRightIcon, ScalesIcon } from '@/components/icons';
import { cn, initials as toInitials } from '@/lib/utils';
import { Avatar } from './avatar';
import { Badge, type BadgeTone } from './badge';

/** Plain surface: white, border-default, radius-lg. */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('overflow-hidden rounded-lg border border-border-default bg-bg-surface', className)} {...props} />;
}

/*
 * The three public cards below are not boxes. Each is one link: a hairline rule or an image
 * sets the edge, the type does the rest. One link per card instead of the two the boxed
 * version had (image and title), so the keyboard walks the grid in as many stops as there
 * are cards.
 */

// ── Type=Service ─────────────────────────────────────────────────────────────
/** `inverse` is the card on a dark ground — the map behind the home page's services band. */
export function ServiceCard({ title, description, href, cta, icon, inverse, className }: { title: string; description: string; href: string; cta: string; icon?: React.ReactNode; inverse?: boolean; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'focus-ring group flex flex-col gap-4 border-t pb-8 pt-7 transition-colors hover:border-accent-default',
        inverse ? 'border-white/25' : 'border-border-strong',
        className,
      )}
    >
      {/* 56px, the size ScalesIcon draws itself at — a smaller box does not scale it, it clips. */}
      <span className="size-14 shrink-0 text-text-brand">{icon ?? <ScalesIcon />}</span>
      {/* Plain template strings: twMerge would treat `text-display-xs` as a colour utility and drop it. */}
      <h3 className={`text-display-xs transition-colors ${inverse ? 'text-text-on-inverse group-hover:text-accent-default' : 'text-text-primary group-hover:text-text-brand'}`}>{title}</h3>
      <p className={`text-body ${inverse ? 'text-text-on-inverse-muted' : 'text-text-secondary'}`}>{description}</p>
      <span className={`micro-link mt-auto ${inverse ? 'text-accent-default' : 'text-text-accent'}`}>
        {cta}
        <ArrowRightIcon size={12} />
      </span>
    </Link>
  );
}

// ── Type=News ────────────────────────────────────────────────────────────────
export function NewsCard({ overline, title, excerpt, meta, href, imageUrl, className }: { overline: string; title: string; excerpt: string; meta: string; href: string; imageUrl?: string | null; className?: string }) {
  return (
    <Link href={href} className={cn('focus-ring group flex flex-col', className)}>
      <div className="overflow-hidden">
        <ImagePlaceholder
          src={imageUrl}
          className="aspect-[3/2] transition-transform duration-500 group-hover:scale-[1.03]"
          markSize={64}
        />
      </div>
      <div className="flex flex-1 flex-col gap-3 pt-6">
        <p className="eyebrow text-text-accent">{overline}</p>
        <h3 className="text-display-xs text-text-primary transition-colors group-hover:text-text-brand">{title}</h3>
        <p className="text-body-sm text-text-secondary line-clamp-3">{excerpt}</p>
        <p className="mt-auto pt-2 text-caption text-text-muted">{meta}</p>
      </div>
    </Link>
  );
}

// ── Type=Lawyer ──────────────────────────────────────────────────────────────
export function LawyerCard({ name, title, experience, href, imageUrl, className }: { name: string; title: string; experience: string; href: string; imageUrl?: string | null; className?: string }) {
  return (
    <Link href={href} className={cn('focus-ring group flex flex-col', className)}>
      <div className="overflow-hidden">
        <ImagePlaceholder
          src={imageUrl}
          className="aspect-[4/5] transition-transform duration-500 group-hover:scale-[1.03]"
          markSize={60}
        />
      </div>
      <div className="flex flex-col gap-1.5 pt-5">
        <h3 className="text-display-xs text-text-primary transition-colors group-hover:text-text-brand">{name}</h3>
        <p className="text-body-sm text-text-secondary">{title}</p>
        <p className="text-caption text-text-accent">{experience}</p>
      </div>
    </Link>
  );
}

// ── Type=Case ────────────────────────────────────────────────────────────────
export function CaseCard({ caseNumber, title, status, lawyer, footer, href, className }: {
  caseNumber: string;
  title: string;
  status: { tone: BadgeTone; label: string };
  lawyer: { firstName: string; lastName: string; avatarUrl?: string | null };
  footer?: string;
  href: string;
  className?: string;
}) {
  return (
    <Card className={cn('flex flex-col gap-3.5 p-6', className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-caption text-text-muted">{caseNumber}</span>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <h3 className="text-h4">
        <Link href={href} className="focus-ring rounded-sm hover:text-text-brand">{title}</Link>
      </h3>
      <div className="flex items-center gap-2.5">
        <Avatar size="sm" initials={toInitials(lawyer.firstName, lawyer.lastName)} src={lawyer.avatarUrl} />
        <span className="text-body-sm text-text-secondary">{lawyer.lastName.charAt(0)}. {lawyer.firstName}</span>
      </div>
      {footer && (
        <>
          <div className="h-px w-full bg-border-subtle" />
          <p className="text-body-sm-medium text-text-brand">{footer}</p>
        </>
      )}
    </Card>
  );
}

/** Figma "Image placeholder": navy-100 area with a navy-200 outlined mark, or the real image. */
export function ImagePlaceholder({ src, className, markSize = 64 }: { src?: string | null; className?: string; markSize?: number }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={cn('w-full object-cover', className)} />;
  }
  return (
    <div className={cn('flex w-full items-center justify-center bg-navy-100', className)} aria-hidden>
      <span className="rounded-[6px] border-2 border-navy-200" style={{ width: markSize, height: markSize }} />
    </div>
  );
}
