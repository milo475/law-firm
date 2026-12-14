'use client';

/*
 * The home hero: a full-screen scene that stays pinned while the page scrolls past it. The Earth
 * turns slowly in space behind the hero copy (`children`); scrolling fades the copy out and zooms
 * in over Asia until Mongolia fills the frame, its border lit and a pin on Ulaanbaatar.
 *
 * The band slides up under the site header (negative top margin = the header's height), and the
 * header reads `data-hero-band` to know when it is floating over the scene (ui/nav-header.tsx).
 *
 * The copy is plain server-rendered HTML on a dark background, so it is there before any script
 * runs. The scene (space/, three.js + NASA imagery) is a separate chunk fetched after mount, and it
 * draws only while the band is on screen. Without WebGL2 the band is just the opening screen: one
 * screen tall, the copy on the night-sky gradient, nothing to scroll through.
 */
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { clamp } from './lib/math.js';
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

export function WorldScroll({ children }: { children: React.ReactNode }) {
  const bandRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    const band = bandRef.current;
    const host = hostRef.current;
    const labels = labelsRef.current;
    const hero = heroRef.current;
    if (!band || !host || !labels || !hero) return;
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

    const pr = () => Math.min(window.devicePixelRatio || 1, DPR_LEVELS[level]!);

    function resize() {
      W = Math.max(1, host!.clientWidth);
      H = Math.max(1, host!.clientHeight);
      if (space) space.setSize(W, H, pr());
    }

    /** 0 while the opening screen is the one pinned, 1 when the band's last screenful is. */
    function progress() {
      const rect = band!.getBoundingClientRect();
      const travel = rect.height - H;
      return travel > 0 ? clamp(-rect.top / travel) : 0;
    }

    /** The copy leaves as the zoom starts; once gone it must not catch clicks or tab stops. */
    function applyHero(p: number) {
      const v = glState === 'ready' ? heroVisibility(p) : 1;
      if (Math.abs(v - shownHero) < 0.002) return;
      shownHero = v;
      hero!.style.opacity = v.toFixed(3);
      hero!.style.transform = v > 0.999 ? '' : `translate3d(0, ${((v - 1) * 48).toFixed(1)}px, 0)`;
      hero!.style.visibility = v < 0.01 ? 'hidden' : '';
    }

    function fail() {
      if (space) space.dispose();
      space = null;
      glState = 'failed';
      cancelAnimationFrame(raf);
      hero!.removeAttribute('style');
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
      className={cn(
        'world-band relative -mt-16 bg-[#02040a] xl:-mt-[76px]',
        // Scroll travel for the zoom; with no scene there is nothing to travel through.
        unsupported ? 'h-screen supports-[height:100svh]:h-[100svh]' : 'h-[300vh] md:h-[340vh]',
      )}
    >
      {/* No script, no scene: keep the opening screen, drop the empty scroll travel. */}
      <noscript>
        <style>{'.world-band{height:100vh}'}</style>
      </noscript>
      <div className="sticky top-0 h-screen overflow-hidden supports-[height:100svh]:h-[100svh]">
        <div aria-hidden="true" className="world-sky absolute inset-0" />
        <div ref={hostRef} aria-hidden="true" className="world-host absolute inset-0 opacity-0 transition-opacity duration-1000" />
        <div ref={labelsRef} aria-hidden="true" className="world-labels pointer-events-none absolute inset-0 overflow-hidden" />
        <div aria-hidden="true" className="world-top pointer-events-none absolute inset-x-0 top-0 h-40" />
        <div ref={heroRef} className="absolute inset-0 will-change-[opacity,transform]">
          {children}
        </div>
      </div>
    </section>
  );
}
