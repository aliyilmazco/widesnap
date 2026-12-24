interface LayerPanelEmptyStateProps {
  title: string;
  copy: string;
}

export function LayerPanelEmptyState({ title, copy }: LayerPanelEmptyStateProps) {
  return (
    <div className="layer-panel-empty">
      <div className="layer-panel-empty-icon">
        <LayerStackIcon />
      </div>
      <div className="layer-panel-empty-title">{title}</div>
      <div className="layer-panel-empty-copy">{copy}</div>
    </div>
  );
}

function LayerStackIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z" />
      <path d="M3 12l9 4.5 9-4.5" />
      <path d="M3 16.5L12 21l9-4.5" />
    </svg>
  );
}
