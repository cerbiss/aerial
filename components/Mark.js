// The Aerial logo: a solid A cut by a rising flight path, the ball leaving top right.
// `id` must be unique on the page (two logos need two ids): it names the mask.
export default function Mark({ id = 'mark', className = 'mark' }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
          <rect width="48" height="48" fill="#fff" />
          <path d="M-2 40C10 30 22 20 38 12" stroke="#000" strokeWidth="4.6" fill="none" strokeLinecap="round" />
        </mask>
      </defs>
      <path mask={`url(#${id})`} fill="currentColor" d="M22 4 42 46H29.4L22 33 14.6 46H2z" />
      <circle cx="41" cy="9.5" r="5" fill="#FF6A1A" />
    </svg>
  );
}

export function Wordmark() {
  return <span aria-hidden="true">aer<b>ı</b>al</span>;
}
