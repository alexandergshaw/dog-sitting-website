import { readAdminDocument, writeAdminDocument } from "./admin-store";
import { shiftDay } from "./google-bookings";

const drivePath = "calendar/schedule-drives-v1.json";

export function readScheduleDrives() {
  return readAdminDocument<Record<string, string>>(drivePath, {});
}

export async function updateScheduleDrive(id: string, date: string, assigned: boolean, today: string) {
  const cutoff = shiftDay(today, -97);
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await readScheduleDrives();
    if (assigned ? current.data[id] === date : !Object.hasOwn(current.data, id)) return true;
    const next = Object.fromEntries(Object.entries(current.data).filter(([key, day]) => key !== id && day >= cutoff));
    if (assigned) next[id] = date;
    if (await writeAdminDocument(drivePath, next, current.revision)) return true;
  }
  return false;
}
