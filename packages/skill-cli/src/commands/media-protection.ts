import { existsSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { Asset, Project, ProjectV2, Work } from '@psb/core-schema';
import {
  createWorkerPool,
  hasActiveProtection,
  planVariants,
  readImageMeta,
  renderVariants,
  sha256File,
  type MediaWorkerPool,
  type VariantProtectionConfig,
} from '@psb/media';
import { publicDirPath } from '@psb/project-io';

export interface ReapplyProtectionSummary {
  readonly total: number;
  readonly rebuilt: number;
  readonly cached: number;
  readonly failed: number;
}

async function resolveSafeLogoPath(
  root: string,
  assets: readonly Asset[],
  logoAssetId: string | null | undefined,
  logoPath: string | null | undefined,
): Promise<{ readonly absPath: string | null; readonly sha256: string | null }> {
  if (typeof logoAssetId === 'string' && logoAssetId.length > 0) {
    const matched = assets.find((entry) => entry.id === logoAssetId);
    if (matched !== undefined) {
      const candidate = join(root, matched.originalPath);
      if (existsSync(candidate)) {
        return { absPath: candidate, sha256: matched.sha256 };
      }
    }
  }
  if (typeof logoPath === 'string' && logoPath.trim().length > 0 && !isAbsolute(logoPath)) {
    const candidate = resolve(root, logoPath.trim());
    if (existsSync(candidate)) {
      try {
        const realRoot = await realpath(root);
        const realTarget = await realpath(candidate);
        const rel = relative(realRoot, realTarget);
        if (!rel.startsWith('..') && !isAbsolute(rel)) {
          return { absPath: realTarget, sha256: await sha256File(realTarget) };
        }
      } catch {
        return { absPath: null, sha256: null };
      }
    }
  }
  return { absPath: null, sha256: null };
}

function resolveWorkTitleForAsset(asset: Asset, works: readonly Work[]): string {
  const single = works.find(
    (work) => work.kind === 'single' && !work.withdrawn && work.assetId === asset.id,
  );
  if (single !== undefined && single.title.trim().length > 0) {
    return single.title.trim();
  }
  const series = works.find(
    (work) => work.kind === 'series' && !work.withdrawn && work.members.includes(asset.id),
  );
  if (series !== undefined && series.title.trim().length > 0) {
    return series.title.trim();
  }
  return asset.title;
}

/**
 * 为单张素材解析站点级无损保护配置（水印 + 非 GPS EXIF 底框）。
 *
 * 严格遵循 M08-R05：绝不读取或透传 GPS 经纬度。
 */
export async function resolveProjectAssetProtection(
  root: string,
  project: Project | ProjectV2,
  asset: Pick<Asset, 'id' | 'title' | 'exif'>,
  allAssets: readonly Asset[],
  works: readonly Work[],
): Promise<VariantProtectionConfig | undefined> {
  const mp = project.settings.mediaProtection;
  if (mp === undefined) {
    return undefined;
  }

  let watermark: VariantProtectionConfig['watermark'];
  if (mp.watermark?.enabled === true) {
    const logo =
      mp.watermark.mode === 'logo'
        ? await resolveSafeLogoPath(
            root,
            allAssets,
            mp.watermark.logoAssetId,
            mp.watermark.logoPath,
          )
        : { absPath: null, sha256: null };
    watermark = {
      enabled: true,
      mode: mp.watermark.mode,
      text: mp.watermark.text,
      position: mp.watermark.position,
      opacity: mp.watermark.opacity,
      scale: mp.watermark.scale,
      margin: mp.watermark.margin,
      logoAbsPath: logo.absPath,
      logoSha256: logo.sha256,
    };
  }

  let exifFrame: VariantProtectionConfig['exifFrame'];
  if (mp.exifFrame?.enabled === true) {
    exifFrame = {
      enabled: true,
      theme: mp.exifFrame.theme,
      borderRatio: mp.exifFrame.borderRatio,
      ...(mp.exifFrame.fields === undefined ? {} : { fields: mp.exifFrame.fields }),
      meta: {
        title: resolveWorkTitleForAsset(asset as Asset, works),
        author: project.site.author,
        camera: asset.exif?.camera ?? null,
        lens: asset.exif?.lens ?? null,
        focalLength: asset.exif?.focalLength ?? null,
        aperture: asset.exif?.aperture ?? null,
        shutter: asset.exif?.shutter ?? null,
        iso: asset.exif?.iso ?? null,
        capturedAt: asset.exif?.capturedAt ?? null,
      },
    };
  }

  const combined: VariantProtectionConfig = {
    ...(watermark === undefined ? {} : { watermark }),
    ...(exifFrame === undefined ? {} : { exifFrame }),
  };
  return hasActiveProtection(combined) ? combined : undefined;
}

/**
 * 保证 `assets/public/<sha>/` 与当前 `project.settings.mediaProtection` 完全同步。
 *
 * - 未开启保护且无遗留 `.psb-digest` 侧车时零 I/O 直接放行（不影响既有无保护夹具测试）；
 * - 开启保护或曾经开启过（存在 `.psb-digest`）时按 `paramsDigest` 检测失效并原子重建；
 * - 100% 只读 `assets/originals/`，绝不修改任何原片字节。
 */
export async function ensureProjectProtectedVariants(
  root: string,
  project: Project | ProjectV2,
  assets: readonly Asset[],
  works: readonly Work[],
  options?: { readonly force?: boolean; readonly pool?: MediaWorkerPool },
): Promise<ReapplyProtectionSummary> {
  const imageAssets = assets.filter((asset) => asset.mime.startsWith('image/'));
  let total = 0;
  let rebuilt = 0;
  let cached = 0;
  let failed = 0;

  const mp = project.settings.mediaProtection;
  const globalProtectionEnabled =
    mp?.watermark?.enabled === true || mp?.exifFrame?.enabled === true;
  const pool = options?.pool ?? createWorkerPool();

  for (const asset of imageAssets) {
    const outDir = join(publicDirPath(root), asset.sha256);
    const hasSidecar = existsSync(join(outDir, '.psb-digest'));
    if (!globalProtectionEnabled && !hasSidecar && options?.force !== true) {
      continue;
    }
    const absOriginal = join(root, asset.originalPath);
    if (!existsSync(absOriginal)) {
      continue;
    }
    total += 1;
    try {
      const protection = await resolveProjectAssetProtection(root, project, asset, assets, works);
      const meta = await readImageMeta(absOriginal);
      const rendered = await renderVariants(
        {
          absPath: absOriginal,
          sha256: asset.sha256,
          outDir,
          naming: 'public',
          ...(protection === undefined ? {} : { protection }),
        },
        planVariants(meta),
        pool,
      );
      if (rendered.cached) {
        cached += 1;
      } else {
        rebuilt += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return { total, rebuilt, cached, failed };
}
