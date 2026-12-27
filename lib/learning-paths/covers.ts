// Which books' covers stand for a learning path. Pure.

/**
 * Up to `max` resource keys, one per module, spread across the curriculum: the
 * first book of the first module, of a middle one and of the last. A path's
 * own modules are its best summary, and three covers from one module would all
 * look alike. `null` marks a step with nothing in the library behind it.
 */
export function leadCoverKeys(modules: readonly (readonly (string | null)[])[], max = 3): string[] {
  const firsts = [...new Set(modules.map((steps) => steps.find((key) => !!key)).filter((key): key is string => !!key))];
  if (firsts.length <= max) return firsts;
  return Array.from({ length: max }, (_, i) => firsts[Math.round((i * (firsts.length - 1)) / (max - 1))]);
}
