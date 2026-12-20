// The PHP page and the standalone React component share this controller.
export function startOrbit(root: HTMLElement) {
  const spin = root.querySelector<HTMLElement>(".oh-spin")!;
  const scene = root.querySelector<HTMLElement>(".oh-scene")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const seconds = Number(root.dataset.orbit) || 46;
  const speed = 360 / Math.max(16, seconds);
  const radius = 427, radians = Math.PI / 180;
  const measure = () => scene.style.setProperty("--oh-s", String(scene.clientWidth / 960));
  measure();
  const resize = new ResizeObserver(measure);
  resize.observe(scene);

  // Some WebKit builds accept preserve-3d but flatten nested rotations.
  // Measure projection before adding panels, without browser sniffing.
  const probe = document.createElement("div");
  probe.style.position = "absolute";
  probe.style.transform = "translateZ(400px)";
  spin.append(probe);
  const flat = Math.abs(probe.getBoundingClientRect().top - spin.getBoundingClientRect().top) < 4;
  probe.remove();
  root.classList.toggle("oh-flat", flat);

  // Cut the original panels into strips tangent to a cylinder. Only its parent
  // rotates. Reuse local image URLs and keep the decorative copies out of focus.
  const panels = [...root.querySelectorAll<HTMLElement>("[data-angle]")].map((source) => {
    const phi = Number(source.dataset.angle), arc = Number(source.dataset.arc);
    const count = flat ? 1 : Math.ceil(arc / 3.4), step = arc / count;
    const width = radius * arc * radians, slice = width / count;
    const chord = flat ? width : 2 * radius * Math.sin(step * radians / 2) + 1.15;
    const depth = radius * Math.cos(step * radians / 2);
    const el = document.createElement("div");
    el.className = "oh-group";
    for (let i = 0; i < count; i++) {
      const angle = phi - arc / 2 + step * (i + .5);
      const strip = document.createElement("div");
      strip.className = "oh-strip";
      strip.style.width = chord + "px";
      strip.style.left = -chord / 2 + "px";
      if (!flat) strip.style.transform = "rotateY(" + angle + "deg) translateZ(" + depth + "px)";
      const panel = source.cloneNode(true) as HTMLElement;
      panel.removeAttribute("data-angle");
      panel.removeAttribute("data-arc");
      panel.style.width = width + "px";
      panel.style.left = -(i * slice + (chord - slice) / 2) + "px";
      strip.append(panel);
      el.append(strip);
    }
    spin.append(el);
    return { el, phi, back: false };
  });

  const postcards = [...root.querySelectorAll<HTMLButtonElement>(".oh-postcard")].map((button, i) => ({
    button, frames: [...button.querySelectorAll<HTMLImageElement>(".oh-frame img")],
    label: button.querySelector<HTMLElement>(".oh-label span")!,
    current: 0, elapsed: i === 0 ? 3500 : 0,
  }));

  // Change one postcard at a time. A visitor aiming at a question should
  // never send a different one when the photograph changes.
  function advanceCards(ms: number) {
    for (const card of postcards) {
      if (card.frames.length < 2) continue;
      card.elapsed += ms;
      if (card.elapsed < 8000) continue;
      if (card.button.matches(":hover, :focus, :active")) {
        card.elapsed = 6000;
        continue;
      }
      const next = (card.current + 1) % card.frames.length;
      const image = card.frames[next];
      if (!image.complete) continue;
      card.elapsed = 0;
      if (!image.naturalWidth) {
        card.frames.splice(next, 1);
        if (next < card.current) card.current--;
        continue;
      }
      card.frames[card.current].classList.remove("is-current");
      image.classList.add("is-current");
      card.label.textContent = image.dataset.label!;
      card.button.dataset.ask = image.dataset.question!;
      card.button.setAttribute("aria-label", image.dataset.description!);
      card.current = next;
    }
  }
  let angle = 0, frame = 0, last = 0, visible = false;
  const place = () => {
    if (!flat) spin.style.transform = "rotateY(" + angle.toFixed(3) + "deg)";
    for (const p of panels) {
      const theta = (p.phi + angle) * radians;
      const depth = Math.cos(theta);
      const back = depth < .02;
      if (flat && !back) {
        const x = radius * Math.sin(theta);
        p.el.style.transform = `translate(${x}px,${55 * depth}px) rotate(${-x * .014}deg) scale(${depth},1)`;
      }
      if (p.back !== back) {
        p.back = back;
        p.el.classList.toggle("oh-back", back);
      }
    }
  };
  const tick = (now: number) => {
    // Smooth out slow frames on the ring, but keep the photo interval in real time.
    const ms = Math.max(0, now - last);
    angle = (angle + Math.min(ms, 80) * speed / 1000) % 360;
    advanceCards(ms);
    last = now;
    place();
    frame = requestAnimationFrame(tick);
  };
  function sync() {
    const active = visible && !motion.matches && !document.hidden && !document.querySelector("dialog[open]");
    root.classList.toggle("oh-paused", !active);
    cancelAnimationFrame(frame);
    if (active) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  place();
  const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  observer.observe(scene);
  const dialogs = new MutationObserver(sync);
  document.querySelectorAll("dialog").forEach(dialog => dialogs.observe(dialog, { attributes: true, attributeFilter: ["open"] }));
  motion.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  return () => {
    resize.disconnect();
    observer.disconnect();
    dialogs.disconnect();
    motion.removeEventListener("change", sync);
    document.removeEventListener("visibilitychange", sync);
    cancelAnimationFrame(frame);
    root.classList.remove("oh-flat", "oh-paused");
    spin.replaceChildren();
  };
}
