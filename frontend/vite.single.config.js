import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config.js'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default mergeConfig(base, defineConfig({ base: './', plugins: [viteSingleFile()], build: { outDir: 'dist-single', copyPublicDir: false } }))
