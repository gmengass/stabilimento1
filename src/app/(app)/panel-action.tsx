"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** The spot in the panel's header band where a form can put its main button. */
export const PanelActionSlot = createContext<HTMLElement | null>(null);

/** Renders its children in the panel's header band, keeping their state with the form. */
export function PanelAction({ children }: { children: ReactNode }) {
  const slot = useContext(PanelActionSlot);
  return slot ? createPortal(children, slot) : null;
}
