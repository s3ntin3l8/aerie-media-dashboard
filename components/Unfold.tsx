"use client";
// A part that was just opened grows to its height (styles/page-motion.css).
import React, { useState } from "react";

export function Unfold({ children }: { children: React.ReactNode }) {
  // Clipped only while it grows: afterwards menus and focus rings may reach outside.
  const [grown, setGrown] = useState(false);
  return (
    <div className="unfold" data-grown={grown || undefined} onAnimationEnd={(e) => e.target === e.currentTarget && setGrown(true)}>
      <div>{children}</div>
    </div>
  );
}
