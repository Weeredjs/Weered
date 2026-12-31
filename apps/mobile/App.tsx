import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { SafeAreaProvider } from "react-native-safe-area-context";

import WebShell from "./src/shell/WebShell";

// Up until the site has painted, so nobody sees an empty window.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <WebShell />
    </SafeAreaProvider>
  );
}
