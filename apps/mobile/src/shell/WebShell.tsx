import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  BackHandler,
  Keyboard,
  Linking,
  PermissionsAndroid,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import WebViewBase, { type WebViewMessageEvent, type WebViewProps } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as SplashScreen from "expo-splash-screen";
import * as WebBrowser from "expo-web-browser";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import Constants from "expo-constants";

import CallKeeper from "../../modules/call-keeper";
import { alertsOff, alertsOn, alertsState, onAlertTapped, openedByAlert } from "./alerts";
import { answer, goTo, pageStart, pressBack, readAsk, tell, typing } from "./bridge";
import {
  SITE,
  START_PATH,
  isApi,
  isOurs,
  opensAnotherApp,
  pageForLink,
  staysInside,
  toSite,
} from "./links";

// Weered itself, in the app's own window, and everything a page can't do for
// itself on a phone: alerts, calls with the screen off, the back button, links
// that open the app, files, sharing, and signing in through the browser.
// SHELL.md says why it is built this way.

const VERSION = Constants.expoConfig?.version || "0";
const DARK = "#0c0b0a";

// react-native-webview's types make its own props unusable under strict mode
// (WebViewProps & undefined is never), so the component is named here as it is.
type Handle = {
  goBack: () => void;
  stopLoading: () => void;
  injectJavaScript: (script: string) => void;
};
const WebView = WebViewBase as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<Handle> }
>;

/** The phone's browser. `over` is for signing in: a tab over the app that goes
 *  away by itself when the app comes back. A plain link goes to whichever app
 *  the phone has for it. */
async function openOutside(url: string, over: boolean): Promise<boolean> {
  if (over) {
    try {
      await WebBrowser.openBrowserAsync(url, {
        createTask: false,
        toolbarColor: DARK,
        showTitle: true,
      });
      return true;
    } catch {}
  }
  return Linking.openURL(url).then(
    () => true,
    () => false,
  );
}

export default function WebShell() {
  const insets = useSafeAreaInsets();
  const web = useRef<Handle | null>(null);
  const here = useRef("");
  const canGoBack = useRef(false);
  /** The back button was pressed and the page hasn't said what it did yet. */
  const backWait = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** When the page last went to our API: what it's sent on to is a sign-in. */
  const viaApi = useRef(0);
  const [first, setFirst] = useState("");
  /** A new number is a new window: after a failure, or when Android ends it. */
  const [turn, setTurn] = useState(0);
  const [failed, setFailed] = useState(false);
  const [keyboard, setKeyboard] = useState(0);

  const run = useCallback((script: string) => web.current?.injectJavaScript(script), []);
  const open = useCallback((page: string) => run(goTo(toSite(page))), [run]);

  const endCall = useCallback(() => {
    CallKeeper.stop();
    deactivateKeepAwake("call");
  }, []);

  const again = useCallback(() => {
    endCall();
    setFailed(false);
    setFirst(here.current || toSite(START_PATH));
    setTurn((n) => n + 1);
  }, [endCall]);

  // The first page is settled before the window opens, so a link or an alert
  // goes straight to its own page.
  useEffect(() => {
    let gone = false;
    void Linking.getInitialURL()
      .catch(() => null)
      .then((link) => {
        if (!gone) setFirst(toSite((link && pageForLink(link)) || openedByAlert() || START_PATH));
      });
    const links = Linking.addEventListener("url", ({ url }) => {
      const page = pageForLink(url);
      if (page) open(page);
    });
    const offAlerts = onAlertTapped(open);
    // Whatever happens, never a splash that stays up.
    const lift = setTimeout(() => void SplashScreen.hideAsync().catch(() => {}), 10_000);
    return () => {
      gone = true;
      links.remove();
      offAlerts();
      clearTimeout(lift);
    };
  }, [open]);

  // It does come back by itself: the site is tried every few seconds.
  useEffect(() => {
    if (!failed) return;
    const t = setInterval(() => {
      if (AppState.currentState !== "active") return;
      fetch(`${SITE}/build-info`, { cache: "no-store" })
        .then((r) => r.ok && again())
        .catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [failed, again]);

  /** The page's answer to the back button, or nothing heard from it in time. */
  const backAnswered = useCallback((done: boolean) => {
    if (!backWait.current) return;
    clearTimeout(backWait.current);
    backWait.current = null;
    if (done) return;
    if (canGoBack.current) web.current?.goBack();
    else BackHandler.exitApp();
  }, []);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (failed) return false;
      if (!backWait.current) {
        backWait.current = setTimeout(() => backAnswered(false), 900);
        run(pressBack);
      }
      return true;
    });
    const front = AppState.addEventListener("change", (s) => {
      if (s !== "active") return CallKeeper.saveCookies();
      run(tell("resume"));
      if (failed) again();
    });
    return () => {
      back.remove();
      front.remove();
    };
  }, [failed, again, run, backAnswered]);

  useEffect(() => {
    // The app draws behind the phone's bars, so Android leaves the keyboard's
    // room to us.
    const up = Keyboard.addListener("keyboardDidShow", (e) => {
      setKeyboard(e.endCoordinates.height);
      run(typing(true));
    });
    const down = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboard(0);
      run(typing(false));
    });
    return () => {
      up.remove();
      down.remove();
    };
  }, [run]);

  /** What the page asks for (apps/web/lib/phoneApp.ts). */
  const answerFor = useCallback(
    async (type: string, data: any): Promise<unknown> => {
      switch (type) {
        // A page starting from nothing: a call the last one had is over.
        case "fresh":
          return endCall();
        case "back":
          return backAnswered(data.done === true);
        case "alerts:state":
          return alertsState();
        case "alerts:on":
          return alertsOn();
        case "alerts:off":
          return alertsOff();
        case "settings":
          await Linking.openSettings();
          return { ok: true };
        case "browser":
          return { ok: isApi(String(data.url)) && (await openOutside(String(data.url), true)) };
        case "share": {
          const message = [data.text, data.url].filter(Boolean).map(String).join(" ");
          if (message) await Share.share({ message, title: String(data.title || "") });
          return null;
        }
        case "save":
          return {
            ok: CallKeeper.saveFile(String(data.name), String(data.mime), String(data.b64)),
          };
        case "call": {
          if (!data.on) {
            endCall();
            return { ok: true };
          }
          if (data.video) await activateKeepAwakeAsync("call");
          else deactivateKeepAwake("call");
          const ok = CallKeeper.start();
          // Headphones over Bluetooth need the phone's say-so. Asked only of
          // someone wearing them: the phone's words for it are alarming.
          if (Number(Platform.Version) >= 31 && CallKeeper.bluetoothConnected())
            void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
          return { ok };
        }
        default:
          return null;
      }
    },
    [endCall, backAnswered],
  );

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      // Frames inside the page can reach this too: only the page itself counts.
      if (!isOurs(e.nativeEvent.url)) return;
      const m = readAsk(e.nativeEvent.data);
      if (!m) return;
      void answerFor(m.type, m.data)
        .catch((err) => {
          console.warn(`[shell] ${m.type}`, err);
          return null;
        })
        .then((v) => run(answer(m.id, v)));
    },
    [answerFor, run],
  );

  /** Every page the window is about to go to. */
  const mayGo = useCallback((url: string): boolean => {
    if (/^(about|blob|data):/i.test(url) || staysInside(url)) return true;
    if (isApi(url)) {
      viaApi.current = Date.now();
      return true;
    }
    if (/^https?:/i.test(url)) void openOutside(url, Date.now() - viaApi.current < 15_000);
    else if (opensAnotherApp(url)) void Linking.openURL(url).catch(() => {});
    return false;
  }, []);

  return (
    <View
      style={[styles.fill, { paddingTop: insets.top, paddingBottom: insets.bottom + keyboard }]}
    >
      {first ? (
        <WebView
          key={turn}
          ref={web}
          source={{ uri: first }}
          style={styles.fill}
          containerStyle={styles.fill}
          originWhitelist={["*"]}
          applicationNameForUserAgent={`WeeredApp/${VERSION}`}
          injectedJavaScriptBeforeContentLoaded={pageStart(VERSION)}
          onMessage={onMessage}
          onShouldStartLoadWithRequest={(r) => mayGo(r.url)}
          onOpenWindow={(e) => {
            const url = e.nativeEvent.targetUrl;
            if (staysInside(url)) open(url);
            else mayGo(url);
          }}
          onNavigationStateChange={(nav) => {
            canGoBack.current = nav.canGoBack;
            if (staysInside(nav.url)) here.current = nav.url;
          }}
          onLoadEnd={() => void SplashScreen.hideAsync().catch(() => {})}
          onError={() => {
            void SplashScreen.hideAsync().catch(() => {});
            setFailed(true);
          }}
          onRenderProcessGone={again}
          // Voices play as soon as you're in the call.
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo
          allowsProtectedMedia
          allowFileAccess={false}
          overScrollMode="never"
        />
      ) : null}
      {failed ? (
        <View style={styles.offline}>
          <Text style={styles.title}>Can't reach Weered</Text>
          <Text style={styles.body}>
            Check your connection. It comes back by itself when you do.
          </Text>
          <Pressable accessibilityRole="button" style={styles.button} onPress={again}>
            <Text style={styles.buttonText}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: DARK },
  offline: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    backgroundColor: DARK,
  },
  title: { color: "#f3f4f6", fontSize: 22, fontWeight: "700", marginBottom: 10 },
  body: {
    color: "rgba(243,244,246,.7)",
    fontSize: 15,
    lineHeight: 21,
    textAlign: "center",
    marginBottom: 24,
  },
  button: {
    backgroundColor: "#5800E5",
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 10,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
