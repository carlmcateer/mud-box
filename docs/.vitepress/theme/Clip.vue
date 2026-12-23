<script setup lang="ts">
import { computed } from 'vue'
import { useData } from 'vitepress'

// The help clips live with the app (<app>/help/clips/), one level above the docs.
const props = defineProps<{ id: string; caption?: string }>()
const { site } = useData()
const root = computed(() => site.value.base.replace(/docs\/$/, ''))
</script>

<template>
  <figure>
    <video class="clip" :src="`${root}help/clips/${id}.mp4`" :poster="`${root}help/clips/${id}.jpg`" autoplay muted loop playsinline />
    <figcaption v-if="caption">{{ caption }}</figcaption>
  </figure>
</template>
