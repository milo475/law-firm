/*
 * Home — editorial layout.
 *
 * The page is built from full-width bands rather than a 1200px column of bordered cards:
 * a gutter (`shell`), a vertical rhythm (`band`), one very large serif heading per band,
 * a gold two-bar label above it and small uppercase links instead of a row of buttons.
 * Every string still comes from the same message keys the boxed version used.
 */
import Image from 'next/image';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Button } from '@/components/ui/button';
import { LawyerCard, NewsCard, ServiceCard } from '@/components/ui/card';
import { OriginalLanguageNote, TestimonialCard } from '@/components/ui/testimonial-card';
import { WorldScroll } from '@/components/world/world-scroll';
import { ArrowRightIcon } from '@/components/icons';
import { SERVICES } from '@/content/services';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { apiFetch, type LawyerProfile, type Paginated, type PostListItem, type PublicTestimonial } from '@/lib/api';
import { loadFirmSettings } from '@/lib/firm';
import { formatDate, formatPhone, phoneHref } from '@/lib/format';
import { cn, shortName } from '@/lib/utils';

export const revalidate = 60;

/** null when the API call failed, so an empty list and an unreachable API read differently. */
async function load<T>(path: string): Promise<T | null> {
  try {
    return await apiFetch<T>(path, { next: { revalidate: 60 } });
  } catch {
    return null;
  }
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tCommon, tCatalog, tCategory, tReviews] = await Promise.all([
    getTranslations('home'),
    getTranslations('common'),
    getTranslations('services.catalog'),
    getTranslations('enums.postCategory'),
    getTranslations('reviews'),
  ]);
  // Advantages band — how we work, not numbers we cannot back up.
  const advantages = t.raw('advantages') as { value: string; label: string; note: string }[];
  // The four steps shown beside the globe while it zooms: how a matter runs, nothing promised.
  const processSteps = t.raw('process.steps') as { title: string; text: string }[];
  const [lawyers, posts, firm, testimonials] = await Promise.all([
    load<LawyerProfile[]>('/lawyers'),
    load<Paginated<PostListItem>>('/posts?limit=3'),
    loadFirmSettings(),
    load<PublicTestimonial[]>('/testimonials?featured=true&limit=3'),
  ]);

  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────────
          The opening screen of the pinned globe scene (components/world): the copy on the left —
          at the foot of the screen on a phone — the firm's seal top right, the Earth between them.
          Scrolling fades all of this out and the scene zooms in to Mongolia; the Services and
          Advantages bands (the children) then scroll up over that map. The site header floats over
          the whole of it (ui/nav-header.tsx). */}
      <WorldScroll
        hero={
          <>
            <div aria-hidden="true" className="world-scrim absolute inset-0" />
            <div className="relative mx-auto flex h-full w-full max-w-[1560px] flex-col justify-end px-5 pb-12 pt-20 md:px-10 md:pb-16 lg:justify-center lg:pb-0 xl:px-16 xl:pt-[76px]">
              <Image
                src="/brand/seal-light.webp"
                alt={t('hero.imageAlt')}
                width={640}
                height={640}
                priority
                sizes="(min-width: 1024px) 190px, (min-width: 768px) 128px, 84px"
                className="absolute right-5 top-20 h-auto w-[84px] opacity-90 md:right-10 md:top-24 md:w-[128px] lg:w-[clamp(140px,13vw,190px)] xl:right-16 xl:top-[104px]"
              />
              <div className="flex max-w-[620px] flex-col gap-5 lg:gap-6">
                <p className="eyebrow text-accent-default">
                  <span className="md:hidden">{t('hero.overlineShort')}</span>
                  <span className="hidden md:inline">{t('hero.overline')}</span>
                </p>
                <h1 className="text-display max-w-[15ch] text-text-on-inverse">{t('hero.title')}</h1>
                <p className="text-lede max-w-[52ch] text-text-on-inverse-muted">
                  <span className="md:hidden">{t('hero.leadShort')}</span>
                  <span className="hidden md:inline">{t('hero.lead')}</span>
                </p>
                <div className="mt-2 flex flex-col items-start gap-4 md:flex-row md:items-center md:gap-8">
                  <Button asChild size="lg" className="w-full rounded-none bg-accent-default text-text-on-accent hover:bg-accent-hover md:w-auto">
                    <Link href="/contact">{t('hero.primaryCta')}</Link>
                  </Button>
                  <Link href="/services" className="micro-link focus-ring text-text-on-inverse hover:text-accent-default">
                    {t('hero.secondaryCta')}
                    <ArrowRightIcon size={12} />
                  </Link>
                </div>
              </div>
              <span aria-hidden="true" className="world-hint absolute bottom-8 left-1/2 hidden lg:block" />
            </div>
          </>
        }
        story={
          // Fills the side the hero copy leaves empty during the zoom. All four steps stay listed on
          // a wide screen and the one the scroll has reached opens; a phone shows that one alone.
          <div className="mx-auto flex h-full w-full max-w-[1560px] flex-col justify-end px-5 pb-10 md:px-10 md:pb-14 lg:justify-center lg:pb-0 xl:px-16 xl:pt-[76px]">
            <div className="flex max-w-[440px] flex-col gap-5 lg:gap-7">
              <p className="eyebrow text-accent-default">{t('process.overline')}</p>
              <ol className="flex flex-col">
                {processSteps.map((step, i) => (
                  <li key={step.title} data-story-step className="world-step">
                    <span className="world-step-no" aria-hidden="true">
                      {String(i + 1).padStart(2, '0')}
                      <span className="lg:hidden"> / {String(processSteps.length).padStart(2, '0')}</span>
                    </span>
                    <div className="min-w-0">
                      <p className="world-step-title">{step.title}</p>
                      <p className="world-step-text">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        }
      >
        {/* ── Services and Advantages ─ scroll up over the map the scene ends on (see WorldScroll) ── */}
        {/* ── Services ─────────────────────────────────────────────────── */}
        <section>
          <div className="shell band flex flex-col gap-10 md:gap-14">
            <SectionHead inverse overline={t('services.overline')} title={t('services.title')} description={t('services.description')} />
            <ul className="grid gap-x-10 md:grid-cols-2 xl:grid-cols-3 xl:gap-x-16">
              {SERVICES.map((s) => (
                <li key={s.slug} className="flex">
                  <ServiceCard
                    title={tCatalog(`${s.slug}.title`)}
                    description={tCatalog(`${s.slug}.teaser`)}
                    href={`/services/${s.slug}`}
                    cta={tCommon('readMore')}
                    inverse
                    className="w-full"
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Advantages ───────────────────────────────────────────────── */}
        <section>
          <div className="shell band flex flex-col gap-10 md:gap-16">
            <SectionHead
              inverse
              overline={t('advantagesSection.overline')}
              title={t('advantagesSection.title')}
              description={t('advantagesSection.description')}
            />
            <ul className="grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4 lg:gap-x-12">
              {advantages.map((a) => (
                // `min-w-0` lets the cell shrink below its longest word; without it a value like
                // "Нууцлал" pushes the whole page sideways on a narrow phone.
                <li key={a.label} className="flex min-w-0 flex-col gap-2 border-t border-white/25 pt-5 lg:pt-7">
                  {/* Sized to the longest value, not to the shortest: these cells hold anything from
                      "6" to "Confidentiality", and a four-column cell is ~255px wide at 1440. The
                      display sizes would push that word past the column and hyphenate it mid-word. */}
                  <p className="font-serif text-[clamp(20px,2.4vw,30px)] font-semibold leading-[1.15] tracking-[-0.01em] hyphens-auto break-words text-accent-default">
                    {a.value}
                  </p>
                  <p className="text-body-medium text-text-on-inverse">{a.label}</p>
                  <p className="hidden text-body-sm text-text-on-inverse-muted lg:block">{a.note}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </WorldScroll>

      {/* ── Team ─────────────────────────────────────────────────────── */}
      <section className="bg-bg-surface">
        <div className="shell band flex flex-col gap-10 md:gap-14">
          <SectionHeadRow
            head={<SectionHead overline={t('team.overline')} title={t('team.title')} />}
            href="/lawyers"
            label={t('team.all')}
          />
          {!lawyers ? (
            <p className="text-body text-text-muted">{tCommon('lawyersUnavailable')}</p>
          ) : lawyers.length === 0 ? (
            <p className="text-body text-text-muted">{tCommon('lawyersComingSoon')}</p>
          ) : (
            <div className="grid gap-x-6 gap-y-12 md:grid-cols-2 lg:grid-cols-4">
              {lawyers.slice(0, 4).map((l, i) => (
                <LawyerCard
                  key={l.id}
                  name={shortName(l.user.firstName, l.user.lastName)}
                  title={l.specializations.length ? l.specializations.slice(0, 2).join(', ') : l.title}
                  experience={tCommon('yearsOfExperience', { years: l.yearsOfExperience })}
                  href={`/lawyers/${l.id}`}
                  imageUrl={l.user.avatarUrl}
                  // Mobile design shows the first two lawyers only
                  className={i >= 2 ? 'hidden md:flex' : undefined}
                />
              ))}
            </div>
          )}
          <BandLink href="/lawyers" label={t('team.all')} className="md:hidden" />
        </div>
      </section>

      {/* ── Testimonials — only when the firm has published ones. ─────── */}
      {testimonials && testimonials.length > 0 && (
        <section className="bg-bg-surface-alt">
          <div className="shell band flex flex-col gap-10 md:gap-14">
            <SectionHeadRow
              head={<SectionHead overline={tReviews('homeOverline')} title={tReviews('homeTitle')} />}
              href="/reviews"
              label={tReviews('all')}
            />
            <OriginalLanguageNote locale={locale as Locale} />
            <ul className="grid gap-6 md:grid-cols-3 md:gap-10">
              {testimonials.map((testimonial, index) => (
                <li key={testimonial.id} className={cn('h-full', index >= 2 && 'hidden md:block')}>
                  <TestimonialCard testimonial={testimonial} locale={locale as Locale} />
                </li>
              ))}
            </ul>
            <BandLink href="/reviews" label={tReviews('all')} className="md:hidden" />
          </div>
        </section>
      )}

      {/* ── News ─────────────────────────────────────────────────────── */}
      <section className="bg-bg-page">
        <div className="shell band flex flex-col gap-10 md:gap-14">
          <SectionHeadRow
            head={
              <SectionHead
                overline={t('news.overline')}
                title={
                  <>
                    <span className="md:hidden">{t('news.titleShort')}</span>
                    <span className="hidden md:inline">{t('news.title')}</span>
                  </>
                }
              />
            }
            href="/news"
            label={t('news.all')}
          />
          {!posts ? (
            <p className="text-body text-text-muted">{tCommon('postsUnavailable')}</p>
          ) : posts.items.length === 0 ? (
            <p className="text-body text-text-muted">{tCommon('postsComingSoon')}</p>
          ) : (
            <div className="grid gap-8 md:grid-cols-3 md:gap-10">
              {posts.items.map((p, i) => (
                <NewsCard
                  key={p.id}
                  overline={tCategory(p.category)}
                  title={p.title}
                  excerpt={p.excerpt}
                  meta={`${formatDate(p.publishedAt, locale as Locale)} · ${tCommon('views', { count: p.viewCount })}`}
                  href={`/news/${p.slug}`}
                  imageUrl={p.coverImageUrl}
                  // Mobile design shows the first two posts only
                  className={i >= 2 ? 'hidden md:flex' : undefined}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Closing band ─────────────────────────────────────────────── */}
      <section className="bg-bg-inverse-strong">
        <div className="shell flex flex-col gap-8 py-16 md:flex-row md:items-end md:justify-between md:gap-16 md:py-24">
          <div className="flex max-w-[760px] flex-col gap-5">
            <h2 className="text-display-sm text-text-on-inverse">{t('cta.title')}</h2>
            <p className="text-lede text-text-on-inverse-muted">
              <span className="md:hidden">{t('cta.textShort')}</span>
              <span className="hidden md:inline">{t('cta.text')}</span>
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-5 md:items-end">
            <Button asChild size="lg" className="w-full rounded-none bg-accent-default text-text-on-accent hover:bg-accent-hover md:w-auto">
              <Link href="/contact">{tCommon('getAdvice')}</Link>
            </Button>
            <a href={phoneHref(firm.phone)} className="micro-link focus-ring text-text-on-inverse-muted hover:text-text-on-inverse">
              {formatPhone(firm.phone)}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}

/** Gold two-bar label, a large serif heading and an optional lede. */
function SectionHead({ overline, title, description, inverse }: { overline: string; title: React.ReactNode; description?: string; inverse?: boolean }) {
  return (
    <div className="flex max-w-[820px] flex-col gap-4 md:gap-5">
      <p className={`eyebrow ${inverse ? 'text-accent-default' : 'text-text-accent'}`}>{overline}</p>
      {/* Plain template strings: twMerge would treat `text-display-sm` as a colour utility and drop it. */}
      <h2 className={`text-display-sm ${inverse ? 'text-text-on-inverse' : 'text-text-primary'}`}>{title}</h2>
      {description && (
        <p className={`text-lede ${inverse ? 'text-text-on-inverse-muted' : 'text-text-secondary'}`}>{description}</p>
      )}
    </div>
  );
}

/** A section head with its "see all" link set against it, on one line from md up. */
function SectionHeadRow({ head, href, label }: { head: React.ReactNode; href: string; label: string }) {
  return (
    <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between md:gap-12">
      {head}
      <BandLink href={href} label={label} className="hidden shrink-0 md:inline-flex" />
    </div>
  );
}

function BandLink({ href, label, className }: { href: string; label: string; className?: string }) {
  return (
    <Link href={href} className={cn('micro-link focus-ring text-text-brand hover:text-text-accent', className)}>
      {label}
      <ArrowRightIcon size={12} />
    </Link>
  );
}
