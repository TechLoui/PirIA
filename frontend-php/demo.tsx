import { OrbitHero, type OrbitHeroProps } from "@/components/ui/orbit-cards-hero";

export default function Demo(props: OrbitHeroProps) {
  return <OrbitHero ringSeconds={58} {...props} />;
}
