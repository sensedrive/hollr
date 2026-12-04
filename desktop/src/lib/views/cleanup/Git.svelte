<script lang="ts">
  let { machines }: { machines: { id: string; label: string }[] } = $props();
</script>

<div class="gitclean" data-n={machines.length}></div>
