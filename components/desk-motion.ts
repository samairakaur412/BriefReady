/**
 * All movement on the desk. It only touches transform, opacity and the highlight,
 * and every run can be cut short: settle() always leaves the finished screen.
 */
interface Pen { readonly x: number; readonly y: number; readonly r: number }

export interface DeskMotion {
  /** Puts the pen back in its place. Call when the layout changes. */
  settle(): void;
  /** Moves an idle pen when the letter changes height. Never interrupts a movement. */
  rest(): void;
  /** The pen marks the message and its words fly to the brief. */
  replay(): Promise<void>;
  /** Marks a reply and flies its words to the items that changed. */
  playReply(ids: readonly string[]): Promise<void>;
  /** `jump` scrolls the page to the words even if the brief item leaves the screen. */
  pointTo(id: string, jump?: boolean): Promise<void>;
  gatherQuestions(): void;
  destroy(): void;
}

/** Past this many quotes the rest are marked together, so a replay stays under 4 seconds. */
const MARKED_BY_PEN = 6;
const SAFETY_MS = 6500;
const FULL = "100% 82%";

const HOP: Keyframe[] = [{ transform: "none" }, { transform: "translateY(-14px) rotate(-1.5deg)", offset: 0.4 }, { transform: "translateY(2px)", offset: 0.8 }, { transform: "none" }];

const onScreen = (rect: DOMRect) => rect.top >= 0 && rect.bottom <= window.innerHeight;

export const prefersCalm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createDeskMotion(root: HTMLElement): DeskMotion {
  const all = <T extends HTMLElement = HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const one = (selector: string) => root.querySelector<HTMLElement>(selector);
  const itemCard = (id: string) => one(`[data-item="${CSS.escape(id)}"]`);
  const marksFor = (id: string) => all("[data-quotes]").filter((el) => el.dataset.quotes?.split(" ").includes(id));

  const live = new Set<Animation>();
  let run = 0;
  /** The pen is standing at some words, so a scroll must not send it back to the tray. */
  let holding = false;
  let pen: Pen = { x: 0, y: 0, r: 0 };

  const box = (rect: DOMRect) => {
    const base = root.getBoundingClientRect();
    return { left: rect.left - base.left, right: rect.right - base.left, top: rect.top - base.top, width: rect.width, height: rect.height };
  };
  const at = ({ x, y, r }: Pen) => `translate(${x - 5}px, ${y - 40}px) rotate(${r}deg)`;
  const place = (next: Pen) => {
    pen = next;
    const el = one("[data-pen]");
    if (!el) return;
    el.style.transform = at(next);
    el.style.visibility = "visible";
  };
  const animate = async (el: HTMLElement | SVGElement, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const animation = el.animate(frames, options);
    live.add(animation);
    try {
      await animation.finished;
    } finally {
      live.delete(animation);
    }
  };
  /** For movement nobody waits for. Cancelling it is not an error. */
  const flourish = (...args: Parameters<typeof animate>) => void animate(...args).catch(() => {});
  /** Lets a promise be awaited later without an error if it is cancelled first. */
  const later = (promise: Promise<void>) => {
    promise.catch(() => {});
    return promise;
  };
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  const resting = (): Pen => {
    const tray = one("[data-tray]");
    if (!tray) return pen;
    const b = box(tray.getBoundingClientRect());
    return { x: b.left + b.width * 0.3, y: b.top + 72, r: 5 };
  };

  const hop = (next: Pen, duration: number, lift = 34) => {
    const from = pen;
    place(next);
    const el = one("[data-pen]");
    if (!el) return Promise.resolve();
    const middle: Pen = { x: (from.x + next.x) / 2, y: (from.y + next.y) / 2 - lift, r: (from.r + next.r) / 2 - 9 };
    return animate(el, [{ transform: at(from) }, { transform: at(middle), offset: 0.5 }, { transform: at(next) }], { duration, easing: "cubic-bezier(.45,.05,.3,1)" });
  };

  /** Draws the highlighter along the words, line by line. */
  async function stroke(marks: readonly HTMLElement[], duration: number) {
    const el = one("[data-pen]");
    if (!el) return;
    for (const mark of marks) mark.style.backgroundSize = "0 82%";
    const total = marks.flatMap((m) => [...m.getClientRects()]).reduce((sum, r) => sum + r.width, 0) || 1;
    let first = true;
    for (const mark of marks) {
      const lines = [...mark.getClientRects()].map(box);
      const width = lines.reduce((sum, r) => sum + r.width, 0) || 1;
      let done = 0;
      for (const line of lines) {
        await hop({ x: line.left, y: line.top + line.height * 0.72, r: -40 }, first ? 180 : 100);
        first = false;
        const from = pen;
        const to: Pen = { x: line.right + 3, y: line.top + line.height * 0.66, r: -33 };
        const start = `${(done / width) * 100}% 82%`;
        done += line.width;
        const end = `${(done / width) * 100}% 82%`;
        const time = Math.max(90, (duration * line.width) / total);
        place(to);
        mark.style.backgroundSize = end;
        await Promise.all([
          animate(el, [{ transform: at(from) }, { transform: at({ x: (from.x + to.x) / 2, y: from.y + 3, r: -38 }), offset: 0.5 }, { transform: at(to) }], { duration: time }),
          animate(mark, [{ backgroundSize: start }, { backgroundSize: end }], { duration: time }),
        ]);
      }
      mark.style.backgroundSize = FULL;
    }
  }

  /** Lifts a strip off the letter and lands it in the brief. */
  async function fly(from: HTMLElement, card: HTMLElement, text: string) {
    const target = card.querySelector<HTMLElement>("[data-landing]") ?? card;
    const start = box(from.getClientRects()[0] ?? from.getBoundingClientRect());
    const end = box(target.getBoundingClientRect());
    const ghost = document.createElement("div");
    ghost.className = text ? "ghost" : "ghost ghost--empty";
    ghost.setAttribute("aria-hidden", "true");
    ghost.textContent = text;
    root.append(ghost);
    const dx = end.left - start.left;
    const dy = end.top - start.top;
    const lift = Math.min(130, 60 + Math.abs(dx) * 0.12);
    const step = (x: number, y: number, r: number, scale: number) => `translate(${start.left + x}px, ${start.top + y}px) rotate(${r}deg) scale(${scale})`;
    try {
      await animate(ghost, [
        { transform: step(0, 0, -1, 1.15) },
        { transform: step(dx * 0.12, -26, -9, 1.3), offset: 0.2 },
        { transform: step(dx * 0.55, dy * 0.5 - lift, 8, 1.22), offset: 0.6 },
        { transform: step(dx, dy, -1, 1) },
      ], { duration: 560, easing: "cubic-bezier(.4,.1,.5,1)" });
    } finally {
      ghost.remove();
    }
    card.style.opacity = "1";
    flourish(card, [
      { transform: "scale(1.07, .88)" },
      { transform: "translateY(-9px) scale(.98, 1.05)", offset: 0.35 },
      { transform: "translateY(2px) scale(1.015, .97)", offset: 0.65 },
      { transform: "none" },
    ], { duration: 420, easing: "ease-out" });
    await stampOrScribble(card);
  }

  async function stampOrScribble(card: HTMLElement) {
    const mark = card.querySelector<SVGElement>("[data-mark]");
    if (!mark) return;
    if (mark.dataset.mark === "confirmed") {
      mark.style.opacity = "0";
      await wait(110);
      mark.style.opacity = "";
      await animate(mark, [{ transform: "scale(2.7)", opacity: 0 }, { transform: "scale(.86)", opacity: 1, offset: 0.7 }, { transform: "none" }], { duration: 230, easing: "ease-in" });
      flourish(card, [{ transform: "none" }, { transform: "translate(3px, 3px) rotate(.7deg)" }, { transform: "translate(-2px, 1px) rotate(-.5deg)" }, { transform: "none" }], { duration: 190 });
    } else {
      mark.querySelectorAll<SVGElement>("path").forEach((path, i) =>
        flourish(path, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: i ? 80 : 380, delay: i * 380, fill: "backwards" }));
      flourish(card, [{ transform: "none" }, { transform: "rotate(1.8deg)" }, { transform: "rotate(-1.6deg)" }, { transform: "rotate(.9deg)" }, { transform: "none" }], { duration: 560, delay: 120 });
    }
  }

  /** Marks the quotes on the letters, then lands each one on its card. */
  async function markAndFly(cards: readonly HTMLElement[], stillRunning: () => void) {
    const quoted = cards.flatMap((card) => {
      const marks = marksFor(card.dataset.item ?? "");
      return marks.length > 0 ? [{ card, marks }] : [];
    });
    const strip = (card: HTMLElement) => card.querySelector("[data-landing]")?.textContent ?? "";
    const inView = ({ marks }: { marks: HTMLElement[] }) => {
      const rect = marks[0]?.getBoundingClientRect();
      const frame = marks[0]?.closest("[data-words]")?.getBoundingClientRect();
      return !!rect && !!frame && rect.top >= Math.max(0, frame.top - 4) && rect.bottom <= Math.min(window.innerHeight, frame.bottom + 4);
    };
    const byPen = quoted.filter(inView).slice(0, MARKED_BY_PEN);
    const flights: Promise<void>[] = [];
    for (const { card, marks } of byPen) {
      await stroke(marks, 240);
      stillRunning();
      const [from] = marks;
      if (from) flights.push(later(fly(from, card, strip(card))));
    }
    for (const { card, marks } of quoted.filter((entry) => !byPen.includes(entry))) {
      for (const mark of marks) {
        mark.style.backgroundSize = FULL;
        flourish(mark, [{ backgroundSize: "0 82%" }, { backgroundSize: FULL }], { duration: 300 });
      }
      card.style.opacity = "1";
      flourish(card, [{ opacity: 0, transform: "translateY(-12px)" }, { opacity: 1, transform: "none" }], { duration: 260 });
    }
    return { flights };
  }

  async function playReply(ids: readonly string[]) {
    settle();
    if (prefersCalm()) return;
    const id = run;
    const stillRunning = () => {
      if (id !== run) throw new Error("cut short");
    };
    const cards = ids.flatMap((itemId) => itemCard(itemId) ?? []);
    for (const card of cards) {
      card.style.opacity = "0";
      for (const mark of marksFor(card.dataset.item ?? "")) mark.style.backgroundSize = "0 82%";
    }
    const safety = setTimeout(() => id === run && settle(), SAFETY_MS);
    try {
      const { flights } = await markAndFly(cards, stillRunning);
      await Promise.all([hop(resting(), 420, 80), ...flights]);
    } catch {
      // Cut short by the user or a new run.
    } finally {
      clearTimeout(safety);
      if (id === run) settle();
    }
  }

  function settle() {
    run++;
    holding = false;
    for (const animation of live) animation.cancel();
    live.clear();
    all(".ghost").forEach((ghost) => ghost.remove());
    delete root.dataset.replay;
    all("[data-item], [data-hole]").forEach((el) => (el.style.opacity = ""));
    all("[data-quotes]").forEach((el) => (el.style.backgroundSize = ""));
    root.querySelectorAll<SVGElement>("[data-mark]").forEach((el) => (el.style.opacity = ""));
    place(resting());
  }

  function rest() {
    if (!holding && live.size === 0 && root.dataset.replay === undefined) place(resting());
  }

  async function replay() {
    // Plays even when the computer asks for less movement: the user pressed a button to see this.
    settle();
    const id = run;
    const stillRunning = () => {
      if (id !== run) throw new Error("cut short");
    };
    root.dataset.replay = "";
    const safety = setTimeout(() => id === run && settle(), SAFETY_MS);
    try {
      all("[data-slip]").forEach((slip, i) => flourish(slip, [
        { transform: "translate(70px, -150px) rotate(16deg)", opacity: 0 },
        { transform: "translate(-5px, 5px) rotate(-2deg)", opacity: 1, offset: 0.75 },
        { transform: "none", opacity: 1 },
      ], { duration: 400, delay: i * 100, easing: "ease-out", fill: "backwards" }));

      const { flights } = await markAndFly(all("[data-item]"), stillRunning);

      const back = later(hop(resting(), 420, 80));
      for (const hole of all("[data-hole]")) {
        hole.style.opacity = "1";
        flourish(hole, [{ transform: "scale(.2)" }, { transform: "scale(1.14)", offset: 0.6 }, { transform: "none" }], { duration: 220 });
        const card = itemCard(hole.dataset.hole ?? "");
        if (card) flights.push(later(fly(hole, card, "")));
        await wait(90);
        stillRunning();
      }
      await Promise.all([back, ...flights]);
    } catch {
      // Cut short by the user or a new run. settle() has already tidied up.
    } finally {
      clearTimeout(safety);
      if (id === run) settle();
    }
  }

  /**
   * Scrolls to the client's words. It won't scroll the page if that would hide the item the
   * user just chose (as on a phone), unless they asked for it with "Show in message".
   */
  function bringIntoView(target: HTMLElement, card: HTMLElement | null, jump: boolean): boolean {
    const behavior = prefersCalm() ? "auto" : "smooth";
    let moved = false;
    const words = target.closest<HTMLElement>("[data-words]");
    if (words?.contains(target) && words.scrollHeight > words.clientHeight + 1) {
      const frame = words.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      if (rect.top < frame.top || rect.bottom > frame.bottom) {
        words.scrollTo({ top: words.scrollTop + rect.top - frame.top - frame.height / 2, behavior });
        moved = true;
      }
    }
    const rect = (words?.contains(target) && moved ? words : target).getBoundingClientRect();
    if (onScreen(rect)) return moved;
    const cardRect = card?.getBoundingClientRect();
    const shift = rect.top + rect.height / 2 - window.innerHeight / 2;
    const cardStays = !!cardRect && cardRect.top - shift >= 0 && cardRect.bottom - shift <= window.innerHeight;
    if (!jump && !cardStays) return moved;
    window.scrollBy({ top: shift, behavior });
    return true;
  }

  async function pointTo(itemId: string, jump = false) {
    settle();
    const id = run;
    const marks = marksFor(itemId);
    const hole = one(`[data-hole="${CSS.escape(itemId)}"]`);
    const target = marks[0] ?? hole;
    if (!target) return;
    const card = itemCard(itemId);
    if (bringIntoView(target, card, jump)) {
      if (!prefersCalm()) await wait(380);
      if (id !== run) return;
      place(resting());
    }
    if (!onScreen(target.getBoundingClientRect())) {
      if (card && !prefersCalm()) flourish(card, HOP, { duration: 340 });
      return;
    }
    if (prefersCalm()) {
      // Less movement, not none: the pen appears at the end of the words, then goes back.
      const end = [...(marks.at(-1)?.getClientRects() ?? [])].map(box).at(-1);
      if (!end) return;
      place({ x: end.right + 3, y: end.top + end.height * 0.66, r: -33 });
      holding = true;
      await wait(1200);
      if (id !== run) return;
      holding = false;
      place(resting());
      return;
    }
    if (card) flourish(card, HOP, { duration: 340 });
    try {
      if (marks.length > 0) {
        await stroke(marks, 360);
        await wait(160);
        if (id === run) await hop(resting(), 420, 60);
      } else if (hole) {
        await animate(hole, [{ transform: "none" }, { transform: "scale(1.12)" }, { transform: "scale(.95)" }, { transform: "scale(1.06)" }, { transform: "none" }], { duration: 620 });
      }
    } catch {
      // A newer action took over.
    }
  }

  function gatherQuestions() {
    if (prefersCalm()) return;
    const slips = all("[data-slip]");
    const top = slips[0]?.getBoundingClientRect().top ?? 0;
    slips.forEach((slip, i) => {
      const pile = `translate(${i * 3}px, ${top - slip.getBoundingClientRect().top + i * 5}px) rotate(${[-2, 1.5, -1, 1][i % 4]}deg)`;
      flourish(slip, [
        { transform: "none", easing: "cubic-bezier(.3,1.5,.5,1)" },
        { transform: pile, offset: 0.2 },
        { transform: pile, offset: 0.75, easing: "cubic-bezier(.3,1.3,.5,1)" },
        { transform: "none" },
      ], { duration: 1700, delay: i * 35 });
    });
  }

  return { settle, rest, replay, playReply, pointTo, gatherQuestions, destroy: settle };
}
