const usd = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 2,
});

export function BookingPriceSummary({ count, dogs, price, nights }: {
  count: number; dogs: number; price: number | null; nights: boolean;
}) {
  const unit = nights ? "night" : "day";
  const units = `${count} ${unit}${count === 1 ? "" : "s"}`;
  const party = dogs > 1 ? ` × ${dogs} dogs` : "";
  return (
    <div className="booking-price">
      {price === null ? <><p><strong>Total to Be Confirmed</strong></p><small>{units}{party}</small></> :
        <>
          <p><strong>Estimated Total</strong> <strong>{usd.format(count * dogs * price / 100)}</strong></p>
          <small>{units} × {usd.format(price / 100)}{nights ? " starting rate" : ""}{party}</small>
        </>}
    </div>
  );
}
