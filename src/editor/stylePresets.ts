export type FillMode = "outline" | "soft" | "solid";

export function getFillColorForMode(strokeColor: string, fillMode: FillMode): string {
  switch (fillMode) {
    case "outline":
      return "transparent";
    case "soft":
      return hexToRgba(strokeColor, 0.16);
    case "solid":
      return strokeColor;
  }
}

export function detectFillMode(strokeColor: string, fillColor: string): FillMode {
  if (fillColor === "transparent") {
    return "outline";
  }

  if (fillColor.toLowerCase() === strokeColor.toLowerCase()) {
    return "solid";
  }

  return "soft";
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace("#", "");
  const compact =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => `${char}${char}`)
          .join("")
      : normalized;

  const red = Number.parseInt(compact.slice(0, 2), 16);
  const green = Number.parseInt(compact.slice(2, 4), 16);
  const blue = Number.parseInt(compact.slice(4, 6), 16);

  if ([red, green, blue].some((value) => Number.isNaN(value))) {
    return strokeFallback(alpha);
  }

  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function strokeFallback(alpha: number): string {
  return `rgba(249, 115, 22, ${alpha})`;
}
