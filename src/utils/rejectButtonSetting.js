import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import eventEmitter from "./EventEmitter";

/**
 * App setting (Settings → Orders): hide the Reject button on order cards, so
 * orders are rejected from the admin panel instead. Stored on this device.
 */
const STORAGE_KEY = "hideRejectButton";
const CHANGED_EVENT = "hideRejectButtonChanged";
let cached = null;

export async function loadHideReject() {
  if (cached !== null) return cached;
  try {
    cached = (await AsyncStorage.getItem(STORAGE_KEY)) === "true";
  } catch {
    cached = false;
  }
  return cached;
}

export async function setHideReject(value) {
  cached = !!value;
  eventEmitter.emit(CHANGED_EVENT, cached);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, String(cached));
  } catch (error) {
    console.error("Failed to save hideRejectButton", error);
  }
}

/** Current value; every screen updates as soon as it is changed in Settings. */
export function useHideReject() {
  const [hidden, setHidden] = useState(cached ?? false);
  useEffect(() => {
    let active = true;
    loadHideReject().then((value) => active && setHidden(value));
    const id = eventEmitter.addEventListener(CHANGED_EVENT, (value) => setHidden(!!value));
    return () => {
      active = false;
      eventEmitter.removeEventListener(id);
    };
  }, []);
  return hidden;
}
