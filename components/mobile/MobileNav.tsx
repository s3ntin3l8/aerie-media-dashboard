"use client";
import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/primitives";
import { SlideMark } from "@/components/portal/SlideMark";
import { useNavSections } from "@/components/portal/useShellNav";

export function MobileNav() {
  const pathname = usePathname();
  const sections = useNavSections();

  return (
    <nav aria-label="Primary" className="aerie-bottom-nav">
      <SlideMark />
      {sections.map((item) => {
        const active = item.isActive(pathname);
        return (
          <Link key={item.id} href={item.href} aria-current={active ? "page" : undefined}>
            <span className="aerie-nav-icon" style={{ position: "relative", display: "flex" }}>
              <Icon name={item.icon} size={23} fill={active} />
              {item.badge > 0 && (
                <span className="aerie-badge aerie-badge--corner">
                  {item.badge}
                  <span className="sr-only"> {item.badgeLabel}</span>
                </span>
              )}
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
