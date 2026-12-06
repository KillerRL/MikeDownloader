import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { ProgressWindow } from "./components/ProgressWindow";

const progressId = new URLSearchParams(window.location.search).get("progress");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {progressId ? <ProgressWindow id={progressId} /> : <App />}
  </StrictMode>,
);
