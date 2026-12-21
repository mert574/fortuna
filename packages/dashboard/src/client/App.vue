<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="mx-auto max-w-5xl space-y-4 p-4">
    <header>
      <RouterLink to="/" class="text-lg font-semibold">Fortuna</RouterLink>
    </header>
    <RouterView />
  </div>
</template>
