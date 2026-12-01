import { BookOpen, Library } from "lucide-react";
import ThemeSwitch from "./theme";
export function Header({ home = false }: { home?: boolean }) {
  return (
    <header>
      <div className="wrap top">
        <a className="brand" href="/">
          <span className="logo">
            <BookOpen size={25} />
          </span>
          Wortschatz
        </a>
        {home && (
          <a className="tag" href="#meine-kisten">
            <Library size={18} /> Meine Schatzkisten
          </a>
        )}
        <ThemeSwitch />
      </div>
    </header>
  );
}
