// Links every page outside the home page ends with (the home page has its own footer).
export default function SiteFooter() {
  return (
    <footer className="site-foot">
      <a href="/privacy">Privacy</a>
      <a href="/termini">Termini</a>
      <a href="/">Aerial</a>
    </footer>
  );
}
