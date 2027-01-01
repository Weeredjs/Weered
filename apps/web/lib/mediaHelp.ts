/** What to tell someone whose mic or camera didn't start, from the browser's
 *  reason (the error's name) and, where it has one, its message.
 *
 *  A host's phone once joined a meeting and sent nothing, with no word on the
 *  page about why; the foyer got these notes then. Calls in rooms didn't, so a
 *  visitor's camera never came on and the page said nothing. Both now use this
 *  one list.
 *
 *  A computer can block a browser outright (a Mac's Privacy & Security, or
 *  Windows' privacy settings); the browser then says "denied by system", and
 *  the browser's own permission does nothing until the computer allows it. */
export function mediaHelp(kind: "mic" | "cam", reason: string, message = ""): string {
  const what = kind === "mic" ? "microphone" : "camera";
  const pane = kind === "mic" ? "Microphone" : "Camera";
  if (
    reason === "NotAllowedError" ||
    reason === "SecurityError" ||
    reason === "PermissionDeniedError"
  ) {
    if (/system/i.test(message))
      return `This computer is blocking the ${what} for your browser. On a Mac: System Settings, Privacy & Security, ${pane}, turn your browser on, then reopen it. On Windows: Settings, Privacy & security, ${pane}, allow apps to use it.`;
    return `Your ${what} is blocked in this browser. Tap the lock or ⓘ beside the address, then Permissions, allow the ${what}, and reload the page.`;
  }
  if (
    reason === "NotFoundError" ||
    reason === "OverconstrainedError" ||
    reason === "DevicesNotFoundError"
  )
    return `No ${what} found on this device.${kind === "mic" ? " Plug one in, or use your phone for camera and mic." : ""}`;
  if (reason === "NotReadableError" || reason === "TrackStartError" || reason === "AbortError")
    return `Your ${what} is busy in another app (Teams, Zoom or a call). Close it there, then try again.`;
  return `Your ${what} didn't start. Check this site's permissions in the browser, then reload the page.`;
}

/** Why a screen share didn't start; "" when they closed the picker themselves. */
export function shareHelp(reason: string, message = ""): string {
  if (reason === "NotAllowedError" || reason === "AbortError")
    return /system/i.test(message)
      ? "This computer is blocking screen sharing for your browser. On a Mac: System Settings, Privacy & Security, Screen & System Audio Recording, turn your browser on, then reopen it."
      : "";
  return "Your screen couldn't be shared. Try again, or pick a single window or tab.";
}
