import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../services/api';
import { callTransferService, transferFinished, type TransferAttempt, type TransferMode, type TransferSession } from '../services/callTransferService';
import type { TransferTarget } from '../services/callService';

/** Retains one transfer attempt across uncertain requests and hidden sheets. */
export function useCallTransfer(phoneNumber: string) {
  const [session, setSession] = useState<TransferSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsRecovery, setNeedsRecovery] = useState(false);
  const attempt = useRef<TransferAttempt | null>(null);
  const locked = useRef(false);
  const generation = useRef(0);
  const operation = useRef(0);

  // The sheet is keyed by the local call identity; a new call gets fresh state.
  useEffect(() => () => { generation.current += 1; }, []);

  const run = useCallback(async (action: () => Promise<TransferSession>, starting = false) => {
    if (locked.current) return;
    locked.current = true;
    operation.current += 1;
    const current = generation.current;
    setBusy(true); setError('');
    try {
      const next = await action();
      if (current !== generation.current) return;
      setSession(next); setNeedsRecovery(false);
    } catch (failure) {
      if (current !== generation.current) return;
      const definitive = failure instanceof ApiError && [400, 403, 404].includes(failure.status);
      if (starting && definitive) attempt.current = null;
      setNeedsRecovery(starting && !definitive && attempt.current !== null);
      setError(failure instanceof Error ? failure.message : 'Check transfer status before trying again.');
    } finally {
      if (current === generation.current) { locked.current = false; setBusy(false); }
    }
  }, []);

  const start = useCallback((target: TransferTarget, mode: TransferMode) => run(async () => {
    // A dropped response must reuse the same call, destination and request key.
    const current = generation.current;
    const prepared = attempt.current ?? await callTransferService.prepare(phoneNumber, target, mode);
    if (current !== generation.current) throw new Error('The call changed.');
    attempt.current = prepared;
    return callTransferService.start(prepared);
  }, true), [phoneNumber, run]);

  const recover = useCallback(() => run(async () => {
    if (session) return callTransferService.get(session.uid);
    if (!attempt.current) throw new Error('Choose a transfer destination.');
    return callTransferService.start(attempt.current);
  }, !session), [session, run]);

  const control = useCallback((action: 'complete' | 'cancel') => run(async () => {
    if (!session) throw new Error('No transfer is in progress.');
    return callTransferService.control(session.uid, action);
  }), [session, run]);

  useEffect(() => {
    if (!session || transferFinished(session)) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const current = generation.current;
    const poll = async () => {
      const operationAtStart = operation.current;
      if (!locked.current) {
        try {
          const next = await callTransferService.get(session.uid);
          if (!active || current !== generation.current) return;
          if (operationAtStart === operation.current) {
            setSession(next); setError('');
            if (transferFinished(next)) return;
          }
        } catch {
          if (active && current === generation.current && operationAtStart === operation.current) setError('Could not refresh transfer status. Your call has not been released. Check again.');
        }
      }
      if (active) timer = setTimeout(poll, 1500);
    };
    timer = setTimeout(poll, 1500);
    return () => { active = false; clearTimeout(timer); };
  }, [session]);

  const reset = useCallback(() => {
    if (locked.current || needsRecovery || (session && !transferFinished(session))) return;
    attempt.current = null; setSession(null); setError(''); setNeedsRecovery(false);
  }, [session, needsRecovery]);

  return { session, busy, error, needsRecovery, start, recover, control, reset };
}
