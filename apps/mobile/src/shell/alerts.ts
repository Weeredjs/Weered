import { AppState, Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";

// The phone's alerts. The app only finds out where they go; the page tells the
// server, with the session it already has (apps/web/lib/pushHere.ts).

type Permission = "granted" | "denied" | "ask";

// With the app open and in front, the page shows its own.
Notifications.setNotificationHandler({
  handleNotification: async () => {
    const away = AppState.currentState !== "active";
    return {
      shouldShowBanner: away,
      shouldShowList: away,
      shouldPlaySound: away,
      shouldSetBadge: false,
    };
  },
});

const read = (p: { granted: boolean; canAskAgain: boolean }): Permission =>
  p.granted ? "granted" : p.canAskAgain ? "ask" : "denied";

export async function alertsState(): Promise<{ permission: Permission }> {
  return { permission: read(await Notifications.getPermissionsAsync()) };
}

/** Asks the person if the phone hasn't yet, then finds the address. */
export async function alertsOn(): Promise<{ permission: Permission; token: string | null }> {
  // Android 13 and later only asks once there is a channel. The server sends to
  // this one by name (api lib/notifications.ts).
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync("default", {
      name: "Messages, mentions and invitations",
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: "#5800E5",
    });
  const permission = read(await Notifications.requestPermissionsAsync());
  if (permission !== "granted") return { permission, token: null };
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return { permission, token: data || null };
  } catch (e) {
    console.warn("[alerts] no address from the push service", e);
    return { permission, token: null };
  }
}

/** Signed out, or turned off: what's still on the phone goes too. */
export async function alertsOff(): Promise<{ ok: true }> {
  await Notifications.dismissAllNotificationsAsync().catch(() => {});
  return { ok: true };
}

const pageOf = (r: Notifications.NotificationResponse | null): string | null => {
  const url = r?.notification.request.content.data?.url;
  return typeof url === "string" ? url : null;
};

/** The alert that opened the app, if one did. */
export function openedByAlert(): string | null {
  const page = pageOf(Notifications.getLastNotificationResponse());
  if (page) Notifications.clearLastNotificationResponse();
  return page;
}

export function onAlertTapped(go: (page: string) => void): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const page = pageOf(r);
    if (page) go(page);
  });
  return () => sub.remove();
}
