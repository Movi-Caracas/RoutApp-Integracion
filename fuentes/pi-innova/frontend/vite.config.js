import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Evita depender de @types/node: la ruta se resuelve desde la propia URL del config.
var srcDir = new URL('./src', import.meta.url).pathname;
export default defineConfig({
    resolve: {
        alias: {
            '@': srcDir,
        },
    },
    base: '/ui/',
    plugins: [react()],
    server: {
        host: '127.0.0.1',
        port: 5173,
        proxy: {
            '/api': 'http://127.0.0.1:8000'
        }
    },
    build: {
        outDir: 'dist',
        emptyOutDir: true,
        sourcemap: false,
        chunkSizeWarningLimit: 700,
        rollupOptions: {
            input: {
                main: new URL('./index.html', import.meta.url).pathname,
                admin: new URL('./admin.html', import.meta.url).pathname
            },
            output: {
                manualChunks: function (id) {
                    var has = function (needle) { return id.indexOf(needle) !== -1; };
                    if (has('node_modules/react') || has('node_modules/scheduler'))
                        return 'react';
                    if (has('node_modules/motion') || has('node_modules/framer-motion'))
                        return 'motion';
                    if (has('node_modules/@animate-ui'))
                        return 'animate-ui';
                    if (has('node_modules/embla-carousel'))
                        return 'embla';
                    if (has('node_modules/lucide-react'))
                        return 'icons';
                    return undefined;
                }
            }
        }
    }
});
