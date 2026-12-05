// mdlink: Alfred Script Filter that builds a Markdown link ([title](url))
// from the front browser tab or from a URL on the clipboard.
//
// Run with: osascript -l JavaScript mdlink.js
//
// Environment (set by Alfred):
//   MDLINK_SOURCE  "clipboard" to skip the browser (the clipboard-only keyword)
//   runned         how many times this filter has run in this session (Alfred rerun)
//   browser, browserUrl, browserTitle
//                  the browser item from the first run, carried to the rerun
//
// Output: Script Filter JSON (https://www.alfredapp.com/help/workflows/inputs/script-filter/json/)

// AppKit also brings in the Foundation networking classes (NSURLConnection),
// which ObjC.import("Foundation") alone does not.
ObjC.import("AppKit");

// Browsers we can ask for the active tab. "chromium" browsers share
// Chrome's scripting dictionary; "safari" uses Safari's.
const BROWSERS = {
  "Google Chrome": "chromium",
  "Brave Browser": "chromium",
  "Vivaldi": "chromium",
  "Sidekick": "chromium",
  "Safari": "safari",
};

const FETCH_TIMEOUT_SECONDS = 5;

// Script run in the page when the URL has a #fragment. It returns the text of
// the heading the fragment points to, or "" when it is not a heading-like
// element (never the contents of <script>, <style> and so on).
const FRAGMENT_JS = `(() => {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return "";
  const el = document.getElementById(id) || document.getElementsByName(id)[0];
  if (!el) return "";
  const h = /^H[1-6]$/.test(el.tagName) ? el
    : el.querySelector("h1,h2,h3,h4,h5,h6") || el.closest("h1,h2,h3,h4,h5,h6");
  // Drop permalink marks that sites append to headings ("Names¶").
  const text = (h || el).textContent.replace(/\\s+/g, " ").trim().replace(/\\s*[¶§#🔗]+$/u, "");
  if (!h && (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|IFRAME|TEXTAREA)$/.test(el.tagName) || text.length > 120)) return "";
  return text;
})()`;

function run() {
  const env = environment();
  const runned = parseInt(env.runned || "0", 10) || 0;
  const output = { items: [], variables: { runned: String(runned + 1) } };

  const browser = env.MDLINK_SOURCE === "clipboard" ? "" : runned === 0 ? frontBrowser() : env.browser || "";

  if (browser !== "") {
    let tab;
    if (runned === 0) {
      tab = browserTab(browser);
    } else {
      tab = { url: env.browserUrl || "", title: env.browserTitle || "" };
    }
    if (tab && tab.url) {
      output.items.push(item(tab.title, tab.url, `from ${browser}`));
      output.variables.browser = browser;
      output.variables.browserUrl = tab.url;
      output.variables.browserTitle = tab.title;
    }
    if (runned === 0) {
      // Show the browser item now; the clipboard (which may need the network)
      // is handled in the rerun.
      output.rerun = 0.1;
      return JSON.stringify(output);
    }
  }

  const clip = clipboardText().trim();
  if (isHTTPURL(clip) && clip !== output.variables.browserUrl) {
    const title = titleFromURL(clip);
    if (title !== "") {
      output.items.push(item(title, clip, "from Clipboard"));
    }
  }

  if (output.items.length === 0) {
    output.items.push({ title: "No page found", subtitle: "Open a page in a browser or copy a URL", valid: false });
  }
  return JSON.stringify(output);
}

function item(title, url, subtitle) {
  const text = title || url;
  return { title: text, subtitle: subtitle, arg: markdownLink(text, url), valid: true };
}

// [title](url), with the characters that would break the link escaped.
function markdownLink(title, url) {
  const t = title.replace(/\\/g, "\\\\").replace(/([\[\]])/g, "\\$1");
  const u = url.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/ /g, "%20");
  return `[${t}](${u})`;
}

function environment() {
  const env = $.NSProcessInfo.processInfo.environment;
  const out = {};
  for (const k of ["MDLINK_SOURCE", "runned", "browser", "browserUrl", "browserTitle"]) {
    const v = env.objectForKey(k);
    if (!v.isNil()) out[k] = ObjC.unwrap(v);
  }
  return out;
}

// The name of the front app if it is a browser we support, else "".
function frontBrowser() {
  const app = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  if (app.isNil()) return "";
  const name = ObjC.unwrap(app.localizedName);
  return BROWSERS[name] ? name : "";
}

function browserTab(name) {
  try {
    const app = Application(name);
    if (app.windows.length === 0) return null;
    const w = app.windows[0];
    let tab, title;
    if (BROWSERS[name] === "safari") {
      tab = w.currentTab;
      title = tab.name();
    } else {
      tab = w.activeTab;
      title = tab.title();
    }
    const url = tab.url();
    const heading = fragmentOf(url) === "" ? "" : fragmentTitleInBrowser(app, name, tab);
    return { url: url, title: joinTitle(heading, title) };
  } catch (e) {
    return null;
  }
}

// Needs "Allow JavaScript from Apple Events" in the browser. Without it the
// call fails and we go on with the tab title alone.
function fragmentTitleInBrowser(app, name, tab) {
  try {
    const r = BROWSERS[name] === "safari" ? app.doJavaScript(FRAGMENT_JS, { in: tab }) : tab.execute({ javascript: FRAGMENT_JS });
    return typeof r === "string" ? r : "";
  } catch (e) {
    return "";
  }
}

function joinTitle(fragmentTitle, pageTitle) {
  if (fragmentTitle && pageTitle) return `${fragmentTitle} - ${pageTitle}`;
  return pageTitle || fragmentTitle || "";
}

function fragmentOf(url) {
  const i = url.indexOf("#");
  return i < 0 ? "" : url.slice(i + 1);
}

function clipboardText() {
  const s = $.NSPasteboard.generalPasteboard.stringForType($.NSPasteboardTypeString);
  return s.isNil() ? "" : ObjC.unwrap(s);
}

function isHTTPURL(s) {
  return /^https?:\/\/[^\s]+$/i.test(s);
}

// Fetch the page and read its title. "" when it cannot be fetched in time.
function titleFromURL(url) {
  const nsurl = $.NSURL.URLWithString(url);
  if (nsurl.isNil()) return "";
  const req = $.NSMutableURLRequest.requestWithURLCachePolicyTimeoutInterval(nsurl, $.NSURLRequestUseProtocolCachePolicy, FETCH_TIMEOUT_SECONDS);
  req.setValueForHTTPHeaderField("text/html,application/xhtml+xml", "Accept");
  // The response out-parameter crashes osascript when passed as a Ref, so the
  // charset comes from the body alone (see decodeHTML).
  const data = $.NSURLConnection.sendSynchronousRequestReturningResponseError(req, null, null);
  if (data.isNil()) return "";
  return titleFromHTML(decodeHTML(data), fragmentOf(url));
}

// Decode the body with the charset in its <meta> tag; without one, UTF-8 and
// then the legacy Japanese encodings.
function decodeHTML(data) {
  const head = $.NSString.alloc.initWithDataEncoding(data.subdataWithRange($.NSMakeRange(0, Math.min(data.length, 4096))), $.NSISOLatin1StringEncoding);
  const m = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head.isNil() ? "" : ObjC.unwrap(head));
  const encodings = [];
  if (m) {
    const cf = $.CFStringConvertIANACharSetNameToEncoding($(m[1]));
    if (cf !== 0xffffffff) encodings.push($.CFStringConvertEncodingToNSStringEncoding(cf));
  }
  encodings.push($.NSUTF8StringEncoding, $.NSShiftJISStringEncoding, $.NSJapaneseEUCStringEncoding, $.NSISOLatin1StringEncoding);
  for (const enc of encodings) {
    const s = $.NSString.alloc.initWithDataEncoding(data, enc);
    if (!s.isNil()) return ObjC.unwrap(s);
  }
  return "";
}

// ---- Pure functions below: no macOS calls, covered by test.js ----

// The page title from HTML source: <title> in the head, else og:title.
// When fragment is not empty, the text of the heading it points to goes first.
function titleFromHTML(html, fragment) {
  const pageTitle = headTitle(html) || ogTitle(html);
  const fragmentTitle = fragment ? headingTitle(html, fragment) : "";
  return joinTitle(fragmentTitle, pageTitle);
}

function headTitle(html) {
  // Only the head: an <svg> in the body may hold its own <title>.
  const end = html.search(/<\/head\s*>|<body[\s>]/i);
  const head = end < 0 ? html : html.slice(0, end);
  const m = /<title(?:\s[^>]*)?>([\s\S]*?)<\/title\s*>/i.exec(head);
  return m ? cleanText(m[1]) : "";
}

function ogTitle(html) {
  const re = /<meta\s[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const attrs = attributes(m[0]);
    if ((attrs.property || attrs.name || "").toLowerCase() === "og:title" && attrs.content) {
      return cleanText(attrs.content);
    }
  }
  return "";
}

// Text of the h1-h6 whose id (or name) is the fragment, or of the first
// heading inside the element with that id. Never anything else, so the
// contents of <script> and friends cannot leak in.
function headingTitle(html, fragment) {
  let id = fragment;
  try {
    id = decodeURIComponent(fragment);
  } catch (e) {}
  if (id === "") return "";
  const re = /<([a-z][a-z0-9]*)\s[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const attrs = attributes(m[0]);
    if (attrs.id !== id && attrs.name !== id) continue;
    const tag = m[1].toLowerCase();
    const rest = html.slice(re.lastIndex);
    if (/^h[1-6]$/.test(tag)) {
      const end = rest.search(new RegExp(`</${tag}\\s*>`, "i"));
      return end < 0 ? "" : cleanHeading(rest.slice(0, end));
    }
    if (/^(script|style|template|noscript|iframe|textarea)$/.test(tag)) return "";
    // <a id="x"></a><h2>...</h2> or <section id="x"><h2>...</h2>: the next heading, if close by.
    const h = /<(h[1-6])(?:\s[^>]*)?>([\s\S]*?)<\/\1\s*>/i.exec(rest.slice(0, 2000));
    return h ? cleanHeading(h[2]) : "";
  }
  return "";
}

function attributes(tag) {
  const out = {};
  const re = /([^\s=<>\/"']+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m;
  while ((m = re.exec(tag)) !== null) {
    const v = m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : m[5];
    out[m[1].toLowerCase()] = decodeEntities(v);
  }
  return out;
}

// Heading text without tags and without a trailing permalink mark ("Names¶").
function cleanHeading(s) {
  return cleanText(stripTags(s)).replace(/\s*[¶§#🔗]+$/u, "");
}

function stripTags(s) {
  return s.replace(/<[^>]*>/g, "");
}

function cleanText(s) {
  return decodeEntities(s).replace(/\s+/g, " ").trim();
}

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", laquo: "«", raquo: "»", copy: "©", reg: "®", trade: "™", middot: "·" };

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try {
        return String.fromCodePoint(code);
      } catch (err) {
        return all;
      }
    }
    const v = NAMED_ENTITIES[e.toLowerCase()];
    return v === undefined ? all : v;
  });
}
