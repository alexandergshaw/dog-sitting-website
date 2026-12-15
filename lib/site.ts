export const siteName = "Omaha Dog Den";
export const siteUrl = "https://omahadogden.com";
export const contactEmail = "omaha.dog.den@gmail.com";
export const roverUrl = "https://www.rover.com/members/alex-sarah-s-home-247/";
export const nextdoorUrl = "https://nextdoor.com/page/omaha-dog-den-elkhorn-ne";

export const boardingRate = 20;

export const availabilityEmail = `mailto:${contactEmail}?subject=${encodeURIComponent(
  "Dog care availability",
)}&body=${encodeURIComponent(
  "Hi Alex and Sarah,\r\n\r\nI'd like to ask about care for my dog.\r\n\r\nDates: \r\nDaycare or boarding: \r\nDog's name, age, and size: \r\nAnything else you should know: \r\n",
)}`;

export const careOptions = [
  {
    title: "Doggy daycare",
    description:
      "Daytime care at our home, with breaks in the fenced yard and space to settle down between play sessions.",
  },
  {
    title: "Overnight boarding",
    description:
      "Your dog stays in our home while you travel. Tell us how they eat, sleep, and spend their day so we can follow their routine.",
  },
] as const;
