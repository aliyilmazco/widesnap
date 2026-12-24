import { t } from "@/shared/i18n";

let countdownOverlay: HTMLElement | null = null;
let countdownInterval: ReturnType<typeof setInterval> | null = null;
let countdownTransitionTimeout: ReturnType<typeof setTimeout> | null = null;

export function startCountdown(seconds: number): void {
  removeCountdown();
  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const overlay = document.createElement("div");
  overlay.id = "fps-countdown-overlay";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-live", "assertive");
  overlay.setAttribute("aria-atomic", "true");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "rgba(9, 19, 33, 0.72)",
    fontFamily:
      '"Avenir Next", "Segoe UI Variable", "SF Pro Display", "Segoe UI", sans-serif',
  });

  const updateAnnouncement = (value: number): void => {
    overlay.setAttribute(
      "aria-label",
      value === 1
        ? t("captureCountdownOne")
        : t("captureCountdown", String(value)),
    );
  };
  updateAnnouncement(seconds);

  const counter = document.createElement("div");
  Object.assign(counter.style, {
    fontSize: "96px",
    fontWeight: "700",
    color: "white",
    textShadow: "0 4px 24px rgba(0,0,0,0.3)",
    transition: prefersReducedMotion
      ? "none"
      : "transform 0.3s ease, opacity 0.3s ease",
  });
  counter.textContent = String(seconds);
  overlay.appendChild(counter);

  document.body.appendChild(overlay);
  countdownOverlay = overlay;

  let remaining = seconds;
  countdownInterval = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      removeCountdown();
    } else {
      if (prefersReducedMotion) {
        counter.textContent = String(remaining);
        updateAnnouncement(remaining);
        return;
      }
      counter.style.transform = "scale(0.8)";
      counter.style.opacity = "0.5";
      if (countdownTransitionTimeout) {
        clearTimeout(countdownTransitionTimeout);
      }
      const nextValue = remaining;
      const transitionTimeout = setTimeout(() => {
        if (
          countdownTransitionTimeout !== transitionTimeout ||
          countdownOverlay !== overlay
        ) {
          return;
        }
        countdownTransitionTimeout = null;
        counter.textContent = String(nextValue);
        updateAnnouncement(nextValue);
        counter.style.transform = "scale(1)";
        counter.style.opacity = "1";
      }, 150);
      countdownTransitionTimeout = transitionTimeout;
    }
  }, 1000);
}

export function removeCountdown(): void {
  if (countdownTransitionTimeout) {
    clearTimeout(countdownTransitionTimeout);
    countdownTransitionTimeout = null;
  }
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  if (countdownOverlay) {
    countdownOverlay.remove();
    countdownOverlay = null;
  }
}
