import { useEffect } from "react";
import "./styles/app.css";

// MANTIS (light edition) is a framework-free three.js app. It builds its own shell/HUD/3D stage on <body>,
// so React only has to boot it once.
let booted = false;

export default function App() {
  useEffect(() => {
    if (booted) return;
    booted = true;
    // @ts-ignore — plain JS entry
    import("./js/main.js");
  }, []);
  return null;
}
