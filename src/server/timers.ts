export class RoomTimerManager {
  private phaseTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private disconnectTurnTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private hostTransferTimers = new Map<string, ReturnType<typeof setTimeout>>();

  setPhaseTimer(code: string, delayMs: number, callback: () => void): void {
    this.clearPhaseTimer(code);
    const safeDelay = Math.max(0, delayMs);
    const handle = setTimeout(() => {
      this.phaseTimers.delete(code);
      callback();
    }, safeDelay);
    this.phaseTimers.set(code, handle);
  }

  clearPhaseTimer(code: string): void {
    const existing = this.phaseTimers.get(code);
    if (existing) {
      clearTimeout(existing);
      this.phaseTimers.delete(code);
    }
  }

  setDisconnectTurnTimer(
    code: string,
    delayMs: number,
    callback: () => void
  ): void {
    this.clearDisconnectTurnTimer(code);
    const handle = setTimeout(() => {
      this.disconnectTurnTimers.delete(code);
      callback();
    }, Math.max(0, delayMs));
    this.disconnectTurnTimers.set(code, handle);
  }

  clearDisconnectTurnTimer(code: string): void {
    const existing = this.disconnectTurnTimers.get(code);
    if (existing) {
      clearTimeout(existing);
      this.disconnectTurnTimers.delete(code);
    }
  }

  setHostTransferTimer(
    code: string,
    delayMs: number,
    callback: () => void
  ): void {
    this.clearHostTransferTimer(code);
    const handle = setTimeout(() => {
      this.hostTransferTimers.delete(code);
      callback();
    }, Math.max(0, delayMs));
    this.hostTransferTimers.set(code, handle);
  }

  clearHostTransferTimer(code: string): void {
    const existing = this.hostTransferTimers.get(code);
    if (existing) {
      clearTimeout(existing);
      this.hostTransferTimers.delete(code);
    }
  }

  clearAllForRoom(code: string): void {
    this.clearPhaseTimer(code);
    this.clearDisconnectTurnTimer(code);
    this.clearHostTransferTimer(code);
  }

  clearAll(): void {
    for (const h of this.phaseTimers.values()) clearTimeout(h);
    for (const h of this.disconnectTurnTimers.values()) clearTimeout(h);
    for (const h of this.hostTransferTimers.values()) clearTimeout(h);
    this.phaseTimers.clear();
    this.disconnectTurnTimers.clear();
    this.hostTransferTimers.clear();
  }
}
