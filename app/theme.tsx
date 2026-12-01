"use client";

import { useEffect, useState } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";

const storageKey = "wortschatz-design";
type Design = "system" | "light" | "dark";
const options = [
  { value: "light", label: "Hell", Icon: Sun },
  { value: "dark", label: "Dunkel", Icon: Moon },
  { value: "system", label: "System", Icon: SunMoon },
] as const;

export default function ThemeSwitch() {
  const [design, setDesign] = useState<Design>("system");

  useEffect(() => {
    const saved = document.documentElement.dataset.design;
    if (saved === "light" || saved === "dark") setDesign(saved);
  }, []);

  function change(value: Design) {
    const root = document.documentElement;
    if (value === "system") delete root.dataset.design;
    else root.dataset.design = value;
    setDesign(value);
    try {
      if (value === "system") localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, value);
    } catch {
      // The current selection also works without persistent storage.
    }
  }

  return (
    <div className="themeSwitch" role="group" aria-label="Design">
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={design === value}
          onClick={() => change(value)}
        >
          <Icon size={20} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
