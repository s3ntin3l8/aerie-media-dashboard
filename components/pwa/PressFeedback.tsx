"use client";
// iOS Safari shows `:active` (styles/press.css) only while something listens for touches.
import { useEffect } from "react";

const listen = () => {};

export default function PressFeedback() {
  useEffect(() => {
    document.addEventListener("touchstart", listen, { passive: true });
    return () => document.removeEventListener("touchstart", listen);
  }, []);
  return null;
}
