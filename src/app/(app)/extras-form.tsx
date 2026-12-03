"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { useActing } from "@/components/acting";
import { sunPrimary, sunSecondary } from "@/components/button-classes";
import { MAX_DECKCHAIRS_PER_UMBRELLA } from "@/lib/beach/limits";
import type { Occupant } from "@/lib/booking/bookings";
import {
  ErrorLine,
  StockWarning,
  field,
  useStockWarning,
  type ErrorKey,
  type Failure,
} from "./booking-panel";
import { editExtrasAction } from "./booking-actions";

/** Refusals that read differently here than for a new booking or a move. */
const ERROR_KEYS: Partial<Record<string, ErrorKey>> = {
  unchanged: "extrasUnchanged",
  ended: "extrasEnded",
  invalid: "invalid",
};

function Picker({ name, label, value, max, testId }: PickerProps) {
  return (
    <label className="flex items-center gap-1 text-sm">
      {label}
      <select name={name} defaultValue={value} data-testid={testId} className={field}>
        {Array.from({ length: Math.max(max, value) + 1 }, (_, n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}

interface PickerProps {
  name: string;
  label: string;
  value: number;
  max: number;
  testId: string;
}

/** A new key when the stored numbers change, so the pickers reopen with them. */
function extrasKey(occupant: Occupant): string {
  return `${occupant.deckchairs}:${occupant.spots.map((s) => s.sunbeds).join(",")}`;
}

/**
 * Changes the sunbeds of each umbrella and the booking's deckchairs, for the whole booking
 * (ADR 0038). Opens with the stored numbers; a save over someone else's change is refused.
 * Only the pickers are keyed by the stored numbers: the saved line and errors outlive the
 * refresh that follows a save or a refusal.
 */
export function ExtrasForm({ occupant }: { occupant: Occupant }) {
  const t = useTranslations("booking");
  const { run } = useActing();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saved, setSaved] = useState(false);
  const stock = useStockWarning();
  const expected = {
    sunbeds: occupant.spots.map((s) => ({ spotId: s.spotId, sunbeds: s.sunbeds })),
    deckchairs: occupant.deckchairs,
  };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const request = {
      bookingId: occupant.bookingId,
      sunbeds: occupant.spots.map((s) => ({
        spotId: s.spotId,
        sunbeds: Number(form.get(`extras-sunbeds-${s.spotId}`)),
      })),
      deckchairs: Number(form.get("extras-deckchairs")),
      expected,
    };
    const key = JSON.stringify(request);
    setSaved(false);
    startTransition(async () => {
      try {
        const result = await run(() =>
          editExtrasAction({ ...request, allowOverStock: stock.allows(key) }),
        );
        if (!result) return;
        if (result.ok) {
          stock.clear();
          setFailure(null);
          setSaved(true);
          setOpen(false);
        } else if (result.error === "stock") {
          setFailure(null);
          stock.warn(key, result.days);
        } else {
          stock.clear();
          setFailure({ key: ERROR_KEYS[result.error] ?? result.error });
        }
      } catch {
        setFailure({ key: "generic" });
      }
    });
  }

  if (!open) {
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={() => {
            setSaved(false);
            setOpen(true);
          }}
          data-testid="extras-open"
          className={`min-h-11 rounded border px-3 py-2 ${sunSecondary}`}
        >
          {t("editExtras")}
        </button>
        {saved && (
          <p
            role="status"
            data-testid="extras-saved"
            className="text-sm text-green-800 dark:text-green-400"
          >
            {t("extrasSaved")}
          </p>
        )}
      </div>
    );
  }
  return (
    <form
      key={extrasKey(occupant)}
      onSubmit={onSubmit}
      onChange={stock.clear}
      data-testid="extras-form"
      className="flex flex-col gap-2 rounded border p-3"
    >
      <h3 className="font-semibold">{t("extrasTitle")}</h3>
      <ul className="flex flex-col gap-2">
        {occupant.spots.map((s) => (
          <li key={s.spotId} className="flex flex-wrap items-center gap-2">
            <span className="w-12 font-semibold">{s.number}</span>
            <Picker
              name={`extras-sunbeds-${s.spotId}`}
              label={t("sunbeds")}
              value={s.sunbeds}
              max={s.maxSunbeds}
              testId={`extras-sunbeds-${s.number}`}
            />
          </li>
        ))}
      </ul>
      <Picker
        name="extras-deckchairs"
        label={t("deckchairs")}
        value={occupant.deckchairs}
        max={occupant.spots.length * MAX_DECKCHAIRS_PER_UMBRELLA}
        testId="extras-deckchairs"
      />
      {stock.days && <StockWarning days={stock.days} />}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          data-testid="extras-save"
          className={`min-h-11 rounded bg-blue-700 px-3 py-2 font-semibold text-white disabled:opacity-60 ${sunPrimary}`}
        >
          {pending ? t("saving") : stock.days ? t("saveAnyway") : t("extrasSave")}
        </button>
        <button
          type="button"
          onClick={() => {
            stock.clear();
            setFailure(null);
            setOpen(false);
          }}
          className={`min-h-11 rounded border px-3 py-2 ${sunSecondary}`}
        >
          {t("extrasClose")}
        </button>
      </div>
      <ErrorLine failure={failure} />
    </form>
  );
}
