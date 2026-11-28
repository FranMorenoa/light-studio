import type { ApiResult, BuildPayload } from './types.js';
import type { BuildEvent } from './build-events.js';

export class LatestBuildQueue {
  private active: {
    taskId: string | null;
    generation: number;
    done: boolean;
    events: BuildEvent[];
  } | null = null;
  private generation = 0;
  private pending = false;
  private disposed = false;
  private scheduled = false;
  private seenBuilds = new Set<string>();

  constructor(
    private readonly callbacks: {
      readonly start: () => Promise<ApiResult<BuildPayload>>;
      readonly ready: (buildId: string) => void;
      readonly running: () => void;
      readonly failed: (errorKind: string) => void;
    },
  ) {}

  request(): void {
    if (this.disposed) return;
    this.generation += 1;
    if (this.scheduled) return;
    if (this.active !== null) {
      this.pending = true;
      return;
    }
    this.start();
  }

  event(event: BuildEvent): void {
    if (this.disposed || this.active === null) return;
    if (this.active.taskId === null) {
      this.active.events.push(event);
      return;
    }
    if (event.type === 'task.done' && event.taskId === this.active.taskId) {
      if (!event.ok) this.finish(event.errorKind ?? 'internal');
      else this.active.done = true;
    }
    if (event.type !== 'preview.ready' || this.seenBuilds.has(event.buildId)) return;
    if (!this.active?.done) return;
    this.seenBuilds.add(event.buildId);
    const latest = this.active.generation === this.generation && !this.pending;
    this.active = null;
    if (latest) this.callbacks.ready(event.buildId);
    if (this.pending) {
      this.schedule();
    }
  }

  private start(): void {
    if (this.disposed) return;
    const active = {
      taskId: null as string | null,
      generation: this.generation,
      done: false,
      events: [] as BuildEvent[],
    };
    this.active = active;
    this.callbacks.running();
    void this.callbacks
      .start()
      .then((result) => {
        if (this.disposed || this.active !== active) return;
        if (!result.ok) {
          this.finish(result.errorKind);
          return;
        }
        active.taskId = result.value.taskId;
        const events = active.events.splice(0);
        for (const event of events) this.event(event);
      })
      .catch(() => {
        if (this.active === active) this.finish('env');
      });
  }

  private schedule(): void {
    this.pending = false;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (!this.disposed && this.active === null) this.start();
    });
  }

  private finish(errorKind: string): void {
    this.active = null;
    if (this.disposed) return;
    if (this.pending) {
      this.schedule();
    } else this.callbacks.failed(errorKind);
  }

  dispose(): void {
    this.disposed = true;
    this.active = null;
    this.pending = false;
  }
}
