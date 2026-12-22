// What the page and the app say to each other. The page's half is
// apps/web/lib/phoneApp.ts: `weeredApp.ask(type, data)` answers with a promise.

/** The biggest file a page can hand over: it crosses as text. */
const MOST_BYTES = 40 * 1024 * 1024;

export type Asked = { id: number; type: string; data: any };

export function readAsk(raw: string): Asked | null {
  try {
    const m = JSON.parse(raw);
    if (typeof m?.id === "number" && typeof m?.type === "string")
      return { id: m.id, type: m.type, data: m.data ?? {} };
  } catch {}
  return null;
}

/** Runs in the page before any of its own scripts. Plain old JavaScript: the
 *  phone's web view runs it as it is. */
export const pageStart = (version: string) => `
(function () {
  // Weered's own page, and not a frame inside it.
  if (window !== window.top || !/^(www\\.)?weered\\.ca$/.test(location.hostname) || window.weeredApp) return;
  var waiting = {}, next = 1;
  window.weeredApp = {
    version: ${JSON.stringify(version)},
    ask: function (type, data) {
      return new Promise(function (done) {
        var id = next++;
        waiting[id] = done;
        window.ReactNativeWebView.postMessage(JSON.stringify({ id: id, type: type, data: data || {} }));
      });
    },
    _answer: function (id, value) {
      var done = waiting[id];
      delete waiting[id];
      if (done) done(value);
    }
  };
  window.weeredApp.ask("fresh");
  // The phone's own share sheet, which a web view doesn't have.
  if (!navigator.share) {
    navigator.share = function (d) { return window.weeredApp.ask("share", d || {}).then(function () {}); };
  }
  // A file the page made itself (a blob) is nothing a web view can download, so
  // it goes to the phone's Downloads through the app.
  function keep(a) {
    if (!a || !a.hasAttribute("download") || a.href.indexOf("blob:") !== 0) return false;
    var name = a.download || "weered";
    fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) {
      if (b.size > ${MOST_BYTES}) throw new Error("too big");
      return new Promise(function (done, no) {
        var f = new FileReader();
        f.onload = function () { done({ mime: b.type, b64: String(f.result).split(",")[1] || "" }); };
        f.onerror = no;
        f.readAsDataURL(b);
      });
    }).then(function (f) {
      return window.weeredApp.ask("save", { name: name, mime: f.mime, b64: f.b64 });
    }).catch(function () { return null; }).then(function (r) {
      window.dispatchEvent(new CustomEvent("weeredapp:saved", { detail: { name: name, ok: !!(r && r.ok) } }));
    });
    return true;
  }
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (!keep(this)) click.call(this); };
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest && e.target.closest("a[download]");
    if (a && keep(a)) e.preventDefault();
  }, true);
})();
true;
`;

export const answer = (id: number, value: unknown) =>
  `window.weeredApp && window.weeredApp._answer(${id}, ${js(value)}); true;`;

/** Something that happened on the phone, for whichever part of the page listens. */
export const tell = (name: string) =>
  `window.dispatchEvent(new Event(${js("weeredapp:" + name)})); true;`;

/** The back button. The page closes what is open over it and answers "back"; one
 *  that isn't listening (not ours, or still loading) has nothing to close. */
export const pressBack = `
(function () {
  var e = new CustomEvent("weeredapp:back", { cancelable: true });
  if (window.dispatchEvent(e) && window.weeredApp) window.weeredApp.ask("back", { done: false });
})();
true;
`;

/** The keyboard is up, or gone: the page puts its tab bar away for it
 *  (apps/web app/styles/43-phone.css) and keeps the box being typed in in view. */
export const typing = (up: boolean) => `
document.documentElement.toggleAttribute("data-typing", ${up});
${up ? 'setTimeout(function () { var e = document.activeElement; if (e && e !== document.body && e.scrollIntoView) e.scrollIntoView({ block: "nearest" }); }, 120);' : ""}
true;
`;

/** Opens one of our pages. The site is asked first, so it can turn the page
 *  itself and a call goes on; a page that isn't listening loads afresh. */
export const goTo = (url: string) => `
(function () {
  var e = new CustomEvent("weeredapp:open", { detail: ${js(url)}, cancelable: true });
  if (window.dispatchEvent(e)) window.location.assign(${js(url)});
})();
true;
`;

/** JSON that is safe to run as script (these two end a line in older engines). */
function js(v: unknown): string {
  return (JSON.stringify(v) ?? "null").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}
