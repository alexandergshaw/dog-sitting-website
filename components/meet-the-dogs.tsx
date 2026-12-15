import Image from "next/image";

const dogs = [
  {
    name: "George",
    breed: "Basset Hound",
    photo: "/dogs/george.webp",
    alt: "George, a brown-and-white Basset Hound, sitting on a couch",
  },
  {
    name: "Milo",
    breed: "Maltese",
    photo: "/dogs/milo.webp",
    alt: "Milo, a small white Maltese, with his front paws on a sofa",
  },
];

export function MeetTheDogs() {
  return (
    <div className="dog-grid">
      {dogs.map((dog) => (
        <figure className="dog-card" key={dog.name}>
          <div className="dog-photo">
            <Image src={dog.photo} alt={dog.alt} fill sizes="(max-width: 580px) 44vw, 280px" />
          </div>
          <figcaption><strong>{dog.name}</strong><span>{dog.breed}</span></figcaption>
        </figure>
      ))}
    </div>
  );
}
