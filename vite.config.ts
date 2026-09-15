import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const demoRouteAliases = () => ({
  name: 'demo-route-aliases',
  configureServer(server: { middlewares: { use: (handler: (request: { url?: string }, response: unknown, next: () => void) => void) => void } }) {
    server.middlewares.use((request, _response, next) => {
      const routeToHtml: Record<string, string> = { '/harness': '/harness.html', '/runtime': '/runtime.html' }
      const pathname = request.url?.split('?')[0]
      if (pathname && routeToHtml[pathname]) request.url = request.url!.replace(pathname, routeToHtml[pathname])
      next()
    })
  },
})

export default defineConfig(({ mode }) => mode === 'iife'
  ? {
      build: {
        emptyOutDir: false,
        lib: {
          entry: 'src/web/sdk-runtime/iife-entry.ts',
          formats: ['iife'],
          name: 'MaycurAiPageRuntime',
          fileName: () => 'ai-page-runtime.iife.js',
        },
      },
    }
  : {
      plugins: [react(), demoRouteAliases()],
      build: { rollupOptions: { input: { host: 'index.html', harness: 'harness.html', runtime: 'runtime.html', agent: 'agent.html' } } },
    })
