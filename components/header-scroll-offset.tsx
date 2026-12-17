"use client";

import { useEffect } from "react";

export function HeaderScrollOffset() {
  useEffect(() => {
    const header = document.getElementById("site-header");
    if (!header || !window.ResizeObserver) return;

    const root = document.documentElement;
    const measure = () => root.style.setProperty("--site-header-height", `${header.offsetHeight}px`);
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--site-header-height");
    };
  }, []);
  return null;
}
