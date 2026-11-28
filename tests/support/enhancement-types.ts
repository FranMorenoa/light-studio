export interface EnhancementSpec {
  root: HTMLElement;
  module: string;
  inputs?: Record<string, unknown>;
  params?: Record<string, unknown>;
  motion?: boolean;
}
export interface EnhancementInit {
  root: HTMLElement;
  inputs?: Record<string, unknown>;
  params?: Record<string, unknown>;
  signal: AbortSignal;
  reducedMotion: boolean;
}
export interface EnhancementApi {
  createEnhancementController(
    this: void,
    options: { errorMessage: string; reducedMotion: boolean; load: (module: string) => unknown },
  ): {
    mount: (spec: EnhancementSpec) => Promise<void>;
    unmount: (root: HTMLElement) => Promise<void>;
    dispose: () => Promise<void>;
  };
}
