import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { MapArtScene } from './scene';
import type { MapRenderer } from './renderer';

interface Props {
  svg: RefObject<SVGSVGElement | null>;
  scene: MapArtScene;
  onReady: (ready: boolean) => void;
}

export function PixiMap({ svg, scene, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(scene);
  const update = useRef<((scene: MapArtScene) => void) | null>(null);
  useLayoutEffect(() => {
    latest.current = scene;
    update.current?.(scene);
  }, [scene]);

  useEffect(() => {
    const element = host.current;
    const overlay = svg.current;
    if (!element || !overlay) return;
    const canvas = document.createElement('canvas');
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let disposed = false, failed = false, ready = false, laidOut = false;
    let frame = 0;
    let renderer: MapRenderer | null = null;
    let camera = '';

    const release = () => {
      const current = renderer;
      renderer = null;
      current?.destroy();
    };
    const fallback = (reason: unknown) => {
      if (disposed || failed) return;
      failed = true;
      update.current = null;
      window.cancelAnimationFrame(frame);
      canvas.remove();
      onReady(false);
      console.warn('PixiJS star map unavailable; using SVG.', reason);
      // Let the current draw or WebGL event finish before releasing the renderer.
      queueMicrotask(release);
    };
    const contextLost = () => fallback('WebGL context lost');
    const draw = (now: number) => {
      frame = 0;
      if (!renderer || !laidOut || disposed || failed || document.hidden) return;
      try {
        const animate = renderer.draw(now, media.matches);
        if (!ready) {
          ready = true;
          element.append(canvas);
          onReady(true);
        }
        if (animate) invalidate();
      } catch (error) {
        fallback(error);
      }
    };
    const invalidate = () => {
      if (!frame && !disposed && !failed && !document.hidden) frame = window.requestAnimationFrame(draw);
    };
    const layout = () => {
      if (!renderer || disposed || failed) return;
      try {
        const hostBounds = element.getBoundingClientRect();
        const svgBounds = overlay.getBoundingClientRect();
        const ctm = overlay.getScreenCTM();
        laidOut = !!ctm && hostBounds.width > 0 && hostBounds.height > 0 && svgBounds.width > 0 && svgBounds.height > 0;
        if (!ctm || !laidOut) return;
        const style = window.getComputedStyle(overlay);
        const left = parseFloat(style.paddingLeft), top = parseFloat(style.paddingTop);
        const x = svgBounds.left - hostBounds.left + left;
        const y = svgBounds.top - hostBounds.top + top;
        const w = Math.max(0, svgBounds.width - left - parseFloat(style.paddingRight));
        const h = Math.max(0, svgBounds.height - top - parseFloat(style.paddingBottom));
        const matrix = new DOMMatrix([ctm.a, ctm.b, ctm.c, ctm.d, ctm.e - hostBounds.left, ctm.f - hostBounds.top]);
        renderer.layout(hostBounds.width, hostBounds.height, Math.min(2, window.devicePixelRatio || 1), matrix, x, y, w, h);
        invalidate();
      } catch (error) {
        fallback(error);
      }
    };
    const setScene = (next: MapArtScene) => {
      if (!renderer || failed) return;
      try {
        renderer.update(next);
        if (camera !== next.viewBox) {
          camera = next.viewBox;
          layout();
        }
        invalidate();
      } catch (error) {
        fallback(error);
      }
    };
    const observer = new ResizeObserver(layout);
    observer.observe(element);
    observer.observe(overlay);
    canvas.addEventListener('webglcontextlost', contextLost);
    window.addEventListener('resize', layout);
    media.addEventListener('change', invalidate);
    document.addEventListener('visibilitychange', invalidate);
    void import('./renderer').then(async ({ createMapRenderer }) => {
      if (disposed) return;
      renderer = await createMapRenderer(canvas, () => disposed || failed);
      if (disposed || failed) { release(); return; }
      if (!renderer) return;
      update.current = setScene;
      setScene(latest.current);
    }).catch(fallback);

    return () => {
      disposed = true;
      update.current = null;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('webglcontextlost', contextLost);
      window.removeEventListener('resize', layout);
      media.removeEventListener('change', invalidate);
      document.removeEventListener('visibilitychange', invalidate);
      canvas.remove();
      release();
    };
  }, [svg, onReady]);

  return <div ref={host} className="ge-pixi-map" aria-hidden="true"/>;
}
