interface SavedScrollPosition {
  x: number;
  y: number;
  targetY: number;
}

interface CaptureLeaseDeps {
  getScrollY: () => number;
  getWindowScroll: () => Pick<SavedScrollPosition, "x" | "y">;
  restoreFixedElements: () => void;
  restoreWindowScroll: (position: SavedScrollPosition) => { x: number; y: number };
  scrollTo: (y: number) => unknown;
  timeoutMs?: number;
  windowScrollTo: (x: number, y: number) => void;
}

const DEFAULT_CAPTURE_LEASE_TIMEOUT_MS = 10_000;

export function createCaptureLease({
  getScrollY,
  getWindowScroll,
  restoreFixedElements,
  restoreWindowScroll,
  scrollTo,
  timeoutMs = DEFAULT_CAPTURE_LEASE_TIMEOUT_MS,
  windowScrollTo,
}: CaptureLeaseDeps) {
  let owner: string | null = null;
  let savedPosition: SavedScrollPosition | null = null;
  let watchdog: ReturnType<typeof setTimeout> | null = null;

  function clearWatchdog(): void {
    if (watchdog !== null) {
      clearTimeout(watchdog);
      watchdog = null;
    }
  }

  function restoreOwnedState(): boolean {
    if (!owner || !savedPosition) return false;

    const position = savedPosition;
    clearWatchdog();
    owner = null;
    savedPosition = null;

    restoreFixedElements();
    scrollTo(position.targetY);

    const currentWindowScroll = getWindowScroll();
    if (
      currentWindowScroll.x !== position.x ||
      currentWindowScroll.y !== position.y
    ) {
      const restored = restoreWindowScroll(position);
      windowScrollTo(restored.x, restored.y);
    }

    return true;
  }

  function armWatchdog(): void {
    clearWatchdog();
    watchdog = setTimeout(() => {
      watchdog = null;
      restoreOwnedState();
    }, timeoutMs);
  }

  function save(attemptId: string): boolean {
    if (!attemptId || (owner !== null && owner !== attemptId)) return false;

    if (owner === null) {
      owner = attemptId;
      savedPosition = {
        ...getWindowScroll(),
        targetY: getScrollY(),
      };
    }

    armWatchdog();
    return true;
  }

  function touch(attemptId: string): boolean {
    if (owner !== attemptId || savedPosition === null) return false;
    armWatchdog();
    return true;
  }

  function restore(attemptId: string): boolean {
    if (owner !== attemptId) return false;
    return restoreOwnedState();
  }

  return {
    forceRestore: restoreOwnedState,
    getOwner: () => owner,
    restore,
    save,
    touch,
  };
}
