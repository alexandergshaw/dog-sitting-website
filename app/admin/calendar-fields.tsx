"use client";

import { useState } from "react";
import { type Capacity, type DayPlan, maxCapacity } from "@/lib/availability";

function Counts({ title, name, value, capacityOnly }: { title: string; name: string; value?: Capacity; capacityOnly: boolean }) {
  return (
    <fieldset className="admin-counts">
      <legend>{title}</legend>
      <label>Total Slots
        <input name={name + "Capacity"} type="number" min="0" max={maxCapacity} step="1" defaultValue={value?.capacity} required />
      </label>
      {!capacityOnly && <label>Booked Slots
        <input name={name + "Booked"} type="number" min="0" max={maxCapacity} step="1" defaultValue={value?.booked ?? 0} required />
      </label>}
    </fieldset>
  );
}

export function CalendarFields({ plan, capacityOnly = false }: { plan?: DayPlan; capacityOnly?: boolean }) {
  const [mode, setMode] = useState(plan?.mode ?? "shared");
  return (
    <>
      <label>Capacity Mode
        <select name="mode" value={mode} onChange={(event) => setMode(event.target.value === "shared" ? "shared" : "separate")}>
          <option value="shared">Shared by Daycare and Boarding</option>
          <option value="separate">Separate Limits</option>
        </select>
      </label>
      {mode === "shared"
        ? <Counts key="shared" name="shared" title="Daycare and Boarding" capacityOnly={capacityOnly} value={plan?.mode === "shared" ? plan.shared : undefined} />
        : <>
            <Counts key="daycare" name="daycare" title="Daycare" capacityOnly={capacityOnly} value={plan?.mode === "separate" ? plan.daycare : undefined} />
            <Counts key="boarding" name="boarding" title="Overnight Boarding" capacityOnly={capacityOnly} value={plan?.mode === "separate" ? plan.boarding : undefined} />
          </>}
    </>
  );
}
