type Media = { url: string; attribution?: string; displayTone?: string };
type Photo = Media & { reviewStatus?: string; displayAllowed?: boolean; provider?: string };
type Business = {
  id: string; name: string; isPartner: boolean; commercialVisibleUntil: string;
  photos?: Photo[]; logo?: Media;
};
type Partner = { id: string; name: string; until: number; photo?: Photo; logo?: Media };

function safeMedia(media?: Media) {
  if (!media || typeof media.url !== "string") return false;
  try {
    const url = new URL(media.url);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}

// Never substitute a city photo for a business. Only use material approved by the catalogue.
export function eligiblePartners(rows: Business[], now: number): Partner[] {
  const seen = new Set<string>();
  const partners: Partner[] = [];
  for (const row of rows) {
    if (row?.isPartner !== true || typeof row.id !== "string" || !row.id ||
        typeof row.commercialVisibleUntil !== "string" ||
        typeof row.name !== "string" || !row.name.trim() || seen.has(row.id)) continue;
    const until = Date.parse(row.commercialVisibleUntil);
    if (!(until > now)) continue;
    const photo = Array.isArray(row.photos) ? row.photos.find(p =>
      p?.reviewStatus === "approved" && p.displayAllowed === true &&
      p.provider === "official_website" && safeMedia(p)) : undefined;
    const logo = safeMedia(row.logo) ? row.logo : undefined;
    if (!photo && !logo) continue;
    seen.add(row.id);
    partners.push({ id: row.id, name: row.name.trim(), until, photo, logo });
  }
  return partners;
}

function shuffle<T>(items: T[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function partnerDeck(partners: Partner[], count: number) {
  const pool = shuffle([...partners]);
  const opening = pool.filter(p => p.photo).slice(0, count);
  return [...opening, ...pool.filter(p => !opening.includes(p))];
}

export function startPartnerCards(root: HTMLElement) {
  const area = root.querySelector<HTMLElement>(".oh-postcards")!;
  const slots = [...root.querySelectorAll<HTMLButtonElement>(".oh-postcard")];
  const current = new Map<HTMLButtonElement, Partner>();
  const images = new Map<string, HTMLImageElement>();
  const busy = new Set<HTMLButtonElement>();
  const locked = (button: HTMLButtonElement) => button.matches(":focus, :hover, :active");
  let deck: Partner[] = [], cursor = 0, visible = false, rotating = false;
  let nextSwap = 0, refresh = 0, pages = 1, disposed = false;
  let request: AbortController | undefined;
  let timer: number | undefined;

  function clear(button: HTMLButtonElement) {
    button.hidden = true;
    button.dataset.ask = "";
    button.removeAttribute("aria-label");
    button.querySelector(".oh-frame")!.replaceChildren();
    button.querySelector(".oh-label span")!.textContent = "";
    current.delete(button);
  }

  async function picture(partner: Partner) {
    for (const media of [partner.photo, partner.logo]) {
      if (!media) continue;
      const key = partner.id + ":" + media.url;
      const saved = images.get(key);
      if (saved) return saved;
      const image = new Image();
      image.alt = "";
      image.referrerPolicy = "no-referrer";
      image.decoding = "async";
      if (media === partner.logo) image.className = media.displayTone === "dark" ? "oh-logo dark" : "oh-logo";
      if (media.attribution) image.title = media.attribution;
      image.src = media.url;
      try {
        await image.decode();
        if (disposed) return;
        images.set(key, image);
        return image;
      } catch { /* Try the official logo if the photo cannot load. */ }
    }
  }

  async function fill(button: HTMLButtonElement) {
    if (busy.has(button) || !deck.length) return;
    if (current.has(button) && (locked(button) || !rotating)) return;
    busy.add(button);
    const list = deck;
    try {
      while (list.length && !disposed) {
        const partner = list.shift()!;
        if (partner.until <= Date.now()) continue;
        const image = await picture(partner);
        if (disposed || list !== deck) return;
        if (!image || partner.until <= Date.now()) continue;
        if (current.has(button) && (!rotating || locked(button))) {
          list.unshift(partner);
          return;
        }
        const previous = current.get(button);
        if (previous && previous.until > Date.now()) list.push(previous);
        current.set(button, partner);
        button.querySelector(".oh-frame")!.replaceChildren(image);
        button.querySelector(".oh-label span")!.textContent = partner.name;
        button.dataset.ask = "Me fale sobre " + partner.name + ".";
        button.setAttribute("aria-label", "Perguntar à PirIA sobre " + partner.name + ", parceiro PiriTur");
        button.hidden = false;
        if (rotating) button.animate([
          { opacity: .26, transform: "translateY(7px) scale(.975)" },
          { opacity: 1, transform: "translateY(0) scale(1)" }
        ], { duration: 650, easing: "ease-out" });
        return;
      }
    } finally { busy.delete(button); }
  }

  async function reload() {
    request = new AbortController();
    const timeout = window.setTimeout(() => request?.abort(), 15000);
    try {
      const page = 1 + Math.floor(Math.random() * pages);
      const response = await fetch("/piria/api/catalogue.php?page=" + page + "&pageSize=100", {
        credentials: "omit", signal: request.signal, headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error("catalogue");
      const data = await response.json();
      if (disposed || !Array.isArray(data.businesses)) return;
      pages = Number.isInteger(data.pages) && data.pages > 0 ? data.pages : 1;
      const partners = eligiblePartners(data.businesses, Date.now());
      const pool = new Map(partners.map(p => [p.id, p]));
      for (const [button, old] of current) {
        const updated = pool.get(old.id);
        if (!updated || updated.name !== old.name || updated.photo?.url !== old.photo?.url ||
            updated.logo?.url !== old.logo?.url) clear(button);
        else { current.set(button, updated); pool.delete(old.id); }
      }
      const kept = new Set(partners.flatMap(p => [p.id + ":" + p.photo?.url, p.id + ":" + p.logo?.url]));
      for (const key of images.keys()) if (!kept.has(key)) images.delete(key);
      deck = partnerDeck([...pool.values()], slots.length - current.size);
      refresh = Date.now() + 120000;
      nextSwap = Date.now() + 5200;
    } catch {
      // Don't replace the cards with unrelated suggestions during an outage.
      refresh = Date.now() + 30000;
    } finally {
      clearTimeout(timeout);
      request = undefined;
      tick();
    }
  }

  function tick() {
    if (disposed || !visible) return;
    const now = Date.now();
    for (const [button, partner] of current) if (partner.until <= now) clear(button);
    if (now >= refresh && !request) void reload();
    area.classList.toggle("is-empty", !current.size && !deck.length && !busy.size && refresh > 0);
    if (request || !deck.length) return;
    for (const button of slots) if (!current.has(button)) void fill(button);
    if (!rotating || now < nextSwap || busy.size) return;
    nextSwap = now + 4200;
    void fill(slots[cursor]);
    cursor = (cursor + 1) % slots.length;
  }

  return {
    sync(onScreen: boolean, active: boolean) {
      visible = onScreen;
      rotating = active;
      window.clearInterval(timer);
      if (!visible) return;
      nextSwap = Date.now() + 5200;
      tick();
      timer = window.setInterval(tick, 500);
    },
    dispose() {
      disposed = true;
      area.classList.remove("is-empty");
      window.clearInterval(timer);
      request?.abort();
      for (const button of slots) clear(button);
    },
  };
}
