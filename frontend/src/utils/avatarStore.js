import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'klyrocrm.media.v1';

function readStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage failures in local preview mode
  }
}

export function getStoredMedia(mediaKey) {
  if (!mediaKey) {
    return '';
  }
  const store = readStore();
  return typeof store[mediaKey] === 'string' ? store[mediaKey] : '';
}

export function setStoredMedia(mediaKey, value) {
  if (!mediaKey) {
    return '';
  }
  const store = readStore();
  if (!value) {
    delete store[mediaKey];
    writeStore(store);
    return '';
  }
  store[mediaKey] = value;
  writeStore(store);
  return value;
}

export function useStoredMedia(mediaKey) {
  const [value, setValue] = useState(() => getStoredMedia(mediaKey));

  useEffect(() => {
    setValue(getStoredMedia(mediaKey));
  }, [mediaKey]);

  const updateValue = useCallback(
    (nextValue) => {
      const updated = setStoredMedia(mediaKey, nextValue);
      setValue(updated);
    },
    [mediaKey],
  );

  return [value, updateValue];
}
