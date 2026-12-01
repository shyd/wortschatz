import { Library } from "lucide-react";
import ThemeSwitch from "./theme";
export function Header({ home = false }: { home?: boolean }) {
  return (
    <header>
      <div className="wrap top">
        <a className="brand" href="/">
          <img src="/icon.svg" width={40} height={40} alt="" />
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
