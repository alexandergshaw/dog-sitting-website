export const siteName = "Omaha Dog Den";
export const siteUrl = "https://omahadogden.com";
export const dogSizePolicy = "Daycare and boarding are for dogs up to 20 lb each.";
export const contactEmail = "omaha.dog.den@gmail.com";
export const contactPhone = { display: "(402) 512-3984", sms: "sms:+14025123984" };
export const roverUrl = "https://www.rover.com/members/alex-sarah-s-home-247/";
export const nextdoorUrl = "https://nextdoor.com/page/omaha-dog-den-elkhorn-ne";

export const careOptions = [
  {
    service: "daycare",
    title: "Doggy Daycare",
    description:
      "One-time or weekly daytime care.",
  },
  {
    service: "boarding",
    title: "Overnight Boarding",
    description:
      "Overnight care that follows your dog’s routine.",
  },
] as const;
