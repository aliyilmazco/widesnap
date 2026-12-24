export interface ResolvedEditorImage {
  imageUrl: string;
  imageSize: { width: number; height: number };
}

export async function resolveLoadableEditorImage(
  candidates: Array<string | null | undefined>,
  loadImageSize: (imageUrl: string) => Promise<{ width: number; height: number }>
): Promise<ResolvedEditorImage | null> {
  const seen = new Set<string>();

  for (const candidate of candidates) {
    if (typeof candidate !== "string" || candidate.length === 0 || seen.has(candidate)) {
      continue;
    }

    seen.add(candidate);

    try {
      const imageSize = await loadImageSize(candidate);
      return {
        imageUrl: candidate,
        imageSize,
      };
    } catch {
      continue;
    }
  }

  return null;
}
