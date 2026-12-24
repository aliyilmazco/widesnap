import { useEffect, useRef, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditorDraftPersistence } from "@/editor/hooks/useEditorDraftPersistence";
import { ToolType, type AnnotationNode } from "@/shared/types";

const draftMocks = vi.hoisted(() => ({
  saveEditorDraftImage: vi.fn(),
  saveEditorDraftMeta: vi.fn(),
  saveEditorDraftRevision: vi.fn(),
}));

vi.mock("@/shared/editorDraft", () => ({
  saveEditorDraftImage: draftMocks.saveEditorDraftImage,
  saveEditorDraftMeta: draftMocks.saveEditorDraftMeta,
  saveEditorDraftRevision: draftMocks.saveEditorDraftRevision,
}));

const BASE_IMAGE_SIZE = { width: 1200, height: 800 };
const BASE_IMAGE_URL = "data:image/png;base64,base";
const RESTORE_ID = "capture-1";

function createLayer(width = 140): AnnotationNode {
  return {
    id: "layer-1",
    type: ToolType.Rectangle,
    name: "Rectangle 1",
    visible: true,
    locked: false,
    attrs: { x: 10, y: 12, width, height: 80 },
  };
}

function DraftHarness({ exposeSaveResult = false }: { exposeSaveResult?: boolean }) {
  const [draftReady, setDraftReady] = useState(false);
  const [layers, setLayers] = useState<AnnotationNode[]>([]);
  const [saveResult, setSaveResult] = useState("none");
  const nextWidthRef = useRef(140);
  const {
    draftStatus,
    saveCurrentDraft,
    setDraftBaseline,
    suspendDraftWrites,
    waitForDraftWrites,
  } = useEditorDraftPersistence({
    restoreId: RESTORE_ID,
    draftReady,
    imageUrl: BASE_IMAGE_URL,
    imageSize: BASE_IMAGE_SIZE,
    layers,
    selectedId: layers[0]?.id ?? null,
    selectedIds: layers[0] ? [layers[0].id] : [],
  });

  useEffect(() => {
    setDraftBaseline({
      imageUrl: BASE_IMAGE_URL,
      snapshot: {
        imageSize: BASE_IMAGE_SIZE,
        layers: [],
        selectedId: null,
        selectedIds: [],
      },
      saved: false,
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraftReady(true);
  }, [setDraftBaseline]);

  return (
    <>
      <div>{draftReady ? "ready" : "loading"}</div>
      <button type="button" onClick={() => setLayers([createLayer()])}>
        add layer
      </button>
      <button
        type="button"
        onClick={() => {
          nextWidthRef.current += 10;
          setLayers([createLayer(nextWidthRef.current)]);
        }}
      >
        change layer
      </button>
      {exposeSaveResult && (
        <button
          type="button"
          onClick={() => {
            void saveCurrentDraft({ force: true }).then(setSaveResult);
          }}
        >
          save now
        </button>
      )}
      <div data-testid="save-result">{saveResult}</div>
      <div data-testid="draft-status">{draftStatus}</div>
      <button
        type="button"
        onClick={() => {
          suspendDraftWrites();
          void waitForDraftWrites().then(() => setSaveResult("drained"));
        }}
      >
        suspend and drain
      </button>
    </>
  );
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("useEditorDraftPersistence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    draftMocks.saveEditorDraftImage.mockResolvedValue(undefined);
    draftMocks.saveEditorDraftMeta.mockResolvedValue(undefined);
    draftMocks.saveEditorDraftRevision.mockImplementation(
      async (
        restoreId: string,
        revision: { imageUrl: string; snapshot: unknown },
      ) => {
        await draftMocks.saveEditorDraftImage(restoreId, revision.imageUrl);
        await draftMocks.saveEditorDraftMeta(restoreId, revision.snapshot);
        return Date.now();
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not autosave the restored baseline before a real change", async () => {
    render(<DraftHarness />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(draftMocks.saveEditorDraftImage).not.toHaveBeenCalled();
    expect(draftMocks.saveEditorDraftMeta).not.toHaveBeenCalled();
  });

  it("autosaves image and metadata after a layer change", async () => {
    render(<DraftHarness />);

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText("ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "add layer" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(draftMocks.saveEditorDraftImage).toHaveBeenCalledWith(RESTORE_ID, BASE_IMAGE_URL);
    expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalledWith(
      RESTORE_ID,
      expect.objectContaining({
        imageSize: BASE_IMAGE_SIZE,
        selectedId: "layer-1",
        selectedIds: ["layer-1"],
        layers: [expect.objectContaining({ id: "layer-1", type: ToolType.Rectangle })],
      })
    );
    expect(draftMocks.saveEditorDraftRevision).toHaveBeenCalledWith(
      RESTORE_ID,
      expect.any(Object),
      { expectedUpdatedAt: 0 },
    );
  });

  it("serializes draft revisions so a newer snapshot cannot be overtaken by an older write", async () => {
    const firstMetaWrite = createDeferred<void>();
    const secondMetaWrite = createDeferred<void>();
    draftMocks.saveEditorDraftMeta
      .mockReturnValueOnce(firstMetaWrite.promise)
      .mockReturnValueOnce(secondMetaWrite.promise);
    render(<DraftHarness />);

    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "add layer" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "change layer" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalledTimes(1);

    await act(async () => {
      firstMetaWrite.resolve();
      await firstMetaWrite.promise;
      await Promise.resolve();
    });
    expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalledTimes(2);
    expect(draftMocks.saveEditorDraftMeta.mock.calls[1]?.[1]).toEqual(
      expect.objectContaining({
        layers: [expect.objectContaining({ attrs: expect.objectContaining({ width: 150 }) })],
      })
    );

    await act(async () => {
      secondMetaWrite.resolve();
      await secondMetaWrite.promise;
    });
  });

  it("returns an explicit error result and allows the next forced save to retry", async () => {
    draftMocks.saveEditorDraftMeta
      .mockRejectedValueOnce(new Error("storage unavailable"))
      .mockResolvedValueOnce(undefined);
    render(<DraftHarness exposeSaveResult />);

    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "add layer" }));
    fireEvent.click(screen.getByRole("button", { name: "save now" }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("save-result")).toHaveTextContent("error");

    fireEvent.click(screen.getByRole("button", { name: "save now" }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("save-result")).toHaveTextContent("saved");
  });

  it("settles saving status when a duplicate queued revision becomes unchanged", async () => {
    const firstWrite = createDeferred<void>();
    draftMocks.saveEditorDraftMeta.mockReturnValueOnce(firstWrite.promise);
    render(<DraftHarness exposeSaveResult />);
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("button", { name: "add layer" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(screen.getByTestId("draft-status")).toHaveTextContent("saving");

    fireEvent.click(screen.getByRole("button", { name: "save now" }));
    await act(async () => {
      firstWrite.resolve();
      await firstWrite.promise;
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("save-result")).toHaveTextContent("unchanged");
    expect(screen.getByTestId("draft-status")).toHaveTextContent("saved");
  });

  it("blocks lifecycle flushes after writes are suspended for destructive reset", async () => {
    const firstWrite = createDeferred<void>();
    draftMocks.saveEditorDraftMeta.mockReturnValueOnce(firstWrite.promise);
    render(<DraftHarness />);
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("button", { name: "add layer" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    fireEvent.click(screen.getByRole("button", { name: "suspend and drain" }));
    window.dispatchEvent(new Event("pagehide"));

    await act(async () => {
      firstWrite.resolve();
      await firstWrite.promise;
      await Promise.resolve();
    });

    expect(screen.getByTestId("save-result")).toHaveTextContent("drained");
    expect(draftMocks.saveEditorDraftMeta).toHaveBeenCalledTimes(1);
  });
});
