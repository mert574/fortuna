<script setup lang="ts">
import { BarChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { init, use, type ECharts } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import type { Series } from '../types.ts'

use([BarChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const props = defineProps<{ labels: string[]; series: Series[] }>()
const element = useTemplateRef('element')
let chart: ECharts | undefined

function draw() {
  chart?.setOption(
    {
      tooltip: { trigger: 'axis', valueFormatter: (value: number) => `${value.toFixed(3)}%` },
      legend: { bottom: 0, textStyle: { color: '#888' } },
      grid: { top: 10, left: 45, right: 10, bottom: 60 },
      xAxis: {
        type: 'category',
        data: props.labels,
        axisLabel: { interval: 0, width: 70, overflow: 'break', lineHeight: 14 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: '{value}%' },
        splitLine: { lineStyle: { color: 'rgba(128, 128, 128, 0.2)' } },
      },
      series: props.series.map(({ name, color, values }) => {
        return { name, type: 'bar', data: values, itemStyle: { color }, barMaxWidth: 48 }
      }),
    },
    true,
  )
}

const resize = () => chart?.resize()

onMounted(() => {
  chart = init(element.value!)
  window.addEventListener('resize', resize)
  draw()
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  chart?.dispose()
})
watch(() => [props.labels, props.series], draw)
</script>

<template>
  <div ref="element" class="h-72 w-full"></div>
</template>
