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
      current.forEach((run) => seen.add(run.id))
      if (fresh.length === 1) {
        const [previous] = current.filter((run) => run.id !== fresh[0]?.id)
        chosen.value = new Set([fresh[0]?.id, previous?.id].filter((id) => id !== undefined))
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
