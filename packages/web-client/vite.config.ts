import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ command, mode }) => {
  const offline = command === 'build' && mode === 'offline';
  return {
    plugins: [react(), ...(offline ? [viteSingleFile()] : [])],
    ...(offline ? { build: { outDir: 'dist-offline' } } : {}),
  };
});