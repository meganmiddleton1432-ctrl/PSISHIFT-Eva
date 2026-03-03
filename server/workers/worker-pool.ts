import { Worker } from 'worker_threads';
import path from 'path';
import { fileURLToPath } from 'url';
import { pathToFileURL } from 'url';

interface PendingRequest {
  resolve: (result: any) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

export class QuantumWorkerPool {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingRequest>();
  private ready = false;
  private messageId = 0;
  private restartCount = 0;
  private maxRestarts = 5;

  constructor(private workerPath: string, private timeoutMs: number = 10000) {}

  async init(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.worker = new Worker(this.workerPath);

        this.worker.on('message', (msg: any) => {
          if (msg.type === 'ready') {
            this.ready = true;
            console.log('[WorkerPool] Quantum worker ready');
            resolve();
            return;
          }

          const pending = this.pending.get(msg.id);
          if (pending) {
            clearTimeout(pending.timeout);
            this.pending.delete(msg.id);
            if (msg.error) {
              pending.reject(new Error(msg.error));
            } else {
              pending.resolve(msg.result);
            }
          }
        });

        this.worker.on('error', (err) => {
          console.error('[WorkerPool] Worker error:', err.message);
          this.handleWorkerCrash();
        });

        this.worker.on('exit', (code) => {
          if (code !== 0) {
            console.error(`[WorkerPool] Worker exited with code ${code}`);
            this.handleWorkerCrash();
          }
        });
      } catch (err: any) {
        console.error('[WorkerPool] Failed to create worker:', err.message);
        reject(err);
      }
    });
  }

  private handleWorkerCrash(): void {
    this.ready = false;
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Worker crashed'));
    }
    this.pending.clear();

    if (this.restartCount < this.maxRestarts) {
      this.restartCount++;
      console.log(`[WorkerPool] Restarting worker (attempt ${this.restartCount}/${this.maxRestarts})`);
      setTimeout(() => this.init().catch(() => {}), 1000);
    }
  }

  async execute(type: string, payload: any): Promise<any> {
    if (!this.ready || !this.worker) {
      return this.executeFallback(type, payload);
    }

    const id = `msg_${++this.messageId}`;

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        resolve(this.executeFallback(type, payload));
      }, this.timeoutMs);

      this.pending.set(id, { resolve, reject, timeout });
      this.worker!.postMessage({ id, type, payload });
    });
  }

  private executeFallback(type: string, payload: any): any {
    return null;
  }

  async destroy(): Promise<void> {
    if (this.worker) {
      await this.worker.terminate();
      this.worker = null;
      this.ready = false;
    }
  }

  isReady(): boolean {
    return this.ready;
  }
}

let poolInstance: QuantumWorkerPool | null = null;

export function getQuantumWorkerPool(): QuantumWorkerPool | null {
  return poolInstance;
}

export async function initQuantumWorkerPool(): Promise<QuantumWorkerPool | null> {
  try {
    const workerPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      'quantum-worker.cjs'
    );
    poolInstance = new QuantumWorkerPool(workerPath);
    await poolInstance.init();
    return poolInstance;
  } catch (err: any) {
    console.warn('[WorkerPool] Failed to initialize quantum worker pool:', err.message);
    console.warn('[WorkerPool] Falling back to main-thread computation');
    return null;
  }
}
