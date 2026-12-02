/* Flarefox: on / off switch (process singleton).
 *
 * States
 *   on        flarefox.disabled absent/false — everything runs.
 *   off       flarefox.disabled = true — after the next start LeftChrome.uc.js only adds a
 *             "Turn Flarefox on" item to the toolbar context menu; userChrome.css is wrapped
 *             in `@media not -moz-pref("flarefox.disabled")`, so Firefox looks stock.
 *   removed   install.sh --uninstall / install.ps1 -Uninstall.
 *
 * The pref is local to this computer (not part of FlarefoxSync SPECS).
 *
 * Firefox's own sidebar prefs (RUNTIME_PREFS) are needed while Flarefox is on, but must
 * return to Firefox defaults while it is off. They are user prefs (not user.js) so they
 * can be undone: set while on, cleared while off. Changing them live would reshape the
 * sidebar under the running UI, so they are reconciled at quit (and at every startup as
 * a fallback); a switch always goes together with a restart.
 */

export const DISABLED_PREF = "flarefox.disabled";

export const RUNTIME_PREFS = [
  ["sidebar.revamp", false],
  ["sidebar.verticalTabs", false],
  ["sidebar.visibility", "hide-sidebar"],
];

let observing = false;

export function isDisabled() {
  return Services.prefs.getBoolPref(DISABLED_PREF, false);
}

/** Make RUNTIME_PREFS match the current on/off state. Idempotent. */
export function syncRuntimePrefs() {
  const on = !isDisabled();
  for (const [name, value] of RUNTIME_PREFS) {
    try {
      if (!on) {
        if (Services.prefs.prefHasUserValue(name)) Services.prefs.clearUserPref(name);
      } else if (typeof value === "boolean") {
        if (Services.prefs.getBoolPref(name, !value) !== value) Services.prefs.setBoolPref(name, value);
      } else if (Services.prefs.getStringPref(name, "") !== value) {
        Services.prefs.setStringPref(name, value);
      }
    } catch (e) {
      console.error("[Flarefox] runtime pref", name, e);
    }
  }
}

/** Register the quit-time reconciliation once per process. */
export function init() {
  if (observing) return;
  observing = true;
  Services.obs.addObserver(() => syncRuntimePrefs(), "quit-application-granted");
}

/** Switch Flarefox on or off; takes effect after a restart. */
export function setDisabled(disabled) {
  if (disabled) Services.prefs.setBoolPref(DISABLED_PREF, true);
  else if (Services.prefs.prefHasUserValue(DISABLED_PREF)) Services.prefs.clearUserPref(DISABLED_PREF);
  Services.prefs.savePrefFile(null);
}

/** Restart Firefox the same way the browser does (session is restored once). */
export function restart() {
  const cancel = Cc["@mozilla.org/supports-PRBool;1"].createInstance(Ci.nsISupportsPRBool);
  Services.obs.notifyObservers(cancel, "quit-application-requested", "restart");
  if (cancel.data) return false;
  Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit | Ci.nsIAppStartup.eRestart);
  return true;
}
