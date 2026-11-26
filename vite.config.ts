import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // VITE_USE_OPTIMIZED_MODELS (.env, default true): "@models" -> src/assets/models (optimized) or src/assets/models_original.
  // Resolved here so only the selected GLB set is bundled (see src/constants/modelAssets.ts).
  const useOptimizedModels = loadEnv(mode, process.cwd(), "VITE_").VITE_USE_OPTIMIZED_MODELS !== "false";
  return {
    plugins: [react(), tailwindcss()],
    assetsInclude: ["**/*.glb", "**/*.gltf"],
    resolve: {
      alias: {
        "@models": path.resolve(__dirname, useOptimizedModels ? "./src/assets/models" : "./src/assets/models_original"),
        "@": path.resolve(__dirname, "./src"),
      },
    },

    // 벤더 청크 분리: 스플래시 진입 청크가 three · r3f 를 기다리지 않게 한다
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: "three",
                test: (id: string) =>
                  /[\\/]node_modules[\\/]three[\\/]/.test(id) && !/three\.(webgpu|tsl)/.test(id),
                priority: 30,
              },
              {
                name: "r3f",
                test: /[\\/]node_modules[\\/](@react-three|three-stdlib|three-mesh-bvh|closed-chain-ik|camera-controls|maath|troika-[^\\/]+|suspend-react|its-fine|@monogrid|stats-gl|detect-gpu|meshline|@use-gesture)[\\/]/,
                priority: 20,
              },
              {
                name: "react",
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler|zustand|use-sync-external-store)[\\/]/,
                // r3f 그룹보다 먼저 잡아야 진입 청크(스플래시)가 three · r3f 를 끌고 오지 않는다
                priority: 25,
              },
              {
                name: "ui",
                test: /[\\/]node_modules[\\/](lucide-react|radix-ui|@radix-ui|@floating-ui|clsx|tailwind-merge)[\\/]/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
  };
});
