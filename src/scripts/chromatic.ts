/**
 * Chromatic aberration for 2D canvases. A renderer draws its frame into `scene` instead of the
 * visible canvas, then `composite` lays a red and a blue fringe copy, shifted in opposite
 * directions, under the sharp image. Shared by the wordmark and the ASCII system.
 *
 * fringe: how the fringes combine with what is below them. 'screen' glows on dark backgrounds,
 * 'source-over' reads as print misregistration on light ones.
 */
export function chromatic(fringe: GlobalCompositeOperation = 'source-over', alpha = 0.6) {
  const scene = document.createElement('canvas');
  const sctx = scene.getContext('2d')!;
  const tint = document.createElement('canvas');
  const tctx = tint.getContext('2d')!;
  const RED = 'rgb(255, 46, 84)', BLUE = 'rgb(40, 168, 255)';

  function fit(w: number, h: number) {
    if (scene.width !== w || scene.height !== h) { scene.width = tint.width = w; scene.height = tint.height = h; }
  }

  return {
    /** Context to draw the frame into; same pixel size as the target canvas, cleared */
    begin(target: HTMLCanvasElement) {
      fit(target.width, target.height);
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, scene.width, scene.height);
      return sctx;
    },
    /** Draws the frame onto the target with fringes offset by (dx, dy) device pixels */
    composite(target: CanvasRenderingContext2D, dx: number, dy: number) {
      const W = scene.width, H = scene.height;
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.clearRect(0, 0, W, H);
      if (Math.abs(dx) + Math.abs(dy) > 0.25) {
        for (const [colour, sign] of [[RED, -1], [BLUE, 1]] as const) {
          tctx.globalCompositeOperation = 'copy';
          tctx.drawImage(scene, 0, 0);
          tctx.globalCompositeOperation = 'source-in';
          tctx.fillStyle = colour;
          tctx.fillRect(0, 0, W, H);
          target.globalCompositeOperation = fringe;
          target.globalAlpha = alpha;
          target.drawImage(tint, sign * dx, sign * dy);
        }
        target.globalCompositeOperation = 'source-over';
        target.globalAlpha = 1;
      }
      target.drawImage(scene, 0, 0);
    }
  };
}
