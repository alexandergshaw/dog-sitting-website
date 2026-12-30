import { Reply } from "./reply";

export const metadata = {
  title: "Daycare Date Reply", robots: { index: false, follow: false }, referrer: "no-referrer",
};

export default function DaycareReplyPage() {
  return <main id="main" tabIndex={-1}>
    <noscript>Enable JavaScript or reply to your invitation by email to answer this suggestion.</noscript>
    <Reply />
  </main>;
}
