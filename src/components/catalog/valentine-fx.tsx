"use client";

import { useEffect, useRef } from "react";

export function ValentineFx() {
  const imageRef = useRef<HTMLImageElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const image = imageRef.current;
    const box = boxRef.current;
    if (!image || !box) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const mask = new Image();
    let stop: (() => void) | undefined;
    let idle: number;
    const hasIdle = "requestIdleCallback" in window;
    function reset() {
      if (hasIdle) window.cancelIdleCallback(idle);
      else clearTimeout(idle);
      stop?.();
      stop = undefined;
    }
    const start = () => {
      reset();
      if (motion.matches || !image.complete || image.naturalWidth !== 2400) return;
      const init = () => {
        if (!mask.src) {
          mask.src = "/brand/valentine-mask.png";
          return;
        }
        if (!mask.complete || !mask.naturalWidth || !image.complete) return;
        try {
          stop = animate(box, image, mask);
        } catch {
          // Nếu trình duyệt không tạo/đọc được canvas, giữ nguyên ảnh tĩnh.
          box.replaceChildren();
        }
      };
      idle = hasIdle
        ? window.requestIdleCallback(init, { timeout: 2000 })
        : window.setTimeout(init, 600);
    };
    image.addEventListener("load", start);
    mask.addEventListener("load", start);
    motion.addEventListener("change", start);
    start();
    return () => {
      reset();
      image.removeEventListener("load", start);
      mask.removeEventListener("load", start);
      motion.removeEventListener("change", start);
    };
  }, []);
  return (
    <>
      <picture>
        <source media="(min-width: 40rem)" srcSet="/brand/valentine-banner-2400x640.webp" />
        <img
          ref={imageRef}
          src="/brand/valentine-banner-2400x900.webp"
          alt=""
          fetchPriority="high"
          className="absolute inset-0 size-full object-cover"
        />
      </picture>
      <div
        ref={boxRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 mix-blend-screen"
      />
    </>
  );
}

function animate(box: HTMLElement, image: HTMLImageElement, mask: HTMLImageElement) {
  const height = image.naturalHeight;
  const ctx = layer(1, 1);
  const canvas = ctx.canvas;
  canvas.className = "fx-layer fx-fill";
  const paint = createPainter(ctx, image, mask);
  let frame = 0;
  let origin: number | undefined;
  let lastFrame = -1;
  const draw = (now: number) => {
    origin ??= now;
    // Giới hạn 30 lần vẽ/giây khi cuộn, tính vị trí theo thời gian thực.
    const elapsed = now - origin;
    const currentFrame = Math.floor(((elapsed + 0.5) * 30) / 1000);
    if (currentFrame !== lastFrame) {
      try {
        paint((elapsed % 10000) / 1000);
      } catch {
        stop();
        return;
      }
      lastFrame = currentFrame;
    }
    frame = requestAnimationFrame(draw);
  };
  const visibility = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(frame);
    if (entry?.isIntersecting) frame = requestAnimationFrame(draw);
  });
  const resize = new ResizeObserver(() => {
    // Vẽ theo mật độ điểm ảnh thực tế nhưng giữ hệ tọa độ gốc.
    canvas.width = Math.min(
      2400,
      Math.max(1, Math.round(box.clientWidth * window.devicePixelRatio)),
    );
    canvas.height = Math.round((canvas.width * height) / 2400);
    ctx.scale(canvas.width / 2400, canvas.height / height);
  });
  function stop() {
    cancelAnimationFrame(frame);
    visibility.disconnect();
    resize.disconnect();
    canvas.remove();
  }
  canvas.addEventListener("contextlost", stop, { once: true });
  box.append(canvas);
  resize.observe(box);
  visibility.observe(box);
  return stop;
}

function layer(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");
  return ctx;
}

type Point = [number, number];
function heartPoints(mobile: boolean) {
  const notch = mobile ? 72 : 44;
  const control = mobile ? 16.56 : 10.12;
  const pts: Point[] = [];
  for (const [x0, y0, x1, y1, x2, y2, x3, y3] of [
    [-307, 155, -307, 70, -240, 0, -149, 0],
    [-149, 0, -95, 0, -44, control, 0, notch],
    [0, notch, 44, control, 95, 0, 149, 0],
    [149, 0, 240, 0, 307, 70, 307, 155],
    [307, 155, 307, 276, 185, 377, 0, 505],
  ]) {
    for (let n = 0; n <= 2500; n++) {
      const t = n / 2500,
        u = 1 - t,
        x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
        y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
        a = Math.PI / 18,
        X = ((1628 + x * Math.cos(a) - y * Math.sin(a)) * 75) / 64,
        Y = (((mobile ? 73 : 118) + y * Math.cos(a) + x * Math.sin(a)) * 75) / 64 - 82;
      if (Y >= 405) break;
      const l = pts.at(-1);
      if (!l || Math.hypot(X - l[0], Y - l[1]) >= 0.5) pts.push([X, Y]);
    }
  }
  return pts;
}
const clamp = (x: number) => Math.max(0, Math.min(1, x)),
  pulse = (x: number, w: number) => Math.exp(-((x / w) ** 2));

function createPainter(
  ctx: CanvasRenderingContext2D,
  pic: HTMLImageElement,
  mat: HTMLImageElement,
) {
  const mobile = pic.naturalHeight === 900;
  const offset = mobile ? 132 : 0;
  const pts = heartPoints(mobile);
  const ring = layer(810, 440),
    silk = layer(880, 150),
    ribbon = layer(880, 150);
  function shine(x: number, y: number, size: number, v: number, angle = 0) {
    if (v < 0.003) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = v;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.5);
    g.addColorStop(0, "#ffffef");
    g.addColorStop(0.13, "#ffdfa995");
    g.addColorStop(0.45, "#ffae4c36");
    g.addColorStop(1, "#ff940000");
    ctx.fillStyle = g;
    ctx.fillRect(-size * 1.5, -size * 1.5, 3 * size, 3 * size);
    ctx.fillStyle = "#fffae9";
    for (let j = 0; j < 4; j++) {
      const r = size * (j % 2 ? 1.32 : 0.9);
      ctx.beginPath();
      ctx.moveTo(-size * 0.14, 0);
      ctx.quadraticCurveTo(-0.6, -1, 0, -r);
      ctx.quadraticCurveTo(0.6, -1, size * 0.14, 0);
      ctx.fill();
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
  }
  function sweep(
    c: CanvasRenderingContext2D,
    m: CanvasImageSource,
    x: number,
    y: number,
    w: number,
    h: number,
    p: number,
    k: number,
  ) {
    if (p <= 0 || p >= 1) return;
    // Dải sáng xiên luôn nằm trong khoảng ±170 px, kể cả trên mask nhẫn cao 440 px.
    const X = p * (w + 340) - 170;
    const left = Math.max(0, Math.floor(X - 170));
    const width = Math.min(w, Math.ceil(X + 170)) - left;
    c.clearRect(left, 0, width, h);
    c.globalCompositeOperation = "source-over";
    c.drawImage(m, left, 0, width, h, left, 0, width, h);
    c.globalCompositeOperation = "source-in";
    const g = c.createLinearGradient(X - 88, h * 0.5 - 26, X + 88, h * 0.5 + 26);
    (
      [
        [0, "#ffc36700"],
        [0.23, "#ffd87d26"],
        [0.45, "#fff3c683"],
        [0.5, "#ffffece0"],
        [0.55, "#fff2cd91"],
        [0.8, "#ffd18323"],
        [1, "#ffe19100"],
      ] as const
    ).forEach((a) => g.addColorStop(a[0], a[1]));
    c.fillStyle = g;
    c.fillRect(left, 0, width, h);
    ctx.globalAlpha = k;
    ctx.drawImage(c.canvas, left, 0, width, h, x + left, y, width, h);
    ctx.globalAlpha = 1;
  }
  const titleMat = layer(766, 89),
    titleShine = layer(766, 89);
  function makeTitle() {
    titleMat.drawImage(pic, -450, -212 - offset);
    const pixels = titleMat.getImageData(0, 0, 766, 89),
      a = pixels.data;
    for (let i = 0; i < a.length; i += 4) a[i + 3] = 255 * clamp((a[i + 1] - 9) / 145);
    titleMat.putImageData(pixels, 0, 0);
  }
  makeTitle();
  ribbon.drawImage(pic, -403, -460 - offset);
  const data = ribbon.getImageData(0, 0, 880, 150),
    d = data.data;
  for (let i = 0; i < d.length; i += 4)
    d[i + 3] = 255 * clamp((d[i + 1] - 23) / 32) * clamp((d[i + 1] - d[i + 2] + 10) / 25);
  ribbon.putImageData(data, 0, 0);
  function title(t: number) {
    const u = (t - 2.65) / 3.35;
    sweep(titleShine, titleMat.canvas, 450, 212, 766, 89, u, 1);
    if (u > 0 && u < 1) {
      const x = 450 + u * 1106 - 170;
      for (const [px, py] of [
        [528, 237],
        [731, 251],
        [816, 220],
        [1006, 249],
        [1102, 230],
      ]) {
        const f = pulse(x - px, 32);
        shine(px, py, 21 * f, 0.74 * f, 0.18);
      }
    }
  }

  return function paint(t: number) {
    ctx.clearRect(0, 0, 2400, pic.naturalHeight);
    ctx.save();
    ctx.translate(0, offset);
    ctx.globalCompositeOperation = "screen";
    {
      const u = ((t + 0.85) % 5) / 4.45,
        idx = Math.floor(u * (pts.length - 1)),
        power = clamp(u * 10) * clamp((1 - u) * 13);
      if (power > 0) {
        ctx.lineCap = "round";
        for (let j = 30; j >= 0; j--) {
          const a = pts[Math.max(0, idx - j * 10)],
            b = pts[Math.max(0, idx - j * 10 - 10)];
          ctx.beginPath();
          ctx.moveTo(...a);
          ctx.lineTo(...b);
          ctx.globalAlpha = power * (1 - j / 31) ** 1.7;
          ctx.strokeStyle = "#fffbd9";
          ctx.lineWidth = 6;
          ctx.stroke();
          ctx.globalAlpha *= 0.19;
          ctx.lineWidth = 15;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        shine(...pts[idx], 37 + 7 * Math.sin(t * 5), power, -0.19);
      }
    }
    sweep(ring, mat, 1370, 80, 810, 440, ((t + 0.08) % 5) / 3.82, 0.9);
    sweep(silk, ribbon.canvas, 403, 460, 880, 150, ((t + 1.25) % 10) / 8.4, 0.88);
    for (const [x, y, s, b] of [
      [1723, 151, 32, 1.56],
      [1708, 231, 23, 1.99],
      [1993, 343, 34, 2.82],
      [1944, 446, 26, 3.28],
      [2021, 304, 24, 4.68],
      [1703, 286, 29, 6.38],
      [1724, 150, 21, 7.06],
      [1951, 428, 32, 7.9],
      [2000, 328, 25, 8.58],
    ]) {
      const f = pulse(t - b, 0.165);
      shine(x, y, s * (0.45 + 0.55 * f), f, 0.18 + (t - b) * 0.85);
    }
    for (const [x, y, b] of [
      [192, 369, 0.52],
      [326, 346, 1.87],
      [390, 420, 3.12],
      [345, 546, 4.1],
      [225, 596, 5.13],
      [125, 347, 6.33],
      [274, 349, 7.52],
      [302, 494, 8.63],
      [149, 327, 9.35],
    ]) {
      const f = pulse(t - b, 0.29);
      shine(x + 2 * (t - b), y, 16 * f + 3, 0.89 * f, 0.25);
    }
    title(t);
    ctx.restore();
  };
}
