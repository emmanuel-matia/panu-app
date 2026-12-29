/** Sujet de démonstration des vignettes : une photo d'illustration (créée pour PANU), son masque et ses repères,
 * calculés une fois avec le même suivi que celui utilisé sur les médias des membres. Les vignettes sont le vrai rendu de chaque effet. */
import photo from "@/assets/fx/demo.jpg.asset.json";
import mask from "@/assets/fx/demo-mask.png.asset.json";

import { FX_BY_ID } from "./fx-library";
import { drawFx, type FxTrack, type Pt } from "./fx-render";

const FACE = {
  eyeL: [0.4385,0.3826], eyeR: [0.5456,0.3712], c: [0.4918,0.3751], span: 0.1564, angle: -0.1436,
  mouth: [0.5046,0.4549], nose: [0.4981,0.4219], cheekL: [0.4105,0.422], cheekR: [0.5847,0.4038], top: [0.4786,0.3041], chin: [0.5145,0.5112],
  lips: [[0.4488,0.4545],[0.4543,0.4526],[0.4615,0.4502],[0.4716,0.4471],[0.4867,0.4433],[0.5025,0.4437],[0.5178,0.44],[0.5335,0.4407],[0.5444,0.4417],[0.5519,0.443],[0.5574,0.4439],[0.5526,0.4497],[0.546,0.4562],[0.5363,0.4634],[0.5233,0.4689],[0.5076,0.4717],[0.4916,0.4721],[0.4769,0.4693],[0.4649,0.4641],[0.4562,0.4594]],
  oval: [[0.4786,0.3041],[0.5112,0.3013],[0.5397,0.3023],[0.5663,0.3079],[0.5844,0.3184],[0.5962,0.3326],[0.6036,0.3482],[0.6088,0.3676],[0.611,0.3859],[0.6117,0.405],[0.6105,0.4251],[0.6062,0.4462],[0.5977,0.4629],[0.5864,0.4751],[0.572,0.4868],[0.5602,0.4952],[0.548,0.5024],[0.5333,0.5082],[0.5145,0.5112],[0.4953,0.5117],[0.4796,0.5087],[0.4655,0.504],[0.4517,0.4984],[0.4341,0.49],[0.4196,0.4807],[0.4059,0.4666],[0.3947,0.447],[0.3863,0.4279],[0.3802,0.4097],[0.3757,0.3917],[0.3739,0.3723],[0.3758,0.3557],[0.3826,0.3396],[0.3963,0.3258],[0.4193,0.315],[0.4461,0.3083]],
} as const;
const BODY = { box: [0.14, 0.1812, 0.7333, 0.8187], head: [0.4844, 0.1812, 0.3617], shoulder: [0.5058, 0.5625, 0.455] } as const;

let pending: Promise<{ photo: HTMLImageElement; mask: HTMLImageElement }> | null = null;
function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image de démonstration indisponible."));
    img.src = src;
  });
}
export function loadFxDemo() {
  pending ??= Promise.all([load(photo.url), load(mask.url)]).then(([p, m]) => ({ photo: p, mask: m }));
  pending.catch(() => { pending = null; });
  return pending;
}

let cut: HTMLCanvasElement | null = null;
/** Dessine la vignette réelle de l'effet `id` au temps `t` (photo de démonstration + rendu de l'effet). */
export function paintFxThumb(target: HTMLCanvasElement, demo: { photo: HTMLImageElement; mask: HTMLImageElement }, id: string, t: number): boolean {
  const def = FX_BY_ID.get(id);
  const ctx = target.getContext("2d");
  if (!def || !ctx) return false;
  const W = target.width, H = target.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(demo.photo, 0, 0, W, H);
  let track: FxTrack | null = null;
  if (def.needs === "corps") {
    cut ??= document.createElement("canvas");
    if (cut.width !== W || cut.height !== H) { cut.width = W; cut.height = H; }
    const g = cut.getContext("2d")!;
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, W, H);
    g.drawImage(demo.photo, 0, 0, W, H);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(demo.mask, 0, 0, W, H);
    const [bx, by, bw, bh] = BODY.box, [hx, hy, hw] = BODY.head, [sx, sy, sw] = BODY.shoulder;
    track = { body: { person: cut, mask: demo.mask, box: { x: bx * W, y: by * H, w: bw * W, h: bh * H }, head: { x: hx * W, y: hy * H, w: hw * W }, shoulder: { x: sx * W, y: sy * H, w: sw * W } } };
  } else if (def.needs === "visage") {
    const P = (p: readonly [number, number]): Pt => ({ x: p[0] * W, y: p[1] * H });
    const c = P(FACE.c);
    track = { face: {
      eyeL: P(FACE.eyeL), eyeR: P(FACE.eyeR), cx: c.x, cy: c.y, span: FACE.span * W, angle: FACE.angle, lips: FACE.lips.map(P), oval: FACE.oval.map(P),
      mouth: P(FACE.mouth), mouthOpen: 1, nose: P(FACE.nose), cheekL: P(FACE.cheekL), cheekR: P(FACE.cheekR), top: P(FACE.top), chin: P(FACE.chin),
    } };
  }
  return drawFx(ctx, id, t, W, H, 1, track, def.needs);
}
