import Mark, { Wordmark } from './Mark.js';

// A self-contained page for the cases where nothing else can be trusted to be there: 404 and crashes.
// The styles are inline on purpose, so they never depend on (or leak into) any other page's stylesheet.
const css = `
.fb{min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:24px;background:#EEF0F3;color:#14171D;font-family:var(--font-archivo),system-ui,sans-serif}
.fb-card{width:min(440px,100%);padding:32px;border-radius:22px;background:#fff;box-shadow:0 24px 48px -24px rgba(20,23,29,.2),0 0 0 1px #E6E9EE}
.fb-brand{display:inline-flex;align-items:center;gap:8px;margin-bottom:20px;color:#14171D;text-decoration:none;font-weight:800;font-size:1.25rem;letter-spacing:-.04em}
.fb-brand svg{width:26px;height:26px}
.fb h1{margin:0 0 8px;font-size:1.6rem;letter-spacing:-.025em;line-height:1.15}
.fb p{margin:0 0 20px;color:#5D6470;line-height:1.5}
.fb-btn{display:inline-flex;align-items:center;height:44px;padding:0 20px;border-radius:999px;border:0;background:#1E63FF;color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.fb-btn:active{transform:scale(.97)}
`;

export default function Fallback({ title, text, children }) {
  return (
    <main className="fb">
      <style>{css}</style>
      <div className="fb-card">
        <a className="fb-brand" href="/" aria-label="Aerial, home"><Mark id="mk-fb" className="" /><Wordmark /></a>
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </div>
    </main>
  );
}
