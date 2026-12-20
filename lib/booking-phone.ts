export const bookingPhoneExample = "(402) 555-0123";
export const bookingPhoneError = "Enter a 10-digit mobile number, or leave it blank.";

export function bookingPhone(value: FormDataEntryValue | null) {
  if (value === null) return "";
  if (typeof value !== "string" || value.length > 32) return null;
  const input = value.trim();
  if (!input) return "";
  if (!/^\+?[0-9 ()-]+$/.test(input)) return null;
  const compact = input.replace(/[ ()-]/g, "");
  const number = compact.startsWith("+1") ? compact.slice(2) :
    compact.length === 11 && compact.startsWith("1") ? compact.slice(1) : compact;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(number) ? "+1" + number : null;
}

export function formatBookingPhone(phone: string) {
  return phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");
}

export function bookingVoiceLink(phone?: string) {
  const params = new URLSearchParams({ authuser: "alex@omahadogden.com", itemId: phone ? "t." + phone : "draft" });
  return "https://voice.google.com/messages?" + params;
}
