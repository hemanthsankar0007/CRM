export function formatCurrencyINR(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value || 0);
}

export function formatDate(dateInput) {
  if (!dateInput) {
    return '-';
  }

  return new Date(dateInput).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateInput) {
  if (!dateInput) {
    return '-';
  }

  return new Date(dateInput).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isSameDay(dateInput, targetDate = new Date()) {
  const date = new Date(dateInput);
  return (
    date.getFullYear() === targetDate.getFullYear() &&
    date.getMonth() === targetDate.getMonth() &&
    date.getDate() === targetDate.getDate()
  );
}

function startOfDay(dateInput) {
  const date = new Date(dateInput);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function getDaysPastDue(dateInput, referenceDate = new Date()) {
  if (!dateInput) {
    return 0;
  }

  const dueDate = startOfDay(dateInput);
  const currentDate = startOfDay(referenceDate);

  if (Number.isNaN(dueDate.getTime()) || dueDate >= currentDate) {
    return 0;
  }

  const diffMs = currentDate.getTime() - dueDate.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function getDaysSince(dateInput, referenceDate = new Date()) {
  if (!dateInput) {
    return 0;
  }

  const startDate = startOfDay(dateInput);
  const currentDate = startOfDay(referenceDate);

  if (Number.isNaN(startDate.getTime()) || startDate > currentDate) {
    return 0;
  }

  const diffMs = currentDate.getTime() - startDate.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}
