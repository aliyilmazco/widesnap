import { createRoot } from "react-dom/client";
import { applyDocumentLanguage } from "@/shared/i18n";
import { applyTheme, resolveTheme } from "@/shared/storage";
import { VideoEditor } from "./VideoEditor";
import "@/styles/product-craft.css";
import "./video-editor.css";

applyDocumentLanguage("videoEditTitle");
applyTheme(resolveTheme("system"));
createRoot(document.getElementById("root")!).render(<VideoEditor />);
