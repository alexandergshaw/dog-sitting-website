export type DirectBookingChannel = "website" | "text" | "nextdoor";

export const bookingChannelLabel: Record<DirectBookingChannel, string> = {
  website: "Email",
  text: "Text",
  nextdoor: "Nextdoor",
};

export function bookingReference(id: string) {
  return "ODD-" + id.replaceAll("-", "").slice(0, 12).toUpperCase();
}

export function bookingFollowUp(reference: string) {
  return "Hi Alex and Sarah, I sent a booking request through Omaha Dog Den. My reference is " + reference + ". Thank you!";
}
