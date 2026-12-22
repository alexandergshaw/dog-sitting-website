"use client";

import { useEffect } from "react";

export function HeaderScrollOffset() {
  useEffect(() => {
    const header = document.getElementById("site-header");
    if (!header || !window.ResizeObserver) return;

    const root = document.documentElement;
    const measure = () => {
      // Let a wrapped header scroll away instead of covering the focused control.
      const height = header.offsetHeight;
      const tall = height > window.innerHeight * 0.4;
      header.toggleAttribute("data-tall", tall);
      root.style.setProperty("--site-header-height", tall ? "0px" : `${height}px`);
    };
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(header);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      header.removeAttribute("data-tall");
      root.style.removeProperty("--site-header-height");
    };
  }, []);
  return null;
}
