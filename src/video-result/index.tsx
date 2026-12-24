import { createRoot } from "react-dom/client";
import { applyDocumentLanguage } from "@/shared/i18n";
import { applyTheme, resolveTheme } from "@/shared/storage";
import { VideoResult } from "./VideoResult";
import "@/styles/product-craft.css";
import "./video-result.css";

applyDocumentLanguage("videoResultTitle");
applyTheme(resolveTheme("system"));
createRoot(document.getElementById("root")!).render(<VideoResult />);
