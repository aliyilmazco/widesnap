import { useState, useCallback, useMemo, useRef } from "react";
import { ToolType, type ExportFormat } from "@/shared/types";
import { t } from "@/shared/i18n";
import { Canvas } from "./Canvas";
import { Toolbar } from "./components/Toolbar";
import { ToolPalette } from "./components/ToolPalette";
import { LayerPanel } from "./components/LayerPanel";
import { StatusBar } from "./components/StatusBar";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { ExportDialog } from "./components/ExportDialog";
import { useHistory } from "./hooks/useHistory";
import { useLayers } from "./hooks/useLayers";
import { useLayerCommands } from "./hooks/useLayerCommands";
import { useEditorStore } from "./hooks/useEditorStore";
import { useEditorShortcuts } from "./hooks/useEditorShortcuts";
import { useCanvasViewRequests } from "./hooks/useCanvasViewRequests";
import { useEditorTheme } from "./hooks/useEditorTheme";
import { useEditorToast } from "./hooks/useEditorToast";
import { useEditorSessionLifecycle } from "./hooks/useEditorSessionLifecycle";
import editorEmptyIllustration from "@/assets/editor-empty-illustration.svg";
import { hasValidImageSize } from "./editorSession";
import { clampCropRect, cropLayerSnapshot } from "./crop";
import type { ExportAppearance } from "./export";
import { cropImageDataUrl } from "./imageUtils";
import { cloneLayers } from "./layerAttrs";
import { getCombinedBounds, getLayerBounds } from "./layerUtils";

interface EditorSnapshot {
  imageUrl: string | null;
  imageSize: { width: number; height: number };
  layers: ReturnType<typeof cloneLayers>;
  selectedId: string | null;
  selectedIds: string[];
}

export function Editor() {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [showExport, setShowExport] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [isResettingDraft, setIsResettingDraft] = useState(false);
  const [isApplyingCrop, setIsApplyingCrop] = useState(false);
  const [resetDraftError, setResetDraftError] = useState<string | null>(null);
  const editorShellRef = useRef<HTMLDivElement>(null);
  const { queueViewRequest, viewRequest } = useCanvasViewRequests();
  const { theme, themeSaveStatus, toggleTheme, retryThemeSave } = useEditorTheme();
  const { showToast, toast } = useEditorToast();
  const closeExportDialog = useCallback(() => setShowExport(false), []);

  const {
    activeTool, setActiveTool,
    toolSettings, updateToolSettings,
    toolSettingsSaveStatus, retryToolSettingsSave,
    zoom, setZoom,
    getNextNumber, stageRef,
  } = useEditorStore();
  const preferenceSaveStatus =
    themeSaveStatus === "error" || toolSettingsSaveStatus === "error"
      ? "error"
      : themeSaveStatus === "saving" || toolSettingsSaveStatus === "saving"
        ? "saving"
        : "idle";
  const retryPreferenceSave = useCallback(() => {
    void retryThemeSave();
    void retryToolSettingsSave();
  }, [retryThemeSave, retryToolSettingsSave]);

  const { execute, record, undo, redo, canUndo, canRedo, clear: clearCommandHistory } = useHistory();
  const {
    layers, selectedId, selectedIds, setSelectedIds,
    addLayer, removeLayer, restoreLayer, updateLayer, updateLayerAttrs,
    selectLayer,
    toggleVisibility, toggleLock, setLayerOrder, setLayers,
  } = useLayers();
  const {
    sessionParams: { historyId },
    isRestoring,
    emptyState,
    draftStatus,
    draftUpdatedAt,
    hasSavedDraft,
    saveCurrentDraft,
    discardDraft,
  } = useEditorSessionLifecycle({
    imageUrl,
    imageSize,
    layers,
    selectedId,
    selectedIds,
    setImageUrl,
    setImageSize,
    setLayers,
    setSelectedIds,
    clearCommandHistory,
    setActiveTool,
    onCloseExport: closeExportDialog,
    showToast,
  });
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedLayer = layers.find((layer) => layer.id === selectedId) ?? null;
  const selectedLayers = layers.filter((layer) => selectedIdSet.has(layer.id));
  const selectionBounds = getCombinedBounds(selectedLayers);
  const hasLoadedImage = Boolean(imageUrl && hasValidImageSize(imageSize));
  const {
    applyLayerSelectionSnapshot,
    hasLayerClipboard,
    handleAlignLayer,
    handleAlignSelection,
    handleClearSelection,
    handleCopyLayer,
    handleCopySelection,
    handleCutLayer,
    handleCutSelection,
    handleDeleteLayer,
    handleDeleteSelection,
    handleDistributeSelection,
    handleDuplicateLayer,
    handleDuplicateSelection,
    handleMoveLayer,
    handleNudgeSelection,
    handlePasteLayer,
    handleRenameLayer,
    handleReorderLayer,
    handleSelectAllLayers,
    handleSelectLayer,
    handleSelectLayers,
    handleSetSelectionLocked,
    handleSetSelectionVisibility,
    handleShowAllLayers,
    handleSoloLayer,
    handleToggleLock,
    handleToggleVisibility,
    handleUpdateLayerAttrs,
  } = useLayerCommands({
    execute,
    imageSize,
    layers,
    selectedId,
    selectedIdSet,
    selectedIds,
    selectedLayers,
    showToast,
    removeLayer,
    restoreLayer,
    selectLayer,
    setLayerOrder,
    setLayers,
    setSelectedIds,
    toggleLock,
    toggleVisibility,
    updateLayer,
    updateLayerAttrs,
  });

  const handleFitView = useCallback(() => {
    if (imageSize.width <= 0 || imageSize.height <= 0) return;
    queueViewRequest("fit");
  }, [imageSize.height, imageSize.width, queueViewRequest]);

  const handleActualSize = useCallback(() => {
    if (imageSize.width <= 0 || imageSize.height <= 0) return;
    queueViewRequest("actual");
  }, [imageSize.height, imageSize.width, queueViewRequest]);

  const handleFocusSelection = useCallback(() => {
    const bounds = selectionBounds ?? (selectedLayer ? getLayerBounds(selectedLayer) : null);
    if (!bounds) return;
    queueViewRequest("selection", bounds);
  }, [queueViewRequest, selectedLayer, selectionBounds]);

  const handleForceSaveDraft = useCallback(() => {
    void saveCurrentDraft({ force: true }).then((result) => {
      if (result === "saved") {
        showToast(t("draftSaved"));
      } else if (result === "unchanged") {
        showToast(t("draftAlreadyUpToDate"));
      } else if (result === "error") {
        showToast(t("draftSaveFailed"));
      }
    });
  }, [saveCurrentDraft, showToast]);

  const handleCopy = useCallback(async () => {
    if (!hasLoadedImage) return;
    const stage = stageRef.current;
    if (!stage) return;
    try {
      const { copyToClipboard } = await import("./export");
      await copyToClipboard(stage, imageSize);
      showToast(t("copiedToClipboard"));
    } catch {
      showToast(t("copyFailed"));
    }
  }, [hasLoadedImage, imageSize, showToast, stageRef]);

  useEditorShortcuts({
    activeTool,
    hasLoadedImage,
    selectedId,
    selectedIds,
    isModalOpen: showExport || showShortcuts || showResetConfirm || isApplyingCrop,
    zoom,
    undo,
    redo,
    setActiveTool,
    setShowShortcuts,
    setZoom,
    handleActualSize,
    handleCopyFullImage: handleCopy,
    handleCopyLayer,
    handleCopySelection,
    handleCutLayer,
    handleCutSelection,
    handleDeleteLayer,
    handleDeleteSelection,
    handleDuplicateLayer,
    handleDuplicateSelection,
    handleFitView,
    handleFocusSelection,
    handleForceSaveDraft,
    handleNudgeSelection,
    handlePasteLayer,
    handleReorderLayer,
    handleSelectAllLayers,
    handleSelectLayer,
  });

  const handleCropApply = useCallback(
    async (rect: { x: number; y: number; w: number; h: number }) => {
      if (!imageUrl) return;
      try {
        const clampedRect = clampCropRect(rect, imageSize);
        if (!clampedRect) return;
        const newDataUrl = await cropImageDataUrl(imageUrl, clampedRect);

        const before: EditorSnapshot = {
          imageUrl,
          imageSize,
          layers: cloneLayers(layers),
          selectedId,
          selectedIds: [...selectedIds],
        };
        const croppedLayers = cropLayerSnapshot(layers, clampedRect);
        const nextSelectedIds = selectedIds.filter((id) => croppedLayers.some((layer) => layer.id === id));
        const after: EditorSnapshot = {
          imageUrl: newDataUrl,
          imageSize: { width: clampedRect.w, height: clampedRect.h },
          layers: croppedLayers,
          selectedId: selectedId && croppedLayers.some((layer) => layer.id === selectedId)
            ? selectedId
            : (nextSelectedIds[nextSelectedIds.length - 1] ?? null),
          selectedIds: nextSelectedIds,
        };
        const applySnapshot = (snapshot: EditorSnapshot) => {
          setImageUrl(snapshot.imageUrl);
          setImageSize(snapshot.imageSize);
          applyLayerSelectionSnapshot(snapshot);
          setActiveTool(ToolType.Select);
        };

        execute({
          description: "Crop image",
          execute: () => applySnapshot(after),
          undo: () => applySnapshot(before),
        });
      } catch (error) {
        showToast(t("cropFailed"));
        throw error;
      }
    },
    [applyLayerSelectionSnapshot, execute, imageSize, imageUrl, layers, selectedId, selectedIds, setActiveTool, showToast]
  );

  const handleExport = useCallback(
    async (format: ExportFormat, quality: number, filename: string, appearance: ExportAppearance) => {
      if (!hasLoadedImage) return;
      const stage = stageRef.current;
      if (!stage) return;
      const { downloadExport } = await import("./export");
      await downloadExport(stage, imageSize, format, quality, filename, appearance);
    },
    [hasLoadedImage, imageSize, stageRef]
  );

  const handleGenerateExportPreview = useCallback(
    async (appearance: ExportAppearance) => {
      if (!hasLoadedImage) return null;
      const stage = stageRef.current;
      if (!stage) return null;

      try {
        const { createExportPreviewDataUrl } = await import("./export");
        return await createExportPreviewDataUrl(stage, imageSize, appearance);
      } catch {
        return null;
      }
    },
    [hasLoadedImage, imageSize, stageRef]
  );

  const handleConfirmDraftReset = useCallback(async () => {
    setIsResettingDraft(true);
    setResetDraftError(null);
    const didReset = await discardDraft();
    setIsResettingDraft(false);
    if (didReset) {
      setShowResetConfirm(false);
      return;
    }
    setResetDraftError(t("resetDraftFailed"));
  }, [discardDraft]);

  const isModalOpen = showExport || showShortcuts || showResetConfirm;
  const isInteractionLocked = isModalOpen || isApplyingCrop;

  return (
    <main className="editor" aria-busy={isApplyingCrop}>
      <div
        ref={editorShellRef}
        className="editor-shell"
        inert={isInteractionLocked ? true : undefined}
        tabIndex={-1}
      >
        <Toolbar
        activeTool={activeTool}
        canUndo={canUndo}
        canRedo={canRedo}
        hasImage={hasLoadedImage}
        isRestoring={isRestoring}
        layerCount={layers.length}
        theme={theme}
        onUndo={undo}
        onRedo={redo}
        onExport={() => {
          if (hasLoadedImage) {
            setShowExport(true);
          }
        }}
        onCopy={handleCopy}
        onThemeToggle={toggleTheme}
        themeSaveStatus={preferenceSaveStatus}
        onThemeRetry={retryPreferenceSave}
        onShortcutsOpen={() => setShowShortcuts(true)}
        />
        <div className="editor-main">
        <ToolPalette
          activeTool={activeTool}
          toolSettings={toolSettings}
          hasImage={hasLoadedImage}
          onToolChange={setActiveTool}
          onSettingsChange={updateToolSettings}
        />
        <Canvas
          imageUrl={imageUrl}
          emptyStateArtwork={editorEmptyIllustration}
          emptyStateKicker={emptyState.kicker}
          emptyStateTitle={emptyState.title}
          emptyStateCopy={emptyState.copy}
          activeTool={activeTool}
          toolSettings={toolSettings}
          layers={layers}
          selectedId={selectedId}
          selectedIds={selectedIds}
          zoom={zoom}
          isModalOpen={isModalOpen}
          viewRequest={viewRequest}
          stageRef={stageRef}
          onZoomChange={setZoom}
          onAddLayer={addLayer}
          onUpdateLayerAttrs={updateLayerAttrs}
          onRemoveLayer={removeLayer}
          onSelectLayer={handleSelectLayer}
          onSelectLayers={handleSelectLayers}
          onExecuteCommand={execute}
          onRecordCommand={record}
          getNextNumber={getNextNumber}
          onCropApply={handleCropApply}
          onCropBusyChange={setIsApplyingCrop}
          onRestoreLayer={restoreLayer}
        />
        <LayerPanel
          hasImage={hasLoadedImage}
          layers={layers}
          selectedId={selectedId}
          selectedIds={selectedIds}
          hasClipboard={hasLayerClipboard}
          imageBounds={imageSize}
          onSelect={handleSelectLayer}
          onToggleVisibility={handleToggleVisibility}
          onToggleLock={handleToggleLock}
          onRemove={handleDeleteLayer}
          onMove={handleMoveLayer}
          onUpdateAttrs={handleUpdateLayerAttrs}
          onRename={handleRenameLayer}
          onCopy={handleCopyLayer}
          onCopySelection={handleCopySelection}
          onCut={handleCutLayer}
          onCutSelection={handleCutSelection}
          onPaste={handlePasteLayer}
          onDuplicate={handleDuplicateLayer}
          onSolo={handleSoloLayer}
          onShowAll={handleShowAllLayers}
          onAlign={handleAlignLayer}
          onAlignSelection={handleAlignSelection}
          onDistributeSelection={handleDistributeSelection}
          onReorder={handleReorderLayer}
          onDeleteSelection={handleDeleteSelection}
          onDuplicateSelection={handleDuplicateSelection}
          onSetSelectionVisibility={handleSetSelectionVisibility}
          onSetSelectionLocked={handleSetSelectionLocked}
          onSelectAll={handleSelectAllLayers}
          onClearSelection={handleClearSelection}
        />
        </div>
        <StatusBar
        zoom={zoom}
        onZoomChange={setZoom}
        onFitView={handleFitView}
        onActualSize={handleActualSize}
        onFocusSelection={handleFocusSelection}
        imageWidth={imageSize.width}
        imageHeight={imageSize.height}
        layerCount={layers.length}
        activeTool={activeTool}
        selectedLayer={selectedLayer}
        selectedCount={selectedIds.length}
        draftStatus={draftStatus}
        draftUpdatedAt={draftUpdatedAt}
        canDiscardDraft={Boolean(historyId && hasSavedDraft)}
          onDiscardDraft={() => {
            setResetDraftError(null);
            setShowResetConfirm(true);
          }}
        />
      </div>
      {showExport && (
        <ExportDialog
          isOpen={showExport}
          imageBounds={imageSize}
          onClose={() => setShowExport(false)}
          onGeneratePreview={handleGenerateExportPreview}
          onExport={handleExport}
        />
      )}
      <ShortcutsDialog isOpen={showShortcuts} onClose={() => setShowShortcuts(false)} />
      <ConfirmDialog
        isOpen={showResetConfirm}
        title={t("resetDraftConfirmTitle")}
        description={t("resetDraftConfirmDescription")}
        confirmLabel={t("resetDraft")}
        isBusy={isResettingDraft}
        errorMessage={resetDraftError}
        fallbackReturnFocusRef={editorShellRef}
        onClose={() => {
          setResetDraftError(null);
          setShowResetConfirm(false);
        }}
        onConfirm={() => void handleConfirmDraftReset()}
      />
      {isApplyingCrop && (
        <div className="editor-busy-status" role="status" aria-live="polite">
          {t("applyingCrop")}
        </div>
      )}
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    </main>
  );
}
