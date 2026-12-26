export function transitionHealth(service, check) {
  if (check.success) {
    return {
      state: { health: 'up', consecutiveFailures: 0, firstFailureAt: null },
      closeOutage: service.health === 'down',
    };
  }
  const consecutiveFailures = service.consecutiveFailures + 1;
  const firstFailureAt = service.firstFailureAt ?? check.timestamp;
  return {
    state: {
      health: consecutiveFailures >= 3 ? 'down' : service.health,
      consecutiveFailures,
      firstFailureAt,
    },
    outageStart: consecutiveFailures === 3 ? firstFailureAt : null,
  };
}
