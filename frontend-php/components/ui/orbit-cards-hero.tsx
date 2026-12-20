"use client";

import { useLayoutEffect, useRef } from "react";
import { ArrowDown, ArrowUpRight, BedDouble, Camera, ChevronDown, MapPin,
  MessagesSquare, Route, Theater, Trees, Utensils } from "lucide-react";
import { cn } from "@/lib/utils";
import { startOrbit } from "./orbit-motion";

const photos = "/assets/piritur/photos/";
const postcards = [
  { side: "left", image: "matriz", title: "Centro Histórico", ask: "Pode montar um passeio a pé pelo Centro Histórico de Pirenópolis?" },
  { side: "right", image: "abade", title: "Cachoeira do Abade", ask: "Quero conhecer a Cachoeira do Abade. Como planejo o passeio?" },
];

// Each tile specifies its position and arc on the cylinder, in degrees.
const panels = [
  { angle: -42, arc: 27, icon: BedDouble, label: "Pousadas", hint: "Onde ficar", color: "indigo" },
  { angle: -17, arc: 18, photo: "ponte" },
  { angle: 8, arc: 27, icon: Route, label: "Roteiros", hint: "Do seu jeito", color: "mint" },
  { angle: 33, arc: 18, photo: "cavalhadas" },
  { angle: 60, arc: 31, icon: Utensils, label: "Restaurantes", hint: "Sabores de Piri", color: "orange" },
  { angle: 93, arc: 29, photo: "casario" },
  { angle: 125, arc: 29, icon: Theater, label: "Cultura", hint: "Festas e histórias", color: "rose" },
  { angle: 153, arc: 21, photo: "matriz" },
  { angle: 182, arc: 29, icon: Trees, label: "Natureza", hint: "Trilhas e rios", color: "mint" },
  { angle: 211, arc: 22, photo: "pireneus" },
  { angle: 240, arc: 28, icon: Camera, label: "Passeios", hint: "Lugares pra ver", color: "indigo" },
  { angle: 269, arc: 24, photo: "abade" },
  { angle: 294, arc: 16, photo: "casario" },
];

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

      <div className="oh-postcards">
        <svg className="oh-lines" viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true">
          <path d="M210 393C190 570 385 503 429 722M1223 460C1251 604 1076 567 1030 717"/>
          <path className="oh-pulse" d="M210 393C190 570 385 503 429 722M1223 460C1251 604 1076 567 1030 717"/>
        </svg>
        {postcards.map(({side,image,title,ask}) => (
          <div key={side} className={"oh-side oh-"+side}>
            <button type="button" className="oh-postcard" data-ask={ask}
              aria-label={"Perguntar à "+brand+" sobre "+title} aria-haspopup="dialog">
              <img src={"/piria/assets/orbit/"+image+".webp"} width="540" height="360" alt=""/>
              <span className="flex items-center"><MapPin size={15}/>{title}<ArrowUpRight size={16}/></span>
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
          {panels.map(({angle, arc, photo, icon: Icon, label, hint, color}) => (
            <div key={angle} data-angle={angle} data-arc={arc} className="oh-panel">
              {photo ? <img src={photos+"thumbs/"+photo+".webp"} alt="" /> : Icon &&
                <><i className={"oh-"+color}><Icon size={21} /></i><div><b>{label}</b><small>{hint}</small></div></>}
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
