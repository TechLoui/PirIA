import { writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import Demo from "./demo";

// PHP includes the generated HTML before the deferred chat handlers run.
const html = renderToStaticMarkup(<Demo />);
writeFileSync("public/piria/assets/orbit/hero.html", html + "\n");
