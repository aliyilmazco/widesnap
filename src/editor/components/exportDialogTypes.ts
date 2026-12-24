import type { ExportFormat } from "@/shared/types";
import type { ExportAppearance } from "../export";

export type { ExportAppearance } from "../export";

export interface ExportDialogProps {
  isOpen: boolean;
  imageBounds: { width: number; height: number };
  onClose: () => void;
  onGeneratePreview: (appearance: ExportAppearance) => Promise<string | null>;
  onExport: (
    format: ExportFormat,
    quality: number,
    filename: string,
    appearance: ExportAppearance
  ) => Promise<void>;
}
