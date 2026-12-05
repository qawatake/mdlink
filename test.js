// Tests for the pure functions of mdlink.js.
// Run with: osascript -l JavaScript test.js  (or: make test)

ObjC.import("Foundation");

function run(argv) {
  const dir = argv[0] || ".";
  const src = ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(`${dir}/mdlink.js`, $.NSUTF8StringEncoding, null));
  // Evaluate inside a function so that mdlink.js's own run() stays local.
  const m = (function () {
    eval(src);
    return { titleFromHTML, markdownLink, isHTTPURL, joinTitle, fragmentOf };
  })();

  const cases = [
    {
      name: "title in head",
      got: m.titleFromHTML("<html><head><title>Hello</title></head><body></body></html>", ""),
      want: "Hello",
    },
    {
      // Hatena pages get <script id=""> from a tag manager. A URL without a
      // fragment must not pick its contents.
      name: "script with an empty id is ignored when the URL has no fragment",
      got: m.titleFromHTML('<html><head><title>Post - Blog</title><script id="">var _sent=0;function f(){}</script></head><body></body></html>', ""),
      want: "Post - Blog",
    },
    {
      name: "fragment pointing at a script is ignored",
      got: m.titleFromHTML('<html><head><title>Post</title><script id="data">{"a":1}</script></head></html>', "data"),
      want: "Post",
    },
    {
      name: "fragment pointing at a heading",
      got: m.titleFromHTML('<html><head><title>Post</title></head><body><h2 id="usage">How to <code>use</code> it</h2></body></html>', "usage"),
      want: "How to use it - Post",
    },
    {
      name: "permalink mark after a heading",
      got: m.titleFromHTML('<title>Effective Go</title><h2 id="names">Names <a href="#names">¶</a></h2>', "names"),
      want: "Names - Effective Go",
    },
    {
      name: "fragment pointing at an anchor before a heading",
      got: m.titleFromHTML('<html><head><title>Post</title></head><body><a id="sec1"></a><h3>Section 1</h3></body></html>', "sec1"),
      want: "Section 1 - Post",
    },
    {
      name: "percent-encoded fragment",
      got: m.titleFromHTML('<html><head><title>Post</title></head><body><h2 id="見出し">見出し</h2></body></html>', "%E8%A6%8B%E5%87%BA%E3%81%97"),
      want: "見出し - Post",
    },
    {
      name: "svg title in the body is not the page title",
      got: m.titleFromHTML('<html><head><meta property="og:title" content="OG"></head><body><svg><title>icon</title></svg></body></html>', ""),
      want: "OG",
    },
    {
      name: "empty title falls back to og:title",
      got: m.titleFromHTML('<html><head><title></title><meta content="From &amp; OG" property="og:title"></head></html>', ""),
      want: "From & OG",
    },
    {
      name: "entities and whitespace",
      got: m.titleFromHTML("<title>\n  A &amp; B &#x2014; C&#39;s  \n</title>", ""),
      want: "A & B — C's",
    },
    { name: "no title", got: m.titleFromHTML("<html><body>hi</body></html>", ""), want: "" },
    { name: "markdown link", got: m.markdownLink("Go", "https://go.dev/"), want: "[Go](https://go.dev/)" },
    {
      name: "markdown link escapes brackets and parens",
      got: m.markdownLink("[B!] a\\b", "https://en.wikipedia.org/wiki/Go_(game)"),
      want: "[\\[B!\\] a\\\\b](https://en.wikipedia.org/wiki/Go_%28game%29)",
    },
    { name: "http url", got: m.isHTTPURL("https://example.com/a?b#c"), want: true },
    { name: "not a url", got: m.isHTTPURL("hello https://example.com"), want: false },
    { name: "file url", got: m.isHTTPURL("file:///etc/hosts"), want: false },
    { name: "join without fragment title", got: m.joinTitle("", "Page"), want: "Page" },
    { name: "fragment of url", got: m.fragmentOf("https://a/b#c"), want: "c" },
  ];

  const failed = cases.filter((c) => c.got !== c.want);
  const lines = failed.map((c) => `FAIL ${c.name}\n  got:  ${JSON.stringify(c.got)}\n  want: ${JSON.stringify(c.want)}`);
  lines.push(`${cases.length - failed.length}/${cases.length} passed`);
  if (failed.length > 0) throw new Error(lines.join("\n"));
  return lines.join("\n");
}
