// <html> and <body> live in app/[lang]/layout.js, because <html lang> depends on the language. This one only
// exists so that app/not-found.js, which belongs to no language, has a parent.
export default function PassThrough({ children }) {
  return children;
}
