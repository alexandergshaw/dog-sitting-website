export function bookingVoiceLink(phone?: string) {
  const params = new URLSearchParams({ authuser: "alex@omahadogden.com", itemId: phone ? "t." + phone : "draft" });
  return "https://voice.google.com/messages?" + params;
}

export function bookingVoiceInbox() {
  return "https://voice.google.com/messages?authuser=alex%40omahadogden.com";
}
