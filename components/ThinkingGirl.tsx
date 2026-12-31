"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

/** How far a pupil can go before it would leave the eye, as a share of its own size. */
const REACH = 0.86;
/** Past this distance from the eye the pupil is already at its edge. */
const FAR = 260;

/** The girl who peeks over the line. Her eyes follow the pointer, and look down at the box while someone types. */
export function ThinkingGirl() {
  const scene = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const eyes = [...(scene.current?.querySelectorAll<HTMLElement>("[data-eye]") ?? [])];
    let frame = 0;
    let target = { x: 0, y: 0 };

    function look() {
      frame = 0;
      for (const eye of eyes) {
        const rect = eye.getBoundingClientRect();
        const dx = target.x - (rect.left + rect.width / 2);
        const dy = target.y - (rect.top + rect.height / 2);
        const away = Math.hypot(dx, dy) || 1;
        const share = (Math.min(1, away / FAR) * REACH * 100) / away;
        eye.style.setProperty("--look", `${(dx * share).toFixed(1)}% ${(dy * share).toFixed(1)}%`);
      }
    }
    function lookAt(x: number, y: number) {
      target = { x, y };
      frame ||= requestAnimationFrame(look);
    }
    const onPointer = (event: PointerEvent) => lookAt(event.clientX, event.clientY);
    const onType = (event: Event) => {
      if (!(event.target instanceof HTMLTextAreaElement)) return;
      const box = event.target.getBoundingClientRect();
      lookAt(box.left + box.width / 2, box.top + box.height / 2);
    };

    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });
    window.addEventListener("input", onType);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("input", onType);
    };
  }, []);

  const art = { unoptimized: true, preload: true, draggable: false } as const;
  return (
    <div className="scene" ref={scene} aria-hidden="true">
      <Image {...art} alt="" className="scene__paper" src="/landing/scene.webp" width={1536} height={752} />
      <Image {...art} alt="" className="scene__question scene__question--big" src="/landing/question-big.webp" width={118} height={176} />
      <Image {...art} alt="" className="scene__question scene__question--left" src="/landing/question-left.webp" width={46} height={62} />
      <Image {...art} alt="" className="scene__question scene__question--right" src="/landing/question-right.webp" width={52} height={76} />
      <div className="scene__behind">
        <div className="girl">
          <Image {...art} alt="" className="girl__body" src="/landing/girl.webp" width={1280} height={767} />
          <span className="girl__eye girl__eye--left" data-eye><Image {...art} alt="" src="/landing/pupil.webp" width={52} height={52} /></span>
          <span className="girl__eye girl__eye--right" data-eye><Image {...art} alt="" src="/landing/pupil.webp" width={52} height={52} /></span>
          <Image {...art} alt="" className="girl__bird" src="/landing/bird.webp" width={220} height={178} />
        </div>
      </div>
      <Image {...art} alt="" className="scene__fingers" src="/landing/fingers.webp" width={180} height={46} />
    </div>
  );
}
