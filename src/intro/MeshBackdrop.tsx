import { useEffect, useRef, type MutableRefObject } from 'react';
import { mulberry32 } from './geo';

interface MeshBackdropProps {
  progressRef: MutableRefObject<number>;
  /** Reduced motion: draw one static frame, no drift. */
  static?: boolean;
}

interface MeshNode {
  x: number;
  y: number;
  depth: number;
  radius: number;
}

interface MeshLink {
  from: number;
  to: number;
  alpha: number;
}

/**
 * Faint 2D network mesh that fills the screen behind the globe. Lines are
 * drawn from a seeded layout so the pattern is stable across renders; the
 * layer only drifts with scroll/parallax, so it stays cheap.
 */
export default function MeshBackdrop({ progressRef, static: isStatic = false }: MeshBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const random = mulberry32(0x4f1bbcdc);
    let width = 0;
    let height = 0;
    let nodes: MeshNode[] = [];
    let links: MeshLink[] = [];

    const build = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      const density = Math.round((width * height) / 26000);
      const count = Math.max(28, Math.min(120, density));
      const seeded = mulberry32(0x4f1bbcdc + count);
      nodes = Array.from({ length: count }, () => ({
        x: seeded() * width,
        y: seeded() * height,
        depth: 0.35 + seeded() * 1.25,
        radius: 0.6 + seeded() * 1.5,
      }));

      links = [];
      nodes.forEach((node, index) => {
        const partnerCount = 1 + Math.floor(seeded() * 2);
        for (let i = 0; i < partnerCount; i += 1) {
          const partner = Math.floor(seeded() * nodes.length);
          if (partner === index) continue;
          const distance = Math.hypot(nodes[partner].x - node.x, nodes[partner].y - node.y);
          if (distance > Math.min(width, height) * 0.32) continue;
          links.push({ from: index, to: partner, alpha: 0.06 + seeded() * 0.12 });
        }
      });
    };

    const draw = (time: number, scroll: number) => {
      context.clearRect(0, 0, width, height);

      const drift = isStatic ? 0 : time / 1000;
      const offsetY = scroll * -70;
      const offsetX = isStatic ? 0 : Math.sin(drift * 0.12) * 10;

      const projected = nodes.map((node) => ({
        x: node.x + offsetX * node.depth,
        y: node.y + offsetY * node.depth + (isStatic ? 0 : Math.sin(drift * 0.25 + node.x) * 1.6),
        radius: node.radius,
        depth: node.depth,
      }));

      context.lineWidth = 0.6;
      links.forEach((link) => {
        const from = projected[link.from];
        const to = projected[link.to];
        if (!from || !to) return;
        context.strokeStyle = `rgba(56, 189, 248, ${link.alpha})`;
        context.beginPath();
        context.moveTo(from.x, from.y);
        context.lineTo(to.x, to.y);
        context.stroke();
      });

      projected.forEach((node) => {
        context.fillStyle = `rgba(125, 211, 252, ${0.16 + node.depth * 0.12})`;
        context.beginPath();
        context.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        context.fill();
      });
    };

    build();
    draw(0, 0);

    if (isStatic) {
      const onResize = () => {
        build();
        draw(0, 0);
      };
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }

    let frame = 0;
    let visible = !document.hidden;
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (!visible) return;
      draw(time, progressRef.current);
    };
    frame = requestAnimationFrame(loop);

    const onResize = () => {
      build();
      draw(performance.now(), progressRef.current);
    };
    const onVisibility = () => {
      visible = !document.hidden;
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      random();
    };
  }, [isStatic, progressRef]);

  return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}
