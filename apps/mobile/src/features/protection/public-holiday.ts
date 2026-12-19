// Only return fixed public labels, never arbitrary calendar text.
const labels: string[] = [
  "New Year's Day",
  "New Year's Eve",
  "Martin Luther King Jr. Day",
  "Presidents' Day",
  "Valentine's Day",
  "Easter",
  "Good Friday",
  "Passover",
  "Ramadan",
  "Eid al-Fitr",
  "Eid al-Adha",
  "Diwali",
  "Lunar New Year",
  "Memorial Day",
  "Juneteenth",
  "Independence Day",
  "Labor Day",
  "Thanksgiving",
  "Thanksgiving Day",
  "Christmas Eve",
  "Christmas Day",
  "Hanukkah",
  "Halloween",
  "Veterans Day",
  "Mother's Day",
  "Father's Day",
  "Earth Day",
  "Kwanzaa",
  "Boxing Day"
];
export function publicHoliday(value?: string | null) {
  return labels.find(label => label === value) ?? null;
}
