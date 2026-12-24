import { useCallback, useState } from "react";
import type { CanvasViewRequest } from "../Canvas";

export function useCanvasViewRequests() {
  const [viewRequest, setViewRequest] = useState<CanvasViewRequest | null>(null);

  const queueViewRequest = useCallback(
    (mode: CanvasViewRequest["mode"], bounds?: CanvasViewRequest["bounds"]) => {
      setViewRequest((previous) => ({
        id: (previous?.id ?? 0) + 1,
        mode,
        bounds,
      }));
    },
    []
  );

  return {
    queueViewRequest,
    viewRequest,
  };
}
