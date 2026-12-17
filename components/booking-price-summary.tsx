const usd = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 2,
});

export function BookingPriceSummary({ count, price, nights }: {
  count: number; price: number | null; nights: boolean;
}) {
  const unit = nights ? "night" : "day";
  return (
    <div className="booking-price">
      {price === null ? <p><strong>Total to Be Confirmed</strong></p> :
        <>
          <p><strong>Estimated Total</strong> <strong>{usd.format(count * price / 100)}</strong></p>
          <small>{count} {unit}{count === 1 ? "" : "s"} × {usd.format(price / 100)}{nights ? " starting rate" : ""}</small>
        </>}
    </div>
  );
}
