export const sectionLabels = {
  opening: "Opening",
  availability: "Availability",
  services: "Services and Rates",
  about: "About",
  guests: "Guests and Reviews",
  contact: "Contact",
} as const;
export type SectionId = keyof typeof sectionLabels;

export type Appearance = {
  order: SectionId[];
  background: string | null;
  buttonRadius: number | null;
  photoRadius: number | null;
};

export const appearancePath = "site/appearance-v1.json";
export const defaultAppearance: Appearance = {
  order: ["opening", "availability", "services", "about", "guests", "contact"],
  background: null, buttonRadius: null, photoRadius: null,
};

function validOrder(order: unknown, count = defaultAppearance.order.length) {
  return Array.isArray(order) && order.length === count && new Set(order).size === count &&
    order.every(id => typeof id === "string" && Object.hasOwn(sectionLabels, id));
}

export function appearanceWithServices(appearance: Appearance): Appearance {
  const { order } = appearance;
  if (validOrder(order)) return appearance;
  if (!validOrder(order, defaultAppearance.order.length - 1) || order.includes("services")) {
    return { ...appearance, order: defaultAppearance.order };
  }

  const next = [...order];
  const afterOpening = next.indexOf("opening") + 1;
  next.splice(next[afterOpening] === "availability" ? afterOpening + 1 : afterOpening, 0, "services");
  return { ...appearance, order: next };
}

export function appearanceFromForm(form: FormData): Appearance | null {
  const formText = (name: string) => String(form.get(name) ?? "");
  const order = formText("order").split(",");
  if (!validOrder(order)) return null;

  const background = formText("customBackground") === "on" ? formText("background") : null;
  if (background !== null && !/^#[a-f0-9]{6}$/i.test(background)) return null;
  function radius(name: string, checkbox: string) {
    if (formText(checkbox) !== "on") return null;
    const value = formText(name);
    return /^\d{1,2}$/.test(value) && Number(value) <= 48 ? Number(value) : undefined;
  }
  const buttonRadius = radius("buttonRadius", "customButtons");
  const photoRadius = radius("photoRadius", "customPhotos");
  return buttonRadius === undefined || photoRadius === undefined ? null :
    { order: order as SectionId[], background, buttonRadius, photoRadius };
}

export function foregroundForBackground(color: string) {
  const values = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
  return luminance < 0.179 ? "#fff" : "#000";
}
