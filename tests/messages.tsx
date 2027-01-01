// For views that send messages: they are shown by the portal's MessageProvider.
import React from "react";
import { render as plainRender, screen, type RenderOptions } from "@testing-library/react";
import { expect } from "vitest";
import { MessageProvider } from "@/components/portal/MessageProvider";

export const render = (ui: React.ReactElement, options?: RenderOptions) =>
  plainRender(ui, { wrapper: MessageProvider, ...options });

/** The region that reads out `ok` messages. It is always in the page. */
export const okRegion = () => document.querySelector("[data-messages-status]") as HTMLElement;

/** The message is shown as a failure: an alert, with the error icon and no tick. */
export function expectFailed(text: string) {
  const alert = screen.getAllByRole("alert").find((el) => el.closest(".aerie-message") && el.textContent === text);
  const card = alert?.closest(".aerie-message");
  expect(card, `a failed message "${text}"`).toBeTruthy();
  expect(card).toHaveTextContent("error");
  expect(card).not.toHaveTextContent("check_circle");
}
