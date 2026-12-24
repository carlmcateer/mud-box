<script setup lang="ts">
import { computed } from 'vue'
import { useData } from 'vitepress'

// `wide` is for the walk-throughs of the app, whose words have to be readable.
// The help clips live with the app (<app>/help/clips/), one level above the docs.
const props = defineProps<{ id: string; caption?: string; wide?: boolean }>()
const { site } = useData()
const root = computed(() => site.value.base.replace(/docs\/$/, ''))
</script>

<template>
  <figure>
    <video class="clip" :class="{ wide }" :aria-label="caption" :src="`${root}help/clips/${id}.mp4`" :poster="`${root}help/clips/${id}.jpg`" autoplay muted loop playsinline preload="metadata" :controls="wide" />
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>
