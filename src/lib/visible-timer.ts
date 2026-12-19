/** Chronomètre qui n'avance que lorsque la page est visible. */
export function createVisibleTimer(visible: boolean, now: () => number = Date.now) {
  let total = 0;
  let since: number | null = visible ? now() : null;
  return {
    setVisible(v: boolean) {
      if (since !== null) total += now() - since;
      since = v ? now() : null;
    },
    seconds: () => Math.floor((total + (since !== null ? now() - since : 0)) / 1000),
  };
}
