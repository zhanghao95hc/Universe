import { defineConfig } from 'vite';

// Keep the stable engine separate from frequently edited UI and data code.
// Only match the two runtime modules. Addons such as GLTFLoader stay lazy.
export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /[\\/]three[\\/]build[\\/]three\.core\.js$/, priority: 2 },
            { name: 'three-renderer', test: /[\\/]three[\\/]build[\\/]three\.module\.js$/, priority: 1 },
          ],
        },
      },
    },
  },
});
