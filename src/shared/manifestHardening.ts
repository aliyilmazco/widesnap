type ManifestRecord = Record<string, unknown>;

type ExtensionManifest = ManifestRecord & {
  web_accessible_resources?: unknown;
};

function isRecord(value: unknown): value is ManifestRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function enableDynamicWebAccessibleResourceUrls<T extends ExtensionManifest>(manifest: T): T {
  const resources = manifest.web_accessible_resources;

  if (!Array.isArray(resources)) {
    return manifest;
  }

  return {
    ...manifest,
    web_accessible_resources: resources.map((resource) => {
      if (!isRecord(resource)) {
        return resource;
      }

      return {
        ...resource,
        use_dynamic_url: true,
      };
    }),
  };
}
