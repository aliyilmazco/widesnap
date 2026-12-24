import React from "react";
import { createRoot } from "react-dom/client";
import { Editor } from "./Editor";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { applyDocumentLanguage } from "@/shared/i18n";
import { applyTheme, resolveTheme } from "@/shared/storage";
import "@/styles/product-craft.css";
import "./editor.css";

applyDocumentLanguage("captureStudio");
applyTheme(resolveTheme("system"));
const root = createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <Editor />
    </ErrorBoundary>
  </React.StrictMode>
);
