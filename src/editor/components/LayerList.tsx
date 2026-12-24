import { useMemo, useRef, useState } from "react";
import type { AnnotationNode } from "@/shared/types";
import { t } from "@/shared/i18n";
import { getLayerBadge, getLayerMeta, getLayerTitle } from "../layerDisplay";

interface LayerListProps {
  layers: AnnotationNode[];
  selectedId: string | null;
  selectedIds: string[];
  onSelect: (id: string | null, options?: { additive?: boolean }) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onRemove: (id: string) => void;
}

export function LayerList({
  layers,
  selectedId,
  selectedIds,
  onSelect,
  onMove,
  onToggleVisibility,
  onToggleLock,
  onRemove,
}: LayerListProps) {
  const displayLayers = useMemo(() => [...layers].reverse(), [layers]);
  const [focusState, setFocusState] = useState(() => ({
    id: selectedId ?? displayLayers[0]?.id ?? null,
    selectedId,
  }));
  const [announcement, setAnnouncement] = useState("");
  const selectionButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const selectedIdSet = new Set(selectedIds);
  const preferredFocusedId = focusState.selectedId === selectedId
    ? focusState.id
    : selectedId;
  const focusedId = preferredFocusedId && layers.some((layer) => layer.id === preferredFocusedId)
    ? preferredFocusedId
    : displayLayers[0]?.id ?? null;

  const focusLayerAt = (displayIndex: number) => {
    const layer = displayLayers[displayIndex];
    if (!layer) return;
    setFocusState({ id: layer.id, selectedId });
    selectionButtonRefs.current.get(layer.id)?.focus();
  };

  const handleDragStart = (event: React.DragEvent, index: number) => {
    event.dataTransfer.setData("text/plain", String(index));
  };
  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
  };
  const handleDrop = (event: React.DragEvent, toIndex: number) => {
    event.preventDefault();
    const fromIndex = Number(event.dataTransfer.getData("text/plain"));
    if (fromIndex !== toIndex) onMove(fromIndex, toIndex);
  };

  return (
    <div className="layer-panel-list" role="list" aria-label={t("layers")}>
      {displayLayers.map((layer, reversedIndex) => {
        const actualIndex = layers.length - 1 - reversedIndex;
        return (
          <LayerListItem
            key={layer.id}
            layer={layer}
            order={actualIndex + 1}
            isSelected={selectedIdSet.has(layer.id)}
            tabIndex={focusedId === layer.id ? 0 : -1}
            selectionButtonRef={(element) => {
              if (element) {
                selectionButtonRefs.current.set(layer.id, element);
              } else {
                selectionButtonRefs.current.delete(layer.id);
              }
            }}
            onDragStart={(event) => handleDragStart(event, actualIndex)}
            onDragOver={handleDragOver}
            onDrop={(event) => handleDrop(event, actualIndex)}
            onFocus={() => setFocusState({ id: layer.id, selectedId })}
            onSelect={(additive) => onSelect(layer.id, { additive })}
            onKeyDown={(event) => {
              if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
                const toIndex = event.key === "ArrowUp" ? actualIndex + 1 : actualIndex - 1;
                if (toIndex >= 0 && toIndex < layers.length) {
                  event.preventDefault();
                  onMove(actualIndex, toIndex);
                  setAnnouncement(event.key === "ArrowUp" ? t("layerMovedUp") : t("layerMovedDown"));
                }
                return;
              }

              const focusTargets: Record<string, number> = {
                ArrowUp: reversedIndex - 1,
                ArrowDown: reversedIndex + 1,
                Home: 0,
                End: displayLayers.length - 1,
              };
              if (event.key in focusTargets) {
                event.preventDefault();
                focusLayerAt(focusTargets[event.key]);
                return;
              }

              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(layer.id, {
                  additive: event.shiftKey || event.metaKey || event.ctrlKey,
                });
              }
            }}
            onToggleVisibility={() => onToggleVisibility(layer.id)}
            onToggleLock={() => onToggleLock(layer.id)}
            onRemove={() => onRemove(layer.id)}
          />
        );
      })}
      {announcement && (
        <span className="sr-only" role="status" aria-live="polite">
          {announcement}
        </span>
      )}
    </div>
  );
}

interface LayerListItemProps {
  layer: AnnotationNode;
  order: number;
  isSelected: boolean;
  tabIndex: number;
  selectionButtonRef: (element: HTMLButtonElement | null) => void;
  onDragStart: (event: React.DragEvent) => void;
  onDragOver: (event: React.DragEvent) => void;
  onDrop: (event: React.DragEvent) => void;
  onFocus: () => void;
  onSelect: (additive: boolean) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
  onToggleVisibility: () => void;
  onToggleLock: () => void;
  onRemove: () => void;
}

function LayerListItem({
  layer,
  order,
  isSelected,
  tabIndex,
  selectionButtonRef,
  onDragStart,
  onDragOver,
  onDrop,
  onFocus,
  onSelect,
  onKeyDown,
  onToggleVisibility,
  onToggleLock,
  onRemove,
}: LayerListItemProps) {
  return (
    <div
      role="listitem"
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={`layer-item ${isSelected ? "selected" : ""}`}
    >
      <button
        ref={selectionButtonRef}
        type="button"
        className="layer-item-select"
        aria-pressed={isSelected}
        tabIndex={tabIndex}
        onFocus={onFocus}
        onClick={(event) => onSelect(event.shiftKey || event.metaKey || event.ctrlKey)}
        onKeyDown={onKeyDown}
      >
        <span className="layer-item-grip" aria-hidden="true">⋮⋮</span>
        <span className="layer-item-type">{getLayerBadge(layer)}</span>
        <span className="layer-item-body">
          <span className={`layer-item-name ${!layer.visible ? "hidden" : ""}`}>{getLayerTitle(layer, order)}</span>
          <span className="layer-item-meta">{getLayerMeta(layer)}</span>
        </span>
      </button>
      <button type="button" className="layer-item-btn" onClick={onToggleVisibility} title={layer.visible ? t("hideLayer") : t("showLayer")} aria-label={layer.visible ? t("hideLayer") : t("showLayer")}>
        {layer.visible ? <EyeIcon /> : <EyeOffIcon />}
      </button>
      <button type="button" className="layer-item-btn" onClick={onToggleLock} title={layer.locked ? t("unlockLayer") : t("lockLayer")} aria-label={layer.locked ? t("unlockLayer") : t("lockLayer")}>
        {layer.locked ? <LockIcon /> : <UnlockIcon />}
      </button>
      <button type="button" className="layer-item-btn danger" onClick={onRemove} title={t("delete")} aria-label={t("deleteLayer")}>
        <TrashIcon />
      </button>
    </div>
  );
}

function EyeIcon() { return <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>; }
function EyeOffIcon() { return <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>; }
function LockIcon() { return <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0110 0v4" /></svg>; }
function UnlockIcon() { return <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 019.9-1" /></svg>; }
function TrashIcon() { return <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>; }
