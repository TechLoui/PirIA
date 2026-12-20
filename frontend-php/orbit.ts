import "./styles/orbit.css";
import { startOrbit } from "@/components/ui/orbit-motion";

const hero = document.querySelector<HTMLElement>("[data-orbit]");
if (hero) startOrbit(hero);
