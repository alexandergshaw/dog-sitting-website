import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" tabIndex={-1} className="site-wrap inner-page">
      <h1>Page Not Found</h1>
      <p className="intro">Use the main navigation or return to the homepage.</p>
      <Link className="button" href="/">Return Home</Link>
    </main>
  );
}
