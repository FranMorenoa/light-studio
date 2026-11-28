/**
 * fp-new-30 镜像机制的像素级探针（只读取证）。
 *
 * 方法：对镜像背景层截图 A（原样）→ 运行时把 transform 置 none → 截图 B；
 * 在浏览器内 canvas 逐像素比较：B 与 A 原样的差异率、B 与 A 水平翻转后的差异率。
 * 判定：flipDiff ≈ 0 且 directDiff 显著 → B 恰为 A 的水平镜像 → 原版确为左右镜像渲染。
 * 不写任何产品文件；结果打印到 stdout。
 */
import { chromium } from '@playwright/test';

const URL =
  'http://127.0.0.1:4629/apps/site-runtime/review-assets/w16-s7-p7-human-review/previews/fp-new-30-derived.html';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 20_000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = [...document.images];
    await Promise.all(
      imgs.map((img) =>
        img.complete ? null : new Promise((r) => ((img.onload = r), (img.onerror = r))),
      ),
    );
  });
  await page.waitForTimeout(400);

  // 隔离：隐藏镜像背景层的全部兄弟节点（渐变压顶层、文字容器），
  // 使元素截图只含背景层自身的绘制，排除覆盖层对像素比较的污染。
  await page.evaluate(() => {
    const el = document.querySelector('[class*="scale-x-"]');
    for (const child of el.parentElement.children) {
      if (child !== el) child.style.visibility = 'hidden';
    }
  });
  await page.waitForTimeout(150);
  const bufA = await page.locator('[class*="scale-x-"]').first().screenshot();
  await page.evaluate(() => {
    const el = document.querySelector('[class*="scale-x-"]');
    el.style.transform = 'none';
  });
  await page.waitForTimeout(250);
  const bufB = await page.locator('[class*="scale-x-"]').first().screenshot();

  const result = await page.evaluate(
    async ({ a, b }) => {
      const decode = async (data) => {
        const img = new Image();
        await new Promise((r) => {
          img.onload = r;
          img.src = data;
        });
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height);
      };
      const A = await decode(a);
      const B = await decode(b);
      const flipX = (d) => {
        const out = new Uint8ClampedArray(d.data.length);
        const w = d.width;
        const h = d.height;
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const si = (y * w + x) * 4;
            const di = (y * w + (w - 1 - x)) * 4;
            out[di] = d.data[si];
            out[di + 1] = d.data[si + 1];
            out[di + 2] = d.data[si + 2];
            out[di + 3] = d.data[si + 3];
          }
        }
        return out;
      };
      const diffRate = (arr, d) => {
        let diff = 0;
        let total = 0;
        for (let i = 0; i < d.data.length; i += 4) {
          total += 1;
          if (
            Math.abs(arr[i] - d.data[i]) > 8 ||
            Math.abs(arr[i + 1] - d.data[i + 1]) > 8 ||
            Math.abs(arr[i + 2] - d.data[i + 2]) > 8
          ) {
            diff += 1;
          }
        }
        return diff / total;
      };
      return {
        size: [A.width, A.height],
        /** B 与 A 原样逐像素差异率 */
        directDiff: diffRate(A.data, B),
        /** B 与 A 水平翻转逐像素差异率 */
        flipDiff: diffRate(flipX(A), B),
      };
    },
    {
      a: `data:image/png;base64,${bufA.toString('base64')}`,
      b: `data:image/png;base64,${bufB.toString('base64')}`,
    },
  );
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
