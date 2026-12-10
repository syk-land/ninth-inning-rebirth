const pendingGear = new Map();

export function enqueueGearAcquired(trophy) {
  pendingGear.set(trophy.id, trophy);
}

export function peekGearAcquired() {
  return [...pendingGear.values()];
}

export function drainGearAcquired() {
  const trophies = peekGearAcquired();
  pendingGear.clear();
  return trophies;
}
