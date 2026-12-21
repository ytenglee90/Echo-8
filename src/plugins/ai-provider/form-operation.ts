interface FormFeedback {
  setError(message: string): void;
  setMessage(message: string): void;
  setBusy(busy: boolean): void;
}

/** Each form supplies its own feedback state and refresh target. */
export function createProviderFormOperation(feedback: FormFeedback, refresh: (preferredId?: string) => Promise<void>) {
  return async (operation: () => Promise<unknown>, success: string, preferredId?: string): Promise<void> => {
    feedback.setError('');
    feedback.setBusy(true);
    try {
      await operation();
      feedback.setMessage(success);
      await refresh(preferredId);
    } catch (reason) {
      feedback.setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      feedback.setBusy(false);
    }
  };
}
