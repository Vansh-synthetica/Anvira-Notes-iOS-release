// Mac-style look only (src/mac-look.css, src/utils/g2Corners.ts): G2 corners, the "continuous" corners Apple uses.
// A plain CSS corner is a quarter circle glued to a straight side: the bend jumps from none to full at one point, which
// the eye reads as a hard edge. Here each corner is a shorter circular arc with a cubic curve easing into each side, so
// the curvature grows smoothly from zero (G2 continuity, a "squircle"). Corner maths after figma-squircle (MIT);
// smoothing 0.6 is close to iOS.
//
// 'g2'      paints an element's own background colour and border in that shape (used as its border-image, so its
//           shadows, focus rings and children stay as they are; its plain background is hidden by the stylesheet).
// 'g2-mask' is the same shape as a mask, for pictures and video, which have no background to repaint.

function corner(R, smooth, budget) {
  if (R <= 0) return null
  let p = (1 + smooth) * R
  if (p > budget) { p = budget; smooth = Math.max(0, Math.min(p / R - 1, smooth)) }
  if (R > budget) { R = budget; smooth = 0; p = R }
  const rad = (d) => (d * Math.PI) / 180
  const arcMeasure = 90 * (1 - smooth)
  const arcLen = Math.sin(rad(arcMeasure / 2)) * R * Math.SQRT2
  const alpha = (90 - arcMeasure) / 2
  const p3p4 = R * Math.tan(rad(alpha / 2))
  const beta = 45 * smooth
  const c = p3p4 * Math.cos(rad(beta))
  const d = c * Math.tan(rad(beta))
  const b = (p - arcLen - c - d) / 3
  return { R, p, a: 2 * b, b, c, d, arcLen }
}

/** The outline as SVG path data, `inset` pixels inside the box (a border is stroked along its middle). */
function outline(w, h, radii, smooth, inset) {
  const o = inset, W = w - 2 * inset, H = h - 2 * inset
  if (W <= 0 || H <= 0) return ''
  const budget = Math.min(W, H) / 2
  const [tl, tr, br, bl] = radii.map((r) => corner(Math.max(0, r - inset), smooth, budget))
  let s = `M ${o + W - (tr ? tr.p : 0)} ${o}`
  if (tr) s += ` c ${tr.a} 0 ${tr.a + tr.b} 0 ${tr.a + tr.b + tr.c} ${tr.d} a ${tr.R} ${tr.R} 0 0 1 ${tr.arcLen} ${tr.arcLen} c ${tr.d} ${tr.c} ${tr.d} ${tr.b + tr.c} ${tr.d} ${tr.a + tr.b + tr.c}`
  s += ` L ${o + W} ${o + H - (br ? br.p : 0)}`
  if (br) s += ` c 0 ${br.a} 0 ${br.a + br.b} ${-br.d} ${br.a + br.b + br.c} a ${br.R} ${br.R} 0 0 1 ${-br.arcLen} ${br.arcLen} c ${-br.c} ${br.d} ${-(br.b + br.c)} ${br.d} ${-(br.a + br.b + br.c)} ${br.d}`
  s += ` L ${o + (bl ? bl.p : 0)} ${o + H}`
  if (bl) s += ` c ${-bl.a} 0 ${-(bl.a + bl.b)} 0 ${-(bl.a + bl.b + bl.c)} ${-bl.d} a ${bl.R} ${bl.R} 0 0 1 ${-bl.arcLen} ${-bl.arcLen} c ${-bl.d} ${-bl.c} ${-bl.d} ${-(bl.b + bl.c)} ${-bl.d} ${-(bl.a + bl.b + bl.c)}`
  s += ` L ${o} ${o + (tl ? tl.p : 0)}`
  if (tl) s += ` c 0 ${-tl.a} 0 ${-(tl.a + tl.b)} ${tl.d} ${-(tl.a + tl.b + tl.c)} a ${tl.R} ${tl.R} 0 0 1 ${tl.arcLen} ${-tl.arcLen} c ${tl.c} ${-tl.d} ${tl.b + tl.c} ${-tl.d} ${tl.a + tl.b + tl.c} ${-tl.d}`
  return s + ' Z'
}

// a corner radius as CSS gives it: "12px", "12px 8px" (elliptical: the first is used) or a percentage of the width
const px = (v, w) => { const s = String(v || '0').trim().split(/\s+/)[0]; const n = parseFloat(s) || 0; return s.endsWith('%') ? (n / 100) * w : n }
const RADII = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius']
const radiiOf = (props, w) => RADII.map((k) => px(props.get(k).toString(), w))
const smoothOf = (props) => num(props, '--g2-smooth', 0.6)

// a 0–1 number from a custom property (unset: `fallback`)
const num = (props, name, fallback) => { const v = parseFloat(String(props.get(name))); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback }

// --g2-alpha  makes the fill see-through (glass: the element's backdrop-filter shows through it)
// --g2-sheen  a soft white light across the top, fading out by mid-height, so glass reads as glass on a plain page too
registerPaint('g2', class {
  static get inputProperties() { return ['background-color', 'border-top-color', 'border-top-width', ...RADII, '--g2-smooth', '--g2-alpha', '--g2-sheen'] }
  paint(ctx, size, props) {
    const { width: w, height: h } = size
    const radii = radiiOf(props, w)
    const smooth = smoothOf(props)
    const fill = props.get('background-color').toString()
    const shape = new Path2D(outline(w, h, radii, smooth, 0))
    if (fill && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(fill)) {
      ctx.globalAlpha = num(props, '--g2-alpha', 1)
      ctx.fillStyle = fill
      ctx.fill(shape)
      ctx.globalAlpha = 1
    }
    const sheen = num(props, '--g2-sheen', 0)
    if (sheen > 0) {
      const g = ctx.createLinearGradient(0, 0, 0, Math.min(h, 160) * 0.6)
      g.addColorStop(0, `rgba(255, 255, 255, ${sheen})`)
      g.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = g
      ctx.fill(shape)
    }
    const bw = parseFloat(props.get('border-top-width').toString()) || 0
    if (bw > 0) {
      ctx.lineWidth = bw
      ctx.strokeStyle = props.get('border-top-color').toString()
      ctx.stroke(new Path2D(outline(w, h, radii, smooth, bw / 2)))
    }
  }
})

registerPaint('g2-mask', class {
  static get inputProperties() { return [...RADII, '--g2-smooth'] }
  paint(ctx, size, props) {
    ctx.fillStyle = '#000'
    ctx.fill(new Path2D(outline(size.width, size.height, radiiOf(props, size.width), smoothOf(props), 0)))
  }
})
