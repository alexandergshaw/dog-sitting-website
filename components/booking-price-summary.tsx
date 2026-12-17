const usd = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: 2,
});

export function BookingPriceSummary({ count, price, nights }: {
  count: number; price: number | null; nights: boolean;
}) {
  const unit = nights ? "night" : "day";
  return (
    <div className="booking-price">
      {price === null ? <p><strong>Total to be confirmed</strong><br />We’ll send you a quote after reviewing your dates.</p> :
        <>
          <p>{count} {unit}{count === 1 ? "" : "s"} × {usd.format(price / 100)} starting rate</p>
          <p><strong>Estimated Total</strong> <strong>{usd.format(count * price / 100)}</strong></p>
          <small>Alex and Sarah will confirm the final price.</small>
        </>}
    </div>
  );
}
