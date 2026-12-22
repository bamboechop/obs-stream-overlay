<template>
  <div class="flex gap-1 justify-end relative">
    <div class="flex flex-col gap-2 items-end">
      <div class="crysis-3-panel bg-[#02131e]/65 flex items-center h-19 mt-9.25 px-4">
        <p class="font-teko-bold leading-none mt-1.75 text-[37px] text-[#b0edff] uppercase">
          Prophet starb bisher {{ count }} Mal
        </p>
      </div>
      <p class="font-teko-medium leading-none text-[24px] text-[#b0edff] text-shadow-md text-shadow-black -mr-4">
        Erneut gestorben? <span class="font-teko-bold text-[#ffbd55]">!tot</span> in den Chat
      </p>
    </div>
    <div class="hexagon aspect-[cos(30deg)] bg-[#439ebd]/80 h-37.5 p-1.5">
      <div class="hexagon overflow-hidden size-full">
        <img
          alt=""
          class="object-cover object-[32%_top] origin-top-left scale-165 opacity-85 size-full"
          src="/modern/game-backgrounds/crysis-3-remastered.jpg" />
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
defineProps<{ count: number }>();
</script>

<style scoped>
.hexagon {
  clip-path: polygon(-50% 50%, 50% 100%, 150% 50%, 50% 0);
}

.crysis-3-panel {
  --cut-size: 12px;
  --edge-width: 5px;
  --edge-color: rgb(98 208 245 / 0.8);

  position: relative;
  clip-path: polygon(
    var(--cut-size) 0,
    100% 0,
    100% 100%,
    var(--cut-size) 100%,
    0 calc(100% - var(--cut-size)),
    0 var(--cut-size)
  );
}

.crysis-3-panel::before {
  position: absolute;
  right: 0;
  bottom: 0;
  left: var(--cut-size);
  height: var(--edge-width);
  background: var(--edge-color);
  content: "";
  pointer-events: none;
}

.crysis-3-panel::after {
  position: absolute;
  bottom: calc(var(--cut-size) + var(--edge-width));
  left: calc(0px - var(--edge-width));
  width: calc(var(--cut-size) + var(--cut-size));
  height: var(--edge-width);
  background: var(--edge-color);
  content: "";
  pointer-events: none;
  transform: rotate(45deg);
  transform-origin: left bottom;
}
</style>
