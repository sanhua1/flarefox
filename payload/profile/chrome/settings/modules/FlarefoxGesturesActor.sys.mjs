/* Flarefox mouse gestures — JSWindowActor (v0.7.30), registered by FlarefoxGestures.sys.mjs as "FlarefoxGestures".
 * Loaded in the content process of each top-level page (and in the parent process for in-process pages such as
 * about:preferences). The child scrolls the element under the gesture start point; it does not depend on keyboard
 * focus (cmd_scrollBottom / End need the page to be focused, which is not reliable right after a mouse gesture).
 *
 * Message "scroll" { action: "top" | "bottom" | "pageUp" | "pageDown", x, y } — x / y in the page's CSS pixels
 * (viewport coordinates of the top-level document).
 */

export class FlarefoxGesturesParent extends JSWindowActorParent {}

export class FlarefoxGesturesChild extends JSWindowActorChild {
  receiveMessage({ name, data }) {
    if (name === "scroll") return this.scroll(data || {});
    return undefined;
  }

  /** Element at (x, y), descending into same-process iframes. */
  elementAt(doc, x, y) {
    let el = doc.elementFromPoint(x, y);
    for (let i = 0; i < 8 && el && (el.localName === "iframe" || el.localName === "frame"); i++) {
      let inner = null;
      try {
        inner = el.contentDocument;
      } catch (_) {}
      if (!inner) break;
      const r = el.getBoundingClientRect();
      const child = inner.elementFromPoint(x - r.left - el.clientLeft, y - r.top - el.clientTop);
      if (!child) break;
      x -= r.left + el.clientLeft;
      y -= r.top + el.clientTop;
      el = child;
    }
    return el;
  }

  /** Nearest ancestor that can still scroll in direction `dir` (-1 up / 1 down), else the document's scroller. */
  scrollTarget(el, dir) {
    for (let node = el; node; ) {
      if (node.nodeType === 1) {
        const doc = node.ownerDocument;
        const win = doc.defaultView;
        const isRoot = node === doc.scrollingElement || node === doc.documentElement || node === doc.body;
        if (!isRoot && win) {
          const oy = win.getComputedStyle(node).overflowY;
          const max = node.scrollHeight - node.clientHeight;
          if (/(auto|scroll|overlay)/.test(oy) && max > 1) {
            if (dir < 0 ? node.scrollTop > 0 : node.scrollTop < max - 1) return node;
          }
        }
      }
      // walk up through shadow roots and out of same-process frames
      node = node.parentNode instanceof this.contentWindow.ShadowRoot ? node.parentNode.host : node.parentNode;
      if (node && node.nodeType === 9) node = node.defaultView?.frameElement || null;
    }
    return this.document.scrollingElement || this.document.documentElement;
  }

  scroll({ action, x, y }) {
    const doc = this.document;
    if (!doc) return;
    const dir = action === "top" || action === "pageUp" ? -1 : 1;
    const start = Number.isFinite(x) && Number.isFinite(y) ? this.elementAt(doc, x, y) : null;
    const target = this.scrollTarget(start, dir);
    if (!target) return;
    const reduce = this.contentWindow.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const behavior = reduce ? "instant" : "smooth";
    const isRoot = target === doc.scrollingElement || target === doc.documentElement;
    const height = isRoot ? this.contentWindow.innerHeight : target.clientHeight;
    if (action === "top") target.scrollTo({ top: 0, behavior });
    else if (action === "bottom") target.scrollTo({ top: target.scrollHeight, behavior });
    else target.scrollBy({ top: dir * Math.max(40, height * 0.875), behavior });
  }
}
