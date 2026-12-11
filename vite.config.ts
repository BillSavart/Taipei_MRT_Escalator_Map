import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves the site from https://<user>.github.io/<repo>/, so production
// builds need the repository name as the base path. Override with BASE_PATH if needed.
const BASE_PATH = process.env.BASE_PATH ?? '/Taipei_MRT_Escalator_Map/'

export default defineConfig(({ command, isPreview }) => ({
  // The dev server stays at `/`; builds and `vite preview` use the Pages path.
  base: command === 'build' || isPreview ? BASE_PATH : '/',
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // Keep React and the (regularly refreshed) station data in separate, cacheable chunks.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'network-data', test: /src[\\/]data[\\/]network\.json/ },
          ],
        },
      },
    },
  },
}))
