"use client";
// ============================================================
// AERIE — the account menu behind the avatar (top bar + phone app bar)
// Theme, "preview as member" (admins), "load pinned apps in advance" (not on
// phones), Notifications, Series you follow, Dashboard (admins), Settings on phones and sign out. Closes on outside-click / Escape, and suppresses the portal
// shortcuts while open.
// ============================================================
import React, { useId } from "react";
import Link from "next/link";
import { Icon, Avatar, TRUNCATE } from "@/components/primitives";
import { useMenu } from "@/components/hooks/useMenu";
import { usePortal } from "@/components/portal/PortalProvider";
import { useData } from "@/components/portal/DataProvider";
import { setPreloadApps, usePreloadApps } from "@/components/portal/preloadSetting";
import { canOpen, DASHBOARD_ITEM, SETTINGS_ITEM } from "@/lib/nav";

export function AccountMenu({ phone = false }: { phone?: boolean }) {
  const { user, role, realRole, levels, toggleRole, theme, toggleTheme, signOut } = usePortal();
  const { users } = useData();
  const avatar = users.find((u) => u.id === user.id)?.avatar;
  const { open, mounted, menuProps, toggle, close, wrapRef, triggerRef, onMenuKey, onBlur } = useMenu();
  const preload = usePreloadApps();
  const preloadId = useId();

  return (
    <div ref={wrapRef} className="aerie-account" onBlur={onBlur}>
      <button
        ref={triggerRef}
        type="button"
        className="aerie-shell-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account: ${user.name}${user.email ? ` (${user.email})` : ""}`}
        onClick={toggle}
      >
        <Avatar name={user.name} src={avatar} size={32} you />
      </button>
      {mounted && (
        <div role="menu" aria-label="Account" className="aerie-menu" onKeyDown={onMenuKey} {...menuProps}>
          <div role="presentation" className="aerie-menu-id">
            <div style={{ fontSize: 13, fontWeight: 600, ...TRUNCATE }}>{user.name}</div>
            {user.email && <div style={{ fontSize: 11, color: "var(--on-surface-variant)", ...TRUNCATE }}>{user.email}</div>}
          </div>
          <button type="button" role="menuitem" className="aerie-menu-item" onClick={toggleTheme}>
            <Icon name={theme === "dark" ? "light_mode" : "dark_mode"} size={18} />
            <span>{theme === "dark" ? "Light theme" : "Dark theme"}</span>
          </button>
          {realRole === "admin" && (
            <button type="button" role="menuitemcheckbox" aria-checked={role !== "admin"} className="aerie-menu-item" onClick={toggleRole}>
              <Icon name={role === "admin" ? "person" : "check_box"} size={18} />
              <span>Preview as member</span>
            </button>
          )}
          {!phone && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={preload}
              aria-labelledby={`${preloadId}-label`}
              aria-describedby={`${preloadId}-note`}
              className="aerie-menu-item"
              onClick={() => setPreloadApps(!preload)}
            >
              <Icon name={preload ? "check_box" : "check_box_outline_blank"} size={18} />
              <span style={{ padding: "6px 0" }}>
                <span id={`${preloadId}-label`} style={{ display: "block", whiteSpace: "nowrap" }}>Load pinned apps in advance</span>
                <span id={`${preloadId}-note`} style={{ display: "block", fontSize: 11, color: "var(--on-surface-variant)", width: 0, minWidth: "100%" }}>Only apps set to stay open. Every app uses memory.</span>
              </span>
            </button>
          )}
          <Link role="menuitem" href="/notifications" className="aerie-menu-item" onClick={close}>
            <Icon name="notifications" size={18} />
            <span>Notifications</span>
          </Link>
          {canOpen("/following", levels) && (
            <Link role="menuitem" href="/following" className="aerie-menu-item" onClick={close}>
              <Icon name="bookmark_added" size={18} />
              <span>Series you follow</span>
            </Link>
          )}
          {role === "admin" && (
            <Link role="menuitem" href={DASHBOARD_ITEM.href} className="aerie-menu-item" onClick={close}>
              <Icon name={DASHBOARD_ITEM.icon} size={18} />
              <span>{DASHBOARD_ITEM.label}</span>
            </Link>
          )}
          {phone && role === "admin" && (
            <Link role="menuitem" href={SETTINGS_ITEM.href} className="aerie-menu-item" onClick={close}>
              <Icon name={SETTINGS_ITEM.icon} size={18} />
              <span>{SETTINGS_ITEM.label}</span>
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            className="aerie-menu-item"
            onClick={() => {
              close();
              signOut();
            }}
          >
            <Icon name="logout" size={18} />
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
}
