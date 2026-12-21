const usd = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 2,
});

export function BookingPriceSummary({ count, dogs, price, nights, weekly = false }: {
  count: number; dogs: number; price: number | null; nights: boolean; weekly?: boolean;
}) {
  const unit = weekly ? "visit" : nights ? "night" : "day";
  const units = `${count} ${unit}${count === 1 ? "" : "s"}`;
  const party = dogs > 1 ? ` × ${dogs} dogs` : "";
  return (
    <div className="booking-price">
      {price === null ? <><p><strong>{weekly ? "Weekly Rate to Be Confirmed" : "Total to Be Confirmed"}</strong></p><small>{units}{party}</small></> :
        <>
          <p><strong>{weekly ? "Estimated per Week" : "Estimated Total"}</strong> <strong>{usd.format(count * dogs * price / 100)}</strong></p>
          <small>{units} × {usd.format(price / 100)}{nights ? " starting rate" : ""}{party}</small>
        </>}
    </div>
  );
}
