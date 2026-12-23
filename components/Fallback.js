import Mark, { Wordmark } from './Mark.js';

// A self-contained page for the cases where nothing else can be trusted to be there: 404 and crashes.
// The styles are inline on purpose, so they never depend on (or leak into) any other page's stylesheet.
const css = `
.fb{--s:#EEF0F3;--p:#fff;--i:#14171D;--g:#5D6470;--l:#E6E9EE;color-scheme:light;min-height:100vh;min-height:100svh;box-sizing:border-box;display:grid;place-items:center;padding:24px;background:var(--s);color:var(--i);font-family:var(--font-archivo),system-ui,sans-serif}
[data-theme=dark] .fb{--s:#0F1216;--p:#191D24;--i:#F2F4F7;--g:#A5ADBA;--l:#272D37;color-scheme:dark}
.fb-card{box-sizing:border-box;width:min(440px,100%);padding:32px;border-radius:22px;background:var(--p);box-shadow:0 24px 48px -24px rgba(0,0,0,.25),0 0 0 1px var(--l)}
.fb-brand{display:inline-flex;align-items:center;gap:8px;margin-bottom:20px;color:var(--i);text-decoration:none;font-weight:800;font-size:1.25rem;letter-spacing:-.04em}
.fb-brand svg{width:26px;height:26px}
.fb h1{margin:0 0 8px;font-size:1.6rem;letter-spacing:-.025em;line-height:1.15}
.fb p{margin:0 0 12px;color:var(--g);line-height:1.5}
.fb-btn{display:inline-flex;align-items:center;height:44px;margin-top:8px;padding:0 20px;border-radius:999px;border:0;background:#1E63FF;color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer;transition:transform .15s}
.fb-line{background:none;color:var(--i);box-shadow:inset 0 0 0 1.5px var(--l)}
.fb-btn:active{transform:scale(.97)}
`;

export default function Fallback({ title, text, home = '/', children }) {
  return (
    <main className="fb">
      <style>{css}</style>
      <div className="fb-card">
        <a className="fb-brand" href={home} aria-label="Aerial, home"><Mark id="mk-fb" className="" /><Wordmark /></a>
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </div>
    </main>
  );
}
