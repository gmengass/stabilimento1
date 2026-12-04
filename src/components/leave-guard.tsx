"use client";

import { useTranslations } from "next-intl";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

type Leave = (action: () => void, onStay?: () => void) => void;

interface LeaveGuard {
  /** Runs `action` at once, or after the user confirms leaving an unsaved new booking. */
  confirmLeave: Leave;
}

const Context = createContext<LeaveGuard>({ confirmLeave: (action) => action() });

/** For controls outside the panel that leave the day (the calendar button). */
export function useLeaveGuard(): LeaveGuard {
  return useContext(Context);
}

interface Pending {
  action: () => void;
  onStay?: () => void;
}

/** A copy of the current history entry, so Back (browser or tablet) lands here and can ask. */
function pushBackStop() {
  window.history.pushState(window.history.state, "", window.location.href);
}

/**
 * Asks before an unsaved new booking is lost: the panel closing, another booking or quick book
 * opening, a link or form leaving the page, Back, or a reload. Links and forms inside `panel` are
 * its own.
 */
export function useUnsavedGuard(panel: RefObject<HTMLElement | null>) {
  const dirty = useRef(false);
  /** A back stop is on top of the history: the next Back only pops it. */
  const backStop = useRef(false);
  const [pending, setPending] = useState<Pending | null>(null);

  const confirmLeave = useCallback<Leave>((action, onStay) => {
    if (dirty.current) setPending({ action, onStay });
    else action();
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!dirty.current || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || panel.current?.contains(link)) return;
      if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      if (new URL(link.href).origin !== window.location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      // Once confirmed, the same click goes through to the link itself.
      setPending({ action: () => link.click() });
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!dirty.current || !(form instanceof HTMLFormElement)) return;
      if (panel.current?.contains(form)) return;
      event.preventDefault();
      event.stopPropagation();
      setPending({ action: () => form.requestSubmit(event.submitter) });
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      event.preventDefault();
      // Older WebViews (before Chrome 119) ask only when returnValue is set.
      event.returnValue = "";
    };
    // Back popped the stop: ask, then go on back or put the stop back. With nothing written any
    // more, the stop is skipped so Back still takes one press.
    const onPopState = () => {
      if (!backStop.current) return;
      backStop.current = false;
      if (!dirty.current) return window.history.back();
      setPending({
        action: () => window.history.back(),
        onStay: () => {
          pushBackStop();
          backStop.current = true;
        },
      });
    };
    // Capture: runs before React's own handlers (Link, server-action forms) at the root.
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
    };
  }, [panel]);

  const setDirty = useCallback((value: boolean) => {
    dirty.current = value;
    if (value && !backStop.current) {
      pushBackStop();
      backStop.current = true;
    }
  }, []);

  function stay() {
    pending?.onStay?.();
    setPending(null);
  }

  function leave() {
    dirty.current = false;
    setPending(null);
    pending?.action();
  }

  const guard = useMemo(() => ({ confirmLeave }), [confirmLeave]);
  const dialog = pending ? <LeaveDialog onStay={stay} onLeave={leave} /> : null;
  return { guard, setDirty, dialog };
}

export function LeaveGuardProvider({
  guard,
  children,
}: {
  guard: LeaveGuard;
  children: ReactNode;
}) {
  return <Context.Provider value={guard}>{children}</Context.Provider>;
}

function LeaveDialog({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  const t = useTranslations("leaveGuard");
  const dialog = useRef<HTMLDialogElement>(null);
  const answered = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  // Closing (not just unmounting) is what makes the browser give focus back to the form. The
  // answer runs at once, not on the later close event, so a quick Back finds its stop again.
  function answer(then: () => void) {
    answered.current = true;
    dialog.current?.close();
    then();
  }

  return (
    <dialog
      ref={dialog}
      data-testid="leave-dialog"
      role="alertdialog"
      onClose={() => {
        if (!answered.current) onStay();
      }}
      aria-labelledby="leave-title"
      aria-describedby="leave-text"
      className="m-auto w-full max-w-md rounded border p-4"
    >
      <h2 id="leave-title" className="mb-2 text-lg font-semibold">
        {t("title")}
      </h2>
      <p id="leave-text">{t("text")}</p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          autoFocus
          onClick={() => answer(onStay)}
          data-testid="leave-stay"
          className="min-h-11 rounded bg-blue-700 px-4 py-2 font-semibold text-white"
        >
          {t("stay")}
        </button>
        <button
          type="button"
          onClick={() => answer(onLeave)}
          data-testid="leave-discard"
          className="min-h-11 rounded border border-red-700 px-4 py-2 font-semibold text-red-700 dark:border-red-400 dark:text-red-400"
        >
          {t("discard")}
        </button>
      </div>
    </dialog>
  );
}
