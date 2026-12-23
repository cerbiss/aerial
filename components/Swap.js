// A short text that changes while you look at it (a button that goes from "Salva" to "Salvo…"): the new one
// fades in instead of snapping. The first text does not animate more than the page around it.
export default function Swap({ children }) {
  return <span className="swap" key={String(children)}>{children}</span>;
}
