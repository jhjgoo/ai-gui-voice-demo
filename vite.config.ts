import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const demoRouteAliases = () => ({
  name: 'demo-route-aliases',
  configureServer(server: { middlewares: { use: (handler: (request: { url?: string }, response: { setHeader?: (name: string, value: string) => void }, next: () => void) => void) => void } }) {
    server.middlewares.use((request, response, next) => {
      const routeToHtml: Record<string, string> = { '/harness': '/harness.html', '/runtime': '/runtime.html' }
      const pathname = request.url?.split('?')[0]
      if (pathname && routeToHtml[pathname]) request.url = request.url!.replace(pathname, routeToHtml[pathname])
      if (pathname === '/dist/maycur-page-adapter.mjs') {
        response.setHeader?.('Access-Control-Allow-Origin', '*')
      }
      next()
    })
  },
})

export default defineConfig(({ mode }) => {
  if (mode === 'iife') {
    return {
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
  }
  if (mode === 'adapter-maycur') {
    return {
      build: {
        emptyOutDir: false,
        lib: {
          entry: 'src/web/maycur-adapter/index.ts',
          formats: ['es'],
          fileName: () => 'maycur-page-adapter.mjs',
        },
      },
    }
  }
  return {
    plugins: [react(), demoRouteAliases()],
    build: { rollupOptions: { input: { host: 'index.html', harness: 'harness.html', runtime: 'runtime.html', agent: 'agent.html' } } },
  }
})
