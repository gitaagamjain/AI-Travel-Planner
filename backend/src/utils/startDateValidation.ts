export function getStartDateError(value: unknown, now = new Date()): string | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "Start date must be a valid YYYY-MM-DD date.";
  }

  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== value
  ) {
    return "Start date must be a valid YYYY-MM-DD date.";
  }

  if (value < now.toISOString().slice(0, 10)) {
    return "Past trip start dates are not allowed. Choose today or a future date (GMT).";
  }

  return undefined;
}
