'use strict';
(() => {
  // Store the viewport in which a widget was last placed by the player.
  // Never replace this reference with an intermediate size during maximize.
  function remember(rect, viewport) {
    const { x, y, width, height } = rect;
    return { x, y, width, height, viewWidth: viewport.innerWidth, viewHeight: viewport.innerHeight };
  }

  function fit(rect, viewport, contentHeight = 0) {
    const vw = Math.max(320, viewport.innerWidth);
    const vh = Math.max(240, viewport.innerHeight);
    const width = Math.max(104, Math.min(rect.width, vw - 8));
    const height = Math.max(44, Math.min(rect.height, vh - 8));
    function position(start, extent, reference, available) {
      const end = reference - start - extent;
      const offset = end < start ? available - extent - end : start;
      return Math.max(4, Math.min(offset, available - extent - 4));
    }
    // Keep the saved anchor and enlarge only the displayed panel.
    const displayHeight = Math.min(Math.max(height, contentHeight), vh - 8);
    return {
      x: position(rect.x, width, rect.viewWidth || vw, vw),
      y: Math.min(position(rect.y, height, rect.viewHeight || vh, vh), vh - displayHeight - 4),
      width, height: displayHeight,
    };
  }

  const layout = { remember, fit };
  if (typeof module !== 'undefined' && module.exports) module.exports = layout;
  else window.ScudAP.hudLayout = layout;
})();
