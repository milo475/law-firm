'use client';

/*
 * The home hero: a full-screen scene that stays pinned while the page scrolls past it. The Earth
 * turns slowly in space behind the hero copy (`hero`); scrolling fades the copy out and zooms in
 * over Asia until Mongolia fills the frame, its border lit and a pin on Ulaanbaatar. The bands
 * side the copy left is taken by `story` for the length of the zoom: a short list whose items open
 * one after another as the scroll reaches them (`data-story-step`, styled in globals.css). The bands
 * passed as `children` then scroll up over that map in the ordinary way — it dims behind them and
 * stays pinned until the last of them has passed.
 *
 * Three boxes in a column: the pinned stage (one screen), an empty stretch whose height is the
 * scroll distance the zoom takes, then the children. Progress is how far that stretch has scrolled.
 *
 * The band slides up under the site header (negative top margin = the header's height), and the
 * header reads `data-hero-band` to know when it is floating over the scene (ui/nav-header.tsx).
 *
 * The copy is plain server-rendered HTML on a dark background, so it is there before any script
 * runs. The scene (space/, three.js + NASA imagery) is a separate chunk fetched after mount, and it
 * draws only while the band is on screen. Without WebGL2 nothing is pinned: the opening screen with
 * its copy on the night-sky gradient, then the bands on the same dark ground, in plain page flow.
 */
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { clamp, smooth } from './lib/math.js';
import { SPIN_DEG_PER_S, heroVisibility, spaceState, spinK } from './timeline';

/** Canvas pixel ratio, stepped down one level at a time on a device that cannot keep up. */
const DPR_LEVELS = [1.75, 1.25, 1, 0.8];
/** Per second, the remaining distance to the scroll position shrinks to this share (~0.26s lag). */
const FOLLOW = 0.02;

type Space = {
  canvas: HTMLCanvasElement;
  setSize: (w: number, h: number, ratio: number) => void;
  update: (state: ReturnType<typeof spaceState>, t: number) => boolean;
  dispose: () => void;
};

/** How dark the map gets once the bands are over it. Enough for body copy, not so much it is gone. */
const DIM = 0.66;

/** Band progress over which the story is on screen, and over which its steps take their turns. */
const STORY = { in: [0.19, 0.29], out: [0.9, 0.98], steps: [0.24, 0.9] } as const;

export function WorldScroll({ hero: heroCopy, story: storyCopy, children }: { hero: React.ReactNode; story: React.ReactNode; children: React.ReactNode }) {
  const bandRef = useRef<HTMLDivElement>(null);
  const travelRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    const band = bandRef.current;
    const host = hostRef.current;
    const labels = labelsRef.current;
    const hero = heroRef.current;
    const travel = travelRef.current;
    const dim = dimRef.current;
    const story = storyRef.current;
    if (!band || !host || !labels || !hero || !travel || !dim || !story) return;
    const steps = Array.from(story.querySelectorAll<HTMLElement>('[data-story-step]'));
    if (typeof WebGL2RenderingContext === 'undefined') {
      setUnsupported(true);
      return;
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let space: Space | null = null;
    let glState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
    let disposed = false;
    let near = false;
    let raf = 0;
    let W = 1;
    let H = 1;
    let level = 0;
    let cur = -1; // shown progress; -1 until the first frame snaps it to the scroll position
    let last = 0;
    let spin = 0;
    let slow = 0;
    let frames = 0;
    let shownHero = -1;
    let shownDim = -1;
    let shownStory = -1;
    let shownStep = -1;
    let over = 0; // screens of the bands that have scrolled up over the map

    const pr = () => Math.min(window.devicePixelRatio || 1, DPR_LEVELS[level]!);

    function resize() {
      W = Math.max(1, host!.clientWidth);
      H = Math.max(1, host!.clientHeight);
      if (space) space.setSize(W, H, pr());
    }

    /** 0 on the opening screen, 1 when the zoom's stretch has scrolled by and the bands arrive. */
    function progress() {
      const scrolled = -band!.getBoundingClientRect().top;
      const distance = travel!.offsetHeight;
      over = (scrolled - distance) / H;
      return distance > 0 ? clamp(scrolled / distance) : 0;
    }

    /** The map dims over the first two thirds of a screen of the bands' arrival. */
    function applyDim() {
      const v = glState === 'ready' ? DIM * clamp(over / 0.66) : 0;
      if (Math.abs(v - shownDim) < 0.002) return;
      shownDim = v;
      dim!.style.opacity = v.toFixed(3);
    }

    /** The copy leaves as the zoom starts; once gone it must not catch clicks or tab stops. */
    function applyHero(p: number) {
      // Tied to the scroll alone, not to the scene being ready: the bands arrive either way.
      const v = heroVisibility(p);
      if (Math.abs(v - shownHero) < 0.002) return;
      shownHero = v;
      hero!.style.opacity = v.toFixed(3);
      hero!.style.transform = v > 0.999 ? '' : `translate3d(0, ${((v - 1) * 48).toFixed(1)}px, 0)`;
      hero!.style.visibility = v < 0.01 ? 'hidden' : '';
    }

    /** The story fades in as the hero copy goes and out before the bands arrive; one step is open. */
    function applyStory(p: number) {
      const v = smooth(STORY.in[0], STORY.in[1], p) * (1 - smooth(STORY.out[0], STORY.out[1], p));
      if (Math.abs(v - shownStory) >= 0.002) {
        shownStory = v;
        story!.style.opacity = v.toFixed(3);
      }
      const at = clamp((p - STORY.steps[0]) / (STORY.steps[1] - STORY.steps[0]));
      const step = Math.min(steps.length - 1, Math.floor(at * steps.length));
      if (step !== shownStep) {
        shownStep = step;
        steps.forEach((el, i) => el.toggleAttribute('data-active', i === step));
      }
    }

    function fail() {
      if (space) space.dispose();
      space = null;
      glState = 'failed';
      cancelAnimationFrame(raf);
      hero!.removeAttribute('style');
      story!.removeAttribute('style');
      setUnsupported(true);
    }

    function startGL() {
      if (glState !== 'idle') return;
      glState = 'loading';
      import('./space/index.js')
        .then(({ createSpace }) => createSpace({ host: host!, labels: labels!, reduce }))
        .then((sp: Space) => {
          if (disposed) {
            sp.dispose();
            return;
          }
          space = sp;
          sp.canvas.addEventListener('space-lost', fail);
          sp.setSize(W, H, pr());
          glState = 'ready';
          host!.style.opacity = '1';
          frames = 0;
          slow = 0;
        })
        .catch(() => {
          if (!disposed) fail();
        });
    }

    function frame(ts: number) {
      const t = ts / 1000;
      const dt = Math.min(0.1, t - last || 0.016);
      last = t;

      const target = progress();
      cur = cur < 0 ? target : cur + (target - cur) * (1 - Math.pow(reduce ? 0.0008 : FOLLOW, dt));
      if (Math.abs(target - cur) < 1e-4) cur = target;

      // The Earth turns on its own until the zoom begins. Wrapped only while idle, where it cannot be seen.
      if (!reduce) {
        const k = spinK(cur);
        spin += SPIN_DEG_PER_S * k * k * dt;
        if (k > 0.999) spin = ((((spin + 180) % 360) + 360) % 360) - 180;
      }

      applyHero(cur);
      applyStory(cur);
      applyDim();
      if (space) {
        space.update(spaceState(cur, t, W, H, reduce, spin), t);
        // A device that cannot hold ~30fps gets a smaller canvas, one step at a time.
        if (dt < 0.2 && level < DPR_LEVELS.length - 1 && ++frames > 50) {
          slow = slow * 0.9 + dt * 0.1;
          if (slow > 0.034 && (window.devicePixelRatio || 1) > DPR_LEVELS[level]! * 0.7) {
            level++;
            resize();
            slow = 0;
            frames = 0;
          }
        }
      }
      raf = requestAnimationFrame(frame);
    }

    // Draw only while the band is within a screen of the viewport.
    const io = new IntersectionObserver(
      ([entry]) => {
        const now = !!entry?.isIntersecting;
        if (now === near || glState === 'failed') return;
        near = now;
        cancelAnimationFrame(raf);
        if (near) {
          startGL();
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      },
      { rootMargin: '100% 0px' },
    );
    io.observe(band);
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      if (space) space.dispose();
    };
  }, []);

  return (
    <section
      ref={bandRef}
      data-hero-band
      className="world-band relative -mt-16 bg-[#02040a] xl:-mt-[76px]"
    >
      {/* No script, no scene: keep the opening screen, drop the empty scroll travel. */}
      <noscript>
        <style>{'.world-travel{display:none}.world-stage{position:relative}'}</style>
      </noscript>
      {/* Pinned only while there is a scene to pin: without one the copy would stay put and the
          bands would scroll straight over it. */}
      <div className={cn('world-stage h-screen overflow-hidden supports-[height:100svh]:h-[100svh]', unsupported ? 'relative' : 'sticky top-0')}>
        <div aria-hidden="true" className="world-sky absolute inset-0" />
        <div ref={hostRef} aria-hidden="true" className="world-host absolute inset-0 opacity-0 transition-opacity duration-1000" />
        <div ref={labelsRef} aria-hidden="true" className="world-labels pointer-events-none absolute inset-0 overflow-hidden" />
        <div ref={dimRef} aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[#02040a] opacity-0" />
        <div aria-hidden="true" className="world-top pointer-events-none absolute inset-x-0 top-0 h-40" />
        {/* Hidden until the scroll brings it in, and absent where nothing is pinned to bring it in over. */}
        <div ref={storyRef} className={cn('world-story pointer-events-none absolute inset-0 opacity-0', unsupported && 'hidden')}>
          {storyCopy}
        </div>
        <div ref={heroRef} className="absolute inset-0 will-change-[opacity,transform]">
          {heroCopy}
        </div>
      </div>
      {/* Scroll distance for the zoom; with no scene there is nothing to travel through. */}
      <div ref={travelRef} aria-hidden="true" className={cn('world-travel h-[200vh] md:h-[240vh]', unsupported && 'hidden')} />
      <div className="relative">{children}</div>
    </section>
  );
}
