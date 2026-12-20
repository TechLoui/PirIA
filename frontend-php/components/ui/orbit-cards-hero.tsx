"use client";

import { useLayoutEffect, useRef } from "react";
import { ArrowDown, ArrowUpRight, ChevronDown, MapPin, MessagesSquare, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { startOrbit } from "./orbit-motion";

const photos = "/assets/piritur/photos/";
const album = "/piria/assets/orbit/";
const placements = ["left", "right", "left-low", "right-low"];

// The 13 photographs each occupy one equal sector of the cylinder.
const panels = ["cavalhadas", "ponte", "vista", "mascaras", "trilha", "matriz", "anoitecer",
  "rua", "queda", "babilonia", "cerrado", "abade", "pireneus"];
const sector = 360 / panels.length;

export interface OrbitHeroProps {
  brand?: string;
  titleLine1?: string;
  titleLine2?: string;
  subtitle?: string;
  primaryCta?: string;
  secondaryCta?: string;
  ringSeconds?: number;
  className?: string;
}

export function OrbitHero({
  brand = "PirIA",
  titleLine1 = "Pirenópolis",
  titleLine2 = "na conversa.",
  subtitle = "Oi, eu sou a PirIA! Te ajudo a escolher onde ficar,\nonde comer e o que fazer em Piri.",
  primaryCta = "Conversar com a PirIA",
  secondaryCta = "Como funciona",
  ringSeconds = 46,
  className,
}: OrbitHeroProps) {
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (root.current) return startOrbit(root.current);
  }, [ringSeconds]);

  return (
    <section ref={root} className={cn("oh relative isolate overflow-hidden text-center", className)}
      id="a-piria" data-orbit={ringSeconds} aria-labelledby="g-title">
      <img className="oh-town" src={photos+"casario.webp"} alt="" width="1920" height="1282" />
      <div className="oh-copy">
        <h1 id="g-title"><span>{titleLine1}</span>{" "}<em>{titleLine2}</em></h1>
        <p>{subtitle}</p>
        <div className="oh-buttons flex items-center justify-center">
          <button type="button" className="oh-go" data-open-piria="" aria-haspopup="dialog" aria-controls="assistant-dialog">
            <MessagesSquare size={19} />{primaryCta}
          </button>
          <a className="oh-watch" href="#como-funciona">{secondaryCta}<ChevronDown size={16} /></a>
        </div>
      </div>

      <div className="oh-postcards" role="group" aria-label="Parceiros do PiriTur">
        {placements.map(side => (
          <div key={side} className={"oh-side oh-"+side}>
            <button type="button" className="oh-postcard" data-ask="" hidden
              aria-haspopup="dialog" aria-controls="assistant-dialog">
              <span className="oh-frame" />
              <span className="oh-badge" aria-hidden="true"><Star size={12} fill="currentColor" />Parceiro</span>
              <span className="oh-label"><span /><ArrowUpRight size={16} aria-hidden="true" /></span>
            </button>
          </div>
        ))}
      </div>

      <div className="oh-scene">
        <div className="oh-world">
          <img className="oh-mascot" src="/piria/assets/brand/piria-frente.webp"
            width="1290" height="860" fetchPriority="high" alt={"Mascarado da "+brand+" de frente, com fitas azuis e olhos sorridentes"} />
          <div className="oh-ring" aria-hidden="true">
            <div className="oh-orb">
              <div className="oh-track" />
              <div className="oh-spin" />
            </div>
          </div>
        </div>
        <div hidden aria-hidden="true">
          {panels.map((photo, i) => (
            <div key={photo} data-angle={i * sector - 13} data-arc={sector - 3} className="oh-panel">
              <img src={album+photo+".webp"} alt="" />
            </div>
          ))}
        </div>
      </div>
      <div className="oh-corners flex items-center justify-between">
        <a href="#conversa" className="inline-flex items-center"><ArrowDown size={16}/> Ver exemplo</a>
        <a href="/piria/assets/credits.txt" className="inline-flex items-center" aria-label="Pirenópolis, Goiás. Ver créditos das fotos"><MapPin size={15}/> Pirenópolis, Goiás</a>
      </div>
    </section>
  );
}

export default OrbitHero;
