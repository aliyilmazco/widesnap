import React from "react";
import { createRoot } from "react-dom/client";
import { Popup } from "./Popup";
import { applyDocumentLanguage } from "@/shared/i18n";
import "@/styles/product-craft.css";
import "./popup.css";

applyDocumentLanguage("extensionName");
const root = createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    <Popup />
  </React.StrictMode>
);
