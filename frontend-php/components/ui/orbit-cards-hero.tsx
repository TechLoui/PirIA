"use client";

import { useLayoutEffect, useRef } from "react";
import { ArrowDown, ArrowUpRight, ChevronDown, MapPin, MessagesSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { startOrbit } from "./orbit-motion";

const photos = "/assets/piritur/photos/";
const album = "/piria/assets/orbit/";
const postcards = [
  { side: "left", places: [
    ["matriz", "Centro Histórico", "Pode montar um passeio a pé pelo Centro Histórico de Pirenópolis?"],
    ["ponte", "Ponte do Carmo", "O que posso conhecer a pé perto da Ponte do Carmo?"],
    ["cavalhadas", "Cavalhadas", "Qual é a história dos Mascarados das Cavalhadas?"],
    ["babilonia", "Fazenda Babilônia", "Quero conhecer a Fazenda Babilônia. Como funciona a visita?"],
    ["vista", "Matriz do Rosário", "O que tem de especial na Matriz do Rosário de Pirenópolis?"],
  ] },
  { side: "right", places: [
    ["abade", "Cachoeira do Abade", "Quero conhecer a Cachoeira do Abade. Como planejo o passeio?"],
    ["pireneus", "Serra dos Pireneus", "Como visitar o Parque dos Pireneus?"],
    ["cerrado", "Cerrado de Piri", "Que trilhas no Cerrado você recomenda em Pirenópolis?"],
    ["anoitecer", "Pôr do sol", "Onde posso ver o pôr do sol em Pirenópolis?"],
    ["trilha", "Trilha do Abade", "O que preciso saber antes de fazer a trilha da Cachoeira do Abade?"],
  ] },
];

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

      <div className="oh-postcards">
        <svg className="oh-lines" viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true">
          <path d="M210 393C190 570 385 503 429 722M1223 460C1251 604 1076 567 1030 717"/>
          <path className="oh-pulse" d="M210 393C190 570 385 503 429 722M1223 460C1251 604 1076 567 1030 717"/>
        </svg>
        {postcards.map(({side, places}) => (
          <div key={side} className={"oh-side oh-"+side}>
            <button type="button" className="oh-postcard" data-ask={places[0][2]}
              aria-label={"Perguntar à "+brand+" sobre "+places[0][1]} aria-haspopup="dialog">
              <span className="oh-frame">
                {places.map(([image,title,ask], i) => (
                  <img key={image} src={album+image+".webp"} width="540" height="360" alt=""
                    className={i === 0 ? "is-current" : undefined} data-question={ask}
                    data-label={title} data-description={"Perguntar à "+brand+" sobre "+title} />
                ))}
              </span>
              <span className="oh-label flex items-center"><MapPin size={15}/><span>{places[0][1]}</span><ArrowUpRight size={16}/></span>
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
