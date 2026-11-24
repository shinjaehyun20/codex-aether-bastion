interface TimerQueryExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

interface TimedSubmission {
  query: WebGLQuery;
  frame: number;
}

interface TimerSample {
  frame: number;
  milliseconds: number;
}

export class GpuFrameTimer {
  private extension: TimerQueryExtension | null = null;
  private readonly pending: TimedSubmission[] = [];
  private latest: TimerSample | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.reconnect();
  }

  get supported() { return this.extension !== null; }
  get sample() { return this.latest; }

  begin(frame: number) {
    const extension = this.extension;
    if (!extension || this.gl.isContextLost()) return null;
    this.poll(extension);
    // Bound both query overhead and the number of outstanding GPU commands.
    if (frame % 8 !== 0 || this.pending.length >= 4) return null;
    const query = this.gl.createQuery();
    if (!query) return null;
    this.gl.beginQuery(extension.TIME_ELAPSED_EXT, query);
    return { query, frame };
  }

  end(submission: TimedSubmission | null) {
    if (!submission || !this.extension || this.gl.isContextLost()) return;
    this.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
    this.pending.push(submission);
  }

  reconnect() {
    this.clear();
    this.extension = this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerQueryExtension | null;
  }

  contextLost() {
    // The old query objects belong to the lost resources and cannot be reused on restore.
    this.pending.length = 0;
    this.latest = null;
    this.extension = null;
  }

  clear() {
    if (!this.gl.isContextLost()) for (const { query } of this.pending) this.gl.deleteQuery(query);
    this.pending.length = 0;
    this.latest = null;
  }

  private poll(extension: TimerQueryExtension) {
    const first = this.pending[0];
    if (!first || !this.gl.getQueryParameter(first.query, this.gl.QUERY_RESULT_AVAILABLE)) return;
    if (this.gl.getParameter(extension.GPU_DISJOINT_EXT)) {
      this.clear();
      return;
    }
    while (this.pending.length > 0) {
      const { query, frame } = this.pending[0];
      if (!this.gl.getQueryParameter(query, this.gl.QUERY_RESULT_AVAILABLE)) break;
      // QUERY_RESULT is only read once the driver has signalled it is available.
      const nanoseconds: unknown = this.gl.getQueryParameter(query, this.gl.QUERY_RESULT);
      if (typeof nanoseconds === 'number' && Number.isFinite(nanoseconds) && nanoseconds >= 0) {
        this.latest = { frame, milliseconds: nanoseconds / 1_000_000 };
      }
      this.gl.deleteQuery(query);
      this.pending.shift();
    }
  }
}
