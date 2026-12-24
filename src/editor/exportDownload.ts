import { t } from "@/shared/i18n";

export type DownloadOutcome =
  | { downloadId: number; state: "complete" }
  | { downloadId: number; reason?: string; state: "interrupted" }
  | { downloadId?: number; state: "unverified" };

export async function downloadBlob(
  blob: Blob,
  downloadFilename: string,
  options: { saveAs?: boolean } = {},
): Promise<DownloadOutcome> {
  const url = URL.createObjectURL(blob);

  if (typeof chrome !== "undefined" && chrome.downloads) {
    try {
      const downloadId = await chrome.downloads.download({
        url,
        filename: downloadFilename,
        saveAs: options.saveAs ?? true,
      });

      if (typeof downloadId !== "number") {
        throw new Error(t("downloadNotCreated"));
      }

      return await waitForDownloadOutcome(downloadId, url);
    } catch (error) {
      URL.revokeObjectURL(url);
      const message = error instanceof Error && error.message
        ? error.message
        : t("downloadBlocked");
      throw new Error(t("exportFailedWithReason", message), { cause: error });
    }
  } else {
    const a = document.createElement("a");
    a.href = url;
    a.download = downloadFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { state: "unverified" };
  }
}

function waitForDownloadOutcome(downloadId: number, url: string): Promise<DownloadOutcome> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (outcome: DownloadOutcome) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      chrome.downloads.onChanged.removeListener(handleChange);
      URL.revokeObjectURL(url);
      resolve(outcome);
    };
    const handleChange = (delta: chrome.downloads.DownloadDelta) => {
      if (delta.id !== downloadId) return;
      if (delta.state?.current === "complete") {
        finish({ downloadId, state: "complete" });
      } else if (delta.state?.current === "interrupted") {
        finish({
          downloadId,
          reason: delta.error?.current,
          state: "interrupted",
        });
      }
    };
    const timeout = window.setTimeout(() => {
      finish({ downloadId, state: "unverified" });
    }, 60_000);

    chrome.downloads.onChanged.addListener(handleChange);
    if (typeof chrome.downloads.search === "function") {
      void chrome.downloads.search({ id: downloadId }).then(([item]) => {
        if (item?.state === "complete") {
          finish({ downloadId, state: "complete" });
        } else if (item?.state === "interrupted") {
          finish({ downloadId, reason: item.error, state: "interrupted" });
        }
      }).catch(() => {});
    }
  });
}
