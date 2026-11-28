// For a panel of stacked lines whose number changes (a route with or without a stop, lanes, a warning): when they do not all fit, the
// text is made smaller until they do. The sizes in the style sheet are multiplied by --fit, which is 1 whenever there is room.

/** The next --fit to try when the lines need `need` pixels and have `room`: smaller in proportion, a little extra, never below `least`. */
export function shrink(fit, need, room, least = 0.4) {
  if (!(room > 0) || !(need > room)) return fit;
  return Math.max(least, Math.round(fit * (room / need) * 0.98 * 1000) / 1000);
}

/** Returns a function to call after the panel's contents may have changed. It also refits when the panel changes size. */
export function keepFitting(root) {
  let seen = null;
  const lines = () => [...root.children].filter((c) => !c.hidden && c.offsetHeight > 0);
  const fit = () => {
    let k = 1;
    root.style.setProperty("--fit", "1");
    for (let tries = 0; tries < 6; tries++) {
      const shown = lines();
      if (!shown.length) return;
      const style = getComputedStyle(root);
      const room = root.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const last = shown[shown.length - 1];
      const next = shrink(k, last.offsetTop + last.offsetHeight - shown[0].offsetTop, room);
      if (next === k) return;
      k = next;
      root.style.setProperty("--fit", String(k));
    }
  };
  if (typeof ResizeObserver === "function") new ResizeObserver(fit).observe(root);
  return () => {
    const now = `${root.clientHeight}|${root.textContent}|${[...root.children].map((c) => (c.hidden ? 0 : 1)).join("")}`;
    if (now !== seen && root.clientHeight > 0) {
      seen = now;
      fit();
    }
  };
}
