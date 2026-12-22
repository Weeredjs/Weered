import { NativeModule, requireNativeModule } from "expo";

// The notice's "Leave" goes straight to the page (CallKeeperModule.kt).
declare class CallKeeperModule extends NativeModule {
  /** Keeps the call going with the screen off or another app in front. Call it
   *  again when the microphone comes on. False if Android wouldn't. */
  start(): boolean;
  stop(): void;
  /** Whether Bluetooth headphones, or a car, are connected right now. */
  bluetoothConnected(): boolean;
  /** Writes the web view's cookies to disk now, so a sign-in survives the app
   *  being swept away a second later. */
  saveCookies(): void;
  /** A file the page made, into the phone's Downloads. */
  saveFile(name: string, mime: string, base64: string): boolean;
}

export default requireNativeModule<CallKeeperModule>("CallKeeper");
