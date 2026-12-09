/**
 * 只读锁状态探测与纯大白话失败解释（U3 共享）。
 *
 * - 只通过 StudioClientContext / 可选 client 读取 `.lock` 状态，不要求在 StudioApp 之外抛错，
 *   确保 SSR 纯视图单测（`renderToStaticMarkup`）无需包 Provider 也能稳定渲染。
 * - 错误文案完全使用普通摄影师能听懂的表述，不暴露技术名词、校验字段路径或文件内部结构。
 */
import { useCallback, useContext, useEffect, useState } from 'react';

import { uiLanguage } from '../../app/messages.js';
import type { StudioClient } from '../../data/client.js';
import { StudioClientContext } from '../../data/context.js';
import type { ApiFailure, LockSnapshotView } from '../../data/types.js';

export interface ReadOnlyLockState {
  readonly locked: boolean;
  readonly lock: LockSnapshotView | null;
  readonly refreshLock: () => Promise<LockSnapshotView | null>;
}

/** 探测项目是否被其它进程锁定（`.lock` 存在即只读，写操作一律禁止）。 */
export function useReadOnlyLock(
  clientOverride?: StudioClient | null,
  externalReadOnly = false,
): ReadOnlyLockState {
  const contextClient = useContext(StudioClientContext);
  const client = clientOverride === undefined ? contextClient : clientOverride;
  const [lock, setLock] = useState<LockSnapshotView | null>(null);

  const refreshLock = useCallback(async (): Promise<LockSnapshotView | null> => {
    if (client === null) {
      return null;
    }
    const result = await client.state();
    if (!result.ok) {
      return null;
    }
    const nextLock = result.value.lock ?? null;
    setLock(nextLock);
    return nextLock;
  }, [client]);

  useEffect(() => {
    if (client === null) {
      return;
    }
    let cancelled = false;
    void client.state().then((result) => {
      if (cancelled || !result.ok) {
        return;
      }
      setLock(result.value.lock ?? null);
    });
    const onStateChanged = (): void => {
      void client.state().then((result) => {
        if (cancelled || !result.ok) {
          return;
        }
        setLock(result.value.lock ?? null);
      });
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('psb:state-changed', onStateChanged);
    }
    return () => {
      cancelled = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('psb:state-changed', onStateChanged);
      }
    };
  }, [client]);

  const effectiveLock = client === null ? null : lock;
  return {
    locked: externalReadOnly || effectiveLock !== null,
    lock: effectiveLock,
    refreshLock,
  };
}

/** 把服务端失败信封转成普通摄影师能理解的中文/英文说明（禁用开发术语）。 */
export function explainStudioFailure(failure: ApiFailure): string {
  const isEn = uiLanguage() === 'en';
  switch (failure.errorKind) {
    case 'locked':
    case 'readonly':
      return isEn
        ? 'Another process is currently using this site folder. Editing is temporarily paused.'
        : '当前有另一处正在读写这个站点文件夹，已暂时转为只读保护模式，稍后再试。';
    case 'version':
      return isEn
        ? 'This site was created by a newer version of the app. Please update before saving.'
        : '这个站点文件夹由更新版本的工具创建，当前版本仅支持查看，暂不能写入修改。';
    case 'precondition': {
      const reason = failure.precondition?.reason;
      if (reason === 'referenced') {
        return isEn
          ? 'This work is still placed on a site page. Remove it from the page first.'
          : '这件作品仍放在网站页面里展示，请先去「页面」里把它从对应板块移出后再操作。';
      }
      if (reason === 'has-children') {
        return isEn
          ? 'This collection still contains sub-collections. Move or remove sub-collections first.'
          : '这个合集下面还有子合集，请先把子合集移走或删除后再删它。';
      }
      if (reason === 'parent-cycle' || reason === 'invalid-parent') {
        return isEn
          ? 'Cannot move a collection inside itself or its own sub-collection.'
          : '不能把合集放进自己或自己的下级合集里。';
      }
      if (reason === 'not-found') {
        return isEn
          ? 'The target photo or item could not be found. Try refreshing the page.'
          : '找不到对应的照片或条目，可能已被移走或删除，请刷新后重试。';
      }
      if (reason === 'cover-not-in-members') {
        return isEn
          ? 'The chosen cover photo must be one of the photos in this series.'
          : '选中的封面照片必须是这组照片里的成员之一。';
      }
      if (reason === 'invalid-state') {
        return isEn
          ? 'This site folder needs to be upgraded or reopened before saving.'
          : '当前站点暂不支持直接保存这项改动，请检查站点状态或刷新后再试。';
      }
      return isEn
        ? 'Could not complete this action right now. Please check the current state and try again.'
        : '暂时无法完成这项操作，请核对当前内容状态后再试。';
    }
    case 'usage':
      return isEn
        ? 'Some input is missing or exceeds the allowed format. Please check and try again.'
        : '填写的内容不完整或超出了限制范围，请检查后再试。';
    case 'schema':
      return isEn
        ? 'The content format is incomplete or invalid. Check the title and fields before saving.'
        : '填写的内容格式不符合要求（例如标题过长或必填项为空），请修改后再保存。';
    case 'diagnostics':
      return isEn
        ? 'Site check reported an issue that needs attention before saving.'
        : '内容核对发现需要处理的问题，请查看右侧提示。';
    case 'env':
      return isEn
        ? 'Could not read or write files on disk. Make sure the folder is accessible.'
        : '读写站点文件夹时受阻，请确认目录权限正常且未被其它软件占用。';
    default:
      return isEn ? 'Operation failed. Please try again.' : '操作未能完成，请稍后重试。';
  }
}
