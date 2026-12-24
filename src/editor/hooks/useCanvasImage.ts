import { useEffect, useState } from "react";

export function useCanvasImage(imageUrl: string | null) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    let cancelled = false;

    // Reset stale image state before starting the next async load. This runs once
    // per imageUrl change and is the intended setup for the effect, not a cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setImage(null);
    setImageSize({ width: 0, height: 0 });

    if (!imageUrl) {
      return;
    }

    const img = new window.Image();
    img.onload = () => {
      if (cancelled) return;
      setImage(img);
      setImageSize({ width: img.width, height: img.height });
    };
    img.onerror = () => {
      if (cancelled) return;
      setImage(null);
      setImageSize({ width: 0, height: 0 });
    };
    img.src = imageUrl;

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [imageUrl]);

  return { image, imageSize };
}
