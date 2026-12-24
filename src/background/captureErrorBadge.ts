export interface ActionBadge {
  readonly text: string;
  readonly color: string;
}

interface DesiredActionBadge {
  readonly badge: ActionBadge | null;
  readonly generation: number;
}

const ACTION_BADGE_MUTATION_TIMEOUT_MS = 500;
let actionBadgeGeneration = 0;
let desiredActionBadge: DesiredActionBadge = { badge: null, generation: 0 };
const pendingActionBadgeSteps = new Map<string, Promise<"fulfilled" | "rejected">>();
let completedActionBadgeGeneration = 0;
const completedActionBadgeSteps = new Set<"text" | "color">();

export function getActionBadgeGeneration(): number {
  return desiredActionBadge.generation;
}

export async function setActionBadge(badge: ActionBadge | null): Promise<number> {
  const desired = {
    badge,
    generation: ++actionBadgeGeneration,
  };
  desiredActionBadge = desired;
  completedActionBadgeGeneration = desired.generation;
  completedActionBadgeSteps.clear();
  await applyActionBadge(desired);
  return desired.generation;
}

export async function reapplyCurrentActionBadge(): Promise<number> {
  const desired = desiredActionBadge;
  await applyActionBadge(desired);
  return desired.generation;
}

async function applyActionBadge(desired: DesiredActionBadge): Promise<void> {
  try {
    await runActionBadgeStep(
      desired,
      "text",
      () => chrome.action.setBadgeText({ text: desired.badge?.text ?? "" }),
      async () => {
        if (desired.generation !== desiredActionBadge.generation) {
          await applyActionBadge(desiredActionBadge);
          return;
        }
        if (!desired.badge) return;
        await runActionBadgeStep(
          desired,
          "color",
          () => chrome.action.setBadgeBackgroundColor({
            color: desired.badge!.color,
          }),
          async () => {
            if (desired.generation !== desiredActionBadge.generation) {
              await applyActionBadge(desiredActionBadge);
            }
          },
        );
      },
    );
  } catch {
    // Badge updates are best-effort; capture feedback already carries the error.
  }
}

async function runActionBadgeStep(
  desired: DesiredActionBadge,
  step: "text" | "color",
  mutate: () => Promise<void>,
  onApplied: () => Promise<void>,
): Promise<void> {
  const key = `${desired.generation}:${step}`;
  if (pendingActionBadgeSteps.has(key)) return;

  let mutation: Promise<void>;
  try {
    mutation = mutate();
  } catch {
    return;
  }
  const settlement = mutation.then(
    (): "fulfilled" | "rejected" => "fulfilled",
    (): "fulfilled" | "rejected" => "rejected",
  );
  pendingActionBadgeSteps.set(key, settlement);

  let timer: ReturnType<typeof setTimeout> | null = null;
  const outcome = await Promise.race([
    settlement,
    new Promise<"timeout">((resolve) => {
      timer = setTimeout(
        () => resolve("timeout"),
        ACTION_BADGE_MUTATION_TIMEOUT_MS,
      );
    }),
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer);
  });

  if (outcome === "timeout") {
    if (pendingActionBadgeSteps.get(key) === settlement) {
      pendingActionBadgeSteps.delete(key);
    }
    void settlement.then((lateOutcome) => {
      if (lateOutcome !== "fulfilled") return;
      const replacement = pendingActionBadgeSteps.get(key);
      if (replacement && replacement !== settlement) return;
      if (isCurrentActionBadgeStepComplete(desired, step)) return;
      markCurrentActionBadgeStepComplete(desired, step);
      void onApplied().catch(() => undefined);
    });
    return;
  }

  if (pendingActionBadgeSteps.get(key) === settlement) {
    pendingActionBadgeSteps.delete(key);
  }
  if (outcome === "fulfilled") {
    markCurrentActionBadgeStepComplete(desired, step);
    await onApplied();
  }
}

function isCurrentActionBadgeStepComplete(
  desired: DesiredActionBadge,
  step: "text" | "color",
): boolean {
  return desired.generation === desiredActionBadge.generation
    && completedActionBadgeGeneration === desired.generation
    && completedActionBadgeSteps.has(step);
}

function markCurrentActionBadgeStepComplete(
  desired: DesiredActionBadge,
  step: "text" | "color",
): void {
  if (desired.generation !== desiredActionBadge.generation) return;
  if (completedActionBadgeGeneration !== desired.generation) {
    completedActionBadgeGeneration = desired.generation;
    completedActionBadgeSteps.clear();
  }
  completedActionBadgeSteps.add(step);
}
