import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { MotionConfig } from "motion/react";
import "./index.css";
import Library from "./pages/Library";
import NotebookPage from "./pages/Notebook";
import { installAiKeyFetch } from "./lib/aiKey";
import { installDeviceFetch } from "./lib/device";

installDeviceFetch();
installAiKeyFetch();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Library />} />
          <Route path="/n/:id" element={<NotebookPage />} />
        </Routes>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
