"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { defaultLocale, isLocale } from "@/i18n/config";
import { formatBookingDate } from "@/i18n/format";
import type { MapWalkway } from "@/lib/beach/layout";
import { MAX_UMBRELLAS_PER_LINE, MAX_WALKWAYS } from "@/lib/beach/limits";
import type { WalkwayResult } from "@/lib/beach/walkways";
import { ownWrite } from "@/lib/live/own-write";
import { addWalkwayAction, removeWalkwayAction, updateWalkwayAction } from "./actions";

type Outcome = WalkwayResult | { ok: false; error: "forbidden" };
type Feedback = Outcome | { ok: false; error: "generic" } | null;

const field = "rounded border px-2 py-2";
const button = "min-h-11 rounded border px-3 py-2 disabled:opacity-60";

function useWalkwayEdit() {
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>(null);

  function run(call: () => Promise<Outcome>, onOk?: () => void) {
    startTransition(async () => {
      try {
        const result = await ownWrite(call);
        setFeedback(result);
        if (result.ok) onOk?.();
      } catch {
        setFeedback({ ok: false, error: "generic" });
      }
    });
  }

  return { pending, feedback, run };
}

function WalkwayFeedback({ feedback }: { feedback: Feedback }) {
  const t = useTranslations("beachSetup");
  const requested = useLocale();
  const locale = isLocale(requested) ? requested : defaultLocale;
  if (!feedback) return null;
  if (!feedback.ok) {
    const blocked = "blocked" in feedback ? (feedback.blocked ?? []) : [];
    const dates = (from: string, to: string) =>
      from === to
        ? formatBookingDate(from, locale)
        : t("walkwayRange", {
            from: formatBookingDate(from, locale),
            to: formatBookingDate(to, locale),
          });
    return (
      <div role="alert" className="text-sm text-red-700 dark:text-red-400">
        <p>{t(`errors.${feedback.error}`)}</p>
        {blocked.length > 0 && (
          <ul className="mt-1 list-disc pl-5" data-testid="walkway-blocking">
            {blocked.map((b) => (
              <li key={`${b.number}:${b.startDate}:${b.customerName}`}>
                {t("walkwayBlocking", {
                  number: b.number,
                  name: b.customerName,
                  dates: dates(b.startDate, b.endDate),
                })}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  const parts = [t("saved")];
  if (feedback.removed.length > 0) {
    parts.push(t("walkwayRemoved", { numbers: feedback.removed.join(", ") }));
  }
  if (feedback.restored.length > 0) {
    parts.push(t("walkwayRestored", { numbers: feedback.restored.join(", ") }));
  }
  return (
    <p role="status" className="text-sm text-green-700 dark:text-green-400">
      {parts.join(" ")}
    </p>
  );
}

function spanInput(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  return {
    position: data.get("position"),
    fromLine: data.get("fromLine"),
    toLine: data.get("toLine"),
  };
}

interface SpanFieldsProps {
  span?: MapWalkway;
  lastLine: number;
}

function SpanFields({ span, lastLine }: SpanFieldsProps) {
  const t = useTranslations("beachSetup");
  const number = (name: string, label: string, value: number | undefined, max: number) => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <input
        name={name}
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        defaultValue={value}
        required
        className={`${field} w-24`}
      />
    </label>
  );
  return (
    <>
      {number("position", t("walkwayPosition"), span?.position, MAX_UMBRELLAS_PER_LINE)}
      {number("fromLine", t("walkwayFromLine"), span?.fromLine ?? Math.min(2, lastLine), lastLine)}
      {number("toLine", t("walkwayToLine"), span?.toLine ?? lastLine, lastLine)}
    </>
  );
}

interface RowProps {
  areaId: number;
  walkway: MapWalkway;
  n: number;
  lastLine: number;
  pending: boolean;
  run: (call: () => Promise<Outcome>) => void;
}

function WalkwayRow({ areaId, walkway, n, lastLine, pending, run }: RowProps) {
  const t = useTranslations("beachSetup");
  const [confirming, setConfirming] = useState(false);

  return (
    <li className="border-b pb-3" data-testid="walkway-row">
      <form
        aria-label={t("walkwayLabel", { n })}
        onSubmit={(e) =>
          run(() => updateWalkwayAction({ ...spanInput(e), areaId, walkwayId: walkway.id }))
        }
        className="flex flex-wrap items-end gap-2"
      >
        <span className="min-w-24 self-center font-medium">{t("walkwayLabel", { n })}</span>
        <SpanFields span={walkway} lastLine={lastLine} />
        <button type="submit" disabled={pending} className={button}>
          {t("save")}
        </button>
        {confirming ? (
          <span className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => removeWalkwayAction({ areaId, walkwayId: walkway.id }))}
              className="min-h-11 rounded bg-red-700 px-3 py-2 text-white disabled:opacity-60"
            >
              {t("removeWalkwayYes")}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={button}>
              {t("no")}
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="min-h-11 rounded border border-red-700 px-3 py-2 text-red-700 dark:border-red-400 dark:text-red-400"
          >
            {t("removeWalkway")}
          </button>
        )}
      </form>
    </li>
  );
}

/** One space's walkways: change, remove, or add one (ADR 0034). */
export function WalkwaysForm({
  areaId,
  walkways,
  lastLine,
}: {
  areaId: number;
  walkways: MapWalkway[];
  lastLine: number;
}) {
  const t = useTranslations("beachSetup");
  const { pending, feedback, run } = useWalkwayEdit();
  const [formKey, setFormKey] = useState(0);

  return (
    <section className="flex flex-col gap-3" data-testid="walkways-form">
      <h2 className="text-lg font-semibold">{t("walkwaysTitle")}</h2>
      <p className="max-w-prose text-sm text-gray-600 dark:text-gray-400">{t("walkwaysHint")}</p>
      {walkways.length === 0 ? (
        <p className="text-sm">{t("walkwayNone")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {walkways.map((walkway, i) => (
            <WalkwayRow
              key={walkway.id}
              areaId={areaId}
              walkway={walkway}
              n={i + 1}
              lastLine={lastLine}
              pending={pending}
              run={run}
            />
          ))}
        </ul>
      )}
      {walkways.length < MAX_WALKWAYS && (
        <form
          key={formKey}
          aria-label={t("addWalkway")}
          onSubmit={(e) =>
            run(
              () => addWalkwayAction({ ...spanInput(e), areaId }),
              () => setFormKey((k) => k + 1),
            )
          }
          className="flex flex-wrap items-end gap-2"
        >
          <SpanFields lastLine={lastLine} />
          <button type="submit" disabled={pending} className={button}>
            {t("addWalkway")}
          </button>
        </form>
      )}
      <WalkwayFeedback feedback={feedback} />
    </section>
  );
}
