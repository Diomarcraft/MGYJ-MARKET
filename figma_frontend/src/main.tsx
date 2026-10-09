
  import { createRoot } from "react-dom/client";
  import App from "./app/App.tsx";
  import "./styles/index.css";
  import { iniciarMonitoreo } from "./lib/monitoreo";

  iniciarMonitoreo();

  createRoot(document.getElementById("root")!).render(<App />);
  