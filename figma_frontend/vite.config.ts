import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    // Añade el tipo string aquí 👇
    resolveId(id: string) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
      return null
    },
  }
}


export default defineConfig({
  plugins: [
    figmaAssetResolver(),
    // Los plugins de React y Tailwind son requeridos para Make, incluso si
    // Tailwind no se usa activamente – no los elimines.
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Alias @ para el directorio src
      '@': path.resolve(__dirname, './src'),
    },
  },
  // Permite abrir el sitio a través de un túnel de ngrok mientras
  // pruebas la pasarela de pago (Wompi bloquea "localhost" en sus
  // URLs, así que hay que entrar por la dirección pública de ngrok).
  // Sin esto, Vite rechaza esas peticiones con "Blocked request".
  server: {
    allowedHosts: ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.io'],
    // Solo aplica si corres el frontend aparte (SERVE_FRONTEND=false):
    // las imágenes de productos las sirve el backend en /uploads.
    proxy: {
      '/uploads': 'http://localhost:4000',
    },
  },
  // Tipos de archivo que soportan importaciones en bruto. Nunca añadas .css, .tsx o .ts aquí.
  assetsInclude: ['**/*.svg', '**/*.csv'],
})
