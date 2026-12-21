import type { Run } from '@fortuna/simulator'
import { computed, type Ref, ref, watch } from 'vue'

/** The runs shown side by side. New runs are selected on their own. */
export function useSelection(runs: Ref<Run[]>) {
  const chosen = ref(new Set<string>())
  const seen = new Set<string>()

  watch(
    runs,
    (current) => {
      const fresh = current.filter((run) => !seen.has(run.id))
      const isFirstLoad = seen.size === 0
      current.forEach((run) => seen.add(run.id))
      // Runs arrive newest first, so this picks the newest one and the one before it.
      if (fresh.length === 1 || (isFirstLoad && fresh.length > 0)) {
        chosen.value = new Set(current.slice(0, 2).map((run) => run.id))
      }
    },
    { immediate: true },
  )

  function toggle(id: string) {
    const next = new Set(chosen.value)
    if (!next.delete(id)) {
      next.add(id)
    }
    chosen.value = next
  }

  const selected = computed(() => runs.value.filter((run) => chosen.value.has(run.id)))
  return { selected, toggle }
}
