<template lang="pug">
div.segmented(role="group" :aria-label="label")
  button(
    v-for="option in options"
    :key="option.value"
    type="button"
    :aria-pressed="value === option.value ? 'true' : 'false'"
    @click="$emit('input', option.value)"
  ) {{ option.text }}
</template>

<script lang="ts">
export default {
  name: 'SegmentedControl',
  props: {
    value: { type: String, required: true },
    options: { type: Array, required: true },
    label: { type: String, required: true },
  },
};
</script>

<style lang="scss" scoped>
.segmented {
  background: var(--aw-fill);
  border-radius: var(--aw-radius);
  display: flex;
  padding: 2px;

  button {
    background: none;
    border: 0;
    border-radius: 7px;
    color: var(--aw-text-muted);
    font-size: 0.8125rem;
    padding: 0.2rem 0.75rem;
    transition: background-color 120ms ease;

    &[aria-pressed='true'] {
      background: var(--aw-thumb);
      box-shadow: 0 1px 2px rgba(20, 26, 40, 0.16);
      color: var(--aw-text);
      font-weight: 500;
    }

    &:focus-visible {
      outline: 2px solid var(--aw-accent);
    }
  }
}
</style>
