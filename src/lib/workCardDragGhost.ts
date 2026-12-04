import type { DragEvent as ReactDragEvent } from "react";

export type WorkCardDragGhost = {
  move: (clientX: number, clientY: number) => void;
  /** Animate tilt back to flat in place, then remove. */
  dispose: () => Promise<void>;
  /**
   * Fly to a screen rect (untilt + translate) and stay there.
   * Caller should reveal the real card, then call remove().
   */
  landAt: (target: {
    left: number;
    top: number;
    width?: number;
  }) => Promise<void>;
  /**
   * Fly toward a point, shrink + fade out (e.g. drop onto a release chip).
   * Does not restore the source card — caller should.
   */
  absorbAt: (target: { x: number; y: number }) => Promise<void>;
  /** Remove immediately without animation. */
  remove: () => void;
};

type Options = {
  rotateDeg?: number;
  scale?: number;
  durationMs?: number;
  landDurationMs?: number;
  /** 0–1; default keeps the card readable without fully covering drop targets. */
  opacity?: number;
  /**
   * When the pointer is over this element (CSS selector), shift the ghost
   * below that element's bottom so the drop target stays visible.
   */
  dodgeSelector?: string;
};

function waitTransition(
  el: HTMLElement,
  propertyName: string,
  fallbackMs: number
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      el.removeEventListener("transitionend", onEnd);
      resolve();
    };
    const onEnd = (event: TransitionEvent) => {
      if (event.target !== el) return;
      if (event.propertyName !== propertyName) return;
      finish();
    };
    el.addEventListener("transitionend", onEnd);
    window.setTimeout(finish, fallbackMs);
  });
}

/**
 * Custom drag preview that can animate tilt in/out and land on drop.
 * Native setDragImage is a frozen bitmap, so we hide it and follow the pointer instead.
 */
export function startWorkCardDragGhost(
  event: ReactDragEvent<HTMLElement>,
  options: Options = {}
): WorkCardDragGhost {
  const rotateDeg = options.rotateDeg ?? 3;
  const scale = options.scale ?? 1;
  const durationMs = options.durationMs ?? 160;
  const landDurationMs = options.landDurationMs ?? 220;
  const absorbDurationMs = 280;
  const opacity = options.opacity ?? 0.72;
  const dodgeSelector = options.dodgeSelector;
  const ease = "cubic-bezier(0.2, 0.8, 0.2, 1)";

  const source = event.currentTarget;
  const rect = source.getBoundingClientRect();
  const offsetX = event.clientX - rect.left;
  const offsetY = event.clientY - rect.top;

  // Chrome ignores setDragImage unless the node is in the document. An
  // off-DOM canvas leaves the native semi-transparent preview visible,
  // which stacks on our custom ghost and looks like a blurred duplicate.
  const blank = document.createElement("img");
  blank.alt = "";
  blank.width = 1;
  blank.height = 1;
  blank.src =
    "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  blank.style.cssText =
    "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;";
  document.body.appendChild(blank);
  event.dataTransfer.setDragImage(blank, 0, 0);

  const wrap = document.createElement("div");
  wrap.dataset.workCardDragGhost = "true";
  wrap.style.position = "fixed";
  wrap.style.left = "0";
  wrap.style.top = "0";
  wrap.style.zIndex = "9999";
  wrap.style.pointerEvents = "none";
  wrap.style.willChange = "transform";

  const ghost = source.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("draggable");
  // Drop landing looks up real cards by these ids — strip so the clone
  // cannot be mistaken for the destination (leaves a stuck duplicate).
  ghost.removeAttribute("data-sprint-issue-id");
  ghost.removeAttribute("data-issue-card");
  ghost.querySelectorAll("[data-sprint-issue-id], [data-issue-card]").forEach(
    (node) => {
      node.removeAttribute("data-sprint-issue-id");
      node.removeAttribute("data-issue-card");
    }
  );
  ghost.style.width = `${rect.width}px`;
  ghost.style.margin = "0";
  ghost.style.boxSizing = "border-box";
  ghost.style.opacity = String(opacity);
  ghost.style.transformOrigin = `${offsetX}px ${offsetY}px`;
  ghost.style.transform = "rotate(0deg) scale(1)";
  ghost.style.transition = `transform ${durationMs}ms ${ease}`;
  ghost.style.boxShadow = "var(--shadow-lg, 0 12px 28px rgba(0,0,0,0.18))";
  wrap.appendChild(ghost);
  document.body.appendChild(wrap);

  // Hide the source immediately so it can't stack under the floating clone.
  source.style.opacity = "0";

  function place(clientX: number, clientY: number) {
    let top = clientY - offsetY;
    if (dodgeSelector) {
      const strip = document.querySelector(dodgeSelector);
      if (strip instanceof HTMLElement) {
        const bounds = strip.getBoundingClientRect();
        const overStrip =
          clientX >= bounds.left &&
          clientX <= bounds.right &&
          clientY >= bounds.top - 12 &&
          clientY <= bounds.bottom + 20;
        if (overStrip) {
          top = Math.max(top, bounds.bottom + 10);
        }
      }
    }
    wrap.style.transition = "none";
    wrap.style.transform = `translate(${clientX - offsetX}px, ${top}px)`;
  }
  place(event.clientX, event.clientY);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!wrap.isConnected) return;
      ghost.style.transform = `rotate(${rotateDeg}deg) scale(${scale})`;
    });
  });

  function onDragOver(nativeEvent: DragEvent) {
    place(nativeEvent.clientX, nativeEvent.clientY);
  }
  document.addEventListener("dragover", onDragOver);

  let disposed = false;

  function cleanupListeners() {
    document.removeEventListener("dragover", onDragOver);
  }

  function cleanupBlank() {
    if (blank.isConnected) blank.remove();
  }

  function restoreSource() {
    if (source.isConnected) source.style.opacity = "";
  }

  function remove() {
    disposed = true;
    cleanupListeners();
    cleanupBlank();
    restoreSource();
    if (wrap.isConnected) wrap.remove();
  }

  async function dispose(): Promise<void> {
    if (disposed) {
      // Prior landAt/dispose may have finished the animation but left the wrap
      // for the caller — never leave a stranded ghost behind.
      remove();
      return;
    }
    disposed = true;
    cleanupListeners();
    cleanupBlank();
    restoreSource();
    if (!wrap.isConnected) return;
    ghost.style.transition = `transform ${durationMs}ms ${ease}`;
    ghost.style.transform = "rotate(0deg) scale(1)";
    await waitTransition(ghost, "transform", durationMs + 80);
    if (wrap.isConnected) wrap.remove();
  }

  async function landAt(target: {
    left: number;
    top: number;
    width?: number;
  }): Promise<void> {
    if (disposed) {
      remove();
      return;
    }
    disposed = true;
    cleanupListeners();
    cleanupBlank();

    if (!wrap.isConnected) {
      restoreSource();
      return;
    }

    if (typeof target.width === "number" && target.width > 0) {
      ghost.style.width = `${target.width}px`;
    }

    // Enable fly transition after freezing current transform.
    void wrap.getBoundingClientRect();
    wrap.style.transition = `transform ${landDurationMs}ms ${ease}`;
    ghost.style.transition = `transform ${landDurationMs}ms ${ease}, box-shadow ${landDurationMs}ms ${ease}`;
    void wrap.getBoundingClientRect();

    wrap.style.transform = `translate(${target.left}px, ${target.top}px)`;
    ghost.style.transform = "rotate(0deg) scale(1)";
    ghost.style.boxShadow = "none";

    await Promise.all([
      waitTransition(wrap, "transform", landDurationMs + 80),
      waitTransition(ghost, "transform", landDurationMs + 80),
    ]);
    // Leave the ghost in place so the caller can reveal the real card
    // underneath before removing — avoids a one-frame blank flash.
  }

  async function absorbAt(target: { x: number; y: number }): Promise<void> {
    if (disposed) {
      remove();
      return;
    }
    disposed = true;
    cleanupListeners();
    cleanupBlank();

    if (!wrap.isConnected) return;

    const ghostWidth = ghost.offsetWidth || rect.width;
    const ghostHeight = ghost.offsetHeight || rect.height;
    ghost.style.transformOrigin = "50% 50%";

    void wrap.getBoundingClientRect();
    const absorbEase = "cubic-bezier(0.32, 0.72, 0, 1)";
    wrap.style.transition = `transform ${absorbDurationMs}ms ${absorbEase}`;
    ghost.style.transition = [
      `transform ${absorbDurationMs}ms ${absorbEase}`,
      `opacity ${absorbDurationMs}ms ${absorbEase}`,
      `box-shadow ${absorbDurationMs}ms ${absorbEase}`,
    ].join(", ");
    void wrap.getBoundingClientRect();

    wrap.style.transform = `translate(${target.x - ghostWidth / 2}px, ${
      target.y - ghostHeight / 2
    }px)`;
    ghost.style.transform = "rotate(0deg) scale(0.08)";
    ghost.style.opacity = "0";
    ghost.style.boxShadow = "none";

    await Promise.all([
      waitTransition(wrap, "transform", absorbDurationMs + 80),
      waitTransition(ghost, "transform", absorbDurationMs + 80),
    ]);
    if (wrap.isConnected) wrap.remove();
  }

  return { move: place, dispose, landAt, absorbAt, remove };
}

/** Wait for the next paint(s) so layout after a React update is readable. */
export function waitForPaint(frames = 2): Promise<void> {
  return new Promise((resolve) => {
    let left = frames;
    const tick = () => {
      left -= 1;
      if (left <= 0) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
